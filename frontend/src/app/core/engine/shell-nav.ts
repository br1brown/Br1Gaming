import { isDevMode, type Type } from '@angular/core';
import type { PageType } from '../../site';
import type { BreadcrumbContext, BreadcrumbItem } from './services/breadcrumb';
import { applyPathParams } from './siteBuilder';
import type { Identity } from './dto/identity.dto';
import { FooterField, FooterFieldDeps, FooterEntry, FooterGroupChild, FooterItemKind, resolveFooterField } from './footer-content';
import { hasText } from './identity-format';
import { requiredRoles } from './utils/session-roles';

// Re-esportati: chi consuma la navigazione importa i tipi del footer da qui (stesso modulo di
// `NavLink`/`NavSectionBuilder`), non separatamente da `footer-content.ts`.
export { FooterField };
export type { FooterEntry, FooterGroupChild, FooterFieldDeps, FooterItemKind };

/** Voci di navigazione della shell: dato risolvibile a runtime (non struttura del sito come le rotte). Vedi `services/shell-nav.service.ts`. */
export type NavLink = {
    label: string;
    /** `label` è già il testo da mostrare (il nome del sito per una pagina senza titolo), non una chiave i18n. */
    testo?: boolean;
    /** Path o URL finale, con eventuali segmenti `:xxx` già sostituiti; senza query string (va in `queryParams` a parte). */
    path: string;
    isExternal: boolean;
    /** Bindato a parte (`[queryParams]`) dal componente, mai concatenato in `path`. */
    queryParams?: Record<string, string>;
    children?: NavLink[];
    /** Mostrata solo a utente loggato, filtrato a runtime da `filterNavByAuth`. Vale da sé per una pagina con `requiresAuth`. */
    authOnly?: boolean;
    /** Mostrata solo a chi ha almeno uno di questi ruoli (implica il login). Vale da sé per una pagina con `requiresRole`. */
    requiresRole?: readonly string[];
    /** Si aggiunge allo stile di default del contenitore, non lo sostituisce. */
    itemClass?: string;
};

/** Verifica se un `NavLink` è un gruppo (ha figli): usato da navbar, dropdown, submenu e footer per il render ricorsivo. */
export const isNavGroup = (item: NavLink): item is NavLink & { children: NavLink[] } =>
    Array.isArray(item.children) && item.children.length > 0;

/** Chiave stabile per il `track` degli `@for` che rendono `NavLink[]`: `path` da solo non basta quando due voci condividono lo stesso path con `queryParams` o etichetta diversi (Angular segnalerebbe NG0955, chiavi duplicate). */
export function navLinkKey(item: NavLink): string {
    const qp = item.queryParams ? `?${new URLSearchParams(item.queryParams).toString()}` : '';
    return `${item.path}${qp}#${item.label}`;
}

/** Ruoli di un'opzione `requiresRole` normalizzati in elenco; `undefined` se assente. */
function roleList(value: string | readonly string[] | undefined): readonly string[] | undefined {
    return value === undefined ? undefined : [value].flat();
}

/** Vero se una voce può comparire a questa sessione: `authOnly` o `requiresRole` chiedono il login, `requiresRole`
 *  almeno uno dei ruoli (stessa regola di `roleGuard`, `utils/session-roles.ts`). Un `requiresRole` malformato non apre. */
export function navItemVisible(item: { authOnly?: boolean; requiresRole?: readonly string[] }, loggedIn: boolean, roles: readonly string[]): boolean {
    if ((item.authOnly || item.requiresRole !== undefined) && !loggedIn) return false;
    if (item.requiresRole === undefined) return true;
    const wanted = requiredRoles(item.requiresRole);
    return wanted !== null && wanted.some(r => roles.includes(r));
}

/** Filtra ricorsivamente un albero `NavLink` per la sessione: spariscono le voci che chi legge non può aprire
 *  (login, ruoli: vedi `navItemVisible`), e un gruppo rimasto senza figli sparisce a sua volta. */
export function filterNavByAuth(items: NavLink[], loggedIn: boolean, roles: readonly string[] = []): NavLink[] {
    return items.reduce<NavLink[]>((visible, item) => {
        if (!navItemVisible(item, loggedIn, roles)) return visible;
        if (isNavGroup(item)) {
            const children = filterNavByAuth(item.children, loggedIn, roles);
            if (children.length === 0) return visible;
            visible.push({ ...item, children });
        } else {
            visible.push(item);
        }
        return visible;
    }, []);
}

/**
 * Opzioni comuni alle tre azioni del builder di navigazione (`addPage`/`addLink`/`addGroup`).
 */
export interface NavItemOptions {
    /** Se true, la voce (o l'intero gruppo su `addGroup`) compare solo per utenti loggati, filtrato a runtime (`filterNavByAuth`).
     *  Su `addPage` vale da sé il `requiresAuth` della pagina (una pagina riservata compare solo a chi è loggato); `false` la mostra anche ai visitatori, che il guard porta al login. Default: quello della pagina, o false. */
    authOnly?: boolean;
    /** La voce (o l'intero gruppo) compare solo a chi ha almeno uno dei ruoli: implica il login. Su `addPage` vale da sé il
     *  `requiresRole` della pagina; qui serve per un link o un gruppo, o per restringere una pagina nel solo menu. Il controllo
     *  vero resta del backend: nascondere una voce non protegge niente. */
    requiresRole?: string | readonly string[];
    /** Valori per i segmenti `:xxx` del path (es. `{ slug: 'incel' }` su `/generatori/:xxx`). Un segmento senza valore resta invariato (warning in dev). */
    params?: Record<string, string>;
    /** Bindati a `[queryParams]` dal componente che rende il link, mai concatenati al path risolto. */
    queryParams?: Record<string, string>;
    /** Etichetta custom per `addPage`, al posto del titolo della pagina. Ignorata da `addLink`/`addGroup`. */
    label?: string;
    /** Si somma allo stile di default del contenitore, non lo sostituisce. */
    itemClass?: string;
}

/** Builder di sezioni di navigazione: `addPage` (PageType), `addLink` (URL esterno), `addGroup` (gruppo annidato). */
export interface NavSectionBuilder {
    addPage: (pageType: PageType, options?: NavItemOptions) => void;
    /** Per una pagina interna usa sempre `addPage`, non questo. */
    addLink: (labelTranslationKey: string, destinationPath: string, options?: NavItemOptions) => void;
    addGroup: (
        groupLabelTranslationKey: string,
        configureGroupItems: (groupItemsBuilder: NavSectionBuilder) => void,
        options?: NavItemOptions
    ) => void;
}

/** Rappresentazione intermedia "grezza" prima della risoluzione in `NavLink[]`: un riferimento a `PageType` non porta ancora path/etichetta (dipendono dalla lingua), un link diretto sì. */
export type RawNavItem =
    | { kind: 'page'; type: PageType; label?: string; authOnly?: boolean; requiresRole?: readonly string[]; params?: Record<string, string>; queryParams?: Record<string, string>; itemClass?: string }
    | { kind: 'link'; label: string; path: string; authOnly?: boolean; requiresRole?: readonly string[]; params?: Record<string, string>; queryParams?: Record<string, string>; itemClass?: string }
    | { kind: 'group'; label: string; children: RawNavItem[]; authOnly?: boolean; requiresRole?: readonly string[]; itemClass?: string };

const isRawGroup = (
    item: RawNavItem
): item is { kind: 'group'; label: string; children: RawNavItem[]; authOnly?: boolean; requiresRole?: readonly string[] } =>
    item.kind === 'group';

/** Strumenti per popolare una sezione di navigazione (header/footer): addPage / addLink / addGroup. */
export function createNavSectionBuilder(target: RawNavItem[]): NavSectionBuilder {
    return {
        addPage: (pageType, options) => { target.push({ kind: 'page', type: pageType, label: options?.label, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), params: options?.params, queryParams: options?.queryParams, itemClass: options?.itemClass }); },
        addLink: (label, path, options) => { target.push({ kind: 'link', label, path, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), params: options?.params, queryParams: options?.queryParams, itemClass: options?.itemClass }); },
        addGroup: (label, configure, options) => {
            const children: RawNavItem[] = [];
            configure(createNavSectionBuilder(children));
            target.push({ kind: 'group', label, children, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), itemClass: options?.itemClass });
        },
    };
}

/** Risolve un `PageType` in path/titolo/isExternal per una lingua — iniettata da chi chiama
 *  `resolveNavItems` (tipicamente `ContestoSito.getPageInfo`), per non legare questo modulo
 *  a `siteBuilder.ts`/`ContestoSito` più di quanto serva. */
export type PageInfoLookup = (type: PageType, lang: string) => { title: string; titoloTesto?: boolean; path: string; isExternal: boolean; requiresAuth?: boolean; requiresRole?: readonly string[] } | null;

/**
 * Risolve gli item grezzi di navigazione in `NavLink` finali per una data lingua: i riferimenti
 * `PageType` passano da `lookupPage`; i gruppi vuoti e i riferimenti non risolti vengono scartati.
 */
export function resolveNavItems(items: RawNavItem[], lookupPage: PageInfoLookup, lang: string): NavLink[] {
    return items
        .map((item): NavLink | null => {
            if (item.kind === 'page') {
                const entry = lookupPage(item.type, lang);
                if (!entry && isDevMode()) {
                    console.warn(`[ShellNav] addPage("${String(item.type)}") non risolve a nessuna pagina registrata (disabilitata o mai dichiarata in pages): voce di navigazione esclusa.`);
                }
                if (!entry) return null;
                const path = applyPathParams(entry.path, item.params, `addPage("${String(item.type)}")`);
                return { label: item.label ?? entry.title, testo: !item.label && entry.titoloTesto, path, isExternal: entry.isExternal, queryParams: item.queryParams, authOnly: item.authOnly ?? entry.requiresAuth, requiresRole: item.requiresRole ?? entry.requiresRole, itemClass: item.itemClass };
            }
            if (isRawGroup(item)) {
                const children = resolveNavItems(item.children, lookupPage, lang);
                // '#group:...' è un sentinel: la navbar lo tratta come dropdown, non ci naviga.
                return children.length > 0
                    ? { label: item.label, path: `#group:${item.label}`, isExternal: false, children, authOnly: item.authOnly, requiresRole: item.requiresRole, itemClass: item.itemClass }
                    : null;
            }
            // addLink è per URL esterni: avvisa (dev) se il path non lo è — per una pagina interna,
            // anche con etichetta custom, usa addPage.
            const path = applyPathParams(item.path, item.params, `addLink("${item.label}")`);
            const isExternal = path.startsWith('http://') || path.startsWith('https://');
            if (!isExternal && isDevMode()) {
                console.warn(`[ShellNav] addLink("${item.label}", "${item.path}") non è un URL esterno: usa addPage per una pagina interna del sito.`);
            }
            return { label: item.label, path, isExternal, queryParams: item.queryParams, authOnly: item.authOnly, requiresRole: item.requiresRole, itemClass: item.itemClass };
        })
        .filter((item): item is NavLink => item !== null);
}

/**
 * Limiti di profondità della navigazione (header e footer condividono la stessa struttura).
 * Livello 1 = voci di primo livello; ogni discesa in `children` aggiunge un livello.
 */
const NAV_DEPTH_WARN = 4; // da questo livello in poi: avviso di usabilità (dev). 3 livelli (voce → dropdown → sottomenu) è la profondità dimostrata dal template ed è ok.
const NAV_DEPTH_MAX = 5;  // livelli oltre questo: errore bloccante

/** Valida la profondità di una sezione risolta: lancia oltre `NAV_DEPTH_MAX` livelli, avvisa (solo dev) da `NAV_DEPTH_WARN`. */
export function validateNavDepth(items: NavLink[], section: 'header' | 'footer'): void {
    // Profondità massima effettivamente raggiunta, per decidere l'avviso una sola volta.
    let maxDepth = 0;

    const walk = (nodes: NavLink[], depth: number): void => {
        if (depth > maxDepth) maxDepth = depth;
        for (const node of nodes) {
            if (isNavGroup(node)) {
                // I figli di questo gruppo stanno a depth+1: oltre il quinto livello è bloccante.
                if (depth + 1 > NAV_DEPTH_MAX) {
                    throw new Error(
                        `[ShellNav] Navigazione ${section}: superato il limite di ${NAV_DEPTH_MAX} livelli di ` +
                        `profondità sul gruppo "${node.label}". Annidare oltre il quinto livello non è consentito: ` +
                        `riduci la gerarchia.`
                    );
                }
                walk(node.children, depth + 1);
            }
        }
    };

    walk(items, 1);

    if (isDevMode() && maxDepth >= NAV_DEPTH_WARN) {
        console.warn(
            `[ShellNav] Navigazione ${section}: profondità ${maxDepth} livelli (max consigliato: ${NAV_DEPTH_WARN - 1}). ` +
            `Aumentare la profondità della navigazione peggiora usabilità, accessibilità, facilità di navigazione e ` +
            `comprensione della struttura informativa. Valuta di appiattire la gerarchia.`
        );
    }
}

/** Contesto passato a un `ShellNavResolver`. `getPath` risolve un `PageType` fuori dal builder (per una voce vera usa `addPage`). `identity` è già risolta dall'engine, null se non configurata. */
export interface ShellNavContext {
    lang: string;
    getPath: (type: PageType, lang: string) => string | null;
    identity: Identity | null;
    /** Le pagine della fascia legale di serie, nel loro ordine: la Mappa del sito (se accesa), poi le pagine di `legal`
     *  in `site.ts`. Per una fascia o un gruppo scritti a mano che partono da queste. */
    legalPages: readonly PageType[];
}

/** Sorgente delle voci di header/footer: sincrona o async (se dipende da un'API). Vedi services/shell-nav.service.ts. */
export interface ShellNavResolver {
    header?: (nav: NavSectionBuilder, ctx: ShellNavContext) => void | Promise<void>;
    /** Superset del builder header: ogni gruppo (`FooterGroupBuilder`) accetta anche `addField`/`addText`/`addSocialLink`. Vedi footer-content.ts. */
    footer?: (nav: FooterSectionBuilder, ctx: ShellNavContext) => void | Promise<void>;
    /** La fascia in fondo al footer, accanto al copyright (default: `defaultLegalStripResolver`, Mappa del sito e pagine
     *  legali). Per toglierne o aggiungerne una voce si parte dal default; `() => {}` la spegne. */
    legalStrip?: (strip: LegalStripBuilder, ctx: ShellNavContext) => void | Promise<void>;
    /** Riga "small print" (default: `defaultFooterCopyright`). Passa da `markdownLite` (stesso sottoinsieme del banner cookie: `[testo](url)`/`**grassetto**`). */
    footerCopyright?: (ctx: ShellNavContext) => string | Promise<string>;
    /** Icona brand in navbar; assente → favIcon di default. SE comparire è invece `DesignSystemPreset.showBrandIcon`. */
    brandIcon?: (ctx: ShellNavContext) => string | Promise<string>;
    /** Il percorso del breadcrumb di una pagina, al posto di quello calcolato dall'albero delle pagine (anche per il JSON-LD
     *  `BreadcrumbList`). `null` = quello calcolato. Sincrono: gira a ogni rendering, anche lato server. */
    breadcrumb?: (pageType: PageType, ctx: BreadcrumbContext) => BreadcrumbItem[] | null;
}

// FOOTER: builder e risoluzione dei mattoncini. In cima al footer ci sono solo gruppi: ogni `addGroup` di primo livello è un
// mattoncino, una cella della griglia del footer col suo titolo. Dentro un gruppo, link, pagine, campi dell'identità, testo,
// social, componenti e sottogruppi, in una colonna o nelle colonne interne del gruppo.

/** Opzioni di un gruppo del footer, a ogni livello. */
export interface FooterGroupOptions extends NavItemOptions {
    /** Colonne interne del gruppo (default 1, un elenco): le voci vanno dall'alto in basso e poi nella colonna dopo, e un
     *  sottogruppo non si spezza fra due colonne. Dove le colonne non stanno nel gruppo (mai sotto 10rem l'una) se ne
     *  mostrano meno, fino a una sul telefono. Es. un gruppo «Policy» con cinque link e `colonne: 5`: cinque link affiancati. */
    colonne?: number;
}

/** Opzioni di un gruppo di primo livello: in più, quante colonne del footer occupa. */
export interface FooterCellOptions extends FooterGroupOptions {
    /** Colonne del footer che il gruppo occupa quando il design system fissa `footer.colonne` (di serie le sue colonne
     *  interne, altrimenti 1): oltre
     *  `footer.colonne` vale `footer.colonne`. Con `footer.colonne` a `null`, e dove N colonne non entrano, vale 1. */
    larghezza?: number;
}

/** Le voci di un gruppo del footer, senza sottogruppi: link, pagine, contenuti mappati dall'identità o dichiarati a mano. È
 *  il builder del gruppo più interno ammesso, e il tipo da dare a una funzione di progetto che riempie un gruppo a
 *  qualunque livello. */
export interface FooterGroupContent {
    addPage: NavSectionBuilder['addPage'];
    addLink: NavSectionBuilder['addLink'];
    /** Campo di `Identity` mappato dall'engine (`FooterField`), nascosto se il sito non lo valorizza. */
    addField: (field: FooterField, options?: { itemClass?: string }) => void;
    /** Chiave/valore libero: `value` non è mai tradotto (è un dato). `skipEmptyValue` (default true) nasconde la voce se `value` è vuoto. */
    addText: (label: string, value: string, options?: { itemClass?: string; kind?: FooterItemKind; skipEmptyValue?: boolean }) => void;
    /** Social esplicito: `url` letterale o da `ctx.identity.social`; l'icona è dedotta dall'URL. */
    addSocialLink: (url: string, label?: string, options?: { itemClass?: string; authOnly?: boolean; requiresRole?: string | readonly string[] }) => void;
    /** Via di fuga: componente Angular di progetto per un rendering che gli altri metodi non coprono. `key` distingue due foglie con lo stesso `component` nello stesso gruppo. */
    addCustom: (component: Type<unknown>, options?: { inputs?: Record<string, unknown>; itemClass?: string; authOnly?: boolean; requiresRole?: string | readonly string[]; key?: string }) => void;
}

/** Il livello dopo: il builder di un sottogruppo. */
type LivelloDopo = { 1: 2; 2: 3; 3: 4 };

/** Builder dentro un `addGroup` del footer, al livello `L` (1 = il mattoncino): le voci di `FooterGroupContent` più i
 *  sottogruppi. Al quarto gruppo annidato `addGroup` non c'è più: un quinto non compila (oltre, la navigazione lancia). */
export type FooterGroupBuilder<L extends 1 | 2 | 3 | 4 = 1> = FooterGroupContent & (L extends 1 | 2 | 3
    ? { addGroup: (label: string, configure: (group: FooterGroupBuilder<LivelloDopo[L]>) => void, options?: FooterGroupOptions) => void }
    : unknown);

/** Builder di primo livello del footer: solo gruppi, ognuno un mattoncino col suo titolo. */
export interface FooterSectionBuilder {
    addGroup: (label: string, configure: (group: FooterGroupBuilder) => void, options?: FooterCellOptions) => void;
}

/** Builder della fascia in fondo al footer: una riga di link, senza gruppi. */
export type LegalStripBuilder = Pick<NavSectionBuilder, 'addPage' | 'addLink'>;

type RawFooterGroup = { kind: 'group'; label: string; children: RawFooterLeaf[]; authOnly?: boolean; requiresRole?: readonly string[]; itemClass?: string; colonne?: number };

type RawFooterLeaf =
    | Extract<RawNavItem, { kind: 'page' }>
    | Extract<RawNavItem, { kind: 'link' }>
    | { kind: 'field'; field: FooterField; itemClass?: string }
    | { kind: 'text'; label: string; value: string; itemKind?: FooterItemKind; itemClass?: string; skipEmptyValue?: boolean }
    | { kind: 'social'; url: string; label?: string; itemClass?: string; authOnly?: boolean; requiresRole?: readonly string[] }
    | { kind: 'custom'; component: Type<unknown>; inputs?: Record<string, unknown>; itemClass?: string; authOnly?: boolean; requiresRole?: readonly string[]; key?: string }
    | RawFooterGroup;

/** Un mattoncino grezzo: un gruppo di primo livello e quante colonne del footer occupa. */
export type RawFooterEntry = RawFooterGroup & { larghezza?: number };

/** Un intero da 1 in su, o `undefined` (il valore di serie) con un avviso in sviluppo che dice qual è. */
function interoPositivo(valore: number | undefined, campo: string, gruppo: string, diSerie: string): number | undefined {
    if (valore === undefined) return undefined;
    if (Number.isInteger(valore) && valore >= 1) return valore;
    if (isDevMode()) console.warn(`[ShellNav] Footer, gruppo "${gruppo}": ${campo} ${String(valore)} non valida (un intero da 1 in su), ignorata: vale ${diSerie}.`);
    return undefined;
}

/** Un gruppo grezzo dalla sua callback: le voci di `configure` più le opzioni comuni a ogni livello. */
function rawFooterGroup(label: string, configure: (group: FooterGroupBuilder) => void, options: FooterGroupOptions | undefined): RawFooterGroup {
    const children: RawFooterLeaf[] = [];
    configure(createFooterGroupBuilder(children));
    return { kind: 'group', label, children, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), itemClass: options?.itemClass, colonne: interoPositivo(options?.colonne, 'colonne', label, '1') };
}

/** Lo stesso oggetto a ogni livello: è il tipo `FooterGroupBuilder<L>` a togliere `addGroup` al gruppo più interno. */
function createFooterGroupBuilder(target: RawFooterLeaf[]): FooterGroupBuilder {
    return {
        addPage: (type, options) => { target.push({ kind: 'page', type, label: options?.label, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), params: options?.params, queryParams: options?.queryParams, itemClass: options?.itemClass }); },
        addLink: (label, path, options) => { target.push({ kind: 'link', label, path, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), params: options?.params, queryParams: options?.queryParams, itemClass: options?.itemClass }); },
        addGroup: (label, configure, options) => { target.push(rawFooterGroup(label, configure as (group: FooterGroupBuilder) => void, options)); },
        addField: (field, options) => { target.push({ kind: 'field', field, itemClass: options?.itemClass }); },
        addText: (label, value, options) => { target.push({ kind: 'text', label, value, itemKind: options?.kind, itemClass: options?.itemClass, skipEmptyValue: options?.skipEmptyValue }); },
        addSocialLink: (url, label, options) => { target.push({ kind: 'social', url, label, itemClass: options?.itemClass, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole) }); },
        addCustom: (component, options) => { target.push({ kind: 'custom', component, inputs: options?.inputs, itemClass: options?.itemClass, authOnly: options?.authOnly, requiresRole: roleList(options?.requiresRole), key: options?.key }); },
    };
}

/** Strumenti per popolare il footer: scrive i mattoncini in `target`, letto da `resolveFooterItems` a callback completata. */
export function createFooterSectionBuilder(target: RawFooterEntry[]): FooterSectionBuilder {
    return {
        addGroup: (label, configure, options) => {
            const gruppo = rawFooterGroup(label, configure, options);
            const diSerie = gruppo.colonne ? `${gruppo.colonne}, le colonne interne del gruppo` : '1';
            target.push({ ...gruppo, larghezza: interoPositivo(options?.larghezza, 'larghezza', label, diSerie) });
        },
    };
}

/** Fascia in fondo al footer di DEFAULT (Engine), usata se il progetto non definisce `ShellNavResolver.legalStrip`: la Mappa
 *  del sito e le pagine legali, nell'ordine di `ctx.legalPages`. Un progetto la richiama e aggiunge, o ne scrive una sua. */
export function defaultLegalStripResolver(strip: LegalStripBuilder, ctx: ShellNavContext): void {
    for (const page of ctx.legalPages) strip.addPage(page);
}

/** Testo di DEFAULT della riga "small print" del footer, usato solo se il progetto non definisce `ShellNavResolver.footerCopyright`. Un progetto lo sostituisce con `footerCopyright` senza reinventare il formato. */
export function defaultFooterCopyright(appName: string, year: number, translate: (key: string) => string): string {
    return `© ${year} **${appName}** | ${translate('dirittiRiservatiAzienda')}`;
}

/** Footer di DEFAULT (Engine), usato solo se il progetto non definisce `ShellNavResolver.footer` (lo sostituisce per intero, mai insieme). Stesso builder/FooterField/chiavi i18n che userebbe un progetto per personalizzarlo — un solo meccanismo, non un componente parallelo che può disallinearsi. */
export function defaultFooterResolver(f: FooterSectionBuilder, ctx: ShellNavContext): void {
    // Chi è la società, prima di come la si contatta: nome, sede, codici e chi la rappresenta stanno insieme.
    f.addGroup('datiSocietariAzienda', g => {
        g.addField(FooterField.RagioneSociale);
        g.addField(FooterField.SedeLegale);
        g.addField(FooterField.PartitaIvaCodiceFiscale);
        g.addField(FooterField.RegistroImprese);
        g.addField(FooterField.NumeroRea);
        g.addField(FooterField.Albo);
        g.addField(FooterField.CodiceSdi);
        g.addField(FooterField.RappresentanteLegale);
    });
    f.addGroup('datiLegaliAzienda', g => {
        g.addField(FooterField.CapitaleSociale);
        g.addField(FooterField.CapitaleVersato);
        g.addField(FooterField.SocioUnico);
        g.addField(FooterField.InLiquidazione);
    });
    f.addGroup('contattiAzienda', g => {
        g.addField(FooterField.Telefono);
        g.addField(FooterField.Email);
        g.addField(FooterField.Pec);
        g.addField(FooterField.OpeningHours);
    });
    // Ruoli GDPR: non sono recapiti dell'azienda né suoi dati societari. Il loro posto obbligatorio è la
    // Privacy Policy (sezione identità); qui restano per chi li cerca in fondo alla pagina.
    f.addGroup('privacyAzienda', g => {
        g.addField(FooterField.TitolareDelTrattamento);
        g.addField(FooterField.ResponsabileProtezioneDati);
    });
    // I social sono un array, non un FooterField: si iterano. Chi non li vuole compone il suo footer.
    const social = ctx.identity?.social;
    if (Array.isArray(social) && social.length > 0) {
        f.addGroup('socialAzienda', g => {
            for (const s of social) {
                if (hasText(s?.url)) g.addSocialLink(s.url, s.name);
            }
        });
    }
}

/** Risolve un item grezzo in zero, una o più foglie: zero se non risolve (pagina disabilitata, campo assente, gruppo vuoto), più di una per campi che possono espandersi in due valori (es. nome+email). Ritorna array per trattare tutti i casi con lo stesso `flatMap`. */
function resolveFooterLeaf(item: RawFooterLeaf, lookupPage: PageInfoLookup, identity: Identity | null, deps: FooterFieldDeps, lang: string): FooterGroupChild[] {
    switch (item.kind) {
        case 'field':
            // Nessuna identità configurata per il sito → il campo non esiste, non un valore vuoto: sparisce.
            return identity ? resolveFooterField(item.field, identity, deps, item.itemClass) : [];
        case 'text': {
            const skipEmpty = item.skipEmptyValue ?? true;
            if (skipEmpty && !hasText(item.value)) return [];
            return [{ kind: 'value', label: item.label, value: item.value, itemKind: item.itemKind ?? 'text', itemClass: item.itemClass }];
        }
        case 'social':
            return hasText(item.url) ? [{ kind: 'social', url: item.url.trim(), label: item.label, itemClass: item.itemClass, authOnly: item.authOnly, requiresRole: item.requiresRole }] : [];
        case 'custom':
            return [{ kind: 'custom', component: item.component, inputs: item.inputs, itemClass: item.itemClass, authOnly: item.authOnly, requiresRole: item.requiresRole, key: item.key }];
        case 'group': {
            const children = item.children.flatMap(child => resolveFooterLeaf(child, lookupPage, identity, deps, lang));
            // Un gruppo censito in nav.ts ma rimasto senza figli (campi tutti vuoti per questo sito,
            // pagine disabilitate) sparisce anche lui: mai una colonna con solo il titolo e niente sotto.
            return children.length > 0 ? [{ kind: 'group', label: item.label, authOnly: item.authOnly, requiresRole: item.requiresRole, itemClass: item.itemClass, colonne: item.colonne, children }] : [];
        }
        case 'page': {
            const entry = lookupPage(item.type, lang);
            if (!entry) {
                if (isDevMode()) console.warn(`[ShellNav] addPage("${String(item.type)}") non risolve a nessuna pagina registrata: voce di footer esclusa.`);
                return [];
            }
            const path = applyPathParams(entry.path, item.params, `addPage("${String(item.type)}")`);
            return [{ kind: 'link', label: item.label ?? entry.title, testo: !item.label && entry.titoloTesto, path, isExternal: entry.isExternal, queryParams: item.queryParams, authOnly: item.authOnly ?? entry.requiresAuth, requiresRole: item.requiresRole ?? entry.requiresRole, itemClass: item.itemClass }];
        }
        case 'link': {
            const path = applyPathParams(item.path, item.params, `addLink("${item.label}")`);
            const isExternal = path.startsWith('http://') || path.startsWith('https://');
            if (!isExternal && isDevMode()) {
                console.warn(`[ShellNav] addLink("${item.label}", "${item.path}") non è un URL esterno: usa addPage per una pagina interna del sito.`);
            }
            return [{ kind: 'link', label: item.label, path, isExternal, queryParams: item.queryParams, authOnly: item.authOnly, requiresRole: item.requiresRole, itemClass: item.itemClass }];
        }
    }
}

/** Risolve gli item grezzi del footer in `FooterEntry[]` per una data lingua/identità: stessa logica
 *  di `resolveNavItems` (pagine non risolte e gruppi vuoti scartati), estesa ai campi Identity e al
 *  testo libero — un `addField` il cui valore è assente per questo sito è "non risolto" esattamente
 *  come un `addPage` verso una pagina disabilitata. */
export function resolveFooterItems(items: RawFooterEntry[], lookupPage: PageInfoLookup, identity: Identity | null, deps: FooterFieldDeps, lang: string): FooterEntry[] {
    // La posizione nella chiave: lo stesso gruppo messo due volte resta due mattoncini distinti.
    return items.flatMap((item, i): FooterEntry[] => {
        const [gruppo] = resolveFooterLeaf(item, lookupPage, identity, deps, lang);
        return gruppo?.kind === 'group' ? [{ ...gruppo, larghezza: item.larghezza, key: `${i}:group:${gruppo.label}` }] : [];
    });
}

/** Chiave stabile per il `track` degli `@for` che rendono `FooterEntry[]`/`FooterGroupChild[]` —
 *  stesso ruolo di `navLinkKey`, ma sulla forma più ricca del footer (un gruppo non ha `path`, un
 *  campo/testo non ha nemmeno `label` garantita univoca da sola). */
export function footerLeafKey(entry: FooterGroupChild): string {
    switch (entry.kind) {
        case 'link': return navLinkKey(entry);
        case 'group': return `group:${entry.label}`;
        case 'value': return `value:${entry.label}:${entry.value}`;
        case 'hours': return `hours:${entry.label}`;
        case 'social': return `social:${entry.url}`;
        case 'custom': return `custom:${entry.key ?? entry.component.name}`;
    }
}

/** Filtra ricorsivamente il footer risolto in base al login — stessa regola di `filterNavByAuth`
 *  (una voce/gruppo `authOnly` sparisce se sloggato, un gruppo rimasto vuoto dopo il filtro sparisce
 *  anche lui), estesa a `FooterGroupChild` così un `addField`/`addText` dentro un gruppo `authOnly`
 *  segue la stessa sorte del gruppo che lo contiene. I campi Identity in sé non hanno `authOnly`
 *  (sono dati pubblici del sito, non contenuto riservato) e non vengono mai filtrati qui. */
export function filterFooterByAuth(entries: FooterEntry[], loggedIn: boolean, roles: readonly string[] = []): FooterEntry[] {
    return filterFooterChildrenByAuth(entries, loggedIn, roles) as FooterEntry[];
}

function filterFooterChildrenByAuth(children: FooterGroupChild[], loggedIn: boolean, roles: readonly string[]): FooterGroupChild[] {
    return children.reduce<FooterGroupChild[]>((visible, child) => {
        if (!navItemVisible(child as { authOnly?: boolean; requiresRole?: readonly string[] }, loggedIn, roles)) return visible;
        if (child.kind === 'group') {
            const filteredChildren = filterFooterChildrenByAuth(child.children, loggedIn, roles);
            if (filteredChildren.length === 0) return visible;
            visible.push({ ...child, children: filteredChildren });
        } else {
            visible.push(child);
        }
        return visible;
    }, []);
}

/** Soglie di larghezza/densità del footer, dalle linee guida UXPin su footer design (4-6 colonne,
 *  ~40-50 link prima di valutare un accordion/una sitemap dedicata): solo un promemoria dev-mode
 *  (Hick's Law — più scelte visibili insieme, più lento scansionarle), mai bloccante. La libertà di
 *  quante colonne mettere resta del progetto; questo avvisa soltanto quando probabilmente conviene
 *  raggruppare di più. */
const FOOTER_GROUPS_WARN = 6;
const FOOTER_ITEMS_WARN = 50;

export function validateFooterBreadth(entries: FooterEntry[]): void {
    if (!isDevMode()) return;
    const groups = entries.filter((entry): entry is Extract<FooterEntry, { kind: 'group' }> => entry.kind === 'group');
    if (groups.length > FOOTER_GROUPS_WARN) {
        console.warn(`[ShellNav] Footer: ${groups.length} colonne dichiarate (consigliate 4-6, vedi linee guida UXPin sul footer design). Troppe colonne affollano la scansione visiva — valuta di raggrupparle ulteriormente.`);
    }
    const totalItems = countFooterLeaves(entries);
    if (totalItems > FOOTER_ITEMS_WARN) {
        console.warn(`[ShellNav] Footer: ${totalItems} elementi totali nel footer (consigliato restare sotto ~50). Valuta una sitemap dedicata o un accordion per la parte meno consultata.`);
    }
}

function countFooterLeaves(children: readonly FooterGroupChild[]): number {
    return children.reduce((total, child) => total + (child.kind === 'group' ? countFooterLeaves(child.children) : 1), 0);
}

/** Stesso limite di profondità di `validateNavDepth` (`NAV_DEPTH_WARN`/`NAV_DEPTH_MAX`), applicato
 *  all'albero del footer: duplicato apposta invece di generalizzare `validateNavDepth`, per non
 *  costringere l'header (che non conosce `FooterGroupChild`) a dipendere dai tipi del footer. Il tipo
 *  `FooterGroupBuilder` ferma già a `tsc` un gruppo oltre il limite; qui resta per chi lo forza. */
export function validateFooterDepth(entries: FooterEntry[]): void {
    let maxDepth = 0;
    const walk = (nodes: readonly FooterGroupChild[], depth: number): void => {
        if (depth > maxDepth) maxDepth = depth;
        for (const node of nodes) {
            if (node.kind === 'group') {
                if (depth + 1 > NAV_DEPTH_MAX) {
                    throw new Error(`[ShellNav] Navigazione footer: superato il limite di ${NAV_DEPTH_MAX} livelli di profondità sul gruppo "${node.label}". Annidare oltre il quinto livello non è consentito: riduci la gerarchia.`);
                }
                walk(node.children, depth + 1);
            }
        }
    };
    walk(entries, 1);
    if (isDevMode() && maxDepth >= NAV_DEPTH_WARN) {
        console.warn(`[ShellNav] Navigazione footer: profondità ${maxDepth} livelli (max consigliato: ${NAV_DEPTH_WARN - 1}). Aumentare la profondità della navigazione peggiora usabilità, accessibilità, facilità di navigazione e comprensione della struttura informativa. Valuta di appiattire la gerarchia.`);
    }
}
