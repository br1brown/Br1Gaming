import { isPlatformBrowser } from '@angular/common';
import { PLATFORM_ID, inject } from '@angular/core';

/** `true` nel browser, `false` sul server (SSR). Da chiamare in un injection context, di solito come inizializzatore di un campo:
 *  `private readonly isBrowser = injectIsBrowser();`. */
export function injectIsBrowser(): boolean {
    return isPlatformBrowser(inject(PLATFORM_ID));
}
