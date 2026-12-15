export interface Address {
    via?: string;
    civico?: string;
    cap?: string;
    citta?: string;
    provincia?: string;
    /** Paese come codice ISO 3166-1 alpha-2 (es. "IT"); il footer ne deriva il nome localizzato. */
    nazione?: string;
}

export interface ContactInfo {
    telefono?: string;
    email?: string;
    pec?: string;
}

/** Una carica/ruolo legale con nome e contatto email dedicati (es. titolare del trattamento, DPO). */
export interface LegalRole {
    nome?: string;
    email?: string;
}

export interface CompanyDetails {
    registroImprese?: string;
    numeroRea?: string;
    /** Iscrizione a un albo o ordine professionale, scritta come va pubblicata (ordine, numero). */
    albo?: string;
    capitaleSociale?: number;
    capitaleInteramenteVersato?: boolean;
    /** Capitale effettivamente versato, quando non è interamente versato (art. 2250 c.c.). */
    capitaleVersato?: number;
    /** Autorità di vigilanza, per un'attività soggetta ad autorizzazione (D.Lgs. 70/2003 art. 7, lett. e). */
    autoritaVigilanza?: string;
    /** Titolo professionale, per una professione regolamentata (D.Lgs. 70/2003 art. 7, lett. f). */
    titoloProfessionale?: string;
    /** Stato che ha conferito il titolo professionale, codice ISO 3166-1 alpha-2. */
    statoRilascio?: string;
    /** Norme professionali e codici di condotta applicabili, e dove consultarli. */
    normeProfessionali?: string;
    isSocioUnico?: boolean;
    inLiquidazione?: boolean;
    codiceSdi?: string;
}

/** Profilo social del brand: URL (icona + sameAs) con etichetta opzionale resa solo nel footer.
 *  Il backend normalizza ogni voce a questa forma (anche le stringhe nude di identity.json). */
export interface SocialLink {
    url: string;
    /** Nome leggibile per il footer; assente → si ripiega sul social dedotto dall'URL. */
    name?: string;
}

/** Nome giorno = nome `DayOfWeek` del backend (= nome schema.org). Sorgente unica e tipizzata. */
export type DayName = 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday' | 'Sunday';

/** I giorni in ordine di settimana (Lun-prima), per la resa raggruppata e il lookup dei nomi. */
export const DAY_ORDER: readonly DayName[] = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

/** Una fascia oraria: giorno + apertura/chiusura "HH:mm". Il modello backend la tipizza (DayOfWeek + TimeOnly). */
export interface OpeningInterval {
    day: DayName;
    opens: string;
    closes: string;
}

/** Orari come **lista di intervalli**. Più voci sullo stesso giorno = più fasce (pausa pranzo);
 *  un giorno assente = chiuso. La resa (raggruppamento "Lun–Ven", JSON-LD) la deriva il frontend. */
export type OpeningHours = OpeningInterval[];

/**
 * Identità del sito restituita da GET /identity: dati legali/anagrafici, contatti, profili social
 * del brand e natura dell'entità. È la sorgente unica per footer, pagine legali e dati strutturati
 * SEO (JSON-LD). `null` quando il sito non la configura → i consumer si nascondono da soli.
 */
export interface Identity {
    /** false (default) = Organization, true = Person (sito personale/portfolio). Decide il @type del brand nel JSON-LD. */
    personal?: boolean;
    /** Tipo schema.org se il brand è un'attività fisica (es. "Restaurant", "Store", "LocalBusiness").
     *  Valorizzato → l'entità brand diventa quel @type, con indirizzo e openingHoursSpecification sul
     *  nodo (segnali "attività locale" di Google); ha la precedenza su `personal`. Omesso → Organization/Person. */
    businessType?: string;
    ragioneSociale?: string;
    partitaIva?: string;
    codiceFiscale?: string;
    sedeLegale?: Address;
    /** Indirizzo della sede fisica aperta al pubblico, se diversa dalla legale. Usata come `address` del
     *  brand solo con `businessType` valorizzato; assente → ripiega su `sedeLegale`. */
    sedeOperativa?: Address;
    contatti?: ContactInfo;
    datiSocietari?: CompanyDetails;
    /** Profili social ufficiali del brand: icone del footer + sameAs JSON-LD. L'icona è dedotta
     *  dall'URL (più profili dello stesso social convivono); il `name` è un'etichetta solo footer. */
    social?: SocialLink[];
    /** Orari di apertura per-giorno. Su Organization → `hoursAvailable` del ContactPoint; con `businessType`
     *  (LocalBusiness) → `openingHoursSpecification` sul nodo. Più la resa localizzata nel footer. */
    openingHours?: OpeningHours;
    /** Valuta ISO 4217 dei valori monetari (es. capitale sociale). Omessa → EUR. */
    currency?: string;
    /** Rappresentante legale (campo noto e tipizzato, reso dal footer/pagine legali). */
    rappresentanteLegale?: string;
    /** Titolare del trattamento ai fini privacy (GDPR art. 4.7), solo quando diverso da
     *  `ragioneSociale`/`rappresentanteLegale`. Nessun fallback: nella maggior parte dei siti (un'unica
     *  persona) il titolare coincide con l'azienda, già esposta da quei campi — `undefined` = nessuna
     *  riga dedicata, si mostra solo l'identità generale. */
    titolareDelTrattamento?: LegalRole;
    /** Responsabile della Protezione dei Dati / DPO (GDPR art. 37), solo se designato: nessun
     *  fallback automatico (stesso comportamento di `titolareDelTrattamento`), `undefined` = nessun DPO. */
    responsabileProtezioneDati?: LegalRole;
    /** Metadati custom generici: NON resi dall'identità (solo dati noti); contenitore per il progetto. */
    metadatiAggiuntivi?: Record<string, string>;
    /** Proprietà schema.org extra fuse PER ULTIME nel nodo entità brand → sovrascrivono i default (anche
     *  `@type`); l'Engine si tiene solo `@context` e `@id`. Validità a carico del progetto. */
    extra?: Record<string, unknown>;
}

/** `type` del ProblemDetails con cui `GET /identity` risponde 503 quando l'identità composta non ha una mail del titolare
 *  (`contatti.email` o `contatti.pec`): lo stesso URI di `IdentityContactMissingException.TypeUri` nel backend. Lo riconoscono il server
 *  SSR (non parte) e le pagine legali (503), distinguendolo da un backend semplicemente giù. */
export const IDENTITY_CONTACT_MISSING_TYPE = 'urn:br1:identity-contact-missing';
