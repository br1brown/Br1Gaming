import { Component, computed, input } from '@angular/core';
import { NgComponentOutlet, NgTemplateOutlet } from '@angular/common';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { NavLinkComponent } from '../nav-link/nav-link.component';
import { SocialLinkComponent } from '../social-link/social-link.component';
import { OpeningHoursComponent } from '../opening-hours/opening-hours.component';
import { detectSocialKey, socialDisplayName } from '../social-link/social-networks';
import { FooterGroupChild, footerLeafKey } from '../../shell-nav';
import { injectUniqueId } from '../../services/unique-id.service';
import { ContestoSito } from '../../../../site';
import { BaseLinkComponent } from '../base/base-link.component';

type FooterSocialLeaf = Extract<FooterGroupChild, { kind: 'social' }>;
type FooterCustomLeaf = Extract<FooterGroupChild, { kind: 'custom' }>;

/** Come si rende una voce `custom`: gli input del componente e la classe del contenitore. */
interface CustomRender { inputs: Record<string, unknown>; wrapperClass: string | undefined }

/** Una riga della lista: una voce, o i profili social consecutivi messi in fila (`footer.social: 'fila'`). */
type Riga = { fila: false; voce: FooterGroupChild } | { fila: true; voci: FooterSocialLeaf[] };

/** Gruppo del footer reso ricorsivamente: titolo + lista dei figli — link/pagina, sottogruppo (`level` incrementato,
 *  indentazione crescente), valore `Identity`/testo libero, orari, social, o un componente del progetto (`addCustom`).
 *  Il titolo è un titolo vero (`h2` la colonna, `h3`/`h4` i sottogruppi). Una colonna fatta solo di link è un `<nav>`
 *  col nome del titolo; le altre (dati, contatti, social) restano nel `<footer>`, con il nome sulla lista. Con `colonne`
 *  la lista si divide in colonne interne. */
@Component({
    selector: 'app-footer-nav-group',
    imports: [TranslatePipe, NavLinkComponent, SocialLinkComponent, OpeningHoursComponent, FooterNavGroupComponent, NgComponentOutlet, NgTemplateOutlet],
    templateUrl: './footer-nav-group.component.html',
})
export class FooterNavGroupComponent {
    readonly group = input.required<Extract<FooterGroupChild, { kind: 'group' }>>();
    /** Livello di annidamento: 0 = colonna top-level del footer; aumenta l'indentazione. */
    readonly level = input(0);

    /** Chiave `track` per il template — vedi doc su `footerLeafKey` in shell-nav.ts. */
    readonly footerLeafKey = footerLeafKey;
    /** Id del titolo, uguale in SSR e nel browser: dà il nome al `<nav>` o alla lista. */
    readonly titoloId = injectUniqueId('footer-titolo');

    /** Il gruppo ha un titolo: senza, niente intestazione e niente `<nav>` (sarebbe un landmark senza nome). */
    readonly haTitolo = computed(() => !!this.group().label.trim());
    /** Colonna di navigazione: ogni voce, anche nei sottogruppi, è un link del sito o esterno. Telefono, email e PEC
     *  (componenti di contatto), social e valori ne fanno una colonna di dati. Si decide sulla lista già filtrata dal
     *  login: una voce riservata tolta o aggiunta cambia la colonna con lei. */
    readonly isNav = computed(() => this.level() === 0 && this.haTitolo() && soloLink(this.group()));
    /** Colonne interne del gruppo (`colonne` di `addGroup`), 1 di serie. */
    readonly colonneInterne = computed(() => this.group().colonne ?? 1);

    /** Le voci della lista; in `'fila'` i profili social uno dopo l'altro stanno in una riga sola. */
    readonly righe = computed<Riga[]>(() => {
        const fila = ContestoSito.config.aspetto.footer.social === 'fila';
        const righe: Riga[] = [];
        for (const voce of this.group().children) {
            const ultima = righe.at(-1);
            if (fila && voce.kind === 'social') {
                if (ultima?.fila) ultima.voci.push(voce);
                else righe.push({ fila: true, voci: [voce] });
            } else {
                righe.push({ fila: false, voce });
            }
        }
        return righe;
    });

    /** Le voci `custom` del gruppo, già pronte per il template. Un componente link (i contatti di telefono, email e PEC, che
     *  estendono `BaseLinkComponent`) non ha un box suo: `itemClass` gli arriva come `cssClass`, sul link, invece che sul
     *  contenitore, dove una classe con proprietà di box (margini, bordo) resterebbe senza effetto su un elemento in linea. */
    private readonly customRender = computed(() => {
        const map = new Map<FooterCustomLeaf, CustomRender>();
        for (const voce of this.group().children) {
            if (voce.kind !== 'custom') continue;
            const inputs = voce.inputs ?? {};
            const link = !!voce.itemClass && voce.component.prototype instanceof BaseLinkComponent;
            map.set(voce, link
                ? { inputs: { ...inputs, cssClass: voce.itemClass }, wrapperClass: undefined }
                : { inputs, wrapperClass: voce.itemClass });
        }
        return map;
    });

    /** Come rendere una voce `custom` (vedi `customRender`). */
    customLeaf(voce: FooterCustomLeaf): CustomRender {
        return this.customRender().get(voce) ?? { inputs: voce.inputs ?? {}, wrapperClass: voce.itemClass };
    }

    /** Chiave `track` di una riga. */
    chiaveRiga(riga: Riga): string {
        return riga.fila ? `fila:${riga.voci.map(v => v.url).join('|')}` : footerLeafKey(riga.voce);
    }

    /** Nome accessibile di un'icona in fila: la rete, e il nome del profilo se è un altro («Instagram: Pagina ufficiale»),
     *  così due profili della stessa rete non hanno lo stesso nome. */
    nomeSocial(voce: FooterSocialLeaf): string {
        const rete = socialDisplayName(detectSocialKey(voce.url));
        const nome = voce.label?.trim();
        if (!rete) return nome ?? '';
        return nome && nome.toLowerCase() !== rete.toLowerCase() ? `${rete}: ${nome}` : rete;
    }
}

function soloLink(group: Extract<FooterGroupChild, { kind: 'group' }>): boolean {
    return group.children.every(c => c.kind === 'link' || (c.kind === 'group' && soloLink(c)));
}
