import { Component, computed, effect, inject, input } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { isAvailabilityError, RETRY_QUERY_PARAM } from '../../pages/content.resolver';
import { TranslateService } from '../../services/translate.service';
import { TranslatePipe } from '../../pipes/translate.pipe';
import { PageDirective } from '../../directives/page.directive';
import { ContestoSito } from '../../../../site';
import { injectIsBrowser } from '../../utils/platform';
import { PageMetaService } from '../../services/page-meta.service';
import { isInternalPath } from '../../utils/url-safety';

/**
 * Pagina d'errore di serie per qualsiasi codice HTTP (404, 403, 500, offline…): titolo e testo per codice, «Riprova» dove
 * serve, ritorno alla home e i suggerimenti di `errore.suggerimenti` in `site.ts`. L'aspetto lo dà il ruolo `'error'` del
 * design system; i testi si cambiano ridefinendo `errore{codice}Titolo`/`Descrizione` in `addon.<lang>.json`, che vince su
 * `basic`. Per un markup suo un progetto dichiara in `errore.pagina` un componente qualunque (riceve `errorCode`, nessun
 * `PageType`), di solito una sottoclasse di questa con un template proprio: codice, testi e logica restano questi.
 */
@Component({
    selector: 'app-error',
    imports: [TranslatePipe, PageDirective],
    templateUrl: './error-page.component.html',
    host: { class: 'd-flex align-items-center justify-content-center', style: 'min-height: 60vh;' }
})
export class ErrorPageComponent {
    private readonly translate = inject(TranslateService);
    private readonly pageMeta = inject(PageMetaService);
    private readonly router = inject(Router);
    private readonly isBrowser = injectIsBrowser();
    /** URL interno da ritentare, dal query param messo dal resolver (`availabilityErrorPath`): solo un
     *  path del sito (`isInternalPath`, la stessa regola del ritorno dopo il login), mai un URL esterno — un link costruito a mano
     *  non deve poter far navigare altrove. Assente se la pagina è stata aperta senza. */
    readonly retryUrl: string | null = (() => {
        const raw = inject(ActivatedRoute).snapshot.queryParamMap.get(RETRY_QUERY_PARAM);
        return isInternalPath(raw) ? raw : null;
    })();

    constructor() {
        // Titolo tradotto, noindex, e nessuna og:image, canonical o dato strutturato: né quelli di index.html né
        // quelli della pagina da cui si arriva navigando.
        effect(() => this.pageMeta.setErrorMeta(this.errorInfo()));
    }

    /** Pagina home dal contesto (`slot.home`): il pulsante "torna alla home" compare solo se valorizzata. */
    protected readonly homePage = ContestoSito.config.homePage;

    /** Pagine proposte sotto il messaggio (`errore.suggerimenti`), risolte nella lingua corrente; quelle che non
     *  risolvono (pagina disattivata) spariscono. */
    protected readonly suggerimenti = computed(() => {
        const lang = this.translate.currentLang();
        return ContestoSito.config.errore.suggerimenti.flatMap(type => {
            const info = ContestoSito.getPageInfo(type, lang);
            return info ? [{ type, title: info.title }] : [];
        });
    });

    /** Codice errore HTTP, letto dalla route (param o data) tramite input binding. Predefinito: 404.
     *  `offline` → 0, lo status di una risposta mai arrivata. */
    readonly errorCode = input(404, {
        transform: (v: string | number) => {
            if (v === 'offline') return 0;
            const n = Number(v);
            return isNaN(n) ? 404 : n;
        }
    });

    /** Problema di disponibilità (rete, server del sito, backend) con un URL da ritentare: "Riprova"
     *  è l'azione principale. Senza URL (pagina aperta o ricaricata da sé) non c'è niente da ritentare. */
    readonly canRetry = computed(() => isAvailabilityError(this.errorCode()) && this.retryUrl !== null);

    /** Torna all'URL che stava caricando: rilancia il resolver, che a servizio tornato carica la
     *  pagina, altrimenti riporta qui. */
    riprova(): void {
        if (this.retryUrl) void this.router.navigateByUrl(this.retryUrl);
    }

    private getTranslationKeys(code: number): { titleKey: string; descKey: string } {
        let titleKey = `errore${code}Titolo`;
        let descKey = `errore${code}Descrizione`;

        // Questo switch mappa SOLO gli errori di PAGINA (routing, es. navigazione a route protetta).
        // Gli errori di RISORSA (API che fallisce) li mappa api-error.interceptor.ts con chiavi `risorsaXXX`.
        // Separati apposta: "Pagina non trovata" (Router) vs "Risorsa non trovata" (API).
        switch (code) {
            case 0:
                // Stessa causa vista dal codice (status 0), due situazioni diverse per l'utente:
                // senza rete può risolvere lui; con la rete il problema è dall'altra parte.
                if (this.isBrowser && navigator.onLine === false) {
                    titleKey = 'erroreOfflineTitolo';
                    descKey = 'erroreOfflineDescrizione';
                } else {
                    titleKey = 'erroreIrraggiungibileTitolo';
                    descKey = 'erroreIrraggiungibileDescrizione';
                }
                break;
            case 502:
            case 503:
            case 504:
                // Il sito risponde (siamo qui), il backend dietro no: un solo messaggio per l'utente,
                // che non distingue un gateway da un timeout; il codice resta nel titolo e nell'URL.
                titleKey = 'erroreServizioTitolo';
                descKey = 'erroreServizioDescrizione';
                break;
            // 401/403/404: nessun caso, la coppia `errore{codice}Titolo/Descrizione` di default è già
            // quella giusta. Qui vanno solo i codici che NON seguono quello schema.
        }

        return { titleKey, descKey };
    }

    /** Le chiavi del titolo e del testo per il codice corrente, calcolate una volta per i due testi. */
    private readonly keys = computed(() => this.getTranslationKeys(this.errorCode()));

    readonly errorInfo = computed(() => {
        const code = this.errorCode();
        const { titleKey } = this.keys();
        const info = this.translate.translate(titleKey);
        if (info === titleKey) {
            return this.translate.translate('erroreGenerico') + ' ' + code;
        }
        // Senza rete non c'è un codice HTTP da mostrare: "0" non direbbe niente a nessuno.
        return code === 0 ? info : code + ': ' + info;
    });

    readonly errorMessage = computed(() => {
        const { descKey } = this.keys();
        const desc = this.translate.translate(descKey);
        if (desc === descKey) {
            return this.translate.translate('erroreImprevisto');
        }
        return desc;
    });
}
