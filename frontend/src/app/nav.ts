import { inject } from '@angular/core';
import { defaultFooterCopyright, type ShellNavResolver } from './core/engine/shell-nav';
import { ContestoSito, PageType } from './site';
import { TranslateService } from './core/engine/services/translate.service';
import { ApiService } from './core/services/api.service';
import type { GeneratorInfo } from './core/dto/generator.dto';
import type { StorySummary } from './core/dto/story.dto';
import { GIOCHI, STRUMENTI } from './pages/app.pages';

// Navigazione di header/footer: dato, non struttura del sito (per questo vive qui e non in
// site.ts — vedi ShellNavResolver in core/engine/shell-nav.ts).
export const navResolver: ShellNavResolver = {
    // Asincrono: generatori e storie arrivano dal catalogo backend (già ordinato per Info.Order/
    // Order), non da una lista di slug scritta a mano qui — aggiungere un generatore/una storia in
    // backend basta a farlo comparire in nav, senza toccare il frontend. `gen.name`/`story.title`
    // sono già in italiano (prodotto monolingua): passati come label letterale a `addPage`, non
    // come chiave i18n — `TranslateService.translate` ricade sulla chiave stessa se non la trova
    // in addon.it.json, quindi il nome del backend esce identico, senza warning (un solo lang).
    header: async (nav) => {
        const api = inject(ApiService);
        const [generators, stories] = await Promise.all([
            api.getGenerators().catch((): GeneratorInfo[] => []),
            api.getStories().catch((): StorySummary[] => []),
        ]);

        // Prima le sezioni della home nel suo ordine, poi gli strumenti (traduttore, app finte): se lo
        // spazio non basta, l'Engine sposta in «Altro» le ultime voci, e meglio loro che le sezioni.
        // Le «televendite» restano un vezzo della home: qui gli strumenti si dividono come i loro
        // indirizzi (/utility, /app). Una categoria con un solo strumento è un link diretto, una
        // tendina con una voce sola sarebbe un click in più; dal secondo torna una tendina, da sé.
        // Giochi e strumenti vengono dai registri di app.pages.ts, generatori e storie dal
        // backend: una voce nuova compare nel menu da sola. Il menu punta ai PageType, non ai path.
        nav.addGroup('generatori', (g) => {
            // Un solo PageType per tutti (playground /generatori/:slug).
            generators.forEach(gen =>
                g.addPage(PageType.Generatore, { params: { slug: gen.slug }, label: gen.name }));
            // In fondo i Piaciuti: le frasi dei generatori salvate col cuoricino.
            g.addPage(PageType.Piaciuti);
        });
        nav.addGroup('storie', (g) => {
            stories.forEach(story =>
                g.addPage(PageType.Storia, { params: { slug: story.slug }, label: story.title }));
        });
        nav.addGroup('giochi', (g) => {
            GIOCHI.forEach(c => g.addPage(c.pageType, { label: c.nome }));
        });
        ([['utility', 'utility'], ['app', 'appFinte']] as const).forEach(([categoria, titolo]) => {
            const strumenti = STRUMENTI.filter(s => s.categoria === categoria);
            if (strumenti.length === 1) {
                nav.addPage(strumenti[0].pageType, { label: strumenti[0].nomeMenu ?? strumenti[0].nome });
            } else if (strumenti.length > 1) {
                nav.addGroup(titolo, (g) => strumenti.forEach(s => g.addPage(s.pageType, { label: s.nomeMenu ?? s.nome })));
            }
        });
    },

    // Le pagine legali stanno nella fascia accanto al copyright, quella di serie dell'Engine
    // (`legalStrip` non è ridefinito qui), derivata da `legal` di site.ts.
    // Definire questa proprietà RIMPIAZZA per intero il footer di default dell'Engine
    // (`defaultFooterResolver`, societari/legali/contatti/orari/social): scelta deliberata di
    // tenerlo minimale (solo link GitHub), anche ora che `data/identity.json` esiste.
    // Un mattoncino senza titolo, centrato: il solo link sopra la riga del copyright.
    footer: (f) => {
        f.addGroup('', g => g.addLink('githubDesc', 'https://github.com/br1brown/Br1Gaming'), { itemClass: 'text-center' });
    },

    // Riga «small print»: il copyright di serie dell'Engine più l'avviso di parodia. L'app «Etero in Affitto» è finta e la
    // sua pagina di pagamento non invia né salva niente: lo dice in ogni pagina con il footer (il checkout, nudo, non ne ha).
    footerCopyright: () => {
        const translate = inject(TranslateService);
        const base = defaultFooterCopyright(ContestoSito.config.appName, new Date().getFullYear(), key => translate.translate(key));
        return `${base} | ${translate.translate('footerParodia')}`;
    },
};
