import { environment } from '../../../../environments/environment';
import { joinList } from '../utils/list-format';
import { tryParseUrl } from '../utils/url-parse';
import { ConsentCategory } from '../services/cookie/cookie-type';
import { giorniFmt, luogoDelFornitore, luogoFornitore, type LegalFacts } from './hosting-info';
import type { LegalMarkdownPartial, LegalPageSpec, LegalPartial } from './legal-pages';
import type { CookieInventoryGroup } from './cookie-inventory';

/** Testi delle pagine legali scritti dall'Engine: le formule che non dipendono dal sito (un articolo del GDPR, una base giuridica, un
 *  diritto, una procedura) e quelle che seguono la configurazione (funzioni accese, voci di `CONSENT_MAP`, forma della pagina
 *  sull'accessibilità). Ogni frase è una chiave piccola di `basic.<lingua>.json`, con le varianti (singolare e plurale, una o più voci)
 *  come chiavi distinte: qui si scelgono e si mettono in fila. Un figlio le può ridefinire in `addon.<lingua>.json`, ma deve cercarle:
 *  il testo che vuole suo sta nei Markdown della pagina, o nello slot `markdown`. Funzioni pure, senza Angular: le stesse per la pagina
 *  e per l'impronta da cui il server ne calcola la data (`server/legal-versions.ts`). */

type Translate = (key: string, ...args: unknown[]) => string;

/** Ciò che serve a scrivere i testi dell'Engine: lingua, traduttore, fatti, funzioni accese e il link a un'altra pagina legale. */
export interface LegalTextContext {
    lang: string;
    tr: Translate;
    facts: LegalFacts | null;
    partials: Readonly<Record<LegalPartial, boolean>>;
    /** La mail del gestore (`contatti.email`, o la PEC), per le pagine che la scrivono nel testo; null se l'identità non c'è ancora. */
    email: string | null;
}

/** Link Markdown a un'altra pagina legale, per slot (`policy:<slot>`, risolto da `resolveLegalLinks` nel percorso della lingua), col
 *  titolo della pagina come testo. */
export const legalLink = (tr: Translate, slot: string, titleKey: string): string => `[${tr(titleKey)}](policy:${slot})`;

const paragrafi = (...p: (string | null | false | undefined)[]): string => p.filter((x): x is string => !!x).join('\n\n');
const frasi = (...f: (string | null | false | undefined)[]): string => f.filter((x): x is string => !!x).join(' ');

// ── Privacy Policy ───────────────────────────────────────────────────────────

/** Il riferimento al GDPR e al titolare, in testa ai dati di navigazione: formula fissa, l'intro del progetto non la ripete. */
export function privacyPreamble(ctx: LegalTextContext): string {
    return ctx.tr('privacyGdpr');
}

/** Le sezioni della Privacy per funzione, nell'ordine della pagina: `parts` sono i testi del progetto (la finalità, col suo titolo) delle
 *  funzioni che ne hanno uno (login, moduli), a cui l'Engine aggiunge base giuridica, conservazione e obbligatorietà; le altre le scrive
 *  l'Engine per intero. Una funzione spenta non c'è; a moduli spenti, «Contatti via email» solo se la pagina ha una mail a cui scrivere. */
export function privacySections(ctx: LegalTextContext, parts: Readonly<Partial<Record<LegalMarkdownPartial, string>>>): string[] {
    const { tr, partials } = ctx;
    const segnalazioniGiorni = ctx.facts?.installazione?.segnalazioni?.conservazioneGiorni;
    const cookiePolicy = legalLink(tr, 'cookie', 'cookiePolicyMenu');
    const conProgetto = (testo: string | undefined, ...aggiunte: string[]) => paragrafi(testo?.trimEnd(), frasi(...aggiunte));
    const sezione = (titleKey: string, ...corpo: (string | false)[]) => paragrafi(`### ${tr(titleKey)}`, ...corpo);
    return [
        partials.login && paragrafi(
            conProgetto(parts.login, tr('privacyLoginSessione'), tr('privacyLoginRegistri')),
            frasi(tr('privacyLoginBase'), tr('privacyLoginConservazione'), tr('privacyLoginFacoltativo')),
        ),
        partials.form
            ? conProgetto(parts.form, tr('privacyFormBase'), tr('privacyFormObbligo'))
            : ctx.email != null && sezione('privacyEmailTitolo',
                tr('privacyEmailDati'),
                frasi(tr('privacyEmailBase'), tr('privacyEmailConservazione')),
                tr('privacyEmailCanale')),
        partials.userContent && conProgetto(parts.userContent, tr('privacyContenutiBase'), tr('privacyContenutiSegnalazioni')),
        partials.mail && sezione('privacyMailTitolo', frasi(tr('privacyMailTesto'), tr('privacyMailBase'))),
        partials.errorReporting && sezione('privacySegnalazioniTitolo',
            frasi(tr('privacySegnalazioniTesto'), tr('privacySegnalazioniDati')),
            frasi(tr('privacySegnalazioniBase'), segnalazioniGiorni ? tr('privacySegnalazioniConservazione', giorniFmt(ctx.lang, segnalazioniGiorni)) : tr('privacySegnalazioniConservazioneCriterio'))),
        partials.analytics && sezione('privacyStatisticheTitolo', frasi(tr('privacyStatisticheTesto', cookiePolicy), tr('privacyConsensoBase', cookiePolicy))),
        partials.profiling && sezione('privacyProfilazioneTitolo', frasi(tr('privacyProfilazioneTesto', cookiePolicy), tr('privacyConsensoBase', cookiePolicy))),
        sezione('privacyCookieTitolo', partials.cookiePolicy ? tr('privacyCookieTesto', cookiePolicy) : tr('privacyCookieAssenti')),
    ].filter((s): s is string => !!s);
}

/** Il sito tratta dati sulla base del consenso: strumenti di statistica o profilazione, o un servizio di terze parti a consenso (una voce di
 *  `CONSENT_MAP` con host e categoria non `Technical`). */
function trattamentiConConsenso(ctx: LegalTextContext): boolean {
    const terzi = ctx.facts?.terzi?.servizi ?? [];
    return ctx.partials.analytics || ctx.partials.profiling || terzi.some(t => t.base === 'consenso');
}

/** La chiusura della Privacy: obbligatorietà, decisioni automatizzate, diritti (la revoca del consenso solo se c'è un trattamento che ne
 *  dipende), reclamo e modifiche. Tutte formule del GDPR, uguali per ogni sito. */
export function privacyClosing(ctx: LegalTextContext): string {
    const { tr, lang } = ctx;
    const diritti = ['privacyDirittoAccesso', 'privacyDirittoRettifica', 'privacyDirittoCancellazione', 'privacyDirittoLimitazione', 'privacyDirittoPortabilita'];
    return paragrafi(
        `## ${tr('privacyObbligoTitolo')}`, tr('privacyObbligoTesto'),
        `## ${tr('privacyAutomatizzateTitolo')}`, tr('privacyAutomatizzateTesto'),
        `## ${tr('privacyDirittiTitolo')}`,
        frasi(tr('privacyDirittiElenco', joinList(lang, diritti.map(k => tr(k)))), trattamentiConConsenso(ctx) && tr('privacyDirittoRevoca')),
        // Paragrafo a sé: l'art. 21, par. 4 GDPR vuole l'opposizione separata dalle altre informazioni.
        tr('privacyDirittoOpposizione'),
        tr('privacyDirittiEsercizio'),
        tr('privacyDirittiNavigazione'),
        frasi(tr('privacyReclamo'), tr('privacyGarante')),
        `## ${tr('privacyModificheTitolo')}`,
        // La promessa di avvisare vale solo dove il titolare ha un recapito: un account pubblico o un modulo.
        frasi(tr('privacyModificheTesto'), (ctx.partials.login || ctx.partials.form) && tr('privacyModificheAvviso')),
    );
}

// ── Termini di servizio ──────────────────────────────────────────────────────

/** Dopo i testi del progetto: con `Features.UserContent`, il punto di contatto unico per autorità e utenti con le lingue del sito (Digital
 *  Services Act, artt. 11 e 12: i recapiti sono quelli in coda alla pagina); poi il rimando alla pagina sull'accessibilità, se il sito ne
 *  ha una (l'European Accessibility Act chiede che le condizioni generali dicano come il servizio rispetta i requisiti di accessibilità). */
export function tosDetails(ctx: LegalTextContext, accessibility: LegalPageSpec | null): string | null {
    const lingue = environment.availableLanguages.map(l => {
        try { return new Intl.DisplayNames(ctx.lang, { type: 'language' }).of(l) ?? l; } catch { return l; }
    });
    const parti = [
        ctx.partials.userContent ? paragrafi(`## ${ctx.tr('tosContattoTitolo')}`, ctx.tr('tosContattoTesto', joinList(ctx.lang, lingue))) : '',
        accessibility ? paragrafi(`## ${ctx.tr('tosAccessibilitaTitolo')}`, ctx.tr('tosAccessibilita', legalLink(ctx.tr, 'accessibility', accessibility.titleKey))) : '',
    ].filter(Boolean);
    return parti.length ? parti.join('\n\n') : null;
}

/** La chiusura dei Termini: come cambiano e da quando valgono; con gli account pubblici, da quando valgono per chi ne ha uno. */
export function tosClosing(ctx: LegalTextContext): string {
    return paragrafi(`## ${ctx.tr('tosModificheTitolo')}`, frasi(ctx.tr('tosModificheTesto'), ctx.partials.login && ctx.tr('tosModificheAccount')));
}

// ── Cookie Policy ────────────────────────────────────────────────────────────

/** L'intro della Cookie Policy, dalle voci: cosa elenca la pagina, i tecnici senza consenso (se ce ne sono), gli altri solo col consenso
 *  (se ce ne sono), chi sono le terze parti (una o più) e, per quelle che dichiarano il paese dei server, dove vanno i dati e su che base
 *  escono dallo Spazio economico europeo, e per quanto conservano i dati raccolti. */
export function cookieIntro(ctx: LegalTextContext, groups: readonly CookieInventoryGroup[]): string {
    const { tr, lang } = ctx;
    const tecnici = groups.some(g => g.category === ConsentCategory.Technical);
    const conConsenso = groups.some(g => g.category !== ConsentCategory.Technical);
    const terzi = groups.flatMap(g => g.cookies.filter(c => c.thirdParty));
    const fornitori = [...new Set(terzi.map(c => c.provider))];
    const luoghi = fornitori.flatMap(f => {
        const voce = terzi.find(c => c.provider === f && c.providerCountry);
        const luogo = voce ? luogoFornitore({ fornitore: f, paese: voce.providerCountry, garanzie: voce.transferSafeguard }, tr, lang) : '';
        return luogo ? [luogoDelFornitore(tr, lang, f, luogo)] : [];
    });
    // Per quanto tiene i dati il fornitore, accanto al suo nome: la voce che lo dichiara (le voci di un fornitore possono differire: vale la più
    // lunga). Un fornitore che non pubblica un periodo ha il rimando alla sua informativa, solo se nessuna sua voce dà un numero.
    const conservazioni = fornitori.flatMap(f => {
        const voci = terzi.filter(c => c.provider === f);
        const mesi = Math.max(0, ...voci.map(c => typeof c.providerRetentionMonths === 'number' ? c.providerRetentionMonths : 0));
        if (mesi) return [tr('cookiePolicyConservazioneFornitore', f, new Intl.NumberFormat(lang, { style: 'unit', unit: 'month', unitDisplay: 'long' }).format(mesi))];
        const informativa = tryParseUrl(voci.find(c => c.providerRetentionMonths === 'non-indicata')?.providerUrl);
        // Le parentesi chiuderebbero il link Markdown prima del tempo.
        const href = informativa?.protocol === 'https:' ? informativa.href.replace(/\(/g, '%28').replace(/\)/g, '%29') : null;
        return href ? [tr('cookiePolicyConservazioneNonIndicata', f, href)] : [];
    });
    const facoltativi = groups.some(g => g.category === ConsentCategory.TechnicalOptional);
    return paragrafi(
        frasi(tr('cookiePolicyIntro'), tecnici && tr('cookiePolicyTecnici'), conConsenso && tr(facoltativi ? 'cookiePolicyConsensoFacoltativi' : 'cookiePolicyConsenso')),
        fornitori.length > 0 && frasi(tr(fornitori.length === 1 ? 'cookiePolicyTerzo' : 'cookiePolicyTerzi', joinList(lang, fornitori)), ...luoghi, ...conservazioni),
    );
}

/** Le sezioni della Cookie Policy dopo l'elenco: il segnale Global Privacy Control, solo se il sito ha strumenti di tracciamento. */
export function cookieSections(ctx: LegalTextContext): string[] {
    return ctx.partials.tracking ? [paragrafi(`## ${ctx.tr('cookiePolicyGpcTitolo')}`, ctx.tr('cookiePolicyGpcTesto'), ctx.tr('cookiePolicyGpcScelta'))] : [];
}

/** In coda alla Cookie Policy: il rimando alla Privacy per gli altri trattamenti. */
export function cookieDetails(ctx: LegalTextContext): string {
    return ctx.tr('cookiePolicyPrivacy', legalLink(ctx.tr, 'privacy', 'privacyPolicyMenu'));
}

// ── Accessibilità ────────────────────────────────────────────────────────────

/** I requisiti WCAG che i controlli automatici del template verificano a ogni aggiornamento (`scripts/test/a11y-checks.mjs`: contrasto
 *  del focus, dialoghi, banner, 320 px, spaziatura del testo, bersagli; `color-check.sh`: contrasto del tema; Pa11y e axe: struttura,
 *  lingua, titolo, nomi): l'impegno elenca questi e nessun altro. Cambiando quei controlli, si cambia questo elenco. */
const REQUISITI_VERIFICATI: readonly { key: string; criteri: readonly string[] }[] = [
    { key: 'accRequisitoContrasto', criteri: ['1.4.3', '1.4.11'] },
    { key: 'accRequisitoFocus', criteri: ['2.4.7', '2.4.11'] },
    { key: 'accRequisitoDialoghi', criteri: ['2.1.2', '2.4.3', '4.1.2'] },
    { key: 'accRequisitoRiflusso', criteri: ['1.4.10'] },
    { key: 'accRequisitoSpaziatura', criteri: ['1.4.12'] },
    { key: 'accRequisitoBersagli', criteri: ['2.5.8'] },
    { key: 'accRequisitoStruttura', criteri: ['1.3.1', '2.4.2', '3.1.1'] },
];

/** L'elenco dei requisiti verificati, uno per riga, coi criteri WCAG (singolare o plurale). */
function requisitiVerificati(ctx: LegalTextContext): string {
    const { tr, lang } = ctx;
    return REQUISITI_VERIFICATI
        .map(r => `- ${tr(r.key)} (${tr(r.criteri.length === 1 ? 'accCriterio' : 'accCriteriElenco', joinList(lang, [...r.criteri]))})`)
        .join('\n');
}

/** Come segnalare un problema: alla mail del gestore, o ai recapiti in fondo alla pagina finché l'identità non c'è. */
function segnalazioni(ctx: LegalTextContext): string {
    const { tr, email } = ctx;
    return paragrafi(`## ${tr('accSegnalazioniTitolo')}`,
        email ? tr('accSegnalazioniEmail', `[${email}](mailto:${email})`) : tr('accSegnalazioniRecapiti'));
}

/** Il testo dell'Engine sull'accessibilità, l'«Impegno»: l'intento, i requisiti verificati, il recapito. Una Dichiarazione di accessibilità
 *  (Pubblica Amministrazione) non la scrive l'Engine: è il `markdown` del progetto nello slot. */
export function accessibilityTexts(ctx: LegalTextContext): { intro: string; closing: string } {
    const { tr } = ctx;
    return {
        intro: paragrafi(tr('accImpegnoIntro'), `## ${tr('accImpegniTitolo')}`, tr('accImpegniElenco'), requisitiVerificati(ctx), tr('accImpegniVerifica')),
        closing: segnalazioni(ctx),
    };
}
