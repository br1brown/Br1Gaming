import type { Request, Response } from 'express';
import { computeLegalFacts } from '../server-env';
import { CacheControl } from '../http-cache';
import { ensureLegalVersionsWatch } from '../legal-identity';

/** `/internal/legal-facts`: fatti per le pagine legali (installazione, sito coperto, finestra del rate
 *  limiting, data di ultimo aggiornamento di ogni pagina), gli stessi che l'SSR passa in TransferState a ogni
 *  pagina renderizzata dal server. Serve da scorta al browser sulle pagine senza SSR (`requiresAuth`): se il
 *  primo caricamento della sessione è una di quelle, TransferState non li ha mai avuti, e `PolicyComponent`
 *  li chiede qui prima di ricadere sul testo generico e sulla pagina senza data. Nessuna autenticazione, perché `computeLegalFacts` restituisce solo ciò
 *  che l'informativa scrive (vedi `LegalFacts`): chi legge la risposta sa quanto sa chi legge la pagina. */
export function legalFactsHandler(_req: Request, res: Response): void {
    ensureLegalVersionsWatch();
    res.set('Cache-Control', CacheControl.revalidate);
    res.json(computeLegalFacts());
}
