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

/** IBAN: struttura (paese, due cifre di controllo, 11-30 caratteri) E cifre di controllo (mod 97, ISO 13616). Spazi ignorati.
 *  Un IBAN con una cifra sbagliata o due scambiate non passa; la lunghezza per paese non si controlla. */
export function isIban(value: string): boolean {
    const v = value.replace(/\s/g, '').toUpperCase();
    if (!/^[A-Z]{2}[0-9]{2}[A-Z0-9]{11,30}$/.test(v)) return false;
    let resto = 0;
    for (const c of v.slice(4) + v.slice(0, 4)) {
        const n = c >= 'A' ? c.charCodeAt(0) - 55 : Number(c);   // A = 10 … Z = 35
        resto = (n > 9 ? resto * 100 + n : resto * 10 + n) % 97;
    }
    return resto === 1;
}

/** Partita IVA italiana: 11 cifre con la cifra di controllo (formula di Luhn), col prefisso `IT` facoltativo e spazi ignorati.
 *  Dice che il numero è scritto bene, non che la partita IVA esiste: quello lo sa solo il VIES o l'Agenzia delle Entrate. */
export function isPartitaIva(value: string): boolean {
    const v = value.replace(/\s/g, '').toUpperCase().replace(/^IT/, '');
    if (!/^\d{11}$/.test(v) || v === '00000000000') return false;
    let somma = 0;
    for (let i = 0; i < 11; i++) {
        let n = Number(v[i]);
        if (i % 2 === 1) { n *= 2; if (n > 9) n -= 9; }
        somma += n;
    }
    return somma % 10 === 0;
}

const CF_DISPARI: Readonly<Record<string, number>> = {
    '0': 1, '1': 0, '2': 5, '3': 7, '4': 9, '5': 13, '6': 15, '7': 17, '8': 19, '9': 21,
    A: 1, B: 0, C: 5, D: 7, E: 9, F: 13, G: 15, H: 17, I: 19, J: 21, K: 2, L: 4, M: 18, N: 20, O: 11, P: 3, Q: 6, R: 8, S: 12,
    T: 14, U: 16, V: 10, W: 22, X: 25, Y: 24, Z: 23,
};

/** Codice fiscale italiano di una persona: 16 caratteri con il carattere di controllo, omocodie comprese (una cifra sostituita
 *  da una lettera `LMNPQRSTUV`). Con `anchePersonaGiuridica` vale anche quello di un ente o una società, che ha la forma di una
 *  partita IVA (11 cifre). Dice che il codice è scritto bene, non che è di chi lo scrive. */
export function isCodiceFiscale(value: string, options: { anchePersonaGiuridica?: boolean } = {}): boolean {
    const v = value.replace(/\s/g, '').toUpperCase();
    if (options.anchePersonaGiuridica && /^\d{11}$/.test(v)) return isPartitaIva(v);
    if (!/^[A-Z]{6}[0-9LMNPQRSTUV]{2}[ABCDEHLMPRST][0-9LMNPQRSTUV]{2}[A-Z][0-9LMNPQRSTUV]{3}[A-Z]$/.test(v)) return false;
    let somma = 0;
    for (let i = 0; i < 15; i++) {
        const c = v[i];
        // Le posizioni si contano da 1: la prima è dispari.
        somma += i % 2 === 0 ? CF_DISPARI[c] : (c >= 'A' ? c.charCodeAt(0) - 65 : Number(c));
    }
    return String.fromCharCode(65 + (somma % 26)) === v[15];
}

/** Una data `AAAA-MM-GG` che esiste davvero (il valore di un `<input type="date">`): `2026-02-30` no. */
export function isIsoDate(value: string): boolean {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
    if (!m) return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.getUTCFullYear() === Number(m[1]) && d.getUTCMonth() === Number(m[2]) - 1 && d.getUTCDate() === Number(m[3]);
}
