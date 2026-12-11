import { Transform } from 'node:stream';

/** I meta di `index.html` che una pagina d'errore non può dichiarare: un'anteprima, un indirizzo canonico, una
 *  descrizione, le varianti di lingua e i dati strutturati sono della pagina vera, e un indirizzo che non esiste non è
 *  la home. */
const META_DA_TOGLIERE = new RegExp(
    String.raw`<meta\s+(?:property|name)="(?:og:image[^"]*|og:url|og:description|og:locale:alternate|` +
    String.raw`article:[^"]*|twitter:image[^"]*|twitter:description|description)"[^>]*>\s*`, 'g');
/** `og:updated_time` del build: la pagina d'errore non lo dichiara (contenuto vuoto), ma la data resta in `data-build`,
 *  da dove `PageMetaService` la riprende per le pagine visitate dopo. */
const DATA_BUILD = /<meta\s+property="og:updated_time"\s+content="([^"]*)"[^>]*>/;
const LINK_DA_TOGLIERE = /<link\s+rel="(?:canonical|alternate)"[^>]*>\s*/g;
const JSONLD = /<script\s+type="application\/ld\+json"[^>]*>[\s\S]*?<\/script>\s*/g;

/** L'`<head>` del guscio servito con uno stato d'errore: tolti i meta di {@link META_DA_TOGLIERE} (e svuotato
 *  `og:updated_time`, vedi {@link DATA_BUILD}), link canonico e
 *  hreflang, JSON-LD; `robots` a `noindex, nofollow` e `twitter:card` a `summary`. Titolo e `og:title` restano quelli
 *  del sito: il titolo dell'errore lo scrive `PageMetaService.setErrorMeta` nel browser. */
export function headPaginaErrore(head: string): string {
    return head
        .replace(META_DA_TOGLIERE, '')
        .replace(DATA_BUILD, '<meta property="og:updated_time" content="" data-build="$1">')
        .replace(LINK_DA_TOGLIERE, '')
        .replace(JSONLD, '')
        .replace(/(<meta\s+name="robots"\s+content=")[^"]*"/, '$1noindex, nofollow"')
        .replace(/(<meta\s+name="twitter:card"\s+content=")[^"]*"/, '$1summary"');
}

/** Stream che applica {@link headPaginaErrore} all'`<head>` della risposta e lascia scorrere il resto: trattiene i
 *  byte fino a `</head>`, poi passa. */
export function filtraHeadPaginaErrore(): Transform {
    const fine = Buffer.from('</head>', 'utf-8');
    let fatto = false;
    let accumulo: Buffer = Buffer.alloc(0);
    return new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            if (fatto) { callback(null, chunk); return; }
            accumulo = Buffer.concat([accumulo, chunk]);
            const idx = accumulo.indexOf(fine);
            if (idx === -1) { callback(); return; }
            fatto = true;
            const head = headPaginaErrore(accumulo.subarray(0, idx).toString('utf-8'));
            callback(null, Buffer.concat([Buffer.from(head, 'utf-8'), accumulo.subarray(idx)]));
        },
        flush(callback) {
            // Senza `</head>` (non succede col guscio dell'app) il contenuto esce com'è.
            callback(null, fatto || accumulo.length === 0 ? undefined : accumulo);
        },
    });
}
