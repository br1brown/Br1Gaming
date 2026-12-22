/**
 * La pioggia di Burocrazia: un foglio trasparente steso sopra la scena, uguale nelle due viste. Il gioco non disegna niente a ogni
 * fotogramma: le piastrelle (strisce di pioggia, gocce sul vetro) si disegnano una volta sola, poi le fa scorrere la scheda grafica
 * (Web Animations su transform e opacity). A pioggia finita il foglio è `display: none` e non costa nulla.
 */
export interface Rain {
    /** Quanto piove, 0-1. */
    level(k: number): void;
    /** Gocce sul vetro: solo in prima persona, dall'alto si vedono solo le strisce. */
    lens(on: boolean): void;
    /** In pausa la pioggia resta sospesa a mezz'aria. */
    hold(on: boolean): void;
    dispose(): void;
}

/** Una piastrella che si ripete: `paint` la disegna, e ciò che esce da un bordo rientra dall'altro. */
function tile(w: number, h: number, paint: (g: CanvasRenderingContext2D) => void): string {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    const g = c.getContext('2d'); if (!g) return 'none';
    for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) { g.setTransform(1, 0, 0, 1, dx, dy); paint(g); }
    return `url(${c.toDataURL()})`;
}

/** Strisce oblique lungo la diagonale della piastrella: scorrendo di una piastrella esatta non si vede lo stacco. */
function streaks(w: number, h: number, n: number, long: number, thick: number, alpha: number): string {
    const all = Array.from({ length: n }, () => ({ x: Math.random() * w, y: Math.random() * h, l: long * (0.6 + Math.random() * 0.8), a: alpha * (0.5 + Math.random() * 0.5) }));
    return tile(w, h, g => {
        g.lineWidth = thick; g.lineCap = 'round';
        for (const s of all) {
            const ex = s.x - w / h * s.l, ey = s.y + s.l, ink = g.createLinearGradient(s.x, s.y, ex, ey);
            ink.addColorStop(0, 'rgba(225,236,255,0)'); ink.addColorStop(1, `rgba(225,236,255,${s.a})`);
            g.strokeStyle = ink; g.beginPath(); g.moveTo(s.x, s.y); g.lineTo(ex, ey); g.stroke();
        }
    });
}

/** Gocce ferme sul vetro: bordo scuro sotto, riflesso chiaro sopra. */
function drops(size: number, n: number): string {
    const all = Array.from({ length: n }, () => ({ x: Math.random() * size, y: Math.random() * size, r: 2.5 + Math.random() ** 2 * 8 }));
    return tile(size, size, g => {
        for (const d of all) {
            const body = g.createRadialGradient(d.x, d.y - d.r * 0.4, d.r * 0.2, d.x, d.y, d.r);
            body.addColorStop(0, 'rgba(255,255,255,.10)'); body.addColorStop(0.75, 'rgba(210,225,245,.28)'); body.addColorStop(1, 'rgba(20,32,52,.42)');
            g.fillStyle = body; g.beginPath(); g.ellipse(d.x, d.y, d.r * 0.88, d.r, 0, 0, Math.PI * 2); g.fill();
            g.fillStyle = 'rgba(255,255,255,.75)'; g.beginPath(); g.arc(d.x - d.r * 0.3, d.y - d.r * 0.4, d.r * 0.2, 0, Math.PI * 2); g.fill();
        }
    });
}

export function createRain(under: Element, still: boolean): Rain {
    const sheet = document.createElement('div'), anims: Animation[] = [], glass: HTMLElement[] = [];
    sheet.setAttribute('aria-hidden', 'true');
    // il velo scurisce i colori quanto più piove; niente di tutto questo riceve clic
    Object.assign(sheet.style, { position: 'absolute', inset: '0', overflow: 'hidden', pointerEvents: 'none', display: 'none', background: 'rgba(18,28,50,.4)' });
    const layer = (image: string, inset: string): HTMLElement => {
        const d = document.createElement('div');
        Object.assign(d.style, { position: 'absolute', inset, backgroundImage: image });
        sheet.append(d); return d;
    };
    const run = (el: HTMLElement, frames: Keyframe[], ms: number, delay = 0): void => { const a = el.animate(frames, { duration: ms, iterations: Infinity, delay }); a.pause(); anims.push(a); };
    // chi ha chiesto meno movimento vede il velo e le gocce ferme, senza niente che scorre
    if (!still) for (const [w, h, n, long, thick, alpha, ms] of [[150, 600, 16, 46, 1, 0.42, 720], [260, 900, 11, 95, 1.8, 0.5, 620]] as const) {
        run(layer(streaks(w, h, n, long, thick, alpha), `-${h}px -${w}px 0 0`), [{ transform: 'none' }, { transform: `translate3d(-${w}px,${h}px,0)` }], ms);
    }
    for (let i = 0; i < 2; i++) {
        const el = layer(drops(430 + i * 90, 13), '-30px 0 0 0'); glass.push(el);
        if (!still) run(el, [{ opacity: 0, transform: 'none' }, { opacity: 1, offset: 0.12, transform: 'none' }, { opacity: 1, offset: 0.7, transform: 'translate3d(0,4px,0)' }, { opacity: 0, transform: 'translate3d(0,26px,0)' }], 5200, -2600 * i);
    }
    under.after(sheet);
    let k = 0, held = false;
    const sync = (): void => { for (const a of anims) if (k > 0 && !held) a.play(); else a.pause(); };
    return {
        level(next): void {
            if (next === k || (Math.abs(next - k) < 0.02 && next > 0 && next < 1)) return;
            const woke = (next > 0) !== (k > 0); k = next; sheet.style.opacity = k.toFixed(2);
            if (woke) { sheet.style.display = k > 0 ? 'block' : 'none'; sync(); }
        },
        lens(on): void { for (const g of glass) g.style.display = on ? 'block' : 'none'; },
        hold(on): void { if (on === held) return; held = on; sync(); },
        dispose(): void { anims.forEach(a => a.cancel()); sheet.remove(); },
    };
}
