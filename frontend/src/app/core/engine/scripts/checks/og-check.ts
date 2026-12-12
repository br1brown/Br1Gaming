/** Controllo delle og:image: le impaginazioni ricavate dal design system reggono su ogni preset dell'Engine, con brand difficili (giallo,
 *  grigio medio, lime), in tono chiaro e scuro, con testi brevi, lunghi, senza descrizione, da destra a sinistra, con emoji, e
 *  sopra foto chiare, scure, mosse, trasparenti, panoramiche e schermate. Fallisce su testo che esce dal suo spazio, contrasto
 *  sotto soglia (sulla foto, misurato sul JPEG ricodificato com'è servito), icona sotto 3:1 su ciò che ha sotto, misure sotto i
 *  minimi. Prova solo il codice dell'Engine: preset, font, icone, foto e nome del sito sono di prova, mai quelli del progetto,
 *  così il risultato non cambia col design system, l'icona o le foto di un figlio. Con `OG_CHECK_OUT=<cartella>` salva anche
 *  un campione di immagini da guardare.
 *  Uso: tsx og-check.ts (wrapper: scripts/test/og-check.sh). */

// Richiesto per importare site.ts fuori da un bundle Angular (vedi site-builder-invariants.ts).
import '@angular/compiler';
import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import sharp, { type Sharp } from 'sharp';
import { computePaletteCached, siteOverrides } from '../../color-system';
import { extendDesignSystem, risolviAspetto, type Aspetto, type DesignSystemFactory, type OgTipo } from '../../design-system-presets';
import { componiTestiOg, derivaOg, isRtl, type OgStile, type OgTono } from '../../og-derivato';
import { PreviewBuilder, type Riquadro } from '../../server/preview-builder';
import { coloreChip, pixelIcona, quotaLeggibile } from '../../server/og-design';
import { componiFoto, fotoPerTipo, livello, pianoCopertina, type OgRichiesta } from '../../server/routes/og-preview';
import type { SiteConfig } from '../../siteBuilder';
import { SystemFont, type ResolvedFontChoice } from '../../font-system';
import { registerCanvasFonts } from '../../server/canvas-fonts';
import { customFontFacePath } from '../../server/font-paths';
import { systemFontSource } from '../../server/system-font-paths';
import { ensureSystemFontSources } from '../build/system-font-files';
import type { DrawOp } from '../../services/img-draw';
import { calcContrastRatio, rgbToHex } from '../../utils/color';
import { ariaDesignSystem } from '../../../../components/shared/design-systems/engine/aria.design-system';
import { cartaDesignSystem } from '../../../../components/shared/design-systems/engine/carta.design-system';
import { giornoDesignSystem } from '../../../../components/shared/design-systems/engine/giorno.design-system';
import { notteDesignSystem } from '../../../../components/shared/design-systems/engine/notte.design-system';
import { lanternaDesignSystem } from '../../../../components/shared/design-systems/engine/lanterna.design-system';
import { ombraDesignSystem } from '../../../../components/shared/design-systems/engine/ombra.design-system';
import { lavagnaDesignSystem } from '../../../../components/shared/design-systems/engine/lavagna.design-system';
import { muroDesignSystem } from '../../../../components/shared/design-systems/engine/muro.design-system';

const W = PreviewBuilder.CANVAS_WIDTH, H = PreviewBuilder.CANVAS_HEIGHT;
const OUT = process.env['OG_CHECK_OUT'];
if (OUT) mkdirSync(OUT, { recursive: true });

let failures = 0, prove = 0;
function fail(caso: string, message: string): void {
    if (failures < 60) console.error(`[og-check] ${caso}: ${message}`);
    failures++;
}

const PRESET: Record<string, DesignSystemFactory> = {
    aria: ariaDesignSystem, carta: cartaDesignSystem, giorno: giornoDesignSystem, notte: notteDesignSystem,
    lanterna: lanternaDesignSystem, ombra: ombraDesignSystem, lavagna: lavagnaDesignSystem, muro: muroDesignSystem,
};
const BRAND = { giallo: '#f5d000', grigio: '#808080', lime: '#a3e635' };

interface Variante { nome: string; aspetto: Aspetto; stile: OgStile }

/** Font di tutte le prove: i preset chiedono font diversi, che qui non sono tutti installati, e la misura deve essere
 *  quella del disegno. */
const FONT_PROVA = SystemFont.SourceSans;
/** Nome del sito nelle prove. */
const APP_NAME = 'Sito di prova';

/** Il design system col font di prova. */
function variante(nome: string, aspetto: Aspetto): Variante | null {
    let palette;
    try {
        palette = computePaletteCached(aspetto.colori.brand, siteOverrides({ aspetto } as SiteConfig), aspetto.tono.visibili);
    } catch (err) {
        // Una palette degenere ferma già il build del tema: qui non è un'og:image da controllare.
        console.log(`[og-check] ${nome}: palette degenere, saltato (${(err as Error).message.split('\n')[0]})`);
        return null;
    }
    const conFont = (s: OgStile): OgStile => ({ ...s, fontTitoli: FONT_PROVA, fontCorpo: FONT_PROVA });
    return { nome, aspetto, stile: conFont(derivaOg(aspetto, palette)) };
}

function varianti(): Variante[] {
    const out: Variante[] = [];
    for (const [nome, factory] of Object.entries(PRESET)) {
        for (const tono of ['light', 'dark'] as OgTono[]) {
            for (const [nomeBrand, brand] of [['proprio', undefined], ...Object.entries(BRAND)] as [string, string | undefined][]) {
                const patch = { tono: { sito: tono }, ...(brand ? { colori: { brand } } : {}) };
                const v = variante(`${nome}/${tono}/${nomeBrand}`, risolviAspetto(extendDesignSystem(factory, patch)()));
                if (v) out.push(v);
                const b = variante(`${nome}/${tono}/${nomeBrand}/fondo-brand`, risolviAspetto(extendDesignSystem(factory, { ...patch, og: { fondo: 'brand' } })()));
                if (b) out.push(b);
                // Un ruolo che spegne pannello e navbar (come `naked`): l'og:image senza riquadro né fascia.
                if (nomeBrand === 'proprio') {
                    const a = risolviAspetto(extendDesignSystem(factory, patch)());
                    const nudo = variante(`${nome}/${tono}/ruolo-nudo`, { ...a, pannello: false, navbar: { ...a.navbar, show: false } });
                    if (nudo) out.push(nudo);
                }
            }
        }
    }
    // Titoli tutto maiuscolo con spaziatura larga: maiuscolo secondo la lingua, spazio dopo l'ultima lettera.
    const maiuscolo = variante('aria/maiuscolo', risolviAspetto(extendDesignSystem(PRESET['aria'],
        { font: { stile: { titoli: { textTransform: 'uppercase', letterSpacing: '0.2em' } } } })()));
    if (maiuscolo) out.push(maiuscolo);
    return out;
}

const TESTI: Record<string, { home: boolean; title: string; description: string | null; lang: string }> = {
    home: { home: true, title: '', description: 'Il sito che racconta il progetto, con le novità e i contatti.', lang: 'it' },
    breve: { home: false, title: 'Contatti', description: 'Scrivici o passa a trovarci.', lang: 'it' },
    lungo: { home: false, title: 'Come abbiamo ristrutturato la vecchia stazione ferroviaria del paese — una storia lunga tre anni', description: 'Progetto, cantiere, intoppi e la festa di inaugurazione con tutto il quartiere, raccontati da chi c\'era dall\'inizio alla fine dei lavori.', lang: 'it' },
    parolaLunga: { home: false, title: 'Precipitevolissimevolmente supercalifragilistichespiralidosamente', description: 'Una parola che non sta su una riga.', lang: 'it' },
    senzaDescrizione: { home: false, title: 'Galleria fotografica', description: null, lang: 'it' },
    rtl: { home: false, title: 'مرحبا بكم في موقعنا الجديد', description: 'نص تجريبي للتحقق من الاتجاه من اليمين إلى اليسار', lang: 'ar' },
    emoji: { home: false, title: '🎉 Festa di primavera 🌸 al parco grande', description: 'Musica, giochi e merenda per tutti.', lang: 'it' },
    // Un titolo ostile (segni combinanti impilati, caratteri di controllo e invisibili) e nessuna lingua valida.
    ostile: { home: false, title: ('Z' + '\u0336\u0300\u0301\u0302\u0303\u0304\u0305\u0306\u0307\u0308').repeat(20) + '\u0000\u0007\u200b\ue000 fine',
        description: '\u200b\u2060', lang: '' },
};

/** Testi composti come li compone l'SSR, per un tipo forzato. */
function richiesta(v: Variante, nome: string, tipo: OgTipo): OgRichiesta {
    const t = TESTI[nome];
    const aspetto: Aspetto = { ...v.aspetto, og: { ...v.aspetto.og, tipo } };
    const testi = componiTestiOg({
        aspetto, appName: APP_NAME, pageTitle: t.title, description: t.description,
        descrizioneSito: 'Il sito di prova del template, con tutto quello che serve.', lang: t.lang, home: t.home, titleFromLoader: false,
    });
    return { tipo, title: testi.title, subtitle: testi.subtitle, descrizioneSito: testi.descrizioneSito, rtl: isRtl(t.lang), lang: t.lang, fontTitolo: v.stile.fontTitoli };
}

/** I testi dentro la loro zona: nessuna riga oltre i bordi (con un margine), nessuna sotto il fondo. */
function controllaTesti(caso: string, ops: readonly DrawOp[], zona: Riquadro, stile: OgStile, fontTitolo: OgStile['fontTitoli']): void {
    const misuraTitolo = PreviewBuilder.misura(fontTitolo, stile.stileTitoli.spaziatura);
    const misuraCorpo = PreviewBuilder.misura(stile.fontCorpo);
    for (const op of ops) {
        if (op.kind !== 'text') continue;
        const w = (op.titoli ? misuraTitolo : misuraCorpo)(op.text, op.size, op.weight >= 600);
        const x0 = op.align === 'center' ? op.x - w / 2 : op.align === 'right' ? op.x - w : op.x;
        if (x0 < zona.x + 16 - 0.5 || x0 + w > zona.x + zona.w - 16 + 0.5) fail(caso, `«${op.text.slice(0, 30)}» esce dai lati (${Math.round(x0)}…${Math.round(x0 + w)})`);
        if (op.y > zona.y + zona.h - 8) fail(caso, `«${op.text.slice(0, 30)}» esce dal fondo (y ${Math.round(op.y)})`);
        if (op.size < PreviewBuilder.MIN_TESTO) fail(caso, `testo a ${op.size}px, sotto ${PreviewBuilder.MIN_TESTO}`);
    }
}

/** Contrasto dei colori piatti: testo e titolo sulla loro superficie, accento a 3:1. */
function controllaColori(caso: string, s: OgStile): void {
    const superficie = s.riquadro?.colore ?? s.fondo;
    if (calcContrastRatio(s.titolo, superficie) < 4.5) fail(caso, `titolo ${s.titolo} su ${superficie}: ${calcContrastRatio(s.titolo, superficie).toFixed(2)}:1`);
    if (calcContrastRatio(s.testo, superficie) < 4.5) fail(caso, `testo ${s.testo} su ${superficie}: ${calcContrastRatio(s.testo, superficie).toFixed(2)}:1`);
    if (calcContrastRatio(s.titolo, s.superficie) < 4.5) fail(caso, `titolo ${s.titolo} sulla superficie ${s.superficie} (badge)`);
    if (calcContrastRatio(s.testo, s.superficie) < 4.5) fail(caso, `testo ${s.testo} sulla superficie ${s.superficie} (badge)`);
    if (s.accento && calcContrastRatio(s.accento, s.superficie) < 3) fail(caso, `accento ${s.accento} su ${s.superficie} sotto 3:1`);
    if (s.fascia && calcContrastRatio(s.fascia.testo, s.fascia.fondo) < 4.5) fail(caso, `nome ${s.fascia.testo} sulla fascia ${s.fascia.fondo}`);
}

/** Il marchio si legge su ciò che ha sotto, o sulla sua chip: almeno metà dei pixel a 3:1 (un'icona metà bianca e metà nera
 *  non può fare di più). Un'icona che non arriva a metà su nessun colore è un limite dell'icona, non dell'impaginazione. */
function controllaMarchio(caso: string, pixel: readonly string[] | null, sotto: string | null, s: OgStile): void {
    if (!pixel) return;
    const chip = coloreChip(pixel, sotto, s);
    const fondo = chip ?? sotto!;
    const quota = quotaLeggibile(pixel, fondo);
    const possibile = Math.max(...[s.superficie, s.fondo, '#ffffff', '#111111'].map(c => quotaLeggibile(pixel, c)));
    if (quota < Math.min(0.5, possibile - 0.15)) fail(caso, `icona leggibile al ${Math.round(quota * 100)}% su ${fondo}`);
}

/** Generatore pseudo-casuale col seme fisso: gli sfondi di prova sono gli stessi a ogni esecuzione. */
function generatore(seme: number): () => number {
    return () => {
        seme = (seme + 0x6D2B79F5) | 0;
        let t = Math.imul(seme ^ (seme >>> 15), 1 | seme);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

/** Icone di prova accanto a quella del sito: nera, bianca, metà e metà, ognuna su fondo trasparente. */
async function iconeDiProva(): Promise<Record<string, Buffer>> {
    const disegna = (colore: (x: number) => number[]) => {
        const n = 96, d = Buffer.alloc(n * n * 4);
        for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
            const i = (y * n + x) * 4;
            if ((x - n / 2) ** 2 + (y - n / 2) ** 2 > (n / 2.4) ** 2) continue;
            const [r, g, b] = colore(x);
            d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
        }
        return sharp(d, { raw: { width: n, height: n, channels: 4 } }).png().toBuffer();
    };
    return {
        nera: await disegna(() => [17, 17, 17]),
        bianca: await disegna(() => [250, 250, 250]),
        bicolore: await disegna(x => x < 48 ? [250, 250, 250] : [17, 17, 17]),
    };
}

/** Sfondi di prova generati: nessun file da versionare. */
async function sfondi(): Promise<Record<string, Buffer>> {
    const caso = generatore(2026);
    const rumore = (w: number, h: number, base: number, ampiezza: number, alpha = false): Buffer => {
        const ch = alpha ? 4 : 3;
        const d = Buffer.alloc(w * h * ch);
        for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
            const i = (y * w + x) * ch;
            const onda = Math.sin(x / 37) * Math.cos(y / 23);
            for (let c = 0; c < 3; c++) d[i + c] = Math.max(0, Math.min(255, base + ampiezza * (onda + (caso() - 0.5) * 1.6) + c * 12));
            if (alpha) d[i + 3] = (x - w / 2) ** 2 + (y - h / 2) ** 2 < (Math.min(w, h) / 3) ** 2 ? 255 : 0;
        }
        return d;
    };
    const jpg = async (w: number, h: number, base: number, amp: number) => sharp(rumore(w, h, base, amp), { raw: { width: w, height: h, channels: 3 } }).jpeg().toBuffer();
    return {
        chiara: await jpg(1600, 1000, 215, 25),
        scura: await jpg(1600, 1000, 35, 20),
        mossa: await jpg(1600, 1000, 128, 120),
        logoTrasparente: await sharp(rumore(800, 800, 60, 30, true), { raw: { width: 800, height: 800, channels: 4 } }).png().toBuffer(),
        panorama: await jpg(3600, 900, 150, 60),
        schermata: await jpg(1170, 2532, 240, 10),
        piccola: await jpg(640, 400, 128, 90),
        // Bordi netti ad alto contrasto: il JPEG 4:2:0 li sporca più di ogni foto.
        scacchiera: await sharp(Buffer.from(Array.from({ length: 1600 * 900 }, (_, i) => ((i % 1600 >> 3) + (Math.floor(i / 1600) >> 3)) % 2 ? [255, 255, 255] : [0, 0, 0]).flat()),
            { raw: { width: 1600, height: 900, channels: 3 } }).png().toBuffer(),
        // Un'immagine sottilissima: ridotta per riempire il riquadro varrebbe milioni di pixel.
        sottile: await sharp({ create: { width: 4000, height: 1, channels: 3, background: { r: 200, g: 30, b: 30 } } }).png().toBuffer(),
    };
}

/** Riduzione alla scala del tratto, la stessa del velo: un pixel ogni 4, il tratto di un testo da 30px. */
const SCALA = 4;

/** Il pixel al 99.5° percentile peggiore sotto un testo, letto dal JPEG come lo vede chi riceve l'anteprima. */
function contrastoSulJpeg(data: Buffer, ch: number, w: number, h: number, box: Riquadro, colore: string): number {
    const valori: number[] = [];
    for (let y = Math.max(0, Math.floor(box.y / SCALA)); y < Math.min(h, (box.y + box.h) / SCALA); y++) {
        for (let x = Math.max(0, Math.floor(box.x / SCALA)); x < Math.min(w, (box.x + box.w) / SCALA); x++) {
            const i = (y * w + x) * ch;
            valori.push(calcContrastRatio(colore, rgbToHex(data[i], data[i + 1], data[i + 2])));
        }
    }
    valori.sort((a, b) => a - b);
    return valori.length ? valori[Math.floor(valori.length * 0.005)] : 21;
}

async function salva(nome: string, img: Sharp | Buffer): Promise<void> {
    if (!OUT) return;
    await (Buffer.isBuffer(img) ? sharp(img) : img).jpeg({ quality: 85 }).toFile(join(OUT, `${nome.replace(/[^\w-]+/g, '_')}.jpg`));
}

/** Con `OG_CHECK_FONTS=1`: ogni `SystemFont` come font del titolo e del testo, sul primo preset di prova. Scarica i
 *  pacchetti dei font che mancano (come `generate:statics`), quindi è a richiesta e non nella CI. */
async function provaFont(v: Variante, icona: Buffer): Promise<void> {
    for (const font of Object.values(SystemFont)) {
        const scelta: ResolvedFontChoice = font;
        const stile: OgStile = { ...v.stile, fontTitoli: scelta, fontCorpo: scelta };
        for (const tipo of ['copertina', 'editoriale', 'scheda'] as OgTipo[]) {
            for (const nome of ['home', 'lungo', 'parolaLunga', 'emoji']) {
                prove++;
                const testi = { ...richiesta({ ...v, stile }, nome, tipo), fontTitolo: scelta };
                const card = PreviewBuilder.buildCard({ stile, ...testi, icona: true, chip: null });
                controllaTesti(`font ${font} ${tipo} ${nome}`, card.ops, { x: 0, y: 0, w: W, h: H }, stile, scelta);
                if (OUT && nome === 'lungo' && tipo !== 'scheda') {
                    const images = card.icona ? [{ data: icona, ...card.icona }] : [];
                    const r = await PreviewBuilder.rasterize(W, H, card.ops, scelta, images, scelta);
                    await salva(`font-${font}-${tipo}`, sharp(r.data, { raw: { width: W, height: H, channels: 4 } }));
                }
            }
        }
    }
}

// tsx transpila a CJS: niente top-level await.
async function main(): Promise<void> {
    // Il font di prova (e con OG_CHECK_FONTS=1 tutti i SystemFont), registrato prima di ensureFonts: scarica i pacchetti che
    // mancano, come generate:statics.
    const tutti = process.env['OG_CHECK_FONTS'] ? Object.values(SystemFont) : [FONT_PROVA];
    for (const avviso of await ensureSystemFontSources(tutti, process.cwd())) console.warn(`[og-check] ${avviso}`);
    const esito = registerCanvasFonts(tutti, [], customFontFacePath, f => systemFontSource(f) ?? f);
    for (const f of esito.failures ?? []) console.warn(`[og-check] ${f}`);
    PreviewBuilder.ensureFonts();
    const icone = await iconeDiProva();
    const pixel: Record<string, string[] | null> = {};
    for (const [nome, data] of Object.entries(icone)) pixel[nome] = await pixelIcona(data, `prova:${nome}`);
    const tutte = varianti();
    const campioni = new Set(['aria/light/proprio', 'aria/light/giallo', 'notte/dark/grigio', 'lavagna/light/lime', 'aria/light/grigio/fondo-brand', 'ombra/dark/proprio/fondo-brand']);

    // Card testuali: ogni variante, ogni tipo, ogni testo.
    for (const v of tutte) {
        for (const tipo of ['copertina', 'editoriale', 'scheda'] as OgTipo[]) {
            const caso0 = `${v.nome} ${tipo}`;
            controllaColori(caso0, v.stile);
            for (const [nome, p] of Object.entries(pixel)) {
                controllaMarchio(`${caso0} icona:${nome}`, p, v.stile.fascia?.fondo ?? v.stile.riquadro?.colore ?? v.stile.fondo, v.stile);
                controllaMarchio(`${caso0} icona:${nome} su foto`, p, null, v.stile);
            }
            for (const nome of Object.keys(TESTI)) {
                prove++;
                const caso = `${caso0} ${nome}`;
                const testi = richiesta(v, nome, tipo);
                const card = PreviewBuilder.buildCard({ stile: v.stile, ...testi, icona: true, chip: null });
                controllaTesti(caso, card.ops, { x: 0, y: 0, w: W, h: H }, v.stile, testi.fontTitolo);
                if (card.misure.icona !== null && card.misure.icona < PreviewBuilder.MIN_ICONA) fail(caso, `icona a ${card.misure.icona}px`);
                if (card.misure.nome !== null && card.misure.nome < PreviewBuilder.MIN_NOME) fail(caso, `nome a ${card.misure.nome}px`);
                if (OUT && (campioni.has(v.nome) || v.nome === 'aria/maiuscolo') && ['home', 'lungo', 'rtl', 'ostile'].includes(nome)) {
                    const r = await PreviewBuilder.rasterize(W, H, card.ops, v.stile.fontCorpo, [], testi.fontTitolo);
                    await salva(`testo-${v.nome}-${tipo}-${nome}`, sharp(r.data, { raw: { width: W, height: H, channels: 4 } }));
                }
            }
        }
    }

    // Foto: le varianti di campione, ogni sfondo, ogni tipo, due testi.
    const foto = await sfondi();
    const icona = { data: icone['bicolore'], impronta: null };
    for (const v of tutte.filter(x => campioni.has(x.nome))) {
        for (const [nomeFoto, src] of Object.entries(foto)) {
            for (const tipo of ['copertina', 'editoriale', 'scheda'] as OgTipo[]) {
                for (const nome of ['breve', 'lungo']) {
                    prove++;
                    const caso = `${v.nome} foto:${nomeFoto} ${tipo} ${nome}`;
                    const testi = richiesta(v, nome, tipo);
                    try {
                        const out = await componiFoto(src, false, testi, false, icona, v.stile);
                        const { info } = await out.clone().raw().toBuffer({ resolveWithObject: true });
                        if (info.width !== W || info.height !== H) fail(caso, `misura ${info.width}×${info.height}`);
                        const piano = tipo === 'copertina' ? await pianoCopertina(await fotoPerTipo(src, false, 'copertina', testi.title, v.stile.fondo), testi, icona, v.stile) : null;
                        if (piano) {
                            // Il contrasto si misura sullo sfondo velato senza testo, ricodificato come lo servirebbe un social.
                            const sfondo = await sharp(piano.foto.data, { raw: piano.foto.info }).composite([await livello(piano.velo, testi, piano.stile)])
                                .jpeg({ quality: 70, chromaSubsampling: '4:2:0' }).toBuffer();
                            const { data, info: i2 } = await sharp(sfondo).resize(Math.round(W / SCALA), Math.round(H / SCALA))
                                .removeAlpha().raw().toBuffer({ resolveWithObject: true });
                            for (const z of piano.zone) {
                                const c = contrastoSulJpeg(data, i2.channels, i2.width, i2.height, z.box, z.colore);
                                if (c < z.soglia) fail(caso, `contrasto ${c.toFixed(2)}:1 sotto ${z.soglia}:1 (zona ${Math.round(z.box.x)},${Math.round(z.box.y)} ${Math.round(z.box.w)}×${Math.round(z.box.h)})`);
                            }
                            controllaTesti(caso, piano.card.ops, { x: 0, y: 0, w: W, h: H }, piano.stile, testi.fontTitolo);
                        }
                        if (nome === 'lungo' || nomeFoto === 'mossa') await salva(`foto-${v.nome}-${nomeFoto}-${tipo}-${nome}`, out);
                    } catch (err) {
                        fail(caso, `errore: ${(err as Error).message}`);
                    }
                }
            }
        }
    }

    if (process.env['OG_CHECK_FONTS']) await provaFont(tutte[0], icone['bicolore']);

    if (failures) {
        console.error(`[og-check] ${failures} problemi su ${prove} prove${failures > 60 ? ' (mostrati i primi 60)' : ''}.`);
        process.exit(1);
    }
    console.log(`[og-check] OK — ${prove} prove su ${tutte.length} varianti di design system, nessun problema.`);
}

main().catch(err => { console.error('[og-check]', err); process.exit(1); });
