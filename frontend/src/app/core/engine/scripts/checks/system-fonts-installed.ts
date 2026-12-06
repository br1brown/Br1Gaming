/** Verifica che ogni faccia dei `SystemFont` da controllare, e il font emoji (`EMOJI_FONT_FILE`), sia il font dichiarato
 *  e si registri nel motore che disegna le og:image (`server/canvas-fonts.ts`, @napi-rs/canvas). Due controlli:
 *  - identità: famiglia, peso e stile letti dal file (tabelle name e OS/2, `fontIdentity`) coincidono con la dichiarazione.
 *    Un file che si apre ma è un altro font (un pacchetto Alpine che cambia contenuto o percorso, una faccia scambiata)
 *    darebbe al sito e alle og:image un font diverso da quello che l'enum promette;
 *  - registrazione: il file si apre come font nel canvas.
 *  Quali `SystemFont`: di serie quelli del design system attivo, gli stessi i cui pacchetti il Dockerfile ha appena
 *  installato (`scripts/build/font-packages.ts`); con `--tutti` l'intero catalogo, che il job «Catalogo font» della CI
 *  installa per intero. È la garanzia di contratto dei `SystemFont`: un fallimento qui è quasi sempre un pacchetto Alpine
 *  che ha cambiato nome o percorso da una release all'altra, o una voce nuova di `SYSTEM_FONTS` scritta male. Uso:
 *  tsx system-fonts-installed.ts [--tutti], invocato dal Dockerfile (RUN, stage di build): fallisce fuori dal container
 *  per definizione, di proposito non cablato nel gate "frontend" bare in CI. I font custom del progetto non sono qui:
 *  arrivano col volume `fonts/` all'avvio, e li verifica il server prima di ascoltare (`OG_FONTS_STRICT`). */
import '@angular/compiler'; // richiesto per importare site.ts (ContestoSito) fuori da un bootstrap Angular — stesso pattern di generate-statics.ts
import { readFileSync } from 'node:fs';
import { EMOJI_FONT_FILE, SYSTEM_FONTS, SystemFont, systemFontPackages } from '../../font-system';
import { registerCanvasFonts } from '../../server/canvas-fonts';
import { fontIdentity, readTables } from '../../server/sfnt-tables';

async function main(): Promise<void> {
    const tutti = process.argv.includes('--tutti');
    const fonts: readonly SystemFont[] = tutti
        ? Object.values(SystemFont)
        : (await import('../../../../site')).ContestoSito.config.fonts.systemFonts;
    const failures: string[] = [];

    const expected = [
        ...fonts.flatMap(key => SYSTEM_FONTS[key].faces.map(face => ({
            label: `SystemFont.${key}`, family: SYSTEM_FONTS[key].family, ...face,
        }))),
        { label: 'font emoji', family: 'Noto Color Emoji', file: EMOJI_FONT_FILE, weight: 400, style: 'normal' as const },
    ];
    for (const face of expected) {
        const where = `${face.label} (${face.weight} ${face.style}): ${face.file}`;
        try {
            const id = fontIdentity(readTables(readFileSync(face.file)));
            const italic = face.style === 'italic';
            if (id.family !== face.family || id.weight !== face.weight || id.italic !== italic) {
                failures.push(`${where} è «${id.family}» ${id.weight}${id.italic ? ' italic' : ''}, ` +
                    `atteso «${face.family}» ${face.weight}${italic ? ' italic' : ''}`);
            }
        } catch (err) {
            failures.push(`${where} non leggibile (${(err as Error).message})`);
        }
    }

    const { registered, failures: notRegistered } = registerCanvasFonts(fonts, [], file => file);
    failures.push(...notRegistered);

    if (failures.length > 0) {
        for (const line of failures) console.error(`[system-fonts-check] ${line}`);
        console.error(
            `[system-fonts-check] ${failures.length} problemi su ${expected.length} facce — i file installati dai pacchetti ` +
            `Alpine (${systemFontPackages(fonts).join(' ')}) non sono quelli che SYSTEM_FONTS dichiara. Se un pacchetto ha ` +
            `cambiato nome o percorso, aggiorna la sua voce (pacchetto, file) in SYSTEM_FONTS, o EMOJI_FONT_FILE, in font-system.ts.`
        );
        process.exit(1);
    }

    console.log(`[system-fonts-check] OK — ${registered} facce (${fonts.length} SystemFont${tutti ? ', l\'intero catalogo,' : ''} ` +
        `e il font emoji): famiglia, peso e stile come dichiarati, tutte registrate`);
}

void main();
