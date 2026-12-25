import { Pipe, PipeTransform, SecurityContext, inject } from '@angular/core';
import { DomSanitizer, type SafeHtml } from '@angular/platform-browser';
import { Router } from '@angular/router';
import { Renderer, marked, type Tokens, type TokensList } from 'marked';
import { isSafeLinkUrl, isSafeImageUrl } from '../utils/url-safety';
import { addHeadingAnchors, type MarkdownHeading } from '../utils/markdown-anchors';

/** Renderer sicuro: blocca l'HTML grezzo (renderer.html) e neutralizza gli URL non sicuri
 *  (javascript:, data:, vbscript:, protocol-relative…) nei link e nelle immagini. */
const safeRenderer = new Renderer();
safeRenderer.html = () => '';

const baseLink = safeRenderer.link.bind(safeRenderer);
safeRenderer.link = function (this: Renderer, token: Tokens.Link): string {
    // URL non sicuro: rendiamo solo il testo del link, senza href.
    return isSafeLinkUrl(token.href ?? '') ? baseLink(token) : this.parser.parseInline(token.tokens);
};

const baseImage = safeRenderer.image.bind(safeRenderer);
safeRenderer.image = function (this: Renderer, token: Tokens.Image): string {
    // src non sicuro: l'immagine viene scartata. Sicuro: mai più larga del contenitore (`img-fluid`,
    // un'immagine enorme non sfonda il layout su mobile) e caricata solo quando serve.
    return isSafeImageUrl(token.href ?? '')
        ? baseImage(token).replace('<img ', '<img class="img-fluid" loading="lazy" decoding="async" ')
        : '';
};

// Tabelle con lo stile Bootstrap del resto del sito, dentro un contenitore che scorre in orizzontale
// invece di allargare la pagina su mobile; `tabindex="0"`: chi usa la tastiera può scorrerla.
const baseTable = safeRenderer.table.bind(safeRenderer);
safeRenderer.table = function (this: Renderer, token: Tokens.Table): string {
    return `<div class="table-responsive" tabindex="0">${baseTable(token).replace('<table>', '<table class="table table-sm">')}</div>`;
};

// Citazioni (`> testo`, come il riepilogo "in sintesi" delle pagine legali) con lo stile Bootstrap: barra a
// sinistra, testo a corpo normale (`fs-6`: `.blockquote` di serie è 1.25rem, troppo per un paragrafo lungo).
const baseBlockquote = safeRenderer.blockquote.bind(safeRenderer);
safeRenderer.blockquote = function (this: Renderer, token: Tokens.Blockquote): string {
    return baseBlockquote(token).replace('<blockquote>', '<blockquote class="blockquote fs-6 border-start border-4 ps-3">');
};

// Le caselle di una lista di cose da fare (`- [x] fatto`): di serie sono `<input type="checkbox">`, che il sanitizer di Angular
// toglie, e la lista arriverebbe senza dire cosa è fatto. Un carattere lo dice a tutti, anche a uno screen reader.
safeRenderer.checkbox = ({ checked }: Tokens.Checkbox): string => (checked ? '☑ ' : '☐ ');

const MARKDOWN_OPTIONS = {
    breaks: true,
    gfm: true,
    renderer: safeRenderer
} as const;

/** Converte Markdown in HTML sicuro (`marked`, GFM + breaks): `<div [innerHTML]="testo | markdown">`.
 *  HTML grezzo e URL pericolosi bloccati dal renderer custom sopra, poi la stessa pulizia di `[innerHTML]` (il sanitizer di Angular).
 *  Ogni titolo ha un `id` (il titolo in forma di indirizzo: `orari-di-apertura`, `-2` ai doppi), anche nell'HTML del server:
 *  `[vai agli orari](#orari)` e un indirizzo condiviso con `#orari` arrivano al titolo (da solo `[innerHTML]` toglie gli `id`),
 *  e un link `#ancora` punta alla pagina corrente (con `<base href="/">` porterebbe alla home).
 *  Più testi nella stessa pagina con titoli uguali: `testo | markdown: 'faq'` mette il prefisso agli `id` (`faq-orari`).
 *  Senza `id` (un frammento, un'anteprima accanto a un form): la pipe `markdownNoId`, lo stesso HTML e nient'altro.
 *  I titoli per un indice: `MarkdownPipe.headings(testo)`. Da TypeScript, senza `id`: `MarkdownPipe.render(value)`.
 *  `pure: false`: le àncore seguono l'indirizzo della pagina, che può cambiare a testo uguale; il risultato resta in memoria
 *  finché testo, prefisso e indirizzo non cambiano. */
@Pipe({ name: 'markdown', pure: false })
export class MarkdownPipe implements PipeTransform {
    private readonly sanitizer = inject(DomSanitizer);
    private readonly router = inject(Router);
    private ultimo: { value: string; idPrefix: string; path: string; html: SafeHtml } | null = null;

    transform(value: string | null | undefined, idPrefix = ''): SafeHtml {
        const testo = value ?? '';
        const path = this.router.url.split('#')[0];
        const u = this.ultimo;
        if (u && u.value === testo && u.idPrefix === idPrefix && u.path === path) return u.html;
        const pulito = this.sanitizer.sanitize(SecurityContext.HTML, MarkdownPipe.render(testo)) ?? '';
        // Già ripulito: ciò che si aggiunge dopo sono `id` di sole lettere, cifre e trattini e il percorso della pagina.
        const html = this.sanitizer.bypassSecurityTrustHtml(addHeadingAnchors(pulito, { path, idPrefix }).html);
        this.ultimo = { value: testo, idPrefix, path, html };
        return html;
    }

    /** Converte Markdown in HTML sicuro. Utilizzabile anche fuori dai template. */
    static render(value: string): string {
        if (!value) return '';
        return marked.parse(value, MARKDOWN_OPTIONS) as string;
    }

    /** I titoli del testo, nell'ordine, con lo stesso `id` che la pipe mette nell'HTML: per un indice della pagina
     *  (`<a [routerLink]="[]" [fragment]="t.id">{{ t.text }}</a>`). */
    static headings(value: string | null | undefined, idPrefix = ''): MarkdownHeading[] {
        return addHeadingAnchors(MarkdownPipe.render(value ?? ''), { idPrefix }).headings;
    }

    /** Token del lexer con le STESSE opzioni di `render`: ciò che qui è un titolo, un grassetto o un
     *  link è esattamente ciò che `render` renderà come tale (usato da `MarkdownEditorComponent`). */
    static lex(value: string): TokensList {
        return marked.lexer(value ?? '', MARKDOWN_OPTIONS);
    }
}
