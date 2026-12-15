import { DOCUMENT, inject, InjectionToken, untracked } from '@angular/core';
import { HttpClient, HttpContext, HttpContextToken, HttpErrorResponse, HttpHeaders, HttpParams, httpResource } from '@angular/common/http';
import type { HttpResourceRef } from '@angular/common/http';
import { firstValueFrom, type Observable } from 'rxjs';
import { TranslateService } from './translate.service';
import { SessionStateService } from './session-state.service';
import { NotificationConnection } from './notification-connection';
import { API_PREFIX } from '../asset-config';

/** RFC 9457 (Problem Details for HTTP APIs): formato usato da molti framework backend (ASP.NET Core, Spring, NestJS). */
export interface ProblemDetails {
    type?: string;
    title?: string;
    status?: number;
    detail?: string;
    instance?: string;
    errors?: string[] | Record<string, string[]>;
}

/** Marca una richiesta come "gestita dal client API", letto da `apiErrorInterceptor`: null = non gestita (httpResource/asset), true = notifica automatica, false = silent (il chiamante gestisce l'errore). Vive qui (non nell'interceptor) per una dipendenza a senso unico. */
export const API_NOTIFY = new HttpContextToken<boolean | null>(() => null);

/** Estrae in modo sicuro i ProblemDetails (RFC 9457) dal body di una risposta d'errore. Tiene solo i campi del tipo giusto (`detail`
 *  stringa, `errors` lista o mappa di stringhe…): un body che non segue l'RFC (l'HTML o il JSON di un proxy) non arriva a
 *  `ApiError.problem` come «[object Object]» da mostrare. Null se il body non è un oggetto. */
export function extractProblemDetails(body: unknown): ProblemDetails | null {
    if (!body) return null;

    if (typeof body === 'string') {
        try {
            body = JSON.parse(body);
        } catch {
            return null;
        }
    }

    if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
    const raw = body as Record<string, unknown>;
    const problem: ProblemDetails = {};
    for (const key of ['type', 'title', 'detail', 'instance'] as const) {
        if (typeof raw[key] === 'string') problem[key] = raw[key];
    }
    if (typeof raw['status'] === 'number') problem.status = raw['status'];
    const errors = problemErrors(raw['errors']);
    if (errors) problem.errors = errors;
    return problem;
}

const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

/** `errors` di un ProblemDetails: una lista di messaggi o una mappa campo → messaggi; scartato ciò che non è testo. */
function problemErrors(value: unknown): ProblemDetails['errors'] | undefined {
    if (Array.isArray(value)) {
        const list = strings(value);
        return list.length ? list : undefined;
    }
    if (typeof value !== 'object' || value === null) return undefined;
    const map: Record<string, string[]> = {};
    for (const [field, messages] of Object.entries(value)) {
        const list = typeof messages === 'string' ? [messages] : strings(messages);
        if (list.length) map[field] = list;
    }
    return Object.keys(map).length ? map : undefined;
}

/** Status che dicono "adesso no, riprova" e non "questa richiesta è sbagliata": 0 = nessuna risposta,
 *  502/504 = backend irraggiungibile dietro il proxy SSR, 503 = il backend si dichiara non disponibile. */
export function isAvailabilityError(status: number): boolean {
    return status === 0 || status === 502 || status === 503 || status === 504;
}

/** Chiavi i18n del titolo e della descrizione di un errore API. */
export interface ApiErrorMessageKeys {
    titleKey: string;
    descKey: string;
}

/** Il testo di un errore API per stato HTTP, in un posto solo: lo usano `apiErrorInterceptor` e `NotificationService.handleApiError`.
 *  Gli stati con un messaggio proprio più chiaro del generico `errore<NNN>` lo hanno qui; `hasProblem` dice se il backend ha mandato un
 *  ProblemDetails (un 500 senza vuol dire che a rispondere non è stato il backend). `direct`: chiamata da un componente dopo un'azione
 *  dell'utente (un salvataggio, un invio), dove un 401 è una sessione finita («Sessione scaduta»), non una pagina negata. */
export function apiErrorMessageKeys(status: number, hasProblem: boolean, direct = false): ApiErrorMessageKeys {
    switch (status) {
        case 0: return { titleKey: 'erroreIrraggiungibileTitolo', descKey: 'erroreIrraggiungibileDescrizione' };
        // Il sito risponde, il backend no (proxy SSR: 502 irraggiungibile, 504 timeout; 503 dal backend):
        // per l'utente è un caso solo, "servizio non disponibile", non "gateway non valido".
        case 502: case 503: case 504: return { titleKey: 'erroreServizioTitolo', descKey: 'erroreServizioDescrizione' };
        case 401: return direct
            ? { titleKey: 'sessioneScadutaTitolo', descKey: 'sessioneScadutaDescrizione' }
            : { titleKey: 'risorsa401Titolo', descKey: 'risorsa401Descrizione' };
        case 403: return { titleKey: 'risorsa403Titolo', descKey: 'risorsa403Descrizione' };
        case 404: return { titleKey: 'risorsa404Titolo', descKey: 'risorsa404Descrizione' };
        case 500: if (!hasProblem) return { titleKey: 'errore500Titolo', descKey: 'apiNonRaggiungibileErrore' }; break;
    }
    return { titleKey: `errore${status}Titolo`, descKey: `errore${status}Descrizione` };
}

/** Errore applicativo normalizzato: i wrapper (`api_get`, `api_post`...) ri-lanciano sempre `HttpErrorResponse` come `ApiError` (status + eventuali `ProblemDetails`), senza dipendere dai dettagli di trasporto Angular. `status === 0` = errore di rete/server irraggiungibile. */
export class ApiError extends Error {
    constructor(
        readonly status: number,
        readonly problem: ProblemDetails | null
    ) {
        super(problem?.detail ?? problem?.title ?? `HTTP ${status}`);
        this.name = 'ApiError';
    }
}

/** Rifiuto immediato di una chiamata SSR senza `BACKEND_ORIGIN` configurato: nessuna richiesta è
 *  partita, non è un problema di disponibilità — i resolver lo trattano come contenuto vuoto, mai come pagina d'errore. */
export class SsrBackendUnconfiguredError extends ApiError {
    constructor() {
        super(0, null);
        this.name = 'SsrBackendUnconfiguredError';
    }
}

/** Opzioni per le singole chiamate API. */
export interface ApiCallOptions {
    /** `true`: l'interceptor salta la notifica automatica e propaga solo l'`ApiError`, per un chiamante con una UI d'errore propria (es. il login). Default `false`. */
    silent?: boolean;
    /** `false`: la richiesta non passa dall'interceptor degli errori, quindi niente notifica e niente sessione tolta su un 401 (il logout,
     *  per cui un 401 vuol dire «già fuori»). L'errore arriva comunque come `ApiError`. Default `true`. */
    intercept?: boolean;
}

/** Opzioni di `api_resource`. */
export interface ApiResourceOptions {
    /** `false`: un login/logout non ripete la richiesta, per le risorse pubbliche (es. l'identità). Default `true`. */
    auth?: boolean;
}

/** Opzioni per le chiamate con un corpo (`api_post`, `api_put`): in più i parametri in query string, che `HttpParams` codifica. */
export interface ApiBodyCallOptions extends ApiCallOptions {
    params?: HttpParams;
}

// URL assoluto del backend (usato solo lato server)
export const SSR_BACKEND_ORIGIN = new InjectionToken<string>('SSR_BACKEND_ORIGIN');
// Chiave segreta (usata solo lato server)
export const SSR_API_KEY = new InjectionToken<string>('SSR_API_KEY');

/** Endpoint dell'Engine (controller in `backend/Engine/Controllers`): i loro metodi vivono qui, non nell'`ApiService` del progetto. */
const ENGINE_API = {
    blob: (slug: string) => `blob/${encodeURIComponent(slug)}`,
    blobUpload: 'blob/up',
} as const;

/** Il client HTTP verso il backend: URL, header, contesto per l'interceptor e i wrapper `api_*`. Lo estendono i servizi
 *  dell'Engine che parlano col backend (identità, sessione, login…), senza ereditare i metodi dei blob: quelli sono di
 *  `BaseApiService`, la base dell'`ApiService` del progetto. */
export abstract class ApiClient {
    // NB: nessuna NotificationService qui — il client API è puro: fa la chiamata e propaga
    // un ApiError tipizzato. La notifica automatica è dell'apiErrorInterceptor.
    protected readonly http = inject(HttpClient);
    protected readonly translate = inject(TranslateService);
    protected readonly sessionState = inject(SessionStateService);
    // Holder inerte: leggerlo NON apre lo stream SSE (lo popola il NotificationStreamService quando
    // il campanellino è attivo). Così l'header X-Connection-Id parte solo se le notifiche servono.
    private readonly connection = inject(NotificationConnection);

    /** Contesto HTTP che marca la richiesta come "gestita": l'interceptor normalizza l'errore e notifica, salvo `silent`; con
     *  `intercept: false` la lascia passare intatta. */
    private apiContext(opts?: ApiCallOptions): HttpContext {
        return new HttpContext().set(API_NOTIFY, opts?.intercept === false ? null : !opts?.silent);
    }

    // Configurazioni opzionali per SSR
    private readonly ssrOrigin = inject(SSR_BACKEND_ORIGIN, { optional: true });
    protected readonly apiProxyPrefix = API_PREFIX;
    private readonly ssrApiKey = inject(SSR_API_KEY, { optional: true });

    /** True in SSR senza `BACKEND_ORIGIN` (es. estrazione rotte in CI): falliamo subito, così i `.catch()` dei resolver restituiscono dati vuoti senza bloccare il build. */
    private get ssrBackendUnconfigured(): boolean {
        // ssrOrigin è null in browser, stringa (anche '') in SSR: la stringa vuota vuol dire BACKEND_ORIGIN assente all'avvio.
        return this.ssrOrigin === '';
    }

    private readonly document = inject(DOCUMENT);

    /** Stesso indirizzo da server e browser, a meno dell'origine (`/api/…` su entrambi, il backend accetta il prefisso):
     *  così la cache HTTP di Angular (`HTTP_TRANSFER_CACHE_ORIGIN_MAP` in app.config.server.ts) riconosce nel browser
     *  le risposte già ottenute dal server e non le richiede di nuovo. */
    protected resolveUrl(url: string): string {
        const origin = this.ssrOrigin ?? this.document.location.origin;
        return ApiClient.joinUrl(origin + this.apiProxyPrefix, url);
    }

    /** Utility statica per concatenare path evitando doppi slash o slash mancanti. */
    private static joinUrl(base: string, path: string): string {
        return base.replace(/\/$/, '') + '/' + path.replace(/^\//, '');
    }

    // ─── METODI HTTP WRAPPER ─────────────────────────────────────────────
    // Forniscono un'interfaccia basata su Promise e automatizzano header ed errori.

    /** Esegue una richiesta GET. */
    protected api_get<T>(url: string, params?: HttpParams, opts?: ApiCallOptions): Promise<T> {
        return this.send<T>('GET', url, opts, { params });
    }

    /** GET dati binari (immagini, PDF...): `responseType: 'blob'` non è compatibile con la firma generica di `api_get<T>`, quindi un metodo dedicato — ma stessa pipeline resolveUrl/header/interceptor. */
    protected api_get_blob(url: string, params?: HttpParams, opts?: ApiCallOptions): Promise<Blob> {
        return this.send<Blob>('GET', url, opts, { params, responseType: 'blob' });
    }

    /** Esegue una richiesta POST inviando un body JSON. */
    protected api_post<T>(url: string, body: unknown, opts?: ApiBodyCallOptions): Promise<T> {
        return this.send<T>('POST', url, opts, { body, params: opts?.params });
    }

    /** Esegue una richiesta PUT inviando un body JSON. */
    protected api_put<T>(url: string, body: unknown, opts?: ApiBodyCallOptions): Promise<T> {
        return this.send<T>('PUT', url, opts, { body, params: opts?.params });
    }

    /** Esegue una richiesta DELETE. */
    protected api_delete<T = void>(url: string, params?: HttpParams, opts?: ApiCallOptions): Promise<T> {
        return this.send<T>('DELETE', url, opts, { params });
    }

    /** POST con `FormData` (upload multipart). Non imposta `Content-Type` a mano: Angular/browser lo fa da sé col boundary corretto, impostarlo a mano lo spezzerebbe. */
    protected api_post_form<T>(url: string, formData: FormData, opts?: ApiCallOptions): Promise<T> {
        return this.send<T>('POST', url, opts, { body: formData });
    }

    /** Pipeline comune dei wrapper: fallisce subito in SSR senza backend, poi URL, header e contesto per l'interceptor. */
    private send<T>(
        method: 'GET' | 'POST' | 'PUT' | 'DELETE',
        url: string,
        opts: ApiCallOptions | undefined,
        request: { body?: unknown; params?: HttpParams; responseType?: 'json' | 'blob' },
    ): Promise<T> {
        if (this.ssrBackendUnconfigured) return Promise.reject(new SsrBackendUnconfiguredError());
        const response = firstValueFrom(
            this.http.request(method, this.resolveUrl(url), {
                body: request.body,
                params: request.params,
                headers: this.build_api_Headers(),
                context: this.apiContext(opts),
                responseType: request.responseType ?? 'json',
            }) as Observable<T>
        );
        // Fuori dall'interceptor l'errore resta un HttpErrorResponse: lo si normalizza qui, così il chiamante riceve sempre un ApiError.
        if (opts?.intercept !== false) return response;
        return response.catch((err: unknown) => {
            throw err instanceof HttpErrorResponse ? new ApiError(err.status, extractProblemDetails(err.error)) : err;
        });
    }

    /** Versione reattiva di `api_get` (solo GET): `HttpResourceRef<T | undefined>` con `.value()`/`.isLoading` aggiornati quando cambiano lingua e,
     *  salvo `auth: false`, sessione; lo stream notifiche no. Per componenti sempre attivi (header, footer); per chiamate una-tantum `api_get`,
     *  per mutazioni `api_post`. Guardato da `ssrBackendUnconfigured` sotto: non rimuovere il guard, un eager `inject()` che lo bypassa fa scadere
     *  l'estrazione route in CI. */
    protected api_resource<T>(url: string, params?: HttpParams, opts?: ApiResourceOptions): HttpResourceRef<T | undefined> {
        const auth = opts?.auth ?? true;
        // `undefined` (invece di un url relativo rotto) dice a httpResource "nessuna richiesta":
        // si assesta subito su idle, stesso fail-fast silenzioso degli altri api_* — vedi ssrBackendUnconfigured.
        return httpResource<T>(() => this.ssrBackendUnconfigured ? undefined : ({
            url: this.resolveUrl(url),
            headers: this.buildHeaders(auth),
            ...(params ? { params } : {}),
        }));
    }

    // ─── INFRASTRUTTURA E SICUREZZA ───────────────────────────────────────

    protected build_api_Headers(aggiunte?: { [key: string]: string }): HttpHeaders {
        return this.buildHeaders(true, aggiunte);
    }

    /** Header comuni. Letti dentro la factory di `api_resource`, lingua e (salvo `auth: false`) sessione sono dipendenze reattive. */
    private buildHeaders(auth: boolean, aggiunte?: { [key: string]: string }): HttpHeaders {
        let headers = new HttpHeaders()
            .set('Accept-Language', this.translate.currentLang());

        // Sicurezza: La X-Api-Key viene inclusa solo se siamo in ambiente SSR.
        // Nel browser, l'API Key è gestita dal Reverse Proxy/BFF per non esporla nel codice sorgente.
        if (this.ssrApiKey) {
            headers = headers.set('X-Api-Key', this.ssrApiKey);
        }

        // La sessione viaggia nel cookie HttpOnly, che il browser manda da sé. Letta qui, dentro la factory di `api_resource`,
        // fa ripartire le risorse `auth` a ogni login e logout.
        if (auth) this.sessionState.isLoggedIn();

        // X-Connection-Id: presente solo se lo stream notifiche è connesso (campanellino attivo).
        // Permette agli endpoint di notificare "questa scheda" senza che il connectionId entri nelle
        // loro firme. Assente in SSR e quando le notifiche non sono attive → il backend riceve null.
        // Letto fuori dal tracciamento: un handshake o una riconnessione dello stream non rifà le `api_resource`.
        const connectionId = untracked(() => this.connection.id());
        if (connectionId) {
            headers = headers.set('X-Connection-Id', connectionId);
        }

        // Merge di eventuali header aggiuntivi passati come argomento.
        if (aggiunte) {
            for (const key in aggiunte) {
                headers = headers.set(key, aggiunte[key]);
            }
        }

        return headers;
    }
}

/** Base dell'`ApiService` del progetto: il client HTTP più gli endpoint dell'Engine che servono alle pagine (salute del backend, blob). */
export abstract class BaseApiService extends ApiClient {
    /** Esegue un controllo di base sulla raggiungibilità del servizio. */
    getHealth(): Promise<void> {
        return this.api_get<void>('health');
    }

    // ─── BLOB (controller dei caricamenti del progetto, base EngineBlobController) ───

    /**
     * Recupera un file caricato come oggetto `Blob` (immagini, documenti, ecc.).
     * Utile quando il file deve essere elaborato in memoria (es. anteprima locale, download forzato).
     * Per visualizzare un'immagine direttamente in un `<img>`, preferisci `getBlobUrl()`.
     */
    getBlob(slug: string): Promise<Blob> {
        return this.api_get_blob(ENGINE_API.blob(slug));
    }

    /** URL relativo del blob (`/api/blob/{slug}`) per l'uso diretto in template, senza scaricarlo
     *  in memoria — sempre relativo, anche in SSR: il browser lo raggiunge via proxy, non l'URL
     *  interno. `webopt` (default true) = resize→WebP; `size` è una delle `ALLOWED_WIDTHS`
     *  (ignorato se `webopt` è false), assente o fuori whitelist ricade sulla dimensione
     *  intermedia lato server. */
    getBlobUrl(slug: string, webopt = true, size?: number): string {
        const base = `${this.apiProxyPrefix}/${ENGINE_API.blob(slug)}`;
        if (!webopt) return base;
        return size != null ? `${base}?webopt=true&size=${size}` : `${base}?webopt=true`;
    }

    /**
     * Carica un file e ne restituisce lo slug (poi `getBlob`/`getBlobUrl`). `details` è il DTO che il controller dei caricamenti
     * del progetto chiede insieme al file (`UploadDetails` nel template: `{ description }`), inviato come parte `details` in JSON;
     * assente, il backend lo legge come `{}`. Richiede login (JWT): le scritture del controller sono `[Authorize(Policy = "RequireLogin")]`.
     */
    uploadBlob<TDetails extends object = Record<string, unknown>>(file: File, details?: TDetails): Promise<{ slug: string }> {
        const formData = new FormData();
        formData.append('file', file);
        if (details !== undefined) formData.append('details', JSON.stringify(details));
        return this.api_post_form<{ slug: string }>(ENGINE_API.blobUpload, formData);
    }

    /** Carica più file in sequenza (l'endpoint accetta un file alla volta), ognuno con lo stesso `details`, e ritorna gli slug nello
     *  stesso ordine. Se una richiesta fallisce si ferma lì: gli slug già caricati non vengono ripuliti dal server. */
    async uploadBlobs<TDetails extends object = Record<string, unknown>>(files: File[], details?: TDetails): Promise<string[]> {
        const slugs: string[] = [];
        for (const file of files) {
            const { slug } = await this.uploadBlob(file, details);
            slugs.push(slug);
        }
        return slugs;
    }
}
