/** Contesto che server.ts passa a ogni render Angular (`REQUEST_CONTEXT`), letto da app.config.server.ts. */
export interface SsrRequestContext {
    /** Nonce CSP della risposta; assente in sviluppo (`unsafe-inline`). */
    nonce?: string;
    /** IP del visitatore come lo risolve Express con `trust proxy` (`request.ip`): va al backend in `x-forwarded-for`. */
    clientIp?: string;
}
