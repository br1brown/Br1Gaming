/**
 * Il codice d'uso mostrato accanto a ogni sezione di "Che faccio" (solo a chi ha fatto l'accesso).
 * Sta in un file a parte perché è testo, non logica: il componente resta leggibile.
 */
export const CHE_FACCIO_SNIPPETS = {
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
  renderMode: 'wrap', // 'wrap'|'fit'|'fixedRatio'|'exactInLine'
  // colorRole: 'brand', per il brand pieno invece dei colori del tema
};

// Nello stile delle og:image del sito
card: ImgCardConfig = {
  style: 'card',
  title: 'Testo',
  layout: 'copertina', // o 'editoriale'
  ratio: '9:16',
  image: asset.getUrl('img4k', 1920), // facoltativa
  brand: false, // senza icona e nome del sito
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
const val = await notify.prompt('Titolo', 'Campo', {
  confirmText: 'OK', cancelText: 'Annulla'
});`,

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
    // il secondo argomento è il DTO del controller dei caricamenti (UploadDetails)
    const slugs = await this.api.uploadBlobs(files, { description: 'Foto del cantiere' });
    // slugs: string[] nello stesso ordine di files
  } finally {
    this.uploadLoading.set(false);
  }
}

<!-- Render: URL relativo (lo slug non cambia contenuto: il browser rivalida con l'ETag) -->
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
