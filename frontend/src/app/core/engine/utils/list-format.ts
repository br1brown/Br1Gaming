/** Un elenco a parole nella lingua della pagina: «a, b e c» in italiano, «a, b, and c» in inglese. Senza Angular (lo usano anche i testi legali generati). */
export function joinList(lang: string, items: readonly string[]): string {
    // Una lingua che `Intl` rifiuta non deve far cadere la pagina che la usa (i testi legali): elenco con le virgole.
    try { return new Intl.ListFormat(lang, { type: 'conjunction' }).format(items); } catch { return items.join(', '); }
}
