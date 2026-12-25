import { Pipe, PipeTransform } from '@angular/core';
import { MarkdownPipe } from './markdown.pipe';

/** Lo stesso HTML di `markdown`, senza `id` sui titoli: `<div [innerHTML]="testo | markdownNoId">`. Per i testi che non sono il
 *  contenuto della pagina: più frammenti insieme (due «## Durata» avrebbero lo stesso `id`) o un'anteprima accanto a un form
 *  (un titolo «Email» prenderebbe l'`id` del campo). */
@Pipe({ name: 'markdownNoId' })
export class MarkdownNoIdPipe implements PipeTransform {
    transform(value: string | null | undefined): string {
        return MarkdownPipe.render(value ?? '');
    }
}
