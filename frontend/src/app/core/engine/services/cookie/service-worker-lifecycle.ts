/** Registrazione e rimozione del Service Worker, comandate dal consenso `TechnicalOptional` (vedi `CookieConsentService`).
 *  Funzioni senza stato e idempotenti, browser-only: fuori dal browser, o senza supporto, non fanno niente. */

/** Registra `script` sullo scope `/`, se non c'è già una registrazione. */
export function registerServiceWorker(script: string): void {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistration()
        .then(existing => existing ? undefined : navigator.serviceWorker.register(script, { scope: '/' }))
        .catch(() => { });
}

/** De-registra ogni Service Worker del sito e svuota la Cache Storage: un SW registrato in passato (consenso poi revocato, PWA
 *  spenta) altrimenti continuerebbe a servire una copia obsoleta del sito. */
export function unregisterServiceWorkers(): void {
    if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return;
    navigator.serviceWorker.getRegistrations()
        .then(regs => regs.forEach(r => r.unregister().catch(() => { })))
        .catch(() => { });
    if (typeof caches !== 'undefined') {
        caches.keys()
            .then(keys => keys.forEach(k => caches.delete(k).catch(() => { })))
            .catch(() => { });
    }
}
