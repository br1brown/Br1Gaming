import { Pipe, PipeTransform } from '@angular/core';
import { MarkdownPipe } from './markdown.pipe';

/** Lo stesso HTML di `markdown`, senza `id` sui titoli: `<div [innerHTML]="testo | markdownNoId">`.
 *  Per i testi che non sono il contenuto della pagina: più frammenti nella stessa pagina (due «## Durata» avrebbero lo stesso
 *  `id`), un'anteprima accanto a un form (un titolo «Email» prenderebbe l'`id` del campo e la sua `label` punterebbe al titolo).
 *  Renderer, controlli sui link e pulizia sono quelli di `MarkdownPipe`. */
@Pipe({ name: 'markdownNoId' })
export class MarkdownNoIdPipe implements PipeTransform {
    transform(value: string | null | undefined): string {
        return MarkdownPipe.render(value ?? '');
    }
}
