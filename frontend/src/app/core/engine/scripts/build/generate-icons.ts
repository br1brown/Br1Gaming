/** Genera le icone del sito dal favicon dichiarato in mapping.json, in public/icons/ (non
 *  tracciati da git). Gira in automatico nei pre-hook (prestart/predev/prebuild): favicon/
 *  Apple Touch Icon e icona maskable. */

import '@angular/compiler'; // richiesto per importare site.ts (ContestoSito) fuori da un bootstrap Angular — stesso pattern di generate-statics.ts
import { existsSync, mkdirSync, readFileSync } from 'fs';
import { join } from 'path';
import sharp from 'sharp';
import { ContestoSito } from '../../../../site';
import { hexToRgb } from '../../utils/color';

const ROOT = join(__dirname, '../../../../../../');
const ASSETS_DIR = join(ROOT, 'src', 'assets', 'files');
const ICONS_DIR = join(ROOT, 'public', 'icons');
const MASKABLE_SAFE_ZONE = 0.8;

type RawMappingEntry = string | { file: string;[key: string]: unknown };

type Treatment =
    /** Resize semplice, trasparenza dell'originale preservata (favicon del tab). */
    | 'transparent'
    /** Sfondo brand pieno, artwork a bordo pieno — niente trasparenza, niente riduzione. */
    | 'opaque-full-bleed'
    /** Sfondo brand pieno + artwork ridotta al safe-zone (maskable/Apple Touch: niente
     *  trasparenza E niente contenuto a ridosso del bordo, che un masking adattivo taglierebbe). */
    | 'opaque-safe-zone';

type IconSpec = { file: string; size: number; treatment: Treatment };

// Deve restare in sync con l'array `icons` di generate-statics.ts (manifest.webmanifest) e con
// il `<link rel="apple-touch-icon">` di index.html.
const ICONS: IconSpec[] = [
    { file: 'icon-192x192.png', size: 192, treatment: 'transparent' },
    { file: 'icon-512x512.png', size: 512, treatment: 'opaque-full-bleed' },
    { file: 'icon-512x512-maskable.png', size: 512, treatment: 'opaque-safe-zone' },
    { file: 'apple-touch-icon-180x180.png', size: 180, treatment: 'opaque-safe-zone' },
];

function resolveFaviconPath(): string {
    const mappingPath = join(ROOT, 'src', 'assets', 'mapping.json');
    const raw = JSON.parse(readFileSync(mappingPath, 'utf-8')) as Record<string, RawMappingEntry>;
    const entry = raw['favIcon'];
    if (!entry) throw new Error('[icons] Chiave "favIcon" non trovata in mapping.json');
    const filename = typeof entry === 'string' ? entry : entry.file;
    return join(ASSETS_DIR, filename);
}

/** Colore brand per lo sfondo delle icone a safe-zone: `colori.brand` del design system attivo, già validato come hex
 *  (#RGB o #RRGGBB) — la stessa fonte di `generate-statics.ts` e `og-preview.ts`. */
function resolveBrandColor(): { r: number; g: number; b: number } {
    return hexToRgb(ContestoSito.config.aspetto.colori.brand);
}

async function main(): Promise<void> {
    const faviconPath = resolveFaviconPath();

    if (!existsSync(faviconPath)) {
        // Errore duro (non un warning silenzioso): la chiave "favIcon" è dichiarata in
        // mapping.json ma il file non esiste sul disco. Proseguire lascerebbe il sito senza
        // favicon/icone (404 su index.html, manifest e anteprime social) senza che il build
        // se ne accorga.
        throw new Error(`[icons] File favicon non trovato: ${faviconPath} (dichiarato come "favIcon" in mapping.json)`);
    }

    mkdirSync(ICONS_DIR, { recursive: true });

    // sharp è una dipendenza di produzione: un suo errore ferma il build, invece di ripiegare su copie della favicon.
    const brand = resolveBrandColor();
    for (const { file, size, treatment } of ICONS) {
        const dest = join(ICONS_DIR, file);
        if (treatment === 'transparent') {
            // `contain`, come le altre: il ritaglio di serie (`cover`) taglierebbe i lati di una favicon non quadrata.
            await sharp(faviconPath).resize(size, size, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).toFile(dest);
            console.log(`[icons] Generata ${file} (${size}x${size}): ${dest}`);
            continue;
        }

        // 'opaque-full-bleed' riempie l'intero canvas (nessuna safe-zone), 'opaque-safe-zone'
        // riduce l'artwork all'80% prima di comporla — in entrambi i casi su sfondo brand pieno.
        const inner = treatment === 'opaque-safe-zone' ? Math.round(size * MASKABLE_SAFE_ZONE) : size;
        const foreground = await sharp(faviconPath)
            .resize(inner, inner, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .toBuffer();
        await sharp({
            create: { width: size, height: size, channels: 4, background: { ...brand, alpha: 1 } },
        })
            .composite([{ input: foreground, gravity: 'center' }])
            .png()
            .toFile(dest);
        const label = treatment === 'opaque-safe-zone' ? `safe-zone ${Math.round(MASKABLE_SAFE_ZONE * 100)}% su sfondo brand` : 'sfondo brand, bordo pieno';
        console.log(`[icons] Generata ${file} (${size}x${size}, ${label}): ${dest}`);
    }
}

main().catch(err => {
    console.error('[icons] ERRORE:', err);
    process.exit(1);
});
