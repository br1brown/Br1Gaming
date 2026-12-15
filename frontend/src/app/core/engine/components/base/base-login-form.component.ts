import { Directive, ElementRef, inject, output, signal } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { TranslateService } from '../../services/translate.service';
import { EngineAuthService } from '../../services/auth.service';
import type { LoginRequest } from '../../dto/auth.dto';
import { nextPaint } from '../../utils/scroll';
import { focusFirstInvalid } from '../error-summary/form-errors';
import { injectUniqueId } from '../../services/unique-id.service';
import { environment } from '../../../../../environments/environment';

/** Base dei form di login: campi, validazione, autenticazione ed errore inline. Centralizza la
 *  logica (submit, loading, mappatura errore) così un progetto figlio con un markup diverso
 *  scrive solo il proprio `LoginFormComponent` concreto — stesso pattern di `BaseActionComponent`. */
@Directive()
export abstract class BaseLoginFormComponent {
    protected readonly auth = inject(EngineAuthService);
    protected readonly translate = inject(TranslateService);
    private readonly fb = inject(FormBuilder);
    private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

    /** Emesso dopo un login riuscito; a questo punto il token è già memorizzato. */
    readonly loggedIn = output<void>();

    /** Login in corso: disabilita il bottone e blocca un secondo invio. */
    protected readonly isLoading = signal(false);
    protected readonly errorMessage = signal<string | null>(null);
    /** Prefisso degli id dei campi (`{{ fieldId }}-password`, `-password-error`…): due form di login nella stessa pagina (una pagina e una
     *  modale) non si rubano `for` e `aria-describedby`. */
    protected readonly fieldId = injectUniqueId('login');

    /** Login riservato agli amministratori: la Privacy e la Cookie Policy pubbliche non ne parlano, quindi cookie di sessione e
     *  registro degli accessi li dice il form (`loginRiservatoNota`). */
    protected readonly reservedLogin = !environment.features.publicLogin;

    protected readonly loginForm = this.fb.nonNullable.group({
        username: ['', [Validators.required]],
        password: ['', [Validators.required]],   // lunghezza e regole della password le decide il server: al login non si filtrano account esistenti
    });

    protected async onSubmit(): Promise<void> {
        // Lock sul segnale, non solo [disabled] nel template: un doppio invio rapido arriva prima
        // che il bottone si ridisegni disabilitato (stesso principio di BaseActionComponent.run).
        if (this.isLoading()) return;

        // Submit con campi non validi: mostra subito TUTTI gli errori (campi "toccati") e porta il
        // focus sul primo, invece di un click che non fa niente (WCAG 3.3.1, prevenzione errori).
        if (this.loginForm.invalid) {
            this.loginForm.markAllAsTouched();
            // Dopo il disegno che applica `aria-invalid`: prima non c'è ancora un campo da trovare.
            await nextPaint();
            focusFirstInvalid(this.host.nativeElement);
            return;
        }

        this.isLoading.set(true);
        this.errorMessage.set(null);

        const { username, password } = this.loginForm.getRawValue();
        const request: LoginRequest = { username, pwd: password };

        try {
            // auth.login risolve con { valid, error }: l'errore è già tradotto e lo mostriamo inline.
            const result = await this.auth.login(request);
            if (result.valid) {
                this.loggedIn.emit();
            } else {
                this.errorMessage.set(result.error ?? this.translate.translate('loginErroreGenerico'));
            }
        } catch {
            // Errore di rete/imprevisto, non credenziali sbagliate: messaggio diverso.
            this.errorMessage.set(this.translate.translate('erroreImprevisto'));
        } finally {
            this.isLoading.set(false);
        }
    }
}
