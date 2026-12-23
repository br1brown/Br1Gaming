import { calcContrastRatio, calcLuminance, mixHexColors, rgbToHex, toLinearChannel } from '../utils/color';
import type { OgStile } from '../og-derivato';
import type { ResolvedFontChoice } from '../font-system';
import type { DrawOp } from './img-draw';
import { buildOgBadge, buildOgCard, MISURE_BADGE, OG_MISURE, telaAlta, type MisureBadge, type OgCard, type OgMotore, type Riquadro, type Tela } from './og-card';

/** Le card sopra o accanto a una foto: ritaglio, velo, chip e badge. Pura come `og-card.ts`: le foto le apre chi la usa (sharp sul
 *  server, il canvas nel browser) e qui arrivano i pixel. */

/** I testi e il font del titolo di una card, uguali con e senza foto. */
export interface OgTestiCard {
    title: string;
    subtitle: string;
    descrizioneSito: string;
    rtl: boolean;
    lang: string;
    fontTitolo: ResolvedFontChoice;
}

/** Pixel a 8 bit per canale (3 o 4 canali, l'alfa si ignora). */
export interface Pixel { data: ArrayLike<number>; w: number; h: number; ch: number }

/** La zona di un testo sopra una foto, col colore del testo e il contrasto che il velo deve garantirgli. */
export interface ZonaTesto { box: Riquadro; colore: string; soglia: number }

/** Una foto si ritaglia solo se è almeno 1000×600 a vista, fra 1.2:1 e 2.6:1, e se il riquadro che la riceve (`rapporto`,
 *  larghezza su altezza) ne tiene almeno il 40% di lato: un logo largo, un panorama o una schermata ritagliati perdono proprio
 *  ciò che mostrano, e vanno interi sulla loro copia sfocata. */
export function misureRitagliabili(width: number, height: number, rapporto: number): boolean {
    const foto = height ? width / height : 0;
    if (width < 1000 || height < 600 || foto < 1.2 || foto > 2.6) return false;
    return Math.min(rapporto / foto, foto / rapporto) >= 0.4;
}

/** I colori dei pixel opachi (RGBA), la base della regola di contrasto di un'icona; `null` se non ce ne sono. */
export function coloriOpachi(rgba: ArrayLike<number>): string[] | null {
    const out: string[] = [];
    for (let i = 0; i < rgba.length; i += 4) if (rgba[i + 3] >= 128) out.push(rgbToHex(rgba[i], rgba[i + 1], rgba[i + 2]));
    return out.length ? out : null;
}

/** Quota di pixel dell'icona che reggono 3:1 su `fondo`. */
export function quotaLeggibile(pixel: readonly string[], fondo: string): number {
    let ok = 0;
    for (const p of pixel) if (calcContrastRatio(p, fondo) >= 3) ok++;
    return ok / pixel.length;
}

/** La chip dietro l'icona. Sopra una foto (`sotto` null) c'è sempre, del colore su cui l'icona si legge di più fra le superfici
 *  del tema, bianco e nero. Su un colore pieno serve quando meno di metà dei pixel regge 3:1 su ciò che ha sotto, e solo se
 *  un altro colore ne fa reggere almeno il 15% in più: un'icona a più colori col suo contorno (metà chiara, metà scura) si
 *  legge com'è, e una chip quasi uguale al fondo aggiungerebbe solo un quadrato. */
export function coloreChip(pixel: readonly string[] | null, sotto: string | null, stile: OgStile): string | null {
    if (!pixel) return sotto ? null : stile.superficie;
    const candidati = [stile.superficie, stile.fondo, ...(stile.fascia ? [stile.fascia.fondo] : []), '#ffffff', '#111111'];
    const migliore = candidati.reduce((a, b) => quotaLeggibile(pixel, b) > quotaLeggibile(pixel, a) ? b : a);
    if (!sotto) return migliore;
    const qui = quotaLeggibile(pixel, sotto);
    return qui < 0.5 && quotaLeggibile(pixel, migliore) >= qui + 0.15 ? migliore : null;
}

/** Dove stanno testo e foto nell'`editoriale`. Tela larga: affiancati, con più spazio al testo quando il titolo è lungo, e
 *  specchiati da destra a sinistra. Tela alta (dal 4:3 in su): la foto sopra, il testo sotto; ma una foto
 *  verticale su una tela ancora orizzontale resta di fianco, dove ci sta quasi intera. */
export function zoneEditoriale(tela: Tela, title: string, rtl: boolean, fotoVerticale = false): { testo: Riquadro; foto: Riquadro } {
    if (telaAlta(tela) && !(fotoVerticale && tela.w > tela.h)) {
        const h = Math.round(tela.h * 0.45);
        return { foto: { x: 0, y: 0, w: tela.w, h }, testo: { x: 0, y: h, w: tela.w, h: tela.h - h } };
    }
    const w = Math.round(tela.w * (Array.from(title).length > 40 ? 0.66 : 0.58));
    return {
        testo: { x: rtl ? tela.w - w : 0, y: 0, w, h: tela.h },
        foto: { x: rtl ? 0 : w, y: 0, w: tela.w - w, h: tela.h },
    };
}

/** L'aspetto della metà di testo dell'`editoriale` con foto: il pannello la occupa tutta, a filo con la foto (un riquadro staccato
 *  dai bordi lascerebbe una striscia di fondo fra pannello e foto). */
export function stileEditoriale(stile: OgStile): OgStile {
    return stile.riquadro ? { ...stile, fondo: stile.riquadro.colore, riquadro: null } : stile;
}

/** La soglia di contrasto di un testo in grassetto di `size` px: 3:1 se è testo grande (14pt in grassetto, 18.66px) anche
 *  nella miniatura di un feed, larga circa 500px; 4.5:1 altrimenti. */
function sogliaTesto(size: number, larghezza: number): number {
    return size * 500 / larghezza >= 18.66 ? 3 : 4.5;
}

/** Il testo della `copertina` sopra una foto e le zone che il velo deve portare a soglia. Il velo è la superficie su cui il tema ha
 *  calcolato titolo, testo e accento: il pannello se c'è (anche di un altro tono rispetto alla pagina), altrimenti il fondo. */
export function testoCopertina(
    motore: OgMotore, tela: Tela, stile: OgStile, testi: OgTestiCard, icona: { pixel: readonly string[] | null } | null,
): { stile: OgStile; card: OgCard; zone: ZonaTesto[] } {
    const sopra: OgStile = { ...stile, riquadro: null, fascia: null, fondo: stile.superficie };
    const chip = icona ? coloreChip(icona.pixel, null, sopra) : null;
    const card = buildOgCard({ tela, stile: sopra, ...testi, tipo: 'copertina', icona: !!icona, chip, sopraFoto: true }, motore);
    const zone = [
        ...(card.titolo ? [{ box: card.titolo, colore: sopra.titolo, soglia: sogliaTesto(card.misure.titolo, tela.w) }] : []),
        ...(card.nome ? [{ box: card.nome, colore: sopra.titolo, soglia: sogliaTesto(card.misure.nome ?? 0, tela.w) }] : []),
        ...(card.testo ? [{ box: card.testo, colore: sopra.testo, soglia: 4.5 }] : []),
    ];
    return { stile: sopra, card, zone };
}

/** Il velo di opacità `alfa` sopra la foto, più una vignetta dello stesso colore: aggiunge velo solo verso i bordi, quindi il
 *  contrasto può solo salire. */
export function opsVelo(tela: Tela, colore: string, alfa: number): DrawOp[] {
    return [
        { kind: 'rect', x: 0, y: 0, w: tela.w, h: tela.h, fill: colore, opacity: alfa },
        { kind: 'radial', x: 0, y: 0, w: tela.w, h: tela.h, color: colore, from: 0, to: Math.min(0.35, 1 - alfa), r0: tela.w * 0.35, r1: tela.w * 0.75 },
    ];
}

/** Riduzione della foto a cui si misura il velo: la scala del tratto di un testo da 30px. */
export const RIDUZIONE_VELO = 4;

/** Un riquadro della tela alla scala del velo, allargato di `m` px e tenuto dentro l'immagine ridotta. */
export function zonaRidotta(box: Riquadro, m: number, w: number, h: number): Riquadro {
    const r = { x: box.x / RIDUZIONE_VELO, y: box.y / RIDUZIONE_VELO, w: box.w / RIDUZIONE_VELO, h: box.h / RIDUZIONE_VELO };
    const x = Math.max(0, Math.floor(r.x - m)), y = Math.max(0, Math.floor(r.y - m));
    return { x, y, w: Math.min(w, Math.ceil(r.x + r.w + m)) - x, h: Math.min(h, Math.ceil(r.y + r.h + m)) - y };
}

/** Un canale sRGB a 8 bit in luce lineare, come in `calcLuminance`. */
const LINEARE = Float64Array.from({ length: 256 }, (_, v) => toLinearChannel(v / 255));

/** Il velo minimo che porta un testo a soglia sulla foto vera (`foto`: la foto ridotta di `RIDUZIONE_VELO`). Si guarda la zona del
 *  testo alla scala del tratto e il suo pixel al 99.5° percentile nel verso peggiore (il più chiaro sotto un testo chiaro): non il
 *  pixel peggiore, che un riflesso di pochi pixel porterebbe al massimo, non un campione a passo fisso, che perde un punto bianco.
 *  Mai sotto il 25%: su una foto molto mossa il rapporto di contrasto non coglie la trama sotto i tratti sottili. */
export function veloMinimo(foto: Pixel, velo: string, zone: readonly ZonaTesto[]): number {
    const { data, w, h, ch } = foto;
    let alfa = 0.25;
    // Un margine sopra la soglia: la compressione dell'immagine sposta di qualche decimo i colori sotto il testo.
    const MARGINE = 0.25;
    for (const zona of zone) {
        const r = zonaRidotta(zona.box, 3, w, h);
        // Luminanze in un array tipizzato, con la linearizzazione dei canali in tabella: l'hex si scrive solo per il pixel scelto.
        const l = new Float64Array(Math.max(0, r.w) * Math.max(0, r.h));
        const pos = new Int32Array(l.length);
        let n = 0;
        for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) {
                const i = (y * w + x) * ch;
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

/** La chip col marchio sopra una foto: c'è sempre, del colore su cui l'icona si legge di più. */
function opsChip(x: number, y: number, lato: number, stile: OgStile, pixel: readonly string[] | null): DrawOp {
    return { kind: 'rect', x, y, w: lato, h: lato, fill: coloreChip(pixel, null, stile) ?? stile.superficie, radius: Math.round(stile.raggioPiccolo * 1.5), ombra: stile.ombre.pannello };
}

/** La `scheda` con foto, sopra la foto intera: chip col marchio e badge del titolo sulla superficie del tema, filetto d'accento. */
export function opsSchedaFoto(
    motore: OgMotore, tela: Tela, stile: OgStile, testi: OgTestiCard, icona: { pixel: readonly string[] | null } | null,
): { ops: DrawOp[]; icona: Riquadro | null } {
    const m = OG_MISURE.MARGINE;
    const iconSize = Math.round(Math.min(tela.h, tela.w * 0.525) * 0.22);
    const pad = Math.round(iconSize * 0.14);
    const ops: DrawOp[] = [];
    let box: Riquadro | null = null;
    const xIcona = testi.rtl ? tela.w - m - iconSize - pad : m + pad;
    if (stile.marchio.icona && icona) {
        ops.push(opsChip(xIcona - pad, m, iconSize + 2 * pad, stile, icona.pixel));
        box = { x: xIcona, y: m + pad, w: iconSize, h: iconSize };
    }
    const cy = m + pad + iconSize / 2;
    const gap = Math.round(iconSize * 0.2);
    const inizio = box ? (testi.rtl ? xIcona - pad - gap : xIcona + iconSize + pad + gap) : (testi.rtl ? tela.w - m : m);
    const badge = buildOgBadge(motore, stile, testi.title, testi.subtitle, testi.fontTitolo, testi.rtl,
        { x: inizio, cy, maxW: testi.rtl ? inizio - m : tela.w - m - inizio }, testi.lang);
    ops.push(...badge.ops);
    return { ops, icona: box };
}

/** Il badge della `scheda` in un angolo della foto, largo quanto il testo (al più `maxW`), con la chip del marchio dal lato
 *  d'inizio. Su una foto stretta la chip lascia il posto al testo. */
export function opsEtichetta(
    motore: OgMotore, tela: Tela, stile: OgStile, testi: { title: string; subtitle: string; rtl: boolean },
    icona: { pixel: readonly string[] | null } | null,
    posto: { alto: boolean; destra: boolean; margine: number; maxW: number }, misure: Readonly<MisureBadge> = MISURE_BADGE,
): { ops: DrawOp[]; icona: Riquadro | null } {
    const latoMax = misure.titolo * 4.2, gap = Math.round(misure.titolo * 0.3);
    const conChip = !!icona && posto.maxW >= misure.titolo * 10;
    const badge = (x: number, cy: number) => buildOgBadge(motore, stile, testi.title, testi.subtitle, stile.fontTitoli, testi.rtl,
        { x, cy, maxW: posto.maxW - (conChip ? latoMax + gap : 0) }, undefined, misure);

    const { box } = badge(0, 0);
    const lato = conChip ? Math.min(box.h, latoMax) : 0;
    const w = box.w + (conChip ? lato + gap : 0);
    const x = posto.destra ? tela.w - posto.margine - w : posto.margine;
    const cy = posto.alto ? posto.margine + box.h / 2 : tela.h - posto.margine - box.h / 2;
    const { ops } = badge(testi.rtl ? x + box.w : x + w - box.w, cy);
    if (!conChip) return { ops, icona: null };

    const xChip = testi.rtl ? x + w - lato : x, yChip = Math.round(cy - lato / 2), pad = Math.round(lato * 0.11);
    return {
        ops: [opsChip(xChip, yChip, lato, stile, icona.pixel), ...ops],
        icona: { x: xChip + pad, y: yChip + pad, w: lato - 2 * pad, h: lato - 2 * pad },
    };
}
