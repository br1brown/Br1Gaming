/** Escape di un testo da mettere in un documento. Senza Angular: lo usano le pipe, l'editor Markdown, la sitemap, le immagini SVG e lo script di build. */

const HTML_ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const XML_ENTITIES: Readonly<Record<string, string>> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
/** Caratteri di controllo che XML 1.0 non ammette nemmeno come entità (restano ammessi tab, a capo e ritorno a capo). */
const XML_CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F]/g;

/** Per HTML, sia nel testo sia in un attributo fra virgolette (doppie o singole). */
export function escapeHtml(value: string): string {
    return value.replace(/[&<>"']/g, c => HTML_ENTITIES[c]);
}

/** Per XML e SVG (sitemap, immagini): le cinque entità, più l'eliminazione dei caratteri di controllo che farebbero rifiutare il documento. */
export function escapeXml(value: string): string {
    return value.replace(XML_CONTROL, '').replace(/[&<>"']/g, c => XML_ENTITIES[c]);
}
