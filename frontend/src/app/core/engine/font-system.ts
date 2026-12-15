/** Font System (Engine): catalogo, tipi, risoluzione. La scelta vive nel design system attivo (`DesignSystemPreset.font`),
 *  come i colori: tre ruoli che sostituiscono quelli di Bootstrap (`principale` → corpo, `mono` → codice e
 *  `.font-monospace`, `titoli` → h1–h6 e `.display-*`) e font aggiuntivi per chiave, che diventano classi e variabili nel
 *  modo di Bootstrap (`.font-<chiave>`, `--bs-font-<chiave>`). Lo compila `styles/engine/bootstrap.scss` dai dati che
 *  `resolveFonts` prepara. Un solo meccanismo per ogni font: `FontChoice` è sempre self-hosted via @font-face, e le
 *  og:image disegnano lo stesso file, registrato dal server per quello che è (`server/canvas-fonts.ts`). */

import { CdnCgi } from './asset-config';

/** Percorso radice dei font di sistema nel container, dove li mettono i pacchetti Alpine di `SYSTEM_FONTS`. */
const FONTS_ROOT = '/usr/share/fonts';

/** Catalogo dei font di sistema: enum, non stringhe magiche. Ogni voce è un font che l'Engine sa installare (il suo
 *  pacchetto Alpine è in `SYSTEM_FONTS`) e che il build verifica file per file: per questo i preset del template usano
 *  solo queste voci. Nel container entrano soltanto i pacchetti dei `SystemFont` che il design system attivo dichiara
 *  (`scripts/build/font-packages.ts`). Un font fuori catalogo è un `CustomFontDef` del progetto, nella cartella `fonts/`.
 *  Ordine: sans, serif, mono, calligrafici. */
export enum SystemFont {
    Roboto = 'Roboto',
    Noto = 'Noto',
    Liberation = 'Liberation',
    DejaVu = 'DejaVu',
    OpenSans = 'OpenSans',
    Lato = 'Lato',
    SourceSans = 'SourceSans',
    FiraSans = 'FiraSans',
    Montserrat = 'Montserrat',
    Raleway = 'Raleway',
    Barlow = 'Barlow',
    Overpass = 'Overpass',
    NotoSerif = 'NotoSerif',
    LiberationSerif = 'LiberationSerif',
    DejaVuSerif = 'DejaVuSerif',
    Merriweather = 'Merriweather',
    Vollkorn = 'Vollkorn',
    LinuxLibertine = 'LinuxLibertine',
    LiberationMono = 'LiberationMono',
    DejaVuMono = 'DejaVuMono',
    JetBrainsMono = 'JetBrainsMono',
    SourceCodePro = 'SourceCodePro',
    Hack = 'Hack',
    FiraMono = 'FiraMono',
    Inconsolata = 'Inconsolata',
    Pacifico = 'Pacifico',
    Parisienne = 'Parisienne',
}

const SYSTEM_FONT_VALUES: ReadonlySet<string> = new Set(Object.values(SystemFont));

/** Il font emoji a colori del container (pacchetto Alpine `font-noto-emoji`): ultimo dello stack di ogni og:image, dopo il
 *  ripiego testuale (prima, le cifre diventerebbero emoji). Verificato dal build come i file di `SYSTEM_FONTS`. */
export const EMOJI_FONT_FILE = `${FONTS_ROOT}/noto/NotoColorEmoji.ttf`;

/** Il pacchetto Alpine di `EMOJI_FONT_FILE`: installato sempre, serve a ogni og:image. */
export const EMOJI_FONT_PACKAGE = 'font-noto-emoji';

/** I sottoinsiemi in cui ogni faccia arriva al browser, come fanno Google Fonts e Fontsource: un `@font-face` per
 *  sottoinsieme, con il suo `unicode-range`, e il browser scarica solo quelli dei caratteri che la pagina usa. `latin` è
 *  l'insieme `latin` di Google Fonts (italiano, inglese, francese, tedesco, spagnolo, punteggiatura e simboli comuni);
 *  `altro` è tutto il resto (latino esteso, greco, cirillico, vietnamita…), scaricato solo da una pagina che ne usa un
 *  carattere. Il taglio lo fanno `generate:statics` per i `SystemFont` e il server per i font del progetto
 *  (`server/font-subset.ts`); le og:image disegnano i file interi. */
export const FONT_SUBSETS = ['latin', 'altro'] as const;
export type FontSubset = (typeof FONT_SUBSETS)[number];

const LATIN_RANGES: readonly (readonly [number, number])[] = [
    [0x0000, 0x00ff], [0x0131, 0x0131], [0x0152, 0x0153], [0x02bb, 0x02bc], [0x02c6, 0x02c6], [0x02da, 0x02da],
    [0x02dc, 0x02dc], [0x0304, 0x0304], [0x0308, 0x0308], [0x0329, 0x0329], [0x2000, 0x206f], [0x20ac, 0x20ac],
    [0x2122, 0x2122], [0x2191, 0x2191], [0x2193, 0x2193], [0x2212, 0x2212], [0x2215, 0x2215], [0xfeff, 0xfeff],
    [0xfffd, 0xfffd],
];

/** I codepoint di un sottoinsieme, come intervalli chiusi in ordine: `altro` è il complemento di `latin`. */
export function fontSubsetRanges(subset: FontSubset): (readonly [number, number])[] {
    if (subset === 'latin') return [...LATIN_RANGES];
    const out: [number, number][] = [];
    let next = 0;
    for (const [from, to] of LATIN_RANGES) {
        if (from > next) out.push([next, from - 1]);
        next = to + 1;
    }
    if (next <= 0x10ffff) out.push([next, 0x10ffff]);
    return out;
}

/** Il valore CSS di `unicode-range` di un sottoinsieme. */
export function fontSubsetUnicodeRange(subset: FontSubset): string {
    const hex = (n: number) => n.toString(16).toUpperCase().padStart(4, '0');
    return fontSubsetRanges(subset).map(([from, to]) => from === to ? `U+${hex(from)}` : `U+${hex(from)}-${hex(to)}`).join(', ');
}

/** I pacchetti Alpine che installano `fonts` e il font emoji, senza doppioni e in ordine: ciò che il Dockerfile passa ad
 *  `apk add`. */
export function systemFontPackages(fonts: readonly SystemFont[]): string[] {
    return [...new Set([...fonts.map(f => SYSTEM_FONTS[f].pacchetto), EMOJI_FONT_PACKAGE])].sort();
}

/** True se `key` è una voce del catalogo di sistema — altrimenti è la `key` di un `CustomFontDef`
 *  di progetto (risolta da un `FontChoice` con `choiceKey()`, sotto). Un solo controllo, usato
 *  ovunque serva distinguere i due casi (risoluzione, metriche, endpoint). */
export function isSystemFont(key: string): key is SystemFont {
    return SYSTEM_FONT_VALUES.has(key);
}

/** Una variante (peso/stile) di un font — un file reale, di sistema (percorso assoluto nel
 *  container) o di progetto (nome file dentro `fonts/`, risolto altrove — vedi
 *  `CustomFontFace`). */
export interface SystemFontFace {
    /** Percorso assoluto nel container. */
    file: string;
    weight: 400 | 700;
    style: 'normal' | 'italic';
}

/** Definizione completa di un font di sistema: nome CSS, famiglia generica, pacchetto Alpine che lo installa e le facce
 *  statiche che il pacchetto porta (la prima è sempre la regular). Peso e stile mancanti (un monospazio senza corsivo,
 *  un calligrafico con la sola regular) li sintetizzano browser e og:image, come per un font del progetto. */
export interface SystemFontDef {
    /** Nome CSS della font-family (`@font-face` nel browser), lo stesso che il file dichiara (verificato dal build). */
    family: string;
    generic: Generic;
    /** Il pacchetto Alpine che installa i file: il Dockerfile installa solo quelli dei font dichiarati. */
    pacchetto: string;
    faces: readonly [regular: SystemFontFace, ...altre: SystemFontFace[]];
}

/** Il catalogo. Percorsi, famiglie, pesi e stili verificati contro il contenuto reale dei pacchetti Alpine (non
 *  indovinati). Aggiungerne uno: una voce nell'enum e una qui, col suo pacchetto; il job «Catalogo font» della CI li
 *  installa tutti e ne verifica l'identità (`scripts/checks/system-fonts-installed.ts --tutti`). */
export const SYSTEM_FONTS: Record<SystemFont, SystemFontDef> = {
    [SystemFont.Roboto]: {
        family: 'Roboto', generic: 'sans-serif', pacchetto: 'font-roboto',
        faces: [
            { file: `${FONTS_ROOT}/roboto/Roboto-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/roboto/Roboto-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/roboto/Roboto-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/roboto/Roboto-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Noto]: {
        family: 'Noto Sans', generic: 'sans-serif', pacchetto: 'font-noto',
        faces: [
            { file: `${FONTS_ROOT}/noto/NotoSans-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/noto/NotoSans-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/noto/NotoSans-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/noto/NotoSans-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Liberation]: {
        family: 'Liberation Sans', generic: 'sans-serif', pacchetto: 'font-liberation',
        faces: [
            { file: `${FONTS_ROOT}/liberation/LiberationSans-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationSans-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationSans-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/liberation/LiberationSans-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.DejaVu]: {
        family: 'DejaVu Sans', generic: 'sans-serif', pacchetto: 'font-dejavu',
        // Regular senza suffisso, "Oblique" (non "Italic") per lo stile inclinato: convenzione del solo ramo Sans/Mono di DejaVu.
        faces: [
            { file: `${FONTS_ROOT}/dejavu/DejaVuSans.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSans-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSans-Oblique.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSans-BoldOblique.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.OpenSans]: {
        family: 'Open Sans', generic: 'sans-serif', pacchetto: 'font-opensans',
        faces: [
            { file: `${FONTS_ROOT}/opensans/OpenSans-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/opensans/OpenSans-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/opensans/OpenSans-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/opensans/OpenSans-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Lato]: {
        family: 'Lato', generic: 'sans-serif', pacchetto: 'font-lato',
        faces: [
            { file: `${FONTS_ROOT}/lato/Lato-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/lato/Lato-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/lato/Lato-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/lato/Lato-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.SourceSans]: {
        family: 'Source Sans 3', generic: 'sans-serif', pacchetto: 'font-source-sans',
        faces: [
            { file: `${FONTS_ROOT}/source-sans/SourceSans3-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/source-sans/SourceSans3-Bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/source-sans/SourceSans3-It.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/source-sans/SourceSans3-BoldIt.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.FiraSans]: {
        family: 'Fira Sans', generic: 'sans-serif', pacchetto: 'font-fira-ttf',
        faces: [
            { file: `${FONTS_ROOT}/TTF/FiraSans-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/TTF/FiraSans-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/TTF/FiraSans-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/TTF/FiraSans-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Montserrat]: {
        family: 'Montserrat', generic: 'sans-serif', pacchetto: 'font-montserrat',
        faces: [
            { file: `${FONTS_ROOT}/montserrat/Montserrat-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/montserrat/Montserrat-Bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/montserrat/Montserrat-Italic.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/montserrat/Montserrat-BoldItalic.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Raleway]: {
        family: 'Raleway', generic: 'sans-serif', pacchetto: 'font-raleway-ttf',
        faces: [
            { file: `${FONTS_ROOT}/TTF/Raleway-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/TTF/Raleway-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/TTF/Raleway-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/TTF/Raleway-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Barlow]: {
        family: 'Barlow', generic: 'sans-serif', pacchetto: 'font-barlow',
        faces: [
            { file: `${FONTS_ROOT}/barlow/Barlow-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/barlow/Barlow-Bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/barlow/Barlow-Italic.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/barlow/Barlow-BoldItalic.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Overpass]: {
        family: 'Overpass', generic: 'sans-serif', pacchetto: 'font-overpass',
        faces: [
            { file: `${FONTS_ROOT}/OTF/overpass-regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/OTF/overpass-bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/OTF/overpass-italic.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/OTF/overpass-bold-italic.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.NotoSerif]: {
        family: 'Noto Serif', generic: 'serif', pacchetto: 'font-noto',
        faces: [
            { file: `${FONTS_ROOT}/noto/NotoSerif-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/noto/NotoSerif-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/noto/NotoSerif-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/noto/NotoSerif-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.LiberationSerif]: {
        family: 'Liberation Serif', generic: 'serif', pacchetto: 'font-liberation',
        faces: [
            { file: `${FONTS_ROOT}/liberation/LiberationSerif-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationSerif-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationSerif-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/liberation/LiberationSerif-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.DejaVuSerif]: {
        family: 'DejaVu Serif', generic: 'serif', pacchetto: 'font-dejavu',
        // Qui "Italic" vero, non "Oblique": DejaVu Serif ha un corsivo disegnato apposta.
        faces: [
            { file: `${FONTS_ROOT}/dejavu/DejaVuSerif.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSerif-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSerif-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSerif-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Merriweather]: {
        family: 'Merriweather', generic: 'serif', pacchetto: 'font-merriweather',
        faces: [
            { file: `${FONTS_ROOT}/merriweather/Merriweather-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/merriweather/Merriweather-Bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/merriweather/Merriweather-Italic.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/merriweather/Merriweather-BoldItalic.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Vollkorn]: {
        family: 'Vollkorn', generic: 'serif', pacchetto: 'font-vollkorn',
        faces: [
            { file: `${FONTS_ROOT}/vollkorn/Vollkorn-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/vollkorn/Vollkorn-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/vollkorn/Vollkorn-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/vollkorn/Vollkorn-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.LinuxLibertine]: {
        family: 'Linux Libertine', generic: 'serif', pacchetto: 'font-linux-libertine',
        faces: [
            { file: `${FONTS_ROOT}/linux-libertine/LinLibertine_Rah.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/linux-libertine/LinLibertine_RBah.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/linux-libertine/LinLibertine_RIah.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/linux-libertine/LinLibertine_RBIah.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.LiberationMono]: {
        family: 'Liberation Mono', generic: 'monospace', pacchetto: 'font-liberation',
        faces: [
            { file: `${FONTS_ROOT}/liberation/LiberationMono-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationMono-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/liberation/LiberationMono-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/liberation/LiberationMono-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.DejaVuMono]: {
        family: 'DejaVu Sans Mono', generic: 'monospace', pacchetto: 'font-dejavu',
        faces: [
            { file: `${FONTS_ROOT}/dejavu/DejaVuSansMono.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSansMono-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSansMono-Oblique.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/dejavu/DejaVuSansMono-BoldOblique.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.JetBrainsMono]: {
        family: 'JetBrains Mono', generic: 'monospace', pacchetto: 'font-jetbrains-mono',
        faces: [
            { file: `${FONTS_ROOT}/jetbrains-mono/JetBrainsMono-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/jetbrains-mono/JetBrainsMono-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/jetbrains-mono/JetBrainsMono-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/jetbrains-mono/JetBrainsMono-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.SourceCodePro]: {
        family: 'Source Code Pro', generic: 'monospace', pacchetto: 'font-adobe-source-code-pro',
        faces: [
            { file: `${FONTS_ROOT}/OTF/SourceCodePro-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/OTF/SourceCodePro-Bold.otf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/OTF/SourceCodePro-It.otf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/OTF/SourceCodePro-BoldIt.otf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.Hack]: {
        family: 'Hack', generic: 'monospace', pacchetto: 'font-hack',
        faces: [
            { file: `${FONTS_ROOT}/hack/Hack-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/hack/Hack-Bold.ttf`, weight: 700, style: 'normal' },
            { file: `${FONTS_ROOT}/hack/Hack-Italic.ttf`, weight: 400, style: 'italic' },
            { file: `${FONTS_ROOT}/hack/Hack-BoldItalic.ttf`, weight: 700, style: 'italic' },
        ],
    },
    [SystemFont.FiraMono]: {
        family: 'Fira Mono', generic: 'monospace', pacchetto: 'font-fira-mono-ttf',
        // Niente corsivo nel disegno: browser e og:image lo sintetizzano.
        faces: [
            { file: `${FONTS_ROOT}/TTF/FiraMono-Regular.ttf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/TTF/FiraMono-Bold.ttf`, weight: 700, style: 'normal' },
        ],
    },
    [SystemFont.Inconsolata]: {
        family: 'Inconsolata', generic: 'monospace', pacchetto: 'font-inconsolata',
        // Niente corsivo nel disegno: browser e og:image lo sintetizzano.
        faces: [
            { file: `${FONTS_ROOT}/inconsolata/Inconsolata-Regular.otf`, weight: 400, style: 'normal' },
            { file: `${FONTS_ROOT}/inconsolata/Inconsolata-Bold.otf`, weight: 700, style: 'normal' },
        ],
    },
    [SystemFont.Pacifico]: {
        family: 'Pacifico', generic: 'cursive', pacchetto: 'font-pacifico',
        // Calligrafico, una faccia sola: per titoli e marchi, non per il corpo del testo.
        faces: [
            { file: `${FONTS_ROOT}/pacifico/Pacifico-Regular.otf`, weight: 400, style: 'normal' },
        ],
    },
    [SystemFont.Parisienne]: {
        family: 'Parisienne', generic: 'cursive', pacchetto: 'font-parisienne',
        // Corsivo inglese, una faccia sola: per firme e titoli, non per il corpo del testo.
        faces: [
            { file: `${FONTS_ROOT}/parisienne/Parisienne-Regular.ttf`, weight: 400, style: 'normal' },
        ],
    },
};

/** Fallback emoji del browser: le emoji dell'OS di chi legge (Apple, Windows, Android/Linux). Noto Color Emoji del container
 *  resta alle og:image: servirla al browser vorrebbe dire 10 MB da scaricare. */
const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji"';

/** Le emoji del browser come famiglie CSS: `--bs-font-emoji` e `.font-emoji` le mettono davanti al corpo del sito. */
export const EMOJI_WEB_FAMILIES = EMOJI;

/** La famiglia generica che chiude uno stack: quella che il browser mostra mentre il font si scarica, o se manca. */
export type Generic = 'sans-serif' | 'serif' | 'monospace' | 'cursive';

/** Compone uno stack CSS: famiglie + famiglia generica + fallback emoji.
 *  L'ordine è critico: mettere l'emoji PRIMA della generic-family causa rendering errato
 *  dei numeri su Safari/iOS per i font custom sprovvisti di cifre (pescano il fallback keycap
 *  dall'emoji font invece del sans-serif standard). */
const stack = (families: string, generic: Generic): string => `${families}, ${generic}, ${EMOJI}`;

/** Stack CSS di un `SystemFont` — per un consumer che vuole UN font specifico invece di un ruolo del design system
 *  (es. `ImgBuildOptions.fontFamily`, `img-builder.service.ts`). Solo BROWSER: le og:image del server registrano i file
 *  (`server/canvas-fonts.ts`). */
export function systemFontWebStack(key: SystemFont): string {
    const def = SYSTEM_FONTS[key];
    return stack(`"${def.family}"`, def.generic);
}

/** Pattern per `CustomFontDef.key`: finisce in un path URL (`/cdn-cgi/font/:key/...`) e nel nome interno del font
 *  nelle og:image — mai libero di contenere caratteri arbitrari. Validato da `validateDesignSystemPreset`. */
export const CUSTOM_FONT_KEY_PATTERN = /^[a-zA-Z0-9_-]+$/;

/** Una variante di un font caricato dal progetto — file nella cartella `fonts/` (accanto a
 *  `global-settings.json`), risolto a percorso assoluto da `server/font-paths.ts`. */
export interface CustomFontFace {
    /** Nome del file nella cartella `fonts/` (es. 'Marlboro.woff2'). */
    file: string;
    weight: 400 | 700;
    style: 'normal' | 'italic';
}

/** Font caricato dal progetto, come si scrive nel design system: in un ruolo o fra gli aggiuntivi, stesso oggetto.
 *  Il caso comune è `{ key: 'brand', faces: ['Brand.woff2'] }`. */
export interface CustomFontDef {
    /** Identità del font: finisce nell'URL dei file (`/cdn-cgi/font/<key>/…`) — vedi `CUSTOM_FONT_KEY_PATTERN`. Non può
     *  coincidere con una voce di `SystemFont` (validato): l'endpoint prova prima il catalogo di sistema. */
    key: string;
    /** Nome CSS della font-family nel `@font-face`. Facoltativo: di serie vale `key`. */
    family?: string;
    /** Almeno una faccia. Un nome di file da solo vale peso 400, stile normale; la forma `{ file, weight, style }` per
     *  le altre. Di solito basta la regular: browser e og:image sintetizzano grassetto e corsivo mancanti. Un peso e
     *  uno stile hanno un file solo (validato). */
    faces: readonly (string | CustomFontFace)[];
    /** La famiglia generica che lo segue nello stack: è quella che si vede mentre il file si scarica. Facoltativa: di
     *  serie quella del ruolo (`monospace` per `mono`, `sans-serif` altrove), quindi un font con le grazie o
     *  calligrafico la dichiara (`'serif'`, `'cursive'`), o al primo disegno compare un bastoni. */
    generic?: Generic;
}

/** Un `CustomFontDef` risolto: `family` e facce in forma piena. È ciò che il resto dell'Engine legge. */
export interface CustomFont {
    key: string;
    family: string;
    faces: readonly CustomFontFace[];
    generic?: Generic;
}

/** Una scelta di font come si scrive nel design system: una voce di `SystemFont` o un `CustomFontDef`, scritto
 *  direttamente dove serve — mai una `string` che rimanda altrove. */
export type FontChoice = SystemFont | CustomFontDef;

/** Una scelta di font risolta (`resolveFontChoice`). */
export type ResolvedFontChoice = SystemFont | CustomFont;

/** Forma piena di una faccia: un nome di file da solo è la regular. */
function resolveFace(face: string | CustomFontFace): CustomFontFace {
    return typeof face === 'string' ? { file: face, weight: 400, style: 'normal' } : face;
}

/** `FontChoice` → `ResolvedFontChoice`: `family` di serie uguale a `key`, facce in forma piena. */
export function resolveFontChoice(choice: FontChoice): ResolvedFontChoice {
    if (typeof choice === 'string') return choice;
    return {
        key: choice.key, family: choice.family ?? choice.key, faces: choice.faces.map(resolveFace),
        ...(choice.generic !== undefined ? { generic: choice.generic } : {}),
    };
}

/** Key di una scelta — il valore dell'enum per un `SystemFont`, `.key` per un font custom. */
export function choiceKey(choice: FontChoice | ResolvedFontChoice): string {
    return typeof choice === 'string' ? choice : choice.key;
}

/** Una sorgente `@font-face` da iniettare — un file di `SystemFont` o di un font custom,
 *  sempre risolto in URL pubblico dallo stesso endpoint (`/cdn-cgi/font/:key/:index`, vedi
 *  `server/routes/system-font.ts`). */
export interface FontFaceSource {
    family: string;
    weight: 400 | 700;
    style: 'normal' | 'italic';
    url: string;
    /** Valore per `@font-face { src: url(...) format(...) }`: sempre WOFF2. I `SystemFont` li converte `generate:statics`
     *  (`scripts/build/system-font-files.ts`), i font del progetto il server all'avvio (`server/custom-web-fonts.ts`);
     *  un file che non si converte si serve com'è, e il browser lo riconosce dai byte. */
    format: 'woff2';
    /** Il sottoinsieme di caratteri del file (`FONT_SUBSETS`) e il suo `unicode-range`. */
    subset: FontSubset;
    unicodeRange: string;
}

/** Input di `resolveFonts`: il gruppo `font` del design system risolto. */
export interface AppFontConfig {
    /** Corpo del sito (`$font-family-base` di Bootstrap) e og:image. Obbligatorio. */
    principale: ResolvedFontChoice;
    /** Codice (`$font-family-monospace`: `code`, `pre`, `kbd`, `.font-monospace`). Assente: quello di Bootstrap. */
    mono?: ResolvedFontChoice;
    /** Titoli (`$headings-font-family` e `$display-font-family`). Assente: seguono il corpo. */
    titoli?: ResolvedFontChoice;
    /** Font aggiuntivi per chiave (camelCase): `.font-<chiave-kebab>` e `--bs-font-<chiave-kebab>`. */
    aggiuntivi: Readonly<Record<string, ResolvedFontChoice>>;
    /** `font.stile` già in CSS (proprietà kebab-case): qui solo per le funzioni OpenType che chiede (`fontFeatures`). */
    stile?: Readonly<Record<string, Readonly<Record<string, string>>>>;
}

/** Le funzioni OpenType che `font.stile` accende oltre a quelle che il taglio tiene di serie (`font-subset.ts`): i tag
 *  di `font-feature-settings` (`'"ss01" 1'` → `ss01`) e le legature facoltative di `font-variant-ligatures`. Il taglio
 *  le tiene in ogni font del sito, o lo stile non avrebbe effetto. Una regola scritta nello SCSS del progetto non è qui:
 *  per quella, la funzione va chiesta anche nello stile. */
export function fontFeatures(stile: Readonly<Record<string, Readonly<Record<string, string>>>> | undefined): readonly string[] {
    const tags = new Set<string>();
    for (const dichiarazioni of Object.values(stile ?? {})) {
        for (const m of (dichiarazioni['font-feature-settings'] ?? '').matchAll(/["']([\x20-\x7e]{4})["']/g)) tags.add(m[1]);
        const legature = dichiarazioni['font-variant-ligatures'] ?? '';
        if (/\bdiscretionary-ligatures\b/.test(legature)) tags.add('dlig');
        if (/\bhistorical-ligatures\b/.test(legature)) tags.add('hlig');
        if (/\bhistorical-forms\b/.test(dichiarazioni['font-variant-alternates'] ?? '')) tags.add('hist');
    }
    return [...tags].sort();
}

/** Output di `resolveFonts`: quello che i consumer (tema, ImgBuilderService, server) leggono davvero. Gli stack sono
 *  già completi (font, famiglia generica, emoji); `null` = il ruolo resta quello di Bootstrap. */
export interface ResolvedFonts {
    /** Stack del corpo: anche il font di chi non legge il CSS (le immagini generate nel browser). */
    principale: string;
    /** Stack del codice, o `null`. */
    mono: string | null;
    /** Stack dei titoli, o `null`. */
    titoli: string | null;
    /** Stack di ogni font aggiuntivo, per chiave camelCase. */
    aggiuntivi: Readonly<Record<string, string>>;
    /** Sorgenti `@font-face` di ogni font scelto, una volta per key: per prime quelle del corpo (la faccia regular
     *  del corpo è quella da precaricare). */
    fontFaces: readonly FontFaceSource[];
    /** Ogni `SystemFont` scritto nel gruppo `font`, una volta: i soli serviti al browser e ammessi da `og.testo`. */
    systemFonts: readonly SystemFont[];
    /** Ogni font custom del sito, una volta per key: serve all'endpoint dei file, alle og:image e a `og.testo`. */
    customFonts: readonly CustomFont[];
    /** Funzioni OpenType in più da tenere nel taglio dei font (`fontFeatures`). */
    features: readonly string[];
}

/** Revisione del modo in cui si producono i file dei font (taglio di `server/font-subset.ts`, conversione WOFF2): entra
 *  nell'impronta degli URL, va aumentata quando cambia il risultato a parità di dichiarazione. */
const FONT_FILE_REVISION = 1;

/** FNV-1a a 32 bit, in base 36: un'impronta corta e sincrona, uguale nel browser e in Node. Non è crittografica: distingue
 *  le versioni di un URL, non protegge niente. */
function fingerprint(text: string): string {
    let hash = 0x811c9dc5;
    for (let i = 0; i < text.length; i++) {
        hash ^= text.charCodeAt(i);
        hash = Math.imul(hash, 0x01000193);
    }
    return (hash >>> 0).toString(36);
}

/** URL pubblico di una faccia — deve combaciare col routing di `server/routes/system-font.ts`
 *  (`/cdn-cgi/font/:key/:index/:subset`), stesso per `SystemFont` e font custom: la chiave è tutto ciò
 *  che serve per disambiguare, l'endpoint prova prima il catalogo di sistema. `?v=` è l'impronta di ciò da cui dipende il
 *  contenuto del file (la faccia, la sua posizione, il sottoinsieme e i suoi caratteri, le funzioni OpenType tenute, la
 *  revisione del taglio): l'endpoint la ignora, ma il browser la usa come chiave di cache, quindi un file servito
 *  `immutable` cambia URL quando cambia ciò che contiene. I byte del pacchetto Alpine non entrano: il ramo è fisso nel
 *  Dockerfile, e un font aggiornato dentro il ramo resta compatibile con la sua dichiarazione. */
function fontFaceUrl(key: string, index: number, subset: FontSubset, face: unknown, features: readonly string[]): string {
    const version = fingerprint(JSON.stringify([FONT_FILE_REVISION, key, index, face, subset, fontSubsetUnicodeRange(subset), features]));
    return `${CdnCgi.font}/${encodeURIComponent(key)}/${index}/${subset}?v=${version}`;
}

/** Famiglia, generica e facce di una scelta. `roleGeneric` è la famiglia generica di un font custom che non la dichiara
 *  (`generic`): quella del ruolo in cui è scritto (monospace per `mono`, sans-serif altrove). */
function describe(choice: ResolvedFontChoice, roleGeneric: Generic): { family: string; generic: Generic; faces: readonly { file: string; weight: 400 | 700; style: 'normal' | 'italic' }[] } {
    if (typeof choice === 'string') {
        const def = SYSTEM_FONTS[choice];
        return { family: def.family, generic: def.generic, faces: def.faces };
    }
    return { family: choice.family, generic: choice.generic ?? roleGeneric, faces: choice.faces };
}

/** Risolve il gruppo `font` nei dati del tema. Pura: nessun accesso al filesystem — che i file dichiarati esistano
 *  davvero è compito del layer server (`canvas-fonts.ts`, che li registra all'avvio, e `system-font.ts`). */
export function resolveFonts(config: AppFontConfig): ResolvedFonts {
    const fontFaces: FontFaceSource[] = [];
    const customFonts = new Map<string, CustomFont>();
    const systemFonts: SystemFont[] = [];
    const included = new Set<string>();
    const features = fontFeatures(config.stile);
    const use = (choice: ResolvedFontChoice | undefined, roleGeneric: Generic): string | null => {
        if (choice == null) return null;
        const key = choiceKey(choice);
        const { family, generic, faces } = describe(choice, roleGeneric);
        if (!included.has(key)) {
            included.add(key);
            // Due facce con lo stesso file (un font variabile dichiarato a 400 e a 700) hanno lo stesso URL: il browser lo
            // scarica una volta.
            faces.forEach(face => {
                // La prima faccia con quel file: è lei che l'endpoint serve a quell'indice, e l'impronta segue lei.
                const index = faces.findIndex(f => f.file === face.file);
                FONT_SUBSETS.forEach(subset => fontFaces.push({
                    family, weight: face.weight, style: face.style, format: 'woff2',
                    url: fontFaceUrl(key, index, subset, faces[index], features),
                    subset, unicodeRange: fontSubsetUnicodeRange(subset),
                }));
            });
            if (typeof choice === 'string') systemFonts.push(choice);
            else customFonts.set(key, choice);
        }
        return stack(`"${family}"`, generic);
    };
    // Il corpo per primo: la sua faccia regular è quella da precaricare (generate-statics).
    const principale = use(config.principale, 'sans-serif') as string;
    const mono = use(config.mono, 'monospace');
    const titoli = use(config.titoli, 'sans-serif');
    const aggiuntivi = Object.fromEntries(
        Object.entries(config.aggiuntivi).map(([nome, choice]) => [nome, use(choice, 'sans-serif') as string]));
    return { principale, mono, titoli, aggiuntivi, fontFaces, systemFonts, customFonts: [...customFonts.values()], features };
}
