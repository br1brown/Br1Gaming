import { closeSync, existsSync, mkdtempSync, openSync, readSync, writeFileSync } from 'node:fs';
import { execFileSync, type ExecFileSyncOptionsWithStringEncoding } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { escapeXml } from '../utils/html-escape';
import { serverEnv } from './server-env';
import { ContestoSito } from '../../../site';
import { closestFace, isSystemFont, systemFontServerStack, customFontServerFamilyStack, type FontChoice, type CustomFontDef } from '../font-system';

/** Percorso assoluto di una faccia di un font custom di progetto (`fontsDir` + nome file
 *  dichiarato in `CustomFontFace.file`) — solo risoluzione, nessuna verifica di esistenza (la fa
 *  chi legge, a runtime: `system-font.ts` per servire il file, qui sotto per `fc-scan`). */
export function customFontFacePath(fileName: string): string {
    return join(serverEnv.site.fontsDir, fileName);
}

/** Nome che fontconfig usa DAVVERO per il file (letto via `fc-scan`), non necessariamente la `family` dichiarata: Sharp/librsvg risolvono i font tramite fontconfig, non @font-face. `null` se la faccia regular manca o `fc-scan` fallisce. Memoizzata per `key` una volta per processo: un file sostituito sul volume `fonts/` si rilegge solo al riavvio.
 *  `fc-scan` stampa una riga per ogni faccia del file: un font variabile ne ha una per istanza nominata (Light, Regular, Bold…),
 *  e tutte insieme non sono un nome che fontconfig risolva. Vale la prima. */
const realFamilyCache = new Map<string, string | null>();
export function realServerFamily(def: CustomFontDef): string | null {
    if (realFamilyCache.has(def.key)) return realFamilyCache.get(def.key)!;
    const result = ((): string | null => {
        const file = closestFace(def.faces, 400)?.file;
        if (!file) return null;
        const path = customFontFacePath(file);
        if (!existsSync(path)) return null;
        try {
            const out = execFileSync('fc-scan', ['--format', '%{family[0]}\n', path], {
                encoding: 'utf8',
                stdio: ['ignore', 'pipe', 'ignore'],
            });
            return out.split('\n').map(line => line.trim()).find(line => line.length > 0) ?? null;
        } catch {
            return null;
        }
    })();
    realFamilyCache.set(def.key, result);
    return result;
}

/** WOFF e WOFF2: la libvips inclusa in sharp porta un FreeType suo, senza brotli né WOFF, che non li apre e passa al font
 *  successivo. Il `fc-match` di sistema li risolve lo stesso: per sapere cosa viene disegnato vanno saltati. */
export function isWebOnlyFont(path: string): boolean {
    try {
        const fd = openSync(path, 'r');
        try {
            const head = Buffer.alloc(4);
            readSync(fd, head, 0, 4, 0);
            const signature = head.toString('latin1');
            return signature === 'wOFF' || signature === 'wOF2';   // la firma, non l'estensione: conta il contenuto
        } finally {
            closeSync(fd);
        }
    } catch {
        return false;
    }
}

const FC_EXEC: ExecFileSyncOptionsWithStringEncoding = { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 4 * 1024 * 1024 };

/** Configurazione di fontconfig che vede i font come li vede sharp: quella di sistema, meno i file WOFF/WOFF2 (per
 *  contenuto, non per estensione). Saltarli a valle in `fc-match --sort` non basta: con un file in meno cambia anche
 *  l'ordine dei candidati, e un TTF gemello di un WOFF2 finiva dietro a un font di sistema. Scritta una volta per
 *  processo in una cartella temporanea; `null` se nessun file va escluso o se fontconfig non c'è. */
let sharpViewConfig: string | null | undefined;
function sharpFontconfigFile(): string | null {
    if (sharpViewConfig !== undefined) return sharpViewConfig;
    sharpViewConfig = null;
    try {
        const files = [...new Set(execFileSync('fc-list', ['--format', '%{file}\n'], FC_EXEC).split('\n').map(f => f.trim()))]
            .filter(f => f.length > 0 && isWebOnlyFont(f));
        if (files.length === 0) return null;
        const base = process.env['FONTCONFIG_FILE'] || '/etc/fonts/fonts.conf';
        const globs = files.map(f => `<glob>${escapeXml(f)}</glob>`).join('');
        const path = join(mkdtempSync(join(tmpdir(), 'fc-sharp-')), 'fonts.conf');
        writeFileSync(path, `<?xml version="1.0"?><!DOCTYPE fontconfig SYSTEM "fonts.dtd"><fontconfig>` +
            `<include ignore_missing="yes">${escapeXml(base)}</include><selectfont><rejectfont>${globs}</rejectfont></selectfont></fontconfig>`);
        sharpViewConfig = path;
    } catch {
        sharpViewConfig = null;
    }
    return sharpViewConfig;
}

/** File che librsvg (dentro sharp) disegnerà davvero per `family`, regular e grassetto: la risposta di fontconfig
 *  senza i font che sharp non apre, anche quando `family` non c'è o è un WOFF/WOFF2 e si ripiega su un altro font.
 *  `null` senza fontconfig (sviluppo fuori dal container). */
export function drawnFontFiles(family: string): { regular: string; bold: string } | null {
    // librsvg passa `font-family` a Pango, che divide l'elenco a ogni virgola, anche dentro le virgolette: «A, B» sono due
    // famiglie, A e B, e così le chiede a fontconfig. Nella sintassi dei suoi pattern `-` e `:` separano campi, e vanno protetti.
    const name = family.split(',').map(part => part.trim()).filter(part => part.length > 0)
        .map(part => part.replace(/[-:]/g, ch => `\\${ch}`)).join(',');
    if (!name) return null;
    try {
        const config = sharpFontconfigFile();
        const env = config ? { ...process.env, FONTCONFIG_FILE: config } : process.env;
        // --sort e il filtro restano come rete di sicurezza: un file escluso dalla configurazione non dovrebbe comparire.
        const match = (style: string): string => execFileSync('fc-match', ['--sort', '--format', '%{file}\n', `${name}:${style}`], { ...FC_EXEC, env })
            .split('\n').map(line => line.trim()).find(file => file.length > 0 && !isWebOnlyFont(file)) ?? '';
        const regular = match('weight=regular');
        const bold = match('weight=bold');
        return regular && bold ? { regular, bold } : null;
    } catch {
        return null;
    }
}

/** Stack CSS server per QUALUNQUE `FontChoice` (default o da `DesignSystemPreset.og.testo`): stessa correzione `fc-scan` in entrambi i casi, mai un font "di serie B". SystemFont risolve già per nome, CustomFontDef usa il nome vero se disponibile, altrimenti la family dichiarata. */
export function serverStackForChoice(choice: FontChoice): string {
    if (typeof choice === 'string') return systemFontServerStack(choice);
    return customFontServerFamilyStack(realServerFamily(choice) ?? choice.family);
}


/** Valida un font da `DesignSystemPreset.og.testo`: SystemFont sempre valido; CustomFontDef deve coincidere per `key` con un font custom del catalogo (`font.principale` o `font.aggiuntivi`), mai un font nuovo al volo. Ritorna sempre la definizione CANONICA registrata, null se non valido (il chiamante ripiega sul default). */
export function validateOgFontOverride(choice: FontChoice): FontChoice | null {
    if (typeof choice === 'string') return isSystemFont(choice) ? choice : null;
    if (choice == null || typeof choice !== 'object') return null;
    return ContestoSito.config.customFontsCatalog.find(c => c.key === choice.key) ?? null;
}
