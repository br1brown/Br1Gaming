"""I quadri di «Sopravvivi agli USA». blender -b -P storia_usa.py -- <cartella> [quadri]"""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from quadri import *  # noqa: E402,F403
from storia_magrogamer import trivella, fiamma, coriandoli, platea  # noqa: E402

OIPP = ("#2a9a4b", "#ffc629", "#dd2b26")             # i colori di Oippaderp: campo verde, spirale gialla, stella rossa


def medaglie(name, spec, c):
    out = []
    w, z = c["w"], c["J"]["chest"].z
    fr = -c["R"]["chest"][1] * 0.98
    for i in range(3):
        a = P.box_obj(name + "_nastro", (0.035, 0.012, 0.05), (0.045 + i * 0.04, fr + 0.004 + i * 0.012, z + 0.07), P.mat("n%d" % i, ("#e2512b", "#3f73c8", "#1f9e8a")[i], 0.6), c["coll"])
        b = P.uv_sphere(name + "_medaglia", 0.02, (1, .4, 1), (0.045 + i * 0.04, fr - 0.002 + i * 0.012, z + 0.03), P.mat("oro", "#ffc629", 0.3, emit=0.2), 16, 8, c["coll"])
        out += [a, b]
    for s in (-1, 1):
        out.append(P.box_obj(name + "_spallina", (0.12, 0.13, 0.03), (s * 0.18 * w, 0, 1.40 * spec["height"]), P.mat("oro", "#ffc629", 0.3, emit=0.2), c["coll"]))
    for o in out:
        P.bone_child(o, c["rig"], "chest")
    return out


def cilindro(name, spec, hr, sxy, ov, coll, on):
    """Il cappellone a stelle e strisce."""
    out = [P.cyl_obj(name + "_tesa", hr * 1.35, hr * 1.35, hr * 0.1, (0, 0, hr * 0.8), P.mat("bianco_c", "#ffffff", 0.6), coll),
           P.cyl_obj(name + "_fascia", hr * 0.93, hr * 0.9, hr * 0.36, (0, 0, hr * 1.0), P.mat("blu_c", "#2b4aa8", 0.6), coll)]
    for i in range(16):
        a = math.tau * i / 16
        out.append(P.box_obj(name + "_riga", (hr * 0.38, hr * 0.12, hr * 0.95), (hr * 0.88 * math.cos(a), hr * 0.88 * math.sin(a), hr * 1.64), P.mat("rig%d" % (i % 2), ("#d8342c", "#ffffff")[i % 2], 0.6), coll, rot=(0, 0, a + math.pi / 2)))
    out.append(P.cyl_obj(name + "_cima", hr * 0.92, hr * 0.92, hr * 0.06, (0, 0, hr * 2.1), P.mat("bianco_c", "#ffffff", 0.6), coll))
    for i in range(7):
        a = -math.pi / 2 + (i - 3) * 0.42
        out.append(P.uv_sphere(name + "_stella", hr * 0.09, (1, 1, 1), (hr * 0.93 * math.cos(a), hr * 0.93 * math.sin(a), hr * 1.0), P.mat("bianco_c", "#ffffff", 0.6), 10, 6, coll))
    return out


CAPO = {"skin": "#d99a6c", "hair": "#2a1a12", "hair_style": "short", "mustache": True, "top": "#4f7a4a", "legs": "#3f5f3c", "hat": "police", "hat_color": "#3f5f3c", "width": 1.18, "height": 0.92, "corpo_extra": medaglie}
SAM = {"skin": "#f6d0b0", "hair": "#f4f4f6", "hair_style": "short", "beard": True, "top": "#2b4aa8", "legs": "#c9414a", "tie": "#d8342c", "width": 1.0, "height": 1.02, "testa_extra": cilindro}
TV = {"skin": "#f0c8a8", "hair": "#6b3f22", "hair_style": "riga", "top": "#3a4a80", "tie": "#d8342c", "legs": "#2b3350"}


def capo(x=0, y=0, giro=0, umore="happy", mani=None, n="capo", **k):
    return persona(n, CAPO, x, y, giro, umore, mani, **k)


def sam(x=0, y=0, giro=0, umore="smug", mani=None, n="sam", **k):
    return persona(n, SAM, x, y, giro, umore, mani, **k)


def palma(x, y, h=3.0):
    r = STATO["rnd"]
    pt = [(x + 0.25 * math.sin(i / 6 * 1.6) * h / 3, y, h * i / 6) for i in range(7)]
    filo(pt, 0.09, "#a9794a")
    tx, _, tz = pt[-1]
    for i in range(9):
        a = math.tau * i / 9 + r.uniform(-.15, .15)
        for j in range(6):
            u = (j + 0.5) / 6
            L = 0.42 * h
            q = box(tx + math.cos(a) * L * u, y + math.sin(a) * L * u, tz + 0.28 * math.sin(u * 3.0) * h / 3 - 0.32 * u * u * h / 2.4, L / 5, 0.26 * math.sin(math.pi * (0.15 + 0.8 * u)), 0.02, scura("#3f9a4c", r.uniform(.85, 1.15)), smusso=0.004)
            q.rotation_euler = (0, R(-35 + 85 * u), a)
    for i in range(3):
        palla(tx + 0.1 * math.cos(i * 2.1), y + 0.1 * math.sin(i * 2.1), tz - 0.08, 0.08, "#7a5230")


def paese(tramonto=False):
    fondale(*(("#ffd9a0", "#e0705a") if tramonto else ("#e6f8ff", "#6fc6f0")))
    box(0, 8, -0.1, 60, 28, 0.1, "#ecd59a", smusso=0)
    for x, h, w in ((-6, 2.6, 5), (0.5, 3.4, 6), (7, 2.4, 5)):
        palla(x, 16, -0.6, 1, "#8fc27a" if not tramonto else "#a86a5a", k=(w, 3, h))
    cielo("#dff0ff" if not tramonto else "#ffd0b0", 0.75, 3.2, "#fff0d8" if not tramonto else "#ffb070")


def palazzo_gov(x, y, k=1.0, rotto=False):
    p = perno(x, y, 0, k=k)
    box(0, 0, 0, 4.6, 1.6, 0.25, "#e9dcc0", padre=p)
    box(0, 0.15, 0.25, 4.2, 1.3, 1.7, "#f7ecd4", padre=p)
    for i in range(6):
        cil(-1.6 + i * 0.64, -0.62, 0.25, 0.1, 1.6, "#ffffff", padre=p)
    box(0, -0.35, 1.85, 4.4, 1.0, 0.22, "#e9dcc0", padre=p)
    lastra([(-1.5, 0), (1.5, 0), (0, 0.62)], 0, -0.6, 2.07, "#f7ecd4", spess=0.4, padre=p)
    lastra(stella_pt(), 0, -0.83, 2.28, "#ffc629", spess=0.03, k=0.17, padre=p)
    box(0, -0.52, 0.25, 0.62, 0.06, 1.2, "#8a5a34", padre=p)
    for i in (-2, -1, 1, 2):
        box(i * 0.68 + (0.1 if i < 0 else -0.1), -0.52, 0.65, 0.4, 0.06, 0.75, "#ffb060" if rotto else "#7fb4d8", padre=p, luce=1.0 if rotto else 0)
    return p


def bandiera_oipp(x, y, z=0, asta=2.4, w=1.1, h=0.7):
    bandiera(x, y, z, OIPP[:1], "spirale", w, h, asta, OIPP[2])


def bandiera_usa(x, y, z=0, asta=2.4, w=1.1, h=0.7):
    bandiera(x, y, z, ("#d8342c", "#ffffff") * 3 + ("#d8342c",), None, w, h, asta)
    box(x + 0.03 + w * 0.2, y - 0.02, z + asta - 0.06 - h * 0.55, w * 0.4, 0.16, h * 0.55, "#2b4aa8", smusso=0)
    for i in range(6):
        lastra(stella_pt(), x + 0.1 + (i % 3) * w * 0.12, y - 0.11, z + asta - 0.16 - (i // 3) * h * 0.24, "#ffffff", spess=0.01, k=0.045)


def ufficio(muro="#2f7f76", vetro="#9fd8ff"):
    stanza(muro, "#8a4a34", laterale=False, zoccolo="#e9dcc0")
    box(0, -0.6, 0.001, 4.6, 2.4, 0.015, "#c8442f", smusso=0)
    finestra(-1.55, 0.9, 1.1, 1.5, vetro, tende="#c8442f")
    finestra(1.55, 0.9, 1.1, 1.5, vetro, tende="#c8442f")
    cielo("#dfeaf7", 0.55, 0.5)
    lampada(0, -2.0, 3.2, 85, "#ffe9c8", 1.8, (0, 0, .9))


def quadro_capo(x, z, spec, n, umore="neutral"):
    box(x, 1.84, z, 0.92, 0.06, 1.1, "#ffc629")
    box(x, 1.81, z + 0.07, 0.78, 0.05, 0.96, "#7fb4a8", smusso=0)
    from storia_magrogamer import taglia
    m = persona(n, spec, x, 1.74, 0, umore, k=0.62, z=z + 0.07 - 0.6)
    taglia(m["body"], z + 0.07)
    for o in m["extra"]:
        if "colletto" not in o.name and "cravatta" not in o.name and "nodo" not in o.name:
            o.hide_render = True


def getto(x, y, h=3.0):
    r = STATO["rnd"]
    cil(x, y, 0, 0.16, h, "#17151d", r2=0.1, ruvido=0.15)
    for i in range(34):
        a, d = r.uniform(0, math.tau), r.uniform(0, 1)
        palla(x + math.cos(a) * d * 0.9, y + math.sin(a) * d * 0.5, h + 0.25 - d * d * 0.7 + r.uniform(-.12, .12), r.uniform(.07, .2), "#17151d", ruvido=0.15)
    cil(x, y, 0, 0.9, 0.02, "#17151d", ruvido=0.1)


def copertina():
    paese()
    palazzo_gov(-0.2, 7.0, 1.5)
    getto(-1.95, 2.6, 2.4)
    palma(3.3, 3.2, 3.2)
    palma(-3.6, 4.2, 3.4)
    capo(-0.62, 0, 12, "angry", {"L": (0.05, -0.3, 1.08), "R": (-0.05, -0.33, 1.14)})
    sam(0.85, 0.1, -18, "smug", {"R": (-0.34, -0.4, 1.24), "L": (0.27, 0, .92)}, busto=0.08)
    bandiera_oipp(-1.75, 0.5, asta=2.15, w=0.8, h=0.55)
    bandiera_usa(1.55, 0.6, asta=2.2, w=0.8, h=0.55)
    camera((0, -4.3, 1.3), (0, 0, 1.34), 38)


def petrolio():
    paese()
    getto(-1.1, 2.0, 2.3)
    palazzo_gov(2.4, 8.5, 1.4)
    palma(-3.0, 3.5, 3.2)
    capo(-0.75, -0.1, 18, "joy", {"L": (0.4, -0.15, 1.36), "R": (-0.4, -0.15, 1.36)})
    s = sam(0.75, 0, -26, "joy", {"R": (-0.3, -0.42, 1.1), "L": (0.28, -0.05, .9)}, busto=0.1)
    q = s["polso"]("L")
    box(q.x + 0.02, q.y, q.z - 0.38, 0.12, 0.44, 0.32, "#6b3f22", giro=-10)
    q = s["polso"]("R")
    cil(q.x, q.y - 0.05, q.z - 0.26, 0.11, 0.24, "#c9ccd6", r2=0.13)
    fumetto(0.35, -0.1, 2.32, 1.3, 0.34, "Ce lo dai gratis?", alto=0.14, coda=1)
    for i in range(3):
        cil(1.7 + (i % 2) * 0.55, 0.9 + 0.5 * (i // 2), 0, 0.24, 0.68, ("#d8342c", "#ffffff", "#2b4aa8")[i])
    camera((0.1, -4.4, 1.5), (0.1, 0, 1.36), 37)


def uomo_in_tv():
    ufficio("#4a3c5c", "#1f2a5a")
    cielo("#8a90c8", 0.4, 0)
    box(0.85, 0.5, 0, 1.6, 0.6, 0.55, "#6b3f22")
    box(0.85, 0.62, 0.55, 1.75, 0.5, 1.22, "#23252f", smusso=0.05)
    box(0.85, 0.365, 0.66, 1.52, 0.02, 1.0, "#7ec0f0", luce=0.9, smusso=0)
    from storia_magrogamer import taglia
    m = persona("tv", TV, 0.85, 0.24, 0, "open", {"R": (-0.3, -0.12, 1.2)}, k=0.88, z=-0.12)
    taglia(m["body"], 0.68)
    for o in m["extra"]:
        if "polsino" in o.name:
            o.hide_render = "L" in o.name
    box(0.85, 0.03, 0.7, 1.36, 0.02, 0.17, "#d8342c")
    scritta("È UN DITTATORE!", 0.85, 0.0, 0.785, 0.13, "#ffffff")
    for s in (-1, 1):
        filo([(0.85, 0.6, 1.77), (0.85 + s * 0.35, 0.6, 2.2)], 0.012, "#c9ccd6", liscio=False)
    p = perno(-0.95, 0.1, 0, 40)
    box(0, 0, 0.12, 0.9, 0.8, 0.36, "#c8442f", padre=p, smusso=0.07)
    box(0, 0.36, 0.12, 1.0, 0.2, 1.0, "#b03a2a", padre=p, smusso=0.08)
    for s in (-1, 1):
        box(s * 0.46, 0, 0.12, 0.16, 0.8, 0.55, "#b03a2a", padre=p, smusso=0.06)
    c = capo(-0.95, 0.0, 40, "open", {"L": (0.38, -0.32, 1.02), "R": (-0.26, -0.3, .72)}, seduto=0.5)
    q = c["polso"]("L")
    box(q.x + 0.02, q.y - 0.06, q.z, 0.05, 0.16, 0.03, "#23252f", giro=40)
    lampada(0.6, -0.4, 1.3, 14, "#9fd4ff", 0.9, (-0.9, 0, 1.2))
    camera((0.05, -3.9, 1.5), (0.05, 0, 1.12), 38)


def manifestanti():
    paese()
    palazzo_gov(0, 8.0, 1.7)
    palma(-3.8, 5, 3.4)
    palma(3.9, 5, 3.4)
    su = lambda i, r: {"L": (0.3, -0.12, 1.5), "R": (-0.3, -0.2, 1.15)} if i % 2 else {"R": (-0.3, -0.12, 1.5), "L": (0.3, -0.2, 1.15)}
    posti = [(-1.75, 0.2), (-0.65, 0), (0.55, 0.1), (1.65, 0.15), (-1.2, 1.1), (0, 1.1), (1.15, 1.1), (-2.2, 1.5), (2.3, 1.5)]
    folla(posti, ("angry", "open"), 8, mani=su)
    for i, (t, x, y, z, c) in enumerate((("FREEDOM!", -1.55, 0.05, 2.0, "#ffffff"), ("WE LOVE\nOIL", -0.4, -0.1, 1.95, "#ffe08a"), ("REGIME\nCHANGE", 0.8, 0, 2.0, "#ffffff"), ("HELP US,\nUSA", 1.9, 0, 1.95, "#a9d8ff"))):
        cartello(x, y, z, t, 0.92, 0.42, c, alto=0.15, giro=0, asta=0.75, storto=(-5, 4, -3, 6)[i])
    bandiera_usa(0.15, 1.6, asta=2.75, w=1.0, h=0.62)
    camera((0.05, -4.3, 1.5), (0.05, 0, 1.45), 36)


def sanzioni():
    """La cassa di Stato: due monete e una ragnatela."""
    stanza("#6a7078", "#7d766c", laterale=False)
    cielo("#c8d0dc", 0.42, 0)
    lampada(0.2, -1.6, 3.2, 75, "#ffeccb", 1.0, (0, 0, .9))
    box(1.25, 1.2, 0, 1.5, 1.0, 1.9, "#4a525e", smusso=0.04)
    box(1.25, 0.72, 0.12, 1.26, 0.06, 1.66, "#23262e", smusso=0)
    for i in range(3):
        box(1.25, 0.72, 0.4 + i * 0.5, 1.26, 0.08, 0.04, "#6a7484")
    p = perno(2.0, 0.68, 0.06, 0)
    box(0.68, -0.2, 0, 1.34, 0.14, 1.78, "#5a6472", padre=p, smusso=0.03)
    for i in range(5):
        a = R(180 + i * 22.5)
        filo([(1.86, 0.66, 1.76), (1.86 + 0.42 * math.cos(a), 0.66, 1.76 + 0.42 * math.sin(a))], 0.004, "#ffffff", luce=.3)
    for d in (.15, .27, .39):
        filo([(1.86 + d * math.cos(R(180 + i * 22.5)), 0.66, 1.76 + d * math.sin(R(180 + i * 22.5))) for i in range(5)], 0.004, "#ffffff", luce=.3)
    for i in range(4):
        box(-1.75, 1.6, 0.3 + i * 0.5, 1.5, 0.36, 0.04, "#a08a68")
    for s in (-1, 1):
        box(-1.75 + s * 0.75, 1.6, 0, 0.05, 0.36, 2.1, "#a08a68")
    scritta("MEDICINE", -1.75, 1.41, 1.72, 0.1, "#ffffff")
    scritta("CIBO", -1.75, 1.41, 1.22, 0.1, "#ffffff")
    cil(-1.4, 1.55, 0.84, 0.07, 0.17, "#d8574a")
    c = capo(-0.35, 0, 6, "sad", {"L": (0.14, -0.4, 1.02), "R": (-0.14, -0.4, 1.02)}, testa=(14, 0, 0))
    for s in (-1, 1):
        moneta(-0.35 + s * 0.1, -0.52, 1.18, 0.085, s * 14)
    n = 26                                                      # la catena dell'embargo
    for i in range(n):
        x = -2.3 + 4.6 * i / (n - 1)
        z = 0.5 + 0.12 * ((x / 2.3) ** 2)
        filo([(x + 0.12 * math.cos(math.tau * a / 12), -0.95 + (0.05 * math.sin(math.tau * a / 12) if i % 2 else 0), z + (0 if i % 2 else 0.05 * math.sin(math.tau * a / 12))) for a in range(12)], 0.017, "#9aa2b0", chiuso=True)
    box(0, -1.02, 0.28, 0.36, 0.1, 0.3, "#ffc629", smusso=0.03)
    scritta("EMBARGO", 0, -1.08, 0.43, 0.066, "#1f2233")
    camera((0.05, -4.2, 1.5), (0.05, 0, 1.08), 37)


def scatolone(x, y, z=0, giro=0):
    p = perno(x, y, z, giro)
    box(0, 0, 0, 0.5, 0.36, 0.3, "#c98d5e", padre=p)
    box(0.1, 0, 0.2, 0.2, 0.03, 0.28, "#ffc629", padre=p, rot=(0, 12, 0))
    cil(-0.12, 0, 0.3, 0.05, 0.14, "#4c9a4a", padre=p)
    palla(-0.12, 0, 0.5, 0.09, "#4c9a4a", padre=p)


def finale_petrolio():
    """Il nuovo governo ha i piedi sulla scrivania."""
    ufficio(vetro="#bfe3ff")
    quadro_capo(0, 1.35, SAM, "ritratto", "smug")
    scrivania(0.45, -0.35, 1.9, 0.75, "#6b3f22")
    sam(0.45, 0.45, 0, "joy", {"L": (0.42, -0.2, 1.3), "R": (-0.42, -0.2, 1.3)}, seduto=0.55)
    for i in range(4):
        mazzetta(-0.1 + i % 2 * 0.3, -0.45, 0.77 + (i // 2) * 0.05, i * 7)
    cil(0.95, -0.4, 0.77, 0.13, 0.36, "#17151d", ruvido=0.2)
    scritta("OIL", 0.95, -0.54, 0.95, 0.12, "#ffffff")
    c = capo(-1.25, -0.55, 32, "sad", {"L": (0.16, -0.36, 0.86), "R": (-0.16, -0.36, 0.86)}, testa=(10, 0, 0))
    scatolone(-1.0, -0.98, 0.7, 32)
    bandiera_usa(1.75, 0.6, asta=2.2, w=0.7, h=0.5)
    camera((0.1, -4.2, 1.6), (0.1, 0, 1.2), 37)


def finale_elezioni():
    paese()
    palazzo_gov(-2.0, 7.5, 1.4)
    box(0, 1.0, 0, 5.4, 1.8, 0.35, "#2b4aa8")
    box(0, 1.85, 0.35, 4.8, 0.08, 2.4, "#ffffff")
    for i in range(5):
        box(0, 1.8, 0.35 + i * 0.5, 4.8, 0.06, 0.24, "#d8342c", smusso=0)
    box(-1.15, 1.7, 2.1, 1.9, 0.04, 0.5, "#2b4aa8")
    scritta("HA VINTO!", -1.15, 1.66, 2.35, 0.32, "#ffffff")
    m = persona("tv", TV, 0.35, 0.7, -4, "joy", {"L": (0.36, -0.1, 1.55), "R": (-0.36, -0.1, 1.55)}, z=0.35)
    for l in "LR":                                               # i fili: è un burattino
        q = m["polso"](l)
        filo([q, (q.x, q.y, 4.4)], 0.007, "#1f2233", liscio=False)
    p = perno(-1.05, 0.0)                                        # l'urna, piena di dollari
    box(0, 0, 0, 0.85, 0.6, 0.95, "#f4efe6", padre=p)
    box(0, 0, 0.95, 0.42, 0.08, 0.012, "#1f2233", padre=p)
    scritta("VOTO", 0, -0.31, 0.6, 0.2, "#2b4aa8", padre=p)
    r = STATO["rnd"]
    for i in range(7):
        box(-0.16 + i * 0.05, 0.02 * (i % 2), 0.86, 0.17, 0.012, 0.32, "#6fbf73", padre=p, rot=(0, r.uniform(-28, 28), 0), smusso=0.002)
    for i in range(12):
        mazzetta(-1.65 + r.uniform(-.3, 1.3), -0.5 + r.uniform(-.15, .1), 0.05 * (i % 2), r.uniform(0, 90))
    sam(1.65, 0.25, -26, "smug", {"R": (-0.12, -0.32, 1.12), "L": (0.12, -0.34, 1.08)})
    coriandoli(110, 0.8, 2.9)
    camera((0.2, -4.4, 1.55), (0.2, 0, 1.4), 36)


def finale_proteste():
    paese(True)
    p = palazzo_gov(0.3, 3.6, 1.15, True)
    for x, z, k in ((-1.5, 2.5, 1.5), (0.4, 3.0, 1.2), (2.1, 2.5, 1.6), (-0.5, 2.3, 1.0)):
        fiamma(x, 2.6, z, k)
    for i in range(10):
        palla(1.9 + 0.12 * i, 3.2, 3.0 + i * 0.22, 0.28 + 0.03 * i, "#5a4a52")
        palla(-1.6 - 0.09 * i, 3.2, 3.0 + i * 0.22, 0.24 + 0.03 * i, "#5a4a52")
    su = lambda i, r: {"L": (0.3, -0.12, 1.5), "R": (-0.3, -0.2, 1.1)}
    folla([(-1.9, 1.3), (-1.0, 1.5), (0, 1.45), (0.9, 1.6)], "open", 8, mani=su, giro=20)
    for x, t in ((-1.75, "FREEDOM!"), (0.15, "BYE BYE")):
        cartello(x, 1.15, 1.95, t, 0.8, 0.32, alto=0.14, asta=0.5, storto=5)
    c = capo(1.05, -0.35, 52, "open", {"L": (0.32, -0.3, 1.2), "R": (-0.3, 0.12, .95)}, piedi={"L": (0.1, -0.34, 0.12), "R": (-0.1, 0.34, 0.24)}, busto=0.22)
    q = c["polso"]("R")
    box(q.x, q.y, q.z - 0.42, 0.44, 0.15, 0.32, "#8a5a34", giro=52)
    for i in range(3):
        mazzetta(q.x - 0.25 - i * 0.25, q.y + 0.1, 0.25 + 0.2 * i, 30 * i)
    lampada(0.3, 2.2, 2.4, 60, "#ff7a30", 1.5, (0, 0, 1))
    lampada(0.5, -2.8, 2.6, 45, "#ffe0c0", 1.5, (0.4, 0, 1.1))
    camera((0.1, -3.9, 1.4), (0.1, 0, 1.4), 35)


def carro(x, y, giro=0, k=1.0):
    """Un carro armato, ma da cartone."""
    p = perno(x, y, 0, giro, k)
    v, v2 = "#8a9a5a", "#6d7c46"
    box(0, 0, 0.35, 1.5, 2.1, 0.42, v, padre=p, smusso=0.1)
    for s in (-1, 1):
        box(s * 0.78, 0, 0.02, 0.42, 2.4, 0.56, "#3a3f34", padre=p, smusso=0.2)
        for i in range(5):
            cil(s * 1.0, -0.86 + i * 0.43, 0.3, 0.17, 0.04, v2, rot=(0, 90, 0), padre=p)
        for i in range(6):
            box(s * 0.78, -1.21, 0.1 + i * 0.075, 0.42, 0.03, 0.035, "#23261f", padre=p)
    cil(0, 0.15, 0.76, 0.62, 0.42, v, r2=0.5, padre=p)
    cil(0, -0.3, 0.98, 0.09, 1.35, v2, rot=(82, 0, 0), padre=p)
    cil(0, -1.55, 1.16, 0.13, 0.2, v2, rot=(82, 0, 0), padre=p)
    lastra(stella_pt(), 0, -1.07, 0.56, "#ffffff", spess=0.02, k=0.15, padre=p)
    return p


def finale_invasione():
    paese(True)
    palazzo_gov(0.2, 8.5, 1.6)
    palma(-3.4, 4.5, 3.2)
    carro(-1.35, 1.7, 20, 1.05)
    carro(2.5, 3.6, -18, 1.05)
    sam(-1.27, 1.95, 14, "joy", {"L": (0.36, -0.2, 1.4), "R": (-0.42, -0.1, 1.2)}, z=0.42)
    for x, y, z in ((-0.4, 6, 3.6), (1.5, 7, 4.2), (3.2, 6.5, 3.3)):           # i paracadute
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=12, radius=0.62)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.z < -0.02], context="VERTS")
        from quadri import _nuovo
        o = _nuovo(bm, "#d8342c" if x < 1 else "#ffffff")
        o.modifiers.new("s", "SOLIDIFY").thickness = 0.02
        o.location = (x, y, z)
        for a in (-.5, .5):
            filo([(x + a, y, z), (x, y, z - 0.8)], 0.01, "#1f2233", liscio=False)
        box(x, y, z - 1.15, 0.42, 0.42, 0.36, "#a9794a")
    capo(0.85, 0, -10, "sad", {"L": (0.4, -0.1, 1.58), "R": (-0.4, -0.1, 1.58)})
    filo([(1.62, -0.1, 0), (1.62, -0.1, 1.55)], 0.018, "#c9a24a", liscio=False)
    box(1.9, -0.1, 1.12, 0.55, 0.02, 0.4, "#ffffff", smusso=0.004)
    lampada(0.8, -2.6, 2.6, 45, "#ffe0c0", 1.5, (0.7, 0, 1.2))
    camera((0.25, -4.2, 1.35), (0.25, 0, 1.4), 35)


def finale_sopravvivenza():
    """Povera, isolata, piena di toppe, ma sua."""
    fondale("#d8f2ff", "#5fbdea")
    box(0, 12, -0.35, 80, 50, 0.1, "#3fa9d0", smusso=0, ruvido=0.15)
    palla(0, 1.6, -0.75, 1, "#ecd59a", k=(3.6, 2.9, 0.85))
    p = palazzo_gov(0, 2.6, 0.66)
    for x, z, g in ((-0.85, 1.05, 12), (0.75, 0.75, -10), (1.0, 1.35, 20)):    # le toppe
        box(x, 2.02, z + 0.1, 0.3, 0.05, 0.26, "#b98a5e", rot=(0, g, 0))
    palma(-2.1, 2.2, 2.5)
    palma(2.2, 2.6, 2.2)
    bandiera_oipp(0, 2.55, 1.75, 1.25, 0.9, 0.58)
    capo(-0.2, 0.15, 0, "joy", {"L": (0.3, -0.1, 1.62), "R": (-0.24, -0.2, .98)}, z=0.04)
    folla([(-1.25, 0.55), (0.75, 0.5), (1.5, 0.75)], "joy", 11, mani=lambda i, r: {"L": (0.36, -0.12, 1.5), "R": (-0.36, -0.12, 1.5)})
    for i in range(3):
        cil(-1.95 + i * 0.36, 0.35 + 0.1 * (i % 2), 0, 0.16, 0.45, OIPP[i])
    n = 60                                                       # il filo spinato in mare
    pt = [(-4.6 + 9.2 * i / n, -0.95 + 0.0 * i, 0.02 + 0.13 * math.sin(i * 1.3)) for i in range(n + 1)]
    filo(pt, 0.012, "#7a828e")
    for i in range(2, n, 3):
        x, y, z = pt[i]
        filo([(x - .05, y, z - .05), (x + .05, y, z + .05)], 0.009, "#7a828e", liscio=False)
        filo([(x - .05, y, z + .05), (x + .05, y, z - .05)], 0.009, "#7a828e", liscio=False)
    for x, t in ((-1.25, "EMBARGO"), (1.25, "KEEP OUT")):
        cartello(x, -1.0, 0.36, t, 0.72, 0.28, "#ffc629", alto=0.12, asta=0.5, storto=-4 if x < 0 else 5)
    cielo("#dff0ff", 0.8, 3.2)
    camera((0, -4.9, 1.9), (0, 0, 1.2), 34)


esegui("sopravvivi-agli-usa", [copertina, petrolio, uomo_in_tv, manifestanti, sanzioni, finale_petrolio, finale_elezioni, finale_proteste, finale_invasione, finale_sopravvivenza])
