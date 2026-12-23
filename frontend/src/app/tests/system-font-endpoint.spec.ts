/** Copre `systemFontHandler` DAL VIVO (funzione reale) con `node:fs` mockato — CI-safe fuori da un
 *  container Alpine. `vi.mock` non funziona su import relativi in `ng test` (solo su specificatori
 *  bare come `node:fs`), quindi il ramo custom dell'endpoint non è esercitato qui: solo dal vivo.
 *  Copre l'invariante che conta per il ramo SystemFont: ogni key/indice di un font DICHIARATO dal design
 *  system attivo risolve a un file, ogni altra combinazione (font del catalogo non dichiarato, key ignota,
 *  indice fuori range, path traversal) mai. Il font servito si legge dal sito, non si scrive a mano: lo
 *  spec vale per qualunque design system. Uno che non dichiara nessun SystemFont (solo font del progetto)
 *  salta i casi sul font servito e verifica che nessuna voce del catalogo esca. */
import '@angular/compiler'; // site.ts porta con sé librerie Angular compilate in parziale
import { describe, it, expect, vi } from 'vitest';
import { ContestoSito } from '../site';
import { SYSTEM_FONTS, SystemFont } from '../core/engine/font-system';
import { webFontFile } from '../core/engine/server/system-font-paths';

const SERVITO = ContestoSito.config.fonts.systemFonts[0];
const NON_DICHIARATO = Object.values(SystemFont).find(f => !ContestoSito.config.fonts.systemFonts.includes(f));
// Solo la faccia 0 del font servito "esiste" su disco: la 1 è dichiarata ma assente, vedi test dedicato.
// Il browser riceve il WOFF2 tagliato e convertito da generate:statics (fonts-web/), non il file del catalogo.
const FILE_SERVITO = SERVITO ? webFontFile(SERVITO, 0, 'latin') : '';
const knownFiles = new Set([
    FILE_SERVITO, ...(SERVITO ? [webFontFile(SERVITO, 0, 'altro')] : []),
    ...(NON_DICHIARATO ? [webFontFile(NON_DICHIARATO, 0, 'latin')] : []),
]);

vi.mock('node:fs', () => {
    const existsSync = (p: string): boolean => knownFiles.has(p);
    return { existsSync, default: { existsSync } };
});

function mockRes() {
    const state: { statusCode: number; headers: Record<string, string>; sentFile: string | null } = {
        statusCode: 200, headers: {}, sentFile: null,
    };
    // Il handler non guarda il disco per richiesta: un file che manca lo dice `sendFile` col suo callback, come Express.
    const res = {
        headersSent: false,
        status(code: number) { state.statusCode = code; return res; },
        setHeader(k: string, v: string) { state.headers[k] = v; },
        removeHeader(k: string) { delete state.headers[k]; },
        sendFile(p: string, _opts: object, cb?: (err?: Error) => void) {
            if (!knownFiles.has(p)) { cb?.(Object.assign(new Error('ENOENT'), { code: 'ENOENT' })); return; }
            state.sentFile = p;
            cb?.();
        },
        end() { /* no-op */ },
    };
    return { res, state };
}

/** I casi sul font servito: saltati, non falliti, se il sito non dichiara nessun SystemFont. */
const itServito = SERVITO ? it : it.skip;

async function callHandler(key: string | string[], index: string, subset = 'latin') {
    const { systemFontHandler } = await import('../core/engine/server/routes/system-font');
    const { res, state } = mockRes();
    await systemFontHandler({ params: { key, index, subset } } as never, res as never);
    return state;
}

describe('systemFontHandler — reachability e adversarial, sulla funzione REALE (non ricopiata)', () => {
    it('nessun SystemFont dichiarato (solo font del progetto): ogni voce del catalogo risponde 404', async () => {
        if (SERVITO) return;   // il caso col font servito lo coprono i test sotto
        for (const f of Object.values(SystemFont)) {
            const state = await callHandler(f, '0');
            expect(state.sentFile).toBeNull();
            expect(state.statusCode).toBe(404);
        }
    });

    itServito('SystemFont dichiarato (indice 0): sendFile sul suo WOFF2, Content-Type font/woff2, cache immutabile, 200', async () => {
        const state = await callHandler(SERVITO!, '0');
        expect(state.sentFile).toBe(FILE_SERVITO);
        expect(state.headers['Content-Type']).toBe('font/woff2');
        expect(state.headers['Cache-Control']).toContain('immutable');
        expect(state.statusCode).toBe(200);
    });

    itServito('l\'altro sottoinsieme della stessa faccia: il suo file, non quello latino', async () => {
        expect((await callHandler(SERVITO!, '0', 'altro')).sentFile).toBe(webFontFile(SERVITO!, 0, 'altro'));
    });

    itServito('sottoinsieme assente, sconosciuto o con un percorso: 404', async () => {
        for (const subset of ['', 'cyrillic', 'Latin', '../latin', 'latin/../../etc']) {
            const state = await callHandler(SERVITO!, '0', subset);
            expect(state.sentFile).toBeNull();
            expect(state.statusCode).toBe(404);
        }
    });

    it('SystemFont del catalogo NON dichiarato dal design system: 404 anche col file presente su disco', async () => {
        if (!NON_DICHIARATO) return;
        const state = await callHandler(NON_DICHIARATO, '0');
        expect(state.sentFile).toBeNull();
        expect(state.statusCode).toBe(404);
    });

    it('key sconosciuta (né SystemFont né un font custom del sito): 404, nessun sendFile', async () => {
        const state = await callHandler('nonexistent', '0');
        expect(state.sentFile).toBeNull();
        expect(state.statusCode).toBe(404);
    });

    itServito('indice fuori range su un SystemFont dichiarato: 404', async () => {
        expect((await callHandler(SERVITO!, '99')).statusCode).toBe(404);
    });

    itServito('indice negativo, non numerico, o non intero: 404 — guardia PRIMA di qualunque lookup su key valide', async () => {
        for (const index of ['-1', 'abc', '1.5', '']) {
            expect((await callHandler(SERVITO!, index)).statusCode).toBe(404);
        }
    });

    it('key vuota: 404', async () => {
        expect((await callHandler('', '0')).statusCode).toBe(404);
    });

    it('path traversal nella key: 404 — non risolve mai a un path fuori da fontsDir/fonts-web (nessun nome di file dall\'esterno, per costruzione)', async () => {
        for (const key of ['../../../etc/passwd', `${SERVITO}/../../../etc/passwd`, '..%2F..%2Fetc%2Fpasswd']) {
            expect((await callHandler(key, '0')).statusCode).toBe(404);
        }
    });

    itServito('case-mismatch sulla key: 404 — nessuna normalizzazione implicita', async () => {
        expect((await callHandler(SERVITO!.toLowerCase(), '0')).statusCode).toBe(404);
    });

    itServito('key come array (Express può darla string[] su alcune configurazioni di routing): prende il primo elemento', async () => {
        const state = await callHandler([SERVITO!, 'Noto'], '0');
        expect(state.sentFile).toBe(FILE_SERVITO);
    });

    itServito('file assente su disco per una key/indice altrimenti validi: 404 (mai un crash, mai un file inventato)', async () => {
        // L'indice 1 del font servito è dichiarato ma il suo file NON è fra quelli noti al mock di existsSync:
        // replica lo scenario reale "immagine Docker mal costruita".
        if (SYSTEM_FONTS[SERVITO!].faces.length < 2) return;
        const state = await callHandler(SERVITO!, '1');
        expect(state.sentFile).toBeNull();
        expect(state.statusCode).toBe(404);
    });
});
