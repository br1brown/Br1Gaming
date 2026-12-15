import { Component, computed, input, inject, signal, OnDestroy } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { SpeechService } from '../../services/speech.service';

@Component({
    selector: 'app-speech-action',
    imports: [BusyIconComponent],
    templateUrl: '../base/base-action.component.html',
})
export class SpeechActionComponent extends BaseActionComponent implements OnDestroy {
    private readonly speech = inject(SpeechService);

    protected readonly defaultLabelKey = 'speechPlay';

    /** Funzione che restituisce il testo da leggere (sync o async). */
    readonly action = input.required<() => string | Promise<string>>();

    /** Chiave i18n per la label in stato "in riproduzione". */
    readonly labelStop = input<string>();

    /** Lingua di lettura (BCP-47, es. `es-ES`) quando il testo NON è nella lingua dell'app; assente = lingua corrente. */
    readonly lang = input<string | null>(null);

    /** Bottone che ha avviato l'ultima lettura: il servizio è uno per l'app, lo stato «in lettura» è solo di chi l'ha chiesta.
     *  Si scrive soltanto al click, quindi solo nel browser. */
    private static readonly owner = signal<SpeechActionComponent | null>(null);

    /** Lettura in corso avviata da questo bottone (un altro bottone che parte la interrompe e la fa sua). */
    readonly isSpeaking = computed(() => this.speech.isSpeaking() && SpeechActionComponent.owner() === this);

    protected override readonly pressed = this.isSpeaking;
    protected readonly glyph = computed(() => this.isSpeaking() ? 'fa-solid fa-stop' : 'fa-solid fa-volume-high');

    override readonly displayLabel = computed(() =>
        this.isSpeaking()
            ? this.translate.translate(this.labelStop() ?? 'speechStop')
            : this.translate.translate(this.label() ?? this.defaultLabelKey)
    );

    protected onClick(): void {
        if (this.isSpeaking()) {
            this.speech.stop();
            return;
        }
        void this.run(async () => {
            const text = await this.action()();
            SpeechActionComponent.owner.set(this);
            const lang = this.lang();
            this.speech.speak(text, lang ? { lang } : undefined);
        });
    }

    /** Un bottone che sparisce ferma solo la lettura sua, non quella avviata da un altro. */
    ngOnDestroy(): void {
        if (SpeechActionComponent.owner() !== this) return;
        SpeechActionComponent.owner.set(null);
        this.speech.stop();
    }
}
