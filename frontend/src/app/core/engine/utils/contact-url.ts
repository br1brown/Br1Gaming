import { Validation } from './validation';

/**
 * Funzioni pure che costruiscono gli URL dei canali di contatto/navigazione: unica fonte per i bottoni,
 * i QR (`QrCodeService`) e `security.txt`, così lo stesso contatto ha lo stesso link ovunque. Normalizzano il numero via
 * `Validation.phone`, stessa regola del backend.
 */

/** Tiene solo cifre (per `wa.me`, che vuole prefisso+numero senza `+` né separatori). */
function digitsOnly(phone: string): string {
    return Validation.phone.toDial(phone).replace(/\+/g, '');
}

export const ContactUrl = {
    /** mailto: con subject/body opzionali. */
    mail: (to: string, subject = '', body = ''): string => {
        // encodeURIComponent e non URLSearchParams: questo scrive lo spazio come '+', che in un mailto i client di posta non decodificano.
        const params: string[] = [];
        if (subject) params.push(`subject=${encodeURIComponent(subject)}`);
        if (body) params.push(`body=${encodeURIComponent(body)}`);
        return `mailto:${to.trim()}${params.length ? '?' + params.join('&') : ''}`;
    },

    /** tel: nella forma dialabile condivisa (cifre + eventuale `+`), separatori rimossi. */
    phone: (number: string): string => `tel:${Validation.phone.toDial(number)}`,

    /** https://wa.me/<cifre> con testo precompilato opzionale. */
    whatsapp: (phone: string, text = ''): string =>
        `https://wa.me/${digitsOnly(phone)}${text ? `?text=${encodeURIComponent(text)}` : ''}`,

    /** https://t.me/<handle> (rimuove la @ iniziale). */
    telegram: (handle: string): string =>
        `https://t.me/${handle.trim().replace(/^@/, '')}`,

    /** Ricerca su Google Maps di un indirizzo o di un luogo (`query` come lo si scriverebbe nella
     *  casella di ricerca): URL universale, apre l'app dove c'è. */
    maps: (query: string): string =>
        `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query.trim())}`,
} as const;
