import { extendDesignSystem, type DesignSystemFactory } from '../../../core/engine/design-system-presets';
import { SystemFont } from '../../../core/engine/font-system';
import { cartaDesignSystem } from './engine/carta.design-system';

/** Il design system di QUESTA demo: estende `cartaDesignSystem` con le scelte che la
 *  distinguono — navbar fissa, breadcrumb sempre visibile, smoke decorativo, titoli in `Montserrat` sopra il
 *  `Merriweather` del corpo (un geometrico sui titoli e un serif da lettura nel testo). */
export const demoDesignSystem: DesignSystemFactory = extendDesignSystem(cartaDesignSystem, {
    colori: { brand: '#131e55' },
    navbar: { fissa: true },
    font: { titoli: SystemFont.Montserrat },
    breadcrumb: { show: true },
    // Lo smoke: parte dall'atmosfera `nebbia` (colore del brand, risolto per tono chiaro e scuro) e la rende più presente.
    smoke: (s) => s.atmosfera('nebbia').presenza('protagonista'),
    // Ruolo CUSTOM 'vetrina' (usato dalla pagina «Che faccio» in pages/app.pages.ts): niente breadcrumb solo lì, e un'atmosfera
    // sua, che parte da quella del sito (fra le due pagine le particelle sfumano). Rinominarlo qui senza aggiornare la pagina
    // fa fallire buildSite() al boot con un errore leggibile.
    ruoloPagina: {
        vetrina: { breadcrumb: { show: false }, smoke: (s) => s.atmosfera('foschia').colore('secondary') },
    },
});
