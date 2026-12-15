import type { Hex, Movimento } from './design-system-presets';

/** Lo smoke del design system: un'atmosfera di particelle dietro il contenuto, scritta con un builder.
 *
 *  `smoke: (s, ctx) => s.atmosfera('nebbia').colore(c.sabbia)` — la funzione riceve il builder già riempito da chi
 *  sta sotto (l'atmosfera di serie, il preset esteso, il sito per un ruolo) e cambia solo quello che le serve. Ogni
 *  parte accetta un nome (la scala, la gestione dell'atmosfera) o un numero (il valore effettivo). Qui c'è solo il
 *  modello, senza Angular: il disegno è di `SmokeEngine` (`components/smoke-effect/`). */

/** Le atmosfere pronte: ognuna riempie tutte le parti tranne il colore. */
export type SmokeAtmosfera = 'pulviscolo' | 'bruma' | 'nebbia' | 'foschia';
/** Grandezza delle particelle. */
export type SmokeParticelle = 'fini' | 'medie' | 'ampie';
/** Quante particelle, rispetto a quelle dell'atmosfera. */
export type SmokeDensita = 'rada' | 'media' | 'fitta';
/** Velocità, rispetto a quella naturale dell'atmosfera. */
export type SmokeVelocita = 'quieta' | 'calma' | 'viva';
/** Quanto si vede. */
export type SmokePresenza = 'sussurro' | 'presente' | 'protagonista';
/** Un colore del tema (`'brand'`, `'primary'`, `'secondary'`, un nome di `colori.palette`, anche un semantico che la palette
 *  sostituisce), risolto per tono, o un hex esatto (con un campionario, uno dei campioni). */
export type SmokeColore = 'brand' | 'primary' | 'secondary' | Hex | (string & {});

/** I valori effettivi di un'atmosfera. `raggio` in px CSS su uno schermo grande (sui piccoli scende in proporzione),
 *  `densita` in particelle per milione di px CSS, `velocita` in px al secondo, `presenza` è quanto si vede il velo (0–1):
 *  dove le particelle si sovrappongono, insieme arrivano a quell'opacità, quante che siano. */
export interface ValoriSmoke {
    raggio: number;
    densita: number;
    velocita: number;
    presenza: number;
}

/** Le atmosfere pronte. Il pulviscolo è polvere: granelli che non si toccano. La bruma sono sbuffi sparsi che si sfiorano
 *  (lo schermo coperto circa una volta); nebbia e foschia sono veli: sbuffi grandi, tre o quattro uno sull'altro in ogni
 *  punto, così il velo è continuo e varia piano invece di essere macchie con il vuoto in mezzo. */
export const SMOKE_ATMOSFERE: Readonly<Record<SmokeAtmosfera, ValoriSmoke>> = {
    pulviscolo: { raggio: 6, densita: 60, velocita: 8, presenza: 0.5 },
    bruma: { raggio: 90, densita: 160, velocita: 22, presenza: 0.4 },
    nebbia: { raggio: 240, densita: 90, velocita: 36, presenza: 0.5 },
    foschia: { raggio: 420, densita: 25, velocita: 14, presenza: 0.35 },
};

/** Le scale di ogni parte, nome → valore effettivo. */
export const SMOKE_PARTICELLE: Readonly<Record<SmokeParticelle, number>> = { fini: 6, medie: 80, ampie: 220 };
/** Moltiplicatori della densità e della velocità naturali dell'atmosfera. */
export const SMOKE_DENSITA: Readonly<Record<SmokeDensita, number>> = { rada: 0.5, media: 1, fitta: 2 };
export const SMOKE_VELOCITA: Readonly<Record<SmokeVelocita, number>> = { quieta: 0.5, calma: 1, viva: 2 };
export const SMOKE_PRESENZA: Readonly<Record<SmokePresenza, number>> = { sussurro: 0.25, presente: 0.5, protagonista: 0.8 };

/** La velocità che `movimento` dà allo smoke quando nessuno la sceglie. Con `'fermo'` lo smoke è un fotogramma immobile. */
const VELOCITA_DA_MOVIMENTO: Readonly<Record<Movimento, SmokeVelocita>> = { fermo: 'calma', scatto: 'viva', svelto: 'calma', morbido: 'quieta' };

/** Limiti dei valori effettivi: oltre, l'effetto smette di essere uno sfondo (o di girare su un telefono). */
const LIMITI: Readonly<Record<keyof ValoriSmoke, readonly [number, number]>> = {
    raggio: [1, 800],
    densita: [0.5, 200],
    velocita: [0, 400],
    presenza: [0.01, 1],
};

/** Un valore di scala riportato nei limiti della sua parte: un nome non dà mai un numero che scritto a mano sarebbe rifiutato. */
function entro(valore: number, [min, max]: readonly [number, number]): number {
    return Math.min(max, Math.max(min, valore));
}

/** Lo smoke RISOLTO, quello che il componente disegna (`aspetto.smoke`, o la versione di un ruolo nella chrome della rotta). */
export interface SmokeSettings extends ValoriSmoke {
    /** Il design system lo accende (`smoke` scritto) e almeno una pagina lo mostra. */
    enable: boolean;
    /** Si muove: tutto tranne `movimento: 'fermo'`, dove resta un fotogramma immobile (e non serve un pulsante di pausa). */
    animato: boolean;
    /** L'ultima atmosfera chiamata: solo informativo. */
    atmosfera: SmokeAtmosfera;
    /** La densità e la velocità dell'atmosfera, prima di `densita(...)` e `velocita(...)`: la base dei nomi delle loro scale. */
    densitaNaturale: number;
    velocitaNaturale: number;
    /** `'brand'`, il nome di un colore del tema o un hex: lo risolve il componente, nel tono corrente. */
    colore: string;
}

/** Quello che il design system sa già, passato alla funzione `smoke` (e usato dal builder per controllare i colori). */
export interface SmokeContesto {
    readonly movimento: Movimento;
    /** `colori.campioni`: `colore(ctx.campioni.sabbia)`. */
    readonly campioni: Readonly<Record<string, Hex>>;
    /** I nomi dei colori di `colori.palette`. */
    readonly palette: readonly string[];
}

/** La funzione `smoke` di un design system o di un ruolo. Può restituire il builder (catena) o niente. */
export type SmokeResolver = (s: SmokeBuilder, ctx: SmokeContesto) => SmokeBuilder | void;

type StatoSmoke = Omit<SmokeSettings, 'enable' | 'animato'>;

/** Un errore del builder: `campo` è il metodo chiamato, il chiamante ci mette davanti il design system e il ruolo. */
export class SmokeError extends Error { }

/** I colori che il motore calcola sempre. `info`, `success`, `warning`, `danger` solo se la palette li sostituisce: quelli di
 *  Bootstrap il tema non li corregge (non sono resi visibili sul fondo né conosciuti dal velo), quindi lo smoke non li usa. */
const COLORI_TEMA = new Set(['brand', 'primary', 'secondary']);
const SEMANTICI_BOOTSTRAP = new Set(['info', 'success', 'warning', 'danger']);
const HEX_SMOKE = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;

/** `#abc`, `#aabbcc` o `#aabbccdd` → `#aabbcc` minuscolo: due colori sono lo stesso se coincidono qui (l'alpha non conta). */
function soloColore(hex: string): string {
    const h = hex.toLowerCase();
    return h.length === 4 ? '#' + [...h.slice(1)].map(c => c + c).join('') : h.slice(0, 7);
}

/** Il builder dello smoke: ogni metodo cambia una parte e restituisce il builder stesso.
 *
 *  Il testo che sta direttamente sopra lo smoke (senza pannello: `elevazione.pannello: 'superficie'`, o un ruolo con
 *  `pannello: false`) non ha garanzie di contrasto: i link e i colori d'accento stanno vicino a 4.5:1 sul fondo nudo, e
 *  qualunque nuvola li porta sotto. Per un titolo o un blocco sopra lo smoke c'è `.velo-sfondo`
 *  (`<span class="velo-sfondo">`), che il build tara su questo smoke e lo tiene leggibile anche al picco. */
export class SmokeBuilder {
    private stato: StatoSmoke;

    constructor(private readonly ctx: SmokeContesto, partenza: StatoSmoke) {
        this.stato = { ...partenza };
    }

    /** Riempie tutte le parti con un'atmosfera pronta (`SMOKE_ATMOSFERE`); il colore resta quello che c'è, e la velocità
     *  torna quella che dà `movimento`. Facoltativo: senza, si parte da quello che il builder ha già. */
    atmosfera(nome: SmokeAtmosfera): this {
        const valori = Object.hasOwn(SMOKE_ATMOSFERE, nome) ? SMOKE_ATMOSFERE[nome] : undefined;
        if (!valori) throw new SmokeError(`atmosfera(${JSON.stringify(nome)}): atmosfera sconosciuta (${elenco(SMOKE_ATMOSFERE)}).`);
        const velocita = valori.velocita * SMOKE_VELOCITA[VELOCITA_DA_MOVIMENTO[this.ctx.movimento]];
        this.stato = { ...this.stato, ...valori, atmosfera: nome, densitaNaturale: valori.densita, velocitaNaturale: valori.velocita, velocita };
        return this;
    }

    /** Grandezza delle particelle: `'fini'`, `'medie'`, `'ampie'`, o il raggio in px (1–800). */
    particelle(valore: SmokeParticelle | number): this {
        this.stato.raggio = valoreDa('particelle', valore, SMOKE_PARTICELLE, LIMITI.raggio, 'il raggio in px');
        return this;
    }

    /** Quante: `'rada'`, `'media'`, `'fitta'` (metà, uguale, doppio di quelle dell'atmosfera, entro gli stessi 0.5–200),
     *  o le particelle per milione di px (0.5–200; uno schermo Full HD ne ha 2). Il velo resta della sua `presenza`: più fitto è più uniforme, non più opaco. */
    densita(valore: SmokeDensita | number): this {
        const scala = typeof valore === 'string' && Object.hasOwn(SMOKE_DENSITA, valore) ? SMOKE_DENSITA[valore] : undefined;
        this.stato.densita = scala !== undefined
            ? entro(this.stato.densitaNaturale * scala, LIMITI.densita)
            : valoreDa('densita', valore, SMOKE_DENSITA, LIMITI.densita, 'le particelle per milione di px');
        return this;
    }

    /** Quanto corrono: `'quieta'`, `'calma'`, `'viva'` (metà, uguale, doppio della velocità dell'atmosfera), o i px al
     *  secondo (0–400). Senza, la dà `movimento`. */
    velocita(valore: SmokeVelocita | number): this {
        const scala = typeof valore === 'string' && Object.hasOwn(SMOKE_VELOCITA, valore) ? SMOKE_VELOCITA[valore] : undefined;
        this.stato.velocita = scala !== undefined
            ? entro(this.stato.velocitaNaturale * scala, LIMITI.velocita)
            : valoreDa('velocita', valore, SMOKE_VELOCITA, LIMITI.velocita, 'i px al secondo');
        return this;
    }

    /** Quanto si vede il velo: `'sussurro'`, `'presente'`, `'protagonista'`, o l'opacità (0.01–1) dove le particelle si
     *  sovrappongono, indipendente da quante sono. */
    presenza(valore: SmokePresenza | number): this {
        this.stato.presenza = valoreDa('presenza', valore, SMOKE_PRESENZA, LIMITI.presenza, "l'opacità");
        return this;
    }

    /** Il colore: `'brand'` (il default), un colore del tema (`'secondary'`, un nome di `colori.palette`), risolti per tono,
     *  o un hex esatto `#RGB`, `#RRGGBB`, `#RRGGBBAA` (con un campionario, uno dei campioni). */
    colore(valore: SmokeColore): this {
        if (typeof valore !== 'string') throw new SmokeError(`colore(${JSON.stringify(valore)}): atteso un nome di colore o un hex.`);
        if (valore.startsWith('#')) {
            if (!HEX_SMOKE.test(valore)) throw new SmokeError(`colore(${JSON.stringify(valore)}): non è un hex valido (#RGB, #RRGGBB o #RRGGBBAA).`);
            const campioni = Object.values(this.ctx.campioni);
            if (campioni.length && !campioni.some(c => soloColore(c) === soloColore(valore))) {
                throw new SmokeError(
                    `colore(${JSON.stringify(valore)}) non è nel campionario: con colori.campioni dichiarato, ogni colore del design ` +
                    `system viene da lì. Usa un campione (colore(ctx.campioni.nome)) o un colore del tema ('brand', un nome di palette).`);
            }
        } else if (SEMANTICI_BOOTSTRAP.has(valore) && !this.ctx.palette.includes(valore)) {
            throw new SmokeError(
                `colore(${JSON.stringify(valore)}): è il ${valore} di Bootstrap, che il design system non sostituisce e il tema non corregge. ` +
                `Dichiaralo in colori.palette (${valore}: '#…') per usarlo, o scegli 'brand', 'secondary', un nome di palette o un hex.`);
        } else if (!COLORI_TEMA.has(valore) && !this.ctx.palette.includes(valore)) {
            throw new SmokeError(
                `colore(${JSON.stringify(valore)}): non è un colore del tema. Ammessi: ${[...COLORI_TEMA, ...this.ctx.palette].map(v => `'${v}'`).join(', ')}, ` +
                `o un hex.`);
        }
        this.stato.colore = valore;
        return this;
    }

    /** Lo stato raggiunto: lo legge solo chi esegue la funzione. */
    leggi(): StatoSmoke {
        return { ...this.stato };
    }
}

function elenco(scala: object): string {
    return Object.keys(scala).map(k => `'${k}'`).join(', ');
}

/** Un nome della scala o un numero nei limiti, altrimenti un errore che dice entrambe le forme. */
function valoreDa(metodo: string, valore: unknown, scala: Readonly<Record<string, number>>, [min, max]: readonly [number, number], cosa: string): number {
    if (typeof valore === 'number') {
        if (Number.isFinite(valore) && valore >= min && valore <= max) return valore;
        throw new SmokeError(`${metodo}(${String(valore)}): ${cosa} va da ${min} a ${max}.`);
    }
    if (typeof valore === 'string' && Object.hasOwn(scala, valore)) return scala[valore];
    throw new SmokeError(`${metodo}(${JSON.stringify(valore)}): atteso un nome (${elenco(scala)}) o un numero, ${cosa} (${min}–${max}).`);
}

/** Il punto di partenza di ogni design system: `pulviscolo` nel colore del brand, alla velocità di `movimento`. */
function statoDiSerie(ctx: SmokeContesto): StatoSmoke {
    const partenza = new SmokeBuilder(ctx, {
        ...SMOKE_ATMOSFERE.pulviscolo, atmosfera: 'pulviscolo', densitaNaturale: SMOKE_ATMOSFERE.pulviscolo.densita,
        velocitaNaturale: SMOKE_ATMOSFERE.pulviscolo.velocita, colore: 'brand',
    });
    return partenza.atmosfera('pulviscolo').leggi();
}

/** Esegue una funzione `smoke` su un builder che parte da `stato`. `dove` è il campo come lo scrive il design system
 *  (`smoke`, `ruoloPagina.home.smoke`): un errore lo porta davanti. */
function esegui(fn: SmokeResolver, ctx: SmokeContesto, stato: StatoSmoke, dove: string): StatoSmoke {
    const builder = new SmokeBuilder(ctx, stato);
    let restituito: unknown;
    try {
        restituito = fn(builder, ctx);
    } catch (err) {
        if (err instanceof SmokeError) throw new SmokeError(`${dove}: ${err.message}`);
        throw err;
    }
    if (restituito !== undefined && restituito !== builder) {
        throw new SmokeError(`${dove}: la funzione restituisce qualcosa che non è il builder ricevuto (s => s.atmosfera('nebbia'), o niente).`);
    }
    return builder.leggi();
}

/** Il contesto che un design system dà alla sua funzione `smoke`. */
export function contestoSmoke(movimento: Movimento | undefined, campioni: Readonly<Record<string, Hex>> | undefined, palette: object | undefined): SmokeContesto {
    return { movimento: movimento ?? 'svelto', campioni: { ...campioni }, palette: Object.keys(palette ?? {}) };
}

/** Lo smoke del sito: spento senza funzione (o con `false`), altrimenti la funzione eseguita sull'atmosfera di serie. */
export function risolviSmoke(smoke: SmokeResolver | false | undefined, ctx: SmokeContesto): SmokeSettings {
    const stato = typeof smoke === 'function' ? esegui(smoke, ctx, statoDiSerie(ctx), 'smoke') : statoDiSerie(ctx);
    return { ...stato, enable: typeof smoke === 'function', animato: ctx.movimento !== 'fermo' };
}

/** Lo smoke di un ruolo: la sua funzione eseguita sullo smoke del sito, già risolto. */
export function risolviSmokeRuolo(sito: SmokeSettings, fn: SmokeResolver, ctx: SmokeContesto, ruolo: string): SmokeSettings {
    const { enable, animato, ...stato } = sito;
    return { ...esegui(fn, ctx, stato, `ruoloPagina.${ruolo}.smoke`), enable, animato };
}

/** Due funzioni `smoke` una dopo l'altra sullo stesso builder: quella di un design system esteso sopra quella della base. */
export function componiSmoke(base: SmokeResolver, sopra: SmokeResolver): SmokeResolver {
    return (s, ctx) => {
        base(s, ctx);
        sopra(s, ctx);
        return s;
    };
}

/** Il gruppo `smoke` com'era (`{ enable, color, opacity, intensita }`) riscritto nella forma nuova, per il messaggio d'errore. */
export function riscritturaSmokeVecchio(vecchio: Record<string, unknown>): string {
    if (vecchio['enable'] !== true) return 'smoke: false (o togli il campo)';
    const catena = [`s.atmosfera(${JSON.stringify(typeof vecchio['intensita'] === 'string' ? vecchio['intensita'] : 'pulviscolo')})`];
    if (typeof vecchio['color'] === 'string') catena.push(`.colore(${JSON.stringify(vecchio['color'])})`);
    if (typeof vecchio['opacity'] === 'number') catena.push(`.presenza(${vecchio['opacity']})`);
    return `smoke: (s) => ${catena.join('')}`;
}

/** La chiave del colore di un'atmosfera nel tema: `--tone-smoke-<chiave>` è quel colore già reso visibile sul fondo della
 *  pagina di ogni tono (`coloreSmoke` in `color-system.ts`, compilato da `generate:statics`). `'brand'` → `brand`, un nome
 *  di palette in kebab-case (`oroChiaro` → `oro-chiaro`), un hex → `hex-` e le sue cifre (`#B5D9FF` → `hex-b5d9ff`). */
export function chiaveSmoke(colore: string): string {
    if (!colore.startsWith('#')) return colore.replace(/[A-Z]/g, m => `-${m.toLowerCase()}`);
    const cifre = colore.slice(1).toLowerCase();
    return `hex-${cifre.length === 3 || cifre.length === 4 ? [...cifre].map(c => c + c).join('') : cifre}`;
}

/** La chiave del velo (`.velo-sfondo`) per uno smoke: colore e presenza, le sole due cose da cui dipende la copertura
 *  calcolata in build (`veloSmoke` in `color-system.ts`). Il componente la scrive in `data-smoke` su `<html>`, il tema
 *  ne ha la copertura per tono (`--tone-velo`). */
export function chiaveVelo(s: Pick<SmokeSettings, 'colore' | 'presenza'>): string {
    return `${chiaveSmoke(s.colore)}-${Math.round(s.presenza * 100)}`;
}

/** Contrasto elevato, colori forzati, meno trasparenze: preferenze che uno sfondo colorato e semitrasparente dietro il testo
 *  contraddice. Lì lo smoke non c'è (il CSS ne nasconde l'host, il componente non disegna) e non c'è il pulsante di pausa.
 *  La stessa query è scritta a mano in `smoke-effect.component.scss` (una media query SCSS non legge una costante TS):
 *  cambiandola qui, va cambiata anche lì. */
export const SMOKE_SPENTO_QUERY = '(forced-colors: active), (prefers-contrast: more), (prefers-reduced-transparency: reduce)';
