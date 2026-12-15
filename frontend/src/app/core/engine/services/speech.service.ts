import { inject, Injectable, signal, computed, type Signal } from '@angular/core';
import { TranslateService } from './translate.service';
import { injectIsBrowser } from '../utils/platform';
import { normalizeLangTag } from '../utils/lang-tag';

/** Sintesi vocale del browser (Web Speech API), con la voce della lingua del testo. In SSR non fa niente. */
@Injectable({ providedIn: 'root' })
export class SpeechService {
    private readonly translate = inject(TranslateService);
    private readonly isBrowser = injectIsBrowser();

    private readonly _isSpeaking = signal(false);
    /** Il browser sta leggendo ad alta voce. In sola lettura: lo cambiano `speak`/`stop` e gli eventi della lettura. */
    readonly isSpeaking: Signal<boolean> = this._isSpeaking.asReadonly();

    /** Voci di sistema disponibili: si popolano in modo asincrono (evento `voiceschanged`),
     *  quindi sono un signal e non una lettura una-tantum. Vuoto in SSR. */
    private readonly voices = signal<SpeechSynthesisVoice[]>([]);

    /** Voce di sistema per la lingua corrente — derivata da (lingua × voci disponibili).
     *  È un `computed`: si riaggiorna sia al cambio lingua sia quando le voci finiscono di caricarsi. */
    readonly currentVoice = computed<SpeechSynthesisVoice | null>(
        () => this.findBestVoice(this.translate.currentLang(), this.voices())
    );

    constructor() {
        // La sintesi vocale è disponibile solo nel browser, non in SSR.
        if (this.isBrowser && window.speechSynthesis) {
            const sync = () => this.voices.set(window.speechSynthesis.getVoices());
            sync(); // le voci possono essere già pronte al primo accesso…
            window.speechSynthesis.addEventListener('voiceschanged', sync); // …o arrivare dopo
        }
    }

    /**
     * Legge un testo usando la sintesi vocale.
     * @param text Il testo da convertire in audio.
     * @param options Velocità (rate), tono (pitch) e `lang` (BCP-47, es. `es-ES`) per leggere in
     *   una lingua diversa da quella dell'app — un testo in lingua straniera va letto con la SUA voce.
     */
    speak(text: string, options?: { rate?: number; pitch?: number; lang?: string }): void {
        if (!this.isBrowser || !window.speechSynthesis) return;

        this.stop();   // una lettura alla volta: le frasi non si sovrappongono

        const utterance = new SpeechSynthesisUtterance(text);
        // Lingua dell'app, salvo richiesta esplicita (`lang`): un testo straniero ha la sua voce.
        utterance.lang = options?.lang ?? this.translate.currentLang();
        const voice = this.findBestVoice(utterance.lang, this.voices());
        if (voice) utterance.voice = voice;
        utterance.rate = options?.rate ?? 1;   // 0.1–10
        utterance.pitch = options?.pitch ?? 1; // 0–2
        utterance.onstart = () => this._isSpeaking.set(true);
        utterance.onend = () => this._isSpeaking.set(false);
        utterance.onerror = () => this._isSpeaking.set(false);
        window.speechSynthesis.speak(utterance);
    }

    /** Interrompe immediatamente la sintesi vocale e resetta lo stato. */
    stop(): void {
        if (this.isBrowser && window.speechSynthesis) {
            window.speechSynthesis.cancel();
            this._isSpeaking.set(false);
        }
    }

    /**
     * Voce più adatta alla lingua, tra quelle passate. Funzione **pura** (nessun accesso a `window`):
     * SSR-safe per costruzione — con lista vuota (SSR o voci non ancora caricate) ritorna null.
     * Strategia: match esatto (es. `it-IT`) → prefisso (`it`) → null (il browser usa la voce di default).
     */
    private findBestVoice(lang: string, voices: SpeechSynthesisVoice[]): SpeechSynthesisVoice | null {
        if (!voices.length) return null;
        const base = normalizeLangTag(lang);
        // Alcuni sistemi (Android) scrivono la lingua della voce con `_` (`it_IT`): per Intl non è un tag valido.
        return voices.find(v => v.lang === lang)
            ?? (base ? voices.find(v => normalizeLangTag(v.lang.replace('_', '-')) === base) : undefined)
            ?? null;
    }
}
