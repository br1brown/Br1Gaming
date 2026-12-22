"""La strada della home: di notte, un edificio per ogni gioco, storia e app.
blender -b -P strada_home.py -- <cartella> [edifici] [bozza]

Ogni edificio è un'immagine sua, larga quanto le altre, con la camera senza prospettiva: marciapiede e cielo
combaciano, e la pagina li mette in fila quanti ne entrano. Poi `python strada_home_sito.py <cartella>`."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comune  # noqa: E402

CHIESTI = list(comune.SOLO)
comune.SOLO[:] = ["nessuno"]                      # gli altri script qui prestano i personaggi, non scattano
import quadri  # noqa: E402
quadri.esegui = lambda *a: None
from quadri import *  # noqa: E402,F403


def pulisci():
    """A scena svuotata i materiali di prima non ci sono più."""
    comune._mat.clear()
    P._MATS.clear()
    P.REGISTRO.clear()


FATTI = {}
_make = P.make_character
P.make_character = lambda n, s, *a, **k: FATTI.setdefault(n, s) and _make(n, s, *a, **k)
import umarell_persone  # noqa: E402,F401
pulisci()
import burocrazia_persone  # noqa: E402,F401
P.make_character = _make
from storia_poveri_maschi import marco, nuvola  # noqa: E402
from storia_magrogamer import magro, mic, VIOLA, ROSA, CIANO  # noqa: E402
from storia_usa import capo, bandiera_oipp  # noqa: E402

BOZZA = "bozza" in CHIESTI
LARGO, ALTO, SOTTO = 4.0, 5.0, -0.42              # metri inquadrati e quota del bordo basso
PENDENZA = 10                                     # gradi: si vede un po' di pavimento
CORNICE = "#f0dcc0"


# ── il guscio ────────────────────────────────────────────────────────────────
def via():
    fondale("#131c42", "#131c42", y=30)
    r = STATO["rnd"]
    for _ in range(16):
        palla(r.uniform(-1.95, 1.95), 28, r.uniform(0.2, 1.2) - 1.5, r.uniform(0.008, 0.02), "#ffffff", luce=2.5)
    box(0, 0.6, -0.1, LARGO + 2, 4.6, 0.1, "#7b8098", smusso=0)
    for i in range(-3, 4):
        box(i, -0.85, 0.0, 0.015, 1.7, 0.002, "#666b82", smusso=0)
    box(0, -1.75, -0.12, LARGO + 2, 0.16, 0.13, "#c3c7d6", smusso=0)


def edificio(muro, h, stanza_, luce=44, colore="#ffe2b4", largo=1.5, alto=2.62, fondo=2.0, cornice=CORNICE, pavimento="#8a5a3c"):
    """Una facciata con il piano terra aperto sul palcoscenico."""
    L = 1.94
    for s in (-1, 1):
        box(s * (L + largo) / 2, 0.14, 0, L - largo, 0.28, h, muro, smusso=0)
        box(s * (L - 0.04), 1.2, 0, 0.08, 2.0, h, scura(muro, 0.7), smusso=0)
        box(s * (largo + 0.05), -0.03, 0, 0.1, 0.12, alto + 0.05, cornice)
    box(0, 0.14, alto, 2 * L, 0.28, h - alto, muro, smusso=0)
    box(0, -0.03, alto, 2 * largo + 0.2, 0.12, 0.1, cornice)
    box(0, 0.02, h, 2 * L + 0.02, 0.5, 0.13, cornice)
    box(0, 1.2, h - 0.06, 2 * L, 2.0, 0.06, scura(muro, 0.5), smusso=0)
    box(0, 0.28 + fondo, 0, 2 * largo + 0.3, 0.08, alto + 0.3, stanza_, smusso=0)
    box(0, 0.28 + fondo / 2, -0.03, 2 * largo + 0.3, fondo, 0.05, pavimento, smusso=0)
    box(0, 0.28 + fondo / 2, alto + 0.1, 2 * largo + 0.3, fondo, 0.06, scura(stanza_, 0.9), smusso=0)
    for s in (-1, 1):
        box(s * (largo + 0.12), 0.28 + fondo / 2, 0, 0.06, fondo, alto + 0.2, scura(stanza_, 0.85), smusso=0)
    lampada(0, 1.0, alto + 0.05, luce, colore, 1.4, (0, 1.0, 0))
    lampada(0, -1.6, 2.7, luce * 0.75, colore, 1.2, (0, 0.6, 1.0))


def finestrelle(z, accese="101", colore="#ffd98a", telaio=CORNICE):
    for i, a in enumerate(accese):
        x = (i - (len(accese) - 1) / 2) * 1.12
        box(x, -0.02, z, 0.62, 0.08, 0.82, telaio)
        box(x, -0.07, z + 0.06, 0.5, 0.03, 0.7, colore if a == "1" else "#26345e", luce=0.9 if a == "1" else 0, smusso=0)
        box(x, -0.09, z + 0.06, 0.035, 0.03, 0.7, telaio, smusso=0)
        box(x, -0.12, z - 0.06, 0.74, 0.22, 0.06, telaio)


def insegna(t, z, colore, inchiostro="#ffffff", w=2.5, h=0.52, alto=0.36, luce=0.5):
    box(0, -0.14, z, w, 0.14, h, colore, luce=luce, smusso=0.05)
    scritta(t, 0, -0.225, z + h / 2, alto, inchiostro, luce=0.6, spess=0.012)


def tenda(z, c1, c2="#fff6e6", largo=3.3):
    n = 9
    for i in range(n):
        x = (i - (n - 1) / 2) * largo / n
        box(x, -0.3, z, largo / n + 0.002, 0.72, 0.05, c1 if i % 2 == 0 else c2, rot=(24, 0, 0), smusso=0)
        cil(x, -0.63, z - 0.24, largo / n / 2, 0.1, c1 if i % 2 == 0 else c2, lati=20)


def lampadine(largo, alto, z0=0.1):
    pt = [(-largo, z0 + i * (alto - z0) / 7) for i in range(8)] + [(-largo + i * 2 * largo / 9, alto) for i in range(1, 9)] + [(largo, z0 + i * (alto - z0) / 7) for i in range(8)]
    for x, z in pt:
        palla(x, -0.12, z, 0.055, "#ffd35a", luce=2.2)


def pianta(x, y, k=1.0):
    cil(x, y, 0, 0.15 * k, 0.3 * k, "#c46a3c", r2=0.2 * k)
    for i in range(7):
        palla(x + 0.13 * k * math.cos(i * 0.9), y + 0.1 * k * math.sin(i * 0.9), (0.42 + 0.09 * (i % 3)) * k, 0.14 * k, "#4c9a4a")


# ── i dieci indirizzi ────────────────────────────────────────────────────────
def umarell():
    for x in (-1.75, 0.05, 1.75):
        for y in (0.5, 2.0):
            box(x, y, 0, 0.2, 0.2, 3.7, "#b4b8c6")
    for z in (1.95, 3.7):
        box(0, 1.25, z, 3.9, 1.9, 0.16, "#c6cad6")
    r = STATO["rnd"]
    for j in range(8):
        for i in range(8 - (j > 5) * 3):
            box(-1.6 + i * 0.44 - 0.2 * (j % 2), 1.2, j * 0.19, 0.42, 0.2, 0.17, r.choice(("#c4653f", "#d67a50", "#b85a38")))
    for j in range(4):
        for i in range(7 - 2 * (j > 1)):
            box(1.55 - i * 0.44 + 0.2 * (j % 2), 0.9, 2.11 + j * 0.19, 0.42, 0.2, 0.17, r.choice(("#c4653f", "#d67a50", "#b85a38")))
    for x in (-1.2, -0.2, 0.9, 1.6):               # i ferri che spuntano
        cil(x, 1.1, 3.8, 0.02, 0.5, "#8a5a44", lati=8)
    cil(-0.72, -0.72, 0.0, 0.6, 0.012, "#12141d")
    for s in (-1, 1):
        box(-0.95 + s * 0.68, -1.3, 0, 0.06, 0.06, 1.0, "#eef0f6")
        palla(-0.95 + s * 0.68, -1.3, 1.07, 0.075, "#ffb020", luce=4)
    for j in range(2):
        for i in range(6):
            box(-0.95 - 0.62 + i * 0.248, -1.34, 0.4 + j * 0.33, 0.248, 0.05, 0.18, "#e2342b" if (i + j) % 2 else "#ffffff", smusso=0)
    persona("umarell", dict(FATTI["umarell"]), 0.88, -0.75, -46, "smug", {"L": (0.055, 0.235, 0.92), "R": (-0.05, 0.25, 0.94)}, testa=(-8, 0, 0), busto=0.1,
            gomiti={"L": (0.35, 0.1, 0.2), "R": (-0.35, 0.1, 0.2)}, k=1.32)
    lampada(-0.4, -1.9, 3.4, 95, "#ffe0a8", 1.2, (0, 0.6, 1.2))
    lampada(0, 1.2, 1.9, 24, "#ffd08a", 1.2, (0, 1.0, 0))


def burocrazia():
    edificio("#d9cba8", 3.55, "#8fa8a0", 40, largo=1.42)
    for x in (-1.68, 1.68):
        cil(x, -0.14, 0, 0.17, 0.14, "#fff7e4")
        cil(x, -0.14, 0.1, 0.125, 2.5, "#fff7e4")
        box(x, -0.14, 2.6, 0.4, 0.36, 0.14, "#fff7e4")
    lastra([(-1.9, 0), (1.9, 0), (0, 0.72)], 0, 0.0, 3.66, "#efe3c4", spess=0.3)
    insegna("UFFICIO", 2.86, "#2d4a86", h=0.56, alto=0.4, w=2.3)
    box(-0.1, 1.9, 0, 2.9, 0.5, 1.05, "#7a5236")
    for i, c in enumerate(("#e2342b", "#2f9e78")):
        box(-0.75 + i * 1.4, 1.85, 1.05, 1.1, 0.08, 1.15, "#e9eef2")
        box(-0.75 + i * 1.4, 1.8, 1.15, 0.9, 0.04, 0.8, "#6e8894", smusso=0)
    box(-0.92, 1.72, 1.72, 0.86, 0.05, 0.36, "#e2342b", luce=0.4)
    scritta("CHIUSO", -0.92, 1.68, 1.9, 0.21, "#ffffff", luce=0.5)
    r = STATO["rnd"]
    for x in (1.05,):                              # la pila di pratiche
        for i in range(11):
            box(x + r.uniform(-.04, .04), 1.0, i * 0.075, 0.5, 0.38, 0.07, r.choice(("#fdfbf4", "#ffc629", "#e9dcc0")), giro=r.uniform(-9, 9))
    persona("impiegato", dict(FATTI["impiegato"]), -0.1, -0.7, 22, "open", {"L": (0.6, -0.18, 1.5), "R": (-0.52, -0.22, 1.58)}, testa=(-5, 0, -6), busto=0.15,
            piedi={"L": (0.16, -0.48, 0.5), "R": (-0.13, 0.42, 0.4)}, k=1.28, z=0.18)
    for x, z, a in ((-1.2, 1.5, 20), (1.15, 2.25, -25), (1.35, 1.2, 35), (-1.2, 0.95, -14)):
        f = perno(x, -0.8, z, rot=(r.uniform(-15, 15), a, r.uniform(-20, 20)), k=1.4)
        box(0, 0, 0, 0.2, 0.008, 0.28, "#fdfbf4", padre=f, luce=0.2, smusso=0)
        for j in range(4):
            box(-0.01, -0.008, 0.05 + j * 0.045, 0.14, 0.004, 0.014, "#8f97a6", padre=f, smusso=0)
        box(0.05, -0.008, 0.215, 0.06, 0.004, 0.035, "#d8342c", padre=f, smusso=0)


def duce():
    """Lo studio del quiz: due pulsantoni e un concorrente nel panico."""
    edificio("#43306e", 3.75, "#2b1f58", 38, "#e4d4ff", cornice="#ffc629", pavimento="#3b2a70")
    lampadine(1.55, 2.67)
    insegna("QUIZ", 2.94, "#e2342b", w=1.7, h=0.6, alto=0.46)
    for i in range(7):
        box(-1.3 + i * 0.433, 2.2, 0.0, 0.16, 0.04, 2.6, ("#4a37a0", "#7a4bd6")[i % 2], luce=0.25, smusso=0)
    for x, c in ((-0.95, "#ff5a4f"), (0.95, "#38bdf8")):
        cil(x, 1.3, 2.5, 0.12, 0.2, "#23252f", rot=(180, 0, 0))
        lampada(x, 1.0, 2.45, 16, c, 0.3, (x * 0.7, 0.6, 0.4))
    persona("concorrente", {"corpo": "donna", "skin": "#8a5638", "hair": "#1c1c22", "hair_style": "bob", "top": "#ffc629", "legs": "#23283c"}, 0, 0.75, 0, "open",
            {"L": (0.34, -0.28, 1.5), "R": (-0.34, -0.28, 1.5)}, testa=(0, 8, 0), k=1.3)
    box(0, -0.05, 0, 2.7, 0.62, 0.85, "#5b3fb0", smusso=0.06)
    box(0, -0.37, 0.12, 2.4, 0.03, 0.09, "#ffc629", luce=1.2)
    for x, c, t in ((-0.68, "#e2342b", "SÌ"), (0.68, "#2f86e0", "NO")):
        cil(x, -0.08, 0.85, 0.42, 0.07, "#f4f1ff")
        cil(x, -0.08, 0.92, 0.34, 0.16, c, r2=0.3, luce=0.5)
        scritta(t, x, -0.385, 0.52, 0.32, "#ffffff", luce=0.6)


def lombroso():
    """Il gabinetto di antropologia, 1876."""
    edificio("#5a4a34", 3.6, "#2f4a3c", 34, "#ffd9a0", cornice="#b08a4e", pavimento="#5a3d28")
    insegna("GABINETTO 1876", 2.86, "#23301f", "#7dff6a", w=3.0, h=0.5, alto=0.3, luce=0.05)
    for i in range(3):                             # i ritratti di profilo
        x = -1.0 + i * 0.62
        box(x, 2.2, 1.55, 0.5, 0.06, 0.66, "#b08a4e")
        box(x, 2.16, 1.6, 0.4, 0.03, 0.56, "#efe3c8", smusso=0)
        palla(x, 2.12, 1.96, 0.12, "#4a3a2c", k=(1, .2, 1.2))
        palla(x - 0.13, 2.12, 1.93, 0.05, "#4a3a2c", k=(1, .2, .8))
        box(x, 2.12, 1.62, 0.26, 0.03, 0.18, "#4a3a2c", smusso=0.02)
    persona("dottore", {"age": "old", "skin": "#f0c8a8", "hair": "#d9d6cc", "hair_style": "bald", "beard": True, "mustache": True, "glasses": True, "top": "#2a2730", "legs": "#2a2730", "tie": "#7a2f2a", "width": 1.12},
            -0.5, 0.4, 24, "smug", {"L": (0.5, -0.34, 1.12), "R": (-0.3, -0.22, 0.95)}, testa=(5, 0, 14), k=1.3)
    box(0.62, 0.1, 0, 1.45, 0.6, 0.82, "#6a4128")
    cil(0.62, 0.05, 0.82, 0.26, 0.05, "#b08a4e")
    palla(0.62, 0.05, 1.22, 0.3, "#f4ecd8", k=(1, 1.05, .98))
    box(0.62, -0.1, 0.87, 0.3, 0.3, 0.2, "#f4ecd8", smusso=0.06)
    for s in (-1, 1):
        palla(0.62 + s * 0.11, -0.22, 1.17, 0.085, "#231d18", k=(1, .5, 1.1))
    palla(0.62, -0.26, 1.04, 0.035, "#231d18", k=(.8, .5, 1.2))
    for i in range(4):
        box(0.62 - 0.105 + i * 0.07, -0.255, 0.9, 0.012, 0.012, 0.08, "#7a6a52", smusso=0)
    for z in (1.0, 1.42):                          # la riga verde dello scanner
        box(0.62, -0.34, z, 1.0, 0.012, 0.018, "#39ff14", luce=5, smusso=0)
    for s in (-1, 1):
        box(0.62 + s * 0.5, -0.34, 0.86, 0.018, 0.012, 0.75, "#39ff14", luce=3, smusso=0)
    lampada(0.62, -0.7, 1.3, 5, "#39ff14", 0.5, (0.62, 0, 1.1))


def generatori():
    """Il condominio: un campanello per generatore."""
    m = "#a8505a"
    box(0, 1.1, 0, 3.88, 2.2, 4.1, m, smusso=0)
    box(0, 0.98, 4.1, 3.98, 2.44, 0.14, CORNICE)
    box(0, -0.03, 2.62, 3.94, 0.16, 0.12, CORNICE)
    for i in range(6):
        box(0, -0.01, 0.25 + i * 0.4, 3.89, 0.03, 0.045, scura(m, 0.65), smusso=0)
    finestrelle(3.0, "101")
    for x, c in ((-1.12, "#23283c"), (1.12, "#23283c")):        # chi spia da dietro il vetro
        palla(x, -0.125, 3.4, 0.15, c, k=(1, .1, 1.1))
        box(x, -0.125, 3.06, 0.4, 0.02, 0.22, c, smusso=0.009)
    box(-0.72, -0.06, 0, 1.55, 0.2, 2.4, CORNICE)
    box(-0.72, -0.12, 0, 1.24, 0.14, 2.16, "#ffcf7a", luce=0.9, smusso=0)
    for s in (-1, 1):
        box(-0.72 + s * 0.31, -0.2, 0, 0.58, 0.06, 0.8, "#6a4128")
        for a in (-0.27, 0.27):
            box(-0.72 + s * 0.31 + a, -0.2, 0.8, 0.055, 0.06, 1.36, "#6a4128")
        box(-0.72 + s * 0.31, -0.2, 2.06, 0.58, 0.06, 0.11, "#6a4128")
    palla(-0.8, -0.27, 1.05, 0.045, "#ffc629")
    box(-0.72, -0.5, 0, 1.75, 0.6, 0.1, "#c9c4bb")
    x, z = 0.98, 0.42
    box(x, -0.12, z, 1.16, 0.2, 2.02, "#dfe3ee", smusso=0.05)
    box(x, -0.23, z + 1.56, 0.9, 0.04, 0.32, "#23283a")
    for i in range(5):
        box(x, -0.26, z + 1.61 + i * 0.05, 0.76, 0.02, 0.02, "#9aa0b6", smusso=0)
    for i in range(10):
        a, b_ = i % 2, i // 2
        box(x - 0.25 + a * 0.5, -0.24, z + 0.13 + b_ * 0.275, 0.4, 0.08, 0.19, ("#ffb400", "#38bdf8", "#ff4fa0", "#5fd07a")[(i + b_) % 4], luce=0.8, smusso=0.03)
    pianta(-1.72, -0.5, 0.9)
    lampada(-0.2, -1.7, 2.9, 62, "#ffd9a0", 1.2, (0, 0, 1.2))


def poveri_maschi():
    edificio("#59709f", 3.95, "#4c63a0", 30, "#cfdcff", pavimento="#8a6a4e")
    finestrelle(2.98, "000")
    quadro_muro(-0.95, 1.4, 0.6, 0.8, "#23252f", "#d8574a", y=2.24)
    scritta("NO", -0.95, 2.18, 1.92, 0.2, "#ffffff")
    scritta("GAIN", -0.95, 2.18, 1.72, 0.16, "#ffffff")
    marco(0, 0.1, 5, "sad", {"L": (0.25, -0.05, 0.84), "R": (-0.2, -0.32, 1.32)}, testa=(5, 8, 0), k=1.28)
    nuvola(0, 0.3, 2.42, 0.95, "#8a93ab")
    r = STATO["rnd"]
    for _ in range(46):
        x = r.uniform(-.7, .7)
        cil(x, 0.95 if abs(x) < 0.33 else r.uniform(-.1, .5), r.uniform(.15, 2.1), 0.01, r.uniform(.12, .22), "#bfe0ff", luce=0.9, lati=6, rot=(0, 6, 0))
    cil(0, 0.1, 0.0, 0.72, 0.012, "#8fb4e8", ruvido=0.1)
    cil(1.05, 0.5, 0, 0.16, 0.34, "#c46a3c", r2=0.2)
    filo([(1.05, .5, .3), (1.09, .5, .72), (1.3, .46, .76), (1.4, .44, .56)], 0.022, "#8a7a4a")


def magrogamer():
    edificio("#4a3c8e", 3.7, "#322a5c", 40, "#ffb4e4", cornice="#2c2450", pavimento="#3a3050")
    insegna("LIVE", 2.9, "#e2342b", w=1.5, h=0.56, alto=0.42)
    for i in range(6):
        for j in range(3):
            lastra([(0.29 * math.cos(R(60 * a)), 0.29 * math.sin(R(60 * a))) for a in range(6)], -1.15 + i * 0.46, 2.2, 1.15 + j * 0.53 + (0.265 if i % 2 else 0),
                   (VIOLA, "#4a3c86", ROSA)[(i + j) % 3], spess=0.05, luce=1.0 if (i + j) % 3 == 2 else 0.15)
    for s in (-1, 1):
        box(s * 1.4, 1.9, 0, 0.06, 0.06, 2.6, CIANO, luce=4)
    poltrona(0, 0.75, 0, ROSA)
    magro(0, 0.62, 0, "joy", {"L": (0.42, -0.2, 1.42), "R": (-0.42, -0.2, 1.42)}, testa=(-2, 0, 0), k=1.3)
    scrivania(0, -0.12, 2.5, 0.62, "#e9e6f5")
    monitor(-0.82, -0.1, -20, 0.66, marchio=ROSA)
    tastiera(0.05, -0.12, colore="#23252f", tasto=ROSA)
    mic(0.85, -0.05)
    for x, z, k in ((-0.95, 2.2, .3), (0.95, 2.3, .24), (1.15, 1.72, .2)):
        cuore(x, -0.1, z, k, giro=16 * x)


def usa():
    edificio("#e6d2a2", 3.5, "#2f8f6a", 42, "#ffe2a8", cornice="#fff7e4", pavimento="#c9a86a")
    for x in (-1.7, 1.7):
        cil(x, -0.14, 0.05, 0.13, 2.5, "#fff7e4")
        box(x, -0.14, 2.55, 0.42, 0.36, 0.14, "#fff7e4")
    lastra([(-1.9, 0), (1.9, 0), (0, 0.7)], 0, 0.0, 3.62, "#f4e6c0", spess=0.3)
    lastra(stella_pt(), 0, -0.2, 3.92, "#dd2b26", spess=0.04, k=0.2, luce=0.4)
    for i in range(5):                              # festoni
        for j in range(5):
            u = (i + j / 5) / 5
            box(-1.42 + u * 2.84 + 0.05, -0.14, 2.96 - 0.17 * math.sin(math.pi * j / 5), 0.12, 0.04, 0.2, ("#2a9a4b", "#ffc629")[i % 2], smusso=0)
    bandiera_oipp(-1.3, 0.7, 0, 2.45, 1.25, 0.82)
    capo(0.38, 0.0, -8, "joy", {"L": (0.5, -0.12, 1.6), "R": (-0.3, -0.24, 1.0)}, testa=(-2, 0, 0), k=1.32)
    cil(0.02, -0.5, 0, 0.14, 0.03, "#23252f")
    cil(0.02, -0.5, 0, 0.022, 1.42, "#23252f")
    palla(0.02, -0.52, 1.48, 0.075, "#8f95aa")
    for x in (-1.05, 1.2):
        cil(x, -0.6, 0, 0.17, 0.5, "#23252f")
        cil(x, -0.6, 0.18, 0.175, 0.1, "#ffc629")


def etero():
    edificio("#2f7f86", 3.65, "#e0987a", 46, "#ffe0c4", cornice="#fff6e6", pavimento="#b98a5e")
    tenda(2.8, "#e2546a")
    insegna("AFFITTASI", 3.02, "#ffc21a", "#1f2233", w=2.6, h=0.54, alto=0.38, luce=0.35)
    c = persona("fidanzato", {"skin": "#e8b48c", "hair": "#3a2417", "hair_style": "riga", "top": "#23283c", "legs": "#23283c", "tie": "#d8342c", "width": 1.12, "height": 1.0},
                0, 0.3, 6, "joy", {"L": (0.3, -0.42, 1.18), "R": (-0.24, -0.02, 0.84)}, k=1.1, z=0.16)
    cil(0, 0.3, 0, 0.62, 0.16, "#fff6e6")
    cil(0, 0.3, 0.03, 0.635, 0.05, "#ffc21a", luce=0.8)
    q = c["polso"]("L")
    cil(q.x, q.y - 0.05, q.z - 0.2, 0.03, 0.36, "#4c9a4a", r2=0.11)
    for i in range(10):
        palla(q.x + 0.14 * math.cos(i * 2.4) * (i / 10 + .3), q.y - 0.08 + 0.07 * math.sin(i * 2.4), q.z + 0.22 + 0.04 * (i % 3), 0.07, ("#ff4d6d", "#ffffff", "#ff8fa3")[i % 3], luce=0.15)
    p = perno(-0.98, 0.0, 0.98, rot=(0, 8, 0))       # il cartellino del prezzo
    lastra([(-0.36, -0.22), (0.24, -0.22), (0.4, 0), (0.24, 0.22), (-0.36, 0.22)], 0, 0, 0, "#ffffff", padre=p, luce=0.2)
    scritta("€ / ora", -0.07, -0.03, 0, 0.2, "#d8342c", padre=p)
    cuore(-1.0, 1.9, 1.75, 0.5)
    cuore(1.0, 1.9, 1.7, 0.38)
    pianta(1.25, 0.1, 1.0)


def translator():
    """Un burro, un asino: la traduzione è garantita."""
    edificio("#c8553d", 3.6, "#f0c24a", 44, "#fff0c8", cornice="#fff6e6", pavimento="#a8703f")
    insegna("ITA → ESP", 2.86, "#8a1f1a", w=2.5, h=0.54, alto=0.38)
    persona("prof", {"skin": "#f0c8a8", "hair": "#6b3f22", "hair_style": "ricci", "glasses": True, "top": "#3f73c8", "legs": "#3a3f5c", "tie": "#ffc629"}, -0.72, 0.35, 16, "joy",
            {"L": (0.4, -0.4, 1.2), "R": (-0.26, -0.02, 0.86)}, k=1.12)
    box(-0.16, -0.26, 1.27, 0.42, 0.24, 0.05, "#ffffff", smusso=0.02)
    box(-0.16, -0.26, 1.32, 0.32, 0.16, 0.14, "#ffe36a", luce=0.15, smusso=0.02)
    g, s_ = "#8d8f9c", "#e6e2da"                    # l'asino
    a = perno(0.8, 0.75, 0, k=1.05)
    palla(0.12, 0.2, 0.78, 0.42, g, padre=a, k=(1.15, 1, .85))
    for x, y in ((-0.18, 0.0), (0.42, 0.0), (-0.18, 0.4), (0.42, 0.4)):
        cil(x, y, 0, 0.085, 0.55, g, padre=a)
        cil(x, y, 0, 0.095, 0.1, "#3a3a44", padre=a)
    cil(-0.18, 0.0, 0.9, 0.2, 0.5, g, r2=0.17, rot=(12, -14, 0), padre=a)
    palla(-0.32, -0.14, 1.46, 0.25, g, padre=a, k=(1, 1, 1.05))
    palla(-0.36, -0.4, 1.34, 0.17, s_, padre=a, k=(1.05, 1, .85))
    for s in (-1, 1):
        palla(-0.32 + s * 0.13, -0.05, 1.82, 0.085, g, padre=a, k=(.8, .6, 2.5))
        palla(-0.33 + s * 0.13, -0.095, 1.82, 0.055, "#e8a9a0", padre=a, k=(.7, .5, 2.4))
        palla(-0.34 + s * 0.1, -0.36, 1.54, 0.05, "#ffffff", padre=a)
        palla(-0.345 + s * 0.1, -0.405, 1.54, 0.026, "#1c1c22", padre=a)
        palla(-0.36 + s * 0.06, -0.56, 1.37, 0.02, "#4a4a55", padre=a)
    fumetto(-0.86, -0.42, 2.42, 1.05, 0.4, "burro", "#ffffff", alto=0.26, coda=1)
    fumetto(0.86, -0.42, 2.42, 1.15, 0.4, "¿burro?", "#ffc629", alto=0.26, coda=-1)


VIE = [umarell, burocrazia, duce, lombroso, generatori, poveri_maschi, magrogamer, usa, etero, translator]
volute = set(CHIESTI) - {"bozza"}
for f in VIE:
    n = f.__name__.replace("_", "-")
    if volute and n not in volute:
        continue
    pulisci()
    sc = comune.scena(campioni=20 if BOZZA else 128)
    sc.render.use_persistent_data = False
    sc.render.film_transparent = False
    contorno_cycles(P)
    STATO["rnd"] = random.Random(n)
    cielo("#6a78c4", 0.55, 0.8, "#b9c8ff", (-0.35, -0.9, 0.9))
    via()
    f()
    t = R(PENDENZA)                                  # la stessa ripresa per tutti, o i bordi non combaciano
    c, su = sc.camera, V((0, math.sin(t), math.cos(t)))
    c.data.type, c.data.sensor_fit, c.data.ortho_scale = "ORTHO", "HORIZONTAL", LARGO
    c.location = su * (SOTTO + ALTO / 2) + V((0, -math.cos(t), math.sin(t))) * 12
    c.rotation_euler = (math.pi / 2 - t, 0, 0)
    sc.render.resolution_x, sc.render.resolution_y = 800, round(800 * ALTO / LARGO)
    sc.render.resolution_percentage = 40 if BOZZA else 100
    sc.render.filepath = os.path.join(USCITA, "strada-%s.png" % n)
    bpy.ops.render.render(write_still=True)
