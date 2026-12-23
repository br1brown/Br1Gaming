import {
    Component,
    inject,
    signal,
    computed,
    effect,
} from '@angular/core';
import { NgTemplateOutlet } from '@angular/common';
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
import { ImgRenderDirective, type ImgCardConfig, type ImgRenderConfig } from '../../core/engine/directives/img-render.directive';
import type { CardLayout, CardRatio } from '../../core/engine/services/img-builder.service';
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
import { slugify } from '../../core/engine/utils/text-fold';
import { CHE_FACCIO_SNIPPETS } from './che-faccio.snippets';

/**
 * "Che faccio" (`/che-faccio`, `/en/what-i-do`): la vetrina completa delle funzionalità
 * dell'Engine — laboratorio markdown, builder immagini, QR, action components, contatti,
 * notifiche, tema/i18n/API/asset. Path diverso per lingua (non solo prefissato) — vedi `app.pages.ts`.
 */
@Component({
    selector: 'app-che-faccio',
    imports: [
        NgTemplateOutlet,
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
    styleUrl: './che-faccio.component.scss',
})
export class CheFaccioComponent extends PageBaseComponent<void> {
    readonly theme = inject(AppearanceService);
    readonly share = inject(ShareService);
    readonly appName = ContestoSito.config.appName;
    /** Nome del file dell'immagine generata (download e condivisione): lo slug del sito, una volta sola. */
    private readonly imgFileName = `${slugify(this.appName, 60, 'sito')}-image.png`;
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
    markdownHtml = '';
    autoPreview = true;

    // --- Demo immagini ---
    imgText = 'Hello World';
    imgFontSize = 60;
    imgStile: 'plain' | CardLayout = 'plain';
    imgFormato: CardRatio = '1.91:1';
    imgFoto = false;
    imgMarchio = true;
    readonly imgStili = [
        { value: 'plain', labelKey: 'imgStilePlain' }, { value: 'copertina', labelKey: 'imgStileCopertina' },
        { value: 'editoriale', labelKey: 'imgStileEditoriale' },
    ] as const;
    readonly imgFormati: readonly CardRatio[] = ['1.91:1', '16:9', '4:3', '1:1', '4:5', '9:16'];

    /** Config corrente del builder: aggiornata da ngModelChange e letta dalla
     *  directive [appImgRender] sull'<img> di anteprima. */
    readonly imgConfig = signal<ImgRenderConfig | ImgCardConfig>(this.buildImgConfig());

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
    /** Descrizione inviata con i file: il DTO del controller dei caricamenti del template (`UploadDetails`). */
    readonly uploadDescription = signal('');

    // --- Risoluzione asset + playground resize ---
    assetId = 'img4k';
    /** Asset effettivamente applicato dopo click su Originale/Resize. La directive
     *  [appAsset] sull'<img> si attiva solo quando questa signal e' valorizzata. */
    readonly appliedAssetId = signal<string | null>(null);
    readonly assetResizeWidth = signal<AssetWidth | null>(null);
    readonly assetWidths = ALLOWED_WIDTHS;

    // --- Context menu per immagini generate ---
    /** Le due voci (Scarica, Condividi) dei menu contestuali dell'immagine e del QR: stesso menu, azioni diverse. */
    private shareMenu(download: () => void, share: () => void): ContextMenuOption[] {
        return [
            { label: this.translate.translate('scaricaAzione'), icon: 'fa-solid fa-download', action: download },
            { label: this.translate.translate('condividiAzione'), icon: 'fa-solid fa-share-nodes', action: share },
        ];
    }

    readonly imgContextMenuOptions = computed<ContextMenuOption[]>(() =>
        this.shareMenu(() => this.downloadImgDemo(), () => this.shareImgDemo()));

    readonly qrContextMenuOptions = computed<ContextMenuOption[]>(() => {
        const blob = this.qrBlob();
        return blob ? this.shareMenu(
            () => void this.share.downloadBlob(blob, 'qrcode.png'),
            () => void this.share.shareBlob(blob, 'qrcode.png', 'QR Code').then(r => this.notifyShare(r)),
        ) : [];
    });

    // --- Demo modali ---
    readonly modalResult = signal('');

    /** Il codice d'uso accanto a ogni sezione: vedi `che-faccio.snippets.ts`. */
    readonly snippets = CHE_FACCIO_SNIPPETS;

    // ==================== Laboratorio Markdown ====================

    onMarkdownChange(): void {
        if (!this.autoPreview) return;
        if (this.markdownInput.trim()) {
            this.renderMarkdown();
        } else {
            // Casella svuotata: l'anteprima si svuota con lei, non resta l'ultimo testo.
            this.markdownHtml = '';
        }
    }

    renderMarkdown(): void {
        this.markdownHtml = MarkdownPipe.render(this.markdownInput);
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
        this.imgStile = 'plain';
        this.imgFormato = '1.91:1';
        this.imgFoto = false;
        this.imgMarchio = true;
        this.onImageInputChange();
    }

    private buildImgConfig(): ImgRenderConfig | ImgCardConfig {
        if (this.imgStile !== 'plain') {
            return {
                style: 'card', title: this.imgText || 'Hello World', layout: this.imgStile, ratio: this.imgFormato,
                image: this.imgFoto ? this.asset.getUrl('img4k', 1920) : undefined, brand: this.imgMarchio,
            };
        }
        return {
            text: this.imgText || 'Hello World',
            fontSize: this.imgFontSize,
            renderMode: 'wrap',
        };
    }

    downloadImgDemo(): void {
        const canvas = this.imgCanvas();
        if (!canvas) return;
        void this.share.downloadCanvas(canvas, this.imgFileName);
    }

    shareImgDemo(): void {
        const canvas = this.imgCanvas();
        if (!canvas) return;
        void this.share
            .shareCanvas(canvas, this.imgFileName, this.appName)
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
            {
                confirmText: this.translate.translate('modalFormSubmit'),
                cancelText: this.translate.translate('annullaAzione'),
            },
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
     *  `ApiService.uploadBlobs` con la descrizione come DTO e accoda nome+slug (stesso ordine di `files`) a quelli già
     *  mostrati in pagina — la corrispondenza file→GUID resta visibile nella demo. */
    async onFilesConfirmed(files: File[]): Promise<void> {
        this.uploadLoading.set(true);
        this.uploadError.set(null);
        try {
            const description = this.uploadDescription().trim();
            const slugs = await this.api.uploadBlobs(files, { description: description || undefined });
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

    /** `translate()` legge il catalogo come signal: il testo segue il cambio di lingua. */
    readonly apiStatus = computed(() => this.translate.translate('apiStato', this.translate.translate('onlineStato')));
}
