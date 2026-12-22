// Mette cielo e scritte sulle scene di copertine_giochi.py e salva le og 1200×630.
// node blender/copertine/componi.mjs <cartella delle scene> [uscita]
import { createRequire } from 'module';
import { pathToFileURL, fileURLToPath } from 'url';
import path from 'path';
const qui = path.dirname(fileURLToPath(import.meta.url));
const puppeteer = createRequire(path.join(qui, '../../package.json'))('puppeteer');
const scene = pathToFileURL(path.resolve(process.argv[2])).href;
const uscita = path.resolve(process.argv[3] ?? path.join(qui, '../../src/assets/files/og'));
const br = await puppeteer.launch({ headless: true, args: ['--allow-file-access-from-files'] });
const p = await br.newPage();
for (const g of ['umarell', 'burocrazia']) {
    await p.setViewport({ width: 1200, height: 630 });
    await p.goto(`${pathToFileURL(path.join(qui, 'giochi.html')).href}?g=${g}&dir=${encodeURIComponent(scene)}`, { waitUntil: 'load' });
    await p.screenshot({ path: path.join(uscita, `${g}.jpg`), type: 'jpeg', quality: 86 });
}
await br.close();
