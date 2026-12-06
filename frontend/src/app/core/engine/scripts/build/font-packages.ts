/** Scrive in `<file>` i pacchetti Alpine dei font da installare nel container, separati da spazio: quelli dei `SystemFont` che il
 *  design system attivo dichiara (`ContestoSito.config.fonts.systemFonts`) più il font emoji delle og:image. Il
 *  Dockerfile li passa ad `apk add` nello stage di build e in quello runtime: un font del catalogo che il sito non usa
 *  non entra nell'immagine. Con `--tutti` scrive i pacchetti dell'intero catalogo (job «Catalogo font» della CI).
 *  Un file e non lo stdout: un log di site.ts finirebbe fra i pacchetti. Uso: tsx font-packages.ts [--tutti] <file>
 *
 *  Accanto, in `<file>.files`, i file di quei font che il sito usa davvero, uno per riga: un pacchetto porta spesso più
 *  famiglie o più pesi di quelli dichiarati (`font-fira` ha Fira Sans, Mono, Code e Condensed in tutti i pesi, 43 MB per
 *  quattro facce), e lo stage runtime toglie gli altri file dopo `apk add`. */
import '@angular/compiler'; // richiesto per importare site.ts (ContestoSito) fuori da un bootstrap Angular — stesso pattern di generate-statics.ts
import { writeFileSync } from 'node:fs';
import { EMOJI_FONT_FILE, SYSTEM_FONTS, SystemFont, systemFontPackages } from '../../font-system';

async function main(): Promise<void> {
    const out = process.argv.slice(2).find(arg => !arg.startsWith('--'));
    if (!out) throw new Error('[font-packages] manca il file di destinazione: tsx font-packages.ts [--tutti] <file>');
    const fonts = process.argv.includes('--tutti')
        ? Object.values(SystemFont)
        : (await import('../../../../site')).ContestoSito.config.fonts.systemFonts;
    writeFileSync(out, systemFontPackages(fonts).join(' ') + '\n');
    const files = [...fonts.flatMap(key => SYSTEM_FONTS[key].faces.map(face => face.file)), EMOJI_FONT_FILE];
    writeFileSync(`${out}.files`, [...new Set(files)].sort().join('\n') + '\n');
}

void main();
