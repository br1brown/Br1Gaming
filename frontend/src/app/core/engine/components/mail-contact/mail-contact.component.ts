import { Component, Signal, computed, input } from '@angular/core';
import { BaseContactComponent } from '../base/base-contact.component';
import { LinkBadgeComponent } from '../link-badge/link-badge.component';
import { ContactUrl } from '../../utils/contact-url';

export interface MailContactConfig {
    to: string;
    subject?: string;
    body?: string;
}

@Component({
    selector: 'app-mail-contact',
    imports: [LinkBadgeComponent],
    templateUrl: '../base/base-link.component.html',
})
export class MailContactComponent extends BaseContactComponent {
    readonly config = input.required<MailContactConfig>();

    protected readonly defaultLabelKey: string = 'inviaMailAzione';

    readonly glyph: Signal<string> = computed(() => 'fa-solid fa-envelope');
    readonly color: Signal<string | null> = computed(() => null);
    readonly content: Signal<string> = computed(() => this.config().to.trim());
    readonly href: Signal<string> = computed(() => {
        const { to, subject, body } = this.config();
        return ContactUrl.mail(to, subject, body);
    });
}
