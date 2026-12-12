import { DestroyRef, Injectable, Signal, WritableSignal, computed, inject, signal, DOCUMENT } from '@angular/core';
import { ContestoSito } from '../../../site';
import { tonoFisso } from '../design-system-presets';
import { CookieConsentService } from './cookie-consent.service';
import { injectIsBrowser } from '../utils/platform';
import { getFillTextColor, prefersDarkText, rgbToHex } from '../utils/color';

/** Il tono scelto da chi legge (`tono.sito: 'scelta'`): chiaro, scuro, o quello del dispositivo. */
export type SceltaTono = 'light' | 'dark' | 'auto';


/** Il tono corrente (`data-bs-theme`), la pausa dello smoke e i colori per chi disegna fuori dal CSS (canvas, QR, immagini):
 *  la palette la calcola il build (`color-system.ts`), e qui si legge dal CSS compilato. */
@Injectable({ providedIn: 'root' })
export class AppearanceService {

    private readonly document = inject(DOCUMENT);
    private readonly isBrowser = injectIsBrowser();
    private readonly consent = inject(CookieConsentService);

    /** Il design system accende l'effetto di sfondo animato (`smoke.enable`)? Se `false` non c'è niente da fermare: un controllo di pausa
     *  (una voce nelle impostazioni) non ha senso e non va mostrato. `<app-motion-toggle>` lo sa e non compare da solo. */
    readonly smokeAvailable: boolean = ContestoSito.config.aspetto.smoke.enable;
    private readonly _smokePaused = signal(false);
    /** L'utente ha messo in pausa l'effetto di sfondo (WCAG 2.2.2: un movimento che parte da solo e dura più di 5 secondi si può fermare).
     *  Ricordato sul dispositivo; lo `SmokeEffectComponent` lo ascolta. Non cambia l'HTML, solo l'animazione: nessun effetto sull'idratazione. */
    readonly smokePaused: Signal<boolean> = this._smokePaused.asReadonly();

    /** Ferma o riprende l'effetto di sfondo e ricorda la scelta. Senza smoke acceso non fa niente. */
    setSmokePaused(paused: boolean): void {
        if (!this.smokeAvailable) return;
        this._smokePaused.set(paused);
        this.consent.set('smokePaused', paused);
    }

    /** Colore brand (`colori.brand` del design system). */
    readonly colorTema: Signal<string> = signal(ContestoSito.config.colorTema).asReadonly();
    /** Testo leggibile su `colorTema`: lo stesso di `--tone-tema-color`. */
    readonly colorTemaText: Signal<'#000000' | '#ffffff'> = signal(getFillTextColor(ContestoSito.config.colorTema)).asReadonly();
    /** Primary come fill (`--bs-primary`) nel tono delle immagini generate. In SSR il brand. */
    readonly colorPrimary: Signal<string> = computed(() => this.coloreArtefatti('--bs-primary'));
    /** Testo leggibile su `colorPrimary`: lo stesso di `--tone-primary-color`. */
    readonly colorPrimaryText: Signal<'#000000' | '#ffffff'> = computed(() => getFillTextColor(this.colorPrimary()));
    /** Secondario come fill (`--bs-secondary`) nel tono delle immagini generate. In SSR il brand. */
    readonly colorSecondary: Signal<string> = computed(() => this.coloreArtefatti('--bs-secondary'));
    /** Testo leggibile su `colorSecondary`: lo stesso di `--tone-secondary-color`. */
    readonly colorSecondaryText: Signal<'#000000' | '#ffffff'> = computed(() => getFillTextColor(this.colorSecondary()));
    /** Tono del pannello contenuti (`.content-panel`), indipendente dal tono di navbar/footer/sfondo: da `tono.pannello` del design system, `null` se `'auto'` (segue l'ambiente). Riflesso come `data-bs-theme` sul pannello. */
    readonly panelTone: 'light' | 'dark' | null =
        ContestoSito.config.aspetto.tono.pannello === 'auto' ? null : ContestoSito.config.aspetto.tono.pannello;

    // `tono.sito` 'light' o 'dark' del design system: sito intero fissato su un tono, mai riletto dall'OS.
    private readonly _forcedThemeTone = tonoFisso(ContestoSito.config.aspetto.tono.sito);
    // SSR: tono forzato o naturale del brand (prefers-color-scheme non disponibile). Nel browser lo
    // corregge subito il costruttore, come già fa theme-init.js prima del primo paint.
    private readonly _themeTone: WritableSignal<'light' | 'dark'> = signal(this._forcedThemeTone ?? (prefersDarkText(ContestoSito.config.colorTema) ? 'light' : 'dark'));
    /** Il tono mostrato: quello scelto da chi legge (`sceltaTono`), o quello del dispositivo (`prefers-color-scheme`, segue i
     *  suoi cambi senza ricaricare), o quello forzato dal design system. Riflesso come `data-bs-theme` su `<html>`. */
    readonly themeTone: Signal<'light' | 'dark'> = this._themeTone.asReadonly();

    /** Chi legge può scegliere il tono (`tono.sito: 'scelta'` del design system): la navbar mostra il selettore. */
    readonly sceltaTonoDisponibile: boolean = ContestoSito.config.aspetto.tono.sito === 'scelta';
    private readonly _sceltaTono = signal<SceltaTono>('auto');
    /** La scelta di chi legge: `'light'`, `'dark'` o `'auto'` (quello del dispositivo, anche senza `tono.sito: 'scelta'`). In SSR sempre `'auto'`. */
    readonly sceltaTono: Signal<SceltaTono> = this._sceltaTono.asReadonly();
    /** Il tono del dispositivo, ultimo letto; `null` in SSR e con un tono forzato. */
    private deviceDark: boolean | null = null;

    constructor() {
        if (this.isBrowser && this.smokeAvailable) this._smokePaused.set(this.consent.get('smokePaused') === true);
        if (!this.isBrowser || this._forcedThemeTone) return;
        if (this.sceltaTonoDisponibile) {
            const salvata = this.consent.get('tonoScelto');
            if (salvata === 'light' || salvata === 'dark') this._sceltaTono.set(salvata);
        }
        const query = window.matchMedia('(prefers-color-scheme: dark)');
        this.deviceDark = query.matches;
        this.applyTone();
        const onChange = (e: MediaQueryListEvent): void => {
            this.deviceDark = e.matches;
            this.applyTone();
        };
        query.addEventListener('change', onChange);
        inject(DestroyRef).onDestroy(() => query.removeEventListener('change', onChange));
    }

    /** Cambia il tono scelto da chi legge e lo ricorda sul dispositivo (`'auto'` dimentica la scelta). Senza `tono.sito: 'scelta'` non fa niente. */
    setSceltaTono(scelta: SceltaTono): void {
        if (!this.sceltaTonoDisponibile || !this.isBrowser) return;
        this._sceltaTono.set(scelta);
        if (scelta === 'auto') this.consent.remove('tonoScelto');
        else this.consent.set('tonoScelto', scelta);
        this.applyTone();
    }

    /** Il tono da mostrare (scelta, poi dispositivo) su `<html>` e nel colore della barra del browser. */
    private applyTone(): void {
        const scelta = this._sceltaTono();
        const tone = scelta !== 'auto' ? scelta : this.deviceDark ? 'dark' : 'light';
        this._themeTone.set(tone);
        // Il CSS del tema è compilato per [data-bs-theme]: l'attributo è l'unico interruttore.
        this.document.documentElement.setAttribute('data-bs-theme', tone);
        if (!this.sceltaTonoDisponibile) return;
        // <meta name="theme-color">: i due meta per media (app.config.server.ts, il fondo di ogni tono) seguono il dispositivo;
        // con una scelta, la barra del browser prende il fondo del tono scelto, qualunque sia il dispositivo.
        const metas = Array.from(this.document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"][media]'));
        const fondo = (t: 'light' | 'dark'): string | undefined => metas.find(m => (m.getAttribute('media') ?? '').includes(t))?.dataset['fondo'];
        for (const meta of metas) meta.dataset['fondo'] ??= meta.getAttribute('content') ?? '';
        for (const meta of metas) {
            const toneOfMeta = scelta !== 'auto' ? scelta : (meta.getAttribute('media') ?? '').includes('dark') ? 'dark' : 'light';
            const content = fondo(toneOfMeta);
            if (content) meta.setAttribute('content', content);
        }
    }

    /** Il tono delle immagini generate (canvas, QR): quello fisso del sito, altrimenti il chiaro. Un'immagine scaricata non
     *  cambia con il tono di chi la guarda. */
    private readonly tonoArtefatti: 'light' | 'dark' = this._forcedThemeTone ?? 'light';

    /** Un colore del tema compilato, letto nel tono delle immagini generate; in SSR, o se la variabile non c'è, il brand.
     *  Il browser lo risolve come `color` della sonda, quindi sempre `rgb(…)`, in qualunque forma il CSS lo scriva. */
    private coloreArtefatti(variabile: string): string {
        const brand = ContestoSito.config.colorTema;
        if (!this.isBrowser) return brand;
        const sonda = this.document.createElement('span');
        sonda.hidden = true;
        sonda.setAttribute('data-bs-theme', this.tonoArtefatti);
        sonda.style.color = `var(${variabile}, transparent)`;
        this.document.body.appendChild(sonda);
        const rgb = /^rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)$/.exec(getComputedStyle(sonda).color);
        sonda.remove();
        if (!rgb || (rgb[4] !== undefined && Number(rgb[4]) < 1)) return brand;
        return rgbToHex(Number(rgb[1]), Number(rgb[2]), Number(rgb[3]));
    }
}
