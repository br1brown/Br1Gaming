import { emptyDesignSystem, extendDesignSystem, type DesignSystemFactory } from '../../../../core/engine/design-system-presets';
import { SystemFont } from '../../../../core/engine/font-system';

/** Preset pronto "Carta": tono dall'OS, pannello chiaro, font `Merriweather` — serif da lettura disegnato per lo
 *  schermo, la pagina stampata più che l'autorità di un'iscrizione (quella è `LinuxLibertine`, `muro`), stesso file per
 *  sito e og:image. Un font diverso sui titoli: `font.titoli`, estendendo il preset con `extendDesignSystem`. */
export const cartaDesignSystem: DesignSystemFactory = extendDesignSystem(emptyDesignSystem, {
    tono: { pannello: 'light' },
    font: { principale: SystemFont.Merriweather },
});
