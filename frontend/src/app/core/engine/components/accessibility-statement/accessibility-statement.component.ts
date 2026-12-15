import { Component, input } from '@angular/core';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { MarkdownPipe } from '../../pipes/markdown.pipe';
import type { ContenutoNonAccessibile, StatoConformita } from '../../legal/legal-pages';

/** Stato di conformità della Dichiarazione di accessibilità: la frase dello stato dichiarato (conforme, parzialmente conforme, non
 *  conforme alla norma UNI CEI EN 301 549, cioè alle WCAG 2.1 AA) e, se ce ne sono, l'elenco dei contenuti non accessibili noti, ognuno
 *  col motivo, i criteri WCAG non soddisfatti e l'alternativa offerta. */
@Component({
    selector: 'app-accessibility-statement',
    imports: [TranslatePipe, MarkdownPipe],
    template: `
        <h2>{{ 'accStatoTitolo' | translate }}</h2>
        <div [innerHTML]="(statoKey[stato()] | translate) | markdown"></div>
        @if (nonAccessibili().length > 0) {
            <div [innerHTML]="('accCriticita' | translate) | markdown"></div>
            <ul>
                @for (c of nonAccessibili(); track c.descrizioneKey) {
                    <li>
                        <strong>{{ motivoKey[c.motivo] | translate }}:</strong> {{ c.descrizioneKey | translate }}
                        @if (c.criteri?.join(', '); as criteri) {
                            <span class="text-body-secondary">({{ 'accCriteri' | translate }}: {{ criteri }})</span>
                        }
                        @if (c.alternativaKey) {
                            <br><span class="text-body-secondary">{{ 'accAlternativa' | translate }}: {{ c.alternativaKey | translate }}</span>
                        }
                    </li>
                }
            </ul>
        }
    `,
})
export class AccessibilityStatementComponent {
    readonly nonAccessibili = input.required<readonly ContenutoNonAccessibile[]>();
    /** Stato dichiarato nello slot; di serie `parziale`, perché un'autovalutazione non basta a dire che ogni requisito è rispettato. */
    readonly stato = input<StatoConformita>('parziale');

    protected readonly statoKey: Record<StatoConformita, string> = {
        'conforme': 'accConforme',
        'parziale': 'accParziale',
        'non-conforme': 'accNonConforme',
    };

    protected readonly motivoKey: Record<ContenutoNonAccessibile['motivo'], string> = {
        'non-conformita': 'accMotivoNonConformita',
        'onere-sproporzionato': 'accMotivoOnere',
        'fuori-ambito': 'accMotivoFuoriAmbito',
    };
}
