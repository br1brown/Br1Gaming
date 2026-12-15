/** Batteria del motore colore: le garanzie di `color-system.ts` reggono su ogni preset dell'Engine spinto ai bordi. Ogni preset
 *  si prova con brand difficili (giallo, lime, ciano, grigio medio, rosso puro, quasi bianco, quasi nero…), con le tre `tinta`,
 *  con `colori.sfondo` chiari, scuri e accesi, in tono chiaro, scuro e nei due insieme, e con le leve che cambiano la ricerca
 *  (`link.sottolineatura: 'passaggio'`, `colori.palette.primary` per tono). Per ogni palette controlla, nei toni che il sito
 *  mostra:
 *  - testo, titoli, testo attenuato, enfasi, link e primary come testo ≥ 4.5:1 su ognuna delle cinque superfici;
 *  - il link senza sottolineatura ≥ 3:1 dal testo (WCAG G183); il bordo ≥ 3:1 su fondo e pannello;
 *  - il fill del primary calcolato ≥ 3:1 su fondo e pannello;
 *  - la variante da testo dei colori d'accento ≥ 4.5:1; il testo della navbar ≥ 4.5:1 sul suo fondo, `brand` e `body`;
 *  - ogni token un hex valido, la stessa palette a ogni calcolo;
 *  - una palette degenere (cinque superfici in un colore) solo con `tinta` diversa da `neutra`, dove è un errore previsto
 *    del build, non un difetto: si conta a parte.
 *  Lo smoke: ogni colore d'ispirazione (`'brand'`, i nomi del tema, hex difficili) esce visibile, ≥ 3:1, sul fondo della
 *  pagina di ogni tono, com'era se reggeva già, con la sua tinta e la sua alfa; il velo (`.velo-sfondo`) sopra lo smoke del
 *  brand, di un giallo pieno e di un hex con alfa, alle presenze della scala, tiene ogni testo a 4.5:1 su ogni fondo che quello
 *  smoke può dare, e il picco del modello resta sopra quello misurato. E che gli avvisi scattino: un colore duro
 *  che sparisce (palette, `colori.testo`) va segnalato nel tono in cui sparisce. Prova solo il codice dell'Engine: preset e colori sono di prova, mai quelli del progetto.
 *  Uso: tsx color-check.ts (wrapper: scripts/test/color-check.sh). */

// Richiesto per importare site.ts fuori da un bundle Angular (vedi site-builder-invariants.ts).
import '@angular/compiler';
import { ENGINE_PRESETS } from '../../../../components/shared/design-systems/engine/presets';
import {
    auditPaletteContrast, auditTextContrast, coloreSmoke, computePalette, piccoSmoke, veloSmoke, hexToOklch, resolveNavColors, siteOverrides, superficiDi,
    MIN_TEXT_CONTRAST, MIN_UI_CONTRAST, type DiagnosticaPalette, type PaletteTokens, type Tono,
} from '../../color-system';
import { extendDesignSystem, risolviAspetto, type Aspetto, type DesignSystemFactory } from '../../design-system-presets';
import { paletteDegenerata } from '../build/theme-scss';
import { calcContrastRatio, mixHexColors } from '../../utils/color';

const PRESET: Readonly<Record<string, DesignSystemFactory>> = ENGINE_PRESETS;

/** Brand che mettono in difficoltà la ricerca: luminanza media, saturazione massima, quasi bianco, quasi nero. */
const BRAND: Record<string, string | undefined> = {
    proprio: undefined, giallo: '#f5d000', lime: '#a3e635', ciano: '#00e5ff', grigio: '#808080', rosso: '#ff0000',
    arancio: '#ff8800', blu: '#0000ff', viola: '#6f42c1', quasiBianco: '#f6f6f6', quasiNero: '#0b0b0b',
};
const TINTE = ['neutra', 'tenue', 'piena'] as const;
/** `colori.sfondo`: nessuno, una carta calda, una notte, un colore acceso, un grigio medio. */
const SFONDI: Record<string, string | undefined> = { nessuno: undefined, sabbia: '#f4e3c1', notte: '#1b2a4a', fucsia: '#ff00aa', grigio: '#7a7a7a' };
const TONI = { chiaro: 'light', scuro: 'dark', entrambi: 'scelta' } as const;

// Il motore annuncia ogni ripiego e ogni colore duro: qui sono attesi a migliaia, conta solo ciò che si verifica (`SILENZIO`).
const SILENZIO: DiagnosticaPalette = {};

const TESTO_MIN = MIN_TEXT_CONTRAST;
const UI_MIN = MIN_UI_CONTRAST;
const HEX = /^#[0-9a-f]{6}$/i;

let failures = 0, palette = 0, degeneri = 0;
const degeneriNeutre: string[] = [];
function fail(caso: string, message: string): void {
    if (failures < 80) console.error(`[color-check] ${caso}: ${message}`);
    failures++;
}

const NOMI_SUPERFICI = ['fondo', 'pannello', 'hover', 'attenuato', 'terziario'] as const;

function superfici(p: PaletteTokens, t: Tono): [string, string][] {
    return superficiDi(p, t).map((hex, i): [string, string] => [NOMI_SUPERFICI[i], hex]);
}

/** `colore` regge `min` su ogni superficie di `lista`. */
function regge(caso: string, nome: string, colore: string, lista: [string, string][], min: number): void {
    for (const [superficie, fondo] of lista) {
        const r = calcContrastRatio(colore, fondo);
        if (r < min) fail(caso, `${nome} ${colore} su ${superficie} ${fondo}: ${r.toFixed(2)}:1 < ${min}:1`);
    }
}

function palettePer(aspetto: Aspetto): PaletteTokens {
    return computePalette(aspetto.colori.brand, siteOverrides(aspetto), aspetto.tono.visibili, SILENZIO);
}

/** Le garanzie del motore su una palette calcolata. */
function controlla(caso: string, aspetto: Aspetto, p: PaletteTokens): void {
    palette++;
    const toni = aspetto.tono.visibili;
    for (const [k, v] of Object.entries(p)) {
        if (typeof v === 'string' && k.startsWith('color') && !HEX.test(v)) fail(caso, `${k} non è un hex: ${v}`);
    }
    const testoDuro = aspetto.colori.testo !== undefined;
    const primaryDuro = aspetto.colori.palette['primary'] !== undefined;
    for (const t of toni) {
        const lt = t === 'light';
        const c = `${caso}/${lt ? 'chiaro' : 'scuro'}`;
        const tutte = superfici(p, t);
        if (!testoDuro) {
            regge(c, 'testo', lt ? p.colorSurfaceTextLt : p.colorSurfaceTextDk, tutte, TESTO_MIN);
            regge(c, 'titoli', lt ? p.colorHeadingLt : p.colorHeadingDk, tutte, TESTO_MIN);
        }
        regge(c, 'enfasi', lt ? p.colorEmphasisLt : p.colorEmphasisDk, tutte, TESTO_MIN);
        regge(c, 'testo attenuato', lt ? p.colorMutedTextLt : p.colorMutedTextDk, tutte, TESTO_MIN);
        const link = lt ? p.colorLinkLt : p.colorLinkDk;
        regge(c, 'link', link, tutte, TESTO_MIN);
        if (!(lt ? p.linkSottolineatoLt : p.linkSottolineatoDk)) {
            const testo = lt ? p.colorSurfaceTextLt : p.colorSurfaceTextDk;
            const r = calcContrastRatio(link, testo);
            if (r < UI_MIN) fail(c, `link senza sottolineatura ${link} sul testo ${testo}: ${r.toFixed(2)}:1 < 3:1`);
        }
        regge(c, 'primary come testo', lt ? p.colorPrimaryFgLt : p.colorPrimaryFgDk, tutte, TESTO_MIN);
        regge(c, 'bordo', lt ? p.colorSurfaceBorderLt : p.colorSurfaceBorderDk, tutte.slice(0, 2), UI_MIN);
        if (!primaryDuro) {
            // Il fill del primary è anche il colore di serie dello smoke (`'brand'`): sta sul fondo, qualunque `colori.sfondo`.
            regge(c, 'fill del primary', lt ? p.colorPrimary : p.colorPrimaryFillDk, tutte.slice(0, 2), UI_MIN);
        }
        controllaSmoke(c, p, t, Object.keys(aspetto.colori.palette).filter(k => k !== 'primary'));
        controllaVelo(c, p, t);
        for (const [nome, v] of Object.entries(p.accentText)) regge(c, `${nome} come testo`, lt ? v.lt : v.dk, tutte, TESTO_MIN);
        for (const superficie of ['brand', 'body'] as const) {
            const nav = resolveNavColors(p, superficie);
            regge(c, `testo navbar ${superficie}`, lt ? nav.navTextLt : nav.navTextDk, [['navbar', lt ? nav.navBgLt : nav.navBgDk]], TESTO_MIN);
        }
    }
}

/** Colori d'ispirazione per lo smoke: oltre a quelli del tema, hex che spariscono su un fondo o sull'altro, e uno con alfa. */
const SMOKE_PROVA = ['brand', 'secondary', 'info', 'success', 'warning', 'danger', '#f6f6f6', '#0b0b0b', '#808080', '#f5d000', '#b5d9ff80', '#fff'];

/** Lo smoke si vede sempre sul fondo della pagina: ogni colore d'ispirazione esce ≥ 3:1, resta com'è se reggeva già, tiene
 *  la sua tinta se ne ha una, e la sua alfa. */
function controllaSmoke(caso: string, p: PaletteTokens, t: Tono, nomiPalette: string[]): void {
    const lt = t === 'light';
    const fondo = lt ? p.colorBaseLt : p.colorBaseDk;
    for (const colore of [...SMOKE_PROVA, ...nomiPalette]) {
        const risolto = coloreSmoke(p, colore);
        if (!risolto) {
            // Solo un semantico che il design system non sostituisce non ha colore: lo smoke non lo accetta (`SmokeBuilder.colore`).
            const diBootstrap = (colore === 'info' && !p.colorInfo) || (colore in { success: 1, warning: 1, danger: 1 } && !(colore in p.coloriSemantici));
            if (!diBootstrap) fail(caso, `smoke ${colore}: nessun colore`);
            continue;
        }
        const v = lt ? risolto.lt : risolto.dk;
        const pieno = v.slice(0, 7);
        const r = calcContrastRatio(pieno, fondo);
        if (r < UI_MIN) fail(caso, `smoke ${colore} → ${v} sul fondo ${fondo}: ${r.toFixed(2)}:1 < 3:1`);
        if (colore === '#b5d9ff80' && !v.endsWith('80')) fail(caso, `smoke ${colore} → ${v}: ha perso l'alfa`);
        if (colore === 'brand' && pieno !== (lt ? p.colorPrimary : p.colorPrimaryFillDk) && aspettoPrimaryCalcolato) {
            fail(caso, `smoke brand → ${pieno}: il fill del primary reggeva già, doveva restare quello`);
        }
        const origine = colore.startsWith('#') ? `#${colore.length === 4 ? [...colore.slice(1)].map(x => x + x).join('') : colore.slice(1, 7)}` : null;
        if (origine) {
            if (calcContrastRatio(origine, fondo) >= UI_MIN && pieno !== origine.toLowerCase()) fail(caso, `smoke ${colore} reggeva già sul fondo ${fondo}, è diventato ${pieno}`);
            const [, c0, h0] = hexToOklch(origine);
            const [, c1, h1] = hexToOklch(pieno);
            const dh = Math.min(Math.abs(h0 - h1), 360 - Math.abs(h0 - h1));
            if (c0 > 0.08 && c1 > 0.04 && dh > 20) fail(caso, `smoke ${colore} → ${pieno}: la tinta è cambiata di ${dh.toFixed(0)}°`);
        }
    }
}

/** Presenze e colori su cui si prova il velo: le tre della scala e la piena; il brand, un giallo pieno (il più chiaro dei
 *  colori vivi: sul fondo scuro chiede il velo più alto) e un hex con alfa. */
const VELO_PRESENZE = [0.25, 0.5, 0.8, 1];
const VELO_COLORI = ['brand', '#ffc107', '#b5d9ff80'];

/** Il velo (`.velo-sfondo`) sopra lo smoke: copertura fra il 75% e il 100%, mai più bassa a presenza più alta, e ogni testo
 *  che deve tenere (corpo, titoli, attenuato, link, primary come testo, varianti da testo degli accenti) regge davvero su
 *  ogni fondo fra la pagina nuda e il picco dello smoke, campionato più fitto di quanto faccia `veloSmoke` (una nuvola a metà
 *  strada non deve sfuggire fra un campione e l'altro). E il picco stesso resta sopra quello misurato sulle atmosfere. */
function controllaVelo(caso: string, p: PaletteTokens, t: Tono): void {
    const lt = t === 'light';
    const fondo = lt ? p.colorBaseLt : p.colorBaseDk;
    const testi = [
        ...(lt ? [p.colorSurfaceTextLt, p.colorHeadingLt, p.colorMutedTextLt, p.colorLinkLt, p.colorPrimaryFgLt]
            : [p.colorSurfaceTextDk, p.colorHeadingDk, p.colorMutedTextDk, p.colorLinkDk, p.colorPrimaryFgDk]),
        ...Object.values(p.accentText).map(a => (lt ? a.lt : a.dk)),
    ];
    for (const nome of VELO_COLORI) {
        const disegnato = coloreSmoke(p, nome);
        if (!disegnato) { fail(caso, `velo sullo smoke ${nome}: nessun colore`); continue; }
        const conAlfa = lt ? disegnato.lt : disegnato.dk;
        const colore = conAlfa.slice(0, 7);
        const alfa = conAlfa.length === 9 ? parseInt(conAlfa.slice(7), 16) / 255 : 1;
        let prima = 0;
        for (const presenza of VELO_PRESENZE) {
            const c = veloSmoke(p, disegnato, presenza)[lt ? 'lt' : 'dk'];
            if (c < 75 || c > 100) fail(caso, `velo sullo smoke ${nome} a ${presenza}: copertura ${c}% fuori da 75–100`);
            if (c < prima) fail(caso, `velo sullo smoke ${nome}: a presenza ${presenza} copre ${c}%, meno che a una presenza più bassa (${prima}%)`);
            prima = c;
            const picco = piccoSmoke(presenza * alfa);
            for (let i = 0; i <= 40; i++) {
                const velato = mixHexColors(mixHexColors(fondo, colore, (picco * i) / 40), fondo, c / 100);
                for (const testo of testi) {
                    const richiesto = Math.min(TESTO_MIN, calcContrastRatio(testo, fondo));
                    const r = calcContrastRatio(testo, velato);
                    if (r < richiesto - 0.05) fail(caso, `velo ${c}% sullo smoke ${nome} ${colore} a ${presenza} (${i * 2.5}% del picco): testo ${testo} a ${r.toFixed(2)}:1 < ${richiesto.toFixed(2)}:1`);
                }
            }
        }
    }
}

/** Il picco misurato sulle atmosfere (`piccoSmoke`): per ogni presenza, il pixel più opaco visto in 90 s su due schermi e tre
 *  densità, preso dall'atmosfera peggiore. Il modello deve stargli sopra: se il motore cambia e il picco sale, va rimisurato. */
const PICCHI_MISURATI: readonly [number, number][] = [[0.05, 0.165], [0.1, 0.306], [0.25, 0.612], [0.5, 0.882], [0.8, 0.988]];
for (const [presenza, misurato] of PICCHI_MISURATI) {
    if (piccoSmoke(presenza) < misurato) fail('picco dello smoke', `a presenza ${presenza} il modello dà ${piccoSmoke(presenza).toFixed(3)}, sotto il picco misurato ${misurato}`);
}

/** Il primary della variante in prova è calcolato (non un override di palette): lì `'brand'` deve restare il fill. */
let aspettoPrimaryCalcolato = true;

/** Una variante: calcola, distingue la palette degenere (prevista con una tinta) e controlla il resto. */
function prova(caso: string, aspetto: Aspetto): PaletteTokens | null {
    let p: PaletteTokens;
    try {
        p = palettePer(aspetto);
    } catch (err) {
        fail(caso, `il calcolo della palette si è fermato: ${(err as Error).message.split('\n')[0]}`);
        return null;
    }
    if (paletteDegenerata(p, aspetto.colori.brand, aspetto.colori.tinta, aspetto.tono.visibili)) {
        degeneri++;
        if (aspetto.colori.tinta === 'neutra') degeneriNeutre.push(caso);
        return null;
    }
    aspettoPrimaryCalcolato = aspetto.colori.palette['primary'] === undefined;
    controlla(caso, aspetto, p);
    return p;
}

function aspettoDi(factory: DesignSystemFactory, patch: Parameters<typeof extendDesignSystem>[1]): Aspetto {
    return risolviAspetto(extendDesignSystem(factory, patch)());
}

// ── La griglia: preset × brand × tinta × sfondo × tono ──────────────────────────────────────────────────────────────
for (const [nomePreset, factory] of Object.entries(PRESET)) {
    for (const [nomeBrand, brand] of Object.entries(BRAND)) {
        for (const tinta of TINTE) {
            for (const [nomeSfondo, sfondo] of Object.entries(SFONDI)) {
                for (const [nomeTono, sito] of Object.entries(TONI)) {
                    const caso = `${nomePreset}/${nomeBrand}/${tinta}/sfondo-${nomeSfondo}/${nomeTono}`;
                    prova(caso, aspettoDi(factory, { tono: { sito }, colori: { ...(brand ? { brand } : {}), tinta, ...(sfondo ? { sfondo } : {}) } }));
                }
            }
        }
    }
}

// ── Le leve che cambiano la ricerca ─────────────────────────────────────────────────────────────────────────────────
for (const [nomePreset, factory] of Object.entries(PRESET)) {
    for (const [nomeBrand, brand] of Object.entries(BRAND)) {
        const base = { tono: { sito: 'scelta' as const }, ...(brand ? { colori: { brand } } : {}) };
        // Link senza sottolineatura: dove regge, il link si stacca anche dal testo; dove no, resta sottolineato.
        prova(`${nomePreset}/${nomeBrand}/link-passaggio`, aspettoDi(factory, { ...base, link: { sottolineatura: 'passaggio' } }));
        // Colori d'accento duri: la variante da testo deve reggere anche quando il fill sparisce.
        prova(`${nomePreset}/${nomeBrand}/accenti-duri`, aspettoDi(factory, {
            ...base, colori: { ...base.colori, palette: { secondary: '#f2f2f2', info: '#ffee00', danger: '#2a0000', oroChiaro: '#f0e0a0', notte: '#101820' } },
        }));
    }
    // Il primary diverso per tono: hex esatti, nessuna correzione; il resto della palette resta garantito.
    prova(`${nomePreset}/primary-per-tono`, aspettoDi(factory, { tono: { sito: 'scelta' }, colori: { palette: { primary: { chiaro: '#7a5a00', scuro: '#ffd23f' } } } }));
}

// ── Gli avvisi sui colori duri scattano dove il colore sparisce ────────────────────────────────────────────────────
{
    const caso = 'avvisi';
    const aspetto = aspettoDi(PRESET['aria'], { tono: { sito: 'scelta' }, colori: { palette: { nebbia: '#f7f7f7', pece: '#0d0d0d' }, testo: '#c8c8c8' } });
    const p = palettePer(aspetto);
    const palette = auditPaletteContrast(p, ['light', 'dark']);
    if (!palette.some(m => m.includes('nebbia') && /chiar|light|Lt/i.test(m))) fail(caso, `un colore di palette quasi bianco non è segnalato nel tono chiaro: ${JSON.stringify(palette)}`);
    if (!palette.some(m => m.includes('pece') && /scur|dark|Dk/i.test(m))) fail(caso, `un colore di palette quasi nero non è segnalato nel tono scuro: ${JSON.stringify(palette)}`);
    if (auditTextContrast(p, ['light', 'dark']).length === 0) fail(caso, 'colori.testo grigio chiaro non è segnalato');
}

// ── Determinismo ────────────────────────────────────────────────────────────────────────────────────────────────────
{
    const aspetto = aspettoDi(PRESET['muro'], { tono: { sito: 'scelta' }, colori: { brand: '#f5d000', tinta: 'tenue', sfondo: '#f4e3c1' } });
    if (JSON.stringify(palettePer(aspetto)) !== JSON.stringify(palettePer(aspetto))) fail('determinismo', 'la stessa palette calcolata due volte cambia');
}

if (degeneriNeutre.length) {
    for (const caso of degeneriNeutre.slice(0, 20)) fail(caso, "palette degenere con tinta 'neutra': le superfici neutre non dovrebbero mai collassare");
}

if (failures > 0) {
    console.error(`[color-check] ${failures} problemi su ${palette} palette controllate (${degeneri} degeneri previste).`);
    process.exit(1);
}
console.log(`[color-check] OK — ${palette} palette su ${Object.keys(PRESET).length} preset reggono ogni garanzia; ${degeneri} degeneri previste (tinta tenue o piena), fermate dal build; lo smoke si vede su ogni fondo e il velo ci tiene il testo; gli avvisi sui colori duri scattano.`);
