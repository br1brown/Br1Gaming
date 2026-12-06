import { emptyDesignSystem, extendDesignSystem, type DesignSystemFactory } from '../../../../core/engine/design-system-presets';
import { SystemFont } from '../../../../core/engine/font-system';

/** Preset pronto "Aria": i default dell'Engine — tono dall'OS, pannello chiaro — più l'unica scelta che un design
 *  system deve sempre fare, il font: `SourceSans`, un sans neutro e arioso pensato per lo schermo, con il suo
 *  monospazio gemello (`SourceCodePro`) per il codice. È il design system di chi non ne sceglie uno; si estende con
 *  `extendDesignSystem` o si copia in un file di progetto. */
export const ariaDesignSystem: DesignSystemFactory = extendDesignSystem(emptyDesignSystem, {
    font: { principale: SystemFont.SourceSans, mono: SystemFont.SourceCodePro },
});
