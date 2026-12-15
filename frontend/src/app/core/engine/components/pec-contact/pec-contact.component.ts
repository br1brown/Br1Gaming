import { Component, Signal, computed } from '@angular/core';
import { LinkBadgeComponent } from '../link-badge/link-badge.component';
import { MailContactComponent } from '../mail-contact/mail-contact.component';

/** Come `app-mail-contact` (stesso `config`, stesso `mailto:`), con il testo e il glifo della PEC. */
@Component({
    selector: 'app-pec-contact',
    imports: [LinkBadgeComponent],
    templateUrl: '../base/base-link.component.html',
})
export class PecContactComponent extends MailContactComponent {
    protected override readonly defaultLabelKey: string = 'inviaPecAzione';
    override readonly glyph: Signal<string> = computed(() => 'fa-solid fa-envelope-circle-check');
}
