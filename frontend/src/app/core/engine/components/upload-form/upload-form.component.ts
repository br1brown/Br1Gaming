import { Component, computed, inject, input, output, signal } from '@angular/core';
import { TranslateService } from '../../services/translate.service';
import { LocalizationService } from '../../services/localization.service';
import { BusyIconComponent } from '../busy-icon/busy-icon.component';
import { injectUniqueId } from '../../services/unique-id.service';

/** Override opzionale dei testi del form. */
export interface UploadFormLabels {
    /** Testo della dropzone quando nessun file è selezionato. */
    dropzoneText?: string;
    /** Etichetta sopra il nome file, selezione singola ("File selezionato:"). */
    fileChosenLabel?: string;
    /** Messaggio per la selezione multipla (riceve il conteggio come `{0}`). */
    filesChosenLabel?: string;
    /** Testo del bottone a riposo. */
    submitLabel?: string;
    /** Testo del bottone durante il caricamento. */
    uploadingLabel?: string;
    /** Errore: submit senza aver selezionato nulla. */
    noFileError?: string;
    /** Errore: file oltre `maxSize`. */
    tooLargeError?: string;
    /** Errore: estensione/MIME non in `accept`. */
    typeNotAllowedError?: string;
}

/** Form di selezione file con supporto click e drag-and-drop. */
@Component({
    selector: 'app-upload-form',
    imports: [BusyIconComponent],
    templateUrl: './upload-form.component.html',
    styleUrl: './upload-form.component.scss',
})
export class UploadFormComponent {
    private readonly translate = inject(TranslateService);
    private readonly localization = inject(LocalizationService);

    /** Id del messaggio d'errore di validazione, collegato all'input (aria-describedby). */
    protected readonly errorId = injectUniqueId('upload-form-error');
    /** Oltre questo numero di file la lista scorre (e diventa raggiungibile da tastiera per scorrerla). */
    protected readonly scrollAfter = 6;

    /** Emesso quando l'utente conferma la selezione (preme il bottone). */
    readonly filesConfirmed = output<File[]>();

    /** Emesso non appena la selezione cambia (file scelti o azzerati da una validazione fallita). */
    readonly filesSelected = output<File[]>();

    /** Estensioni o tipi MIME accettati (es. ['.pdf', 'image/*']). Vuoto = nessun filtro. */
    readonly accept = input<string[]>([]);

    /** Dimensione massima in byte per singolo file (0 = nessun limite). */
    readonly maxSize = input<number>(0);

    /** Consente la selezione di più file insieme (click multiplo o drag-and-drop di un gruppo). */
    readonly multiple = input<boolean>(false);

    /** Stato di caricamento gestito dal padre (disabilita il form e mostra lo spinner). */
    readonly isLoading = input<boolean>(false);

    /** Eventuale messaggio di errore passato dal padre (es. errore API), oltre a quelli di validazione. */
    readonly externalError = input<string | null>(null);

    /** Override opzionale dei testi — vedi {@link UploadFormLabels}. */
    readonly labels = input<UploadFormLabels>({});

    protected readonly acceptAttr = computed(() => {
        const arr = this.accept();
        return arr.length > 0 ? arr.join(',') : null;
    });

    protected readonly dropzoneText = computed(() =>
        this.labels().dropzoneText ?? this.translate.translate('uploadAreaTrascinamento'));
    protected readonly fileChosenLabel = computed(() =>
        this.labels().fileChosenLabel ?? this.translate.translate('uploadFileScelto'));
    protected readonly submitLabel = computed(() =>
        this.labels().submitLabel ?? this.translate.translate('uploadAzione'));
    protected readonly uploadingLabel = computed(() =>
        this.labels().uploadingLabel ?? this.translate.translate('uploadCaricamento'));

    /** Riepilogo per la selezione multipla (>1 file): conteggio via `{0}`. */
    protected readonly multipleChosenLabel = computed(() =>
        this.labels().filesChosenLabel
        ?? this.translate.translate('uploadFileMultipliScelti', this.selectedFiles().length));

    protected readonly errorMessage = signal<string | null>(null);
    protected readonly selectedFiles = signal<File[]>([]);
    protected readonly isDragging = signal(false);

    protected onFileSelected(event: Event): void {
        const target = event.target as HTMLInputElement;
        const files = Array.from(target.files ?? []);
        // Azzera il valore per consentire la riselezione dello stesso file
        target.value = '';
        this.select(files);
    }

    protected onDragOver(event: DragEvent): void {
        event.preventDefault();
        if (!this.isLoading()) {
            this.isDragging.set(true);
        }
    }

    protected onDragLeave(event: DragEvent): void {
        // Ignora i leave verso figli interni dell'area
        const area = (event.currentTarget as HTMLElement);
        if (area.contains(event.relatedTarget as Node)) return;
        this.isDragging.set(false);
    }

    protected onDrop(event: DragEvent): void {
        event.preventDefault();
        this.isDragging.set(false);
        if (this.isLoading()) return;

        const files = Array.from(event.dataTransfer?.files ?? []);
        this.select(files);
    }

    /** Prende la selezione secondo `multiple` e la valida: se un file non passa, la selezione si svuota e resta il motivo. */
    private select(files: File[]): void {
        const picked = this.multiple() ? files : files.slice(0, 1);
        const error = this.validate(picked);
        this.setFiles(error ? [] : picked, error);
    }

    /** Il primo motivo per cui la selezione non va bene (tipo fuori da `accept`, peso oltre `maxSize`), o `null`. */
    private validate(files: File[]): string | null {
        if (files.some(f => !this.isExtensionAllowed(f))) {
            return this.labels().typeNotAllowedError ?? this.translate.translate('uploadFileNonAmmesso');
        }
        const max = this.maxSize();
        if (max > 0 && files.some(f => f.size > max)) {
            return this.labels().tooLargeError ?? this.translate.translate('uploadFileTroppoGrande');
        }
        return null;
    }

    /** Selezione ed errore insieme: un errore impostato non viene cancellato dalla selezione vuota che lo accompagna. */
    private setFiles(files: File[], error: string | null): void {
        this.selectedFiles.set(files);
        this.filesSelected.emit(files);
        this.errorMessage.set(error);
    }

    private isExtensionAllowed(file: File): boolean {
        const allowed = this.accept();
        if (allowed.length === 0) return true; // Nessun filtro applicato

        const fileName = file.name.toLowerCase();
        const fileMime = file.type.toLowerCase();

        return allowed.some(p => {
            p = p.trim().toLowerCase();
            // Per suffisso, come il selettore del browser: `.tar.gz` regge un'estensione composta.
            if (p.startsWith('.')) {
                return fileName.endsWith(p);
            }
            // `image/*`: il tipo, con la barra (`image` da solo combacerebbe anche un `imagex/…`).
            if (p.endsWith('/*')) {
                return fileMime.startsWith(p.slice(0, -1));
            }
            return p === fileMime;
        });
    }

    /** Peso leggibile nella lingua corrente (B / kB / MB), dalle unità di Intl. */
    protected fileSize(bytes: number): string {
        const f = this.localization.formatter;
        if (bytes < 1024) return f.number(bytes, { style: 'unit', unit: 'byte', unitDisplay: 'short' });
        if (bytes < 1024 * 1024) return f.number(bytes / 1024, { style: 'unit', unit: 'kilobyte', unitDisplay: 'short', maximumFractionDigits: 0 });
        return f.number(bytes / (1024 * 1024), { style: 'unit', unit: 'megabyte', unitDisplay: 'short', maximumFractionDigits: 1 });
    }

    protected onSubmit(): void {
        const files = this.selectedFiles();
        if (files.length === 0) {
            this.errorMessage.set(this.labels().noFileError
                ?? this.translate.translate('uploadNessunFile'));
            return;
        }

        this.errorMessage.set(null);
        this.filesConfirmed.emit(files);
    }
}
