import { createHash } from 'node:crypto';
import sharp from 'sharp';
import { ContestoSito } from '../../../site';
import { computePaletteCached, siteOverrides, type PaletteTokens } from '../color-system';
import { derivaOg, type OgStile } from '../og-derivato';
import type { Aspetto } from '../design-system-presets';
import { calcContrastRatio, rgbToHex } from '../utils/color';
import { resolveAssetPath } from './asset-mapping';
import { fileFingerprint } from './asset-fingerprint';
import { customFontFacePath } from './font-paths';
import { PreviewBuilder } from './preview-builder';

/** La palette del sito: deterministica dal design system, calcolata una volta al caricamento del modulo. */
export const sitePalette: PaletteTokens = computePaletteCached(
    ContestoSito.config.colorTema, siteOverrides(), ContestoSito.config.aspetto.tono.visibili);

const stili = new Map<string, OgStile>();

/** L'aspetto di un ruolo per l'og:image (`ogRuoli` di `site.ts`); un ruolo sconosciuto (un URL vecchio) vale `default`. */
export function aspettoOg(ruolo: string | undefined): Aspetto {
    const { ogRuoli } = ContestoSito.config;
    return (ruolo && Object.hasOwn(ogRuoli, ruolo) ? ogRuoli[ruolo] : ogRuoli['default']) ?? ContestoSito.config.aspetto;
}

/** L'aspetto dell'og:image ricavato dal design system, per il ruolo della pagina. */
export function stileOg(ruolo?: string): OgStile {
    const chiave = ruolo && Object.hasOwn(ContestoSito.config.ogRuoli, ruolo) ? ruolo : 'default';
    let stile = stili.get(chiave);
    if (!stile) stili.set(chiave, stile = derivaOg(aspettoOg(chiave), sitePalette));
    return stile;
}

/** Versione delle anteprime con foto: entra nella chiave della cache (5: impaginazioni ricavate dal design system, ritaglio e
 *  velo misurato). */
export const IMAGE_PREVIEW_VERSION = 5;

/** Impronte dei file che cambiano l'aspetto senza un nuovo build: l'icona del sito e i file dei font del progetto. */
let impronte: Record<string, string | null> = {};

/** Calcola le impronte: un'icona o un font sostituiti cambiano `d`, quindi l'URL dell'og:image. Il server di produzione
 *  la attende prima di ascoltare, così nessuna pagina riceve un `d` calcolato senza impronte. Non rilancia: se fallisce
 *  torna a 'mai', e la prima richiesta successiva ci riprova. */
export async function preparaOgDesign(): Promise<void> {
    impronteDa = 'in-corso';
    try {
        const out: Record<string, string | null> = {};
        const favicon = await resolveAssetPath('favIcon');
        out['favicon'] = favicon ? await fileFingerprint(favicon).catch(() => null) : null;
        for (const font of ContestoSito.config.fonts.customFonts) {
            for (const face of font.faces) {
                out[`font:${font.key}:${face.weight}:${face.style}`] = await fileFingerprint(customFontFacePath(face.file)).catch(() => null);
            }
        }
        impronte = out;
        impronteDa = 'pronte';
        hashCache.clear();
    } catch (err) {
        impronteDa = 'mai';
        console.warn('[frontend] impronte delle og:image non calcolate:', err);
    }
}

/** Stato delle impronte: l'hash si tiene in memoria solo quando ci sono, così un `d` calcolato prima non resta per sempre. */
let impronteDa: 'mai' | 'in-corso' | 'pronte' = 'mai';

const hashCache = new Map<string, string>();

/** `d` del payload: l'impronta di ciò che decide l'aspetto delle og:image di un ruolo (l'uscita di `derivaOg`, i tipi, il nome
 *  del sito, le versioni delle impaginazioni, le impronte dei file). Si hashano le uscite e non gli ingressi del design system,
 *  così cambia anche quando cambiano le regole o il motore colore. */
export function ogDesignHash(ruolo?: string): string {
    const chiave = ruolo && Object.hasOwn(ContestoSito.config.ogRuoli, ruolo) ? ruolo : 'default';
    const pronto = hashCache.get(chiave);
    if (pronto) return pronto;
    // Fuori dal server di produzione (`ng serve`) nessuno le ha avviate: si calcolano alla prima richiesta, e le pagine
    // servite nel frattempo hanno un `d` senza impronte (solo in sviluppo).
    if (impronteDa === 'mai') void preparaOgDesign();
    const { appName } = ContestoSito.config;
    const aspetto = aspettoOg(chiave);
    const dati = {
        stile: stileOg(chiave), tipo: aspetto.og.tipo, fondo: aspetto.og.fondo, appName,
        layout: PreviewBuilder.LAYOUT_VERSION, foto: IMAGE_PREVIEW_VERSION, impronte,
    };
    const hash = createHash('sha1').update(stabile(dati)).digest('hex').slice(0, 10);
    if (impronteDa === 'pronte') hashCache.set(chiave, hash);
    return hash;
}

/** JSON con le chiavi in ordine, a ogni livello: lo stesso oggetto dà sempre la stessa stringa. */
export function stabile(valore: unknown): string {
    if (Array.isArray(valore)) return `[${valore.map(stabile).join(',')}]`;
    if (valore && typeof valore === 'object') {
        return `{${Object.keys(valore).sort().map(k => `${JSON.stringify(k)}:${stabile((valore as Record<string, unknown>)[k])}`).join(',')}}`;
    }
    return JSON.stringify(valore) ?? 'null';
}

const pixelIcone = new Map<string, string[] | null>();

/** I colori dei pixel opachi di un'icona, ridotta a 48×48: la base della sua regola di contrasto. `null` se l'icona non si
 *  legge. Non la media: un'icona metà bianca e metà nera avrebbe un grigio medio che regge su tutto, e metà sparirebbe. */
export async function pixelIcona(src: string | Buffer, impronta: string | null): Promise<string[] | null> {
    const chiave = impronta ?? (typeof src === 'string' ? src : null);
    if (chiave && pixelIcone.has(chiave)) return pixelIcone.get(chiave)!;
    let pixel: string[] | null = null;
    try {
        const { data } = await sharp(src, { density: 96 }).resize(48, 48, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        const out: string[] = [];
        for (let i = 0; i < data.length; i += 4) if (data[i + 3] >= 128) out.push(rgbToHex(data[i], data[i + 1], data[i + 2]));
        pixel = out.length ? out : null;
    } catch { /* un'icona che sharp non legge: nessuna chip */ }
    if (chiave) pixelIcone.set(chiave, pixel);
    return pixel;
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
