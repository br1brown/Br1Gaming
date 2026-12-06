import { Directive, Signal, computed, input } from '@angular/core';

/** Base condivisa dalle famiglie "contatti" e "navigazione": semplici link (`<a href>`) con
 *  icona-badge e label opzionale, nessun servizio da iniettare. Il concreto fornisce
 *  href/glyph/color/displayLabel; il template, comune a tutti, è `base-link.component.html` (un `LinkBadgeComponent`). */
@Directive({
    host: {
        // Allineati al centro, non alla linea di base: un glifo grande (disco) o un logo immagine
        // non deve spostare il link di qualche pixel rispetto ai vicini.
        class: 'align-middle',
        '[class.d-inline-flex]': '!fullWidth()',
        '[class.d-flex]': 'fullWidth()',
        '[class.mw-100]': 'truncate()',
        '[style.min-width]': 'truncate() ? 0 : null',
    },
})
export abstract class BaseLinkComponent {
    /** Chiave i18n (o stringa letterale) per label e aria-label. */
    readonly label = input<string>();
    /** Mostra la label testuale accanto all'icona. */
    readonly showLabel = input(false);
    /** Mostra il CONTENUTO invece dell'etichetta (es. "xxx@pec.it" invece di "PEC"): leggibile senza
     *  cliccare. Implica testo visibile anche con `showLabel` false. */
    readonly showValue = input(false);
    /** Occupa tutta la larghezza del contenitore. */
    readonly fullWidth = input(false);
    /** Testo su una riga sola, tagliato con «…» se non ci sta (il testo intero resta nel `title`), allineato a
     *  sinistra anche con `fullWidth`. Di serie va a capo. */
    readonly truncate = input(false);

    /** Override opzionale: se fornita, al click esegue questa funzione invece di navigare (es. modale
     *  mail); `href` resta come fallback per no-JS, click destro e "copia indirizzo link". */
    readonly action = input<() => void | Promise<void>>();

    /** URL risolto da aprire. */
    abstract readonly href: Signal<string>;
    /** Classi FontAwesome del glifo (es. "fa-brands fa-whatsapp"). */
    abstract readonly glyph: Signal<string>;
    /** Colore brand della pastiglia (null = default del tema). */
    abstract readonly color: Signal<string | null>;
    /** Colore del glifo sulla pastiglia, come lo prescrive il brand (es. l'aereo di Telegram è
     *  bianco). `null` = lo sceglie `IconComponent` per contrasto: solo ripiego, per colori non censiti. */
    readonly glyphColor: Signal<string | null> = computed(() => null);
    /** Composizione glifo/pastiglia (`IconMode`): `disc` per i glifi che sono già un disco col
     *  marchio ritagliato. */
    readonly glyphMode: Signal<'glyph' | 'disc'> = computed(() => 'glyph');
    /** Logo a colori al posto del glifo, per i marchi che vietano il monocromatico. */
    readonly glyphImage: Signal<string | null> = computed(() => null);
    /** Sagoma SVG del progetto al posto del glifo, dipinta nel suo colore (`IconComponent.mask`). */
    readonly glyphMask: Signal<string | null> = computed(() => null);
    /** Label tradotta/derivata (es. "PEC"), usata anche come tooltip/aria. */
    abstract readonly displayLabel: Signal<string>;
    /** Contenuto leggibile (es. "xxx@pec.it", "+39…", handle). */
    abstract readonly content: Signal<string>;

    /** Testo secondo le due flag; con entrambe "Etichetta: valore", per disambiguare (es. PEC vs email). */
    readonly displayText: Signal<string> = computed(() => {
        const label = this.displayLabel();
        if (!this.showValue()) return label;
        const value = this.content();
        if (!value) return label;
        return this.showLabel() ? `${label}: ${value}` : value;
    });
    /** Se mostrare del testo accanto all'icona (label e/o contenuto). */
    readonly showText: Signal<boolean> = computed(() => this.showLabel() || this.showValue());
}
