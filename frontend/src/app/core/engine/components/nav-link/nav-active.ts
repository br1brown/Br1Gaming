import { NavLink, isNavGroup } from '../../shell-nav';

/** Come `injectIsPathActive()`: se un percorso (con la sua query) è la pagina corrente. */
export type IsPathActive = (path: string, queryParams?: Record<string, string>) => boolean;

/** Una voce foglia è la pagina corrente: mai un link esterno. La stessa regola per il link, il dropdown e il submenu. */
export function isNavLeafActive(link: NavLink, isPathActive: IsPathActive): boolean {
    return !link.isExternal && isPathActive(link.path, link.queryParams);
}

/** Una qualsiasi foglia del sottoalbero, a ogni profondità, è la pagina corrente: il gruppo che la contiene si marca attivo. */
export function isNavTreeActive(children: readonly NavLink[], isPathActive: IsPathActive): boolean {
    return children.some(child => isNavGroup(child) ? isNavTreeActive(child.children, isPathActive) : isNavLeafActive(child, isPathActive));
}
