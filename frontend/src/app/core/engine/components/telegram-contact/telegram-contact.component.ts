import { Component, Signal, computed, input } from '@angular/core';
import { BaseBrandContactComponent } from '../base/base-brand-contact.component';
import { LinkBadgeComponent } from '../link-badge/link-badge.component';
import { ContactUrl } from '../../utils/contact-url';

@Component({
    selector: 'app-telegram-contact',
    imports: [LinkBadgeComponent],
    templateUrl: '../base/base-link.component.html',
})
export class TelegramContactComponent extends BaseBrandContactComponent {
    /** Username Telegram (con o senza @). */
    readonly handle = input.required<string>();

    protected readonly defaultLabelKey = 'telegramAzione';

    readonly glyph: Signal<string> = computed(() => 'fa-brands fa-telegram');
    protected readonly brandKey = 'telegram';
    readonly content: Signal<string> = computed(() => this.handle().trim());
    readonly href: Signal<string> = computed(() => ContactUrl.telegram(this.handle()));
}
