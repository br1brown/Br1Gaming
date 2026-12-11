import { emptyDesignSystem, extendDesignSystem, type DesignSystemFactory } from '../../../../core/engine/design-system-presets';
import { SystemFont } from '../../../../core/engine/font-system';

/** Preset pronto "Muro": sito fissato scuro, il brand STESSO è lo sfondo (`tinta: 'piena'`, quindi nessun
 *  pannello su nessuna pagina), navbar e footer sulla superficie della pagina. Font `LinuxLibertine`, un serif classico
 *  dalle capitali lapidarie, stesso file per sito e og:image: un muro è un unico materiale, un secondo font sui titoli
 *  ne spezzerebbe l'uniformità. */
export const muroDesignSystem: DesignSystemFactory = extendDesignSystem(emptyDesignSystem, {
    tono: { sito: 'dark' },
    navbar: { superficie: 'body' },
    colori: { tinta: 'piena' },
    elevazione: { pannello: 'superficie' },
    font: { principale: SystemFont.LinuxLibertine },
});
