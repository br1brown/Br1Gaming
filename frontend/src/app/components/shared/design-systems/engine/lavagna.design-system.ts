import { emptyDesignSystem, extendDesignSystem, type DesignSystemFactory } from '../../../../core/engine/design-system-presets';
import { SystemFont } from '../../../../core/engine/font-system';

/** Preset pronto "Lavagna": tono dall'OS, pannello sempre scuro — mirror di `carta`. Font `JetBrainsMono`, un
 *  monospazio da terminale, anche per il codice: scrittura tecnica, non prosa da libro. Stesso file per sito e
 *  og:image. Un secondo font sui titoli romperebbe l'allineamento a griglia che è il punto del monospazio. */
export const lavagnaDesignSystem: DesignSystemFactory = extendDesignSystem(emptyDesignSystem, {
    tono: { pannello: 'dark' },
    font: { principale: SystemFont.JetBrainsMono, mono: SystemFont.JetBrainsMono },
});
