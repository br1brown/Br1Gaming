import type { Request, Response } from 'express';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { environment } from '../../../../../environments/environment';
import { ContestoSito } from '../../../../site';
import { browserDistFolder } from '../server-paths';
import { encodePath } from '../../services/sitemap-xml';
import { createRevalidatingCache } from '../revalidating-cache';
import { allSitemapEntries, publicBaseUrl, sitemapCacheOptions } from '../dynamic-entries';
import { CacheControl } from '../http-cache';
import { sendProblem } from '../problem';

/** Endpoint `/llms.txt`: le pagine della sitemap (statiche e dinamiche) in Markdown, col titolo e la descrizione tradotti
 *  nella loro lingua. Stessa cache e stessa invalidazione della sitemap (`POST /internal/revalidate-sitemap`). */

/** I testi del build per una lingua (`basic`, poi `addon` che vince), letti una volta; null se il build non li ha su disco (`ng serve`). */
const llmsCatalogs = new Map<string, Promise<Record<string, string> | null>>();
function readCatalogs(lang: string): Promise<Record<string, string> | null> {
    let catalogs = llmsCatalogs.get(lang);
    if (!catalogs) {
        const read = (file: string) => readFile(join(browserDistFolder, 'assets', 'i18n', file), 'utf-8')
            .then(text => JSON.parse(text) as Record<string, string>)
            .catch(() => null);
        catalogs = Promise.all([read(`basic.${lang}.json`), read(`addon.${lang}.json`)])
            .then(([basic, addon]) => basic || addon ? { ...basic, ...addon } : null);
        llmsCatalogs.set(lang, catalogs);
    }
    return catalogs;
}

/** Un testo su una riga sola: gli a capo e gli spazi ripetuti diventano uno spazio. */
const oneLine = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** Una chiave i18n (o un testo scritto com'è) tradotta col catalogo; senza catalogo `null`, perché chiave e testo non si distinguono. */
function catalogText(catalog: Record<string, string> | null, keyOrText: string | undefined): string | null {
    if (!catalog || typeof keyOrText !== 'string' || !keyOrText.trim()) return null;
    const translated = catalog[keyOrText];
    return oneLine(typeof translated === 'string' && translated.trim() ? translated : keyOrText) || null;
}

async function computeLlmsTxt(): Promise<string> {
    const entries = await allSitemapEntries();
    const baseUrl = publicBaseUrl();
    const desc = oneLine(environment.config.description?.[environment.defaultLang] ?? '');

    const items: string[] = [];
    for (const entry of entries) {
        const catalog = await readCatalogs(entry.lang);
        // Nome: il titolo della pagina; una voce dinamica (`groupKey`) ha quello del modello, uguale per tutte, e prende il path.
        const title = entry.groupKey ? null : catalogText(catalog, ContestoSito.getPageInfo(entry.pageType, entry.lang)?.title);
        const name = (title ?? entry.path).replace(/[\\[\]]/g, '\\$&');
        const description = catalogText(catalog, entry.description);
        items.push(`- [${name}](${baseUrl}${encodePath(entry.path)})${description ? `: ${description}` : ''}`);
    }

    const lines = [
        `# ${environment.appName}`,
        '',
        ...(desc ? [`> ${desc}`, ''] : []),
        '## Pagine',
        ...items,
    ];

    return lines.join('\n') + '\n';
}

/** Il testo di llms.txt: con il backend giù ma una cache scaduta ancora in memoria, meglio quella di un 500. */
export const llmsTxt = createRevalidatingCache(computeLlmsTxt, { ...sitemapCacheOptions, staleOnError: true, label: 'llms.txt' });

export async function dynamicLlmsTxtHandler(_req: Request, res: Response): Promise<void> {
    res.set('Cache-Control', CacheControl.revalidate);
    try {
        res.type('text/plain').send(await llmsTxt.get());
    } catch {
        sendProblem(res, 500, 'Errore nella generazione di llms.txt.', { noStore: true });
    }
}
