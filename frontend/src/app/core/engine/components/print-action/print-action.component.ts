import { Component } from '@angular/core';
import { BaseActionComponent } from '../base/base-action.component';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { injectIsBrowser } from '../../utils/platform';

@Component({
    selector: 'app-print-action',
    imports: [BusyIconComponent],
    templateUrl: './print-action.component.html',
})
export class PrintActionComponent extends BaseActionComponent {
    private readonly isBrowser = injectIsBrowser();

    protected readonly defaultLabelKey = 'stampaAzione';

    protected onClick(): void {
        if (this.isBrowser) window.print();
    }
}
