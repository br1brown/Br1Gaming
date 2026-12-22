/** Cosa fare dei gesti. Le coordinate sono px CSS dentro l'elemento. */
export interface MapGestureHandlers {
    /** Pinch o rotella: `factor` > 1 ingrandisce, tenendo fermo il punto (x, y). */
    zoom(factor: number, x: number, y: number): void;
    /** Trascinamento: con un dito o il mouse secondo `dragWithOne` ('mouse' = solo il mouse, o una funzione che decide caso per caso), sempre con due dita. */
    pan?(dx: number, dy: number): void;
    /** Secondo dito appena appoggiato: chi usa il primo per altro (un joystick) qui lo lascia andare. */
    pinchStart?(): void;
    /** Doppio tocco o doppio click. */
    reset?(): void;
}

/**
 * Gesti da mappa su un elemento: pinch con due dita, trascinamento, rotella, doppio tocco. L'elemento deve avere
 * `touch-action: none`, o il browser si tiene il gesto per sé. Restituisce la funzione che li stacca.
 */
export function trackMapGestures(el: HTMLElement, h: MapGestureHandlers, dragWithOne: boolean | 'mouse' | ((e: PointerEvent) => boolean) = true): () => void {
    const points = new Map<number, { x: number; y: number }>();
    const off = new AbortController();
    const at = (e: MouseEvent): { x: number; y: number } => {
        const r = el.getBoundingClientRect();
        return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const pair = (): { x: number; y: number; d: number } => {
        const [a, b] = [...points.values()];
        return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)) };
    };
    const listen = <K extends keyof HTMLElementEventMap>(type: K, fn: (e: HTMLElementEventMap[K]) => void): void =>
        el.addEventListener(type, fn, { signal: off.signal, passive: false });

    listen('pointerdown', e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (points.size >= 2) return;
        points.set(e.pointerId, at(e));
        el.setPointerCapture(e.pointerId);
        if (points.size === 2) h.pinchStart?.();
    });
    listen('pointermove', e => {
        const prev = points.get(e.pointerId);
        if (!prev) return;
        const now = at(e);
        if (points.size === 2) {
            const a = pair();
            points.set(e.pointerId, now);
            const b = pair();
            h.zoom(b.d / a.d, b.x, b.y);
            h.pan?.(b.x - a.x, b.y - a.y);
            return;
        }
        points.set(e.pointerId, now);
        if (typeof dragWithOne === 'function' ? dragWithOne(e) : dragWithOne === true || dragWithOne === e.pointerType) h.pan?.(now.x - prev.x, now.y - prev.y);
    });
    const lift = (e: PointerEvent): void => { points.delete(e.pointerId); };
    listen('pointerup', lift);
    listen('pointercancel', lift);
    listen('lostpointercapture', lift);
    listen('wheel', e => {
        e.preventDefault();
        const p = at(e);
        // il pinch del touchpad arriva come rotella a passi piccoli: lo scatto segue quanto si è girato, con un tetto
        h.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * 0.003), p.x, p.y);
    });
    listen('dblclick', () => h.reset?.());
    return () => off.abort();
}
