import { createHash } from 'node:crypto';
import { readFile, stat } from 'node:fs/promises';

/** Impronta di un contenuto: i primi `length` caratteri esadecimali (al più 40) dello SHA-1 dei byte. Entra nella chiave
 *  delle copie su disco, nell'ETag e negli URL delle og:image: dipende solo dal contenuto, non da mtime o macchina. Una
 *  regola sola per tutto il server, cambia solo la lunghezza: 12 per le copie e gli ETag, di più dove le chiavi sono tante
 *  (le anteprime), di meno dove finisce in un URL (`d` delle og:image). */
export function contentFingerprint(data: string | Buffer, length = 12): string {
    return createHash('sha1').update(data).digest('hex').slice(0, length);
}

/** Impronte già calcolate per file, valide finché mtime e dimensione restano quelli: il file si
 *  rilegge la prima volta e dopo ogni modifica, non a ogni richiesta. Le chiavi sono i file di
 *  `mapping.json`, quindi la mappa resta piccola. */
const memo = new Map<string, { mtimeMs: number; size: number; fingerprint: string }>();

/** Impronta del contenuto di un file sorgente su disco (vedi {@link contentFingerprint}). */
export async function fileFingerprint(path: string): Promise<string> {
    const { mtimeMs, size } = await stat(path);
    const known = memo.get(path);
    if (known && known.mtimeMs === mtimeMs && known.size === size) return known.fingerprint;
    const fingerprint = contentFingerprint(await readFile(path));
    memo.set(path, { mtimeMs, size, fingerprint });
    return fingerprint;
}
