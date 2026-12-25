import type { Properties as CssProperties } from 'csstype';
import { type FontChoice, type CustomFontDef, type CustomFontFace, type ResolvedFontChoice, CUSTOM_FONT_KEY_PATTERN, SYSTEM_FONTS, isSystemFont, resolveFontChoice } from './font-system';
import { isPlainObject, withoutUndefined } from './utils/object';
import { canonicalHex, isHexColor } from './utils/color';
import { type SmokeResolver, type SmokeSettings, SmokeError, componiSmoke, contestoSmoke, riscritturaSmokeVecchio, risolviSmoke, risolviSmokeRuolo } from './smoke';

export type { SmokeSettings, SmokeResolver } from './smoke';

/** Design system: bundle di campi (tono, tinta e pannello, chrome per ruolo, palette, font), sempre una funzione (`DesignSystemFactory`), mai un letterale statico. Grammatica: `extendDesignSystem` sotto. */

/** Altezza dell'icona di brand in navbar. */
export type DimensioneIcona = 'media' | 'grande';

/** Ruolo dichiarato da una pagina (`layout.role`): CHE COSA è, non COME appare (lo decide `ruoloPagina`). 4 di serie + ruoli custom `(string & {})`, validati a runtime da `assertRuoloConosciuto`. */
export type PageRole = 'default' | 'legal' | 'error' | 'naked' | (string & {});

/** Comportamento di un ruolo, scritto con gli stessi gruppi del design system (`navbar`, `footer`, `breadcrumb`,
 *  `impaginazione`): un campo assente nel ruolo segue il design system. Due famiglie: gli INTERRUTTORI del sito
 *  (`navbar.show`, `footer.show`, `breadcrumb.show`, `pannello`, `smoke`, `fade`), dove un ruolo può solo spegnere (ciò
 *  che il design system risolto, default compresi, lascia spento resta spento anche se il ruolo lo accende), e i
 *  DEFAULT (`navbar.fissa`, `navbar.marchio`, `impaginazione.larghezza`), dove il design system dà il valore di partenza
 *  e il ruolo lo cambia liberamente. `fitViewport`, `apertura` e `navbar.sopra` non hanno un campo del design system
 *  dietro: li decide il ruolo. */
export interface SpecRuoloPagina {
    navbar?: {
        /** Navbar su questo ruolo; con `navbar.show: false` nel design system resta spenta comunque. */
        show?: boolean;
        /** Navbar agganciata in cima. Assente segue `navbar.fissa`. */
        fissa?: boolean;
        /** Navbar sopra l'apertura: trasparente, con un velo scuro e il testo bianco che restano leggibili su qualunque
         *  immagine, e piena come sempre appena si scorre, si apre il menu, o se l'apertura della pagina è vuota. Vuole
         *  l'apertura accesa nello stesso ruolo. Default `false`. */
        sopra?: boolean;
        /** Icona e nome del sito. QUALE icona: `ShellNavResolver.brandIcon`. */
        marchio?: {
            /** Icona di brand. Assente segue `navbar.marchio.icona`. */
            icona?: boolean;
            /** Nome del sito accanto all'icona. Assente segue `navbar.marchio.nome`. */
            nome?: boolean;
        };
    };
    footer?: {
        /** Footer su questo ruolo; con `footer.show: false` nel design system resta spento comunque. */
        show?: boolean;
    };
    breadcrumb?: {
        /** Breadcrumb su questo ruolo; senza `breadcrumb.show: true` (default `false`) resta spento comunque. */
        show?: boolean;
    };
    impaginazione?: {
        /** Larghezza del contenuto (colonna del pannello, shell di navbar e footer). Assente segue `impaginazione.larghezza`. */
        larghezza?: ContentWidth;
    };
    /** Pannello contenuti; con `elevazione.pannello: 'superficie'` resta spento comunque. */
    pannello?: boolean;
    /** Effetto smoke; senza `smoke` nel design system resta spento comunque. `false` lo spegne, `true` lo accende anche
     *  senza pannello o con `fitViewport`, una funzione lo accende e cambia l'atmosfera di questo ruolo partendo da quella
     *  del sito (`(s) => s.densita('fitta')`). Assente: acceso, tranne con `fitViewport`. Di serie spento in `'legal'`,
     *  `'error'` e `'naked'`. Il pannello non conta: senza, il testo sta sopra lo smoke (`.velo-sfondo` per un titolo). */
    smoke?: boolean | SmokeResolver;
    /** Fade-in d'ingresso pagina; con `movimento: 'fermo'` resta spento comunque. */
    fade?: boolean;
    /** L'apertura del sito (`shell.apertura` in `site.ts`). Si accende solo se la shell la dichiara, il ruolo la spegne;
     *  con `fitViewport` non c'è mai. Di serie spenta in `'legal'`, `'error'` e `'naked'`. */
    apertura?: boolean;
    /** Vista full-bleed senza pannello/container né footer. Default `false`. */
    fitViewport?: boolean;
    /** L'og:image delle pagine di questo ruolo, come il gruppo `og` del design system e fusa sopra di lui campo per campo
     *  (es. `{ tipo: 'scheda' }`). Pannello e navbar spenti dal ruolo spariscono anche dall'og:image. `og.testo` resta del
     *  sito. Di serie `'legal'` è `editoriale`. */
    og?: { tipo?: OgTipo; fondo?: OgFondo; marchio?: { icona?: boolean; nome?: boolean }; soloFoto?: boolean; descrizione?: boolean };
}

/** Un ruolo in forma piatta, come lo legge la shell (`RouteChrome`): ottenuto da `SpecRuoloPagina` con
 *  `appiattisciRuolo`, mai scritto a mano. */
export interface ChromePiatta {
    showNav?: boolean;
    showFooter?: boolean;
    showPanel?: boolean;
    fitViewport?: boolean;
    showSmoke?: boolean;
    showBreadcrumb?: boolean;
    pageFade?: boolean;
    showBrandIcon?: boolean;
    larghezza?: ContentWidth;
    navbarFissa?: boolean;
    marchioNome?: boolean;
    showApertura?: boolean;
    navbarSopra?: boolean;
}

/** `SpecRuoloPagina` (a gruppi, come lo scrive un design system) → `ChromePiatta` (come lo legge la shell). I campi
 *  assenti restano assenti: un ruolo che non li nomina segue il design system. */
export function appiattisciRuolo(spec: SpecRuoloPagina | undefined): ChromePiatta {
    const piatta: ChromePiatta = {
        showNav: spec?.navbar?.show,
        showFooter: spec?.footer?.show,
        showPanel: spec?.pannello,
        fitViewport: spec?.fitViewport,
        // Una funzione accende come `true`: cambia l'atmosfera, e la chrome tiene solo l'interruttore.
        showSmoke: spec?.smoke === undefined ? undefined : spec.smoke !== false,
        showBreadcrumb: spec?.breadcrumb?.show,
        pageFade: spec?.fade,
        showBrandIcon: spec?.navbar?.marchio?.icona,
        larghezza: spec?.impaginazione?.larghezza,
        navbarFissa: spec?.navbar?.fissa,
        marchioNome: spec?.navbar?.marchio?.nome,
        showApertura: spec?.apertura,
        navbarSopra: spec?.navbar?.sopra,
    };
    return withoutUndefined(piatta) as ChromePiatta;
}

/** Chrome del ruolo `'naked'`: pagina nuda, senza navbar, footer, pannello, breadcrumb, smoke né apertura (il
 *  fade d'ingresso segue `movimento`). Valore fisso: `ruoloPagina.naked` è un errore di validazione. */
export const NAKED_CHROME: SpecRuoloPagina = { navbar: { show: false }, footer: { show: false }, pannello: false, breadcrumb: { show: false }, smoke: false, apertura: false };

/** Default di Engine per `'error'` — niente pannello, smoke né apertura, scostabile mappando `ruoloPagina.error`. */
export const ERROR_CHROME_DEFAULT: SpecRuoloPagina = { pannello: false, smoke: false, apertura: false };

/** Default di Engine per `'legal'` — niente smoke decorativo né apertura, og:image `editoriale`, scostabile mappando `ruoloPagina.legal`. */
export const LEGAL_CHROME_DEFAULT: SpecRuoloPagina = { smoke: false, apertura: false, og: { tipo: 'editoriale' } };

/** Il default di Engine di un ruolo, prima di `ruoloPagina`: `'error'` e `'legal'` ne hanno uno, gli altri partono vuoti
 *  (`'naked'` è fisso e non passa da qui: `NAKED_CHROME`). Una fonte sola per chi risolve i ruoli e per chi li valida. */
export function chromeDiSerie(role: string): SpecRuoloPagina {
    return role === 'error' ? ERROR_CHROME_DEFAULT : role === 'legal' ? LEGAL_CHROME_DEFAULT : {};
}

/** 3 velocità nominate per ogni gesto d'apertura/transizione (fade pagina, dropdown, lightbox): un solo asse invece di durate scelte indipendentemente per ognuno. Stesso principio di `tinta`; dà anche la velocità di serie dello smoke. */
export type Movimento = 'fermo' | 'scatto' | 'svelto' | 'morbido';

/** Durate dietro ogni `Movimento`, dalla più lunga alla più corta: `pagina` (fade di pagina),
 *  `pannello` (un pannello che compare: dropdown, lightbox, banner), `micro` (feedback di hover/press
 *  su un controllo già visibile). Mai `micro` > `pannello` > `pagina`. `ritmo` moltiplica le durate di serie
 *  delle transizioni di Bootstrap (bottoni, campi, collapse, modali…): `1` le lascia come sono, `0` le spegne. */
export const MOVIMENTO_DURATA: Record<Movimento, { pagina: string; pannello: string; micro: string; ritmo: number }> = {
    fermo: { pagina: '0s', pannello: '0s', micro: '0s', ritmo: 0 },
    scatto: { pagina: '0.15s', pannello: '0.1s', micro: '0.08s', ritmo: 0.5 },
    svelto: { pagina: '0.25s', pannello: '0.15s', micro: '0.15s', ritmo: 1 },
    morbido: { pagina: '0.45s', pannello: '0.28s', micro: '0.2s', ritmo: 1.5 },
};

/** `elevazione.ombra`: 3 gradi di "quanto una superficie sollevata si stacca da quella sotto" (pannello,
 *  dropdown, menu, FAB, barre). Diventano la scala di Bootstrap: `ombraBarraGiu` `$box-shadow-sm`, `ombra`
 *  `$box-shadow`, `ombraHover` `$box-shadow-lg` (le `--bs-box-shadow*` e le `.shadow-*`); `ombraBarraSu`, verso l'alto,
 *  Bootstrap non ce l'ha. Il raggio d'angolo lo decide `elevazione.angoli`. */
export type Ombra = 'piatta' | 'sospesa' | 'flottante';

/** Valori grezzi dietro ogni `Ombra`, uso interno di `theme-scss.ts`. 'sospesa' è il default. */
export const OMBRA_TIERS: Record<Ombra, { ombra: string; ombraHover: string; ombraBarraGiu: string; ombraBarraSu: string }> = {
    piatta: { ombra: '0 1px 3px rgba(0, 0, 0, 0.10)', ombraHover: '0 2px 6px rgba(0, 0, 0, 0.14)', ombraBarraGiu: '0 1px 2px rgba(0, 0, 0, 0.04)', ombraBarraSu: '0 -1px 2px rgba(0, 0, 0, 0.05)' },
    sospesa: { ombra: '0 10px 24px rgba(0, 0, 0, 0.18)', ombraHover: '0 14px 28px rgba(0, 0, 0, 0.24)', ombraBarraGiu: '0 4px 12px rgba(0, 0, 0, 0.06)', ombraBarraSu: '0 -4px 12px rgba(0, 0, 0, 0.08)' },
    flottante: { ombra: '0 18px 40px rgba(0, 0, 0, 0.24)', ombraHover: '0 24px 52px rgba(0, 0, 0, 0.30)', ombraBarraGiu: '0 6px 18px rgba(0, 0, 0, 0.10)', ombraBarraSu: '0 -6px 18px rgba(0, 0, 0, 0.12)' },
};

/** `elevazione.angoli`: 3 gradi di arrotondamento di tutto il sito, la scala `$border-radius-*` di Bootstrap: bottoni,
 *  campi, card, badge, `.rounded-*`, e il gradino `xl` per pannello, dropdown e menu contestuale. La pillola resta
 *  tale; FAB e immagine ingrandita hanno le loro regole. */
export type Angoli = 'vivi' | 'morbidi' | 'tondi';

/** Valori grezzi dietro ogni `Angoli`, uso interno di `theme-scss.ts`: `$border-radius` (base), `-sm`, `-lg`, `-xl`
 *  (il pannello), `-xxl`. `'morbidi'`, il default, è la scala di serie di Bootstrap col raggio di sempre del pannello
 *  al posto del suo `xl` (1rem). */
export const ANGOLI_TIERS: Record<Angoli, { base: string; sm: string; lg: string; xl: string; xxl: string }> = {
    vivi: { base: '0', sm: '0', lg: '0', xl: '0', xxl: '0' },
    morbidi: { base: '0.375rem', sm: '0.25rem', lg: '0.5rem', xl: '0.85rem', xxl: '2rem' },
    tondi: { base: '0.75rem', sm: '0.5rem', lg: '1rem', xl: '1.25rem', xxl: '2.5rem' },
};

/** 3 gradi di respiro fra chrome, pannello e contenuto (spazio interno del pannello e distacco da
 *  navbar, footer e bordi dello schermo), sui gradini di `$spacers` di Bootstrap: `respiro` sotto md,
 *  `respiroLargo` da md in su. Stesso principio di `elevazione`: un asse nominato, non numeri sparsi. */
export type Densita = 'compatta' | 'normale' | 'ariosa';
export const DENSITA_TIERS: Record<Densita, { respiro: string; respiroLargo: string }> = {
    compatta: { respiro: '0.5rem', respiroLargo: '1rem' },
    normale: { respiro: '1rem', respiroLargo: '1.5rem' },
    ariosa: { respiro: '1.5rem', respiroLargo: '3rem' },
};

/** Larghezza massima dello shell (contenuto, navbar e footer si centrano oltre) per `larghezza`: la
 *  stessa scelta della colonna del pannello, portata agli schermi ultra-wide. */
export const CONTENT_WIDTH_SHELL_MAX: Record<ContentWidth, string> = {
    colonna: '80rem',
    ampio: '90rem',
    pieno: '100rem',
};

/** Larghezza della colonna del pannello contenuti e del breadcrumb sopra, dalla più stretta alla
 *  piena. Senza pannello la pagina occupa tutta la riga, qualunque valore. */
export type ContentWidth = 'colonna' | 'ampio' | 'pieno';

/** Classi Bootstrap grezze dietro ogni `ContentWidth` — SOLO uso interno di `app.component.html`.
 *  `'ampio'` è il default. */
export const CONTENT_WIDTH_CLASSES: Record<ContentWidth, string> = {
    colonna: 'col-12 col-lg-8 offset-lg-2',
    ampio: 'col-12 col-lg-10 offset-lg-1',
    pieno: 'col-12',
};

/** L'offset-lg-N di `CONTENT_WIDTH_CLASSES`, in colonne su 12: campo esplicito invece di re-derivarlo
 *  dalla stringa di classi, così un `ContentWidth` nuovo non compila finché non lo valorizza qui. */
export const CONTENT_WIDTH_OFFSET_LG: Record<ContentWidth, number> = {
    colonna: 2,
    ampio: 1,
    pieno: 0,
};

/** 3 caratteri nominati per il separatore fra le voci del breadcrumb (`BreadcrumbComponent`). */
export type BreadcrumbStile = 'traccia' | 'freccia' | 'punto';

/** Caratteri grezzi dietro ogni `BreadcrumbStile` — SOLO uso interno di `theme-scss.ts` (`$breadcrumb-divider` di Bootstrap).
 *  `'traccia'` (`/`) è il default. */
export const BREADCRUMB_SEPARATORE: Record<BreadcrumbStile, string> = {
    traccia: '/',
    freccia: '›',
    punto: '·',
};

/** 3 soglie nominate di scroll oltre cui compare il FAB "torna su" (`BackToTopComponent`). */
export type BackToTopSoglia = 'pronta' | 'standard' | 'tardiva';

/** Soglie grezze (px) dietro ogni `BackToTopSoglia` — SOLO uso interno di `BackToTopComponent`.
 *  `'standard'` (300px) è il default. */
export const BACK_TO_TOP_SOGLIA_PX: Record<BackToTopSoglia, number> = {
    pronta: 150,
    standard: 300,
    tardiva: 600,
};

/** Profili social nel footer (`footer.social`): icone in fila o un elenco con i nomi. */
export type FooterSocial = 'fila' | 'elenco';

/** Colonne del footer (`footer.colonne`), e quante ne occupa un mattoncino (`larghezza` in `nav.ts`, il marchio). */
export type FooterColonne = 1 | 2 | 3 | 4 | 5 | 6;

/** Un numero di colonne del footer valido: intero da 1 a 6. */
export function isFooterColonne(v: unknown): v is FooterColonne {
    return typeof v === 'number' && Number.isInteger(v) && v >= 1 && v <= 6;
}

/** Larghezza minima di una colonna del footer, in rem: sotto, la colonna va a capo (`nav/_footer.scss`, via il tema). */
export const FOOTER_COLONNA_MIN_REM = 10;
/** Spazio fra le colonne del footer, in rem: il `--space-5` di Bootstrap (`$spacers` 5 = 3rem), lo stesso di `nav/_footer.scss`. */
export const FOOTER_SPAZIO_REM = 3;

/** Bottone di riapertura del cookie banner: `'discreto'` (default, più piccolo) o `'standard'` come gli altri FAB. */
export type CookieReopenStile = 'discreto' | 'standard';

/** 2 stili nominati per il badge di notifiche non lette (`NotificationBellComponent`): `'numero'`
 *  (default) mostra il conteggio, `'puntino'` solo un indicatore. */
export type BadgeNotifiche = 'numero' | 'puntino';

/** Colori delle pastiglie di social e contatti di messaggistica (`app-social-link`, WhatsApp, Telegram):
 *  `'marchio'` (default) i colori ufficiali di ogni rete, `'tema'` la pastiglia neutra del tema, la
 *  stessa di email e telefono. I loghi che il marchio vieta in monocromo (la "G" di Google) restano a colori. */
export type IconeSocial = 'marchio' | 'tema';

/** Intensità dell'alone pulsante dei toggle attivi (`.pulse-live`); `'assente'` lo spegne. Default `'lieve'`. */
export type PulsazioneAttiva = 'assente' | 'lieve' | 'marcata';

/** Moltiplicatore di ampiezza e opacità dell'alone (`--pulsazione`) dietro ogni `PulsazioneAttiva` — SOLO uso interno
 *  di `theme-scss.ts`. `0` lo spegne. `'lieve'` è il default. */
export const PULSAZIONE_TIERS: Record<PulsazioneAttiva, number> = { assente: 0, lieve: 1, marcata: 1.4 };

/** Input di `DesignSystemPreset.og.testo` — testo e font correnti dell'immagine OG, PRIMA
 *  di un'eventuale personalizzazione. */
export interface OgTextTransformInput {
    /** Il titolo che l'immagine mostrerà: in home, con `copertina` o `editoriale`, il nome del sito. */
    title: string;
    /** La descrizione della pagina, o `''`. */
    subtitle: string;
    /** Font dei titoli del sito, già risolto (`font.titoli`, o `font.principale`). */
    font: ResolvedFontChoice;
    /** Lingua della pagina (`it`, `en`…). */
    lang: string;
    /** La pagina è la home (`slot.home`). */
    home: boolean;
    /** Nome del sito. */
    appName: string;
    /** L'impaginazione scelta per questa immagine. */
    tipo: OgTipo;
    /** La descrizione del sito nella lingua della pagina: la `copertina` della home la mostra sotto il titolo, le altre no. */
    descrizioneSito: string;
}

/** Esito di `DesignSystemPreset.og.testo` — vedi il campo per il contratto su `font`. */
export interface OgTextTransformResult {
    title: string;
    subtitle: string;
    /** Assente: resta il font dei titoli. */
    font?: FontChoice;
    /** `undefined` = invariata, `''` = nessuna. */
    descrizioneSito?: string;
}

/** Le tre impaginazioni dell'og:image: `copertina` (centrata, per l'identità), `editoriale` (in alto a sinistra, regge i
 *  titoli lunghi), `scheda` (marchio in alto e titolo sotto; con una foto, la foto intera). */
export type OgTipo = 'copertina' | 'editoriale' | 'scheda';
/** Fondo dell'og:image: `'tema'` le superfici del sito, `'brand'` il colore del brand con testo nero o bianco. */
export type OgFondo = 'tema' | 'brand';

/** Un colore esadecimale come lo scrive un design system: il `#` lo controlla `tsc`, il resto la validazione. */
export type Hex = `#${string}`;

/** Il campionario dei colori del brand (`colori.campioni`), dichiarato una volta e usato per riferimento
 *  negli altri campi colore: `testo: c.sabbia`, `palette: { info: c.ocra }`. Un nome scritto male è un
 *  errore di `tsc`, non un colore sbagliato. Restituisce l'oggetto così com'è: serve al tipo. */
export function campionario<const C extends Readonly<Record<string, Hex>>>(campioni: C): C {
    return campioni;
}

/** I colori di Bootstrap che una voce di `colori.palette` rimpiazza invece di aggiungerne uno. */
export const COLORI_SOSTITUIBILI = ['primary', 'secondary', 'info', 'success', 'warning', 'danger'] as const;
export type ColoreSostituibile = typeof COLORI_SOSTITUIBILI[number];

/** Un colore diverso per tono: `chiaro` vale nel tono chiaro, `scuro` nel tono scuro, entrambi esatti. Solo per `primary`. */
export interface ColorePerTono {
    chiaro: string;
    scuro: string;
}

/** I colori di un design system oltre al brand; `primary`/`secondary`/`info`/`success`/`warning`/`danger` rimpiazzano quelli di Bootstrap.
 *  `primary` accetta anche `{ chiaro, scuro }`, per un brand che nei due toni vuole due colori (un giallo chiaro: scuro
 *  sul pannello bianco, pieno sul fondo nero); ogni altro colore è un hex solo (la validazione rifiuta la forma per tono). */
export type Palette = { primary?: string | ColorePerTono }
    & Partial<Record<Exclude<ColoreSostituibile, 'primary'>, string>>
    & Record<string, string | ColorePerTono>;

/** Quanto le superfici (sfondo, card, hover, muted, tertiary) prendono il colore del brand: `'neutra'` quasi nero o quasi
 *  bianco appena tinto, `'tenue'` a metà strada, `'piena'` la lucentezza del brand. Default (assente) `'neutra'`. */
export type Tinta = 'neutra' | 'tenue' | 'piena';

/** Una tinta diversa per tono: un brand scuro che in `'tenue'` dà un bel fondo scuro ma un fondo chiaro troppo carico
 *  (`{ chiaro: 'neutra', scuro: 'tenue' }`). Entrambi i toni, come `palette.primary`. */
export interface TintaPerTono { chiaro: Tinta; scuro: Tinta }

/** La tinta di un tono, da un valore unico o per tono. */
export function tintaDi(tinta: Tinta | TintaPerTono, tono: 'light' | 'dark'): Tinta {
    return typeof tinta === 'string' ? tinta : tono === 'light' ? tinta.chiaro : tinta.scuro;
}

/** Come il contenuto sta sulla pagina: `'foglio'` su un pannello, un foglio sopra la superficie della pagina;
 *  `'superficie'` direttamente sulla superficie, su ogni pagina e qualunque ruolo. Default (assente) `'foglio'`. */
export type Pannello = 'foglio' | 'superficie';

/** Il design system, raggruppato per area: ogni gruppo è facoltativo e si fonde campo per campo
 *  con quello del design system esteso. Ciò che il design system risolto (default compresi) lascia
 *  spento resta spento su tutto il sito: sugli interruttori un ruolo di pagina può solo spegnere; i campi
 *  che sono default (`SpecRuoloPagina`: icona e nome del marchio, navbar fissa, larghezza) li cambia nei due versi. */
/** Lo stile di un font (`font.stile`): le proprietà CSS standard, coi tipi di `csstype` (gli stessi dello `style` di
 *  React e Vue). Le lunghezze sono stringhe con l'unità (`'0.02em'`); un numero solo dove CSS lo ammette senza unità
 *  (`fontWeight: 600`, `lineHeight: 1.1`). Fuori `fontFamily` e `font`: il font lo sceglie il ruolo. */
export type StileFont = Readonly<Omit<CssProperties<string & {}, string & {}>, 'fontFamily' | 'font' | 'all'>>;

/** `font.stile`: un `StileFont` per ruolo o per chiave di un aggiuntivo. */
export type StileFontPerRuolo = Readonly<{ principale?: StileFont; mono?: StileFont; titoli?: StileFont } & Record<string, StileFont | undefined>>;

/** Lo stile di serie dei titoli nel footer (`footer.titoli`): un'etichetta piccola, in grassetto, maiuscola e spaziata, nel
 *  font dei titoli. */
export const STILE_TITOLI_FOOTER: StileFont = { fontSize: 'var(--fs-sm)', fontWeight: 'bold', textTransform: 'uppercase', letterSpacing: 'var(--ls-wide)' };

/** Come si presenta il testo dei bottoni (`bottoni.stile`): le proprietà tipografiche di CSS, coi tipi di `csstype`.
 *  Solo queste: colori, misure e bordi dei bottoni sono di Bootstrap e del tema (varianti, `elevazione.angoli`,
 *  `bottoni.forma`), e un valore qui li scavalcherebbe senza controllo di contrasto. */
export type StileBottoni = Readonly<Pick<CssProperties<string & {}, string & {}>,
    'textTransform' | 'letterSpacing' | 'wordSpacing' | 'fontWeight' | 'fontStyle' | 'fontStretch'
    | 'fontVariantCaps' | 'fontVariantNumeric' | 'fontFeatureSettings'>>;

/** Le proprietà di `StileBottoni`, per la validazione: il `Record` obbliga a elencarle tutte, e solo quelle. */
const PROPRIETA_BOTTONI: Record<keyof StileBottoni, 1> = {
    textTransform: 1, letterSpacing: 1, wordSpacing: 1, fontWeight: 1, fontStyle: 1, fontStretch: 1,
    fontVariantCaps: 1, fontVariantNumeric: 1, fontFeatureSettings: 1,
};

/** Forma dei bottoni: `'angoli'` segue `elevazione.angoli` come campi e card, `'pillola'` li arrotonda del tutto. */
export type FormaBottoni = 'angoli' | 'pillola';

/** I link nel testo: `'sempre'` sottolineati (Bootstrap), `'passaggio'` sottolineati solo al passaggio e al focus. */
export type SottolineaturaLink = 'sempre' | 'passaggio';

/** Il font dei bottoni: un ruolo del gruppo `font` o la chiave di un aggiuntivo. */
export type FontBottoni = 'principale' | 'titoli' | 'mono' | (string & {});

/** Il tono del sito: `'auto'` quello del dispositivo; `'light'` o `'dark'` fisso, la preferenza del dispositivo non conta;
 *  `'scelta'` lo sceglie chi legge dalla navbar (chiaro, scuro o quello del dispositivo), la scelta resta sul suo dispositivo
 *  e la voce compare da sola nella Cookie Policy. */
export type TonoSito = 'auto' | 'light' | 'dark' | 'scelta';

/** Il tono fisso del sito (`tono.sito` `'light'` o `'dark'`), o `undefined` se lo decide il dispositivo o chi legge. */
export function tonoFisso(sito: TonoSito): 'light' | 'dark' | undefined {
    return sito === 'light' || sito === 'dark' ? sito : undefined;
}

export interface DesignSystemPreset {
    tono?: {
        /** Il tono del sito. Default `'auto'`. */
        sito?: TonoSito;
        /** Tono del pannello contenuti, `'auto'` = quello del sito. Default `'light'` (`'auto'` con un tono fisso del sito). */
        pannello?: 'light' | 'dark' | 'auto';
    };
    colori?: {
        /** Il colore del brand (hex): da qui nascono superfici, link, testo attenuato e, salvo `palette.primary`,
         *  il primary; tale e quale è il colore d'identità di QR, icone dell'app e manifest, e il fondo dell'og:image con
         *  `og.fondo: 'brand'` (di serie l'og:image usa le superfici del sito, col brand nell'accento). Default
         *  `'#0d6efd'`, il blu di serie di Bootstrap. Con un campionario dev'esserne parte (`brand: c.bordeaux`). */
        brand?: string;
        /** Quanto le superfici prendono il colore del brand. Default `'neutra'`. Con `'piena'` di solito il contenuto sta
         *  sulla superficie (`elevazione.pannello: 'superficie'`): un foglio di qualunque tono sopra copre la tinta.
         *  Un valore per i due toni, o `{ chiaro: 'neutra', scuro: 'tenue' }` quando il brand regge la tinta in un tono solo. */
        tinta?: Tinta | TintaPerTono;
        /** Il campionario dei colori del brand (da `campionario()`): nomi camelCase, valori hex. Da solo non
         *  genera classi, solo le variabili `--campione<Nome>` per lo SCSS di progetto; gli altri campi colore
         *  lo usano per riferimento (`testo: c.sabbia`). Estendendo un design system si fonde con quello della base. */
        campioni?: Readonly<Record<string, Hex>>;
        /** Tinta di sfondo e testo al posto del brand; contrasto WCAG sempre garantito. Assente: dal brand. */
        sfondo?: string;
        /** Colore esatto di testo e titoli, uguale nei due toni, al posto di quello calcolato (quasi nero o
         *  quasi bianco). Nessuna correzione: `generate:statics` avvisa se sta sotto 4.5:1 su una superficie.
         *  Vale anche per navbar e footer con `navbar.superficie: 'body'`. Assente: calcolato. */
        testo?: string;
        /** I colori del sito oltre al brand: `primary`, `secondary`, `info`, `success`, `warning` e `danger` sostituiscono
         *  quelli di Bootstrap (`primary` è il riempimento di bottoni, spunte e barre, esatto nei due toni: assente è il brand, corretto per tono), ogni altro nome ne aggiunge uno (`.btn-<nome>`, `.text-<nome>`, `--bs-<nome>`). Fill esatto, testo
         *  leggibile. Nome in camelCase ASCII (`oro`, `oroChiaro`); `light` e `dark` sono i toni di Bootstrap, non colori. */
        palette?: Palette;
        /** Colori delle pastiglie di social e contatti di messaggistica: `'marchio'` quelli di ogni rete, `'tema'` quelli
         *  del sito. Default `'marchio'`. */
        social?: IconeSocial;
    };
    /** Quanto si muove il sito: durata di transizione fra pagine, fade d'ingresso, aperture e alone dei
     *  toggle attivi. `'fermo'` li spegne ovunque, anche nei ruoli che li chiedono. Default `'svelto'`. */
    movimento?: Movimento;
    elevazione?: {
        /** Ombra di pannello, dropdown, menu contestuale, cookie banner, FAB e delle barre (navbar, footer, fasce in fondo). Default `'sospesa'`.
         *  Con `'flottante'` e il pannello, da md in su, navbar e cookie banner si staccano dai bordi dello schermo (respiro di
         *  `impaginazione.densita`, raggio di `angoli`, in tono scuro un filo): fisse o no. Senza pannello restano agganciate. */
        ombra?: Ombra;
        /** Raggio d'angolo di pannello, dropdown, menu e di bottoni, campi, card, badge e dell'immagine ingrandita (i FAB restano tondi). Default `'morbidi'`. */
        angoli?: Angoli;
        /** Come il contenuto sta sulla pagina: `'foglio'` (default) o `'superficie'`. */
        pannello?: Pannello;
    };
    /** Come si dispone il contenuto nella pagina. */
    impaginazione?: {
        /** Larghezza della colonna del pannello contenuti (e del breadcrumb) e, sugli schermi molto larghi, larghezza
         *  massima della shell su cui si allineano navbar e footer. Default `'ampio'`; un ruolo la cambia. */
        larghezza?: ContentWidth;
        /** Respiro fra chrome, pannello e contenuto: spazio interno del pannello e distacco da navbar, footer e bordi. Default `'normale'`. */
        densita?: Densita;
    };
    /** I bottoni di Bootstrap (`.btn`, ogni variante e taglia): forma, font e stile del testo. I colori restano del tema. */
    bottoni?: {
        /** Default `'angoli'`: il raggio di `elevazione.angoli`. `'pillola'`: del tutto arrotondati, in ogni taglia. */
        forma?: FormaBottoni;
        /** Il font del testo: `'titoli'`, `'mono'` o la chiave di un font di `font.aggiuntivi`. Default `'principale'`. */
        font?: FontBottoni;
        /** Come si presenta il testo (`{ textTransform: 'uppercase', letterSpacing: '0.04em', fontWeight: 600 }`), su `.btn`. */
        stile?: StileBottoni;
    };
    /** I link nel testo (`<a>`; voci di menu e bottoni hanno il loro aspetto). */
    link?: {
        /** Default `'sempre'`. `'passaggio'` toglie la sottolineatura a riposo: il link resta riconoscibile solo per il
         *  colore, e WCAG lo ammette con un contrasto di almeno 3:1 sul testo attorno (G183). Il build cerca un colore
         *  del link che lo regga senza perdere il 4.5:1 sul fondo, in ogni tono; dove non esiste, i link restano
         *  sottolineati e `generate:statics` lo dice. */
        sottolineatura?: SottolineaturaLink;
    };
    navbar?: {
        /** `false`: niente navbar su nessuna pagina, qualunque ruolo. Default `true`. */
        show?: boolean;
        /** Navbar fissa allo scroll. Default `false`. */
        fissa?: boolean;
        /** `'brand'` (default): superficie immersiva dal brand; `'body'`: come lo sfondo pagina. Vale anche per il footer. */
        superficie?: 'brand' | 'body';
        /** Etichetta «Menu» accanto alle tre barre del pulsante mobile (da chiuso). Default `false`: solo le tre barre (il nome accessibile resta). */
        etichettaMenu?: boolean;
        /** Bordo attorno al pulsante mobile del menu. Default `false`: solo le tre barre. */
        bordoMenu?: boolean;
        /** Marchio nella navbar: icona e nome del sito. Le combinazioni: icona e nome (default), solo icona (`nome: false`), solo nome (`icona: false`); con entrambi `false` il marchio sparisce del tutto, link alla home compreso. QUALE icona: `ShellNavResolver.brandIcon`. */
        marchio?: {
            /** Icona di brand; `false` la toglie. Default `true`; un ruolo può cambiarla (`navbar.marchio.icona`). */
            icona?: boolean;
            /** Nome del sito accanto all'icona. `false`: resta solo l'icona (il nome rimane per gli screen reader). Torna visibile da solo se l'icona non c'è davvero (ruolo, nessun asset) o non si carica (404). Default `true`; un ruolo può cambiarlo. */
            nome?: boolean;
            /** Altezza dell'icona: `'media'` (default, quanto il testo) o `'grande'` (più alta, per il logo da solo). */
            dimensioneIcona?: DimensioneIcona;
            /** Il nome del sito in un font aggiuntivo (la chiave di `font.aggiuntivi`), con il suo `font.stile`: le voci del menu
             *  restano nel font del corpo. Default: il font della navbar. */
            font?: string;
        };
        /** Badge delle notifiche non lette sul campanellino. Default `'numero'`. */
        badgeNotifiche?: BadgeNotifiche;
    };
    footer?: {
        /** `false`: niente footer su nessuna pagina, qualunque ruolo. Default `true`. */
        show?: boolean;
        /** Colonne del footer: ogni gruppo di primo livello di `nav.ts` e il marchio sono un mattoncino, che ne occupa una
         *  o quante dice la sua `larghezza`; a riga piena si va a capo. Dove N colonne non entrano (un telefono, o una
         *  larghezza del sito troppo stretta) il footer torna alla griglia di `null`. `null` (default): tante colonne quante
         *  ne entrano, tutte uguali, e le larghezze non contano. */
        colonne?: FooterColonne | null;
        /** Come stanno i profili social (`addSocialLink`) in una colonna: `'fila'` (default), icone una accanto all'altra col
         *  nome della rete come nome accessibile; `'elenco'`, una riga per profilo con l'icona e il nome. Vale per i profili
         *  uno dopo l'altro: le altre voci della colonna restano in elenco. */
        social?: FooterSocial;
        /** Primo mattoncino con icona, nome e descrizione del sito, link alla home. Icona e nome seguono `navbar.marchio`; la
         *  descrizione esce dalla riga in fondo al footer e sta qui. `true` (default) occupa 2 colonne, un numero quante ne
         *  dice (con `colonne`), `false` lo toglie e la descrizione torna nella riga in fondo. */
        marchio?: boolean | FooterColonne;
        /** Lo stile dei titoli dentro il footer (`h1`-`h6`, `.h1`-`.h6`, `.display-*`), sopra quello dei titoli del sito
         *  (`font.titoli`, `font.stile.titoli`): proprietà CSS come `font.stile`. Assente vale `STILE_TITOLI_FOOTER` (piccoli,
         *  in grassetto, maiuscoli e spaziati); `null` lo toglie e nel footer i titoli sono come gli altri. */
        titoli?: StileFont | null;
    };
    social?: {
        /** Loghi del sito al posto delle icone di serie: rete (`instagram`, `facebook`… come la riconosce `app-social-link`) →
         *  un SVG servito dal sito (`assets/social/instagram.svg`). Si disegna nel colore del glifo, come le icone di serie
         *  (`colori.social` ne decide la pastiglia). Una rete senza voce tiene l'icona di serie. */
        icone?: Readonly<Record<string, string>>;
    };
    breadcrumb?: {
        /** Breadcrumb sulle pagine (mai sulla home). Default `false`: spento, nessun ruolo lo accende;
         *  `true`: acceso, un ruolo può toglierlo. */
        show?: boolean;
        /** Separatore fra le voci. Default `'traccia'`. */
        stile?: BreadcrumbStile;
        /** Voci oltre le quali il percorso diventa "Home … penultimo ultimo"; `'none'` mai. Intero >= 3 (3 vale come 4: il troncamento ha già quattro voci). Default `4`. */
        maxVoci?: number | 'none';
    };
    fab?: {
        /** Scroll oltre cui compare "torna su". Default `'standard'`. */
        tornaSuSoglia?: BackToTopSoglia;
        /** Bottone di riapertura del cookie banner. Default `'discreto'`. */
        cookie?: CookieReopenStile;
    };
    /** Lo smoke, un'atmosfera di particelle dietro il contenuto: una funzione che riceve il builder già riempito (l'atmosfera
     *  di serie, o quella del design system esteso) e cambia ciò che serve, `(s, ctx) => s.atmosfera('nebbia').colore(c.sabbia)`.
     *  Assente o `false`: spento su ogni pagina, qualunque ruolo. Vedi `smoke.ts`. */
    smoke?: SmokeResolver | false;
    /** I font, come i colori: tre ruoli che sostituiscono quelli di Bootstrap, più font aggiuntivi per chiave. Solo i
     *  font scritti qui sono serviti al browser. */
    font?: {
        /** Corpo del sito e og:image (`$font-family-base`: `var(--bs-body-font-family)`). Obbligatorio nel design system
         *  risolto (preset compreso): è anche il font delle og:image, che il server disegna e non può lasciare al
         *  browser. Mentre il file si scarica il browser mostra la famiglia generica del font. */
        principale?: FontChoice;
        /** Codice (`$font-family-monospace`: `code`, `pre`, `kbd`, `samp`, `.font-monospace`, `var(--bs-font-monospace)`).
         *  Assente: lo stack monospace di Bootstrap. */
        mono?: FontChoice;
        /** Titoli (`h1`–`h6`, `.h1`–`.h6`, `.display-*`, `var(--bs-font-headings)`). Assente: seguono il corpo. */
        titoli?: FontChoice;
        /** Font aggiuntivi per chiave, come i colori di `colori.palette`: la chiave è camelCase, e diventa la classe
         *  `.font-<chiave-kebab>` e la variabile `--bs-font-<chiave-kebab>` (`{ firmaAutore: … }` → `.font-firma-autore`). */
        aggiuntivi?: Readonly<Record<string, FontChoice>>;
        /** Come si presenta ogni font, oltre al font: proprietà CSS libere per ruolo (`principale`, `mono`, `titoli`) o
         *  per chiave di un aggiuntivo, scritte come lo `style` di un componente (`{ textTransform: 'uppercase' }`).
         *  Finiscono dove Bootstrap mette il font di quel ruolo: `titoli` sul suo `%heading` (h1–h6, .h1–.h6) e sui
         *  `.display-*`, `mono` su `code`, `kbd`, `samp`, `pre` e `.font-monospace`, `principale` su `body`, un
         *  aggiuntivo sulla sua `.font-<chiave>`. Valgono anche senza il font del ruolo (titoli che seguono il corpo).
         *  Lo stile di base, non un foglio di stile: media query, `:hover` e annidamenti restano allo SCSS del progetto. */
        stile?: StileFontPerRuolo;
        /** Moltiplica la base del rem (e con lei testo, titoli, spazi e controlli, in proporzione): per un
         *  font con l'occhio piccolo che a 16px si legge minuto. Fra 0.875 e 1.5, default `1`. In percentuale
         *  sulla dimensione scelta dall'utente nel browser, mai in px. */
        scala?: number;
    };
    og?: {
        /** Lo stile dell'og:image, lo stesso con e senza foto: `copertina` (grande e centrata; con una foto, la foto a tutta
         *  pagina sotto un velo), `editoriale` (testo in alto sul lato d'inizio; con una foto, foto da un lato) o `scheda`
         *  (icona e titolo in alto; con una foto, la foto intera e il titolo su un badge). Default `'copertina'`; un ruolo lo
         *  cambia per le sue pagine (`ruoloPagina.<ruolo>.og.tipo`). */
        tipo?: OgTipo;
        /** Default `'tema'`: fondo, riquadro e fascia come il sito, col brand nell'accento. `'brand'`: il brand pieno, senza
         *  riquadro né fascia. */
        fondo?: OgFondo;
        /** Icona e nome del sito sull'og:image. Default quelli di `navbar.marchio`, fusi campo per campo. */
        marchio?: { icona?: boolean; nome?: boolean };
        /** `true`: le og:image con una foto mostrano la foto e basta, senza titolo né icona. Default `false`. Un ruolo lo cambia
         *  per le sue pagine; una pagina per la sua immagine (`otherSEO.ogImage.soloSfondo`, es. una locandina col testo già
         *  scritto). Senza foto non conta: la card generata ha sempre il titolo. */
        soloFoto?: boolean;
        /** `false`: l'og:image mostra il titolo e basta, senza la descrizione della pagina né quella del sito. Default `true`; un
         *  ruolo lo cambia per le sue pagine (`ruoloPagina.<ruolo>.og.descrizione`). Vale anche su ciò che restituisce `og.testo`. */
        descrizione?: boolean;
        /** Testo/font della sola og:image, composto in SSR con la pagina (non usare `inject()`). Il font ammesso è una voce di
         *  `SystemFont` o un font custom scritto nel gruppo `font` (riconosciuto per `key`); un valore diverso è ignorato
         *  (resta il font dei titoli) con un avviso per ogni valore distinto. */
        testo?: (input: OgTextTransformInput) => OgTextTransformResult;
    };
    /** Comportamento per ruolo di pagina (dizionario aperto: una chiave nuova registra il ruolo). `'naked'` è fisso e non si mappa. */
    ruoloPagina?: Partial<Record<PageRole, SpecRuoloPagina>>;
}

/** Rifiuta un colore che non è un hex (`campo` come lo scrive il design system, `nota` dopo il formato atteso): `#RGB` o
 *  `#RRGGBB`, col `#` e senza spazi, come lo vuole il tipo `Hex`. */
function checkHex(name: string, campo: string, value: unknown, nota = ''): void {
    if (isHexColor(value) && value.startsWith('#') && value.trim() === value) return;
    throw new Error(`[DesignSystem] "${name}".${campo}=${JSON.stringify(value)} non è un colore hex valido (atteso #RGB o #RRGGBB${nota}).`);
}

/** Nome di un colore di `colori.palette`: camelCase ASCII (minuscola iniziale, poi lettere e cifre), così `.btn-<kebab>` e
 *  `--bs-<kebab>` si ricavano senza ambiguità. Un nome che coincide con una classe o una variabile che esiste già (`sm` →
 *  `.btn-sm`, `touch` → `.btn-touch`) la colora: è il meccanismo di Bootstrap, che non lo vieta, e lo sceglie chi lo scrive. */
const NOME_COLORE_PATTERN = /^[a-z][a-zA-Z0-9]*$/;

/** Colori di tema di Bootstrap: quelli di `COLORI_SOSTITUIBILI` la palette li rimpiazza, `light` e `dark` sono i toni. */
const COLORI_TEMA_BOOTSTRAP = new Set<string>([...COLORI_SOSTITUIBILI, 'light', 'dark']);

/** `'oroChiaro'` → `'oro-chiaro'` — nome della classe Bootstrap di un colore di `colori.palette`. */
export function toKebabCaseLabel(label: string): string {
    return label
        .replace(/([a-z0-9])([A-Z])/g, '$1-$2')
        .split(/[^a-zA-Z0-9]+/)
        .filter(Boolean)
        .map(part => part.toLowerCase())
        .join('-');
}

/** `'bordeaux'` → `'Bordeaux'`: il nome di un campione nella sua variabile (`--campioneBordeaux`, `theme-scss.ts`). */
export function toPascalCaseLabel(label: string): string {
    return label
        .split(/[^a-zA-Z0-9]+/)
        .filter(Boolean)
        .map(part => part.charAt(0).toUpperCase() + part.slice(1))
        .join('');
}

/** Perché `label` non può essere un colore nuovo di `colori.palette`, o `null` se può. */
function motivoNomeColoreRifiutato(label: string): string | null {
    if (!NOME_COLORE_PATTERN.test(label)) {
        return 'un nome di colore è camelCase ASCII: inizia con una lettera minuscola, poi solo lettere e ' +
            'cifre (es. "oro", "oroChiaro", "blu2") — niente trattini, spazi, accenti o cifra iniziale';
    }
    if (COLORI_TEMA_BOOTSTRAP.has(label)) {
        return `"${label}" è un colore di tema di Bootstrap (fra questi la palette rimpiazza solo ${COLORI_SOSTITUIBILI.join(', ')})`;
    }
    return null;
}

/** Valida `colori.palette`: valori hex e nomi ammessi. */
function checkPalette(name: string, palette: unknown): void {
    if (palette == null) return;
    if (typeof palette !== 'object' || Array.isArray(palette)) {
        throw new Error(`[DesignSystem] "${name}".colori.palette deve essere un oggetto { nome: "#RRGGBB" }.`);
    }
    // Due nomi che diventano la stessa classe (`grigioUI` e `grigioUi` → `.btn-grigio-ui`): nel tema uno coprirebbe l'altro.
    const classi = new Map<string, string>();
    for (const [label, value] of Object.entries(palette)) {
        if (value === undefined) continue;
        const kebab = toKebabCaseLabel(label);
        const altro = classi.get(kebab);
        if (altro !== undefined) {
            throw new Error(`[DesignSystem] "${name}".colori.palette: "${altro}" e "${label}" diventano entrambi .btn-${kebab}; rinominane uno.`);
        }
        classi.set(kebab, label);
        // `primary` per tono: due hex, `chiaro` e `scuro`, nient'altro.
        if (label === 'primary' && value !== null && typeof value === 'object' && !Array.isArray(value)) {
            checkCampiNoti(name, 'colori.palette.primary.', value as Record<string, unknown>, ['chiaro', 'scuro']);
            for (const tono of ['chiaro', 'scuro'] as const) {
                checkHex(name, `colori.palette.primary.${tono}`, (value as Record<string, unknown>)[tono],
                    ': la forma per tono vuole entrambi, { chiaro: "#…", scuro: "#…" }');
            }
            continue;
        }
        if (value !== null && typeof value === 'object') {
            throw new Error(label === 'primary'
                ? `[DesignSystem] "${name}".colori.palette.primary=${JSON.stringify(value)}: atteso un hex ("#7b7127") o { chiaro: "#…", scuro: "#…" }.`
                : `[DesignSystem] "${name}".colori.palette["${label}"]: la forma { chiaro, scuro } vale solo per primary; ` +
                  `gli altri colori di palette sono un hex solo, uguale nei due toni.`);
        }
        checkHex(name, `colori.palette["${label}"]`, value, ', es. "#5c1a2b" — niente canale alpha');
        // I colori di Bootstrap che la palette rimpiazza: niente controlli di nome.
        if ((COLORI_SOSTITUIBILI as readonly string[]).includes(label)) continue;
        const motivo = motivoNomeColoreRifiutato(label);
        if (motivo) {
            throw new Error(`[DesignSystem] "${name}".colori.palette["${label}"]: nome non ammesso — ${motivo}. Scegli un'altra etichetta.`);
        }
    }
}

/** Valida `colori.campioni`: nomi camelCase (diventano `--campione<Nome>`), valori hex. Nessun controllo di
 *  collisione con Bootstrap: un campione non genera classi. */
function checkCampioni(name: string, campioni: unknown): void {
    if (campioni === undefined) return;
    if (!isPlainObject(campioni)) {
        throw new Error(`[DesignSystem] "${name}".colori.campioni deve essere un oggetto { nome: '#hex' } (vedi campionario()).`);
    }
    for (const [label, value] of Object.entries(campioni)) {
        if (!NOME_COLORE_PATTERN.test(label)) {
            throw new Error(
                `[DesignSystem] "${name}".colori.campioni["${label}"]: nome non ammesso — camelCase ASCII, inizia con ` +
                `una lettera minuscola (es. "sabbia", "verdeBosco").`
            );
        }
        checkHex(name, `colori.campioni["${label}"]`, value);
    }
}

/** Brand di un design system che non lo dichiara (`colori.brand`): il primary di serie di Bootstrap (`$blue`). */
export const BRAND_DEFAULT = '#0d6efd';

/** `#RGB`/`#RRGGBB` (e `#RRGGBBAA`, senza alpha) nella forma lunga minuscola: due hex sono lo
 *  stesso colore se coincidono qui. */
export function hexNormalizzato(hex: string): string {
    const h = hex.length === 9 ? hex.slice(0, 7) : hex;
    return canonicalHex(h) ?? h.toLowerCase();
}

/** Con un campionario, ogni colore del design system (`brand`, `sfondo`, `testo`, `palette`; lo smoke lo controlla il suo
 *  builder) deve esserne parte. Il controllo è sul valore: `c.sabbia` è un hex come un altro, e un colore
 *  scritto a mano passa solo se è già un campione. */
function checkColoriDalCampionario(name: string, preset: DesignSystemPreset): void {
    const campioni = preset.colori?.campioni ?? {};
    if (Object.keys(campioni).length === 0) return;
    const valori = new Set(Object.values(campioni).map(hexNormalizzato));
    const usati: [string, string | undefined][] = [
        ['colori.brand', preset.colori?.brand],
        ['colori.sfondo', preset.colori?.sfondo],
        ['colori.testo', preset.colori?.testo],
        ...Object.entries(preset.colori?.palette ?? {}).flatMap(([label, colore]): [string, string | undefined][] =>
            typeof colore === 'object' && colore !== null
                ? [[`colori.palette.${label}.chiaro`, colore.chiaro], [`colori.palette.${label}.scuro`, colore.scuro]]
                : [[`colori.palette.${label}`, colore]]),
    ];
    for (const [campo, hex] of usati) {
        if (hex === undefined || valori.has(hexNormalizzato(hex))) continue;
        throw new Error(
            `[DesignSystem] "${name}".${campo}=${JSON.stringify(hex)} non è nel campionario: con colori.campioni ` +
            `dichiarato, ogni colore del design system viene da lì. Aggiungilo a colori.campioni con un nome ` +
            `(es. nomeColore: '${hex}') e usalo per riferimento, o togli il campionario.`
        );
    }
}

/** Valori ammessi di un campo enumerato; il `Record` obbliga a elencarli tutti. */
function valoriDi<T extends string>(valori: Record<T, unknown>): readonly string[] {
    return Object.keys(valori);
}

/** Regola di un campo: valori ammessi, booleano, funzione, oppure `'a parte'` (validato da codice dedicato). */
type RegolaCampo = readonly string[] | 'boolean' | 'function' | 'a parte' | { readonly [campo: string]: RegolaCampo };

/** I gruppi del design system: si fondono campo per campo, non si sostituiscono interi. */
const GRUPPI = ['tono', 'colori', 'elevazione', 'impaginazione', 'bottoni', 'link', 'navbar', 'footer', 'social', 'breadcrumb', 'fab', 'font', 'og'] as const;
type Gruppo = typeof GRUPPI[number];

const TINTE = valoriDi<Tinta>({ neutra: 1, tenue: 1, piena: 1 });

/** `colori.tinta`: una delle tre, o `{ chiaro, scuro }` con entrambi i toni. */
function checkTinta(name: string, value: unknown): void {
    if (value === undefined) return;
    const ammessi = TINTE.map(v => `'${v}'`).join(', ');
    if (typeof value === 'string') {
        if (!TINTE.includes(value)) throw new Error(`[DesignSystem] "${name}".colori.tinta=${JSON.stringify(value)} non valido: valori ammessi ${ammessi}, o { chiaro, scuro }.`);
        return;
    }
    if (!isPlainObject(value)) throw new Error(`[DesignSystem] "${name}".colori.tinta=${JSON.stringify(value)}: atteso ${ammessi} o { chiaro: …, scuro: … }.`);
    checkCampiNoti(name, 'colori.tinta.', value, ['chiaro', 'scuro']);
    for (const tono of ['chiaro', 'scuro'] as const) {
        if (typeof value[tono] !== 'string' || !TINTE.includes(value[tono])) {
            throw new Error(`[DesignSystem] "${name}".colori.tinta.${tono}=${JSON.stringify(value[tono])} non valido: la forma per tono vuole entrambi, ognuno fra ${ammessi}.`);
        }
    }
}

/** Campi di ogni gruppo e loro regola: i tipi obbligano a elencarli tutti, e solo quelli. */
const REGOLE_GRUPPI: { [G in Gruppo]: Record<keyof NonNullable<DesignSystemPreset[G]>, RegolaCampo> } = {
    tono: {
        sito: valoriDi<TonoSito>({ auto: 1, light: 1, dark: 1, scelta: 1 }),
        pannello: valoriDi<'light' | 'dark' | 'auto'>({ light: 1, dark: 1, auto: 1 }),
    },
    colori: {
        tinta: 'a parte',
        brand: 'a parte',
        campioni: 'a parte',
        sfondo: 'a parte',
        testo: 'a parte',
        palette: 'a parte',
        social: valoriDi<IconeSocial>({ marchio: 1, tema: 1 }),
    },
    elevazione: { ombra: valoriDi(OMBRA_TIERS), angoli: valoriDi(ANGOLI_TIERS), pannello: valoriDi<Pannello>({ foglio: 1, superficie: 1 }) },
    impaginazione: { larghezza: valoriDi(CONTENT_WIDTH_CLASSES), densita: valoriDi(DENSITA_TIERS) },
    bottoni: { forma: valoriDi<FormaBottoni>({ angoli: 1, pillola: 1 }), font: 'a parte', stile: 'a parte' },
    link: { sottolineatura: valoriDi<SottolineaturaLink>({ sempre: 1, passaggio: 1 }) },
    navbar: {
        show: 'boolean', fissa: 'boolean', superficie: valoriDi<'brand' | 'body'>({ brand: 1, body: 1 }), etichettaMenu: 'boolean', bordoMenu: 'boolean',
        marchio: { icona: 'boolean', nome: 'boolean', dimensioneIcona: valoriDi<DimensioneIcona>({ media: 1, grande: 1 }), font: 'a parte' },
        badgeNotifiche: valoriDi<BadgeNotifiche>({ numero: 1, puntino: 1 }),
    },
    footer: { show: 'boolean', colonne: 'a parte', social: valoriDi<FooterSocial>({ fila: 1, elenco: 1 }), marchio: 'a parte', titoli: 'a parte' },
    social: { icone: 'a parte' },
    breadcrumb: { show: 'boolean', stile: valoriDi(BREADCRUMB_SEPARATORE), maxVoci: 'a parte' },
    fab: { tornaSuSoglia: valoriDi(BACK_TO_TOP_SOGLIA_PX), cookie: valoriDi<CookieReopenStile>({ discreto: 1, standard: 1 }) },
    font: { principale: 'a parte', mono: 'a parte', titoli: 'a parte', aggiuntivi: 'a parte', stile: 'a parte', scala: 'a parte' },
    og: {
        tipo: valoriDi<OgTipo>({ copertina: 1, editoriale: 1, scheda: 1 }),
        fondo: valoriDi<OgFondo>({ tema: 1, brand: 1 }),
        marchio: { icona: 'boolean', nome: 'boolean' },
        soloFoto: 'boolean',
        descrizione: 'boolean',
        testo: 'function',
    },
};

/** Campi fuori dai gruppi e loro regola. */
const REGOLE_RADICE: Record<Exclude<keyof DesignSystemPreset, Gruppo>, RegolaCampo> = {
    movimento: valoriDi(MOVIMENTO_DURATA),
    ruoloPagina: 'a parte',
    smoke: 'a parte',
};

/** Campi di `SpecRuoloPagina` e loro regola: i tipi obbligano a elencarli tutti, e solo quelli. */
const REGOLE_RUOLO: Record<keyof SpecRuoloPagina, RegolaCampo> = {
    navbar: { show: 'boolean', fissa: 'boolean', sopra: 'boolean', marchio: { icona: 'boolean', nome: 'boolean' } },
    footer: { show: 'boolean' },
    breadcrumb: { show: 'boolean' },
    impaginazione: { larghezza: valoriDi(CONTENT_WIDTH_CLASSES) },
    pannello: 'boolean', smoke: 'a parte', fade: 'boolean', apertura: 'boolean', fitViewport: 'boolean',
    og: { tipo: REGOLE_GRUPPI.og.tipo, fondo: REGOLE_GRUPPI.og.fondo, marchio: REGOLE_GRUPPI.og.marchio, soloFoto: 'boolean', descrizione: 'boolean' },
};

/** Controlla un campo contro la sua regola; `undefined` vale "non specificato" e passa sempre. */
function checkCampo(name: string, path: string, value: unknown, regola: RegolaCampo): void {
    if (value === undefined || regola === 'a parte') return;
    if (typeof regola === 'object' && !Array.isArray(regola)) {
        if (!isPlainObject(value)) throw new Error(`[DesignSystem] "${name}".${path} deve essere un oggetto.`);
        const sottoregole = regola as { readonly [campo: string]: RegolaCampo };
        checkCampiNoti(name, `${path}.`, value, Object.keys(sottoregole));
        for (const [field, sotto] of Object.entries(sottoregole)) checkCampo(name, `${path}.${field}`, value[field], sotto);
        return;
    }
    if (regola === 'boolean') {
        if (typeof value !== 'boolean') {
            throw new Error(`[DesignSystem] "${name}".${path}=${JSON.stringify(value)} non valido: atteso true o false.`);
        }
        return;
    }
    if (regola === 'function') {
        if (typeof value !== 'function') {
            throw new Error(`[DesignSystem] "${name}".${path} deve essere una funzione.`);
        }
        return;
    }
    const ammessi = regola as readonly string[];
    if (typeof value !== 'string' || !ammessi.includes(value)) {
        throw new Error(
            `[DesignSystem] "${name}".${path}=${JSON.stringify(value)} non valido: valori ammessi ` +
            `${ammessi.map(v => `'${v}'`).join(', ')}.`
        );
    }
}

/** Nessun campo fuori da `ammessi`: un nome sbagliato non passa ignorato in silenzio. */
function checkCampiNoti(name: string, path: string, obj: Record<string, unknown>, ammessi: readonly string[]): void {
    for (const key of Object.keys(obj)) {
        if (!ammessi.includes(key)) {
            throw new Error(
                `[DesignSystem] "${name}".${path}${key}: campo sconosciuto (campi ammessi: ${ammessi.join(', ')}).`
            );
        }
    }
}

/** Valida `ruoloPagina`: oggetto di ruoli, ogni ruolo con soli campi noti di `SpecRuoloPagina` e valori ammessi, niente `'naked'`. */
function checkRuoloPagina(name: string, ruoli: unknown): void {
    if (ruoli === undefined) return;
    if (!isPlainObject(ruoli)) {
        throw new Error(`[DesignSystem] "${name}".ruoloPagina deve essere un oggetto { ruolo: { ... } }.`);
    }
    for (const [role, spec] of Object.entries(ruoli)) {
        if (role === 'naked') {
            throw new Error(
                `[DesignSystem] "${name}".ruoloPagina.naked non è ammesso: il ruolo 'naked' è fisso (niente ` +
                `navbar, footer, pannello, breadcrumb né smoke) e nessun design system lo personalizza. ` +
                `Per una variante registra un ruolo custom con un altro nome.`
            );
        }
        if (spec === undefined) continue;
        if (!isPlainObject(spec)) {
            throw new Error(`[DesignSystem] "${name}".ruoloPagina.${role} deve essere un oggetto (es. { navbar: { show: false } }).`);
        }
        checkCampo(name, `ruoloPagina.${role}`, spec, REGOLE_RUOLO);
        const s = spec as SpecRuoloPagina;
        // Un ruolo nato senza apertura (`legal`, `error`) la riaccende solo con un `apertura: true` scritto.
        const apertura = s.apertura ?? chromeDiSerie(role).apertura;
        if (s.navbar?.sopra === true && (s.fitViewport === true || apertura === false)) {
            const motivo = s.fitViewport === true ? 'fitViewport: true la toglie'
                : s.apertura === false ? 'apertura: false' : `il ruolo '${role}' è senza apertura di serie`;
            throw new Error(
                `[DesignSystem] "${name}".ruoloPagina.${role}.navbar.sopra: la navbar sopra l'apertura vuole l'apertura, e in ` +
                `questo ruolo non c'è (${motivo}). ` +
                `Togli navbar.sopra, o accendi l'apertura (apertura: true).`);
        }
    }
}

/** Valida lo smoke: la forma vecchia (un gruppo) con la riscrittura pronta, poi la funzione del sito e quelle dei ruoli,
 *  eseguite sul builder: un nome fuori scala, un numero fuori limite o un colore fuori campionario si fermano qui. */
function checkSmoke(name: string, preset: DesignSystemPreset): void {
    const smoke: unknown = preset.smoke;
    if (isPlainObject(smoke)) {
        throw new Error(
            `[DesignSystem] "${name}".smoke: il gruppo { enable, color, opacity, intensita } non esiste più, lo smoke è una funzione ` +
            `che riceve il builder dell'atmosfera. Riscritto: ${riscritturaSmokeVecchio(smoke)}. ` +
            `Con un campionario, il colore è un campione (colore(c.nome)) o un colore del tema ('brand', un nome di palette).`);
    }
    if (smoke !== undefined && smoke !== false && typeof smoke !== 'function') {
        throw new Error(`[DesignSystem] "${name}".smoke=${JSON.stringify(smoke)}: atteso una funzione (s) => s.atmosfera('nebbia'), o false.`);
    }
    const ctx = contestoSmoke(preset.movimento, preset.colori?.campioni, preset.colori?.palette);
    try {
        const sito = risolviSmoke(preset.smoke, ctx);
        for (const [ruolo, spec] of Object.entries(preset.ruoloPagina ?? {})) {
            const delRuolo: unknown = spec?.smoke;
            if (delRuolo === undefined || typeof delRuolo === 'boolean') continue;
            if (typeof delRuolo !== 'function') {
                throw new Error(`[DesignSystem] "${name}".ruoloPagina.${ruolo}.smoke=${JSON.stringify(delRuolo)}: atteso true, false o una funzione (s) => s.densita('fitta').`);
            }
            risolviSmokeRuolo(sito, delRuolo as SmokeResolver, ctx, ruolo);
        }
    } catch (err) {
        if (err instanceof SmokeError) throw new Error(`[DesignSystem] "${name}".${err.message}`);
        throw err;
    }
}

/** Valida un design system risolto (campi noti, valori ammessi, hex validi, nomi di palette, font): chiamata a ogni esecuzione della factory di `extendDesignSystem`. */
export function validateDesignSystemPreset(name: string, preset: DesignSystemPreset): void {
    const raw = preset as Record<string, unknown>;
    if (isPlainObject(raw['colori']) && 'superfici' in raw['colori']) {
        throw new Error(
            `[DesignSystem] "${name}".colori.superfici non esiste più: è diventato due campi, \`colori.tinta\` ('neutra' | 'tenue' | 'piena') ` +
            `ed \`elevazione.pannello\` ('foglio' | 'superficie'). 'foglio' = nessuno dei due; 'distinte' = pannello: 'superficie'; ` +
            `'tenue' = tinta: 'tenue', pannello: 'superficie'; 'tenue-flottante' = tinta: 'tenue'; 'fusione' = tinta: 'piena', pannello: 'superficie'.`
        );
    }
    if (isPlainObject(raw['tono']) && ('forza' in raw['tono'] || 'scelta' in raw['tono'])) {
        throw new Error(
            `[DesignSystem] "${name}".tono.forza e tono.scelta non esistono più: sono un campo solo, \`tono.sito\` ` +
            `('auto' | 'light' | 'dark' | 'scelta'). forza: 'dark' = sito: 'dark'; scelta: true = sito: 'scelta'; nessuno dei due = 'auto'.`
        );
    }
    checkCampiNoti(name, '', raw, [...GRUPPI, ...Object.keys(REGOLE_RADICE)]);
    for (const [field, regola] of Object.entries(REGOLE_RADICE)) checkCampo(name, field, raw[field], regola);
    for (const gruppo of GRUPPI) {
        const valore = raw[gruppo];
        if (valore === undefined) continue;
        if (!isPlainObject(valore)) {
            throw new Error(`[DesignSystem] "${name}".${gruppo} deve essere un oggetto.`);
        }
        const regole: Record<string, RegolaCampo> = REGOLE_GRUPPI[gruppo];
        checkCampiNoti(name, `${gruppo}.`, valore, Object.keys(regole));
        for (const [field, regola] of Object.entries(regole)) checkCampo(name, `${gruppo}.${field}`, valore[field], regola);
    }
    checkRuoloPagina(name, preset.ruoloPagina);

    const colori = preset.colori ?? {};
    for (const campo of ['brand', 'sfondo', 'testo'] as const) {
        if (colori[campo] != null) checkHex(name, `colori.${campo}`, colori[campo], ', es. "#131e55" — niente canale alpha');
    }
    checkTinta(name, colori.tinta);
    checkPalette(name, colori.palette);
    checkCampioni(name, colori.campioni);
    checkColoriDalCampionario(name, preset);

    checkSmoke(name, preset);
    const icone: unknown = preset.social?.icone;
    if (icone !== undefined) {
        if (!isPlainObject(icone)) throw new Error(`[DesignSystem] "${name}".social.icone: atteso un oggetto rete → file SVG.`);
        for (const [rete, file] of Object.entries(icone)) {
            if (!/^[a-z][a-z0-9]*$/.test(rete)) throw new Error(`[DesignSystem] "${name}".social.icone.${rete}: la rete è una chiave minuscola (instagram, facebook…).`);
            if (typeof file !== 'string' || !/^[A-Za-z0-9_\-/.]+\.svg$/.test(file) || file.includes('..') || file.startsWith('//'))
                throw new Error(`[DesignSystem] "${name}".social.icone.${rete}=${JSON.stringify(file)}: atteso il percorso di un file .svg del sito (es. "assets/social/${rete}.svg").`);
        }
    }
    const fontMarchio: unknown = preset.navbar?.marchio?.font;
    if (fontMarchio !== undefined && (typeof fontMarchio !== 'string' || !Object.hasOwn(preset.font?.aggiuntivi ?? {}, fontMarchio))) {
        throw new Error(`[DesignSystem] "${name}".navbar.marchio.font=${JSON.stringify(fontMarchio)}: dev'essere una chiave di font.aggiuntivi `
            + `(${Object.keys(preset.font?.aggiuntivi ?? {}).join(', ') || 'nessuna dichiarata'}).`);
    }
    const colonne: unknown = preset.footer?.colonne;
    if (colonne != null && !isFooterColonne(colonne)) {
        // String(): JSON.stringify scriverebbe "null" per NaN e Infinity, un messaggio che indica il valore sbagliato.
        throw new Error(
            `[DesignSystem] "${name}".footer.colonne=${typeof colonne === 'number' ? String(colonne) : JSON.stringify(colonne)} non valido: ` +
            `deve essere un intero da 1 a 6 oppure null (tante quante ne entrano, il default).` +
            (colonne === 'auto' ? ` 'auto' non esiste più: è null, o il campo tolto.` : '')
        );
    }
    const marchioFooter: unknown = preset.footer?.marchio;
    if (marchioFooter !== undefined && typeof marchioFooter !== 'boolean' && !isFooterColonne(marchioFooter)) {
        throw new Error(
            `[DesignSystem] "${name}".footer.marchio=${typeof marchioFooter === 'number' ? String(marchioFooter) : JSON.stringify(marchioFooter)} ` +
            `non valido: true, false o le colonne che occupa, un intero da 1 a 6.`
        );
    }
    const titoliFooter: unknown = preset.footer?.titoli;
    if (titoliFooter != null) checkStileFont(name, 'footer.titoli', 'titoli', titoliFooter);
    const maxItems = preset.breadcrumb?.maxVoci;
    if (maxItems !== undefined && maxItems !== 'none' && (!Number.isInteger(maxItems) || maxItems < 3)) {
        throw new Error(
            `[DesignSystem] "${name}".breadcrumb.maxVoci=${JSON.stringify(maxItems)} non valido: deve essere un ` +
            `intero >= 3 (il troncamento mostra Home, "…", penultimo e ultimo, quindi accorcia da 5 voci in su: ` +
            `3 vale come 4) oppure la stringa 'none'.`
        );
    }
    const scala = preset.font?.scala;
    if (scala !== undefined
        && (typeof scala !== 'number' || !Number.isFinite(scala) || scala < FONT_SCALA_MIN || scala > FONT_SCALA_MAX)) {
        throw new Error(
            `[DesignSystem] "${name}".font.scala=${JSON.stringify(scala)} non valido: atteso un numero fra ${FONT_SCALA_MIN} e ` +
            `${FONT_SCALA_MAX} (1 = la dimensione scelta dall'utente nel browser, 1.125 = un ottavo più grande).`
        );
    }
    checkFonts(name, preset.font);
    checkBottoni(name, preset);
}

/** Valida `bottoni.font` (un ruolo o un aggiuntivo dichiarato) e `bottoni.stile` (solo proprietà tipografiche, valori sicuri). */
function checkBottoni(name: string, preset: DesignSystemPreset): void {
    const font: unknown = preset.bottoni?.font;
    if (font !== undefined) {
        const ammessi = [...RUOLI_FONT, ...Object.keys(preset.font?.aggiuntivi ?? {})];
        if (typeof font !== 'string' || !ammessi.includes(font)) {
            throw new Error(
                `[DesignSystem] "${name}".bottoni.font=${JSON.stringify(font)}: atteso un ruolo del gruppo font o la chiave di ` +
                `un font aggiuntivo (${ammessi.map(a => `"${a}"`).join(', ')}).`);
        }
    }
    const stile: unknown = preset.bottoni?.stile;
    if (stile === undefined) return;
    if (!isPlainObject(stile)) {
        throw new Error(`[DesignSystem] "${name}".bottoni.stile deve essere un oggetto { proprietà: valore }, come lo style di un componente.`);
    }
    for (const [prop, valore] of Object.entries(stile)) {
        if (!Object.hasOwn(PROPRIETA_BOTTONI, prop)) {
            throw new Error(
                `[DesignSystem] "${name}".bottoni.stile.${prop}: non è una proprietà del testo dei bottoni. Ammesse: ` +
                `${Object.keys(PROPRIETA_BOTTONI).join(', ')}. Colori, misure e bordi sono del tema (varianti, ` +
                `elevazione.angoli, bottoni.forma); il font è bottoni.font.`);
        }
        if (valore !== undefined && !valoreStileValido(valore)) {
            throw new Error(
                `[DesignSystem] "${name}".bottoni.stile.${prop}=${JSON.stringify(valore)}: atteso un valore CSS, una stringa non ` +
                `vuota (senza ; { } < > \\ ! url( né commenti, virgolette chiuse) o un numero finito.`);
        }
    }
}

/** Limiti di `font.scala`: sotto, il corpo scenderebbe a ridosso di `--fs-xs`; sopra, i gradini fissi
 *  in px (breakpoint, immagini) non terrebbero più il passo col testo. */
const FONT_SCALA_MIN = 0.875;
const FONT_SCALA_MAX = 1.5;

/** Nome di file di una faccia: solo il nome, senza cartelle, con estensione di font. */
const FONT_FILE_PATTERN = /^[^\\/:*?"<>|\x00-\x1f]+\.(ttf|otf|woff|woff2)$/i;

/** Caratteri che romperebbero la `font-family` nel CSS generato. */
const FONT_FAMILY_VIETATI = /["\\;{}<>\r\n]/;

/** Chiavi di `font.aggiuntivi` che non sono libere: le prime due sono le variabili di Bootstrap (`--bs-font-sans-serif`,
 *  `--bs-font-monospace`, e `.font-monospace`), le altre due quelle che l'Engine aggiunge (`--bs-font-headings` dei titoli,
 *  `--bs-font-emoji` e `.font-emoji`). */
const CHIAVI_FONT_RISERVATE = new Set(['sans-serif', 'monospace', 'headings', 'emoji']);

/** Valida il gruppo `font`: i tre ruoli, gli aggiuntivi (chiavi e font) e la coerenza dei font custom fra loro. */
function checkFonts(name: string, font: DesignSystemPreset['font']): void {
    const custom = new Map<string, { campo: string; firma: string }>();
    // La famiglia CSS di ogni font usato: due font diversi con la stessa famiglia avrebbero `@font-face` in gara, e il
    // browser terrebbe l'ultimo (un ruolo disegnato col font dell'altro).
    const famiglie = new Map<string, { campo: string; key: string }>();
    const checkFamiglia = (campo: string, key: string, family: string): void => {
        const nome = family.trim().toLowerCase();
        const altra = famiglie.get(nome);
        if (altra && altra.key !== key) {
            throw new Error(
                `[DesignSystem] "${name}".${campo}: la famiglia "${family}" è già quella di ${altra.campo} ("${altra.key}"). ` +
                `Due font diversi con la stessa famiglia si coprono a vicenda: dai a questo una family diversa.`);
        }
        famiglie.set(nome, { campo, key });
    };
    const checkChoice = (campo: string, choice: unknown): void => {
        if (typeof choice === 'string') {
            if (!isSystemFont(choice)) throw new Error(`[DesignSystem] "${name}".${campo}: "${choice}" non è una voce di SystemFont valida.`);
            checkFamiglia(campo, choice, SYSTEM_FONTS[choice].family);
            return;
        }
        checkCustomFontDef(name, campo, choice as CustomFontDef);
        // La stessa key in due punti: lo stesso font (un URL, un nome nelle og:image), quindi la stessa definizione.
        const def = choice as CustomFontDef;
        const firma = JSON.stringify(resolveFontChoice(def));
        const altro = custom.get(def.key);
        if (altro && altro.firma !== firma) {
            throw new Error(
                `[DesignSystem] "${name}".${campo}: la key "${def.key}" è già usata in ${altro.campo} per un font diverso. ` +
                `Una key è un font solo: stessa definizione nei due punti, o una key diversa.`);
        }
        custom.set(def.key, { campo, firma });
        checkFamiglia(campo, def.key, def.family ?? def.key);
    };
    for (const ruolo of RUOLI_FONT) {
        if (font?.[ruolo] != null) checkChoice(`font.${ruolo}`, font[ruolo]);
    }
    checkAggiuntivi(name, font?.aggiuntivi, checkChoice);
    checkStili(name, font);
}

/** Valida `font.aggiuntivi`: chiavi libere ma non riservate, una classe per chiave, e i font. */
function checkAggiuntivi(name: string, aggiuntivi: unknown, checkChoice: (campo: string, choice: unknown) => void): void {
    if (aggiuntivi == null) return;
    if (!isPlainObject(aggiuntivi)) {
        throw new Error(`[DesignSystem] "${name}".font.aggiuntivi deve essere un oggetto { chiave: font }, come colori.palette.`);
    }
    const classi = new Map<string, string>();
    for (const [chiave, choice] of Object.entries(aggiuntivi)) {
        const kebab = toKebabCaseLabel(chiave);
        if (!NOME_COLORE_PATTERN.test(chiave)) {
            throw new Error(
                `[DesignSystem] "${name}".font.aggiuntivi["${chiave}"]: una chiave è camelCase ASCII, come i nomi di colori.palette: ` +
                `inizia con una lettera minuscola, poi solo lettere e cifre (es. "firma", "firmaAutore").`);
        }
        if (CHIAVI_FONT_RISERVATE.has(kebab)) {
            throw new Error(
                `[DesignSystem] "${name}".font.aggiuntivi["${chiave}"]: --bs-font-${kebab} è già una variabile di Bootstrap o ` +
                `dell'Engine. Per il codice c'è font.mono, per i titoli font.titoli; scegli un'altra chiave.`);
        }
        const altra = classi.get(kebab);
        if (altra !== undefined) {
            throw new Error(`[DesignSystem] "${name}".font.aggiuntivi: "${altra}" e "${chiave}" diventano entrambe .font-${kebab}.`);
        }
        classi.set(kebab, chiave);
        checkChoice(`font.aggiuntivi["${chiave}"]`, choice);
    }
}

/** I ruoli di `font.stile` oltre alle chiavi degli aggiuntivi. */
/** I tre ruoli dei font (`font.principale`, `font.mono`, `font.titoli`): chiavi riservate di `font.stile` e `bottoni.font`,
 *  nell'ordine in cui il tema li scrive. */
export const RUOLI_FONT = ['principale', 'mono', 'titoli'] as const;
const RUOLI_STILE = RUOLI_FONT;

/** Proprietà che `font.stile` rifiuta: il font lo sceglie il ruolo (`font` e `all` lo azzererebbero). */
const PROPRIETA_STILE_VIETATE = new Set(['fontFamily', 'font', 'all']);

/** Nome di una proprietà come in `style` di un componente: camelCase, o con un prefisso di vendor (`WebkitTextStroke`,
 *  `msHyphens`). Niente variabili CSS: i token si leggono nei valori, `var(--bs-…)`. */
const PROPRIETA_STILE_PATTERN = /^(?:(?:Webkit|Moz|ms)[A-Z]|[a-z])[A-Za-z]*$/;

/** Ciò che un valore non può contenere: chiuderebbe la dichiarazione o la regola (`;`, `{`, `}`), aprirebbe un
 *  commento, un'interpolazione Sass o un escape CSS (`\\`), la renderebbe `!important` (lo stile del font si sovrascrive
 *  dal progetto), caricherebbe una risorsa (`url(`: un'immagine passa dallo SCSS del progetto), o è un carattere di
 *  controllo. Le virgolette sono ammesse (`fontFeatureSettings: '"ss01" 1'`) ma devono chiudersi. */
const VALORE_STILE_VIETATO = /[;{}<>\\!\x00-\x1f\x7f]|#\{|\/\*|\*\/|url\s*\(|image-set\s*\(|@import/i;

/** Un valore CSS sicuro da scrivere tale e quale in una dichiarazione. */
function valoreStileValido(valore: unknown): boolean {
    if (typeof valore === 'number') return Number.isFinite(valore);
    if (typeof valore !== 'string' || valore.trim() === '' || VALORE_STILE_VIETATO.test(valore)) return false;
    return (valore.split('"').length - 1) % 2 === 0 && (valore.split("'").length - 1) % 2 === 0;
}

/** Valida `font.stile`: chiavi note (un ruolo o un aggiuntivo), proprietà CSS scritte come in `style`, valori sicuri. */
function checkStili(name: string, font: DesignSystemPreset['font']): void {
    const stile: unknown = font?.stile;
    if (stile == null) return;
    if (!isPlainObject(stile)) {
        throw new Error(`[DesignSystem] "${name}".font.stile deve essere un oggetto { ruolo: { proprietà: valore } }.`);
    }
    const ammesse = [...RUOLI_STILE, ...Object.keys(font?.aggiuntivi ?? {})];
    for (const [chiave, proprieta] of Object.entries(stile)) {
        if (!ammesse.includes(chiave)) {
            throw new Error(
                `[DesignSystem] "${name}".font.stile["${chiave}"]: non è un ruolo né un font aggiuntivo. ` +
                `Ammessi: ${ammesse.map(a => `"${a}"`).join(', ')}.`);
        }
        if (proprieta === undefined) continue;
        const ruolo = RUOLI_STILE.includes(chiave as never) ? chiave : `aggiuntivi["${chiave}"]`;
        checkStileFont(name, `font.stile["${chiave}"]`, ruolo, proprieta);
    }
}

/** Valida uno stile di font (`font.stile`, `footer.titoli`): proprietà CSS scritte come in `style`, valori sicuri.
 *  `campoStile` per i messaggi, `ruolo` quello che sceglie il font. */
function checkStileFont(name: string, campoStile: string, ruolo: string, proprieta: unknown): void {
    if (!isPlainObject(proprieta)) {
        throw new Error(`[DesignSystem] "${name}".${campoStile} deve essere un oggetto { proprietà: valore }, come lo style di un componente.`);
    }
    for (const [prop, valore] of Object.entries(proprieta)) {
        const campo = `${campoStile}.${prop}`;
        if (PROPRIETA_STILE_VIETATE.has(prop)) {
            throw new Error(`[DesignSystem] "${name}".${campo}: il font lo sceglie il ruolo (font.${ruolo}), non lo stile.`);
        }
        if (!PROPRIETA_STILE_PATTERN.test(prop)) {
            throw new Error(
                `[DesignSystem] "${name}".${campo}: una proprietà si scrive in camelCase, come nello style di un componente ` +
                `(textTransform, letterSpacing, WebkitTextStroke).`);
        }
        if (valore === undefined) continue;
        if (!valoreStileValido(valore)) {
            throw new Error(
                `[DesignSystem] "${name}".${campo}=${JSON.stringify(valore)}: atteso un valore CSS, una stringa non vuota ` +
                `(senza ; { } < > \\ ! url( né commenti, virgolette chiuse) o un numero finito.`);
        }
    }
}

/** `font.stile` come lo scrive il CSS: proprietà in kebab-case (`WebkitTextStroke` → `-webkit-text-stroke`), valori
 *  stringa, senza le proprietà `undefined` e senza i ruoli vuoti. Per chiave: il ruolo, o la chiave dell'aggiuntivo. */
export function stileFontCss(stile: StileFontPerRuolo | undefined): Readonly<Record<string, Readonly<Record<string, string>>>> {
    const out: Record<string, Readonly<Record<string, string>>> = {};
    for (const [chiave, proprieta] of Object.entries(stile ?? {})) {
        const dichiarazioni = stileCss(proprieta);
        if (Object.keys(dichiarazioni).length) out[chiave] = dichiarazioni;
    }
    return out;
}

/** Un oggetto di stile come lo scrive il CSS: proprietà in kebab-case, valori stringa, senza le `undefined`. */
export function stileCss(proprieta: Readonly<Record<string, string | number | undefined>> | undefined): Readonly<Record<string, string>> {
    return Object.fromEntries(Object.entries(proprieta ?? {})
        .filter(([, v]) => v !== undefined)
        .map(([p, v]) => [p.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`).replace(/^ms-/, '-ms-'), String(v)]));
}

/** Valida un `CustomFontDef`, in un ruolo o fra gli aggiuntivi. */
function checkCustomFontDef(name: string, fieldLabel: string, font: CustomFontDef): void {
    if (!isPlainObject(font)) {
        throw new Error(`[DesignSystem] "${name}".${fieldLabel}: atteso una voce di SystemFont o un oggetto { key, faces }.`);
    }
    if (typeof font.key !== 'string' || !CUSTOM_FONT_KEY_PATTERN.test(font.key)) {
        throw new Error(
            `[DesignSystem] "${name}".${fieldLabel}: key ${JSON.stringify(font.key)} non valida (atteso ` +
            `[a-zA-Z0-9_-]+ — finisce in un URL e nel nome del font nelle og:image).`
        );
    }
    if (isSystemFont(font.key)) {
        throw new Error(
            `[DesignSystem] "${name}".${fieldLabel}: key "${font.key}" coincide con una voce di ` +
            `SystemFont — scegline un'altra, l'endpoint non potrebbe distinguerle.`
        );
    }
    if (font.family !== undefined && (typeof font.family !== 'string' || font.family.trim() === '' || FONT_FAMILY_VIETATI.test(font.family))) {
        throw new Error(
            `[DesignSystem] "${name}".${fieldLabel}["${font.key}"].family=${JSON.stringify(font.family)} non valida: ` +
            `atteso un nome di font non vuoto, senza virgolette doppie, backslash, ";", "{", "}", "<", ">" né a capo.`
        );
    }
    if (font.generic !== undefined && !(['sans-serif', 'serif', 'monospace', 'cursive'] as const).includes(font.generic)) {
        throw new Error(
            `[DesignSystem] "${name}".${fieldLabel}["${font.key}"].generic=${JSON.stringify(font.generic)} non valida: ` +
            `valori ammessi 'sans-serif', 'serif', 'monospace', 'cursive'.`
        );
    }
    if (!Array.isArray(font.faces) || font.faces.length === 0) {
        throw new Error(`[DesignSystem] "${name}".${fieldLabel}["${font.key}"]: nessuna faccia dichiarata (almeno la regular).`);
    }
    const faces: CustomFontFace[] = [];
    font.faces.forEach((raw, index) => {
        const path = `[DesignSystem] "${name}".${fieldLabel}["${font.key}"].faces[${index}]`;
        const face = (typeof raw === 'string' ? { file: raw, weight: 400, style: 'normal' } : raw) as CustomFontFace;
        if (typeof face?.file !== 'string' || !FONT_FILE_PATTERN.test(face.file) || face.file.includes('..')) {
            throw new Error(
                `${path}.file=${JSON.stringify(face?.file)} non valido: atteso il solo nome di un file nella cartella ` +
                `fonts/ (niente cartelle, "/", "\\" o ".."), con estensione .ttf, .otf, .woff o .woff2 (es. "MioFont.woff2").`
            );
        }
        if (face.weight !== 400 && face.weight !== 700) {
            throw new Error(`${path}.weight=${JSON.stringify(face.weight)} non valido: valori ammessi 400, 700.`);
        }
        if (face.style !== 'normal' && face.style !== 'italic') {
            throw new Error(`${path}.style=${JSON.stringify(face.style)} non valido: valori ammessi 'normal', 'italic'.`);
        }
        faces.push(face);
    });
    // Due file con lo stesso peso e stile: uno solo verrebbe usato (nel browser l'ultimo, nelle og:image il primo), e
    // l'altro sparirebbe senza dirlo. Succede copiando i file `latin` e `latin-ext` di Google Fonts: va unito in un file.
    const seen = new Map<string, string>();
    for (const face of faces) {
        const variant = `${face.weight} ${face.style}`;
        const other = seen.get(variant);
        if (other !== undefined) {
            throw new Error(
                `[DesignSystem] "${name}".${fieldLabel}["${font.key}"]: "${other}" e "${face.file}" sono entrambi peso ${face.weight} ` +
                `stile ${face.style}. Ogni peso e stile vuole un file solo: se sono due parti dello stesso font (es. latin e latin-ext), unite in un file.`
            );
        }
        seen.set(variant, face.file);
    }
}

/** Un design system è una funzione, non un dato — stesso idioma di `pages: () => [...]` in site.ts. */
export type DesignSystemFactory = () => DesignSystemPreset;

/** Punto di partenza minimo per `extendDesignSystem` — nessun campo forzato. Usato dai preset pronti e da chi parte da zero. */
export const emptyDesignSystem: DesignSystemFactory = () => ({});

/** Design system con ogni default applicato (= `ContestoSito.config.aspetto`); ogni campo ha un
 *  valore tranne quelli la cui assenza è essa stessa una scelta (`colori.sfondo`, `colori.testo`, i tre ruoli di
 *  `font`, `og.testo`). Un font custom è già risolto (`resolveFontChoice`: `family` e facce in forma piena). */
export interface Aspetto {
    /** `visibili`: i toni che il sito mostra, entrambi senza un tono fisso; con un tono fisso quello, più il tono del foglio se è l'altro.
     *  Decide solo i controlli di build (contrasto, palette degenere, ripieghi): il CSS porta sempre i due toni. */
    tono: { sito: TonoSito; pannello: 'light' | 'dark' | 'auto'; visibili: readonly ('light' | 'dark')[] };
    colori: {
        tinta: Tinta | TintaPerTono;
        brand: string;
        campioni: Readonly<Record<string, Hex>>;
        sfondo?: string;
        testo?: string;
        palette: Palette;
        social: IconeSocial;
        /** Quanto le superfici prendono la lucentezza del brand (0-1), da `tinta`: un numero, o uno per tono con `tinta: { chiaro, scuro }`. */
        vividezza: number | { light: number; dark: number };
    };
    /** C'è il pannello contenuti: `elevazione.pannello` è `'foglio'`. */
    pannello: boolean;
    movimento: Movimento;
    /** Transizioni fra pagine e fade d'ingresso: tutto tranne `movimento: 'fermo'`. */
    transizioni: boolean;
    /** Alone dei toggle attivi, dal movimento: spento da fermo, più ampio se morbido. */
    pulsazione: PulsazioneAttiva;
    elevazione: { ombra: Ombra; angoli: Angoli; pannello: Pannello };
    impaginazione: { larghezza: ContentWidth; densita: Densita };
    bottoni: {
        forma: FormaBottoni;
        font: FontBottoni;
        /** `bottoni.stile` già in CSS (`stileCss`). */
        stile: Readonly<Record<string, string>>;
    };
    link: { sottolineatura: SottolineaturaLink };
    navbar: {
        show: boolean; fissa: boolean; superficie: 'brand' | 'body'; etichettaMenu: boolean; bordoMenu: boolean;
        marchio: { icona: boolean; nome: boolean; dimensioneIcona: DimensioneIcona; font: string | undefined };
        badgeNotifiche: BadgeNotifiche;
    };
    /** `marchio`: colonne che occupa, `null` = niente marchio. */
    footer: {
        show: boolean; colonne: FooterColonne | null; social: FooterSocial; marchio: FooterColonne | null;
        /** `footer.titoli` già in CSS (`stileCss`); vuoto con `null`. */
        titoli: Readonly<Record<string, string>>;
    };
    social: { icone: Readonly<Record<string, string>> };
    breadcrumb: { show: boolean; stile: BreadcrumbStile; maxVoci: number | 'none' };
    fab: { tornaSuSoglia: BackToTopSoglia; cookie: CookieReopenStile };
    smoke: SmokeSettings;
    font: {
        principale: ResolvedFontChoice;
        mono?: ResolvedFontChoice;
        titoli?: ResolvedFontChoice;
        aggiuntivi: Readonly<Record<string, ResolvedFontChoice>>;
        /** `font.stile` già in CSS (`stileFontCss`). */
        stile: Readonly<Record<string, Readonly<Record<string, string>>>>;
        scala: number;
    };
    og: {
        tipo: OgTipo;
        fondo: OgFondo;
        marchio: { icona: boolean; nome: boolean };
        soloFoto: boolean;
        descrizione: boolean;
        testo?: (input: OgTextTransformInput) => OgTextTransformResult;
    };
}

/** 0 = nero/bianco appena tinto, 1 = superfici con la lucentezza del brand, 0.5 a metà strada. */
const VIVIDEZZA: Record<Tinta, number> = { neutra: 0, tenue: 0.5, piena: 1 };

/** Applica i default a un design system risolto (o all'assenza di uno). */
export function risolviAspetto(p: DesignSystemPreset): Aspetto {
    if (p.font?.principale == null) {
        throw new Error('[DesignSystem] font.principale è obbligatorio: il design system sceglie il font del sito e delle og:image. '
            + 'Dichiaralo nel gruppo `font` (es. `font: { principale: SystemFont.SourceSans }`) o estendi un preset che lo dichiara.');
    }
    const tinta = p.colori?.tinta ?? 'neutra';
    const pannello = p.elevazione?.pannello ?? 'foglio';
    // Con un tono fisso il pannello segue il sito, invece di una card chiara che nessuno ha chiesto.
    const sito = p.tono?.sito ?? 'auto';
    const forza = tonoFisso(sito);
    const tonoPannello = p.tono?.pannello ?? (forza ? 'auto' : 'light');
    const toniVisibili: ('light' | 'dark')[] = !forza ? ['light', 'dark']
        : pannello === 'foglio' && tonoPannello !== 'auto' && tonoPannello !== forza ? ['light', 'dark'] : [forza];
    const movimento = p.movimento ?? 'svelto';
    return {
        tono: { sito, pannello: tonoPannello, visibili: toniVisibili },
        colori: { brand: p.colori?.brand ?? BRAND_DEFAULT, tinta, campioni: { ...p.colori?.campioni }, sfondo: p.colori?.sfondo, testo: p.colori?.testo, palette: { ...p.colori?.palette }, social: p.colori?.social ?? 'marchio', vividezza: typeof tinta === 'string' ? VIVIDEZZA[tinta] : { light: VIVIDEZZA[tinta.chiaro], dark: VIVIDEZZA[tinta.scuro] } },
        pannello: pannello === 'foglio',
        movimento,
        transizioni: movimento !== 'fermo',
        pulsazione: movimento === 'fermo' ? 'assente' : movimento === 'morbido' ? 'marcata' : 'lieve',
        elevazione: { ombra: p.elevazione?.ombra ?? 'sospesa', angoli: p.elevazione?.angoli ?? 'morbidi', pannello },
        impaginazione: { larghezza: p.impaginazione?.larghezza ?? 'ampio', densita: p.impaginazione?.densita ?? 'normale' },
        bottoni: { forma: p.bottoni?.forma ?? 'angoli', font: p.bottoni?.font ?? 'principale', stile: stileCss(p.bottoni?.stile) },
        link: { sottolineatura: p.link?.sottolineatura ?? 'sempre' },
        navbar: {
            show: p.navbar?.show ?? true,
            fissa: p.navbar?.fissa ?? false,
            superficie: p.navbar?.superficie ?? 'brand',
            etichettaMenu: p.navbar?.etichettaMenu ?? false,
            bordoMenu: p.navbar?.bordoMenu ?? false,
            marchio: {
                icona: p.navbar?.marchio?.icona ?? true,
                nome: p.navbar?.marchio?.nome ?? true,
                dimensioneIcona: p.navbar?.marchio?.dimensioneIcona ?? 'media',
                font: p.navbar?.marchio?.font,
            },
            badgeNotifiche: p.navbar?.badgeNotifiche ?? 'numero',
        },
        footer: {
            show: p.footer?.show ?? true,
            colonne: p.footer?.colonne ?? null,
            social: p.footer?.social ?? 'fila',
            marchio: p.footer?.marchio === false ? null : p.footer?.marchio === true || p.footer?.marchio === undefined ? 2 : p.footer.marchio,
            titoli: stileCss(p.footer?.titoli === undefined ? STILE_TITOLI_FOOTER : p.footer.titoli ?? undefined),
        },
        social: { icone: { ...p.social?.icone } },
        breadcrumb: { show: p.breadcrumb?.show ?? false, stile: p.breadcrumb?.stile ?? 'traccia', maxVoci: p.breadcrumb?.maxVoci ?? 4 },
        fab: { tornaSuSoglia: p.fab?.tornaSuSoglia ?? 'standard', cookie: p.fab?.cookie ?? 'discreto' },
        smoke: risolviSmoke(p.smoke, contestoSmoke(movimento, p.colori?.campioni, p.colori?.palette)),
        font: {
            principale: resolveFontChoice(p.font.principale),
            mono: p.font?.mono && resolveFontChoice(p.font.mono),
            titoli: p.font?.titoli && resolveFontChoice(p.font.titoli),
            aggiuntivi: Object.fromEntries(Object.entries(p.font?.aggiuntivi ?? {}).map(([k, c]) => [k, resolveFontChoice(c)])),
            stile: stileFontCss(p.font?.stile),
            scala: p.font?.scala ?? 1,
        },
        og: {
            tipo: p.og?.tipo ?? 'copertina',
            fondo: p.og?.fondo ?? 'tema',
            marchio: { icona: p.og?.marchio?.icona ?? p.navbar?.marchio?.icona ?? true, nome: p.og?.marchio?.nome ?? p.navbar?.marchio?.nome ?? true },
            soloFoto: p.og?.soloFoto ?? false,
            descrizione: p.og?.descrizione ?? true,
            testo: p.og?.testo,
        },
    };
}

/** Campi che una patch sostituisce interi anche quando sono oggetti: un font (`CustomFontDef`) e un colore per tono
 *  (`{ chiaro, scuro }`) non si fondono campo per campo con quelli della base. `*` = ogni chiave a quel livello. */
const FOGLIE_DEL_MERGE = new Set(['font.principale', 'font.mono', 'font.titoli', 'font.aggiuntivi.*', 'colori.palette.*', 'colori.tinta']);

function fogliaDelMerge(percorso: string): boolean {
    return FOGLIE_DEL_MERGE.has(percorso) || FOGLIE_DEL_MERGE.has(percorso.replace(/\.[^.]+$/, '.*'));
}

/** `b` sopra `a`, a ogni livello: un oggetto della patch si fonde chiave per chiave con quello della base, un campo
 *  `undefined` vale "non specificato" e lascia quello della base. Un valore che non è un oggetto (un `false`, una stringa,
 *  `null`, una funzione) passa com'è e la validazione lo giudica; le foglie (`FOGLIE_DEL_MERGE`) passano intere. */
function fondi(a: unknown, b: unknown, percorso: string): unknown {
    if (b === undefined) return a;
    if (!isPlainObject(b) || fogliaDelMerge(percorso)) return b;
    const base = isPlainObject(a) ? a : {};
    const out: Record<string, unknown> = { ...base };
    for (const [k, v] of Object.entries(b)) {
        // Solo le chiavi PROPRIE della base: `'toString'`/`'constructor'` non sono campi.
        if (v !== undefined) out[k] = fondi(Object.hasOwn(base, k) ? base[k] : undefined, v, percorso ? `${percorso}.${k}` : k);
    }
    return out;
}

/** Lo smoke è una funzione: quella del figlio gira dopo quella della base, sullo stesso builder (`false` la spegne). In un
 *  ruolo anche `true` sopra una funzione la lascia com'è: accende, non toglie l'atmosfera. */
function smokeFuso(base: unknown, patch: unknown, inRuolo: boolean): SmokeResolver | undefined {
    if (typeof base !== 'function') return undefined;
    if (typeof patch === 'function') return componiSmoke(base as SmokeResolver, patch as SmokeResolver);
    return inRuolo && patch === true ? base as SmokeResolver : undefined;
}

/** `patch` vince campo per campo su `base`, a ogni livello (`fondi`); lo smoke, che è una funzione, si compone. */
function mergeDesignSystemPreset(base: DesignSystemPreset, patch: Partial<DesignSystemPreset>): DesignSystemPreset {
    const result = fondi(base, patch, '') as DesignSystemPreset;
    const smoke = smokeFuso(base.smoke, patch.smoke, false);
    if (smoke) result.smoke = smoke;
    const ruoliPatch: unknown = patch.ruoloPagina;
    if (isPlainObject(ruoliPatch) && isPlainObject(result.ruoloPagina)) {
        for (const role of Object.keys(ruoliPatch)) {
            const spec = result.ruoloPagina[role];
            const daBase = base.ruoloPagina && Object.hasOwn(base.ruoloPagina, role) ? base.ruoloPagina[role]?.smoke : undefined;
            const smokeRuolo = smokeFuso(daBase, (ruoliPatch[role] as SpecRuoloPagina | undefined)?.smoke, true);
            if (smokeRuolo && isPlainObject(spec)) (spec as SpecRuoloPagina).smoke = smokeRuolo;
        }
    }
    return result;
}

/** Campi di `P` che `T` non conosce, portati a `never`. */
type SoloCampiNoti<T, P> = { [K in Exclude<keyof P, keyof T>]: never };

/** La patch restituita da una funzione così com'è scritta (`P`), purché sia un `Partial<DesignSystemPreset>`
 *  senza campi sconosciuti alla radice, nei gruppi e nei ruoli: il controllo che una patch-oggetto
 *  ha già dai campi in eccesso di TypeScript. */
type PatchEsatta<P> = P & Partial<DesignSystemPreset>
    & SoloCampiNoti<DesignSystemPreset, P>
    & { [G in keyof P & Gruppo]?: SoloCampiNoti<NonNullable<DesignSystemPreset[G]>, NonNullable<P[G]>> }
    & { [K in keyof P & 'ruoloPagina']?: { [R in keyof NonNullable<P[K]>]?: SoloCampiNoti<SpecRuoloPagina, NonNullable<NonNullable<P[K]>[R]>> } };

/** I preset usciti da una factory di `extendDesignSystem`, già validati lì (col nome del file che li scrive): chi li riceve
 *  (`buildSite`) non li valida una seconda volta. Ogni livello di `extendDesignSystem` valida il suo risultato, così un
 *  errore porta il nome del file che l'ha introdotto. */
const VALIDATI = new WeakSet<DesignSystemPreset>();

/** Valida un preset, salvo che sia già passato da `validateDesignSystemPreset` uscendo da `extendDesignSystem`: un
 *  `DesignSystemFactory` scritto a mano lo valida qui chi lo seleziona. */
export function validaSeNonValidato(name: string, preset: DesignSystemPreset): void {
    if (!VALIDATI.has(preset)) validateDesignSystemPreset(name, preset);
}

/** Dove è stato scritto un design system, per i messaggi d'errore: le factory nate da `extendDesignSystem`. */
const ORIGINE = new WeakMap<DesignSystemFactory, string>();

/** Il file `.ts` (e la riga) che ha chiamato `extendDesignSystem`, letto dallo stack: `undefined` dove lo stack non lo
 *  dice, come nel bundle del browser. Solo per i messaggi, mai per decidere qualcosa. */
function fileChiamante(): string | undefined {
    const righe = new Error().stack?.split('\n') ?? [];
    for (const riga of righe) {
        const trovato = /([\w.-]+\.ts):(\d+)(?::\d+)?\)?\s*$/.exec(riga);
        if (trovato && trovato[1] !== 'design-system-presets.ts') return `${trovato[1]}:${trovato[2]}`;
    }
    return undefined;
}

/** L'unico modo di scrivere un design system: `extendDesignSystem(base, { ...patch })`, patch piatto o funzione del base risolto. */
export function extendDesignSystem<const P>(
    base: DesignSystemFactory,
    patch: Partial<DesignSystemPreset> | ((resolved: DesignSystemPreset) => PatchEsatta<P>),
): DesignSystemFactory {
    // Un design system non ha un nome di registro: nei messaggi lo identificano il file che lo scrive e quello del preset
    // da cui parte (es. "demo.design-system.ts:12, esteso da carta.design-system.ts:7").
    const qui = fileChiamante();
    const daBase = ORIGINE.get(base);
    const nome = qui ? (daBase ? `${qui}, esteso da ${daBase}` : qui) : (daBase ? `esteso da ${daBase}` : 'extendDesignSystem(...)');
    const factory: DesignSystemFactory = () => {
        const resolved = base();
        const merged = mergeDesignSystemPreset(resolved, typeof patch === 'function' ? patch(resolved) : patch);
        validateDesignSystemPreset(nome, merged);
        VALIDATI.add(merged);
        return merged;
    };
    if (qui) ORIGINE.set(factory, qui);
    return factory;
}
