/** Margine dal bordo inferiore del viewport quando si calcola il tetto d'altezza di un pannello di navigazione. */
const VIEWPORT_MARGIN = 16;
/** Sotto questa soglia non ha senso comprimere oltre: meglio uno scroll leggibile (poche righe
 *  visibili + indicazione che continua) che un pannello schiacciato a un dito di altezza. */
const MIN_HEIGHT = 160;

/** Il tetto d'altezza di un pannello che si apre a partire da `fromY` (px dal bordo alto del viewport), nella proprietà CSS `property`:
 *  lo spazio libero reale fino al fondo, non un vh fisso, così il pannello scorre al suo interno invece di sforare la pagina. */
export function setPanelMaxHeight(panel: HTMLElement, fromY: number, property: `--${string}`): void {
    const available = window.innerHeight - fromY - VIEWPORT_MARGIN;
    panel.style.setProperty(property, `${Math.max(available, MIN_HEIGHT)}px`);
}
