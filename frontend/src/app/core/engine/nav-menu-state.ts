import { Injectable, signal } from '@angular/core';

/** Stato condiviso fra la navbar e i suoi sottomenu annidati (a qualunque profondità): quando la
 *  navbar chiude tutto (Escape, click fuori, navigazione), ogni `NavSubmenuComponent` richiude il
 *  proprio accordion invece di restare "aperto" per la prossima volta. Fornito da `NavbarComponent`. */
@Injectable()
export class NavMenuState {
    private readonly collapseTick = signal(0);
    /** Cambia a ogni richiesta di chiusura: chi lo legge in un `effect` si richiude. */
    readonly collapseAll = this.collapseTick.asReadonly();

    requestCollapse(): void {
        this.collapseTick.update(n => n + 1);
    }

    private readonly closeTick = signal(0);
    /** Cambia a ogni richiesta di chiudere il menu (mobile compreso): la navbar lo legge in un `effect`. */
    readonly closeRequests = this.closeTick.asReadonly();

    /** Chiude il menu della navbar: la chiama chi sta dentro la navbar e ha appena portato altrove (menu utente,
     *  componente del progetto al suo posto), senza un `output` da collegare. */
    requestClose(): void {
        this.closeTick.update(n => n + 1);
    }
}
