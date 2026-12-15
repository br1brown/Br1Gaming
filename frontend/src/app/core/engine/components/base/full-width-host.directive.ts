import { Directive, input } from '@angular/core';

/** Il display dell'host di un bottone che può andare a tutta larghezza (azioni, interruttori): inline di serie, block con
 *  `fullWidth`, così il `w-100` del bottone interno riempie davvero il padre. Si aggancia con `hostDirectives`, che ne espone
 *  l'input `fullWidth`: il componente che lo usa riceve lo stesso valore nel suo input omonimo. */
@Directive({
    host: {
        '[class.d-inline-block]': '!fullWidth()',
        '[class.d-block]': 'fullWidth()',
    },
})
export class FullWidthHostDirective {
    readonly fullWidth = input(false);
}
