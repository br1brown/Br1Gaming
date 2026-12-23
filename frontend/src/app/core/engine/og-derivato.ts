import { ANGOLI_TIERS, OMBRA_TIERS, tonoFisso, type Aspetto, type OgTipo } from './design-system-presets';
import type { PaletteTokens } from './color-system';
import { choiceKey, type ResolvedFontChoice } from './font-system';
import { calcContrastRatio, getReadableTextColor, mixHexColors } from './utils/color';
import { isRtlLang } from './utils/lang-tag';

/** Il tono di un'og:image: un'immagine non ha `prefers-color-scheme`, quindi ne sceglie uno. */
export type OgTono = 'light' | 'dark';

/** Come appare un'og:image, ricavato dal design system risolto e dai token che il motore colore ha già controllato.
 *  Ogni testo prende il colore dalla superficie su cui sta, dallo stesso tono: mai una coppia fra toni o superfici diversi. */
export interface OgStile {
    tono: OgTono;
    /** Fondo dell'intera immagine. */
    fondo: string;
    /** Il pannello del sito (`elevazione.pannello: 'foglio'`), un riquadro arrotondato dentro il fondo: i testi stanno qui. */
    riquadro: { colore: string; raggio: number } | null;
    /** La superficie sotto titolo e testo: il riquadro se c'è, altrimenti il fondo. */
    superficie: string;
    titolo: string;
    testo: string;
    /** Barretta e filetti: il brand se si stacca dalla superficie (≥ 3:1), altrimenti il primary del tono. Assente sul fondo brand. */
    accento: string | null;
    /** La fascia della navbar (`navbar.superficie: 'brand'`), col marchio dentro. Niente accento sulla fascia. */
    fascia: { fondo: string; testo: string } | null;
    marchio: { icona: boolean; nome: boolean };
    /** Le ombre di `elevazione.ombra` in px dell'og:image: `pannello` sotto riquadro, badge e chip sulle foto, `barra` sotto la
     *  fascia. Null se il valore non si legge. */
    ombre: { pannello: OgOmbra | null; barra: OgOmbra | null };
    /** Raggio dei riquadri piccoli (chip del marchio, badge sulle foto), in px. */
    raggioPiccolo: number;
    fontTitoli: ResolvedFontChoice;
    /** `font.stile.titoli` tradotto per il canvas: maiuscolo e spaziatura (em). */
    stileTitoli: { trasforma: 'uppercase' | 'lowercase' | 'capitalize' | null; spaziatura: number };
    fontCorpo: ResolvedFontChoice;
}

/** px per rem dell'og:image: 1200px di larghezza si guardano rimpiccioliti, i raggi del sito a 16px sparirebbero. */
const OG_REM = 24;

/** Un'ombra sul canvas: spostamento verticale, sfocatura e colore. */
export interface OgOmbra { y: number; blur: number; colore: string }

/** Un `box-shadow` del design system (`0 10px 24px rgba(0, 0, 0, 0.18)`) in px dell'og:image; null se non si legge. */
function ombra(css: string): OgOmbra | null {
    const m = /^\s*0\s+(-?[\d.]+)px\s+([\d.]+)px\s+(rgba?\([^)]*\))\s*$/.exec(css);
    if (!m) return null;
    return { y: Math.round(parseFloat(m[1]) * OG_REM / 16), blur: Math.round(parseFloat(m[2]) * OG_REM / 16), colore: m[3] };
}

/** Una lunghezza CSS del design system (`0.85rem`, `4px`, `0`) in px dell'og:image. */
function lunghezza(valore: string): number {
    const n = parseFloat(valore);
    if (!Number.isFinite(n)) return 0;
    return Math.round(valore.trim().endsWith('px') ? n * OG_REM / 16 : n * OG_REM);
}

/** `letter-spacing` di `font.stile` in em; un valore in px si porta alla scala del corpo (16px). */
function spaziatura(valore: string | undefined): number {
    if (!valore) return 0;
    const n = parseFloat(valore);
    if (!Number.isFinite(n)) return 0;
    return valore.trim().endsWith('px') ? n / 16 : valore.trim().endsWith('em') ? n : 0;
}

/** Il tono dell'og:image, foto comprese: quello fisso del sito; dove lo sceglie chi legge (`auto`, `scelta`), quello del
 *  pannello se è scuro, altrimenti chiaro. Sempre un tono che il sito mostra, coi colori che il motore ha calcolato per lui. */
export function tonoOg(aspetto: Aspetto): OgTono {
    return tonoFisso(aspetto.tono.sito) ?? (aspetto.tono.pannello === 'dark' ? 'dark' : 'light');
}

/** I colori del tema che l'aspetto usa: il server li ha dal motore colore, il browser li legge dal CSS compilato. */
export type OgPalette = Pick<PaletteTokens,
    'colorTema' | 'colorPrimary' | 'colorPrimaryFillDk' | 'colorPrimaryFgLt' | 'colorPrimaryFgDk' | 'colorBaseLt' | 'colorBaseDk'
    | 'colorSurfaceLt' | 'colorSurfaceDk' | 'colorHeadingLt' | 'colorHeadingDk' | 'colorMutedTextLt' | 'colorMutedTextDk'
    | 'colorNavBgLt' | 'colorNavBgDk' | 'colorNavTextLt' | 'colorNavTextDk'>;

/** `font.stile.titoli` tradotto per il canvas. */
export function stileTitoliDi(aspetto: Aspetto): OgStile['stileTitoli'] {
    const stile = aspetto.font.stile['titoli'] ?? {};
    const trasforma = stile['text-transform'];
    return {
        trasforma: trasforma === 'uppercase' || trasforma === 'lowercase' || trasforma === 'capitalize' ? trasforma : null,
        spaziatura: spaziatura(stile['letter-spacing']),
    };
}

/** L'aspetto dell'og:image. Puro: lo stesso ingresso dà la
 *  stessa uscita, ed è l'uscita che entra nell'URL e nella chiave della cache. */
export function derivaOg(aspetto: Aspetto, palette: OgPalette): OgStile {
    const t = tonoOg(aspetto);
    const lt = (chiaro: string, scuro: string): string => t === 'light' ? chiaro : scuro;
    const angoli = ANGOLI_TIERS[aspetto.elevazione.angoli];
    const comune = {
        tono: t,
        marchio: { ...aspetto.og.marchio },
        ombre: { pannello: ombra(OMBRA_TIERS[aspetto.elevazione.ombra].ombra), barra: ombra(OMBRA_TIERS[aspetto.elevazione.ombra].ombraBarraGiu) },
        raggioPiccolo: lunghezza(angoli.base),
        fontTitoli: aspetto.font.titoli ?? aspetto.font.principale,
        stileTitoli: stileTitoliDi(aspetto),
        fontCorpo: aspetto.font.principale,
    } as const;

    if (aspetto.og.fondo === 'brand') {
        const fondo = palette.colorTema;
        const titolo = getReadableTextColor(fondo);
        return { ...comune, fondo, riquadro: null, superficie: fondo, titolo, testo: testoAttenuato(titolo, fondo), accento: null, fascia: null };
    }

    // Il pannello prende il tono di `tono.pannello` ('auto' = quello del sito); i testi stanno lì, coi token di quel tono.
    const riquadroTono: OgTono = aspetto.pannello && aspetto.tono.pannello !== 'auto' ? aspetto.tono.pannello : t;
    const p = (chiaro: string, scuro: string): string => riquadroTono === 'light' ? chiaro : scuro;
    const fondo = lt(palette.colorBaseLt, palette.colorBaseDk);
    const riquadro = aspetto.pannello ? { colore: p(palette.colorSurfaceLt, palette.colorSurfaceDk), raggio: lunghezza(angoli.xl) } : null;
    const superficie = riquadro?.colore ?? fondo;
    const titoloTema = riquadro ? p(palette.colorHeadingLt, palette.colorHeadingDk) : lt(palette.colorHeadingLt, palette.colorHeadingDk);
    // Un `colori.testo` sotto 3:1 su questa superficie è una scelta del sito, che il build segnala; l'anteprima, che deve farsi
    // leggere nel feed, ripiega sul nero o sul bianco.
    const titolo = calcContrastRatio(titoloTema, superficie) >= 3 ? titoloTema : getReadableTextColor(superficie);
    const testo = riquadro ? p(palette.colorMutedTextLt, palette.colorMutedTextDk) : lt(palette.colorMutedTextLt, palette.colorMutedTextDk);
    const tonoTesti = riquadro ? riquadroTono : t;
    const candidati = tonoTesti === 'light'
        ? [palette.colorTema, palette.colorPrimary, palette.colorPrimaryFgLt]
        : [palette.colorTema, palette.colorPrimaryFillDk, palette.colorPrimaryFgDk];
    const accento = candidati.find(c => calcContrastRatio(c, superficie) >= 3) ?? null;
    const fascia = aspetto.navbar.show && aspetto.navbar.superficie === 'brand'
        ? { fondo: lt(palette.colorNavBgLt, palette.colorNavBgDk), testo: lt(palette.colorNavTextLt, palette.colorNavTextDk) }
        : null;
    return { ...comune, fondo, riquadro, superficie, titolo, testo, accento, fascia };
}

/** Il testo secondario sul fondo brand: il colore del titolo attenuato finché regge 4.5:1. */
function testoAttenuato(titolo: string, fondo: string): string {
    for (let peso = 0.3; peso > 0; peso -= 0.05) {
        const c = mixHexColors(titolo, fondo, peso);
        if (calcContrastRatio(c, fondo) >= 4.5) return c;
    }
    return titolo;
}

/** Il tipo nel payload dell'og:image: una lettera, convalidata sull'elenco chiuso dal server. */
export const CODICE_TIPO: Record<OgTipo, string> = { copertina: 'c', editoriale: 'e', scheda: 's' };

/** Il tipo da una lettera del payload; una lettera sconosciuta (un URL vecchio o forgiato) è `scheda`. */
export function tipoDaCodice(codice: string | undefined): OgTipo {
    return (Object.entries(CODICE_TIPO).find(([, c]) => c === codice)?.[0] as OgTipo | undefined) ?? 'scheda';
}

/** Lingua che si scrive da destra a sinistra (la lista dell'Engine, `isRtlLang`): l'og:image specchia le impaginazioni
 *  ancorate a un lato. Accetta anche il trattino basso (`ar_EG`), come i locale di Open Graph. */
export function isRtl(lang: string): boolean {
    return isRtlLang(lang.replace(/_/g, '-'));
}

const segmenter = new Intl.Segmenter(undefined, { granularity: 'grapheme' });

/** Lunghezza massima di un grafema: un'emoji composta con bandiera e tono della pelle ne usa meno. Oltre ci sono solo segni
 *  combinanti in fila, che non disegnano niente di leggibile e costano una misura ciascuno. */
const MAX_GRAFEMA = 16;

/** Spazi normalizzati e al più `max` grafemi (mai a metà di un'emoji o di una lettera accentata), con «…» se tagliato. Il
 *  testo è tagliato anche per unità di codice e ogni grafema a `MAX_GRAFEMA`: un grafema può contenere un numero illimitato
 *  di segni combinanti, e senza questi limiti 200 grafemi potrebbero essere decine di migliaia di caratteri da misurare. */
export function troncaGrafemi(text: string, max: number): string {
    const pulito = text.slice(0, max * MAX_GRAFEMA).normalize('NFC')
        .replace(/[\p{Cc}\u0085]/gu, ' ')                                   // caratteri di controllo: un riquadro vuoto, o un a capo
        .replace(/\p{Co}/gu, '')                                             // uso privato: nessun font pubblico li disegna
        .replace(/\p{Mn}{4,}/gu, segni => Array.from(segni).slice(0, 3).join(''))   // più di tre segni impilati salgono fuori dalla riga
        .replace(/[^\S   ]+/g, ' ').trim();
    // Un testo senza niente da vedere (solo spazi di larghezza zero o congiuntori) vale come vuoto: chi lo usa ripiega.
    if (!/[\p{L}\p{N}\p{S}\p{P}]/u.test(pulito)) return '';
    const grafemi = Array.from(segmenter.segment(pulito), s => s.segment.length > MAX_GRAFEMA ? Array.from(s.segment).slice(0, 4).join('') : s.segment);
    return grafemi.length <= max ? grafemi.join('') : grafemi.slice(0, max - 1).join('').trimEnd() + '…';
}

/** I testi di un'og:image come li vede chi riceve il link. */
export interface OgTesti {
    tipo: OgTipo;
    title: string;
    subtitle: string;
    descrizioneSito: string;
    /** La chiave del font restituito da `og.testo`, se ne ha restituito uno: il server la riporta a un font del design system. */
    fontKey: string | null;
    rtl: boolean;
    /** Il testo alternativo dell'immagine: il titolo mostrato prima di `og.testo`, che può riscriverlo per un font (tutto
     *  maiuscolo, senza accenti) e non per chi lo ascolta. */
    alt: string;
}

/** Compone i testi dell'og:image di una pagina, in SSR: in home (`copertina` o `editoriale`) il titolo è il nome del sito, salvo
 *  un titolo messo dal `contentLoader`; la `copertina` della home aggiunge la descrizione del sito. Poi `og.testo`, se c'è, e
 *  per ultimo `og.descrizione: false`, che lascia il solo titolo. */
export function componiTestiOg(i: {
    aspetto: Aspetto; appName: string; pageTitle: string; description: string | null; descrizioneSito: string;
    lang: string; home: boolean; titleFromLoader: boolean;
}): OgTesti {
    const tipo = i.aspetto.og.tipo;
    const nomeInHome = i.home && !i.titleFromLoader && tipo !== 'scheda';
    let title = nomeInHome ? i.appName : i.pageTitle || i.appName;
    let subtitle = i.description ?? '';
    let descrizioneSito = i.home && tipo === 'copertina' && i.descrizioneSito !== subtitle ? i.descrizioneSito : '';
    let fontKey: string | null = null;
    const alt = troncaGrafemi(title, 200) || i.appName;
    const transform = i.aspetto.og.testo;
    if (transform) {
        let r: ReturnType<typeof transform> | null = null;
        try {
            r = transform({
                title, subtitle, font: i.aspetto.font.titoli ?? i.aspetto.font.principale, lang: i.lang, home: i.home,
                appName: i.appName, tipo, descrizioneSito,
            });
        } catch (err) {
            // Un errore in `og.testo` non ferma la pagina: l'og:image resta coi testi così come sono.
            console.warn('[og] og.testo ha lanciato un errore, testi invariati:', err);
        }
        if (typeof r?.title === 'string') title = r.title;
        if (typeof r?.subtitle === 'string') subtitle = r.subtitle;
        if (typeof r?.descrizioneSito === 'string') descrizioneSito = r.descrizioneSito;
        if (r?.font != null) fontKey = choiceKey(r.font);
    }
    if (!i.aspetto.og.descrizione) {
        subtitle = '';
        descrizioneSito = '';
    }
    return {
        tipo,
        title: troncaGrafemi(title, 200) || i.appName,
        subtitle: troncaGrafemi(subtitle, 300),
        descrizioneSito: troncaGrafemi(descrizioneSito, 300),
        fontKey, rtl: isRtl(i.lang), alt,
    };
}
