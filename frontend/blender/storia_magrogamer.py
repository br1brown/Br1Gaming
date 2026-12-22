"""I quadri di «Magrogamer09». blender -b -P storia_magrogamer.py -- <cartella> [quadri]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quadri import *  # noqa: E402,F403

VIOLA, ROSA, CIANO = "#7a4bd6", "#ff4fa0", "#35d6e8"
MAGRO = {"skin": "#f3c9ab", "hair": "#3fbfae", "hair_style": "cowlick", "top": VIOLA, "legs": "#23283c", "width": 0.84, "testa_extra": cuffie()}
FAVI = {"skin": "#c98a5e", "hair": "#2a1a12", "hair_style": "ricci", "top": "#ff8a2b", "legs": "#3b5488", "width": 1.2, "testa_extra": cuffie("#f4efe6", "#ffc629")}


def magro(x=0, y=0, giro=0, umore="happy", mani=None, n="magro", **k):
    return persona(n, MAGRO, x, y, giro, umore, mani, **k)


def favi(x=0, y=0, giro=0, umore="happy", mani=None, n="favi", **k):
    return persona(n, FAVI, x, y, giro, umore, mani, **k)


def studio(luce=1.0, onda=True):
    """La sua stanza da live: led, pannelli, mensole."""
    stanza("#322a5c", "#3a3050", laterale=False)
    r = STATO["rnd"]
    for i in range(5):                                    # pannelli fonoassorbenti
        for j in range(2):
            lastra([(0.27 * math.cos(R(60 * a)), 0.27 * math.sin(R(60 * a))) for a in range(6)], -2.25 + i * 0.43, 1.83, 1.55 + j * 0.5 + (0.25 if i % 2 else 0),
                   (VIOLA, "#4a3c86", ROSA)[(i + j) % 3], spess=0.05, luce=0.5 * luce if (i + j) % 3 == 2 else 0.08)
    if onda:
        box(0, 1.8, 2.72, 7.4, 0.05, 0.05, CIANO, luce=4 * luce)
        lampada(0, 1.5, 2.65, 26 * luce, "#35d6e8", 3, (0, 1.9, 0))
    box(1.75, 1.72, 1.45, 1.5, 0.24, 0.04, "#f4efe6")
    box(1.75, 1.72, 2.0, 1.5, 0.24, 0.04, "#f4efe6")
    for i in range(5):
        cil(1.2 + i * 0.28, 1.7, 1.49, 0.05, 0.1 + 0.05 * (i % 2), ("#ffc629", "#d8574a", CIANO, "#4fae7b", ROSA)[i])
        palla(1.2 + i * 0.28, 1.7, 1.68 + 0.05 * (i % 2), 0.065, ("#ffc629", "#d8574a", CIANO, "#4fae7b", ROSA)[i])
        box(1.2 + i * 0.28, 1.7, 2.04, 0.05 + r.uniform(0, .1), 0.18, 0.24, r.choice(("#d8574a", "#3f73c8", "#4fae7b", "#ffc629")))
    cielo("#8a7ad0", 0.6 * luce, 0.0)
    lampada(-2.0, -1.8, 2.5, 60 * luce, "#ffc4e0", 1.2, (0, 0, 1.1))
    lampada(2.2, -1.8, 2.5, 66 * luce, "#d0eaff", 1.2, (0, 0, 1.1))


def mic(x, y, z=0.77):
    cil(x, y, z, 0.07, 0.02, "#23252f")
    filo([(x, y, z), (x + 0.02, y + 0.02, z + 0.16), (x - 0.04, y + 0.1, z + 0.26)], 0.01, "#23252f")
    cil(x - 0.04, y + 0.08, z + 0.24, 0.035, 0.11, "#23252f", rot=(-60, 0, 0))
    palla(x - 0.04, y + 0.17, z + 0.29, 0.042, "#9aa0b4")


def in_live(umore="happy", mani=None, luce=1.0, testa=(4, 0, 0), busto=0.06, live="LIVE", camera_=True):
    studio(luce)
    poltrona(0, 0.12, 0, ROSA)
    c = magro(0, 0.02, 0, umore, mani or {"L": (0.16, -0.42, 0.84), "R": (-0.16, -0.42, 0.84)}, seduto=0.48, testa=testa, busto=busto)
    scrivania(0, -0.74, 2.0, 0.7, "#e9e6f5")
    tastiera(0, -0.54, colore="#23252f", tasto=ROSA)
    monitor(-0.7, -0.76, -24, 0.62, marchio=ROSA)
    mic(0.52, -0.62)
    box(-0.45 if live == "LIVE" else -0.6, 1.8, 2.2, 0.66, 0.08, 0.28, "#e2342b" if live == "LIVE" else "#3a3f4e", luce=0.6 if live == "LIVE" else 0)
    scritta(live, -0.45 if live == "LIVE" else -0.6, 1.74, 2.34, 0.18, "#ffffff", luce=1 if live == "LIVE" else 0)
    if camera_:
        camera((0.2, -4.35, 1.75), (0, 0, 1.4), 39)
    return c


def copertina():
    in_live("joy", {"L": (0.4, -0.18, 1.3), "R": (-0.4, -0.18, 1.3)}, testa=(-4, 0, 0), busto=0)
    for x, z, k in ((-1.5, 2.1, .3), (1.45, 1.35, .24), (1.7, 2.2, .3), (-1.2, 1.5, .2), (.95, 2.25, .18)):
        cuore(x, -0.2, z, k, giro=20 * x)
    fumetto(-1.55, -0.25, 1.62, 0.62, 0.28, "GOAT!", CIANO, alto=0.14, coda=1)
    fumetto(1.35, -0.25, 1.8, 0.6, 0.28, "50.000", "#ffc629", alto=0.14)
    camera((0.15, -4.4, 1.7), (0, 0, 1.42), 39)


def tono_live():
    in_live("happy", {"L": (0.42, -0.2, 1.32), "R": (-0.16, -0.42, 0.84)}, testa=(0, 6, 0))
    for x, z, t, c in ((-1.35, 2.0, "Ciao!", "#ffffff"), (1.25, 2.1, "Grande!", CIANO), (1.45, 1.6, "GG", "#8fe0b0")):
        fumetto(x, -0.2, z, 0.7, 0.3, t, c, alto=0.15, coda=1 if x < 0 else -1)
    for x, z in ((-1.0, 1.6), (.95, 1.75), (-1.55, 1.55)):
        cuore(x, -0.2, z, 0.18)


def moderazione_chat():
    """La chat è una coda fuori da un locale, e il buttafuori decide."""
    stanza("#2b2450", "#3a3050", laterale=False)
    cielo("#5a4aa0", 0.4, 0)
    lampada(0, -2.2, 3.0, 90, "#ffe0f0", 1.8, (0, 0, 1))
    lampada(-1.4, 1.2, 2.9, 40, "#ff4fa0", 1.0)
    box(-1.35, 1.8, 0, 1.3, 0.1, 2.3, "#14101f")
    box(-1.35, 1.76, 2.35, 1.4, 0.08, 0.4, ROSA, luce=0.8)
    scritta("CHAT", -1.35, 1.7, 2.55, 0.28, "#ffffff", luce=1)
    persona("butta", {"skin": "#8a5638", "hair": "#1c1c22", "hair_style": "bald", "beard": True, "top": "#1f2230", "legs": "#1f2230", "width": 1.55, "height": 1.05, "head": 1.1, "tie": "#e2342b"}, -0.55, 0.3, 14, "neutral",
            {"L": (0.05, -0.3, 1.08), "R": (-0.05, -0.33, 1.14)})
    magro(-1.55, 0.35, 12, "happy", {"L": (0.3, -0.24, 1.25)})
    for x in (0.1, 1.05, 2.0):
        cil(x, -0.25, 0, 0.12, 0.03, "#c9a24a", metallo=.4)
        cil(x, -0.25, 0, 0.025, 0.85, "#c9a24a", metallo=.4)
        palla(x, -0.25, 0.88, 0.05, "#c9a24a")
    for x in (0.1, 1.05):
        filo([(x, -0.25, 0.8), (x + 0.475, -0.25, 0.6), (x + 0.95, -0.25, 0.8)], 0.03, "#b3202c")
    for i, (t, c) in enumerate((("Ciao :)", "#8fe0b0"), ("@#%!", "#ff5a4a"), ("GG", CIANO))):
        x = 0.55 + i * 0.68                               # i messaggi in fila, con le gambe
        for s in (-0.12, 0.12):
            cil(x + s, 0.35, 0, 0.03, 0.62, "#23252f")
            box(x + s, 0.3, 0, 0.09, 0.17, 0.06, "#23252f")
        fumetto(x, 0.35, 0.86 + 0.08 * (i % 2), 0.6, 0.5, t, c, alto=0.16, coda=0)
        for s in (-0.09, 0.09):
            palla(x + s, 0.3, 1.2 + 0.08 * (i % 2), 0.055, "#ffffff")
            palla(x + s - 0.02, 0.25, 1.2 + 0.08 * (i % 2), 0.028, "#1f2233")
    camera((0.2, -4.4, 1.5), (0.2, 0, 1.2), 38)


def rapporto_streamer():
    studio()
    a = magro(-0.46, 0, 42, "joy", {"L": (0.12, -0.44, 1.22), "R": (-0.24, 0, .86)})
    b_ = favi(0.5, 0, -42, "joy", {"R": (-0.12, -0.46, 1.22), "L": (0.27, 0, .86)})
    q = (a["polso"]("L") + b_["polso"]("R")) / 2
    lastra(stella_pt(8, .55), q.x, q.y + 0.1, q.z, "#ffc629", spess=0.03, k=0.24, luce=0.6)
    camera((0, -3.4, 1.5), (0, 0, 1.32), 38)


def platea(n, y0, x1=2.6, seme=3):
    r = random.Random(seme)
    for j in range(2):
        for i in range(n):
            x = -x1 + 2 * x1 * (i + 0.5 * j) / (n - 1)
            c = r.choice(("#4a2c1c", "#1c1c22", "#c98d3e", "#8a4a22", "#6b6f7c", "#e07ba0"))
            palla(x, y0 - j * 0.62, 0.86 + r.uniform(-.05, .05), 0.19, c, k=(1, 1, 1.08))
            palla(x, y0 - j * 0.62, 0.42, 0.33, r.choice(("#d8574a", "#3f73c8", "#4fae7b", "#ffc629", "#7a5bb0")), k=(1, .7, 1))


def rapporto_pubblico():
    """Sul palco, da solo, coi riflettori addosso."""
    cielo("#3a2f70", 0.3, 0)
    box(0, 2.2, 0, 14, 0.1, 6, "#2b2450", smusso=0)
    box(0, 1.2, 0, 5.4, 2.0, 0.42, "#5b3b8a", smusso=0.03)
    box(0, 0.19, 0.3, 5.4, 0.03, 0.05, ROSA, luce=2.5)
    box(0, -3, -0.1, 14, 8, 0.1, "#2a2440", smusso=0)
    for s in (-1, 1):
        for i in range(7):
            cil(s * (2.0 + i * 0.17), 2.05, 0.4, 0.1, 4, "#b3202c" if i % 2 else "#94192a")
    magro(0, 1.0, 0, "open", {"L": (0.09, -0.28, 1.3), "R": (-0.42, -0.2, 1.15)}, z=0.42)
    cil(0.09, 0.66, 1.72, 0.018, 0.16, "#23252f", rot=(20, 0, 0))
    palla(0.08, 0.63, 1.88, 0.045, "#c9ccd6")
    platea(8, -0.9)
    for s in (-1, 1):
        l = lampada(s * 2.2, -0.6, 3.8, 48, "#fff2d0", 0.5, (0, 1.0, 1.4))
        l.data.spread = R(50)
    lampada(0, -3.4, 2.6, 40, "#a48cff", 1.5, (0, -1, .8))
    camera((0, -4.6, 1.75), (0, 1, 1.42), 38)


def errore(x, y, z, k=1.0):
    lastra([(-0.32, -0.26), (0.32, -0.26), (0, 0.3)], x, y, z, "#ffc629", spess=0.06, k=k, luce=0.4)
    scritta("!", x, y - 0.05, z - 0.05 * k, 0.4 * k, "#1f2233", spess=0.012)


def crash_live():
    in_live("open", {"L": (0.33, -0.1, 1.4), "R": (-0.33, -0.1, 1.4)})
    for x, z, k in ((-1.35, 2.05, 1.0), (1.3, 2.05, 1.0), (1.55, 1.45, .7)):
        errore(x, -0.2, z, k)
    for i in range(6):
        palla(-0.75 + 0.05 * math.sin(i * 2), -0.72, 1.36 + i * 0.13, 0.07 + i * 0.018, "#8a8f9c")
    lampada(-0.6, -0.4, 1.3, 7, "#ff5a3a", 0.3, (0, 0, 1.2))


def erba(x, y, z, s=0.6, sopra="#6fbf4f", sotto="#8a5f3c"):
    box(x, y, z, s, s, s, sotto, smusso=0.008)
    box(x, y, z + s * 0.78, s + 0.006, s + 0.006, s * 0.23, sopra, smusso=0.008)


def serata_minecraft():
    """Dentro un mondo a cubi: la canna da zucchero cresce, la chat no."""
    fondale("#ffd0a0", "#7c6fd0")
    r = STATO["rnd"]
    for i in range(-7, 8):
        for j in range(0, 9):
            h = max(0, int((j - 2) * 0.5 + r.random())) if abs(i) > 1 or j > 3 else 0
            erba(i * 0.6, j * 0.6 - 0.8, -0.6 + h * 0.3)
    for x, y in ((-2.1, 1.9), (2.5, 2.2)):
        for i in range(3):
            box(x, y, 0.4 + i * 0.4, 0.4, 0.4, 0.4, "#7a5230", smusso=0.006)
        for a in range(-1, 2):
            for b_ in range(-1, 2):
                for c in range(2):
                    if r.random() < .88:
                        box(x + a * 0.42, y + b_ * 0.42, 1.5 + c * 0.42, 0.42, 0.42, 0.42, scura("#4c9a4a", r.uniform(.85, 1.15)), smusso=0.006)
    for i in range(6):
        x = 0.72 + (i % 3) * 0.3
        for z in range(2 + i % 3):
            box(x, 0.2 + (i // 3) * 0.35, z * 0.3, 0.12, 0.12, 0.29, "#9fdc7a", smusso=0.01)
    magro(-0.35, 0, 8, "neutral", {"L": (0.3, -0.3, 1.0)}, testa=(-8, 0, 0))
    q = (-0.02, -0.38, 0.98)
    for i in range(6):
        box(q[0] + i * 0.05, q[1], q[2] + i * 0.05, 0.055, 0.055, 0.055, "#8a5f3c", smusso=0.003)
    for i, j in ((5, 3), (4, 4), (6, 4), (3, 5), (5, 6), (6, 5), (7, 2), (7, 3)):
        box(q[0] + i * 0.055, q[1], q[2] + j * 0.055, 0.058, 0.058, 0.058, CIANO, smusso=0.003, luce=0.2)
    for x, z, t, c in ((-1.45, 2.0, "KING!", "#ffc629"), (0.35, 2.12, "SOLO TU", "#ffffff"), (1.5, 1.9, "@#%!", "#ff5a4a")):
        fumetto(x, -0.2, z, 0.82, 0.3, t, c, alto=0.16, coda=1 if x < 0 else -1)
    cielo("#e9d8ff", 0.75, 3.0, "#ffd9a0", (-0.9, -0.7, 0.9))
    camera((0.1, -4.2, 1.6), (0.1, 0, 1.28), 38)


def meme_sfugge():
    """La sua faccia, ovunque."""
    stanza("#2b2450", "#3a3050", laterale=False)
    cielo("#8a7ad0", 0.45, 0)
    lampada(0, -2.6, 2.9, 90, "#ffe9f6", 1.8, (0, 0, 1.3))
    didas = ("NIENTE TASSE", "NIENTE PALESTRA", "NIENTE ERBA", "NIENTE VERDURE", "NIENTE LUNEDI", "NIENTE SONNO")
    for i in range(6):
        x, z = (-1.55, 0, 1.55)[i % 3], 0.95 if i > 2 else 2.0
        if i == 4:
            continue
        c = ("#ffc629", CIANO, ROSA, "#8fe0b0", "#ff8a2b", "#ffb3c0")[i]
        box(x, 1.2, z, 1.15, 0.05, 0.92, "#ffffff")
        box(x, 1.17, z + 0.2, 1.05, 0.05, 0.67, c, smusso=0)
        m = magro(x, 1.08, 0, "joy", n="meme%d" % i, k=0.62, z=z + 0.2 - 0.62)
        for o in [m["body"], *m["extra"]]:
            o.hide_render = o is not m["body"]
        taglia(m["body"], z + 0.2)
        scritta(didas[i], x, 1.13, z + 0.1, 0.115, "#1f2233")
    magro(0, -0.2, 0, "open", {"L": (0.3, -0.12, 1.42), "R": (-0.3, -0.12, 1.42)})
    camera((0, -3.9, 1.6), (0, 0, 1.55), 36)


def taglia(o, z):
    """Tiene solo ciò che sta sopra z: il busto che spunta dalla cornice."""
    c = box(0, 0, z - 20, 60, 60, 20, "#000000", smusso=0)
    if "contorno" in o.modifiers:
        o.modifiers["contorno"].show_render = False
    c.hide_render = True
    c.display_type = "WIRE"
    m = o.modifiers.new("taglio", "BOOLEAN")
    m.operation, m.object, m.solver = "DIFFERENCE", c, "EXACT"


def pera(x, y, z, k=1.0, faccia=None, colore="#b8d84a"):
    p = perno(x, y, z, k=k)
    palla(0, 0, 0.14, 0.15, colore, padre=p)
    palla(0, 0, 0.29, 0.1, colore, padre=p, k=(1, 1, 1.25))
    filo([(0, 0, 0.38), (0.015, 0, 0.44), (0.04, 0, 0.48)], 0.01, "#6b4a2e", p)
    lastra([(0, 0), (0.06, 0.05), (0.14, 0.04), (0.07, -0.02)], 0.02, 0, 0.44, "#4c9a4a", spess=0.008, padre=p)
    return p


def succo(x, y, z, k=1.0, luce=0.0):
    p = perno(x, y, z, k=k)
    cil(0, 0, 0, 0.13, 0.4, "#c6e24a", padre=p, luce=luce, ruvido=0.25)
    cil(0, 0, 0.4, 0.13, 0.12, "#c6e24a", r2=0.055, padre=p, luce=luce, ruvido=0.25)
    cil(0, 0, 0.52, 0.06, 0.06, "#4c9a4a", padre=p)
    cil(0, 0, 0.09, 0.134, 0.24, "#ffffff", padre=p)
    scritta("BenBevi", 0, -0.135, 0.27, 0.058, "#4c9a4a", padre=p)
    pera(0, -0.05, 0.1, 0.32).parent = p
    return p


def sponsor_succo():
    studio(0.8)
    c = magro(-0.35, 0, 12, "open", {"L": (0.34, -0.34, 1.12), "R": (-0.3, -0.12, 1.4)}, testa=(8, 0, 14))
    q = c["polso"]("L")
    succo(q.x + 0.06, q.y - 0.1, q.z - 0.18, 1.1, 0.5)
    lampada(q.x + 0.1, q.y - 0.4, q.z + 0.1, 5, "#c6ff3a", 0.3, (-0.3, 0, 1.4))
    scrivania(1.25, 0.1, 1.2, 0.6, "#e9e6f5")
    for i in range(4):
        succo(0.88 + i * 0.27, 0.1, 0.77, 0.75, 0.25)
    for x, z in ((0.75, 1.95), (1.35, 1.75)):
        p = perno(x, -0.1, z)                             # teschietto da etichetta di veleno
        palla(0, 0, 0.05, 0.13, "#ffffff", padre=p, luce=0.2)
        box(0, 0, -0.12, 0.13, 0.12, 0.1, "#ffffff", padre=p, luce=0.2)
        for s in (-1, 1):
            palla(s * 0.05, -0.1, 0.05, 0.036, "#1f2233", padre=p)
    camera((0.35, -3.6, 1.5), (0.35, 0, 1.28), 38)


def sponsor_aftermath():
    """Piovono pere."""
    in_live("open", {"L": (0.24, -0.1, 1.72), "R": (-0.24, -0.1, 1.72)}, testa=(10, 0, 0), busto=0.2, live="OOPS")
    r = STATO["rnd"]
    for i in range(26):
        x, y, z = r.uniform(-2, 2), r.uniform(-.5, .8), r.uniform(1.0, 2.6)
        if abs(x) < 0.5:
            x += 0.6 if x > 0 else -0.6
        p = pera(x, y, z, r.uniform(.5, .85))
        p.rotation_euler = (r.uniform(-1, 1), r.uniform(-1.5, 1.5), 0)
    for i in range(6):
        pera(-0.3 + i * 0.22, -0.85 + 0.05 * (i % 2), 0.77, 0.45)
    fumetto(-1.3, -0.5, 2.12, 0.95, 0.32, "E il succo?", "#ff8a7a", alto=0.16, coda=1)
    fumetto(1.25, -0.5, 1.75, 0.8, 0.32, "PERA?!", "#ffffff", alto=0.17)


def torre(x, y, w, h, colore, luci, z=0.0, giro=0):
    p = perno(x, y, z, giro)
    box(0, 0, 0, w, 0.45, h, colore, padre=p, smusso=0.02)
    if luci:
        box(0, -0.225, 0.06, w - 0.08, 0.01, h - 0.12, "#14101f", padre=p)
        for i in range(3):
            z_ = 0.17 + i * (h - 0.3) / 2.4
            filo([(0.09 * math.cos(math.tau * a / 24), -0.24, z_ + 0.09 * math.sin(math.tau * a / 24)) for a in range(24)], 0.014, luci[i], p, 3, True, False)
            for a in range(5):
                box(0, -0.236, z_, 0.015, 0.004, 0.08, "#9a90c8", padre=p, rot=(0, a * 72, 0), luce=0.6)
    else:
        box(0, -0.23, h * 0.72, w * 0.7, 0.01, 0.05, scura(colore, 0.7), padre=p)
        cil(0.03, -0.23, h * 0.5, 0.02, 0.01, "#4fae7b", rot=(90, 0, 0), padre=p, luce=1)


def black_friday():
    """Il vecchio computer fa gli occhi dolci, quello nuovo fa le luci."""
    studio(0.85)
    magro(0, 0, 0, "smug", {"L": (0.13, -0.24, 1.36), "R": (-0.05, -0.3, 1.02)}, testa=(0, 0, -14))
    torre(-1.15, 0.05, 0.42, 0.85, "#d9d2bd", None, giro=10)
    for s in (-1, 1):
        palla(-1.15 + s * 0.08, -0.2, 0.53, 0.05, "#ffffff")
        palla(-1.14 + s * 0.08, -0.245, 0.535, 0.026, "#1f2233")
    filo([(-1.21, -0.22, 0.38), (-1.15, -0.23, 0.35), (-1.09, -0.22, 0.38)], 0.008, "#1f2233")
    box(1.15, 0.05, 0, 0.75, 0.7, 0.3, "#ffffff")
    torre(1.15, 0.05, 0.5, 1.05, "#1a1626", (ROSA, CIANO, VIOLA), 0.3, -10)
    lampada(1.1, -0.7, 1.0, 9, "#ff7ad0", 0.4, (1.1, 0, 1))
    r = STATO["rnd"]
    for i in range(26):
        moneta(r.uniform(-0.75, 2.0), r.uniform(-0.75, -0.3), 0.02, 0.09, r.uniform(0, 90), (r.uniform(-15, 15), 0, 0))
    for i in range(9):
        moneta(r.uniform(-1.7, 1.8), 0.4, r.uniform(1.7, 2.4), 0.1, r.uniform(-40, 40))
    cartello(1.75, -0.35, 1.45, "-70%", 0.62, 0.34, "#e2342b", "#ffffff", 0.2, -8, 1.4)
    camera((0.2, -4.0, 1.4), (0.2, 0, 1.12), 38)


def testata():
    stanza("#3a4a80", "#6b6078", laterale=False)
    cielo("#c0ccf0", 0.5, 0.6)
    lampada(0, -2, 3, 70, "#fff0e0", 1.5, (0, 0, 1.1))
    box(0, 1.8, 1.0, 1.7, 0.06, 1.25, "#f7f3ea")
    scritta("IlWebbeh", 0, 1.75, 2.02, 0.3, "#d8342c")
    cuore(0, 1.76, 1.5, 0.5, giro=0)
    scritta("?", 0, 1.72, 1.52, 0.34, "#ffffff")
    for s in (-1, 1):
        palla(s * 0.55, 1.76, 1.52, 0.15, "#2b3352", k=(1, .3, 1.1))
        palla(s * 0.55, 1.77, 1.2, 0.22, "#2b3352", k=(1, .2, .7))
    c = persona("giorna", {"corpo": "donna", "skin": "#f0bf9b", "hair": "#c8442f", "hair_style": "bob", "glasses": True, "top": "#ffc629", "coat": "#b98a5e", "legs": "#3a4156"}, -0.75, 0, 36, "open",
                {"L": (0.2, -0.5, 1.32), "R": (-0.12, -0.28, 1.05)}, busto=0.1)
    q = c["polso"]("L")
    cil(q.x + 0.02, q.y - 0.05, q.z - 0.02, 0.022, 0.2, "#23252f", rot=(0, 55, 0))
    palla(q.x + 0.2, q.y - 0.05, q.z + 0.12, 0.055, "#d8342c")
    m = magro(0.72, 0, -28, "neutral", {"R": (-0.05, -0.33, 1.42), "L": (0.27, 0, .86)}, testa=(0, 0, 10))
    camera((0, -3.5, 1.5), (0, 0, 1.34), 38)


def preview_videogioco():
    studio(0.7)
    c = magro(0.15, 0, 0, "open", {"L": (0.2, -0.36, 1.0), "R": (-0.2, -0.36, 1.0)}, testa=(0, 0, 22))
    box(0.15, -0.42, 0.9, 0.5, 0.3, 0.36, "#1f2a55", smusso=0.02)
    for a in (-0.16, 0.16):
        box(0.15 + a, -0.42, 0.895, 0.03, 0.31, 0.37, "#c9ccd6")
    box(0.15, -0.6, 0.97, 0.15, 0.06, 0.13, "#ffc629", smusso=0.015)
    filo([(0.1, -0.6, 1.09), (0.1, -0.6, 1.16), (0.15, -0.6, 1.2), (0.2, -0.6, 1.16), (0.2, -0.6, 1.09)], 0.014, "#c9ccd6")
    scritta("TOP SECRET", 0.15, -0.575, 1.21, 0.066, "#ff5a4a")
    r = STATO["rnd"]
    for i in range(14):
        a = r.uniform(0, math.tau)
        lastra(stella_pt(4, .3), 0.15 + math.cos(a) * r.uniform(.35, .6), -0.35, 1.1 + math.sin(a) * r.uniform(.25, .5), "#ffe29a", k=r.uniform(.03, .06), spess=0.01, luce=2)
    favi(-0.72, 0.4, 24, "smug", {"L": (0.3, -0.36, 1.2), "R": (-0.27, 0, .86)}, testa=(4, -14, -6), busto=0.14)
    fumetto(-1.25, 0.1, 2.12, 0.95, 0.32, "Qualcosina?", "#ffffff", alto=0.145, coda=1)
    lampada(0.15, -0.7, 1.5, 6, "#ffe29a", 0.3, (0.15, 0, 1.3))
    camera((-0.15, -3.4, 1.52), (-0.15, 0, 1.36), 38)


def fiamma(x, y, z, k=1.0):
    pt = [(0, 0.5), (0.1, 0.28), (0.2, 0.32), (0.26, 0.02), (0.16, -0.18), (0, -0.22), (-0.16, -0.18), (-0.26, 0.02), (-0.16, 0.2), (-0.09, 0.14)]
    lastra(pt, x, y, z, "#ff5a1f", spess=0.05, k=k, luce=1.2)
    lastra([(a * 0.6, b * 0.6 - 0.06) for a, b in pt], x, y - 0.03, z, "#ffc629", spess=0.05, k=k, luce=1.6)


def ospite_controverso():
    studio(0.9)
    for x, g in ((-0.8, 20), (0.85, -20)):
        p = perno(x, 0.15, 0, g)
        box(0, 0, 0.12, 0.85, 0.75, 0.36, "#d8574a", padre=p, smusso=0.07)
        box(0, 0.34, 0.12, 0.95, 0.2, 1.0, "#c84a3e", padre=p, smusso=0.08)
        for s in (-1, 1):
            box(s * 0.43, 0, 0.12, 0.16, 0.75, 0.55, "#c84a3e", padre=p, smusso=0.06)
    magro(-0.8, 0, 20, "open", {"L": (0.2, -0.34, .72), "R": (-0.24, -0.08, 1.5)}, seduto=0.5, testa=(0, 0, 10))
    persona("osvaldo", {"skin": "#f0bf9b", "hair": "#c9c9cf", "hair_style": "riga", "beard": True, "glasses": True, "top": "#3f5a4a", "tie": "#8e2320", "legs": "#4a4f5c", "width": 1.15}, 0.85, 0, -20, "smug",
            {"R": (-0.36, -0.3, 1.0), "L": (0.24, -0.3, .72)}, seduto=0.5)
    fumetto(0.75, 0.1, 1.93, 1.35, 0.36, "La facile? Roba da @#%!", "#ffffff", alto=0.115)
    for i, k in enumerate((.55, .75, .5, .8, .6)):
        fiamma(0.2 + i * 0.28, 0.22, 2.2, k * 0.75)
    cil(0, -0.35, 0.42, 0.3, 0.03, "#f4efe6")
    cil(0, -0.35, 0, 0.03, 0.42, "#c9a24a")
    tazza(0.08, -0.35, 0.45, VIOLA)
    camera((0, -4.0, 1.55), (0, 0, 1.3), 36)


def proposta_azienda():
    stanza("#6b7690", "#7d8292", laterale=False)
    cielo("#c8d2ea", 0.45, 0)
    lampada(0, -2, 3.2, 90, "#ffffff", 2, (0, 0, .9))
    for i in range(3):                                      # dietro, chi ci lavora già
        x = -1.75 + i * 1.05
        scrivania(x, 1.0, 0.95, 0.5, "#9aa2b4")
        persona("schiavo%d" % i, {"skin": ("#f0bf9b", "#d99a6c", "#8a5638")[i], "hair": ("#6b3f22", "#2a1a12", "#1c1c22")[i], "hair_style": ("short", "bob", "ricci")[i], "corpo": ("uomo", "donna", "uomo")[i], "top": "#a9b0c0", "legs": "#5b6274"},
                x, 1.55, 0, "sad", {"L": (0.2, -0.36, 0.86), "R": (-0.2, -0.36, 0.86)}, seduto=0.47, testa=(26, 10 * (i - 1), 0), busto=0.35)
        monitor(x - 0.25, 1.0, -20, 0.34, "#5b6274")
        for j in range(5):
            box(x + 0.28, 0.98, 0.77 + j * 0.04, 0.24, 0.2, 0.035, "#ffffff", giro=j * 6, smusso=0.002)
    quadro_muro(1.35, 2.2, 1.5, 0.45, "#23252f", "#23252f")
    scritta("ARMAND LETAL", 1.35, 1.78, 2.42, 0.17, "#ffc629", luce=0.4)
    c = persona("dirigente", {"skin": "#f0c8a8", "hair": "#1c1c22", "hair_style": "riga", "top": "#2b3350", "tie": "#ffc629", "legs": "#1f2433", "width": 1.15}, -0.15, -0.2, 32, "joy",
                {"L": (0.2, -0.46, 1.08), "R": (-0.42, -0.1, 1.2)})
    q = c["polso"]("L")
    box(q.x + 0.12, q.y - 0.04, q.z - 0.08, 0.3, 0.012, 0.4, "#ffffff", rot=(-12, 0, 10), smusso=0.002)
    for i in range(5):
        box(q.x + 0.11, q.y - 0.055 - i * 0.012, q.z + 0.23 - i * 0.05, 0.2, 0.004, 0.012, "#9aa2b4", rot=(-12, 0, 10), smusso=0)
    magro(1.05, -0.2, -30, "open", {"R": (-0.12, -0.34, 1.15), "L": (0.26, 0, .86)})
    for i in range(3):
        p = perno(1.75 - i * 0.02, -0.35 + i * 0.32, 0, k=0.9 + 0.1 * (i % 2))
        palla(0, 0, 0.2, 0.24, "#c98d5e", padre=p, k=(1, 1, .9))
        cil(0, 0, 0.38, 0.07, 0.1, "#c98d5e", r2=0.12, padre=p)
        scritta("€", 0, -0.24, 0.2, 0.24, "#5b3b28", padre=p)
    camera((0.15, -4.1, 1.6), (0.15, 0, 1.36), 37)


def nuove_regole():
    """La modalità censura: la spada adesso spara fiori."""
    studio(0.8)
    c = magro(0, 0, 0, "sad", {"L": (0.24, -0.36, 1.06), "R": (-0.27, -0.02, .86)}, testa=(8, 0, -12))
    q = c["polso"]("L")
    p = perno(q.x, q.y - 0.05, q.z - 0.02, rot=(0, 24, 0), k=1.15)
    cil(0, 0, -0.1, 0.022, 0.2, "#6b4a2e", padre=p)
    box(0, 0, 0.1, 0.24, 0.05, 0.04, "#c9a24a", padre=p)
    box(0, 0, 0.14, 0.075, 0.025, 0.62, "#ffb3d0", padre=p)
    for i in range(5):
        for a in range(5):
            palla((0.1 if i % 2 else -0.1) + 0.045 * math.cos(a * 1.257), -0.02, 0.24 + i * 0.12 + 0.045 * math.sin(a * 1.257), 0.03, ("#ffffff", "#ffc629", CIANO)[i % 3], padre=p)
        palla(0.1 if i % 2 else -0.1, -0.04, 0.24 + i * 0.12, 0.026, "#ff8a2b", padre=p)
    box(-0.95, -0.1, 1.55, 1.15, 0.05, 0.36, "#1f2233", rot=(0, -8, 0))
    scritta("CENSURATO", -0.95, -0.14, 1.73, 0.165, "#ffffff", rot=(90, -8, 0))
    r = STATO["rnd"]
    for i in range(16):
        x, z = r.uniform(-1.8, 1.9), r.uniform(.4, 2.4)
        if abs(x) > .55 and not (x < 0 and 1.4 < z < 2.1):
            for a in range(5):
                palla(x + 0.05 * math.cos(a * 1.257), 0.3, z + 0.05 * math.sin(a * 1.257), 0.034, ("#ff8fc0", "#ffffff", "#ffc629")[i % 3])
            palla(x, 0.27, z, 0.03, "#ff8a2b")
    camera((0.05, -3.7, 1.5), (0.05, 0, 1.3), 38)


def reality_casa():
    """Casa del Pianeta: verde davanti, trivella dietro."""
    fondale("#e6f6ff", "#8fd0f4")
    box(0, 8, -0.1, 60, 26, 0.1, "#7cc06a", smusso=0)
    p = perno(-0.4, 2.6)
    box(0, 0, 0, 2.7, 1.8, 1.7, "#f7f3ea", padre=p)
    lastra([(-1.6, 0), (1.6, 0), (0, 1.0)], 0, 0, 1.7, "#4c9a4a", spess=2.1, padre=p)
    box(0, -0.92, 0, 0.55, 0.05, 1.15, "#4c9a4a", padre=p)
    for s in (-1, 1):
        box(s * 0.85, -0.92, 0.6, 0.55, 0.05, 0.6, "#a9d8ff", padre=p)
        box(s * 0.85, -0.95, 0.5, 0.65, 0.12, 0.1, "#8a5a34", padre=p)
        for i in range(5):
            palla(s * 0.85 - 0.24 + i * 0.12, -0.97, 0.63, 0.055, ("#ff8fa3", "#ffc629")[i % 2], padre=p)
    box(0, -1.08, 1.85, 1.9, 0.05, 0.36, "#ffffff", padre=p)
    scritta("CASA DEL PIANETA", 0, -1.12, 2.03, 0.17, "#2f8f4b", padre=p)
    for s in (-1, 1):                                        # le telecamere
        box(s * 1.3, -1.05, 1.5, 0.14, 0.28, 0.12, "#23252f", padre=p, giro=s * 14)
        palla(s * 1.3, -1.2, 1.56, 0.04, "#e2342b", padre=p, luce=2)
    trivella(2.6, 5.2, 4.8, "#5fae5a")
    trivella(-3.7, 6.2, 4.8, "#5fae5a")
    cartello(1.95, 1.2, 1.05, "DOROTHEA", 1.0, 0.36, "#2f8f4b", "#ffffff", 0.17, 0, 1.05)
    albero(-2.5, 1.6, 2.2)
    magro(0.95, -0.35, -10, "smug", {"L": (0.3, 0, .9), "R": (-0.05, -0.28, 1.38)})
    persona("green", {"corpo": "donna", "skin": "#f0bf9b", "hair": "#c98d3e", "hair_style": "long", "top": "#ffffff", "coat": "#4c9a4a", "legs": "#2f6f3f"}, -0.75, -0.3, 22, "joy", {"L": (0.4, -0.2, 1.2), "R": (-0.4, -0.2, 1.2)})
    cielo("#e2f2ff", 0.8, 3.0)
    camera((0.15, -4.3, 1.5), (0.15, 0, 1.4), 36)


def trivella(x, y, h, c="#3a4156"):
    r = 0.09 * h
    for a in range(3):
        for s in range(4):
            sx, sy = ((-1, -1), (1, -1), (1, 1), (-1, 1))[s]
            tx, ty = ((-1, -1), (1, -1), (1, 1), (-1, 1))[(s + 1) % 4]
            k0, k1 = 1 - a / 3 * 0.8, 1 - (a + 1) / 3 * 0.8
            A, B_ = (x + sx * r * k0 * 2, y + sy * r * k0 * 2, a * h / 3), (x + sx * r * k1 * 2, y + sy * r * k1 * 2, (a + 1) * h / 3)
            C = (x + tx * r * k1 * 2, y + ty * r * k1 * 2, (a + 1) * h / 3)
            filo([A, B_], 0.035, c, liscio=False)
            filo([A, C], 0.022, c, liscio=False)
            filo([B_, C], 0.025, c, liscio=False)
    box(x, y, h, r, r, 0.14, c)


def metodo_follower():
    """BoostiAMO: la macchina di cui nessuno spiega come funziona."""
    studio(0.85)
    p = perno(0.65, 0.35)
    box(0, 0, 0, 1.25, 0.7, 1.35, "#e23e8c", padre=p, smusso=0.06)
    box(0, -0.34, 0.82, 1.0, 0.05, 0.34, "#14101f", padre=p)
    scritta("999.999", 0, -0.375, 0.99, 0.22, "#7dff6a", padre=p, luce=2)
    scritta("BoostiAMO", 0, -0.36, 1.25, 0.15, "#ffffff", padre=p, luce=0.3)
    for i in range(3):
        cil(-0.35 + i * 0.2, -0.35, 0.62, 0.05, 0.03, ("#ffc629", CIANO, "#e2342b")[i], rot=(90, 0, 0), padre=p, luce=0.8)
    box(0.15, -0.36, 0.2, 0.6, 0.06, 0.26, "#14101f", padre=p)
    cil(0.15, 0, 1.35, 0.2, 0.3, "#8a8f9c", r2=0.42, padre=p)
    filo([(0.62, -0.1, 0.8), (0.78, -0.12, 0.95), (0.8, -0.14, 1.25)], 0.028, "#c9ccd6", p)
    palla(0.8, -0.14, 1.28, 0.075, "#e2342b", padre=p)
    r = STATO["rnd"]
    for i in range(30):                                      # follower tutti uguali
        x, z = 0.8 + r.uniform(-1.0, 0.8), 0
        q = perno(x, -0.45 - r.uniform(0, .5), 0)
        palla(0, 0, 0.17, 0.055, "#c9ccd6", padre=q)
        cil(0, 0, 0, 0.065, 0.13, "#c9ccd6", r2=0.035, padre=q)
    favi(1.62, -0.05, -20, "joy", {"R": (-0.2, -0.3, 1.24), "L": (0.42, -0.2, 1.3)})
    magro(-0.75, -0.1, 24, "smug", {"L": (0.12, -0.26, 1.36), "R": (-0.05, -0.3, 1.02)})
    camera((0.4, -4.1, 1.55), (0.4, 0, 1.18), 38)


def accusa_favijanni():
    studio(0.6)
    favi(0.35, 0, -4, "sad", {"L": (0.22, -0.06, 1.72), "R": (-0.22, -0.06, 1.72)}, testa=(12, 0, 0))
    magro(-0.6, 0.05, 16, "angry", {"L": (0.4, -0.14, 1.24), "R": (-0.4, -0.34, 1.2)})
    r = STATO["rnd"]
    for i in range(22):
        x, y, z = r.uniform(-1.9, 2), r.uniform(-.2, .9), r.uniform(.3, 2.5)
        if abs(x - 0.35) < .5 or abs(x + .6) < .45:
            z = r.uniform(2.05, 2.45)
        q = perno(x, y, z, rot=(r.uniform(-20, 20), r.uniform(-35, 35), r.uniform(-25, 25)))
        box(0, 0, 0, 0.36, 0.015, 0.23, "#fbf6e4", padre=q, smusso=0.003)
        lastra([(-0.17, 0.225), (0.17, 0.225), (0, 0.09)], 0, -0.01, 0, "#e3d9bb", spess=0.004, padre=q)
        scritta("TASSE", 0, -0.016, 0.05, 0.062, "#d8342c", padre=q, spess=0.002)
    for s in (-1, 1):                                        # le dita puntate
        for i in range(2):
            z = 1.1 + i * 0.45
            x = 0.35 + s * (1.75 if s > 0 else 2.2)
            c = ("#f0bf9b", "#8a5638")[i]
            cil(x + s * 0.5, -0.3, z, 0.075, 0.55, ("#3f73c8", "#4fae7b")[i], rot=(0, -s * 90, 0))
            palla(x, -0.3, z, 0.1, c)
            cil(x, -0.3, z + 0.02, 0.035, 0.24, c, rot=(0, -s * 90, 0))
    camera((0, -3.9, 1.55), (0, 0, 1.36), 37)


def moderatore_disastro():
    """Il potere dà alla testa, e la testa ha una corona."""
    studio(0.85)
    m = persona("mod", {"skin": "#f6d0b0", "hair": "#8a4a22", "hair_style": "bob", "top": "#4fae7b", "legs": "#3a4156", "width": 1.12, "glasses": True, "testa_extra": corona}, 0.6, 0, -10, "angry", {"R": (-0.38, -0.14, 1.52), "L": (0.27, -0.12, 1.0)})
    q = m["polso"]("R")
    p = perno(q.x, q.y - 0.05, q.z - 0.05, rot=(0, -30, 0), k=1.2)
    cil(0, 0, -0.15, 0.025, 0.6, "#8a5a34", padre=p)
    box(0, 0, 0.42, 0.42, 0.2, 0.22, "#ff5a4a", padre=p, smusso=0.03)
    scritta("BAN", 0, -0.11, 0.53, 0.14, "#ffffff", padre=p)
    magro(-0.75, 0.05, 10, "sad", {"L": (0.05, -0.2, 1.52), "R": (-0.26, 0, .86)}, testa=(16, 0, 0))
    for x, z, t in ((1.5, 1.95, "Zitto!"), (1.6, 1.35, "Ciao"), (-1.6, 1.9, "Ma io..."), (-0.35, 2.3, "Aiuto")):
        fumetto(x, 0.25, z, 0.7, 0.3, t, "#c9ccd6", alto=0.14, coda=0)
        divieto(x, 0.14, z, 0.22)
    camera((0.1, -3.9, 1.6), (0.1, 0, 1.38), 38)


def corona(name, spec, hr, sxy, ov, coll, on):
    m = P.mat("corona", "#ffc629", 0.35, emit=0.25)
    out = [P.cyl_obj(name + "_corona", hr * 0.72, hr * 0.68, hr * 0.32, (0, 0, hr * 1.12), m, coll)]
    for i in range(8):
        a = math.tau * i / 8
        out.append(P.cyl_obj(name + "_punta", 0.001, hr * 0.17, hr * 0.42, (hr * 0.62 * math.cos(a), hr * 0.62 * math.sin(a), hr * 1.45), m, coll))
        out.append(P.uv_sphere(name + "_gemma", hr * 0.08, (1, 1, 1), (hr * 0.62 * math.cos(a), hr * 0.62 * math.sin(a), hr * 1.68), P.mat("gemma", "#e2342b", 0.3, emit=0.3), 12, 8, coll))
    return out


def coriandoli(n, z0=0.4, z1=2.6):
    r = STATO["rnd"]
    for _ in range(n):
        box(r.uniform(-2.2, 2.2), r.uniform(-0.3, 1.2), r.uniform(z0, z1), 0.05, 0.004, 0.09, r.choice((ROSA, CIANO, "#ffc629", "#8fe0b0", "#ffffff")), rot=[r.uniform(0, 180) for _ in range(3)], smusso=0, luce=0.3)


def ending_amicizia():
    studio(1.1)
    magro(-0.3, 0, 6, "joy", {"L": (0.38, 0.05, 1.42), "R": (-0.42, -0.14, 1.55)})
    favi(0.32, -0.02, -6, "joy", {"R": (-0.36, 0.08, 1.38), "L": (0.42, -0.14, 1.58)})
    coriandoli(150)
    for x, z, k in ((-1.3, 1.9, .34), (1.35, 1.95, .34), (0.0, 2.25, .26), (-1.6, 1.2, .22), (1.65, 1.25, .22)):
        cuore(x, 0, z, k, giro=12 * x)
    camera((0, -3.5, 1.5), (0, 0, 1.4), 38)


def ending_indenne():
    """La community brinda, col succo alla pera."""
    in_live("happy", {"L": (0.26, -0.34, 1.1), "R": (-0.2, -0.42, 0.84)}, testa=(2, 0, 0), busto=0.02)
    succo(0.3, -0.42, 1.0, 0.6, 0.15)
    filo([(0.3, -0.42, 1.33), (0.27, -0.4, 1.43), (0.12, -0.36, 1.45)], 0.009, "#ff5a4a")
    for x, z, t in ((-1.35, 1.95, "Salute!"), (1.3, 2.05, "Ci sei!"), (1.5, 1.5, "Pera <3")):
        fumetto(x, -0.2, z, 0.8, 0.3, t, "#e9f7b0", alto=0.15, coda=1 if x < 0 else -1)
    for x in (-0.28, -0.1, 0.28):
        pera(x + 0.12, -0.92, 0.77, 0.5)


def ending_difficile():
    """Si riparte, col nastro adesivo."""
    in_live("sad", {"L": (0.17, -0.42, 0.86), "R": (-0.32, -0.42, 0.95)}, luce=0.55, testa=(8, 0, -8))
    for a in (-22, 24):
        box(-0.7, -0.79, 1.08, 0.5, 0.012, 0.06, "#d9c98a", rot=(0, a, -24), smusso=0)
    pt = [(0.65, 2.3), (0.95, 2.22), (1.15, 1.95), (1.4, 1.98), (1.75, 1.45)]
    filo([(x, -0.1, z) for x, z in pt], 0.028, "#ff5a4a", liscio=False, luce=0.8)
    cil(1.75, -0.1, 1.45, 0.001, 0.16, "#ff5a4a", r2=0.09, rot=(0, -32, 0), luce=0.8)
    fumetto(-1.3, -0.2, 1.95, 0.9, 0.32, "Ti do un'altra\npossibilità", "#c9ccd6", alto=0.1, coda=1)
    cil(0.72, -0.9, 0.77, 0.08, 0.05, "#d9c98a")


def ending_chiusura():
    """Sedia vuota, cuffie sulla scrivania, una lucina ancora accesa."""
    studio(0.0, onda=False)
    cielo("#3a3f78", 0.55, 0.0)
    poltrona(0.1, 0.25, 24, "#5a4a8a", "#8a8f9c")
    scrivania(0, -0.74, 2.0, 0.7, "#8d8aa0")
    monitor(-0.7, -0.76, -24, 0.62, schermo="#14151c", luce=0)
    p = perno(0.25, -0.75, 0.80, rot=(78, 0, 25), k=1.25)
    filo([(0.13 * math.cos(math.pi * i / 12), 0.16 * math.sin(math.pi * i / 12), 0) for i in range(13)], 0.013, "#23252f", p)
    for s in (-1, 1):
        cil(s * 0.115, 0, 0, 0.055, 0.04, "#23252f", rot=(0, 90, 0), padre=p)
        cil(s * 0.115, 0, 0, 0.03, 0.045, ROSA, rot=(0, 90, 0), padre=p, luce=0.6)
    box(-0.9, 1.8, 1.55, 1.15, 0.08, 0.36, "#23252f")
    scritta("OFFLINE", -0.9, 1.74, 1.73, 0.23, "#8a8f9c", luce=0.5)
    for x, y in ((1.15, -0.3), (1.6, -0.15)):
        box(x, y, 0, 0.5, 0.42, 0.36, "#c98d5e", giro=x * 14)
        box(x, y, 0.36, 0.51, 0.08, 0.004, "#e6cf9f", giro=x * 14, smusso=0)
    l = lampada(0.2, 0.2, 3.4, 60, "#ffe6b8", 0.25, (0.1, 0, 0))
    l.data.spread = R(55)
    camera((0.2, -3.9, 1.65), (0.1, 0, 1.1), 38)


if __name__ == "__main__":
    esegui("magrogamer09", [copertina, tono_live, moderazione_chat, rapporto_streamer, rapporto_pubblico, crash_live, serata_minecraft, meme_sfugge, sponsor_succo, sponsor_aftermath,
                            black_friday, testata, preview_videogioco, ospite_controverso, proposta_azienda, nuove_regole, reality_casa, metodo_follower, accusa_favijanni, moderatore_disastro,
                            ending_amicizia, ending_indenne, ending_difficile, ending_chiusura])
