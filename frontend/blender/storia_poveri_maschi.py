"""I quadri di «Poveri maschi» (Marco). blender -b -P storia_poveri_maschi.py -- <cartella> [quadri]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quadri import *  # noqa: E402,F403

MARCO = {"skin": "#f3c4a2", "hair": "#d9a441", "hair_style": "short", "glasses": True, "beard": True, "top": "#c8202f", "legs": "#3b5488", "width": 1.02}


def marco(x=0, y=0, giro=0, umore="neutral", mani=None, n="marco", **k):
    return persona(n, MARCO, x, y, giro, umore, mani, **k)


def camera_sua(notte=False, muro="#7f93bd"):
    stanza(scura(muro, 0.75) if notte else muro, "#a97d55")
    finestra(-1.75, 1.0, vetro="#16204a" if notte else "#a9d8ff", luce=0.5 if notte else 1.0)
    if notte:
        palla(-1.5, 1.80, 1.95, 0.12, "#fff6d0", luce=2)
    scaffale(2.1, piani=4, w=1.1)
    quadro_muro(0.75, 1.55, 0.6, 0.8, "#23252f", "#d8574a")
    scritta("NO", 0.75, 1.82, 2.05, 0.2, "#ffffff")
    scritta("PAIN", 0.75, 1.82, 1.87, 0.16, "#ffffff")
    if notte:
        cielo("#5a6cb8", 0.55, 0.0)
        lampada(-2.2, -1.6, 2.8, 60, "#b4c4ff", 1.5, (0, 0, 1))
    else:
        cielo("#dfeaf7", 0.7, 1.6)
        lampada(1.6, -1.4, 3.0, 60, "#ffe0b0", 1.2, (0, 0, 0.8))


def al_computer(umore, mani=None, notte=True, busto=0.12, testa=(8, 0, 0)):
    camera_sua(notte)
    sedia(0, 0.1, colore="#4a4f5c")
    c = marco(0, 0.02, 0, umore, mani or {"L": (0.17, -0.46, 0.83), "R": (-0.17, -0.46, 0.83)}, seduto=0.47, busto=busto, testa=testa)
    scrivania(0, -0.72, 1.9, 0.7)
    tastiera(0, -0.56)
    monitor(-0.62, -0.72, -28, 0.62, marchio="#cfd6e4")
    tazza(0.66, -0.7, 0.77, "#f2b134")
    lampada(-0.5, -0.7, 1.05, 4.5, "#9fd0ff", 0.4, (0, 0, 1.25))
    camera((0.2, -4.3, 1.75), (0, 0, 1.38), 40)
    return c


def pioggia(n, x0, x1, y0, y1, z0=0.2, z1=3.2, evita=None):
    r = STATO["rnd"]
    for _ in range(n):
        x, y, z = r.uniform(x0, x1), r.uniform(y0, y1), r.uniform(z0, z1)
        if evita and evita(x, y, z):
            continue
        cil(x, y, z, 0.006, r.uniform(0.1, 0.2), "#bfe0ff", luce=0.5, lati=6, rot=(0, 6, 0))


def nuvola(x, y, z, k=1.0, c="#5b6478"):
    p = perno(x, y, z, k=k)
    for a, b, d, r in ((0, 0, 0, .3), (-.3, .02, -.05, .23), (.3, 0, -.04, .24), (-.14, -.12, .12, .22), (.16, -.1, .1, .2), (-.5, 0, -.1, .15), (.5, 0, -.1, .16)):
        palla(a, b, d, r, c, padre=p)
    return p


def copertina():
    """La sua nuvoletta personale, mentre a tutti gli altri splende il sole."""
    fondale("#ffe3b8", "#8fc7ee")
    box(0, 4, -0.1, 40, 14, 0.1, "#b9c4cf", smusso=0)
    for i, (x, h, c) in enumerate(((-5.2, 5, "#e9a26b"), (-2.7, 6.4, "#f0d08a"), (0, 5.4, "#d98a7a"), (2.6, 6.6, "#9cc0a0"), (5.2, 5.2, "#e9b98a"))):
        palazzo(x, 6.5, 2.4, 2, h, c)
    persona("lui", {"skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "riga", "top": "#ffffff", "legs": "#2d3f66", "height": 1.08, "width": 1.15}, 1.75, 1.3, -20, "joy", {"R": (-0.34, -0.2, 1.15), "L": (0.27, -0.05, .85)})
    persona("lei", {"corpo": "donna", "skin": "#f6d0b0", "hair": "#8a4a22", "hair_style": "long", "top": "#f2b134", "legs": "#3b5488"}, 2.45, 1.4, 25, "joy", {"R": (-0.3, -0.1, .9), "L": (0.3, -0.2, 1.1)})
    marco(-0.75, -0.1, 6, "sad", {"L": (0.25, -0.02, 0.84), "R": (-0.25, -0.02, 0.84)}, testa=(14, 0, 0), busto=0.12)
    nuvola(-0.75, -0.1, 2.28, 0.95)
    pioggia(70, -1.3, -0.2, -0.5, 0.4, 0.05, 2.0)
    cil(-0.75, -0.1, 0.0, 0.62, 0.006, "#8fb4d8", ruvido=0.1)
    cielo("#dcebfa", 0.8, 3.0)
    camera((0.55, -4.9, 1.5), (0.55, 0, 1.36), 40)


def start():
    """Fermata dell'autobus: piove solo su di lui, gli altri l'ombrello ce l'hanno."""
    fondale("#a7b4c4", "#6b7b92")
    box(0, 4, -0.1, 40, 14, 0.1, "#7d8794", smusso=0)
    for x, h, c in ((-4.4, 5, "#a08672"), (-1.8, 6, "#8c8f86"), (1, 5.2, "#9a7a72"), (3.8, 6, "#7f9086")):
        palazzo(x, 5.5, 2.5, 2, h, c, luce=0.5)
    cil(-1.75, 0.6, 0, 0.035, 2.5, "#ffc629")
    box(-1.75, 0.58, 2.1, 0.55, 0.05, 0.42, "#2f5bea")
    scritta("BUS", -1.75, 0.545, 2.31, 0.18, "#ffffff")
    marco(-0.55, -0.1, 8, "angry", {"L": (0.24, -0.05, 0.84), "R": (-0.24, -0.05, 0.84)}, testa=(8, 0, 0), busto=0.1)
    c1 = persona("chad", {"skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "riga", "top": "#2f8f6b", "legs": "#2d3f66", "height": 1.12, "width": 1.25}, 1.15, 0.7, -12, "smug", {"L": (0.2, -0.26, 1.2), "R": (-0.3, 0, .9)})
    persona("stacy", {"corpo": "donna", "skin": "#f6d0b0", "hair": "#8a4a22", "hair_style": "long", "top": "#e07ba0", "legs": "#4a4f5c"}, 0.55, 0.85, 10, "happy")
    q = c1["polso"]("L")
    cil(q.x, q.y, q.z - 0.1, 0.014, 1.3, "#23252f")
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=16, radius=1.05)
    bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < 0.25], context="VERTS")
    o = _om(bm)
    o.location = (q.x - 0.4, q.y, q.z + 0.62)
    o.scale = (1, 1, 0.62)
    pioggia(330, -3.4, 3.6, -1.6, 2.4, 0, 3.4, lambda x, y, z: x > -0.1 and y > 0 and z < 2.3)
    cielo("#aebccd", 0.85, 0.5)
    lampada(-1.5, -2.5, 3, 50, "#dfe8ff", 1.5, (-.5, 0, 1.2))
    camera((0.15, -3.9, 1.4), (0.15, 0, 1.3), 38)


def _om(bm):
    o = quadri_nuovo(bm, "#e23e5c")
    m = o.modifiers.new("s", "SOLIDIFY")
    m.thickness = 0.015
    return o


def social_media():
    al_computer("angry", testa=(6, 0, 10))
    fumetto(-1.45, -0.35, 1.85, 0.95, 0.42, "Donne\ndiscriminate?", alto=0.12, coda=1, giro=-8)
    fumetto(1.2, -0.2, 1.9, 0.8, 0.32, "Giusto!", "#7ec8ff", alto=0.14, giro=8)
    fumetto(1.45, -0.3, 1.38, 0.72, 0.3, "Brava!", "#8fe0b0", alto=0.14, giro=8)
    for x, z, k in ((-1.2, 1.35, 1.2), (-1.65, 1.22, 0.9), (0.95, 2.35, 1.0)):
        pollice(x, -0.3, z, k)
    cuore(-0.95, -0.3, 2.3, 0.22)


def call_mom():
    """Due stanze tagliate a metà: lui al buio, lei in cucina."""
    box(0, 0, -0.1, 9, 5, 0.1, "#a97d55", smusso=0)
    box(-2.2, 1.95, 0, 4.4, 0.1, 4, "#4c5a86", smusso=0)
    box(2.2, 1.95, 0, 4.4, 0.1, 4, "#ffd9a0", smusso=0)
    box(0, 0.6, 0, 0.12, 2.7, 4, "#f4efe6")
    finestra(-1.25, 1.25, 0.9, 1.0, "#16204a", luce=0.5)
    letto(-1.6, 0.85, 90, "#3f5590")
    marco(-1.05, 0.05, 15, "sad", {"R": (-0.25, -0.12, 1.12), "L": (0.2, -0.33, 0.66)}, seduto=0.52, testa=(6, 8, 0), busto=0.12, gomiti={"R": (-0.5, 0, -0.2)})
    # cucina
    box(2.0, 1.6, 0, 3.2, 0.6, 0.88, "#ffffff")
    box(2.0, 1.58, 0.88, 3.3, 0.66, 0.05, "#c98d5e")
    for i in range(4):
        box(0.8 + i * 0.8, 1.29, 0.08, 0.72, 0.03, 0.72, "#e9f3ee")
        palla(1.05 + i * 0.8, 1.26, 0.7, 0.025, "#c9a24a")
    cil(2.45, 1.55, 0.93, 0.17, 0.2, "#d8574a")
    cil(2.45, 1.55, 1.13, 0.18, 0.02, "#b8413a")
    palla(2.45, 1.55, 1.17, 0.03, "#23252f")
    for i in range(3):
        palla(2.4 + i * 0.05, 1.5, 1.32 + i * 0.16, 0.07 + i * 0.02, "#ffffff")
    finestra(1.3, 1.45, 0.8, 0.8, "#bfe6ff", tende="#e07ba0")
    persona("mamma", {"corpo": "donna", "skin": "#f0bf9b", "hair": "#8d8f98", "hair_style": "bun", "top": "#4fae7b", "legs": "#6b5a44", "dress": True, "glasses": True, "width": 1.15},
            1.1, 0.1, -12, "joy", {"L": (0.25, -0.12, 1.42), "R": (-0.32, -0.32, 1.05)}, testa=(0, -6, 0), gomiti={"L": (0.5, 0, -0.2)})
    fumetto(1.42, -0.1, 2.06, 1.15, 0.42, "Guarda il lato\npositivo!", alto=0.13, giro=6)
    cielo("#dfeaf7", 0.45, 0.6)
    lampada(1.7, -1.2, 3.0, 90, "#ffe0b0", 1.2, (1.5, 0.3, 0.8))
    lampada(-1.6, -1.6, 2.6, 26, "#8fa6ff", 1.2, (-1.2, 0.2, 0.9))
    camera((0.15, -4.2, 1.5), (0.15, 0, 1.18), 37)


def write_post():
    al_computer("angry", {"L": (0.2, -0.44, 0.86), "R": (-0.2, -0.42, 1.02)}, busto=0.22, testa=(4, 0, 0))
    r = STATO["rnd"]
    for i, (t, x, z) in enumerate((("!", -1.0, 2.15), ("A", -1.45, 1.75), ("?!", 1.15, 2.05), ("!!", 0.85, 1.55), ("@", -1.1, 1.4), ("#", 1.5, 1.6), ("%", -1.75, 2.2), ("&", 1.65, 2.25), ("!", 0.55, 2.4))):
        scritta(t, x, -0.3, z, 0.36, r.choice(("#ff5a4a", "#ffc629", "#ffffff")), rot=(90, r.uniform(-25, 25), 0), spess=0.03, luce=0.35)
    lampada(0, -0.6, 0.95, 5, "#ff6a3a", 0.3, (0, 0, 1.3))


def office_day():
    stanza("#a9c4cf", "#8f9aa6", laterale=False)
    finestra(-1.9, 1.1, 1.5, 1.3)
    finestra(1.9, 1.1, 1.5, 1.3)
    quadro_muro(0, 1.75, 0.9, 0.6, "#23252f", "#ffffff")
    for i, h in enumerate((0.1, 0.18, 0.26, 0.38)):
        box(-0.27 + i * 0.18, 1.79, 1.82, 0.1, 0.03, h, "#4fae7b", smusso=0)
    persona("capo", {"skin": "#f0bf9b", "hair": "#9a9a9a", "hair_style": "riga", "mustache": True, "top": "#46506e", "tie": "#d8574a", "legs": "#2c3244", "width": 1.25}, 0.75, 0.9, 25, "joy", {"L": (0.09, -0.36, 1.2), "R": (-0.07, -0.36, 1.2)})
    c = persona("collega", {"corpo": "donna", "skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "long", "top": "#7a5bb0", "legs": "#2c3244"}, 1.65, 0.75, -18, "happy", {"R": (-0.11, -0.34, 1.02), "L": (0.11, -0.34, 1.02)})
    q = (c["polso"]("L") + c["polso"]("R")) / 2
    p = perno(q.x, q.y - 0.05, q.z)
    cil(0, 0, 0, 0.07, 0.03, "#8a5a34", padre=p)
    cil(0, 0, 0.03, 0.02, 0.08, "#ffc629", padre=p, luce=0.1)
    cil(0, 0, 0.1, 0.05, 0.15, "#ffc629", r2=0.1, padre=p, luce=0.1)
    scrivania(-1.0, -0.65, 1.5, 0.65, "#c9b08f")
    sedia(-1.0, 0.15, colore="#4a4f5c")
    marco(-1.0, 0.05, 18, "angry", {"L": (0.2, -0.4, 0.83), "R": (-0.14, -0.4, 0.83)}, seduto=0.47, testa=(10, 0, 18), busto=0.2)
    monitor(-1.5, -0.65, -15, 0.5)
    for i in range(5):
        box(-0.42, -0.6, 0.77 + i * 0.035, 0.3, 0.22, 0.03, "#ffffff" if i % 2 else "#ffe9a8", giro=i * 5 - 9, smusso=0.002)
    lampada(0, -1.5, 3.2, 45, "#fff4e0", 2, (0, 0, .8))
    camera((0.1, -3.8, 1.55), (0.15, 0, 1.12), 38)


def comment_backlash():
    camera_sua(True)
    c = marco(0, 0, 0, "smug", {"L": (0.1, -0.34, 1.12), "R": (-0.1, -0.34, 1.12)}, testa=(12, 0, 0))
    telefono(0, -0.44, 1.2, (-18, 0, 0), 1.5)
    r = STATO["rnd"]
    col = ("#ff5a4a", "#ffffff", "#7ec8ff", "#ffc629")
    for i in range(26):                                    # l'esplosione di notifiche
        a = R(-15 + 210 * i / 25)
        d = 0.75 + 0.55 * (i % 3) / 1.6 + r.uniform(0, .12)
        x, z = d * 1.35 * math.cos(a), 1.28 + d * 0.95 * math.sin(a)
        t = i % 4
        if t == 0:
            fumetto(x, 0.1, z, 0.36, 0.22, "!!", col[r.randrange(4)], alto=0.16, coda=1 if x < 0 else -1)
        elif t == 1:
            pollice(x, 0.1, z, 0.9, su=i % 8 != 1)
        elif t == 2:
            cuore(x, 0.1, z, 0.17, giro=r.uniform(-20, 20))
        else:
            cil(x, 0.1, z, 0.1, 0.05, "#e2342b", rot=(90, 0, 0), luce=0.3)
            scritta(str(r.randrange(11, 99)), x, 0.03, z, 0.11, "#ffffff")
    lampada(0, -0.7, 1.15, 5, "#9fd0ff", 0.3, (0, 0, 1.5))
    camera((0, -4.0, 1.5), (0, 0, 1.42), 38)


def pub(tavolo=True):
    stanza("#7a4a34", "#5b3b28", laterale=False)
    for i in range(9):
        box(-4 + i, 1.84, 0, 0.05, 0.04, 1.1, "#4a2c1c")
    box(0, 1.84, 1.1, 9, 0.06, 0.08, "#4a2c1c")
    for x, c in ((-1.9, "#d8574a"), (1.9, "#2f8f6b")):
        cil(x, 1.86, 2.15, 0.36, 0.06, "#c9a24a", rot=(90, 0, 0))
        cil(x, 1.84, 2.15, 0.3, 0.06, c, rot=(90, 0, 0))
    scritta("BIRRA", -1.9, 1.76, 2.15, 0.16, "#ffffff")
    scritta("PUB", 1.9, 1.76, 2.15, 0.2, "#ffffff")
    box(0, 1.7, 1.75, 1.7, 0.24, 0.04, "#4a2c1c")
    for i in range(9):
        cil(-0.72 + i * 0.18, 1.7, 1.79, 0.045, 0.2, ("#2f8f6b", "#8a5a34", "#c98d3e")[i % 3], ruvido=0.2)
        cil(-0.72 + i * 0.18, 1.7, 1.99, 0.018, 0.09, ("#2f8f6b", "#8a5a34", "#c98d3e")[i % 3], ruvido=0.2)
    cielo("#ffcf9a", 0.3, 0.0)
    for x in (-1.1, 1.1):
        cil(x, 0.1, 2.6, 0.24, 0.2, "#2f8f6b", r2=0.06)
        cil(x, 0.1, 2.8, 0.01, 1.5, "#23252f")
        lampada(x, -0.1, 2.55, 48, "#ffd08a", 0.5)
    lampada(0, -2.4, 2.4, 40, "#ffdcb0", 1.5, (0, 0, 1.1))
    if tavolo:
        cil(0, -0.42, 0.72, 0.8, 0.05, "#8a5a34")
        cil(0, -0.42, 0, 0.07, 0.72, "#4a2c1c")


COLL1 = {"skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "ricci", "top": "#3f73c8", "legs": "#4a4f5c", "width": 1.15}
COLL2 = {"skin": "#8a5638", "hair": "#1c1c22", "hair_style": "short", "top": "#f2b134", "legs": "#2d3f66", "mustache": True}


def pub_night():
    pub()
    a = persona("c1", COLL1, -0.95, -0.1, 32, "joy", {"L": (0.16, -0.36, 1.18), "R": (-0.2, -0.3, .8)}, seduto=0.5)
    m = marco(0, 0.35, 0, "joy", {"L": (0.42, -0.2, 1.4), "R": (-0.2, -0.35, .8)}, seduto=0.5, testa=(-6, 0, 0))
    b_ = persona("c2", COLL2, 0.95, -0.1, -32, "joy", {"R": (-0.16, -0.36, 1.18), "L": (0.2, -0.3, .8)}, seduto=0.5)
    for c, l in ((a, "L"), (m, "L"), (b_, "R")):
        q = c["polso"](l)
        birra(q.x, q.y - 0.06, q.z - 0.06, 1.25)
    for x, y in ((-0.3, -0.75), (0.28, -0.8), (0.02, -0.55)):
        birra(x, y, 0.77, 1.1)
    camera((0, -3.5, 1.6), (0, 0, 1.12), 40)


def post_escalation():
    al_computer("joy", {"L": (0.42, -0.12, 1.32), "R": (-0.42, -0.12, 1.32)}, busto=-0.02, testa=(-8, 0, 0))
    r = STATO["rnd"]
    for i in range(24):                                  # una montagna di pollici, e uno che piove storto
        x = r.uniform(-1.9, 1.9)
        if abs(x) < 0.55:
            x += 0.9 if x > 0 else -0.9
        pollice(x, -0.35 + r.uniform(-.1, .4), r.uniform(1.15, 2.5), r.uniform(.8, 1.35), giro=r.uniform(-20, 20))
    box(1.0, -0.42, 0.98, 0.62, 0.05, 0.26, "#e2342b", smusso=0.05, luce=0.2)
    scritta("+999", 1.0, -0.455, 1.11, 0.18, "#ffffff")


def block_everyone():
    """Feed pulitissimo: non è rimasto nessuno."""
    al_computer("smug", busto=0.02, testa=(0, 0, 0))
    for x, z, c in ((-1.45, 1.95, "#7ec8ff"), (-1.55, 1.3, "#ffe08a"), (1.2, 2.05, "#8fe0b0"), (1.5, 1.42, "#ffb3c0")):
        fumetto(x, 0, z, 0.72, 0.4, "Ma...", c, alto=0.15, coda=1 if x < 0 else -1)
        divieto(x, -0.12, z, 0.27)


def echo_chamber():
    """Il gruppo Telegram: dieci persone diverse, tutte lui."""
    stanza("#2b2347", "#3a3050", laterale=False)
    cielo("#5a4a9a", 0.3, 0.0)
    for i, x in enumerate((-2.0, -1.0, 1.0, 2.0)):
        marco(x, 0.75 + 0.1 * (i % 2), -x * 9, "smug", {"L": (0.2, -0.3, 1.2)}, n="eco%d" % i, testa=(6 * (-1) ** i, 0, 0))
    for i, x in enumerate((-1.45, 1.45)):
        marco(x, 0.05, -x * 14, "open", {"L": (0.3, -0.25, 1.3) if x < 0 else (0.25, 0, .85), "R": (-0.3, -0.25, 1.3) if x > 0 else (-0.25, 0, .85)}, n="ecox%d" % i)
    marco(0, -0.35, 0, "happy", {"L": (0.12, -0.3, 1.05), "R": (-0.12, -0.3, 1.05)}, testa=(0, 0, 0))
    for x, z in ((-1.5, 2.2), (0, 2.35), (1.5, 2.2)):
        fumetto(x, 0.2, z, 1.05, 0.34, "Hai ragione!", "#d9ccff", alto=0.15, coda=-1 if x > 0 else 1)
    lampada(0, -2.4, 2.8, 70, "#b9a4ff", 1.5, (0, 0, 1.2))
    lampada(0, 0.4, 3.4, 60, "#ff8fd0", 1.0)
    camera((0, -4.3, 1.55), (0, 0, 1.36), 38)


def argue_irl_person():
    pub(False)
    marco(-0.62, -0.1, 58, "angry", {"L": (0.05, -0.5, 1.33), "R": (-0.2, -0.1, .9)}, busto=0.12)
    persona("c1", COLL1, 0.68, -0.05, -58, "angry", {"L": (0.32, -0.22, 1.12), "R": (-0.32, -0.22, 1.12)})
    lastra(stella_pt(9, .62), 0.02, 0.35, 2.12, "#ffc629", spess=0.05, k=0.36, luce=0.3)
    scritta("?!", 0.02, 0.28, 2.12, 0.32, "#d8342c", spess=0.02)
    for s in (-1, 1):
        for i in range(3):
            filo([(s * (0.36 + i * .02), -0.1, 1.86 + i * 0.12), (s * (0.5 + i * .05), -0.1, 1.95 + i * 0.16)], 0.014, "#ffffff", luce=0.5, liscio=False)
    cil(1.75, 0.6, 0.98, 0.42, 0.05, "#8a5a34")
    cil(1.75, 0.6, 0, 0.05, 0.98, "#4a2c1c")
    birra(1.62, 0.5, 1.03, 1.2)
    birra(1.9, 0.55, 1.03, 1.2)
    folla([(-1.9, 1.0), (2.35, 1.05)], "open", 5)
    camera((0.1, -3.4, 1.55), (0.1, 0, 1.4), 40)


def parco():
    fondale("#dff2ff", "#7fc4f2")
    box(0, 8, -0.1, 60, 24, 0.1, "#7cc06a", smusso=0)
    bm = bmesh.new()
    vs = []
    for i in range(24):
        y = -5 + i * 0.9
        x = 0.5 * math.sin(i * 0.33) + 0.09 * max(0, i - 6)
        vs.append((bm.verts.new((x - 0.8, y, 0.012)), bm.verts.new((x + 0.8, y, 0.012))))
    for a, b_ in zip(vs, vs[1:]):
        bm.faces.new((a[0], a[1], b_[1], b_[0]))
    quadri_nuovo(bm, "#e6cf9f")
    for x, y, h in ((-2.6, 2.6, 3.6), (-4.6, 4.6, 4.4), (3.4, 3.4, 3.8), (5.4, 5.6, 4.6), (-1.6, 8, 4.2), (4.3, 9, 4.6), (-6, 8, 5), (1.4, 12, 4.6)):
        albero(x, y, h)
    r = STATO["rnd"]
    for _ in range(46):
        x, y = r.uniform(-4, 4.4), r.uniform(-1, 4)
        if abs(x) > 1.2:
            cil(x, y, 0, 0.008, 0.12, "#4c9a4a", lati=6)
            palla(x, y, 0.14, 0.035, r.choice(("#ffffff", "#ffc629", "#ff8fa3", "#c78bf0")))
    cielo("#dcefff", 0.85, 3.2)


def panchina(x, y, giro=0):
    p = perno(x, y, 0, giro)
    for i in range(3):
        box(0, -0.14 + i * 0.14, 0.44, 1.5, 0.11, 0.04, "#b9773f", padre=p)
        box(0, 0.24, 0.6 + i * 0.14, 1.5, 0.035, 0.11, "#b9773f", padre=p)
    for s in (-0.6, 0.6):
        box(s, 0, 0, 0.06, 0.4, 0.44, "#3a4156", padre=p)
        box(s, 0.26, 0.4, 0.06, 0.03, 0.62, "#3a4156", padre=p)


def take_break():
    parco()
    marco(0, 0, 14, "neutral", {"L": (0.27, -0.14, 0.88), "R": (-0.27, 0.12, 0.88)}, piedi={"L": (0.1, 0.16, 0.1), "R": (-0.1, -0.2, 0.09)}, testa=(-6, 0, -12))
    panchina(1.75, 0.9, -14)
    telefono(1.6, 0.82, 0.5, (90, 0, 20), 1.6)
    camera((0.3, -4.0, 1.3), (0.35, 0, 1.18), 38)


def reading_articles():
    camera_sua(True)
    r = STATO["rnd"]
    letto(0, 1.0, 90, "#3f5590")
    marco(0, 0.15, 0, "open", {"L": (0.2, -0.36, 0.9), "R": (-0.2, -0.36, 0.9)}, seduto=0.52, testa=(16, 0, 0), busto=0.1)
    for s in (-1, 1):                                       # il librone aperto
        box(s * 0.13, -0.42, 0.9, 0.26, 0.02, 0.32, "#f7f1e2", rot=(-25, 0, s * 14))
        box(s * 0.13, -0.435, 0.885, 0.28, 0.02, 0.35, "#23252f", rot=(-25, 0, s * 14))
    for x, y, n in ((-0.95, -0.2, 14), (-1.4, 0.05, 20), (0.95, -0.25, 11), (1.35, 0.1, 18), (-0.6, -0.75, 4), (0.65, -0.85, 5), (1.75, -0.35, 8)):
        for i in range(n):
            libro(x + r.uniform(-.03, .03), y, i * 0.07, r.choice(("#d8574a", "#3f73c8", "#f2b134", "#4fae7b", "#7a5bb0")), r.uniform(-14, 14), 0.36, 0.26, 0.066)
    p = perno(1.38, 0.1, 1.28)
    cil(0, 0, 0, 0.09, 0.02, "#23252f", padre=p)
    filo([(0, 0, 0), (0.08, 0, 0.22), (-0.06, -0.02, 0.4)], 0.012, "#23252f", p)
    cil(-0.1, -0.03, 0.34, 0.1, 0.12, "#f2b134", r2=0.04, padre=p, rot=(0, 25, 0))
    lampada(1.2, -0.1, 1.62, 26, "#ffcf80", 0.25, (0, 0, 1))
    camera((0, -3.6, 1.5), (0, 0, 1.05), 40)


def claim_cancel_culture():
    """La clinica: tutto bianco, tutto tranquillo, finalmente nessuno risponde."""
    stanza("#dcecea", "#c3d3d3", laterale=False)
    finestra(1.55, 1.1, 1.2, 1.2, "#cfeaff")
    for i in range(6):
        cil(1.05 + i * 0.2, 1.75, 1.1, 0.018, 1.4, "#ffffff")
    letto(-0.5, 0.6, 90, "#9fc9d6")
    marco(-0.35, -0.1, 6, "neutral", {"L": (0.14, -0.34, 0.7), "R": (-0.14, -0.34, 0.7)}, seduto=0.52, testa=(6, 0, 0))
    persona("infermiera", {"corpo": "donna", "skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "bun", "top": "#6fc0c4", "legs": "#6fc0c4", "hat": "nurse", "shoes": "#ffffff"}, 0.95, 0.05, -24, "happy", {"R": (-0.2, -0.34, 1.1), "L": (0.1, -0.3, 1.02)})
    box(0.72, -0.28, 1.06, 0.34, 0.24, 0.02, "#dfe6ea", giro=-24)
    cil(0.66, -0.3, 1.08, 0.035, 0.09, "#bfe3ff", r2=0.04)
    for i in range(3):
        palla(0.78 + i * 0.045, -0.24, 1.09, 0.014, ("#e2342b", "#ffc629", "#3f73c8")[i])
    cil(-1.6, 0.6, 0, 0.018, 1.9, "#a9b4bd")
    box(-1.6, 0.6, 1.62, 0.16, 0.05, 0.26, "#e6f6ff", luce=0.2)
    filo([(-1.6, 0.58, 1.62), (-1.45, 0.45, 1.1), (-0.8, 0.1, 0.75)], 0.008, "#dfe6ea")
    quadro_muro(-0.5, 1.75, 1.0, 0.5, "#ffffff", "#6fc0c4")
    scritta("SILENZIO", -0.5, 1.82, 2.0, 0.17, "#ffffff")
    cielo("#f2fbff", 0.85, 1.2)
    lampada(0, -1.5, 3.2, 60, "#ffffff", 2, (0, 0, .8))
    camera((0.15, -3.7, 1.45), (0.15, 0, 1.08), 40)


def deep_rabbit_hole():
    """Le quattro del mattino, da mesi."""
    camera_sua(True, "#54618c")
    sedia(0, 0.1, colore="#23252f")
    marco(0, 0.02, 0, "sad", {"L": (0.17, -0.46, 0.83), "R": (-0.2, -0.36, 1.0)}, seduto=0.47, busto=0.25, testa=(16, 0, 0))
    scrivania(0, -0.72, 1.9, 0.7, "#5b3b28")
    monitor(-0.62, -0.72, -28)
    monitor(0.7, -0.75, 28, 0.55)
    for i in range(6):
        box(1.35, -0.25, i * 0.055, 0.5, 0.5, 0.05, "#c98d5e", giro=i * 7 % 13 - 6)
    r = STATO["rnd"]
    for _ in range(11):
        cil(r.uniform(-1.9, 1.7), r.uniform(-1.3, -0.1), 0, 0.035, 0.13, r.choice(("#d8574a", "#4fae7b", "#c9ccd6")))
    for i in range(3):
        tazza(0.15 + i * 0.13, -0.88, 0.77, ("#f2b134", "#ffffff", "#7ec8ff")[i])
    box(1.15, 1.83, 1.2, 0.02, 0.02, 0.02, "#000000")
    box(-0.6, 1.8, 1.5, 0.8, 0.1, 0.38, "#14151c")
    scritta("04:00", -0.6, 1.73, 1.69, 0.28, "#ff3b30", luce=3)
    lampada(-0.5, -0.65, 1.1, 4, "#8fb8ff", 0.4, (0, 0, 1.25))
    lampada(0.6, -0.65, 1.1, 3, "#8fb8ff", 0.4, (0, 0, 1.25))
    cielo("#1c2550", 0.3, 0.0)
    camera((0.1, -3.7, 1.7), (0.1, 0, 1.12), 40)


def digital_detox():
    parco()
    panchina(0.55, 0.45, 0)
    m = marco(0.2, 0.42, 10, "joy", {"L": (0.2, -0.32, 1.02), "R": (-0.22, -0.3, .72)}, seduto=0.48)
    a = persona("lei", {"corpo": "donna", "skin": "#8a5638", "hair": "#1c1c22", "hair_style": "bun", "top": "#ffc629", "legs": "#3b5488"}, 0.9, 0.42, -14, "joy", {"R": (-0.1, -0.34, 1.02), "L": (0.22, -0.3, .72)}, seduto=0.48)
    persona("c1", COLL1, -1.05, 0.1, 24, "happy", {"L": (0.38, -0.2, 1.28), "R": (-0.26, 0, .85)})
    for c, l, col in ((m, "L", "#ff8fa3"), (a, "R", "#8fe0b0")):      # un gelato, senza secondi fini
        q = c["polso"](l)
        cil(q.x, q.y - 0.04, q.z - 0.07, 0.008, 0.15, "#d9a25e", r2=0.045)
        palla(q.x, q.y - 0.04, q.z + 0.11, 0.058, col)
    cil(1.35, 0.2, 0, 0.04, 0.02, "#d99a5e")
    camera((0.15, -3.7, 1.35), (0.15, 0, 1.08), 40)


from quadri import _nuovo as quadri_nuovo  # noqa: E402

esegui("poveri-maschi", [copertina, start, social_media, call_mom, write_post, office_day, comment_backlash, pub_night, post_escalation, block_everyone,
                         echo_chamber, argue_irl_person, take_break, reading_articles, claim_cancel_culture, deep_rabbit_hole, digital_detox])
