import { inject } from '@angular/core';
import { ApiService } from '../../services/api.service';
import type { ContentLoader, ContentLoaderContext, ContentLoaderResult } from '../loader-info';

/** Un `contentLoader` che riceve già l'`ApiService` del progetto: `contentLoader: withApi(async (ctx, api) => ({ content: await api.getX() }))`.
 *  Sta nell'Engine e non in `site.ts` perché i file di area (`pages/*.pages.ts`) sono importati da `site.ts`: importarlo da lì
 *  sarebbe un ciclo. `ApiService` è un file a contratto fisso, già letto dall'Engine (`PageBaseComponent.api`). */
export function withApi(loaderFn: (ctx: ContentLoaderContext, api: ApiService) => Promise<ContentLoaderResult>): ContentLoader {
    return (ctx) => loaderFn(ctx, inject(ApiService));
}
