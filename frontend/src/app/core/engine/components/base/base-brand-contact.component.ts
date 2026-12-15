import { Directive, Signal, computed } from '@angular/core';
import { BaseContactComponent } from './base-contact.component';
import { brandColors } from '../social-link/social-networks';

/** Un canale di contatto coi colori di una rete (WhatsApp, Telegram): pastiglia, glifo e composizione vengono da `brandColors`,
 *  letti una volta, come fa `app-social-link`. Il concreto dichiara `brandKey` al posto di `color`. */
@Directive()
export abstract class BaseBrandContactComponent extends BaseContactComponent {
    /** La rete di cui prendere i colori (una chiave di `SOCIAL_MAP`). */
    protected abstract readonly brandKey: string;

    private readonly brand = computed(() => brandColors(this.brandKey));
    readonly color: Signal<string | null> = computed(() => this.brand().color);
    override readonly glyphColor: Signal<string | null> = computed(() => this.brand().fg);
    override readonly glyphMode: Signal<'glyph' | 'disc'> = computed(() => this.brand().mode);
}
