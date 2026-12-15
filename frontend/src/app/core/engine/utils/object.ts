/** `true` per un oggetto semplice (`{…}`): né `null`, né un array, né un'istanza di classe come `Date` o `Map`. */
export function isPlainObject(value: unknown): value is Record<string, unknown> {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
    const proto = Object.getPrototypeOf(value);
    return proto === Object.prototype || proto === null;
}

/** Una copia di `obj` senza i campi `undefined`: in una fusione `{ ...base, ...patch }` un campo `undefined` vale «non specificato», non «cancella». */
export function withoutUndefined<T extends object>(obj: T): Partial<T> {
    return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined)) as Partial<T>;
}
