import {
    Component,
    inject,
    signal,
    computed,
    effect,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MarkdownPipe } from '../../core/engine/pipes/markdown.pipe';
import { ShareResult, ShareService, shareResultNotice } from '../../core/engine/services/share.service';
import { AppearanceService } from '../../core/engine/services/appearance.service';
import { QrConfig } from '../../core/engine/services/qr-code.service';
import { AuthService } from '../../core/services/auth.service';

import { TranslatePipe } from '../../core/engine/pipes/translate.pipe';
import { ContextMenuOption } from '../../core/engine/components/context-menu/context-menu.models';
import { ContextMenuDirective } from '../../core/engine/directives/context-menu.directive';
import { QrRenderDirective } from '../../core/engine/directives/qr-render.directive';
import { ImgRenderDirective, ImgRenderConfig } from '../../core/engine/directives/img-render.directive';
import { AssetDirective } from '../../core/engine/directives/asset.directive';
import { LightboxDirective } from '../../core/engine/directives/lightbox.directive';
import { PageBaseComponent } from '../../core/engine/pages/page-base.component';
import { ContestoSito } from '../../site';
import { ALLOWED_WIDTHS, type AssetWidth } from '../../core/engine/asset-config';
import { CopyActionComponent } from '../../core/engine/components/copy-action/copy-action.component';
import { SpeechActionComponent } from '../../core/engine/components/speech-action/speech-action.component';
import { DownloadActionComponent } from '../../core/engine/components/download-action/download-action.component';
import { ShareActionComponent } from '../../core/engine/components/share-action/share-action.component';
import { PrintActionComponent } from '../../core/engine/components/print-action/print-action.component';
import { PdfActionComponent, PdfActionConfig } from '../../core/engine/components/pdf-action/pdf-action.component';
import { MailContactComponent, MailContactConfig } from '../../core/engine/components/mail-contact/mail-contact.component';
import { PhoneContactComponent } from '../../core/engine/components/phone-contact/phone-contact.component';
import { WhatsappContactComponent, WhatsappContactConfig } from '../../core/engine/components/whatsapp-contact/whatsapp-contact.component';
import { TelegramContactComponent } from '../../core/engine/components/telegram-contact/telegram-contact.component';
import { SocialLinkComponent } from '../../core/engine/components/social-link/social-link.component';
import { UploadFormComponent } from '../../core/engine/components/upload-form/upload-form.component';
import { MarkdownEditorComponent } from '../../core/engine/components/markdown-editor/markdown-editor.component';
import { ImgFallbackDirective } from '../../core/engine/directives/img-fallback.directive';
import { EmptyStateComponent } from '../../core/engine/components/empty-state/empty-state.component';
import { BusyIconComponent } from '../../core/engine/components/busy-icon/busy-icon.component';
import { LikeActionComponent } from '../../core/engine/components/like-action/like-action.component';
import { FavoriteActionComponent } from '../../core/engine/components/favorite-action/favorite-action.component';
import { ActionMenuComponent } from '../../core/engine/components/action-menu/action-menu.component';
import { PagedItemsDirective, PagedListComponent, type PageRequest, type PageResult } from '../../core/engine/components/paged-list/paged-list.component';
import { parseLooseCoordinate, parseLooseDecimal, parseLooseInteger } from '../../core/engine/utils/input-parsers';

/**
 * "Che faccio" (`/che-faccio`, `/en/what-i-do`): la vetrina completa delle funzionalità
 * dell'Engine — laboratorio markdown, builder immagini, QR, action components, contatti,
 * notifiche, tema/i18n/API/asset. Path diverso per lingua (non solo prefissato) — vedi `app.pages.ts`.
 */
@Component({
    selector: 'app-che-faccio',
    imports: [
        TranslatePipe,
        FormsModule,
        MarkdownEditorComponent,
        ContextMenuDirective,
        QrRenderDirective,
        ImgRenderDirective,
        AssetDirective,
        LightboxDirective,
        CopyActionComponent,
        SpeechActionComponent,
        DownloadActionComponent,
        ShareActionComponent,
        PrintActionComponent,
        PdfActionComponent,
        MailContactComponent,
        PhoneContactComponent,
        WhatsappContactComponent,
        TelegramContactComponent,
        SocialLinkComponent,
        UploadFormComponent,
        ImgFallbackDirective,
        EmptyStateComponent,
        BusyIconComponent,
        LikeActionComponent,
        FavoriteActionComponent,
        ActionMenuComponent,
        PagedListComponent,
        PagedItemsDirective,
    ],
    templateUrl: './che-faccio.component.html',
})
export class CheFaccioComponent extends PageBaseComponent<void> {
    readonly theme = inject(AppearanceService);
    readonly share = inject(ShareService);
    readonly appName = ContestoSito.config.appName;
    readonly auth = inject(AuthService);

    /** Canvas raw emesso dalla [appImgRender] directive: serve a download/share. */
    readonly imgCanvas = signal<HTMLCanvasElement | null>(null);
    /** Stesso canvas, come Blob: [appLightbox] vuole un Blob, non un canvas. */
    readonly imgBlob = signal<Blob | null>(null);

    constructor() {
        super();
        effect(() => {
            const canvas = this.imgCanvas();
            if (!canvas) { this.imgBlob.set(null); return; }
            canvas.toBlob(blob => this.imgBlob.set(blob), 'image/png');
        });
    }

    readonly getMarkdownHtml = () => this.markdownHtml;
    /** Testo della demo delle azioni, nella lingua corrente. */
    readonly demoActionText = computed(() => {
        this.translate.currentLang();
        return this.translate.translate('actionDemoText');
    });
    readonly getDemoText = () => this.demoActionText();
    readonly getDemoBlob = () => new Blob([this.demoActionText()], { type: 'text/plain' });

    readonly demoPdfOpen: PdfActionConfig = { url: '/demo.pdf', openInTab: true };
    readonly demoPdfDownload: PdfActionConfig = { url: '/demo.pdf', openInTab: false };

    // --- Contatti ---
    readonly demoMail: MailContactConfig = { to: 'info@esempio.it', subject: 'Contatto dal sito', body: 'Salve,\n\n' };
    readonly demoPhone = '+39 02 1234567';
    readonly demoWhatsapp: WhatsappContactConfig = { phone: '+39 340 1234567', text: 'Ciao! Vi scrivo dal sito.' };
    readonly demoTelegram = 'telegram';

    // --- Navigazione (handle nudi risolti in URL completo dal componente) ---
    readonly demoSocials = [
        { type: 'github', value: 'angular' },
        { type: 'instagram', value: 'nasa' },
        { type: 'linkedin', value: 'microsoft' },
        { type: 'youtube', value: 'google' },
    ] as const;

    // --- Laboratorio Markdown ---
    markdownInput = '';
    markdownPreview = '';
    markdownHtml = '';
    autoPreview = true;

    // --- Demo immagini ---
    imgText = 'Hello World';
    imgFontSize = 60;

    /** Config corrente del builder: aggiornata da ngModelChange e letta dalla
     *  directive [appImgRender] sull'<img> di anteprima. */
    readonly imgConfig = signal<ImgRenderConfig>(this.buildImgConfig());

    // --- QR Code playground ---
    qrType: QrConfig['type'] = 'text';
    qrText = 'https://example.com';
    qrPhone = '';
    qrWhatsappText = '';
    qrEmail = '';
    qrEmailSubject = '';
    qrEmailBody = '';
    qrSsid = '';
    qrWifiPassword = '';
    qrWifiEncryption: 'WPA' | 'WEP' | 'nopass' = 'WPA';
    qrIban = '';
    qrBeneficiaryName = '';
    qrAmount = 10;
    qrRemittance = '';

    /** Config corrente del QR: settata da `generateQr()`. La directive
     *  [appQrContent] sull'<img> reagisce a questa signal e emette blob/error. */
    readonly qrConfig = signal<QrConfig | null>(null);
    readonly qrBlob = signal<Blob | null>(null);
    readonly qrError = signal<string | null>(null);

    // --- Sistema & API ---
    // <DEMO_BLOCK_START>
    socialFilter = '';
    readonly socialResult = signal('');
    /** Chiamata in corso (bottone occupato) e risposta vuota (stato vuoto al posto del JSON). */
    readonly socialLoading = signal(false);
    readonly socialEmpty = signal(false);
    // <DEMO_BLOCK_END>

    // --- Upload (ApiService.uploadBlob/.uploadBlobs) ---
    /** Nome originale + slug restituito: `uploadBlobs` mantiene l'ordine di `files`, qui si
     *  affianca il nome per rendere visibile la corrispondenza file→GUID nella demo. */
    readonly uploadedItems = signal<{ name: string; slug: string }[]>([]);
    readonly uploadLoading = signal(false);
    readonly uploadError = signal<string | null>(null);

    // --- Risoluzione asset + playground resize ---
    assetId = 'img4k';
    /** Asset effettivamente applicato dopo click su Originale/Resize. La directive
     *  [appAsset] sull'<img> si attiva solo quando questa signal e' valorizzata. */
    readonly appliedAssetId = signal<string | null>(null);
    readonly assetResizeWidth = signal<AssetWidth | null>(null);
    readonly assetWidths = ALLOWED_WIDTHS;

    // --- Context menu per immagini generate ---
    readonly imgContextMenuOptions = computed<ContextMenuOption[]>(() => [
        {
            label: this.translate.translate('scaricaAzione'),
            icon: 'fa-solid fa-download',
            action: () => this.downloadImgDemo()
        },
        {
            label: this.translate.translate('condividiAzione'),
            icon: 'fa-solid fa-share-nodes',
            action: () => this.shareImgDemo()
        }
    ]);

    readonly qrContextMenuOptions = computed<ContextMenuOption[]>(() => {
        const blob = this.qrBlob();
        return blob ? [
            {
                label: this.translate.translate('scaricaAzione'),
                icon: 'fa-solid fa-download',
                action: () => void this.share.downloadBlob(blob, 'qrcode.png')
            },
            {
                label: this.translate.translate('condividiAzione'),
                icon: 'fa-solid fa-share-nodes',
                action: () => void this.share.shareBlob(blob, 'qrcode.png', 'QR Code').then(r => this.notifyShare(r))
            }
        ] : [];
    });

    // --- Demo modali ---
    readonly modalResult = signal('');

    // --- Snippet di codice per la colonna destra di ogni sezione ---
    readonly snippets = {
        markdown:
`<!-- Editor: barra, colori e anteprima dalla stessa pipeline -->
<app-markdown-editor [(ngModel)]="content" />

<!-- Pipe nel template -->
<div [innerHTML]="content | markdown"></div>

<!-- Import nel componente -->
imports: [MarkdownEditorComponent, FormsModule, MarkdownPipe]`,

        imgRender:
`// Config
config: ImgRenderConfig = {
  text: 'Testo',
  fontSize: 60,
  renderMode: 'wrap', // 'wrap'|'fit'|'single'
};

// Template
// Nota: $event negli output Angular non è un DOM event
// (come in un click), ma il valore emesso direttamente
// dalla directive — qui HTMLCanvasElement|null.
// Ometti (canvasChange) se non ti serve il canvas raw.
<img [appImgRender]="config"
     (canvasChange)="canvas.set($event)"
     alt="Immagine generata">`,

        qrCode:
`// Config (type: text|whatsapp|email|wifi|sepa)
config: QrConfig = {
  type: 'text',
  content: 'https://example.com',
};

// Template
// Nota: $event negli output Angular non è un DOM event
// (come in un click), ma il valore emesso direttamente
// dalla directive — qui Blob|null o string|null.
// Entrambi gli output sono opzionali: omettili se non
// hai bisogno di download/condivisione o messaggi errore.
<img [appQrContent]="config"
     (blobChange)="blob.set($event)"
     (errorChange)="err.set($event)"
     alt="QR Code">`,

        speech:
`speech = inject(SpeechService);

// Parla / ferma
speech.speak('Ciao!');
speech.stop();

// Signals
speech.isSpeaking()   // boolean
speech.currentVoice() // SpeechSynthesisVoice`,

        notify:
`notify = inject(NotificationService);

// Toast
notify.toast('Salvato', 'success');

// Alert
await notify.success('Completato');

// Conferma
const ok = await notify.confirm(
  'Titolo', 'Sei sicuro?'
);

// Scelta a 3 vie ('confirm'|'deny'|'cancel')
const c = await notify.choose(
  'Modifiche', 'Salvare?'
);

// Lavoro async: spinner → toast esito
await notify.promise(api.save(), {
  loading: 'Salvo…', success: 'Salvato'
});

// Prompt
const val = await notify.prompt(
  'Titolo', 'Campo', 'OK', 'Annulla'
);`,

        theme:
`/* Token CSS — sempre da variabile */
background: var(--tone-surface-bg);
color:       var(--bs-body-color);
border: 1px solid var(--bs-border-color);

/* Colore brand (WCAG AA garantito) */
background: var(--bs-primary);
color:       var(--tone-primary-color);

/* Focus ring (WCAG 2.4.7) */
outline: var(--bs-focus-ring-width)
         solid var(--tone-focus-color);

/* Trappole Bootstrap — la utility "giusta sulla carta"
   non è quella WCAG-safe: */

/* ✗ .text-secondary = accent brand (badge/bottoni) */
/* ✓ testo attenuato: */
<p class="text-body-secondary">…</p>

/* ✗ .form-floating > label: opacity 0.65 fissa,
      può scendere sotto AA su brand scuri */
/* ✓ già corretto dall'Engine — nessuna azione */

/* Colori, tono, superfici: dal design system, mai
   negli SCSS dell'Engine (site.ts → shell.designSystem) */
export const mio = extendDesignSystem(muroDesignSystem, {
  colori: {
    brand: '#5c1a2b',
    palette: { oro: '#d4af37' }, // → .btn-oro, .alert-oro…
  },
});`,

        i18n:
`// Template
{{ 'chiave' | translate }}
[attr.aria-label]="'chiave' | translate"
{{ 'msg' | translate : arg1 }}

// TypeScript
translate = inject(TranslateService);
translate.translate('chiave');
translate.currentLang() // Signal<string>

// File: src/assets/i18n/
//   basic.it.json  /  basic.en.json
//   addon.it.json  /  addon.en.json`,

        api:
`// 1. core/services/api.service.ts
getItems(): Promise<Item[]> {
  return this.api_get<Item[]>('items');
}

// 2. pages/app.pages.ts — il contenuto lo carica la rotta
{ path: 'elenco', pageType: AppPages.Elenco, title: 'elenco',
  component: () => import('./elenco/elenco.component')
    .then(m => m.ElencoComponent),
  contentLoader: withApi(async (ctx, api) =>
    ({ content: await api.getItems() })) },

// 3. Componente: PageBaseComponent<Item[]>
pageContent() // Signal<Item[] | null>

// 4. Chiamata extra, dal componente
const altri = await this.api.getItems();`,

        asset:
`<!-- Originale -->
<img [appAsset]="'nomeAsset'" alt="Foto">

<!-- Ridimensionato (WebP) -->
<img [appAsset]="'nomeAsset'"
     [appAssetWidth]="480"
     alt="Foto">

<!-- URL da TypeScript -->
asset.getUrl('nomeAsset', 480)
// → /assets/.../nomeAsset_480.webp

<!-- Lightbox: click/Invio apre l'immagine a
     tutto schermo (CDK Overlay), solo su <img> -->
<img [appAsset]="'nomeAsset'" [appAssetLightbox]="true">

<!-- Href per link/download -->
<a [appAssetHref]="'documento'">
  Scarica PDF
</a>`,

        upload:
`<!-- Template: componente Engine, dumb -->
<app-upload-form
  [multiple]="true"
  [accept]="['image/*']"
  [maxSize]="10 * 1024 * 1024"
  [isLoading]="uploadLoading()"
  [externalError]="uploadError()"
  (filesConfirmed)="onFilesConfirmed($event)" />

// Componente: l'upload vero lo fa ApiService
async onFilesConfirmed(files: File[]) {
  this.uploadLoading.set(true);
  try {
    const slugs = await this.api.uploadBlobs(files);
    // slugs: string[] nello stesso ordine di files
  } finally {
    this.uploadLoading.set(false);
  }
}

<!-- Render: URL relativo, cache eterna (slug = GUID) -->
<img [src]="api.getBlobUrl(slug)" alt="…">`,

        toggles:
`// ── INTERRUTTORI A ICONA ──
// Permanente (di serie): lo stato è tuo
<app-like-action [action]="registra"
                 [liked]="piace()" />
// Interruttore: si accende e si spegne;
// action(prossimo) → false = rifiuta
<app-favorite-action [toggle]="true"
  [favorite]="salvato()" [action]="alterna" />
<app-favorite-action [toggle]="true"
  icon="fa-solid fa-bookmark" tone="primary"
  [action]="alterna" />

// ── MENU «⋮» A CLICK ──
<app-action-menu [options]="voci"
                 label="Azioni su X" />

// ── LISTA A PAGINE ──
carica = async ({ page, pageSize }) =>
  ({ items: [...], total: 23 });
<app-paged-list [load]="carica" [pageSize]="5">
  <ng-template [appPagedItems]="carica" let-items>
    @for (r of items; track r.id) { … }
  </ng-template>
</app-paged-list>

// ── NUMERI SCRITTI A MANO ──
parseLooseDecimal('1.200,50 €')  // 1200.5
parseLooseInteger('circa 40')    // 40
parseLooseCoordinate('3.2 W')    // -3.2`,

        actionComponents:
`// ── AZIONI (bottone + servizio) ──
// Funzione che PRODUCE il dato: il
// componente fa il resto (servizio,
// loading, errori), tu non inietti nulla.
getText = () => this.myText();
getBlob = () => new Blob([this.myText()]);

<app-copy-action [action]="getText" />
<app-share-action [action]="getText" />
<app-speech-action [action]="getText"
                   labelStop="speechPlaying" />
<app-download-action [action]="getBlob"
                     filename="file.txt" />
<app-print-action />

// PDF: apre in scheda oppure forza il
// download (fetch→blob, anche cross-origin)
pdf = { url: '/doc.pdf', openInTab: false };
<app-pdf-action [config]="pdf" />

// ── CONTATTI (link a canale dedicato) ──
mail = { to: 'info@...', subject: '...' };
<app-mail-contact [config]="mail" />
<app-phone-contact number="+39..." />
wa = { phone: '+39...', text: 'Ciao' };
<app-whatsapp-contact [config]="wa" />
<app-telegram-contact handle="utente" />
// override opzionale (es. apri una modale):
<app-mail-contact [config]="mail"
                  [action]="openMailModal" />

// ── NAVIGAZIONE (social e link) ──
// handle nudo → URL profilo completo
<app-social-link type="github"
                 value="angular" />

// Comune ai link: [showLabel]="etichetta",
// [showValue]="dato", entrambe="Etichetta: dato"
// (es. "PEC: xxx@pec.it"). + [fullWidth]`,
    } as const;

    // ==================== Laboratorio Markdown ====================

    onMarkdownChange(): void {
        if (this.autoPreview && this.markdownInput.trim()) {
            this.renderMarkdown();
        }
    }

    renderMarkdown(): void {
        const html = MarkdownPipe.render(this.markdownInput);
        this.markdownHtml = html;
        this.markdownPreview = html;
    }

    setPreset(type: 'base' | 'table'): void {
        if (type === 'base') {
            this.markdownInput =
                '# Titolo\n\n**Grassetto** e *corsivo*\n\n- Lista 1\n- Lista 2\n\n[Link](https://example.com)\n\n`codice inline`';
        } else {
            this.markdownInput =
                '| Feature | State |\n|---------|-------|\n| Markdown | OK |\n| Tables | OK |\n| Code | OK |';
        }
        this.onMarkdownChange();
    }

    // ==================== Demo immagini ====================

    /** Riemette `imgConfig`: la directive [appImgRender] vede il signal cambiare
     *  e rigenera il canvas. Chiamato da ngModelChange / range input. */
    onImageInputChange(): void {
        this.imgConfig.set(this.buildImgConfig());
    }

    resetImgDemo(): void {
        this.imgText = 'Hello World';
        this.imgFontSize = 60;
        this.onImageInputChange();
    }

    private buildImgConfig(): ImgRenderConfig {
        return {
            text: this.imgText || 'Hello World',
            fontSize: this.imgFontSize,
            renderMode: 'wrap',
        };
    }

    downloadImgDemo(): void {
        const canvas = this.imgCanvas();
        if (!canvas) return;
        void this.share.downloadCanvas(canvas, `${this.appName.toLowerCase().replace(/\s+/g, '-')}-image.png`);
    }

    shareImgDemo(): void {
        const canvas = this.imgCanvas();
        if (!canvas) return;
        void this.share
            .shareCanvas(canvas, `${this.appName.toLowerCase().replace(/\s+/g, '-')}-image.png`, this.appName)
            .then(r => this.notifyShare(r));
    }

    /** La pagina possiede le proprie notifiche: ShareService restituisce solo l'esito. */
    private notifyShare(result: ShareResult): void {
        const notice = shareResultNotice(result);
        if (notice) this.notify.toast(this.translate.translate(notice.key), notice.type);
    }

    // ==================== QR Code ====================

    generateQr(): void {
        this.qrConfig.set(this.buildQrConfig());
    }

    private buildQrConfig(): QrConfig | null {
        switch (this.qrType) {
            case 'text':
                return { type: 'text', content: this.qrText };
            case 'whatsapp':
                return { type: 'whatsapp', phone: this.qrPhone, text: this.qrWhatsappText };
            case 'email':
                return { type: 'email', to: this.qrEmail, subject: this.qrEmailSubject, body: this.qrEmailBody };
            case 'wifi':
                return { type: 'wifi', ssid: this.qrSsid, password: this.qrWifiPassword, encryption: this.qrWifiEncryption };
            case 'sepa':
                return { type: 'sepa', iban: this.qrIban, name: this.qrBeneficiaryName, amount: this.qrAmount, remittance: this.qrRemittance };
        }
    }

    onQrTypeChange(): void {
        this.qrConfig.set(null);
        this.qrBlob.set(null);
        this.qrError.set(null);
    }

    // ==================== Demo modali ====================

    showAlert(): void {
        this.notify.success(this.translate.translate('modalAlertBody'));
    }

    async showConfirm(): Promise<void> {
        const confirmed = await this.notify.confirm(
            this.translate.translate('modalConfirmTitle'),
            this.translate.translate('modalConfirmBody')
        );
        this.modalResult.set(this.translate.translate(confirmed ? 'confermatoStato' : 'annullatoStato'));
    }

    /** Dialogo a 3 vie: "Salva / Non salvare / Annulla" — deny e cancel sono esiti distinti. */
    async showChoose(): Promise<void> {
        const choice = await this.notify.choose(
            this.translate.translate('modalChooseTitle'),
            this.translate.translate('modalChooseBody'),
            {
                confirmText: this.translate.translate('modalChooseSave'),
                denyText: this.translate.translate('modalChooseDiscard'),
                icon: 'warning',
            }
        );
        const key = choice === 'confirm' ? 'modalChooseSaved'
                  : choice === 'deny'    ? 'modalChooseDiscarded'
                  : 'annullatoStato';
        this.modalResult.set(this.translate.translate(key));
    }

    async showFormModal(): Promise<void> {
        const value = await this.notify.prompt(
            this.translate.translate('modalFormTitle'),
            this.translate.translate('modalFormNameLabel'),
            this.translate.translate('modalFormSubmit'),
            this.translate.translate('annullaAzione'),
        );
        if (value !== null) {
            this.modalResult.set(`${this.translate.translate('modalResultSubmitted')}: ${value}`);
            this.notify.toast(this.translate.translate('modalResultSubmitted'), 'success');
        }
    }

    /** notify.promise: spinner → toast di esito automatico attorno a un lavoro async. */
    async showPromiseToast(): Promise<void> {
        const work = new Promise<string>(resolve => setTimeout(() => resolve('ok'), 900));
        await this.notify.promise(work, {
            loading: this.translate.translate('modalPromiseSaving'),
            success: this.translate.translate('modalPromiseSuccess'),
        });
        this.modalResult.set(this.translate.translate('modalPromiseSuccess'));
    }

    /** Conferma di un'azione che toglie qualcosa: bottone rosso e focus su «Annulla». */
    async showDangerConfirm(): Promise<void> {
        const confirmed = await this.notify.confirm(
            this.translate.translate('modalDangerTitle'),
            this.translate.translate('modalDangerBody'),
            { danger: true, icon: 'warning' }
        );
        this.modalResult.set(this.translate.translate(confirmed ? 'confermatoStato' : 'annullatoStato'));
    }

    showBottomToast(): void {
        this.notify.toast(this.translate.translate('modalToastBottomBody'), 'info', { position: 'bottom' });
    }

    // ==================== Interruttori, menu ⋮, lista a pagine, numeri ====================

    /** «Mi piace» permanente: lo stato è del chiamante, il componente fa il lavoro e il toast. */
    readonly demoLiked = signal(false);
    readonly demoLikeOnce = async (): Promise<void> => {
        await new Promise(r => setTimeout(r, 400));
        this.demoLiked.set(true);
    };
    /** Interruttore: il componente passa da sé al nuovo stato a lavoro riuscito. */
    readonly demoToggle = (): Promise<void> => new Promise(r => setTimeout(r, 300));

    readonly demoActionMenuOptions = computed<ContextMenuOption[]>(() => [
        { label: this.translate.translate('togglesDemoMenuEdit'), icon: 'fa-solid fa-pen', action: () => this.notify.toast(this.translate.translate('togglesDemoMenuEdit'), 'info') },
        { label: this.translate.translate('copiaAzione'), icon: 'fa-solid fa-copy', action: () => this.notify.toast(this.translate.translate('copiaAzione'), 'info') },
        { label: '', separator: true },
        { label: this.translate.translate('togglesDemoMenuDelete'), icon: 'fa-solid fa-trash', action: () => void this.showDangerConfirm() },
    ]);

    /** Finta sorgente da 23 righe con un ritardo di rete: la funzione di caricamento la decide chi usa la lista. */
    readonly demoLoadPage = async ({ page, pageSize }: PageRequest): Promise<PageResult<{ id: number; nome: string }>> => {
        await new Promise(r => setTimeout(r, 350));
        const total = 23;
        const start = (page - 1) * pageSize;
        const items = Array.from({ length: Math.max(0, Math.min(pageSize, total - start)) }, (_, i) => ({
            id: start + i + 1,
            nome: `${this.translate.translate('pagedDemoItem')} ${start + i + 1}`,
        }));
        return { items, total };
    };

    readonly demoParserText = signal('1.200,50 €');
    readonly demoParsed = computed(() => {
        const show = (n: number | null): string => n === null ? '—' : Number.isNaN(n) ? 'NaN' : String(n);
        const t = this.demoParserText();
        return { decimal: show(parseLooseDecimal(t)), integer: show(parseLooseInteger(t)), coordinate: show(parseLooseCoordinate(t)) };
    });

    // ==================== Sistema & API ====================

    // <DEMO_BLOCK_START>
    async callSocialApi(): Promise<void> {
        if (this.socialLoading()) return;
        const nomi = this.socialFilter.trim()
            ? this.socialFilter.split(',').map(s => s.trim()).filter(Boolean)
            : undefined;

        this.socialLoading.set(true);
        try {
            const res = await this.api.getSocial(nomi);
            const empty = Object.keys(res ?? {}).length === 0;
            this.socialEmpty.set(empty);
            this.socialResult.set(empty ? '' : JSON.stringify(res, null, 2));
        } finally {
            this.socialLoading.set(false);
        }
    }
    // <DEMO_BLOCK_END>

    /** Riceve i `File` già validati da `UploadFormComponent` (estensione/peso), li carica via
     *  `ApiService.uploadBlobs` e accoda nome+slug (stesso ordine di `files`) a quelli già
     *  mostrati in pagina — la corrispondenza file→GUID resta visibile nella demo. */
    async onFilesConfirmed(files: File[]): Promise<void> {
        this.uploadLoading.set(true);
        this.uploadError.set(null);
        try {
            const slugs = await this.api.uploadBlobs(files);
            const items = files.map((file, i) => ({ name: file.name, slug: slugs[i] }));
            this.uploadedItems.update(existing => [...existing, ...items]);
        } catch {
            this.uploadError.set(this.translate.translate('uploadErroreGenerico'));
        } finally {
            this.uploadLoading.set(false);
        }
    }

    resolveAsset(): void {
        this.assetResizeWidth.set(null);
        this.appliedAssetId.set(this.assetId);
    }

    resolveAssetResized(width: AssetWidth): void {
        this.assetResizeWidth.set(width);
        this.appliedAssetId.set(this.assetId);
    }

    get apiStatus(): string {
        return this.translate.translate(
            'apiStato',
            this.translate.translate('onlineStato')
        );
    }
}
