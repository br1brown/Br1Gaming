import { campionario, extendDesignSystem, NAKED_CHROME, type DesignSystemFactory } from '../../../core/engine/design-system-presets';
import { SystemFont } from '../../../core/engine/font-system';
import { notteDesignSystem } from './engine/notte.design-system';

/** I colori di Br1Gaming, dichiarati una volta e usati per riferimento. `ghiaccio` è il brand
 *  (`colori.brand`). */
const c = campionario({
    ghiaccio:   '#38bdf8',   // il brand: accento (link, pulsanti, smoke), non sfondo
    inchiostro: '#0b1320',   // blu notte: da qui nasce la famiglia di superfici
    ocra:       '#e3b505',   // il giallo del logo, schiarito per reggere sul buio
    fosforo:    '#39ff14',   // il verde di lombroso
    menta:      '#7fe0a0',   // la sezione dei generatori in home
    rosa:       '#ff9ec4',   // la sezione delle storie in home
});

/** Design system di Br1Gaming — «arcade notturno»: parte da `notte` (sito fissato scuro) con sfondo
 *  blu inchiostro e il contenuto sulla superficie (niente pannello salvo il ruolo `storia`), così il brand
 *  azzurro colora gli accenti senza invadere lo sfondo. Noto per leggere, Barlow per i titoli, Liberation Mono
 *  per il codice e per i tocchi da terminale (`.font-terminale`, `--bs-font-terminale`). */
export const br1gamingDesignSystem: DesignSystemFactory = extendDesignSystem(notteDesignSystem, {
    colori: {
        brand: c.ghiaccio,
        campioni: c,
        sfondo: c.inchiostro,
        palette: {
            primary: c.ghiaccio,  // azioni nel ghiaccio del brand
            secondary: c.ocra,
            fosforo: c.fosforo,   // → .btn-fosforo, .text-fosforo…
            menta: c.menta,
            rosa: c.rosa,
        },
    },
    font: {
        principale: SystemFont.Noto,
        // Titoli in Barlow, stretto e tecnico come un'insegna da sala giochi, serrato e in grassetto.
        titoli: SystemFont.Barlow,
        // Liberation Mono due volte: il codice (`mono`) e la voce `terminale`, per il nome del sito e le etichette.
        mono: SystemFont.LiberationMono,
        aggiuntivi: { terminale: SystemFont.LiberationMono },
        stile: {
            titoli: { fontWeight: 700, letterSpacing: '-0.04em', lineHeight: 0.98, textWrap: 'balance' },
            terminale: { textTransform: 'uppercase', letterSpacing: '0.08em' },
        },
    },
    // Bottoni a pillola col testo in grassetto: il gettone, non il modulo.
    bottoni: { forma: 'pillola', stile: { fontWeight: 700, letterSpacing: '0.01em' } },
    // Il contenuto sta sulla superficie, non su un foglio: il pannello lo accende solo il ruolo `storia`.
    elevazione: { angoli: 'tondi', ombra: 'sospesa', pannello: 'superficie' },
    movimento: 'morbido',
    impaginazione: { densita: 'normale', sottoNavbar: 'minimo' },
    // Il nome del sito in navbar come una riga di terminale.
    navbar: { superficie: 'body', fissa: true, marchio: { font: 'terminale' } },
    // Footer minimale: niente colonna del marchio, la descrizione del sito resta nella riga in fondo.
    footer: { marchio: false },
    // Anteprima social: il titolo nel font del corpo.
    og: {
        testo: ({ title, subtitle }) => ({ title, subtitle, font: SystemFont.Noto }),
    },
    fab: { tornaSuSoglia: 'tardiva' },
    // Il colore di serie dello smoke è il brand (il ghiaccio), risolto per tono.
    smoke: (s) => s.atmosfera('nebbia').presenza(0.7),
    ruoloPagina: {
        // La home espone già tutto come sezioni.
        home: { navbar: { show: false } },
        storia: { pannello: true, smoke: false },
        // Il singolo generatore: parametri e link stanno sulla pagina senza pannello, quindi niente dietro.
        // Elenco e Piaciuti lo smoke ce l'hanno: lì il testo sta nelle schede.
        generatore: { smoke: false },
        // Etero in Affitto: ha già le sue macchie di colore dietro al titolo, e tanto testo da leggere.
        landing: { smoke: false },
        // Minigiochi a schermo pieno con la navbar (duce-non-duce).
        giochini: { fitViewport: true },
        // Giochi senza navbar né footer, tutto lo schermo alla scena (umarell, burocrazia).
        cantiere: { ...NAKED_CHROME, fitViewport: true },
        // Lombroso: senza footer ma senza fitViewport, perché il verdetto ha lunghezza variabile e la pagina
        // deve scorrere da sé invece di bloccarsi all'altezza del viewport.
        NoFooter: { footer: { show: false } },
    },
});
