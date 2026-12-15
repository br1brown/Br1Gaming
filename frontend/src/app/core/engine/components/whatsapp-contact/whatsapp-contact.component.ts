import { Component, Signal, computed, effect, input, isDevMode } from '@angular/core';
import { BaseBrandContactComponent } from '../base/base-brand-contact.component';
import { LinkBadgeComponent } from '../link-badge/link-badge.component';
import { ContactUrl, whatsappNumeroValido } from '../../utils/contact-url';

export interface WhatsappContactConfig {
    phone: string;
    text?: string;
}

@Component({
    selector: 'app-whatsapp-contact',
    imports: [LinkBadgeComponent],
    templateUrl: '../base/base-link.component.html',
})
export class WhatsappContactComponent extends BaseBrandContactComponent {
    readonly config = input.required<WhatsappContactConfig>();

    protected readonly defaultLabelKey = 'whatsappAzione';

    readonly glyph: Signal<string> = computed(() => 'fa-brands fa-whatsapp');
    protected readonly brandKey = 'whatsapp';
    readonly content: Signal<string> = computed(() => this.config().phone.trim());
    readonly href: Signal<string> = computed(() => {
        const { phone, text } = this.config();
        return ContactUrl.whatsapp(phone, text);
    });

    constructor() {
        super();
        // Un numero nazionale (senza prefisso del paese) dà un link che WhatsApp rifiuta: in sviluppo lo si dice, come il QR.
        // In un effect e non nel computed dell'href: un avviso è un effetto collaterale, e uno per numero, non per ricalcolo.
        if (isDevMode()) {
            effect(() => {
                const phone = this.config().phone;
                if (!whatsappNumeroValido(phone)) {
                    console.warn(`[app-whatsapp-contact] "${phone}" non è un numero internazionale (+39… o 0039…): wa.me non lo apre.`);
                }
            });
        }
    }
}
