import { computed, inject, signal, type Signal } from '@angular/core';
import { ContestoSito } from '../../../../site';
import { toKebabCaseLabel } from '../../design-system-presets';
import { ShellNavService } from '../../services/shell-nav.service';
import { TranslateService } from '../../services/translate.service';

const marchio = ContestoSito.config.aspetto.navbar.marchio;

/** Il marchio come lo dichiara il design system (`navbar.marchio`), prima che un ruolo lo cambi: c'è se icona o nome sono accesi. */
export const BRAND_DECLARED = marchio.icona || marchio.nome;

/** Lo stato del marchio (icona, nome, link alla home) condiviso da navbar e footer: le stesse regole in un posto solo. */
export interface BrandState {
    readonly appName: string;
    /** Percorso della home (`slot.home`) nella lingua corrente; `null` senza home: il marchio non è un link. */
    readonly homePath: Signal<string | null>;
    /** La classe del font del nome (`navbar.marchio.font`, una chiave di `font.aggiuntivi`), o `''`. */
    readonly nameClass: string;
    /** L'icona da disegnare (chiave di mapping.json o GUID blob), o `null`: spenta, o non si è caricata. */
    readonly icon: Signal<string | null>;
    /** Il nome si vede se il marchio lo mostra o se manca l'icona; altrimenti resta per gli screen reader (`visually-hidden`). */
    readonly nameVisible: Signal<boolean>;
    /** Il marchio esiste: icona o nome accesi. Spenti entrambi sparisce l'oggetto intero, link alla home compreso. */
    readonly visible: Signal<boolean>;
    /** Da collegare all'`(error)` dell'`<img>`: l'icona che non si carica (404) si toglie, e il nome torna visibile. */
    onIconError(): void;
}

/** Il marchio del sito, con icona e nome accesi come dice il chiamante (di serie: il design system; la navbar li riceve dal ruolo
 *  della rotta). In un injection context. */
export function injectBrand(opts: { icona?: Signal<boolean>; nome?: Signal<boolean> } = {}): BrandState {
    const shellNav = inject(ShellNavService);
    const translate = inject(TranslateService);
    const icona = opts.icona ?? signal(marchio.icona);
    const nome = opts.nome ?? signal(marchio.nome);

    /** Legato all'id dell'icona che non si è caricata: un'icona nuova riprova. */
    const failed = signal<string | null>(null);
    const asset = computed(() => icona() ? shellNav.brandIcon() : null);
    const icon = computed(() => {
        const a = asset();
        return a && failed() !== a ? a : null;
    });
    const homePage = ContestoSito.config.homePage;
    return {
        appName: ContestoSito.config.appName,
        homePath: computed(() => homePage != null ? ContestoSito.getPath(homePage, translate.currentLang()) : null),
        nameClass: marchio.font ? `font-${toKebabCaseLabel(marchio.font)}` : '',
        icon,
        nameVisible: computed(() => nome() || !icon()),
        visible: computed(() => icona() || nome()),
        onIconError: () => {
            const a = asset();
            if (a) failed.set(a);
        },
    };
}
