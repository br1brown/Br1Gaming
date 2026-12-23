/** Il `path` di una pagina scritto in un modo che il router o il server non aprirebbero mai. Senza questo controllo il sito si costruisce
 *  lo stesso, e la pagina sta nel menu e nella sitemap ma mostra il 404. */

/** Cosa non va in `path` per la lingua data, o `null`. Il percorso è relativo al contenitore: `faq`, `chi-siamo/storia`, `articoli/:slug`. */
export function pagePathProblem(path: unknown, lang: string, defaultLang: string): string | null {
    let segment: unknown = path;
    if (typeof path === 'object' && path !== null) {
        const byLang = path as Readonly<Record<string, unknown>>;
        segment = byLang[lang] ?? byLang[defaultLang];
        if (segment === undefined) return `non ha un segmento per la lingua "${lang}" né per quella di default ("${defaultLang}")`;
    }
    if (typeof segment !== 'string') return `deve essere un testo, o un testo per lingua, non ${JSON.stringify(segment) ?? 'undefined'}`;
    if (segment === '') return null;
    if (segment.startsWith('/') || segment.endsWith('/')) return 'si scrive senza "/" all\'inizio e alla fine';
    if (segment.includes('//')) return 'ha due "/" di fila';
    const parts = segment.split('/');
    if (parts.some(part => part === '.' || part === '..')) return 'non può contenere "." o ".." come segmento';
    if (parts.some(part => part !== part.trim())) return 'ha uno spazio all\'inizio o alla fine di un segmento';
    const wrong = /[?#%\\;()*\x00-\x1f\x7f]/.exec(segment);
    if (wrong) return `contiene ${JSON.stringify(wrong[0])}, che in un indirizzo ha un altro significato${wrong[0] === '%' ? ' (le lettere accentate si scrivono in chiaro)' : ''}`;
    return null;
}
