import { DOCUMENT, Injectable, inject } from '@angular/core';
import * as QRCode from 'qrcode';
import { AppearanceService } from './appearance.service';
import { TranslateService } from './translate.service';
import { ContactUrl, whatsappNumeroValido } from '../utils/contact-url';
import { isEmail, isIban } from '../utils/validation';
import { injectIsBrowser } from '../utils/platform';
import { canvasToBlob } from './img-draw';

/**
 * Configurazioni supportate per la generazione del QR Code.
 * Copre i casi d'uso comuni: WhatsApp, Email, WiFi, Bonifici SEPA e Testo libero.
 */
export type QrConfig =
    | { type: 'whatsapp'; phone: string; text?: string }
    | { type: 'email'; to: string; subject?: string; body?: string }
    | { type: 'wifi'; ssid: string; password?: string; encryption?: 'WPA' | 'WEP' | 'nopass' }
    | { type: 'sepa'; iban: string; name: string; amount: number; remittance?: string }
    | { type: 'text'; content: string };

/** Codici di errore standardizzati per il modulo QR. */
export const enum QrError {
    INVALID_INPUT = 'INVALID_INPUT',           // Fallimento validazione (es. IBAN o Email errati)
    PAYLOAD_TOO_LARGE = 'PAYLOAD_TOO_LARGE',   // Testo troppo lungo per gli standard QR
    CONVERSION_ERROR = 'CONVERSION_ERROR',     // Errore nel passaggio Canvas -> Blob
    GENERATION_FAILED = 'GENERATION_FAILED',   // Fallimento generico della libreria qrcode
    NOT_IN_BROWSER = 'NOT_IN_BROWSER',         // Chiamata effettuata lato server (SSR)
}

/** Risposta del servizio: restituisce un file binario (Blob) o un errore con messaggio tradotto. */
export type QrResponse =
    | { success: true; blob: Blob }
    | QrFailure;

/** Risposta di `createSvg`: il markup SVG o lo stesso errore di `create`. */
export type QrSvgResponse =
    | { success: true; svg: string }
    | QrFailure;

/** Un QR non generato: codice e messaggio tradotto. */
export type QrFailure = { success: false; error: QrError; message: string };

/**
 * QR CODE SERVICE
 * Fornisce logica per generare codici QR in formato PNG o SVG.
 * Integra la gestione dei colori del tema e la traduzione automatica dei messaggi d'errore.
 */
@Injectable({ providedIn: 'root' })
export class QrCodeService {
    private readonly isBrowser = injectIsBrowser();
    private readonly theme = inject(AppearanceService);
    private readonly translate = inject(TranslateService);
    private readonly document = inject(DOCUMENT);

    /**
     * Cache LRU per evitare calcoli ridondanti su QR identici. Insertion-order
     * della Map = ordine di accesso (aggiornato da cacheGet/cacheSet).
     * Cap fisso per evitare crescita indefinita su sessioni lunghe.
     */
    private readonly cache = new Map<string, Blob>();
    private static readonly CACHE_MAX_SIZE = 32;

    private cacheGet(key: string): Blob | undefined {
        const blob = this.cache.get(key);
        if (blob === undefined) return undefined;
        // Touch: re-inserisce per spostare l'entry in coda (most recently used)
        this.cache.delete(key);
        this.cache.set(key, blob);
        return blob;
    }

    private cacheSet(key: string, blob: Blob): void {
        if (this.cache.has(key)) this.cache.delete(key);
        this.cache.set(key, blob);
        if (this.cache.size > QrCodeService.CACHE_MAX_SIZE) {
            const oldest = this.cache.keys().next().value;
            if (oldest !== undefined) this.cache.delete(oldest);
        }
    }

    // ─── VALIDATORI ───────────────────────────────────────────────────────
    // Regole nel modulo condiviso `utils/validation.ts` (stesso posto per QR, link contatto e contratto
    // backend dell'identità). Il telefono WhatsApp richiede E.164 internazionale (`wa.me`): controllo
    // più severo di quello "numero singolo" usato altrove.

    // ─── BUILDER PAYLOAD ──────────────────────────────────────────────────
    // Genera le stringhe nel formato standard per essere interpretate dalle fotocamere. WhatsApp e mail usano gli URL dei bottoni (`ContactUrl`): stesso link nel QR e nel bottone.

    private readonly builders = {
        // Nel formato WIFI: `\`, `;`, `,`, `:` e `"` hanno un significato: in SSID e password vanno preceduti da `\`, o la rete letta è un'altra.
        wifi: (ssid: string, pwd = '', enc = 'WPA') =>
            `WIFI:T:${enc};S:${escapeWifi(ssid)};P:${escapeWifi(pwd)};;`,
        sepa: (iban: string, name: string, amount: number, remittance = '') =>
            ['BCD', '002', '1', 'SCT', '', name, iban.replace(/\s/g, ''), `EUR${amount.toFixed(2)}`, '', '', remittance].join('\n'),
        text: (c: string) => c,
    };

    /** Genera un QR (PNG) sul colore del brand (`colori.brand`, come og:image e icone), moduli nel testo leggibile sopra. */
    async create(config: QrConfig): Promise<QrResponse> {
        return this.createWithColors(config, this.theme.colorTemaText(), this.theme.colorTema());
    }

    /** 
     * Genera un QR (PNG) con colori personalizzati. 
     * Gestisce la validazione e il controllo dell'ambiente (Browser vs Server).
     */
    async createWithColors(config: QrConfig, fg: string, bg: string): Promise<QrResponse> {
        if (!this.isBrowser) return this.err(QrError.NOT_IN_BROWSER);

        const payload = this.buildPayload(config);
        if (typeof payload !== 'string') return payload; // Restituisce l'oggetto QrResponse di errore

        return this.generate(payload, fg, bg);
    }

    /** Genera il QR in SVG sul colore del brand, come `create`, con gli stessi controlli ed errori. */
    async createSvg(config: QrConfig): Promise<QrSvgResponse> {
        return this.createSvgWithColors(config, this.theme.colorTemaText(), this.theme.colorTema());
    }

    /** Genera il QR in SVG con colori personalizzati. Solo nel browser. */
    async createSvgWithColors(config: QrConfig, fg: string, bg: string): Promise<QrSvgResponse> {
        if (!this.isBrowser) return this.err(QrError.NOT_IN_BROWSER);
        const payload = this.buildPayload(config);
        if (typeof payload !== 'string') return payload;
        if (tooLarge(payload)) return this.err(QrError.PAYLOAD_TOO_LARGE);
        try {
            return { success: true, svg: await QRCode.toString(payload, { type: 'svg', errorCorrectionLevel: 'H', color: { dark: fg, light: bg } }) };
        } catch {
            return this.err(QrError.GENERATION_FAILED);
        }
    }

    /** Trasforma la configurazione in stringa, validando i campi critici. */
    private buildPayload(config: QrConfig): string | QrFailure {
        switch (config.type) {
            case 'whatsapp':
                return whatsappNumeroValido(config.phone)
                    ? ContactUrl.whatsapp(config.phone, config.text)
                    : this.err(QrError.INVALID_INPUT);
            case 'email':
                return isEmail(config.to)
                    ? ContactUrl.mail(config.to, config.subject, config.body)
                    : this.err(QrError.INVALID_INPUT);
            case 'wifi':
                return this.builders.wifi(config.ssid, config.password, config.encryption);
            case 'sepa':
                return isIban(config.iban)
                    ? this.builders.sepa(config.iban, config.name, config.amount, config.remittance)
                    : this.err(QrError.INVALID_INPUT);
            case 'text':
                return this.builders.text(config.content);
        }
    }

    /**
     * Esegue il rendering fisico del QR su un canvas e lo converte in Blob.
     * Applica caching basato su payload e schema colori.
     */
    private async generate(payload: string, fg: string, bg: string): Promise<QrResponse> {
        const cacheKey = `${payload}|${fg}|${bg}`;
        const cached = this.cacheGet(cacheKey);
        if (cached) return { success: true, blob: cached };

        if (tooLarge(payload)) return this.err(QrError.PAYLOAD_TOO_LARGE);

        try {
            const canvas = this.document.createElement('canvas');
            await QRCode.toCanvas(canvas, payload, {
                width: 512,
                margin: 2,
                errorCorrectionLevel: 'H', // Alta resilienza: il QR rimane leggibile anche se sporco o coperto
                color: { dark: fg, light: bg },
            });

            const blob = await canvasToBlob(canvas, 'image/png');
            if (!blob) return this.err(QrError.CONVERSION_ERROR);
            this.cacheSet(cacheKey, blob);
            return { success: true, blob };
        } catch {
            return this.err(QrError.GENERATION_FAILED);
        }
    }

    /**
     * Centralizza la creazione degli oggetti di errore.
     * Mappa il tipo di errore (enum) sulla chiave di traduzione corrispondente.
     */
    private err(error: QrError): QrFailure {
        const qrErrorMap: Record<QrError, string> = {
            [QrError.INVALID_INPUT]: 'qrErrorInvalidInput',
            [QrError.PAYLOAD_TOO_LARGE]: 'qrErrorPayloadTooLarge',
            [QrError.CONVERSION_ERROR]: 'qrErrorConversionError',
            [QrError.GENERATION_FAILED]: 'qrErrorGenerationFailed',
            [QrError.NOT_IN_BROWSER]: 'qrErrorSsrNotSupported',
        };
        return {
            success: false,
            error,
            message: this.translate.translate(qrErrorMap[error])
        };
    }
}

/** Byte che un QR versione 40 contiene al livello di correzione H (modalità byte). */
const QR_MAX_BYTES_H = 1273;

/** Il testo non entra in un QR al livello di correzione usato (H): il limite è in byte UTF-8, 1273, non i 2953 del livello L. */
function tooLarge(payload: string): boolean {
    return new TextEncoder().encode(payload).length > QR_MAX_BYTES_H;
}

/** Escape dei caratteri speciali del formato `WIFI:` (`\ ; , : "`). */
function escapeWifi(value: string): string {
    return value.replace(/[\\;,:"]/g, c => `\\${c}`);
}
