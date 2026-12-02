/** Legge un indirizzo senza lanciare: `null` se il valore non è una stringa o non è un URL valido (con `base`, anche uno relativo).
 *  Senza Angular. Per i controlli che servono al chiamante (schema, host, credenziali) restano al chiamante: questa funzione dice solo se si legge. */
export function tryParseUrl(value: unknown, base?: string): URL | null {
    if (typeof value !== 'string') return null;
    try { return new URL(value, base); } catch { return null; }
}
