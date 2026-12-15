import {
    renderHostingNote, renderInstallationDetails, renderNavigationData, renderNavigationSummary, renderRecipients, renderThirdParties,
    type LegalFacts,
} from './hosting-info';
import { hasThirdPartyConsentEntries, resolveLegalLinks, type LegalContent, type LegalPageSpec, type LegalPartial } from './legal-pages';
import {
    accessibilityTexts, cookieDetails, cookieIntro, cookieSections, privacyClosing, privacyPreamble, privacySections,
    tosClosing, tosDetails, type LegalTextContext,
} from './legal-texts';
import { cookieInventorySummary, type CookieInventoryGroup } from './cookie-inventory';
import { resolveFooterFields, type FooterFieldDeps, type FooterGroupChild } from '../footer-content';
import type { Identity } from '../dto/identity.dto';

type Translate = (key: string, ...args: unknown[]) => string;

/** Ciò che serve a comporre una pagina legale oltre ai suoi testi: lingua, traduttore, fatti dell'installazione, funzioni accese. */
export interface LegalComposeContext {
    lang: string;
    tr: Translate;
    facts: LegalFacts | null;
    /** Funzioni accese (`siteLegalPartials`). */
    partials: Readonly<Record<LegalPartial, boolean>>;
    /** Percorso della pagina di uno slot nella lingua della pagina; null se il sito non ce l'ha. */
    pathOf: (slot: string) => string | null;
    /** La pagina di uno slot del sito, per i rimandi fra pagine (il titolo della pagina sull'accessibilità dipende dalla sua forma). */
    pageOf: (slot: string) => LegalPageSpec | null;
    /** L'elenco cookie della Cookie Policy (`buildCookieInventory`); null sulle altre pagine. */
    cookieGroups: readonly CookieInventoryGroup[] | null;
    /** L'identità del sito: la sua mail entra nel testo dove serve (contatti via email, segnalazioni sull'accessibilità). */
    identity: Identity | null;
}

/** Una pagina legale composta, in Markdown, nell'ordine in cui la pagina la mostra (le date stanno fra `heading` e `summary`; l'elenco
 *  cookie dopo `intro`; lo stato di conformità della Dichiarazione di accessibilità dopo `details`). */
export interface ComposedLegalPage {
    heading: string | null;
    /** Riepilogo già in forma di citazione (`> …`). */
    summary: string | null;
    intro: string;
    navigation: string | null;
    sections: string[];
    details: string | null;
    /** L'outro del progetto, facoltativo. */
    outro: string | null;
    /** La chiusura scritta dall'Engine (diritti, modifiche, segnalazioni, procedura), dopo l'outro del progetto. */
    closing: string | null;
}

/** La mail a cui scrivere al gestore: `contatti.email`, o la PEC. */
export const identityEmail = (identity: Identity | null): string | null =>
    identity?.contatti?.email?.trim() || identity?.contatti?.pec?.trim() || null;

/** Compone una pagina legale dai testi del progetto, dai testi dell'Engine (`legal-texts.ts`) e dai fatti: la stessa funzione per la pagina
 *  (`PolicyComponent`) e per l'impronta che ne data l'ultima modifica (`server/legal-versions.ts`), così la data cambia quando cambia
 *  ciò che si legge, e solo allora. */
export function composeLegalPage(page: LegalPageSpec | null | undefined, content: LegalContent, ctx: LegalComposeContext): ComposedLegalPage {
    const { lang, tr, facts, partials, pathOf } = ctx;
    // Titolo (H1 dell'intro) separato dal corpo, così le date stanno fra i due. BOM e righe vuote iniziali non contano
    // (`trimStart` toglie anche U+FEFF): il build (legal-check) garantisce che, tolti quelli, l'intro apra con `# `.
    // Una pagina scritta tutta dall'Engine (Cookie Policy, accessibilità) prende il titolo della pagina.
    let heading: string | null = null;
    let intro = content.intro.trimStart();
    if (intro.startsWith('#')) {
        const nl = intro.indexOf('\n');
        heading = nl === -1 ? intro : intro.slice(0, nl);
        intro = nl === -1 ? '' : intro.slice(nl + 1);
    } else if (page?.recipe.engine && page.folder == null) {
        heading = `# ${tr(page.titleKey)}`;
    }
    const text: LegalTextContext = { lang, tr, facts, partials, email: identityEmail(ctx.identity) };
    let summary: string | null = null;
    let navigation: string | null = null;
    let sections: string[] = [];
    let details: string | null = null;
    let closing: string | null = null;

    switch (page?.recipe.engine) {
        case 'privacy':
            // Ambito e «Dati di navigazione» dai fatti; dopo le parti per funzione backup, servizi di terze parti e destinatari (posta e
            // segnalazioni dalle funzioni accese; i fornitori di terze parti come titolari autonomi); in chiusura i diritti.
            summary = renderNavigationSummary(facts, tr, lang);
            navigation = [privacyPreamble(text), renderNavigationData(facts, tr, lang)].join('\n\n');
            sections = privacySections(text, content.parts);
            details = [
                renderInstallationDetails(facts, tr, lang),
                renderThirdParties(facts, tr, lang),
                renderRecipients(facts, tr, lang, {
                    posta: partials.mail, segnalazioni: partials.errorReporting, strumentiCookie: partials.tracking,
                    terzi: (facts?.terzi?.servizi.length ?? 0) > 0 || hasThirdPartyConsentEntries(), cookiePolicy: partials.cookiePolicy,
                }),
            ].filter(Boolean).join('\n\n');
            closing = privacyClosing(text);
            break;
        case 'cookie': {
            const groups = ctx.cookieGroups ?? [];
            summary = cookieInventorySummary(groups, tr, lang);
            intro = cookieIntro(text, groups);
            sections = cookieSections(text);
            details = cookieDetails(text);
            break;
        }
        case 'termini':
            sections = (['login', 'form', 'userContent'] as const).flatMap(p => partials[p] && content.parts[p] ? [content.parts[p]] : []);
            details = tosDetails(text, ctx.pageOf('accessibility'));
            closing = tosClosing(text);
            break;
        case 'noteLegali':
            details = renderHostingNote(facts, tr, lang);
            break;
        case 'accessibilita': {
            const testi = accessibilityTexts(text);
            intro = testi.intro;
            closing = testi.closing;
            break;
        }
        default:
            // Markdown sostitutivo o pagina `extra`: il file e basta (la Cookie Policy tiene l'elenco, che aggiunge la pagina); con
            // `markdown` nello slot la Cookie Policy ha comunque il riepilogo delle voci.
            if (page?.recipe.cookieList && ctx.cookieGroups) summary = cookieInventorySummary(ctx.cookieGroups, tr, lang);
            break;
    }
    // `policy:<slot>` → percorso della pagina di quello slot nella lingua della pagina; un blocco vuoto non c'è.
    const links = (md: string | null): string | null => md == null || md.trim() === '' ? null : resolveLegalLinks(md, pathOf);
    return {
        heading,
        summary: summary ? `> ${summary}` : null,
        intro: links(intro) ?? '',
        navigation: links(navigation),
        sections: sections.flatMap(s => links(s) ?? []),
        details: links(details),
        outro: links(content.outro),
        closing: links(closing),
    };
}

/** Una voce della sezione identità: un valore con la sua etichetta (già tradotta) o un contatto cliccabile. */
export type LegalIdentityItem = Extract<FooterGroupChild, { kind: 'value' | 'custom' }>;

/** La sezione identità in coda a una pagina legale: titolo e campi della ricetta risolti come nel footer, etichette dei valori già
 *  tradotte. Null se la pagina non ne ha una o se l'identità non è ancora arrivata (nel browser, mentre si carica): arrivata, ha sempre
 *  una mail del titolare (`GET /identity` risponde 503 senza, e la pagina con lei).
 *  La stessa funzione per la pagina e per l'impronta che ne data l'ultima modifica: cambia il titolare, cambia la data. */
export function composeLegalIdentity(
    page: LegalPageSpec | null | undefined, identity: Identity | null, deps: FooterFieldDeps, tr: Translate,
): { heading: string; items: LegalIdentityItem[] } | null {
    const spec = page?.recipe.identity;
    if (!spec) return null;
    const items = resolveFooterFields(spec.fields, identity, deps)
        .map(item => item.kind === 'value' ? { ...item, label: item.label ? tr(item.label) : '' } : item);
    return items.length === 0 ? null : { heading: tr(spec.titleKey), items };
}
