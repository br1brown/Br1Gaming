import { environment } from '../../../environments/environment';

/** Costanti della pipeline asset dell'Engine — vivono qui e non in app.config.ts perché consumate
 *  dall'Engine stesso (AssetService, AssetDirective, proxy SSR, image processing): la fonte di
 *  verità deve stare dentro `core/engine/`, non in un file di bootstrap che l'Engine importerebbe
 *  all'insù. */

/** Whitelist fissa delle larghezze consentite per l'ottimizzazione immagini — Engine, non
 *  configurabile per progetto. Condivisa col backend C#: allineata a `EngineBlobController.AllowedWebOptSizes`,
 *  controllata da `scripts/test/webopt-sizes-check.sh`. */
export const ALLOWED_WIDTHS = [125, 320, 480, 512, 640, 768, 1024, 1080, 1366, 1600, 1920] as const;

/** Prefisso delle API (`Api.Prefix` di global-settings.json, compilato in environment.ts): proxy Express e browser. */
export const API_PREFIX = environment.apiPrefix;

/** Percorsi `/cdn-cgi/*` che il server Node serve da sé (`server/server.ts`) e che il codice del browser e dell'SSR
 *  costruisce (`AssetService`, `PageMetaService`, `fontFaceUrl` in `font-system.ts`): un nome solo per i due lati. */
export const CdnCgi = {
    asset: '/cdn-cgi/asset',
    preview: '/cdn-cgi/preview',
    /** I file dei font del design system: `/cdn-cgi/font/<key>/<faccia>/<sottoinsieme>`. */
    font: '/cdn-cgi/font',
} as const;

/** Percorsi `/internal/*` del server Node: chiamati dal browser (`legalFacts`), dal backend (`revalidateSitemap`) o dagli
 *  audit della CI (`dynamicAuditPaths`), mai pagine del sito. */
export const InternalPaths = {
    legalFacts: '/internal/legal-facts',
    revalidateSitemap: '/internal/revalidate-sitemap',   // lo chiama il backend: `SecurityDefaults.RevalidateSitemapPath`, stesso valore
    dynamicAuditPaths: '/internal/dynamic-audit-paths',
} as const;

/** Stato del server Node, per il monitoraggio e il preflight del deploy. */
export const HEALTH_PATH = '/health';

/**
 * Tipo derivato dalla whitelist per l'utilizzo nei parametri dei componenti/servizi.
 */
export type AssetWidth = typeof ALLOWED_WIDTHS[number];
