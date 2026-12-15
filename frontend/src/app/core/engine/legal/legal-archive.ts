import { InjectionToken, makeStateKey, type StateKey } from '@angular/core';

/** Le versioni precedenti di una pagina legale, dall'archivio che il server scrive a ogni cambio del testo
 *  (`<POLICY_TRACKING_DIR>/legal-archive/<PageType>/<lingua>/<giorno>-<impronta8>.md`, `server/legal-versions.ts`). Le legge solo il
 *  server, durante il render della pagina (`?versioni` per l'elenco, `?versione=<id>` per un testo), e le passa al browser in
 *  TransferState: nessun endpoint, nessun percorso che arrivi dalla richiesta. Il link «Versioni precedenti» ricarica la pagina dal
 *  server per questo. Non è un obbligo di legge: è la prova, a chi legge, di quale testo valeva a una data. */

/** Identificativo di una versione: il nome del file d'archivio senza estensione, `<giorno>-<impronta8>`. Tutto ciò che non ha questa
 *  forma non è una versione, e non arriva mai al disco. */
export const LEGAL_ARCHIVE_ID = /^(\d{4}-\d{2}-\d{2})-([0-9a-f]{8})$/;

/** Una versione nell'elenco: id, giorno da cui è stata in vigore, e se è quella in vigore oggi. */
export interface LegalArchiveEntry { id: string; since: string; current: boolean }

/** Lettore dell'archivio, solo sul server: null se la pagina, la lingua o l'id non sono validi o la versione non c'è. */
export interface LegalArchiveReader {
    list(pageType: string, lang: string): LegalArchiveEntry[] | null;
    read(pageType: string, lang: string, id: string): { since: string; text: string } | null;
}

/** Il lettore dell'archivio: lo fornisce `app.config.server.ts`; nel browser null (i dati arrivano in TransferState). */
export const LEGAL_ARCHIVE = new InjectionToken<LegalArchiveReader | null>('LEGAL_ARCHIVE', { providedIn: 'root', factory: () => null });

/** Ciò che la pagina mostra al posto del testo in vigore: l'elenco, una versione, o una versione che l'archivio non ha. */
export type LegalArchiveView =
    | { kind: 'elenco'; entries: LegalArchiveEntry[] }
    | { kind: 'versione'; since: string; text: string }
    | { kind: 'assente' };

/** Chiave di TransferState della vista d'archivio di una pagina, lingua e richiesta (`''` = l'elenco). */
export const legalArchiveStateKey = (pageType: string, lang: string, id: string): StateKey<LegalArchiveView | null> =>
    makeStateKey<LegalArchiveView | null>(`br1_legal_archive:${pageType}|${lang}|${id}`);
