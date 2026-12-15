import { ConsentCategory, type ConsentCspSource, type ConsentEntry, type TransferSafeguard } from '../services/cookie/cookie-type';

/** Chi fornisce un player di serie, come lo nominano banner, Cookie Policy e Privacy. I fatti vengono dall'informativa del fornitore (dicembre
 *  2026): un periodo di conservazione che il fornitore non pubblica è `'non-indicata'`, mai una stima. Spreaker non c'è: la sua informativa
 *  non dice titolare, paese dei server né garanzie, e la voce resta da scrivere al progetto. */
interface FornitoreEmbed {
    provider: string;
    providerUrl: string;
    providerCountry: string;
    transferSafeguard?: TransferSafeguard;
    providerRetentionMonths: number | 'non-indicata';
    /** L'origine del frame del player, per `csp['frame-src']`. */
    frame: ConsentCspSource;
}

export const EMBED_FORNITORI = {
    // Google toglie i dati dei cookie dai registri dopo 18 mesi; per i trasferimenti dichiara le clausole contrattuali tipo.
    youtube: {
        provider: 'Google Ireland Limited', providerUrl: 'https://policies.google.com/privacy',
        providerCountry: 'US', transferSafeguard: 'clausole-standard', providerRetentionMonths: 18,
        frame: 'https://www.youtube-nocookie.com',
    },
    vimeo: {
        provider: 'Vimeo.com, Inc.', providerUrl: 'https://vimeo.com/privacy',
        providerCountry: 'US', transferSafeguard: 'clausole-standard', providerRetentionMonths: 'non-indicata',
        frame: 'https://player.vimeo.com',
    },
    spotify: {
        provider: 'Spotify AB', providerUrl: 'https://www.spotify.com/legal/privacy-policy/',
        providerCountry: 'SE', providerRetentionMonths: 'non-indicata',
        frame: 'https://open.spotify.com',
    },
    instagram: {
        // Meta trasferisce i dati a Meta Platforms, Inc. sul Data Privacy Framework (addendum sui trasferimenti UE, dal 2023).
        provider: 'Meta Platforms Ireland Limited', providerUrl: 'https://privacycenter.instagram.com/policy',
        providerCountry: 'US', transferSafeguard: 'adeguatezza', providerRetentionMonths: 'non-indicata',
        frame: 'https://www.instagram.com',
    },
} as const satisfies Readonly<Record<string, FornitoreEmbed>>;

export type EmbedFornitoreKey = keyof typeof EMBED_FORNITORI;

/** La voce di `CONSENT_MAP` di un player di serie: fornitore, paese, garanzia, conservazione e host del frame sono dell'Engine; il progetto
 *  aggiunge ciò che sa solo lui (descrizione, durata del cookie, un nome fisico). Profilazione: i player leggono e scrivono cookie di terzi. */
export function embedConsent(key: EmbedFornitoreKey, voce: Omit<ConsentEntry, 'category' | 'csp' | keyof FornitoreEmbed> = {}): ConsentEntry {
    const { frame, ...fornitore } = EMBED_FORNITORI[key] as FornitoreEmbed;
    return { category: ConsentCategory.Profiling, ...voce, ...fornitore, csp: { 'frame-src': [frame] } };
}

/** Il player di serie che serve un host (`www.youtube-nocookie.com`), o `null`. */
export function fornitoreEmbedDiHost(host: string): [EmbedFornitoreKey, FornitoreEmbed] | null {
    for (const [key, f] of Object.entries(EMBED_FORNITORI) as [EmbedFornitoreKey, FornitoreEmbed][]) {
        if (f.frame === `https://${host}`) return [key, f];
    }
    return null;
}
