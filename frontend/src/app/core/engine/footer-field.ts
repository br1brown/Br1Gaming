// Modulo foglia, senza import: legal-pages lo legge al caricamento e non deve entrare nel ciclo di footer-content.
/** L'engine possiede per intero la forma di `Identity`: `FooterField` la rende utilizzabile dal resolver del footer (`nav.ts`) senza che il progetto conosca chiave i18n o forma esatta — `g.addField(FooterField.PartitaIva)` pesca, formatta e nasconde se non valorizzato. Valori stringa, uguali al nome: riordinare
 *  o aggiungere un campo non cambia quello degli altri. Fuori da qui: social (`addSocialLink`, sempre espliciti) e contenuto libero (`addText`). */
export enum FooterField {
    RagioneSociale = 'RagioneSociale',
    PartitaIva = 'PartitaIva',
    CodiceFiscale = 'CodiceFiscale',
    /** P.IVA e Codice Fiscale, un campo solo: se coincidono (caso comune, ditta individuale) una
     *  riga sola "Codice Fiscale / P.IVA", altrimenti le due righe separate. Alternativa ad usare `PartitaIva`/`CodiceFiscale` separati: la scelta
     *  è del progetto, non c'è una combinazione "giusta" a priori. */
    PartitaIvaCodiceFiscale = 'PartitaIvaCodiceFiscale',
    RegistroImprese = 'RegistroImprese',
    NumeroRea = 'NumeroRea',
    /** Iscrizione a un albo o ordine professionale (`datiSocietari.albo`), per i professionisti. */
    Albo = 'Albo',
    CodiceSdi = 'CodiceSdi',
    CapitaleSociale = 'CapitaleSociale',
    CapitaleVersato = 'CapitaleVersato',
    /** Capitale effettivamente versato (`datiSocietari.capitaleVersato`), quando non è interamente versato (art. 2250 c.c.). */
    CapitaleVersatoImporto = 'CapitaleVersatoImporto',
    /** D.Lgs. 70/2003 art. 7, lett. e-f (`datiSocietari.*`). */
    AutoritaVigilanza = 'AutoritaVigilanza',
    TitoloProfessionale = 'TitoloProfessionale',
    StatoRilascio = 'StatoRilascio',
    NormeProfessionali = 'NormeProfessionali',
    SocioUnico = 'SocioUnico',
    InLiquidazione = 'InLiquidazione',
    SedeLegale = 'SedeLegale',
    Telefono = 'Telefono',
    Email = 'Email',
    Pec = 'Pec',
    RappresentanteLegale = 'RappresentanteLegale',
    TitolareDelTrattamento = 'TitolareDelTrattamento',
    ResponsabileProtezioneDati = 'ResponsabileProtezioneDati',
    OpeningHours = 'OpeningHours',
}
