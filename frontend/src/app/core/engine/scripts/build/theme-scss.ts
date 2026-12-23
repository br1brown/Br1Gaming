import { resolveNavColors, superficiDi, type PaletteTokens, type Tono } from '../../color-system';
import { prefersDarkText } from '../../utils/color';
import {
    ANGOLI_TIERS, BREADCRUMB_SEPARATORE, CONTENT_WIDTH_OFFSET_LG, CONTENT_WIDTH_SHELL_MAX, DENSITA_TIERS, FOOTER_COLONNA_MIN_REM, FOOTER_SPAZIO_REM, MOVIMENTO_DURATA, OMBRA_TIERS, PULSAZIONE_TIERS, SOTTO_NAVBAR_TIERS,
    RUOLI_FONT, toKebabCaseLabel, toPascalCaseLabel, type Tinta,
} from '../../design-system-presets';
import type { SiteConfig } from '../../siteBuilder';
import { EMOJI_WEB_FAMILIES } from '../../font-system';

/** I campi del sito che finiscono nel tema compilato, oltre alla palette. */
type ThemeScssConfig = Pick<SiteConfig, 'aspetto' | 'fonts'>;

/** Motivo per cui la palette non è utilizzabile, o `null`: in uno dei toni che il sito mostra (`toni`) le cinque superfici
 *  sono collassate su un colore solo (nessun testo le distinguerebbe) — il build si ferma qui invece di compilare un sito
 *  monocromo con avvisi a raffica. Un tono che il sito non mostra mai non conta. */
export function paletteDegenerata(p: PaletteTokens, colorTema: string, tinta: Tinta, toni: readonly Tono[]): string | null {
    for (const tone of toni) {
        const set = new Set(superficiDi(p, tone));
        if (set.size > 1) continue;
        const rimedioTinta = tinta === 'neutra' ? '' : `, o \`colori.tinta: 'neutra'\` (ora è '${tinta}')`;
        return `Tono ${tone === 'light' ? 'chiaro' : 'scuro'}: le cinque superfici coincidono (${[...set][0]}). Con il brand (colori.brand) ${colorTema} ` +
            'e queste superfici del design system nessun testo resta leggibile e la palette degenera in un colore solo: ' +
            `scegli un brand più chiaro o più scuro, un altro \`colori.sfondo\`${rimedioTinta}.`;
    }
    return null;
}

/** Stringa Sass tra virgolette: il contenuto esce tale e quale da `#{...}` nel CSS. */
function sassString(value: string): string {
    return `"${value.replaceAll('\\', '\\\\').replaceAll('"', '\\"')}"`;
}

function sassMap(entries: [string, string][], indent = '    '): string {
    return `(\n${entries.map(([k, v]) => `${indent}${sassString(k)}: ${v},`).join('\n')}\n${indent.slice(4)})`;
}

/** I colori di un tono, coi nomi che usano bootstrap.scss e _tokens.scss. */
function toneEntries(p: PaletteTokens, tone: Tono, superficieNav: 'brand' | 'body'): [string, string][] {
    const lt = tone === 'light';
    const nav = resolveNavColors(p, superficieNav);
    return [
        ['primary', lt ? p.colorPrimary : p.colorPrimaryFillDk],
        ['primary-fg', lt ? p.colorPrimaryFgLt : p.colorPrimaryFgDk],
        ['secondary', lt ? p.colorSecondaryLt : p.colorSecondaryDk],
        ['link', lt ? p.colorLinkLt : p.colorLinkDk],
        ['link-decoration', (lt ? p.linkSottolineatoLt : p.linkSottolineatoDk) ? 'underline' : 'none'],
        ['body-bg', lt ? p.colorBaseLt : p.colorBaseDk],
        ['body-color', lt ? p.colorSurfaceTextLt : p.colorSurfaceTextDk],
        ['heading', lt ? p.colorHeadingLt : p.colorHeadingDk],
        ['emphasis', lt ? p.colorEmphasisLt : p.colorEmphasisDk],
        ['surface', lt ? p.colorSurfaceLt : p.colorSurfaceDk],
        ['surface-hover', lt ? p.colorSurfaceHoverLt : p.colorSurfaceHoverDk],
        ['border', lt ? p.colorSurfaceBorderLt : p.colorSurfaceBorderDk],
        ['muted-bg', lt ? p.colorMutedBgLt : p.colorMutedBgDk],
        ['subtle-bg', lt ? p.colorSubtleBgLt : p.colorSubtleBgDk],
        ['muted-text', lt ? p.colorMutedTextLt : p.colorMutedTextDk],
        ['nav-bg', lt ? nav.navBgLt : nav.navBgDk],
        ['nav-text', lt ? nav.navTextLt : nav.navTextDk],
        ['nav-border', lt ? nav.navBorderLt : nav.navBorderDk],
    ];
}

/** `generated/_theme.scss`: solo DATI Sass (nessun output CSS), letti da bootstrap.scss e base.scss.
 *  Palette per tono, coloriNuovi (per nome della classe Bootstrap), leve statiche e font del design system. */
/** `smoke.colori`: i colori delle atmosfere per tono, per chiave (`chiaveSmoke`), già resi visibili sul fondo (`coloreSmoke`);
 *  `smoke.velo`: la copertura di `.velo-sfondo` per tono, per chiave (`chiaveVelo`), sopra quello smoke (`veloSmoke`). */
export function buildThemeScss(
    p: PaletteTokens,
    cfg: ThemeScssConfig,
    smoke: { colori: Readonly<Record<string, { lt: string; dk: string }>>; velo: Readonly<Record<string, { lt: number; dk: number }>> } = { colori: {}, velo: {} },
): string {
    const { aspetto } = cfg;
    const movimento = MOVIMENTO_DURATA[aspetto.movimento];
    const elevazione = OMBRA_TIERS[aspetto.elevazione.ombra];
    const scalaRaggi = ANGOLI_TIERS[aspetto.elevazione.angoli];
    const pulsazione = PULSAZIONE_TIERS[aspetto.pulsazione];
    const densita = DENSITA_TIERS[aspetto.impaginazione.densita];
    const sottoNavbar = SOTTO_NAVBAR_TIERS[aspetto.impaginazione.sottoNavbar];
    const barreStaccate = aspetto.elevazione.ombra === 'flottante' && aspetto.pannello;
    const fonts = cfg.fonts;
    // I font del design system come li legge bootstrap.scss: i tre ruoli (mono e titoli null = quello di Bootstrap) e gli aggiuntivi
    // per chiave kebab-case, quella della classe `.font-<chiave>` e della variabile `--bs-font-<chiave>`.
    const sassStack = (stackCss: string | null): string => stackCss == null ? 'null' : sassString(stackCss);
    const themeFonts = sassMap([
        ['base', sassString(fonts.principale)],
        ['monospace', sassStack(fonts.mono)],
        ['headings', sassStack(fonts.titoli)],
        ['emoji', sassString(EMOJI_WEB_FAMILIES)],
        ['aggiuntivi', Object.keys(fonts.aggiuntivi).length
            ? sassMap(Object.entries(fonts.aggiuntivi).map(([chiave, stackCss]): [string, string] => [toKebabCaseLabel(chiave), sassString(stackCss)]), '        ')
            : '()'],
    ], '    ');

    // `font.stile` come lo legge bootstrap.scss: i tre ruoli per nome, gli aggiuntivi per chiave kebab-case (quella della
    // loro `.font-<chiave>`). Proprietà e valori sono stringhe: la validazione del design system li ha già ripuliti.
    const stileMap = (dichiarazioni: Readonly<Record<string, string>>, indent: string): string =>
        sassMap(Object.entries(dichiarazioni).map(([prop, valore]): [string, string] => [prop, sassString(valore)]), indent);
    const stiliAggiuntivi = Object.entries(aspetto.font.stile).filter(([chiave]) => !(RUOLI_FONT as readonly string[]).includes(chiave));
    const themeFontStili = sassMap([
        ...RUOLI_FONT.filter(r => aspetto.font.stile[r]).map((r): [string, string] => [r, stileMap(aspetto.font.stile[r], '        ')]),
        ['aggiuntivi', stiliAggiuntivi.length
            ? sassMap(stiliAggiuntivi.map(([chiave, d]): [string, string] => [toKebabCaseLabel(chiave), stileMap(d, '            ')]), '        ')
            : '()'],
    ], '    ');

    // I bottoni (`bottoni`): forma, font (la variabile del ruolo o dell'aggiuntivo, null = quello del corpo) e stile.
    const fontBottoni = ((): string => {
        switch (aspetto.bottoni.font) {
            case 'principale': return 'null';
            case 'titoli': return sassString('var(--bs-font-headings)');
            case 'mono': return sassString('var(--bs-font-monospace)');
            default: return sassString(`var(--bs-font-${toKebabCaseLabel(aspetto.bottoni.font)})`);
        }
    })();
    const themeBottoni = sassMap([
        ['forma', sassString(aspetto.bottoni.forma)],
        ['font', fontBottoni],
        ['stile', Object.keys(aspetto.bottoni.stile).length ? stileMap(aspetto.bottoni.stile, '        ') : '()'],
    ], '    ');

    const staticVars: [string, string][] = [
        ['movimentoPagina', movimento.pagina],
        ['movimentoPannello', movimento.pannello],
        ['movimentoMicro', movimento.micro],
        // Barre agganciate a un bordo (navbar sotto, footer e fasce in fondo sopra): distacco dal contenuto, graduato dalla
        // stessa `elevazione` delle superfici sollevate. Verso il basso è `--bs-box-shadow-sm`; verso l'alto Bootstrap non ce l'ha.
        ['shadowBarUp', elevazione.ombraBarraSu],
        // Navbar e footer: con `navbar.superficie` 'body' sono la pagina stessa, un'ombra li staccherebbe.
        ['shadowNavbar', aspetto.navbar.superficie === 'body' ? 'none' : 'var(--bs-box-shadow-sm)'],
        ['shadowFooter', aspetto.navbar.superficie === 'body' ? 'none' : elevazione.ombraBarraSu],
        // Barre staccate: con l'ombra 'flottante' e il pannello il sito è fatto di superfici che galleggiano, e
        // navbar e barra dei cookie (da md in su) si staccano dai bordi dello schermo con ombra e raggio delle superfici
        // sollevate. Senza pannello il contenuto sta sulla superficie, e le barre restano agganciate come lui.
        ['barreStacco', barreStaccate ? '1' : '0'],
        // Da md in su: staccate, l'ombra delle superfici sollevate (--bs-box-shadow, una per entrambe); agganciate, ognuna la
        // sua, nel suo verso (la navbar in giù sul contenuto, la barra dei cookie in su).
        ['shadowCookieBarMd', barreStaccate ? 'var(--bs-box-shadow)' : elevazione.ombraBarraSu],
        ['shadowNavbarMd', barreStaccate ? 'var(--bs-box-shadow)' : aspetto.navbar.superficie === 'body' ? 'none' : 'var(--bs-box-shadow-sm)'],
        // Respiro di pannello e shell (`densita`): sotto md e da md in su.
        ['densitaRespiro', densita.respiro],
        ['densitaRespiroLargo', densita.respiroLargo],
        // Distacco sotto la navbar (`sottoNavbar`): c'è solo se il design system lo stacca da `densita` (_layout.scss).
        ...(sottoNavbar ? [['sottoNavbar', sottoNavbar] as [string, string]] : []),
        // Larghezza massima dello shell, da `larghezza`.
        ['larghezzaShell', CONTENT_WIDTH_SHELL_MAX[aspetto.impaginazione.larghezza]],
        ['pulsazione', String(pulsazione)],
        ['lightboxRaggio', aspetto.elevazione.angoli === 'vivi' ? '0px' : '4px'],
        // Linea del contenuto per navbar e footer (.shell-line in _layout.scss): c'è il pannello
        // (da `elevazione.pannello`), e di quante colonne su 12 rientra da lg in su (l'offset-lg-N di
        // `larghezza`, sola fonte). Senza pannello `larghezza` non vale: rientro zero.
        ['superficiPannello', aspetto.pannello ? '1' : '0'],
        ['larghezzaColonne', aspetto.pannello ? String(CONTENT_WIDTH_OFFSET_LG[aspetto.impaginazione.larghezza]) : '0'],
        // Base del rem (`font.scala`): html { font-size } in _base.scss, in percentuale.
        ['fontScala', String(aspetto.font.scala)],
        // Campionario del design system (`colori.campioni`): solo variabili, nessuna classe.
        ...Object.entries(aspetto.colori.campioni).map(([nome, hex]): [string, string] => [`campione${toPascalCaseLabel(nome)}`, hex]),
    ];

    const faces = fonts.fontFaces.map(f => sassMap([
        ['family', sassString(f.family)],
        ['url', sassString(f.url)],
        ['format', sassString(f.format)],
        ['unicodeRange', sassString(f.unicodeRange)],
        ['weight', String(f.weight)],
        ['style', f.style],
    ], '        '));

    // Chiave = nome della classe Bootstrap (.btn-oro-chiaro) e della variabile --bs-oro-chiaro.
    const custom = Object.entries(p.coloriNuovi).map(([label, hex]): [string, string] => [toKebabCaseLabel(label), hex]);

    // Colori d'accento per tono: (fill, testo). Il fill è quello che il design system ha scelto,
    // il testo la sua variante leggibile sulle superfici del tono (PaletteTokens.accentText).
    const accent = (fillLt: string, fillDk: string, text: { lt: string; dk: string }): string =>
        `("light": (${fillLt}, ${text.lt}), "dark": (${fillDk}, ${text.dk}))`;
    const accents: [string, string][] = [
        ['secondary', accent(p.colorSecondaryLt, p.colorSecondaryDk, p.accentText['secondary'])],
        ...(p.colorInfo ? [['info', accent(p.colorInfo, p.colorInfo, p.accentText['info'])] as [string, string]] : []),
        ...Object.entries(p.coloriSemantici).map(([nome, hex]): [string, string] => [nome, accent(hex, hex, p.accentText[nome])]),
        ...Object.entries(p.coloriNuovi).map(([label, hex]): [string, string] =>
            [toKebabCaseLabel(label), accent(hex, hex, p.accentText[label])]),
    ];

    return [
        '// Generato da generate-statics.ts dalla palette del design system attivo: non modificare,',
        '// si rigenera a ogni build/dev.',
        `$theme-tema: ${p.colorTema};`,
        `$theme-info: ${p.colorInfo ?? 'null'};`,
        // success/warning/danger del design system; quelli assenti restano i !default di Bootstrap.
        `$theme-semantici: ${Object.keys(p.coloriSemantici).length ? sassMap(Object.entries(p.coloriSemantici)) : '()'};`,
        // Scala dei raggi di Bootstrap, da `elevazione.angoli` (il raggio del pannello è fra le leve statiche).
        `$theme-angoli: ${sassMap(Object.entries(scalaRaggi))};`,
        // Ombre (`elevazione.ombra`) nella scala di Bootstrap, e il moltiplicatore delle sue transizioni (`movimento`).
        `$theme-ombre: ${sassMap([['sm', elevazione.ombraBarraGiu], ['base', elevazione.ombra], ['lg', elevazione.ombraHover]])};`,
        `$theme-ritmo: ${movimento.ritmo};`,
        `$theme-light: ${sassMap(toneEntries(p, 'light', aspetto.navbar.superficie))};`,
        `$theme-dark: ${sassMap(toneEntries(p, 'dark', aspetto.navbar.superficie))};`,
        `$theme-custom: ${custom.length ? sassMap(custom) : '()'};`,
        `$theme-accents: ${sassMap(accents)};`,
        // Lo smoke (`smoke` del design system e dei ruoli): per chiave, il colore di ogni tono, visibile sul suo fondo.
        `$theme-smoke: ${Object.keys(smoke.colori).length
            ? sassMap(Object.entries(smoke.colori).map(([chiave, c]): [string, string] => [chiave, `("light": ${c.lt}, "dark": ${c.dk})`]))
            : '()'};`,
        // Il velo (`.velo-sfondo`) dove c'è uno smoke: per chiave, quanto copre in ogni tono perché il testo regga sopra.
        `$theme-velo: ${Object.keys(smoke.velo).length
            ? sassMap(Object.entries(smoke.velo).map(([chiave, c]): [string, string] => [chiave, `("light": ${c.lt}%, "dark": ${c.dk}%)`]))
            : '()'};`,
        // Polarità reale di ogni tono: con vividezza il "tono scuro" di un brand chiaro ha
        // un fondo chiaro (e viceversa). Bootstrap usa le derivazioni della polarità, non del nome.
        `$theme-polarity: ${sassMap([
            ['light', prefersDarkText(p.colorBaseLt) ? 'light' : 'dark'],
            ['dark', prefersDarkText(p.colorBaseDk) ? 'light' : 'dark'],
        ])};`,
        `$theme-static: ${sassMap(staticVars.map(([k, v]) => [k, sassString(v)]))};`,
        `$theme-fonts: ${themeFonts};`,
        `$theme-font-stili: ${themeFontStili};`,
        `$theme-bottoni: ${themeBottoni};`,
        `$theme-breadcrumb-divider: ${sassString(BREADCRUMB_SEPARATORE[aspetto.breadcrumb.stile])};`,
        // Colonne del footer (nav/_footer.scss): larghezza minima, spazio fra le colonne e quante (`footer.colonne`; null =
        // tante quante ne entrano).
        `$theme-footer: (colonnaMin: ${FOOTER_COLONNA_MIN_REM}rem, spazio: ${FOOTER_SPAZIO_REM}rem, colonne: ${aspetto.footer.colonne ?? 'null'}, titoli: ${Object.keys(aspetto.footer.titoli).length ? stileMap(aspetto.footer.titoli, '    ') : '()'});`,
        // Link senza sottolineatura in almeno un tono (`link.sottolineatura: 'passaggio'` riuscito): la decorazione diventa per tono.
        `$theme-link-per-tono: ${p.linkSottolineatoLt && p.linkSottolineatoDk ? 'false' : 'true'};`,
        `$theme-font-faces: (${faces.length ? faces.join(', ') + ',' : ''});`,
        '',
    ].join('\n');
}
