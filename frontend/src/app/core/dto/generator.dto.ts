/** Un'opzione di una variante (es. un segno zodiacale): solo ciò che serve a UI e API. */
export interface GeneratorVariantOption {
    /** Chiave passata all'API alla generazione (es. 'ariete'). */
    key: string;
    /** Etichetta mostrata all'utente (es. 'Ariete'). */
    label: string;
}

/**
 * Una dimensione di scelta che alcuni generatori offrono PRIMA di generare (es. il segno per
 * l'oroscopo; tono e rapporto per le buche). Assente per i generatori normali (un bottone e via).
 */
export interface GeneratorVariant {
    /** Chiave della dimensione (es. 'segno'). */
    key: string;
    /** Etichetta della dimensione (es. 'Segno zodiacale'). */
    label: string;
    /** Le opzioni selezionabili, in ordine. */
    options: GeneratorVariantOption[];
    /** Le opzioni sono una scala ordinata: si sceglie con un cursore. */
    slider?: boolean;
    /** Chiave dell'opzione da cui partire, o null per la prima. */
    default?: string | null;
}

/**
 * Un campo di testo libero offerto prima di generare (es. «Che cosa salti?» per le buche): quello che
 * si scrive fissa un pezzo del testo. Vuoto = il backend pesca come sempre.
 */
export interface GeneratorTextField {
    /** Chiave passata all'API alla generazione (es. 'evento'). */
    key: string;
    /** Etichetta del campo. */
    label: string;
    /** Esempio nel campo vuoto, che dice anche la forma attesa. */
    placeholder?: string | null;
    /** Lunghezza massima (il backend taglia comunque). */
    maxLength: number;
    /** Valori pronti, offerti come bottoni sotto il campo: un tocco li scrive e rigenera. */
    examples?: string[] | null;
}

export interface GeneratorInfo {
    slug: string;
    name: string;
    description: string;
    /** Presenti solo per i generatori "parametrici": le scelte da fare prima di generare. */
    variants?: GeneratorVariant[] | null;
    /** Campi di testo libero accanto alla variante; assenti per quasi tutti i generatori. */
    textFields?: GeneratorTextField[] | null;
}

export interface GenerateResponse {
    text: string;
    markdown: string;
    /**
     * Peso del testo generato (rarità/notabilità): somma, su ogni frase, del punteggio base
     * della frase più il prodotto dei valori degli elementi che ne hanno riempito i segnaposto.
     * Il significato dipende dal generatore (es. quanto è estremo, o quanto è raro un nome).
     * Calcolato dal backend; al momento non mostrato in UI (riservato a usi futuri).
     */
    score: number;
    /**
     * Firma HMAC della generazione rilasciata dal backend. Va rimandata indietro per condividere la
     * generazione: il server accetta solo testi con firma valida (output genuini).
     */
    sig: string;
    /**
     * Le scelte con cui è nato il testo (variante → opzione, campo → testo scritto), anche quelle
     * pescate a caso; assenti per i generatori senza scelte. La firma le copre: per salvare il testo
     * fra i piaciuti vanno rimandate tali e quali.
     */
    scelte?: Record<string, string> | null;
}

/** Una generazione condivisa nella raccolta pubblica (corrisponde al record C# `ShareEntry`). */
export interface ShareEntry {
    /** Id content-addressed: generazioni identiche condividono lo stesso id. */
    id: string;
    /** Slug del generatore che l'ha prodotta. */
    slug: string;
    /** Testo senza formattazione (copia/voce/immagine). */
    text: string;
    /** Testo in Markdown (resa a schermo). */
    markdown: string;
    /** Peso/rarità della generazione. */
    score: number;
    /** Istante di prima condivisione (ISO 8601). */
    createdUtc: string;
    /** Le scelte con cui è nata; assenti per i generatori senza scelte e per le voci salvate prima. */
    scelte?: Record<string, string> | null;
}

/** Esito della condivisione: l'id con cui recuperare/ricondividere la generazione. */
export interface ShareSaveResult {
    id: string;
}

/**
 * Contenuto risolto della pagina generatore (il `<T>` di GeneratorDetailComponent), condiviso
 * dalle due rotte che usano questo componente:
 * - `/generatori/<slug>` (playground): `result` resta `null`, la produce il client via "Ancora!".
 * - `/generatori/<slug>/:id` (frase condivisa, `recovered: true`): `result` arriva già valorizzato
 *   dal resolver (SSR), niente ri-fetch client. Sempre `noindex` (vedi app.pages.ts).
 */
export interface GeneratorPageContent {
    generator: GeneratorInfo;
    result: GenerateResponse | null;
    recovered: boolean;
}

/** Contenuto risolto della pagina Piaciuti (il `<T>` di PiaciutiComponent): la raccolta pubblica,
 *  in panoramica o filtrata su un solo generatore (`filterSlug`). */
export interface PiaciutiPageContent {
    shares: ShareEntry[];
    generators: GeneratorInfo[];
    /** Slug del generatore filtrato al momento della risoluzione (`?gen=`), o `null` in panoramica. */
    filterSlug: string | null;
}
