import { Component, Signal, computed, input } from '@angular/core';
import { BaseLinkComponent } from '../base/base-link.component';
import { LinkBadgeComponent } from '../link-badge/link-badge.component';
import { ContactUrl } from '../../utils/contact-url';
import { SOCIAL_MAP, DEFAULT_SOCIAL_CONFIG, brandColors, detectSocialKey, hostnameLabel, socialDisplayName } from './social-networks';

@Component({
    selector: 'app-social-link',
    imports: [LinkBadgeComponent],
    templateUrl: './social-link.component.html',
})
export class SocialLinkComponent extends BaseLinkComponent {
    /** Tipo esplicito (opzionale): se omesso, il social viene dedotto dall'URL (regex sui social noti). */
    readonly type = input<string>('');
    readonly value = input.required<string>();

    /** Chiave social: `type` esplicito o, se omesso, dedotta dall'URL — una lista può avere più
     *  profili dello stesso social (es. due pagine LinkedIn) senza collisioni. Vuota = non noto. */
    readonly socialKey: Signal<string> = computed(() => {
        const explicit = this.type().trim().toLowerCase();
        return explicit || detectSocialKey(this.value());
    });

    readonly socialConfig = computed(() => SOCIAL_MAP[this.socialKey()] ?? DEFAULT_SOCIAL_CONFIG);

    readonly glyph: Signal<string> = computed(() => this.socialConfig().icon);
    private readonly colors = computed(() => brandColors(this.socialKey()));
    readonly color: Signal<string | null> = computed(() => this.colors().color);
    override readonly glyphColor: Signal<string | null> = computed(() => this.colors().fg);
    override readonly glyphMode: Signal<'glyph' | 'disc'> = computed(() => this.colors().mode);
    override readonly glyphImage: Signal<string | null> = computed(() => this.socialConfig().image ?? null);
    readonly content: Signal<string> = computed(() => this.value().trim());

    readonly displayLabel: Signal<string> = computed(() =>
        this.label()?.trim() || socialDisplayName(this.socialKey()) || hostnameLabel(this.value())
    );

    /** URL finale: se `value` è già completo (http/mailto/tel) lo usa com'è, altrimenti lo costruisce
     *  dalla chiave social riusando i builder condivisi. */
    readonly href: Signal<string> = computed(() => {
        const raw = this.value().trim();
        if (!raw) return '';
        if (/^(https?:|mailto:|tel:)/i.test(raw)) return raw;

        switch (this.socialKey()) {
            case 'whatsapp': return ContactUrl.whatsapp(raw);
            case 'telegram': return ContactUrl.telegram(raw);
            case 'email':
            case 'mail':     return ContactUrl.mail(raw);
            case 'phone':
            case 'tel':      return ContactUrl.phone(raw);
            default: {
                const base = this.socialConfig().urlBase;
                return base ? base + raw.replace(/^@/, '') : raw;
            }
        }
    });
}

// Chi importava questi simboli da qui continua a funzionare; la fonte è social-networks.ts.
export { brandColors, detectSocialKey, socialIcon } from './social-networks';
