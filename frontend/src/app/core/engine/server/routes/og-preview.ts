import type { Request, Response } from 'express';
import { join } from 'node:path';
import { readFile, unlink } from 'node:fs/promises';
import { normalizeLangTag } from '../../utils/lang-tag';
import { createHash } from 'node:crypto';
import sharp, { type OverlayOptions, type Sharp, type SharpOptions } from 'sharp';
import { ContestoSito } from '../../../../site';
import { PreviewCrypto } from '../preview-crypto.server';
import { PreviewBuilder, type PreviewImage, type Riquadro } from '../preview-builder';
import type { DrawOp } from '../../services/img-draw';
import { choiceKey, type ResolvedFontChoice } from '../../font-system';
import { validateOgFontOverride } from '../font-paths';
import { cacheDir } from '../server-paths';
import { resolveAssetPath } from '../asset-mapping';
import { AssetHandler } from '../asset-handler';
import { fileExists } from '../fs-utils';
import { slugify } from '../../utils/text-fold';
import { calcContrastRatio, calcLuminance, mixHexColors, rgbToHex, toLinearChannel } from '../../utils/color';
import { backendBlobStillPresent, blobIdValido, defaultBlobUrl, defaultBlobUrlRaw, fetchBackendImage } from '../backend-blob';
import { ensureCachedImage } from '../image-cache';
import { contentFingerprint, fileFingerprint } from '../asset-fingerprint';
import { tipoDaCodice, troncaGrafemi, type OgStile } from '../../og-derivato';
import type { OgTipo } from '../../design-system-presets';
import { IMAGE_PREVIEW_VERSION, coloreChip, pixelIcona, stabile, stileOg } from '../og-design';

const OG_W = PreviewBuilder.CANVAS_WIDTH, OG_H = PreviewBuilder.CANVAS_HEIGHT;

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

/** Font non validi già segnalati, per chiave: un avviso per valore distinto e per processo, non uno per richiesta og. */
const warnedOgFonts = new Set<string>();

/** Sorgenti immagine (`id` o `blobGuid`) già segnalate come non trovate: una riga di log per sorgente, non una per richiesta di un crawler. */
const warnedMissingSources = new Set<string>();

/** Segnala (una volta per sorgente) un'immagine di anteprima che non si trova: l'og:image della pagina risponde 404. */
function warnMissingSource(ref: PreviewImageRef): void {
    const label = ref.blobGuid ? `blobGuid ${JSON.stringify(ref.blobGuid.slice(0, 64))}` : `id ${JSON.stringify(ref.id.slice(0, 64))}`;
    if (warnedMissingSources.has(label) || warnedMissingSources.size >= 100) return;
    warnedMissingSources.add(label);
    console.warn(`[og-preview] immagine non trovata (${label}): l'og:image della pagina risponde 404.`);
}

/** Il font del titolo: la chiave scelta da `og.testo`, riportata a un font del design system (solo quelli sono installati);
 *  una chiave sconosciuta vale il font dei titoli. Il valore viene dal payload: si accetta solo una chiave di font ben formata,
 *  e gli avvisi sono al più cento per processo, così un payload forgiato non riempie la memoria né il log. */
function fontTitolo(chiave: unknown, stile: OgStile): ResolvedFontChoice {
    if (typeof chiave !== 'string' || !chiave) return stile.fontTitoli;
    if (!/^[A-Za-z][A-Za-z0-9_-]{0,63}$/.test(chiave)) return stile.fontTitoli;
    const custom = ContestoSito.config.fonts.customFonts.find(f => f.key === chiave);
    const validato = custom ?? validateOgFontOverride(chiave as Parameters<typeof validateOgFontOverride>[0]);
    if (validato) return validato;
    if (warnedOgFonts.size < 100 && !warnedOgFonts.has(chiave)) {
        warnedOgFonts.add(chiave);
        console.warn(`[og-preview] og.testo: font "${chiave}" non valido: non è fra i font del gruppo font del design system (solo quelli sono installati). Uso il font dei titoli.`);
    }
    return stile.fontTitoli;
}

/** Endpoint Social Preview: genera al volo l'immagine Open Graph / Twitter Card. */
export async function ogPreviewHandler(req: Request, res: Response): Promise<void> {
    try {
        const blob = String(req.query['p'] ?? '').trim();
        if (!blob) { res.status(400).send('Missing p'); return; }

        let payload: Record<string, string>;
        try {
            payload = PreviewCrypto.decrypt(blob);
            // Il payload lo scrive l'SSR, sempre un oggetto: un JSON d'altra forma non viene da lì.
            if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('payload non oggetto');
        } catch {
            res.status(403).send('Invalid payload');
            return;
        }

        // Il ruolo della pagina sceglie l'aspetto (`ogRuoli`): pannello, navbar e `og` del ruolo.
        const stile = stileOg(typeof payload['ru'] === 'string' ? payload['ru'] : undefined);
        const testi: OgRichiesta = {
            tipo: tipoDaCodice(payload['t']),
            title: troncaGrafemi(String(payload['title'] ?? ''), 200) || ContestoSito.config.appName,
            subtitle: troncaGrafemi(String(payload['subtitle'] ?? ''), 300),
            descrizioneSito: troncaGrafemi(String(payload['ds'] ?? ''), 300),
            rtl: payload['r'] === '1',
            lang: normalizeLangTag(payload['l']) ?? '',
            fontTitolo: fontTitolo(payload['f'], stile),
        };
        const id = String(payload['id'] ?? '').trim();
        const blobGuid = String(payload['blobGuid'] ?? '').trim();
        const plain = payload['plain'] === 'true';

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
                if (faviconPath) { res.setHeader('Cache-Control', 'no-store'); res.sendFile(faviconPath); return; }
            } catch { /* best-effort: si cade sul 500 */ }
            res.status(500).send('Error generating preview');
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
    return createHash('sha1').update(stabile({ version: ContestoSito.config.version, ...dati })).digest('hex').slice(0, 16);
}

/** Card testuale. PNG di serie; JPEG quando sostituisce un'anteprima con foto, perché la pagina ha dichiarato `og:image:type`
 *  image/jpeg. */
async function renderPreviewText(res: Response, testi: OgRichiesta, stile: OgStile, format: 'png' | 'jpg' = 'png'): Promise<void> {
    const favicon = await resolveFavicon();
    const hash = chiaveCache({
        layout: PreviewBuilder.LAYOUT_VERSION, stile, ...testi, fontTitolo: choiceKey(testi.fontTitolo), favicon: favicon.fingerprint,
    });
    const cacheKey = `preview_${hash}.${format}`;
    const cacheFile = join(cacheDir, cacheKey);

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

/** Sorgente immagine risolta: un file locale (path su disco) oppure l'indirizzo di un blob del
 *  backend, scaricato solo quando l'anteprima non è già in cache. */
type ImageSource = { kind: 'path'; path: string } | { kind: 'blob'; url: string; rawUrl: string | null };

/** Stessa forma/precedenza di {@link OgImageRef} (siteBuilder.ts), duplicata qui per non
 *  accoppiare il layer server al bundle Angular. */
type PreviewImageRef = { id: string; blobGuid: string };

/** Risolve il riferimento in una sorgente: `blobGuid` è un blob del backend (un contenuto dinamico
 *  porta così la propria immagine senza registrarla a build time), con fallback all'originale solo
 *  sulla convenzione di default. `id` resta l'asset statico. */
async function resolveImageSource(ref: PreviewImageRef): Promise<ImageSource | null> {
    if (ref.blobGuid) {
        const override = ContestoSito.config.blobUrl;
        if (!blobIdValido(ref.blobGuid, !!override)) return null;
        return { kind: 'blob', url: override?.(ref.blobGuid) ?? defaultBlobUrl(ref.blobGuid), rawUrl: override ? null : defaultBlobUrlRaw(ref.blobGuid) };
    }
    const path = await resolveAssetPath(ref.id);
    return path ? { kind: 'path', path } : null;
}

/** Scarica i byte di un blob (`clientIp` va al backend in `x-forwarded-for`). Senza byte, `missing` distingue «non c'è»
 *  da «il backend non ha risposto». */
async function fetchBlob(source: { url: string; rawUrl: string | null }, clientIp: string | undefined): Promise<{ buffer: Buffer | null; missing: boolean }> {
    const primo = await fetchBackendImage(source.url, clientIp);
    if (primo.buffer || !source.rawUrl) return primo;
    return fetchBackendImage(source.rawUrl, clientIp);
}

/** Il backend non ha risposto: un 503 senza cache, che i crawler riprovano, e non un 404 che ricorderebbero come «niente
 *  immagine». */
function backendNonRaggiunto(res: Response): void {
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('Retry-After', '60');
    res.status(503).send('Backend unavailable');
}

/** Blob sparito fra il controllo dell'anteprima in cache e la sua generazione. */
class BlobNotFound extends Error { }

/** Una foto si ritaglia (`copertina`, `editoriale`) solo se è opaca, almeno 1000×600 a vista, fra 1.2:1 e 2.6:1, e se il
 *  riquadro che la riceve (`rapporto`, larghezza su altezza) ne tiene almeno il 40% di lato: un logo largo, un panorama, una
 *  schermata o un PNG trasparente ritagliati perdono proprio ciò che mostrano, e vanno interi sulla loro copia sfocata. Le misure sono quelle dopo
 *  la rotazione EXIF: una foto verticale da telefono è salvata orizzontale con l'orientamento a parte. */
export async function fotoRitagliabile(source: string | Buffer, rapporto: number): Promise<boolean> {
    const meta = await sharp(source, { autoOrient: true }).metadata();
    const { width = 0, height = 0 } = meta.autoOrient ?? meta;
    const foto = height ? width / height : 0;
    if (width < 1000 || height < 600 || foto < 1.2 || foto > 2.6) return false;
    return Math.min(rapporto / foto, foto / rapporto) >= 0.4;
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

/** Un riquadro allargato di `m` px e tenuto dentro l'immagine. */
function allarga(r: Riquadro, m: number, w: number, h: number): Riquadro {
    const x = Math.max(0, Math.floor(r.x - m)), y = Math.max(0, Math.floor(r.y - m));
    return { x, y, w: Math.min(w, Math.ceil(r.x + r.w + m)) - x, h: Math.min(h, Math.ceil(r.y + r.h + m)) - y };
}

/** Un canale sRGB a 8 bit in luce lineare, come in `calcLuminance`. */
const LINEARE = Float64Array.from({ length: 256 }, (_, v) => toLinearChannel(v / 255));

/** Il velo `alfa` provato sull'immagine come la riceve un social: velata, in JPEG di qualità bassa col colore dimezzato, e
 *  ridotta alla scala del tratto. Sui bordi netti (una scacchiera, un testo nella foto) il JPEG sporca più di quanto il margine
 *  della stima copra: finché una zona resta sotto soglia, il velo sale. */
async function veloVerificato(foto: FotoGrezza, velo: string, zone: { box: Riquadro; colore: string; soglia: number }[], alfa: number): Promise<number> {
    const RIDUZIONE = 4;
    const ch = foto.info.channels;
    const v = [1, 3, 5].map(i => parseInt(velo.slice(i, i + 2), 16));
    for (let prova = 0; prova < 8 && alfa < 1; prova++) {
        const velata = Buffer.alloc(foto.info.width * foto.info.height * 3);
        for (let i = 0, j = 0; j < velata.length; i += ch, j += 3) {
            for (let c = 0; c < 3; c++) velata[j + c] = Math.round(foto.data[i + c] * (1 - alfa) + v[c] * alfa);
        }
        const jpeg = await sharp(velata, { raw: { width: foto.info.width, height: foto.info.height, channels: 3 } })
            .jpeg({ quality: 70, chromaSubsampling: '4:2:0' }).toBuffer();
        const { data, info } = await sharp(jpeg).resize(Math.round(OG_W / RIDUZIONE), Math.round(OG_H / RIDUZIONE))
            .raw().toBuffer({ resolveWithObject: true });
        const regge = zone.every(zona => {
            const r = allarga({ x: zona.box.x / RIDUZIONE, y: zona.box.y / RIDUZIONE, w: zona.box.w / RIDUZIONE, h: zona.box.h / RIDUZIONE }, 0, info.width, info.height);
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

/** Il velo minimo che porta un testo a soglia sulla foto vera. Si guarda la zona del testo ridotta alla scala del tratto e il
 *  suo pixel al 99.5° percentile nel verso peggiore (il più chiaro sotto un testo chiaro): non il pixel peggiore, che un
 *  riflesso di pochi pixel porterebbe al massimo, non un campione a passo fisso, che perde un punto bianco. Mai sotto il 25%:
 *  su una foto molto mossa il rapporto di contrasto non coglie la trama sotto i tratti sottili. */
async function veloMisurato(foto: FotoGrezza, velo: string, zone: { box: Riquadro; colore: string; soglia: number }[]): Promise<number> {
    const RIDUZIONE = 4;
    const { data, info } = await sharp(foto.data, grezza(foto)).resize(Math.round(OG_W / RIDUZIONE), Math.round(OG_H / RIDUZIONE))
        .removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let alfa = 0.25;
    // Un margine sopra la soglia: il JPEG servito (e ricompresso dai social) sposta di qualche decimo i colori sotto il testo.
    const MARGINE = 0.25;
    for (const zona of zone) {
        const r = allarga({ x: zona.box.x / RIDUZIONE, y: zona.box.y / RIDUZIONE, w: zona.box.w / RIDUZIONE, h: zona.box.h / RIDUZIONE }, 3, info.width, info.height);
        // Luminanze in un array tipizzato, con la linearizzazione dei canali in tabella: l'hex si scrive solo per il pixel scelto.
        const l = new Float64Array(r.w * r.h);
        const pos = new Int32Array(r.w * r.h);
        let n = 0;
        for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) {
                const i = (y * info.width + x) * info.channels;
                l[n] = 0.2126 * LINEARE[data[i]] + 0.7152 * LINEARE[data[i + 1]] + 0.0722 * LINEARE[data[i + 2]];
                pos[n++] = i;
            }
        }
        if (!n) continue;
        // Il verso peggiore: sotto un testo più chiaro del velo conta il pixel più chiaro, e viceversa.
        const testoChiaro = calcLuminance(zona.colore) > calcLuminance(velo);
        const ordine = Array.from({ length: n }, (_, k) => k).sort((a, b) => testoChiaro ? l[a] - l[b] : l[b] - l[a]);
        const scelto = pos[ordine[Math.min(n - 1, Math.floor(n * 0.995))]];
        const peggiore = rgbToHex(data[scelto], data[scelto + 1], data[scelto + 2]);
        let a = alfa;
        while (a < 1 && calcContrastRatio(zona.colore, mixHexColors(peggiore, velo, a)) < zona.soglia + MARGINE) a += 0.01;
        alfa = Math.max(alfa, a);
    }
    // A velo pieno il contrasto è quello garantito sulla superficie del tema.
    return Math.min(1, alfa);
}

/** Variante con foto: `scheda` (foto intera su fondo sfocato, marchio e badge del tema), `copertina` (foto a riempimento, velo
 *  misurato, testo centrato) o `editoriale` (testo sulla superficie da un lato, foto dall'altro). */
async function renderPreviewWithImage(res: Response, ref: PreviewImageRef, testi: OgRichiesta, stile: OgStile, plain: boolean, clientIp: string | undefined): Promise<void> {
    const source = await resolveImageSource(ref);
    if (!source) { warnMissingSource(ref); res.status(404).send('Asset not found'); return; }
    // Impronta: del contenuto per un file locale (un'immagine cambiata sotto lo stesso id rigenera
    // l'anteprima), dell'indirizzo per un blob (lo slug non cambia mai contenuto).
    const sourceFingerprint = source.kind === 'path' ? await fileFingerprint(source.path) : contentFingerprint(Buffer.from(source.url));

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
    const cacheFile = join(cacheDir, cacheKey);

    // Blob senza anteprima in cache: si scarica qui, fuori dagli slot dei job sharp, e un blob assente è un 404.
    // Con l'anteprima in cache il backend conferma che il blob c'è ancora: uno cancellato non resta in anteprima.
    let blobBuffer: Buffer | null = null;
    if (source.kind === 'blob' && await fileExists(cacheFile)) {
        if (!(await backendBlobStillPresent(source.url, clientIp))) {
            await unlink(cacheFile).catch(() => { /* già tolto */ });
            warnMissingSource(ref); res.status(404).send('Asset not found'); return;
        }
    } else if (source.kind === 'blob') {
        const scaricato = await fetchBlob(source, clientIp);
        blobBuffer = scaricato.buffer;
        if (!blobBuffer && !scaricato.missing) { backendNonRaggiunto(res); return; }
        if (!blobBuffer) { warnMissingSource(ref); res.status(404).send('Asset not found'); return; }
    }

    try {
        await ensureCachedImage(cacheFile, cacheKey, async (tmpFile) => {
            // L'anteprima può essere sparita dopo il controllo sopra (sweep): il blob si scarica ora.
            if (source.kind === 'blob') blobBuffer ??= (await fetchBlob(source, clientIp)).buffer;
            const sharpSource: string | Buffer | null = source.kind === 'path' ? source.path : blobBuffer;
            if (!sharpSource) throw new BlobNotFound();
            const icona = favicon.path ? { data: await readFile(favicon.path), impronta: favicon.fingerprint } : null;
            const out = await componiFoto(sharpSource, isSvg, testi, plain, icona, stile);
            await out.jpeg({ quality: 85, mozjpeg: true }).toFile(tmpFile);
        });
    } catch (err) {
        if (err instanceof BlobNotFound) { warnMissingSource(ref); res.status(404).send('Asset not found'); return; }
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
    const w = tipo === 'copertina' ? OG_W : larghezzaEditoriale(title).foto;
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

/** Larghezza del testo e della foto nell'`editoriale`: più spazio al testo quando il titolo è lungo. */
function larghezzaEditoriale(title: string): { testo: number; foto: number } {
    const testo = Math.round(OG_W * (Array.from(title).length > 40 ? 0.66 : 0.58));
    return { testo, foto: OG_W - testo };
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
        const m = PreviewBuilder.MARGINE;
        const iconSize = Math.round(OG_H * 0.22);
        const pad = Math.round(iconSize * 0.14);
        const ops: DrawOp[] = [];
        const icone: PreviewImage[] = [];
        const mostraIcona = stile.marchio.icona && icona;
        const xIcona = testi.rtl ? OG_W - m - iconSize - pad : m + pad;
        if (mostraIcona) {
            // Sopra una foto la chip c'è sempre, del colore su cui l'icona si legge di più.
            const chip = coloreChip(await pixelIcona(icona.data, icona.impronta), null, stile) ?? stile.superficie;
            ops.push({ kind: 'rect', x: xIcona - pad, y: m, w: iconSize + 2 * pad, h: iconSize + 2 * pad, fill: chip, radius: Math.round(stile.raggioPiccolo * 1.5), ombra: stile.ombre.pannello });
            icone.push({ data: icona.data, x: xIcona, y: m + pad, w: iconSize, h: iconSize });
        }
        const cy = m + pad + iconSize / 2;
        const gap = Math.round(iconSize * 0.2);
        const inizio = mostraIcona ? (testi.rtl ? xIcona - pad - gap : xIcona + iconSize + pad + gap) : (testi.rtl ? OG_W - m : m);
        const badge = PreviewBuilder.buildBadge(stile, testi.title, testi.subtitle, testi.fontTitolo, testi.rtl,
            { x: inizio, cy, maxW: testi.rtl ? inizio - m : OG_W - m - inizio }, testi.lang);
        ops.push(...badge.ops);
        composites.push(await livello(ops, testi, stile, icone));
    }
    return composites.length ? sharp(foto.data, grezza(foto)).composite(composites) : sharp(foto.data, grezza(foto));
}

/** La soglia di contrasto di un testo in grassetto di `size` px: 3:1 se è testo grande (14pt in grassetto, 18.66px) anche
 *  nella miniatura di un feed, larga circa 500px; 4.5:1 altrimenti. */
function sogliaTesto(size: number): number {
    return size * 500 / OG_W >= 18.66 ? 3 : 4.5;
}

/** Il piano della `copertina` (la foto a tutta pagina, da `fotoPerTipo`, un velo del fondo del tema dosato
 *  sulla foto vera e una vignetta dello stesso colore verso i bordi, il testo centrato coi colori del fondo): la foto, il velo dosato (velo pieno e vignetta), il testo impaginato e le zone che il
 *  velo deve portare a soglia. Separato dalla composizione perché il controllo `og-check` misuri il contrasto sotto il testo. */
export async function pianoCopertina(foto: FotoGrezza, testi: OgRichiesta, icona: Icona, stile: OgStile): Promise<{
    foto: FotoGrezza; stile: OgStile; card: ReturnType<typeof PreviewBuilder.buildCard>; velo: DrawOp[];
    zone: { box: Riquadro; colore: string; soglia: number }[];
}> {
    // Il velo è la superficie su cui il tema ha calcolato titolo, testo e accento: il pannello se c'è (anche di un altro tono
    // rispetto alla pagina), altrimenti il fondo.
    const sopra: OgStile = { ...stile, riquadro: null, fascia: null, fondo: stile.superficie };
    const chip = icona ? coloreChip(await pixelIcona(icona.data, icona.impronta), null, sopra) : null;
    const card = PreviewBuilder.buildCard({ stile: sopra, ...testi, tipo: 'copertina', icona: !!icona, chip, sopraFoto: true });
    const zone = [
        ...(card.titolo ? [{ box: card.titolo, colore: sopra.titolo, soglia: sogliaTesto(card.misure.titolo) }] : []),
        ...(card.nome ? [{ box: card.nome, colore: sopra.titolo, soglia: sogliaTesto(card.misure.nome ?? 0) }] : []),
        ...(card.testo ? [{ box: card.testo, colore: sopra.testo, soglia: 4.5 }] : []),
    ];
    const alfa = await veloVerificato(foto, sopra.fondo, zone, await veloMisurato(foto, sopra.fondo, zone));
    const velo: DrawOp[] = [
        { kind: 'rect', x: 0, y: 0, w: OG_W, h: OG_H, fill: sopra.fondo, opacity: alfa },
        // La vignetta aggiunge velo solo verso i bordi: il contrasto può solo salire.
        { kind: 'radial', x: 0, y: 0, w: OG_W, h: OG_H, color: sopra.fondo, from: 0, to: Math.min(0.35, 1 - alfa), r0: OG_W * 0.35, r1: OG_W * 0.75 },
    ];
    return { foto, stile: sopra, card, velo, zone };
}

/** `editoriale`: il testo sulla superficie del tema da un lato (più largo con un titolo lungo), la foto ritagliata dall'altro;
 *  il testo non tocca la foto. Specchiata per le lingue da destra a sinistra. */
async function componiEditoriale(foto: FotoGrezza, testi: OgRichiesta, icona: Icona, stile: OgStile): Promise<Sharp> {
    const { testo: larghezzaTesto, foto: larghezzaFoto } = larghezzaEditoriale(testi.title);
    const xTesto = testi.rtl ? larghezzaFoto : 0;
    const xFoto = testi.rtl ? 0 : larghezzaTesto;
    // Il pannello occupa tutta la metà del testo, a filo con la foto: un riquadro staccato dai bordi lascerebbe una striscia di
    // fondo fra pannello e foto.
    const lato: OgStile = stile.riquadro ? { ...stile, fondo: stile.riquadro.colore, riquadro: null } : stile;
    const chip = icona ? coloreChip(await pixelIcona(icona.data, icona.impronta), lato.fascia?.fondo ?? lato.superficie, lato) : null;
    const card = PreviewBuilder.buildCard({ stile: lato, ...testi, tipo: 'editoriale', icona: !!icona, chip, area: { x: xTesto, y: 0, w: larghezzaTesto, h: OG_H } });
    const icone = icona && card.icona ? [{ data: icona.data, ...card.icona }] : [];
    const testo = await livello(card.ops, testi, lato, icone);
    return sharp({ create: { width: OG_W, height: OG_H, channels: 4, background: stile.fondo } })
        .composite([{ input: foto.data, raw: foto.info, left: xFoto, top: 0 }, testo]);
}
