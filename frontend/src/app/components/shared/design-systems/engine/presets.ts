import type { DesignSystemFactory } from '../../../../core/engine/design-system-presets';
import { ariaDesignSystem } from './aria.design-system';
import { cartaDesignSystem } from './carta.design-system';
import { giornoDesignSystem } from './giorno.design-system';
import { notteDesignSystem } from './notte.design-system';
import { lanternaDesignSystem } from './lanterna.design-system';
import { ombraDesignSystem } from './ombra.design-system';
import { lavagnaDesignSystem } from './lavagna.design-system';
import { muroDesignSystem } from './muro.design-system';

/** Gli 8 preset pronti dell'Engine per nome: un elenco solo per i controlli che li provano tutti (`color-check`, `og-check`).
 *  Un sito importa il preset che usa dal suo file, non da qui. */
export const ENGINE_PRESETS: Readonly<Record<string, DesignSystemFactory>> = {
    aria: ariaDesignSystem, carta: cartaDesignSystem, giorno: giornoDesignSystem, notte: notteDesignSystem,
    lanterna: lanternaDesignSystem, ombra: ombraDesignSystem, lavagna: lavagnaDesignSystem, muro: muroDesignSystem,
};
