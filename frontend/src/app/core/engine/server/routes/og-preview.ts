import type { Request, Response } from 'express';
import { join } from 'node:path';
import { readFile, unlink } from 'node:fs/promises';
import { normalizeLangTag } from '../../utils/lang-tag';
import { isPlainObject } from '../../utils/object';
import sharp, { type OverlayOptions, type Sharp, type SharpOptions } from 'sharp';
import { ContestoSito } from '../../../../site';
import type { OgImageRef } from '../../siteBuilder';
import { PreviewCrypto } from '../preview-crypto.server';
import { PreviewBuilder, type PreviewImage } from '../preview-builder';
import type { DrawOp } from '../../services/img-draw';
import { choiceKey, type ResolvedFontChoice } from '../../font-system';
import { validateOgFontOverride } from '../font-paths';
import { ensureCacheDir } from '../server-paths';
import { resolveAssetPath } from '../asset-mapping';
import { AssetHandler } from '../asset-handler';
import { slugify } from '../../utils/text-fold';
import { calcContrastRatio, rgbToHex } from '../../utils/color';
import {
    coloreChip, misureRitagliabili, opsSchedaFoto, opsVelo, RIDUZIONE_VELO, stileEditoriale, testoCopertina, veloMinimo, zonaRidotta, zoneEditoriale, type ZonaTesto,
} from '../../services/og-foto';
import { BlobNotFound, fetchBlob, loadBlob, resolveBlobSource, type BlobSource } from '../backend-blob';
import { ensureCachedImage } from '../image-cache';
import { contentFingerprint, fileFingerprint } from '../asset-fingerprint';
import { createWarnOnce } from '../bounded-memo';
import { CacheControl } from '../http-cache';
import { sendBackendUnreachable, sendProblem } from '../problem';
import { tipoDaCodice, troncaGrafemi, type OgStile } from '../../og-derivato';
import type { OgTipo } from '../../design-system-presets';
import { IMAGE_PREVIEW_VERSION, pixelIcona, stabile, stileOg } from '../og-design';

const OG_W = PreviewBuilder.CANVAS_WIDTH, OG_H = PreviewBuilder.CANVAS_HEIGHT;
const TELA = { w: OG_W, h: OG_H };

/** I testi e le scelte di un'og:image, come li ha composti l'SSR della pagina. */
export interface OgRichiesta {
    tipo: OgTipo;
    title: string;
    subtitle: string;
    descrizioneSito: string;
    rtl: boolean;
    lang: string;
    fontTitolo: ResolvedFontChoice;
}

/** Nome di file dell'anteprima (`Content-Disposition: inline`): il titolo in forma di indirizzo, o «anteprima». */
function previewFileName(title: string, ext: string): string {
    return `${slugify(title, 60, 'anteprima')}.${ext}`;
}

/** Avvisi una volta per valore distinto e per processo, non uno per richiesta di un crawler: font non validi del payload
 *  e immagini non trovate. */
const warnFontOnce = createWarnOnce();
const warnSourceOnce = createWarnOnce();

/** Segnala (una volta per sorgente) un'immagine di anteprima che non si trova: l'og:image della pagina risponde 404. */
function warnMissingSource(ref: PreviewImageRef): void {
    const label = ref.blobGuid ? `blobGuid ${JSON.stringify(ref.blobGuid.slice(0, 64))}` : `id ${JSON.stringify(ref.id.slice(0, 64))}`;
    warnSourceOnce(label, `[og-preview] immagine non trovata (${label}): l'og:image della pagina risponde 404.`);
}

/** Risponde 404 per un'immagine di anteprima che non si trova, e lo scrive nel log una volta. */
function sourceNotFound(res: Response, ref: PreviewImageRef): void {
    warnMissingSource(ref);
    sendProblem(res, 404, 'Immagine dell\'anteprima non trovata.');
}

/** Il font del titolo: la chiave scelta da `og.testo`, riportata a un font del design system (solo quelli sono installati);
 *  una chiave sconosciuta vale il font dei titoli. Il valore viene dal payload: si accetta solo una chiave di font ben formata,
 *  e gli avvisi sono al più cento per processo, così un payload forgiato non riempie la memoria né il log. */
function fontTitolo(chiave: string, stile: OgStile): ResolvedFontChoice {
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(chiave)) return stile.fontTitoli;
    const validato = validateOgFontOverride(chiave);
    if (validato) return validato;
    warnFontOnce(chiave, `[og-preview] og.testo: font "${chiave}" non valido: non è fra i font del gruppo font del design system (solo quelli sono installati). Uso il font dei titoli.`);
    return stile.fontTitoli;
}

/** I campi del payload, come li scrive l'SSR (`app.config.server.ts`): sempre stringhe. Un JSON d'altra forma non viene da
 *  lì, e un campo che non è una stringa vale vuoto. */
interface OgPayload {
    ru: string; t: string; title: string; subtitle: string; ds: string; r: string; l: string; f: string;
    id: string; blobGuid: string; plain: string;
}

/** Decifra e legge il payload; `null` se manomesso, malformato o non un oggetto. */
function parsePayload(blob: string): OgPayload | null {
    let raw: unknown;
    try { raw = PreviewCrypto.decrypt(blob); } catch { return null; }
    if (!isPlainObject(raw)) return null;
    const campo = (key: string): string => typeof raw[key] === 'string' ? raw[key] : '';
    return {
        ru: campo('ru'), t: campo('t'), title: campo('title'), subtitle: campo('subtitle'), ds: campo('ds'), r: campo('r'),
        l: campo('l'), f: campo('f'), id: campo('id').trim(), blobGuid: campo('blobGuid').trim(), plain: campo('plain'),
    };
}

/** Endpoint Social Preview: genera al volo l'immagine Open Graph / Twitter Card. */
export async function ogPreviewHandler(req: Request, res: Response): Promise<void> {
    try {
        const blob = String(req.query['p'] ?? '').trim();
        if (!blob) { sendProblem(res, 400, 'Parametro p mancante.'); return; }

        const payload = parsePayload(blob);
        if (!payload) { sendProblem(res, 403, 'Payload non valido.'); return; }

        // Il ruolo della pagina sceglie l'aspetto (`ogRuoli`): pannello, navbar e `og` del ruolo.
        const stile = stileOg(payload.ru || undefined);
        const testi: OgRichiesta = {
            tipo: tipoDaCodice(payload.t),
            title: troncaGrafemi(payload.title, 200) || ContestoSito.config.appName,
            subtitle: troncaGrafemi(payload.subtitle, 300),
            descrizioneSito: troncaGrafemi(payload.ds, 300),
            rtl: payload.r === '1',
            lang: normalizeLangTag(payload.l) ?? '',
            fontTitolo: payload.f ? fontTitolo(payload.f, stile) : stile.fontTitoli,
        };
        const { id, blobGuid } = payload;
        const plain = payload.plain === 'true';

        // Campi distinti: quale dei due sistemi è in uso emerge da quale è valorizzato (blobGuid
        // vince su entrambi) — stessa forma di OgImageRef in siteBuilder.ts.
        if (id || blobGuid) { await renderPreviewWithImage(res, { id, blobGuid }, testi, stile, plain, req.ip); return; }
        await renderPreviewText(res, testi, stile);
    } catch (err) {
        console.error('[Preview Error]:', err);
        // Fallback alla favicon statica in caso di errore
        if (!res.headersSent) {
            try {
                const faviconPath = await resolveAssetPath('favIcon');
                // no-store: un errore transitorio non deve far cachare ai crawler social la favicon
                // come og:image di questa pagina.
                if (faviconPath) { res.setHeader('Cache-Control', CacheControl.none); res.sendFile(faviconPath, { dotfiles: 'allow' }); return; }
            } catch { /* best-effort: si cade sul 500 */ }
            sendProblem(res, 500, 'Generazione dell\'anteprima non riuscita.', { noStore: true });
        }
    }
}

/** Favicon da comporre nell'anteprima, con l'impronta del suo contenuto: entra nella cache key,
 *  così una favicon cambiata rigenera le anteprime invece di servire quelle con l'icona vecchia. */
async function resolveFavicon(): Promise<{ path: string | null; fingerprint: string | null }> {
    const path = await resolveAssetPath('favIcon');
    return { path, fingerprint: path ? await fileFingerprint(path) : null };
}

/** Chiave della cache: i valori risolti (testi, tipo, aspetto ricavato, font, impronte, versioni), mai i campi grezzi del payload. */
function chiaveCache(dati: Record<string, unknown>): string {
    return contentFingerprint(stabile({ version: ContestoSito.config.version, ...dati }), 16);
}

/** Card testuale. PNG di serie; JPEG quando sostituisce un'anteprima con foto, perché la pagina ha dichiarato `og:image:type`
 *  image/jpeg. */
async function renderPreviewText(res: Response, testi: OgRichiesta, stile: OgStile, format: 'png' | 'jpg' = 'png'): Promise<void> {
    const favicon = await resolveFavicon();
    const hash = chiaveCache({
        layout: PreviewBuilder.LAYOUT_VERSION, stile, ...testi, fontTitolo: choiceKey(testi.fontTitolo), favicon: favicon.fingerprint,
    });
    const cacheKey = `preview_${hash}.${format}`;
    const cacheFile = join(ensureCacheDir(), cacheKey);

    await ensureCachedImage(cacheFile, cacheKey, async (tmpFile) => {
        const pixel = favicon.path ? await pixelIcona(favicon.path, favicon.fingerprint) : null;
        const chip = favicon.path ? coloreChip(pixel, stile.fascia?.fondo ?? stile.superficie, stile) : null;
        const card = PreviewBuilder.buildCard({ stile, ...testi, icona: !!favicon.path, chip });
        const images: PreviewImage[] = favicon.path && card.icona ? [{ data: await readFile(favicon.path), ...card.icona }] : [];
        const { data, width, height } = await PreviewBuilder.rasterize(OG_W, OG_H, card.ops, stile.fontCorpo, images, testi.fontTitolo);
        const raster = sharp(data, { raw: { width, height, channels: 4 } });
        await (format === 'jpg' ? raster.jpeg({ quality: 90, mozjpeg: true }) : raster.png({ compressionLevel: 9 })).toFile(tmpFile);
    });
    // Rivalidata con l'ETag, che è la chiave e quindi contiene anche quell'impronta.
    AssetHandler.serveImage(res, cacheFile, cacheKey, previewFileName(testi.title, format));
}

/** Sorgente immagine risolta: un file locale (path su disco) oppure un blob del backend (`backend-blob.ts`), scaricato
 *  solo quando l'anteprima non è già in cache. */
type ImageSource = { kind: 'path'; path: string } | ({ kind: 'blob' } & BlobSource);

/** Il riferimento d'immagine del payload: i campi di {@link OgImageRef} che scelgono l'immagine, già letti (vuoti se assenti). */
type PreviewImageRef = Required<Pick<OgImageRef, 'id' | 'blobGuid'>>;

/** Risolve il riferimento in una sorgente: `blobGuid` è un blob del backend (un contenuto dinamico
 *  porta così la propria immagine senza registrarla a build time) e vince su `id`, l'asset statico. */
async function resolveImageSource(ref: PreviewImageRef): Promise<ImageSource | null> {
    if (ref.blobGuid) {
        const blob = resolveBlobSource(ref.blobGuid);
        return blob ? { kind: 'blob', ...blob } : null;
    }
    const path = await resolveAssetPath(ref.id);
    return path ? { kind: 'path', path } : null;
}

/** La foto regge il ritaglio nel riquadro `rapporto` (`misureRitagliabili`), con le misure dopo la rotazione EXIF: una foto
 *  verticale da telefono è salvata orizzontale con l'orientamento a parte. */
export async function fotoRitagliabile(source: string | Buffer, rapporto: number): Promise<boolean> {
    const meta = await sharp(source, { autoOrient: true }).metadata();
    const { width = 0, height = 0 } = meta.autoOrient ?? meta;
    return misureRitagliabili(width, height, rapporto);
}

/** Una foto decodificata in RGB o RGBA grezzo: passa da un passo all'altro senza ricodificarla. */
export interface FotoGrezza { data: Buffer; info: { width: number; height: number; channels: 3 | 4 } }

/** Il ritaglio della foto a `w`×`h` sull'area più interessante, in grezzo, o null se il ritaglio ha pixel trasparenti (un PNG
 *  scontornato, un logo): la decodifica è una sola, e l'opacità si guarda sul ritaglio stesso, che è ciò che si vedrebbe. */
export async function ritaglio(src: string | Buffer, w: number, h: number): Promise<FotoGrezza | null> {
    const { data, info } = await sharp(src, { autoOrient: true })
        .resize(w, h, { fit: 'cover', position: sharp.strategy.attention }).toColourspace('srgb').raw().toBuffer({ resolveWithObject: true });
    if (info.channels === 4) {
        for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return null;
    }
    return { data, info: { width: info.width, height: info.height, channels: info.channels as 3 | 4 } };
}

/** Le opzioni di sharp per leggere una foto grezza. */
function grezza(f: FotoGrezza): SharpOptions {
    return { raw: f.info };
}

/** Il velo `alfa` provato sull'immagine come la riceve un social: velata, in JPEG di qualità bassa col colore dimezzato, e
 *  ridotta alla scala del tratto. Sui bordi netti (una scacchiera, un testo nella foto) il JPEG sporca più di quanto il margine
 *  della stima copra: finché una zona resta sotto soglia, il velo sale. */
async function veloVerificato(foto: FotoGrezza, velo: string, zone: readonly ZonaTesto[], alfa: number): Promise<number> {
    const ch = foto.info.channels;
    const v = [1, 3, 5].map(i => parseInt(velo.slice(i, i + 2), 16));
    for (let prova = 0; prova < 8 && alfa < 1; prova++) {
        const velata = Buffer.alloc(foto.info.width * foto.info.height * 3);
        for (let i = 0, j = 0; j < velata.length; i += ch, j += 3) {
            for (let c = 0; c < 3; c++) velata[j + c] = Math.round(foto.data[i + c] * (1 - alfa) + v[c] * alfa);
        }
        const jpeg = await sharp(velata, { raw: { width: foto.info.width, height: foto.info.height, channels: 3 } })
            .jpeg({ quality: 70, chromaSubsampling: '4:2:0' }).toBuffer();
        const { data, info } = await sharp(jpeg).resize(Math.round(OG_W / RIDUZIONE_VELO), Math.round(OG_H / RIDUZIONE_VELO))
            .raw().toBuffer({ resolveWithObject: true });
        const regge = zone.every(zona => {
            const r = zonaRidotta(zona.box, 0, info.width, info.height);
            const rapporti: number[] = [];
            for (let y = r.y; y < r.y + r.h; y++) {
                for (let x = r.x; x < r.x + r.w; x++) {
                    const i = (y * info.width + x) * info.channels;
                    rapporti.push(calcContrastRatio(zona.colore, rgbToHex(data[i], data[i + 1], data[i + 2])));
                }
            }
            rapporti.sort((a, b) => a - b);
            return !rapporti.length || rapporti[Math.floor(rapporti.length * 0.005)] >= zona.soglia;
        });
        if (regge) break;
        alfa = Math.min(1, alfa + 0.05);
    }
    return alfa;
}

/** Il velo minimo (`veloMinimo`) sulla foto ridotta alla scala del tratto. */
async function veloMisurato(foto: FotoGrezza, velo: string, zone: readonly ZonaTesto[]): Promise<number> {
    const { data, info } = await sharp(foto.data, grezza(foto)).resize(Math.round(OG_W / RIDUZIONE_VELO), Math.round(OG_H / RIDUZIONE_VELO))
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return veloMinimo({ data, w: info.width, h: info.height, ch: info.channels }, velo, zone);
}

/** Variante con foto: `scheda` (foto intera su fondo sfocato, marchio e badge del tema), `copertina` (foto a riempimento, velo
 *  misurato, testo centrato) o `editoriale` (testo sulla superficie da un lato, foto dall'altro). */
async function renderPreviewWithImage(res: Response, ref: PreviewImageRef, testi: OgRichiesta, stile: OgStile, plain: boolean, clientIp: string | undefined): Promise<void> {
    const source = await resolveImageSource(ref);
    if (!source) { sourceNotFound(res, ref); return; }
    // Impronta: del contenuto per un file locale (un'immagine cambiata sotto lo stesso id rigenera
    // l'anteprima), dell'indirizzo per un blob (lo slug non cambia mai contenuto).
    const sourceFingerprint = source.kind === 'path' ? await fileFingerprint(source.path) : contentFingerprint(source.url);

    // Un asset locale che sharp non rasterizza diventa la card testuale in JPEG: la pagina ha dichiarato
    // un JPEG 1200×630, e il file originale non lo sarebbe. Un'immagine recuperata dal backend è sempre
    // trattata come rasterizzabile (foto caricate via blob storage).
    let isSvg = false;
    if (source.kind === 'path') {
        const filename = source.path.split(/[\\/]/).pop()!;
        isSvg = /\.svg$/i.test(filename);
        if (!isSvg && !AssetHandler.isSharpCompatible(filename)) { await renderPreviewText(res, testi, stile, 'jpg'); return; }
    }

    const favicon = await resolveFavicon();
    const hash = chiaveCache({
        layout: IMAGE_PREVIEW_VERSION, ref, source: sourceFingerprint, favicon: favicon.fingerprint, plain,
        ...testi, fontTitolo: choiceKey(testi.fontTitolo), stile,
    });
    // JPEG per massima compatibilità con le piattaforme social
    const cacheKey = `preview_img_${hash}.jpg`;
    const cacheFile = join(ensureCacheDir(), cacheKey);

    // Un blob cancellato non resta in anteprima. La chiave è un hash di tutto il payload: le altre anteprime dello stesso
    // blob non si riconoscono dal nome, si toglie questa e le altre escono con lo sweep (nessuna è più servita: il blob
    // risulta assente per tutte).
    let blobBuffer: Buffer | null = null;
    if (source.kind === 'blob') {
        const loaded = await loadBlob(source, cacheFile, clientIp);
        if (loaded === 'unreachable') { sendBackendUnreachable(res); return; }
        if (loaded === 'missing') {
            await unlink(cacheFile).catch(() => { /* non c'era, o già tolto */ });
            sourceNotFound(res, ref);
            return;
        }
        blobBuffer = loaded.buffer;
    }

    try {
        await ensureCachedImage(cacheFile, cacheKey, async (tmpFile) => {
            // L'anteprima può essere sparita dopo il controllo sopra (sweep): il blob si scarica ora.
            if (source.kind === 'blob' && !blobBuffer) {
                const loaded = await fetchBlob(source, clientIp);
                if (typeof loaded === 'object') blobBuffer = loaded.buffer;
            }
            const sharpSource: string | Buffer | null = source.kind === 'path' ? source.path : blobBuffer;
            if (!sharpSource) throw new BlobNotFound();
            const icona = favicon.path ? { data: await readFile(favicon.path), impronta: favicon.fingerprint } : null;
            const out = await componiFoto(sharpSource, isSvg, testi, plain, icona, stile);
            await out.jpeg({ quality: 85, mozjpeg: true }).toFile(tmpFile);
        });
    } catch (err) {
        if (err instanceof BlobNotFound) { sourceNotFound(res, ref); return; }
        // SVG che sharp non rasterizza, formato che non decodifica (es. BMP non passato per webopt), file corrotto:
        // la card testuale, in JPEG come dichiarato dalla pagina, comunica più di un'icona muta o di un 500.
        console.warn(`[Preview] ${isSvg ? 'SVG' : 'Immagine'} non rasterizzabile, fallback a preview testuale:`, err);
        await renderPreviewText(res, testi, stile, 'jpg');
        return;
    }
    AssetHandler.serveImage(res, cacheFile, cacheKey, previewFileName(testi.title, 'jpg'));
}

/** L'icona del sito: i suoi byte e l'impronta del file (la chiave dei suoi pixel in memoria). */
export type Icona = { data: Buffer; impronta: string | null } | null;

/** I pixel dell'icona, per la regola della sua chip; `null` senza icona. */
async function conPixel(icona: Icona): Promise<{ pixel: string[] | null } | null> {
    return icona && { pixel: await pixelIcona(icona.data, icona.impronta) };
}

/** Compone l'anteprima con foto nello stile chiesto, lo stesso della pagina senza foto. `stile` è l'aspetto dell'og:image,
 *  nel tono del sito. Con `plain` (solo sfondo) la foto intera sulla sua copia sfocata, senza testi. Esportata per `og-check`. */
export async function componiFoto(
    src: string | Buffer, isSvg: boolean, testi: OgRichiesta, plain: boolean, icona: Icona, stile: OgStile,
): Promise<Sharp> {
    if (plain || testi.tipo === 'scheda') return componiScheda(src, isSvg, testi, plain, icona, stile);
    const foto = await fotoPerTipo(src, isSvg, testi.tipo, testi.title, stile.fondo);
    if (testi.tipo === 'editoriale') return componiEditoriale(foto, testi, icona, stile);
    const piano = await pianoCopertina(foto, testi, icona, stile);
    const icone = icona && piano.card.icona ? [{ data: icona.data, ...piano.card.icona }] : [];
    return sharp(piano.foto.data, grezza(piano.foto)).composite([await livello([...piano.velo, ...piano.card.ops], testi, piano.stile, icone)]);
}

/** La foto alla misura che lo stile le dà (tutta l'immagine nella `copertina`, il lato della foto nell'`editoriale`): ritagliata
 *  sull'area più interessante quando regge il ritaglio, altrimenti intera sulla sua copia sfocata. */
export async function fotoPerTipo(src: string | Buffer, isSvg: boolean, tipo: 'copertina' | 'editoriale', title: string, fondo: string): Promise<FotoGrezza> {
    const w = tipo === 'copertina' ? OG_W : zoneEditoriale(TELA, title, false).foto.w;
    const ritagliata = !isSvg && await fotoRitagliabile(src, w / OG_H) ? await ritaglio(src, w, OG_H) : null;
    return ritagliata ?? riempimento(src, isSvg, w, OG_H, fondo);
}

/** La foto intera dentro `w`×`h`, sopra la sua copia sfocata che riempie il resto; le trasparenze sul fondo del tema. Opaca, in
 *  RGB grezzo. Una decodifica sola, alla misura della foto intera (mai più grande del riquadro): il fondo si allarga dalla foto
 *  già ridotta, e per un'immagine sottilissima (4000×1), dove riempire conservando le proporzioni vorrebbe milioni di pixel, si
 *  stira: tanto è sfocato. */
async function riempimento(src: string | Buffer, isSvg: boolean, w: number, h: number, fondo: string): Promise<FotoGrezza> {
    const base = await sharp(src, await ingresso(src, isSvg)).resize(w, h, { fit: 'inside' }).toColourspace('srgb').ensureAlpha()
        .raw().toBuffer({ resolveWithObject: true });
    const crudo = { raw: { width: base.info.width, height: base.info.height, channels: 4 as const } };
    const proporzione = base.info.width / base.info.height;
    const riempi = proporzione > 1 / 8 && proporzione < 8 ? 'cover' : 'fill';
    const bg = await sharp(base.data, crudo).flatten({ background: fondo }).resize(w, h, { fit: riempi }).blur(28).raw().toBuffer();
    const fg = await sharp(base.data, crudo).resize(w, h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).raw().toBuffer();
    const { data, info } = await sharp(bg, { raw: { width: w, height: h, channels: 3 } })
        .composite([{ input: fg, raw: { width: w, height: h, channels: 4 }, left: 0, top: 0 }])
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    return { data, info: { width: info.width, height: info.height, channels: 3 } };
}

/** Opzioni d'ingresso di sharp: foto ruotate secondo l'EXIF; un SVG alla densità che lo porta a circa 2400px di lato lungo,
 *  nitido a 1200×630 senza superare il limite di pixel di sharp. */
async function ingresso(src: string | Buffer, isSvg: boolean): Promise<SharpOptions> {
    if (!isSvg) return { autoOrient: true };
    const { width = 0, height = 0 } = await sharp(src).metadata();
    const lato = Math.max(width, height, 1);
    return { density: Math.max(36, Math.min(384, Math.round(72 * 2400 / lato))) };
}

/** Le operazioni disegnate sopra la foto, come livello RGBA da comporre. */
export async function livello(ops: readonly DrawOp[], testi: OgRichiesta, stile: OgStile, icone: PreviewImage[] = []): Promise<OverlayOptions> {
    const r = await PreviewBuilder.rasterize(OG_W, OG_H, ops, stile.fontCorpo, icone, testi.fontTitolo);
    return { input: r.data, raw: { width: r.width, height: r.height, channels: 4 }, left: 0, top: 0 };
}

/** `scheda`: fondo sfocato e foto intera; chip col marchio e badge del titolo sulla superficie del tema, filetto d'accento. */
async function componiScheda(src: string | Buffer, isSvg: boolean, testi: OgRichiesta, plain: boolean, icona: Icona, stile: OgStile): Promise<Sharp> {
    const foto = await riempimento(src, isSvg, OG_W, OG_H, stile.fondo);
    const composites: OverlayOptions[] = [];
    if (!plain) {
        const { ops, icona: box } = opsSchedaFoto(PreviewBuilder.motore, TELA, stile, testi, await conPixel(icona));
        const icone = icona && box ? [{ data: icona.data, ...box }] : [];
        composites.push(await livello(ops, testi, stile, icone));
    }
    return composites.length ? sharp(foto.data, grezza(foto)).composite(composites) : sharp(foto.data, grezza(foto));
}

/** Il piano della `copertina` (la foto a tutta pagina, da `fotoPerTipo`, un velo del fondo del tema dosato
 *  sulla foto vera e una vignetta dello stesso colore verso i bordi, il testo centrato coi colori del fondo): la foto, il velo dosato (velo pieno e vignetta), il testo impaginato e le zone che il
 *  velo deve portare a soglia. Separato dalla composizione perché il controllo `og-check` misuri il contrasto sotto il testo. */
export async function pianoCopertina(foto: FotoGrezza, testi: OgRichiesta, icona: Icona, stile: OgStile): Promise<{
    foto: FotoGrezza; stile: OgStile; card: ReturnType<typeof PreviewBuilder.buildCard>; velo: DrawOp[];
    zone: ZonaTesto[];
}> {
    const { stile: sopra, card, zone } = testoCopertina(PreviewBuilder.motore, TELA, stile, testi, await conPixel(icona));
    const alfa = await veloVerificato(foto, sopra.fondo, zone, await veloMisurato(foto, sopra.fondo, zone));
    const velo = opsVelo(TELA, sopra.fondo, alfa);
    return { foto, stile: sopra, card, velo, zone };
}

/** `editoriale`: il testo sulla superficie del tema da un lato (più largo con un titolo lungo), la foto ritagliata dall'altro;
 *  il testo non tocca la foto. Specchiata per le lingue da destra a sinistra. */
async function componiEditoriale(foto: FotoGrezza, testi: OgRichiesta, icona: Icona, stile: OgStile): Promise<Sharp> {
    const zone = zoneEditoriale(TELA, testi.title, testi.rtl);
    const lato = stileEditoriale(stile);
    const chip = icona ? coloreChip(await pixelIcona(icona.data, icona.impronta), lato.fascia?.fondo ?? lato.superficie, lato) : null;
    const card = PreviewBuilder.buildCard({ stile: lato, ...testi, tipo: 'editoriale', icona: !!icona, chip, area: zone.testo });
    const icone = icona && card.icona ? [{ data: icona.data, ...card.icona }] : [];
    const testo = await livello(card.ops, testi, lato, icone);
    return sharp({ create: { width: OG_W, height: OG_H, channels: 4, background: stile.fondo } })
        .composite([{ input: foto.data, raw: foto.info, left: zone.foto.x, top: 0 }, testo]);
}
