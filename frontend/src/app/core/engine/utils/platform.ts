import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, afterNextRender, inject, signal, type Signal } from '@angular/core';

/** `true` nel browser, `false` sul server (SSR). Da chiamare in un injection context, di solito come inizializzatore di un campo:
 *  `private readonly isBrowser = injectIsBrowser();`. */
export function injectIsBrowser(): boolean {
    return isPlatformBrowser(inject(PLATFORM_ID));
}

/** `false` sul server e nel browser fino al primo disegno dopo l'idratazione, poi `true`. Per ciò che dipende dallo stato del browser
 *  (sessione, preferenze salvate): mostrarlo prima darebbe un HTML diverso da quello del server. In un injection context. */
export function injectHydrated(): Signal<boolean> {
    const hydrated = signal(false);
    afterNextRender(() => hydrated.set(true));
    return hydrated.asReadonly();
}
