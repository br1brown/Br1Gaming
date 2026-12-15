/** Regole di validazione/normalizzazione condivise (link builder, `QrCodeService`, validatori dei form).
 *  Telefono ed email rispecchiano `ValidPhone`/`MailAddress` di `Identity.cs`: stessa regola, due implementazioni
 *  indipendenti (C# non condivide codice con TS). Il telefono valido accetta anche numeri nazionali (`06/1234567`);
 *  `isE164Phone` è un controllo in più, solo dove serve un numero dialabile senza contesto (WhatsApp/`wa.me`). */

/** Forma "dialabile": solo cifre ed eventuale `+`, separatori visivi rimossi. È ciò che diventa l'href `tel:` nel footer
 *  e il payload del QR. Es. `"06/1234 567"` → `"061234567"`. */
export function phoneToDial(value: string): string {
    return value.replace(/[^\d+]/g, '');
}

/** Charset ammesso per l'intera stringa: solo cifre e separatori visivi di un numero (spazi, `+ / - . ( )`). Niente
 *  lettere, testo o markup. Rispecchia `PhoneShape` del backend. */
export function phoneHasValidShape(value: string): boolean {
    return /^[+\d\s/().-]+$/.test(value.trim());
}

/** `true` se, ridotta a cifre + `+`, la stringa è **un solo** numero E.164-plausibile (un `+` iniziale al più, 6–15
 *  cifre). Rispecchia `SingleNumber` del backend. Accetta i nazionali: `"061234567"` è ok. */
export function isSinglePhone(value: string): boolean {
    return /^\+?\d{6,15}$/.test(phoneToDial(value));
}

/** Numero valido secondo il contratto condiviso: charset corretto **e** numero singolo. È la regola usata
 *  dall'identità (backend), dai link del footer e dal validatore `phone` dei form. */
export function isPhone(value: string): boolean {
    return phoneHasValidShape(value) && isSinglePhone(value);
}

/** E.164 internazionale stretto: prefisso paese, prima cifra 1–9 (niente `0` iniziale nazionale), fino a 15 cifre.
 *  Più severo di `isPhone`: serve dove il numero dev'essere dialabile a livello mondiale senza contesto locale
 *  (WhatsApp/`wa.me`). */
export function isE164Phone(value: string): boolean {
    return /^\+?[1-9]\d{1,14}$/.test(phoneToDial(value));
}

/** Email plausibile: `qualcosa@dominio.estensione`, senza spazi, con un'estensione di almeno due caratteri. Una regola
 *  sola per QR e form (`emailPlausible`): lo stesso indirizzo non può essere buono in un posto e sbagliato nell'altro. */
export function isEmail(value: string): boolean {
    const v = value.trim();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && /\.[^\s@.]{2,}$/.test(v);
}

/** IBAN (formato strutturale, spazi ignorati). */
export function isIban(value: string): boolean {
    return /^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(value.replace(/\s/g, '').toUpperCase());
}
