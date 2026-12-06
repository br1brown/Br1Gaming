/**
 * Ruoli della sessione: una sola regola per guard, menu e componenti.
 *
 * I ruoli stanno in `roles` del payload di sessione (claim "session" del JWT, `SessionInfo.Roles` nel backend).
 * Il resto del payload è del progetto e l'Engine non lo legge. Il confronto è esatto, maiuscole comprese,
 * come `[Authorize(Roles = …)]` di ASP.NET Core: `Admin` e `admin` sono due ruoli diversi.
 */

/** I ruoli dichiarati della sessione: un array di stringhe, o vuoto. Un `roles` che non è un array (una stringa:
 *  `'superadmin'.includes('admin')` sarebbe vero) non vale nessun ruolo. */
export function sessionRoles(session: unknown): readonly string[] {
    const claimed = (session as { roles?: unknown } | null | undefined)?.roles;
    return Array.isArray(claimed) ? claimed.filter((r): r is string => typeof r === 'string') : [];
}

/** I ruoli richiesti, ripuliti: una stringa o un elenco. `null` se la richiesta è malformata (vuota, o con voci
 *  non stringa o vuote): chi chiama la tratta come «nessuno passa», mai come «tutti passano». */
export function requiredRoles(required: unknown): readonly string[] | null {
    const list: readonly unknown[] = [required].flat();
    if (list.length === 0 || list.some(r => typeof r !== 'string' || r.trim() === '')) return null;
    return list as readonly string[];
}

/** Vero se la sessione ha almeno uno dei ruoli richiesti (basta uno). Senza sessione, o con una richiesta
 *  malformata, falso. */
export function hasAnyRole(session: unknown, required: string | readonly string[]): boolean {
    const wanted = requiredRoles(required);
    if (!wanted) return false;
    const roles = sessionRoles(session);
    return wanted.some(r => roles.includes(r));
}
