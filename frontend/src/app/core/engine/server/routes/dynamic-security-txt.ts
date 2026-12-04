import type { Request, Response } from 'express';
import { environment } from '../../../../../environments/environment';
import { serverEnv } from '../server-env';
import { ContactUrl } from '../../utils/contact-url';

/** Endpoint `/.well-known/security.txt` (RFC 9116): generato ad ogni richiesta, non al build.
 *  `Contact` è un dato di identità (`GET /identity`), modificabile senza redeploy (compare entro la
 *  scadenza della cache sotto); `Expires` è "adesso + 180 giorni" ad ogni richiesta (la RFC chiede meno
 *  di un anno), quindi non scade mai finché il sito riceve traffico. `Canonical` solo con un URL del sito
 *  in https: un indirizzo inventato o in chiaro dichiarerebbe canonico un file che non è questo.
 *  Nessun contatto configurato (email/telefono assenti) → 404: peggio pubblicarlo senza un modo
 *  reale di raggiungere qualcuno che non pubblicarlo affatto. */

interface IdentityContact {
    contatti?: { email?: string; telefono?: string };
}

/** Stesso pattern di `dynamic-sitemap.ts` (fetch diretto al backend, bypassando il proxy `/api/*`
 *  perché questo codice gira già lato server). Nessun `x-forwarded-for`: il file non dipende da chi lo
 *  chiede, e il backend conta queste richieste come del server Node. Per questo l'identità letta resta
 *  in memoria qualche minuto: una raffica di crawler non consuma il limite di richieste del sito. */
async function fetchIdentity(): Promise<IdentityContact | null> {
    const url = `${serverEnv.backend.origin}/identity`;
    try {
        const response = await fetch(url, {
            headers: { 'x-api-key': serverEnv.backend.apiKey },
            signal: AbortSignal.timeout(serverEnv.server.proxyTimeout),
        });
        if (!response.ok) return null;
        return await response.json() as IdentityContact;
    } catch {
        return null;
    }
}

/** Identità letta (o in lettura, così richieste simultanee ne fanno una sola) e quando scade: 5 minuti, 30 secondi
 *  se il backend non ha risposto, per ripubblicare presto il file dopo un guasto passeggero. */
const IDENTITY_TTL_MS = 5 * 60_000;
const IDENTITY_FAILURE_TTL_MS = 30_000;
let identityCache: { value: Promise<IdentityContact | null>; expiresAt: number } | null = null;

function cachedIdentity(): Promise<IdentityContact | null> {
    if (identityCache && identityCache.expiresAt > Date.now()) return identityCache.value;
    const entry = { value: fetchIdentity(), expiresAt: Number.POSITIVE_INFINITY };
    identityCache = entry;
    void entry.value.then(identity => {
        entry.expiresAt = Date.now() + (identity ? IDENTITY_TTL_MS : IDENTITY_FAILURE_TTL_MS);
    });
    return entry.value;
}

export async function securityTxtHandler(_req: Request, res: Response): Promise<void> {
    const identity = await cachedIdentity();
    const email = identity?.contatti?.email?.trim();
    const telefono = identity?.contatti?.telefono?.trim();

    if (!email && !telefono) {
        res.status(404).end();
        return;
    }

    const baseUrl = serverEnv.site.baseUrl.replace(/\/+$/, '');
    const expires = new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();
    // "ordered by preference" (RFC 9116): la lingua di default va per prima — `availableLanguages`
    // segue l'ordine di SupportedLanguages in global-settings.json, che non garantisce affatto che
    // la default sia la prima della lista (es. SupportedLanguages: ["en","it"] con default "it").
    const preferredLanguages = [
        environment.defaultLang,
        ...environment.availableLanguages.filter(lang => lang !== environment.defaultLang),
    ];
    const lines = [
        '# security.txt — RFC 9116',
        ...(email ? [`Contact: ${ContactUrl.mail(email)}`] : []),
        ...(telefono ? [`Contact: ${ContactUrl.phone(telefono)}`] : []),
        `Expires: ${expires}`,
        `Preferred-Languages: ${preferredLanguages.join(', ')}`,
        ...(baseUrl.startsWith('https://') ? [`Canonical: ${baseUrl}/.well-known/security.txt`] : []),
    ];

    res.set('Cache-Control', 'no-cache').type('text/plain').send(lines.join('\n') + '\n');
}
