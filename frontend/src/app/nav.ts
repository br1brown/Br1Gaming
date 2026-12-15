import type { ShellNavResolver } from './core/engine/shell-nav';
import { FooterField } from './core/engine/footer-content';
import { detectSocialKey } from './core/engine/components/social-link/social-networks';
import { PageType } from './site';

// Navigazione di header/footer: dato, non struttura del sito (per questo vive qui e non in
// site.ts, che descrive le pagine e le rotte).
// Provider di default, sincrono (nessuna API), con lo stesso builder addPage/addLink/addGroup che userebbe un resolver `async`:
// un menu dipendente da un'API la richiami con api = inject(ApiService);
export const navResolver: ShellNavResolver = {
    header: (h) => {
        h.addPage(PageType.CheFaccio);
        // Pagina con requiresAuth: compare da sé solo a chi è loggato (con requiresRole, solo a chi ha il ruolo).
        h.addPage(PageType.Impostazioni);
        h.addGroup('menuPolicy', g => {
            g.addPage(PageType.PrivacyPolicy);
            g.addPage(PageType.CookiePolicy);
            g.addPage(PageType.AccessibilityStatement);
            g.addGroup('menuLegale', sg => {
                sg.addPage(PageType.TermsOfService);
                sg.addPage(PageType.LegalNotice);
            });
        });
        h.addPage(PageType.Social);
    },

    // Pagine legali: fascia automatica dalla sezione `legal` di site.ts. Ogni `addGroup` è una colonna
    // (`addField` per l'identità, `addText` per testo). Definirlo qui RIMPIAZZA il footer di serie
    // (per tenerlo e aggiungere colonne: chiamare prima `defaultFooterResolver(f, ctx)`).
    footer: (f, ctx) => {
        f.addGroup('footerProgettoAzienda', g => {
            g.addField(FooterField.RagioneSociale);
            g.addField(FooterField.PartitaIva);
            g.addLink('githubDesc', 'https://github.com/br1brown/Br1WebEngine');
        });

        f.addGroup('socialNav', g => {
            g.addField(FooterField.Email);
            // I social non sono un FooterField: sono una scelta del progetto, non un dato che
            // l'engine può "indovinare" di voler mostrare per intero — qui filtriamo ctx.identity
            // (già risolta dall'engine, nessun fetch in più) sul solo profilo LinkedIn.
            const linkedin = ctx.identity?.social?.find(s => detectSocialKey(s.url) === 'linkedin');
            if (linkedin) g.addSocialLink(linkedin.url, linkedin.name);
        });
    },
};
