"""Le figure piatte dei generatori: illustrazione da presentazione aziendale, niente volumi.
Tutto è fatto di sagome a tinta unita (curve 2D di Blender, luce propria), una sopra l'altra come carta ritagliata.

Coordinate: x a destra, y in alto, unità = px dell'immagine quadrata da 1000 (0,0 al centro)."""
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comune import lineare  # noqa: E402

V = Vector
_strato = [0.0]
_mat = {}


def tela():
    """Scena vuota: camera dall'alto, nessuna luce, colori identici a quelli scritti."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    _mat.clear()
    _strato[0] = 0.0
    sc = bpy.context.scene
    sc.render.engine = "BLENDER_EEVEE_NEXT"
    sc.eevee.taa_render_samples = 24
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    cam = bpy.data.objects.new("camera", bpy.data.cameras.new("camera"))
    cam.data.type = "ORTHO"
    cam.data.clip_end = 5000
    cam.location = (0, 0, 2000)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def scatta(file, w, h, cx=0, cy=0, largo=1000):
    sc = bpy.context.scene
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.camera.location = (cx, cy, 2000)
    sc.camera.data.ortho_scale = largo * max(w, h) / w
    sc.render.filepath = file
    bpy.ops.render.render(write_still=True)


def tinta(c, a=1.0):
    if (c, a) not in _mat:
        m = bpy.data.materials.new(c)
        m.use_nodes = True
        nt = m.node_tree
        nt.nodes.clear()
        e, o = nt.nodes.new("ShaderNodeEmission"), nt.nodes.new("ShaderNodeOutputMaterial")
        e.inputs[0].default_value = (*lineare(c), 1)
        fine = e
        if a < 1:
            t, x = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
            x.inputs[0].default_value = a
            nt.links.new(t.outputs[0], x.inputs[1])
            nt.links.new(e.outputs[0], x.inputs[2])
            fine = x
            m.surface_render_method = "BLENDED"
        nt.links.new(fine.outputs[0], o.inputs[0])
        _mat[c, a] = m
    return _mat[c, a]


class Gruppo:
    """Pezzi disegnati nel proprio spazio e poi spostati, girati, specchiati insieme."""
    pila = []

    def __init__(self, x=0, y=0, giro=0, k=1.0, kx=1.0):
        c, s = math.cos(math.radians(giro)), math.sin(math.radians(giro))
        self.f = lambda p: (x + k * (c * p[0] * kx - s * p[1]), y + k * (s * p[0] * kx + c * p[1]))
        self.k = k

    def __enter__(self):
        Gruppo.pila.append(self)

    def __exit__(self, *_):
        Gruppo.pila.pop()


def _mondo(p):
    for g in reversed(Gruppo.pila):
        p = g.f(p)
    return p


def _scala():
    k = 1.0
    for g in Gruppo.pila:
        k *= g.k
    return k


def morbida(pt, n=14, chiusa=True):
    """Curva liscia per i punti. Un punto con un terzo valore vero è uno spigolo vivo."""
    N, out = len(pt), []
    P = [V(p[:2]) for p in pt]
    sp = [len(p) > 2 and p[2] for p in pt]
    for i in range(N if chiusa else N - 1):
        a, b, c, d = P[(i - 1) % N], P[i], P[(i + 1) % N], P[(i + 2) % N]
        if not chiusa:
            a = P[i - 1] if i else b
            d = P[i + 2] if i + 2 < N else c
        L = (c - b).length
        t1 = V((0, 0)) if sp[i] else (c - a).normalized() * L / 3 if (c - a).length else V((0, 0))
        t2 = V((0, 0)) if sp[(i + 1) % N] else (d - b).normalized() * L / 3 if (d - b).length else V((0, 0))
        q1, q2 = b + t1, c - t2
        for j in range(n):
            t = j / n
            out.append(tuple(b * (1 - t) ** 3 + q1 * 3 * t * (1 - t) ** 2 + q2 * 3 * t * t * (1 - t) + c * t ** 3))
    if not chiusa:
        out.append(tuple(P[-1]))
    return out


def poligono(pt, colore, a=1.0, buchi=()):
    _strato[0] += 0.05
    cu = bpy.data.curves.new("s", "CURVE")
    cu.dimensions, cu.fill_mode = "2D", "BOTH"
    for giro in (pt, *buchi):
        s = cu.splines.new("POLY")
        s.points.add(len(giro) - 1)
        for q, p in zip(s.points, giro):
            q.co = (*_mondo(p), 0, 1)
        s.use_cyclic_u = True
    cu.materials.append(tinta(colore, a))
    o = bpy.data.objects.new("s", cu)
    o.location.z = _strato[0]
    bpy.context.scene.collection.objects.link(o)
    return o


def macchia(pt, colore, a=1.0):
    return poligono(morbida(pt), colore, a)


def ellisse(x, y, rx, ry, colore, giro=0, a=1.0, da=0, fino=360):
    c, s = math.cos(math.radians(giro)), math.sin(math.radians(giro))
    n = 72
    pt = []
    for i in range(n if fino - da >= 360 else n + 1):
        t = math.radians(da + (fino - da) * i / n)
        u, v = rx * math.cos(t), ry * math.sin(t)
        pt.append((x + u * c - v * s, y + u * s + v * c))
    return poligono(pt, colore, a)


def riquadro(x0, y0, x1, y1, colore, r=0, a=1.0):
    r = min(r, (x1 - x0) / 2, (y1 - y0) / 2)
    if r <= 0:
        return poligono([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], colore, a)
    pt = []
    for cx, cy, g in ((x1 - r, y0 + r, -90), (x1 - r, y1 - r, 0), (x0 + r, y1 - r, 90), (x0 + r, y0 + r, 180)):
        pt += [(cx + r * math.cos(math.radians(g + i * 9)), cy + r * math.sin(math.radians(g + i * 9))) for i in range(11)]
    return poligono(pt, colore, a)


def tratto(pt, spess, colore, spess2=None, liscio=True, a=1.0):
    """Linea a punta tonda che può assottigliarsi da `spess` a `spess2`."""
    P = [V(p) for p in (morbida(pt, 10, False) if liscio and len(pt) > 2 else [tuple(p[:2]) for p in pt])]
    f = spess if spess2 is None else spess2
    n = len(P)
    su, giu = [], []
    for i, p in enumerate(P):
        d = (P[min(i + 1, n - 1)] - P[max(i - 1, 0)]).normalized()
        nn, r = V((-d.y, d.x)), (spess + (f - spess) * i / (n - 1)) / 2
        su.append(p + nn * r)
        giu.append(p - nn * r)

    def cappa(c, da, r):
        return [c + V((math.cos(da + math.pi * i / 10), math.sin(da + math.pi * i / 10))) * r for i in range(1, 10)]
    d0, d1 = (P[1] - P[0]), (P[-1] - P[-2])
    fine = cappa(P[-1], math.atan2(d1.y, d1.x) - math.pi / 2, f / 2)
    ini = cappa(P[0], math.atan2(d0.y, d0.x) + math.pi / 2, spess / 2)
    return poligono([tuple(q) for q in giu + fine + su[::-1] + ini], colore, a)


def testo(x, y, scritta, alto, colore, giro=0, font="segoeuib.ttf", centro=True):
    _strato[0] += 0.05
    cu = bpy.data.curves.new("t", "FONT")
    cu.body = scritta
    cu.font = bpy.data.fonts.load("C:/Windows/Fonts/" + font, check_existing=True)
    cu.size = alto * _scala()
    cu.align_x, cu.align_y = "CENTER" if centro else "LEFT", "CENTER"
    cu.materials.append(tinta(colore))
    o = bpy.data.objects.new("t", cu)
    a, b = _mondo((x, y)), _mondo((x + math.cos(math.radians(giro)), y + math.sin(math.radians(giro))))
    o.location = (*a, _strato[0])
    o.rotation_euler = (0, 0, math.atan2(b[1] - a[1], b[0] - a[0]))
    bpy.context.scene.collection.objects.link(o)
    return o


def scuro(c, k=0.82):
    h = c.lstrip("#")
    r, g, b_ = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    return "#%02x%02x%02x" % (round(r * k), round(g * k * 0.98), round(b_ * min(1, k * 1.04)))


# ── il volto ──────────────────────────────────────────────────────────────────
INK = "#1f2233"


def volto(pelle, capelli, taglio, occhi="aperti", ciglia=(0, 0), bocca="linea", barba=None, occhiali=None, gira=0.0, orecchini=None):
    """Testa di tre quarti: centro fra gli occhi, larga circa 210. `gira` (-1..1) sposta i lineamenti di lato.
    `ciglia` = (inclinazione, altezza): negativa la prima = arrabbiato."""
    om, rosa = scuro(pelle, 0.86), scuro(pelle, 0.74)
    dx = gira * 26
    taglio_dietro(taglio, capelli)
    ellisse(-108, -14, 21, 32, om)
    ellisse(108, -14, 21, 32, pelle)
    ellisse(110, -14, 11, 19, om)
    forma = [(-106, 60), (-108, -30), (-96, -92), (-52, -146), (0, -160), (52, -146), (96, -92), (108, -30), (106, 60), (70, 118), (0, 136), (-70, 118)]
    macchia(forma, pelle)
    # metà in ombra: è il taglio netto che fa "illustrazione aziendale"
    macchia([(-106, 60), (-108, -30), (-96, -92), (-52, -146), (0, -160), (-30 + dx, -120), (-58 + dx, -60), (-66 + dx, 20), (-62, 100), (-84, 104)], om)
    ellisse(-46 + dx, -56, 24, 13, "#ff7d6b", a=0.30)
    ellisse(66 + dx, -56, 24, 13, "#ff7d6b", a=0.30)
    if barba:
        macchia([(-108, -8), (-98, -92), (-54, -150), (0, -168), (54, -150), (98, -92), (108, -8), (92, -40), (60 + dx * .5, -62), (28 + dx, -60),
                 (dx, -66), (-28 + dx, -60), (-60 + dx * .5, -62), (-92, -40)], barba)
    # occhi
    for s in (-1, 1):
        x = s * 44 + dx
        y = 2
        if occhi == "aperti":
            ellisse(x, y, 10.5, 13.5, INK)
            ellisse(x + 3.5, y + 5, 3.6, 3.6, "#ffffff")
        elif occhi == "sgranati":
            ellisse(x, y, 24, 27, "#ffffff")
            ellisse(x + gira * 6, y, 10, 11, INK)
            ellisse(x + gira * 6 + 3.5, y + 4, 3.4, 3.4, "#ffffff")
        elif occhi == "fessura":
            ellisse(x, y - 2, 15, 9, "#ffffff")
            ellisse(x + gira * 5, y - 2, 8, 9, INK)
            tratto([(x - 19, y + 9), (x + 19, y + 9)], 6, INK)
        elif occhi == "giu":
            tratto([(x - 18, y + 2), (x, y - 8), (x + 18, y + 2)], 6.5, INK)
            tratto([(x + s * 17, y + 1), (x + s * 24, y - 4)], 5, INK)
        elif occhi == "annoiati":
            ellisse(x, y, 17, 14, "#ffffff")
            ellisse(x + gira * 4, y - 3, 9, 10, INK)
            riquadro(x - 21, y + 1, x + 21, y + 17, pelle if s > 0 else om if gira <= 0 and False else pelle)
            tratto([(x - 20, y + 2), (x + 20, y + 2)], 6, INK)
        inc, su = ciglia
        i2 = inc if not isinstance(inc, tuple) else inc[0 if s < 0 else 1]
        s2 = su if not isinstance(su, tuple) else su[0 if s < 0 else 1]
        tratto([(x - s * 23, y + 36 + s2 + i2), (x, y + 41 + s2), (x + s * 25, y + 33 + s2 - i2)], 12, capelli if capelli != "#e8c37a" else "#b78a43", 7)
    # naso: un angolo d'ombra
    macchia([(dx + 2, 0), (dx + 18, -40), (dx + 4, -50, 1), (dx - 12, -44), (dx - 2, -24)], rosa, 0.9)
    BOCCHE[bocca](dx, -92, pelle, rosa)
    if occhiali:
        for s in (-1, 1):
            n = 40
            est = [(s * 46 + dx + 37 * math.cos(math.tau * i / n), 0 + 32 * math.sin(math.tau * i / n)) for i in range(n)]
            inn = [(s * 46 + dx + 30 * math.cos(math.tau * i / n), 0 + 25 * math.sin(math.tau * i / n)) for i in range(n)]
            poligono(est, occhiali, buchi=(inn,))
            tratto([(s * 82 + dx, 6), (s * 106, 10)], 7, occhiali)
        tratto([(-10 + dx, 6), (10 + dx, 6)], 7, occhiali)
    taglio_davanti(taglio, capelli)
    if orecchini:
        for s in (-1, 1):
            ellisse(s * 112, -54, 8, 8, orecchini)


def _linea(x, y, p, r):
    tratto([(x - 24, y), (x + 24, y)], 7, INK)


def _ghigno(x, y, p, r):
    tratto([(x - 26, y - 2), (x, y - 8), (x + 30, y + 10)], 7.5, INK, 5)


def _sorriso(x, y, p, r):
    tratto([(x - 28, y + 7), (x, y - 9), (x + 28, y + 7)], 7.5, INK)


def _aperta(x, y, p, r):
    macchia([(x - 34, y + 12, 1), (x, y + 8), (x + 34, y + 12, 1), (x + 20, y - 24), (x, y - 32), (x - 20, y - 24)], "#7c1f2f")
    macchia([(x - 30, y + 10, 1), (x, y + 7), (x + 30, y + 10, 1), (x + 24, y - 1), (x - 24, y - 1)], "#ffffff")
    ellisse(x, y - 23, 15, 7, "#f0707a")


def _urlo(x, y, p, r):
    pt = [(x - 40, y + 18), (x, y + 26), (x + 40, y + 18), (x + 34, y - 26), (x, y - 40), (x - 34, y - 26)]
    macchia(pt, "#7c1f2f")
    macchia([(x - 35, y + 14, 1), (x, y + 21), (x + 35, y + 14, 1), (x + 30, y + 3), (x - 30, y + 3)], "#ffffff")
    macchia([(x - 26, y - 22, 1), (x + 26, y - 22, 1), (x + 18, y - 33), (x - 18, y - 33)], "#ffffff")
    ellisse(x, y - 13, 17, 9, "#f0707a")


def _denti(x, y, p, r):
    macchia([(x - 36, y + 12), (x, y + 8), (x + 36, y + 12), (x + 38, y - 14), (x, y - 20), (x - 38, y - 14)], INK)
    macchia([(x - 31, y + 8), (x, y + 4), (x + 31, y + 8), (x + 32, y - 11), (x, y - 16), (x - 32, y - 11)], "#ffffff")
    tratto([(x - 31, y - 3), (x + 31, y - 3)], 3, INK)
    for i in range(-2, 3):
        tratto([(x + i * 12, y + 6), (x + i * 12, y - 14)], 3, INK)


def _broncio(x, y, p, r):
    tratto([(x - 25, y - 8), (x, y + 5), (x + 25, y - 8)], 7.5, INK)


def _smorfia(x, y, p, r):
    macchia([(x - 26, y + 6), (x, y + 10), (x + 26, y + 4), (x + 24, y - 14), (x, y - 12), (x - 26, y - 16)], "#7c1f2f")
    macchia([(x - 22, y + 4), (x, y + 7), (x + 22, y + 2), (x + 20, y - 4), (x - 22, y - 4)], "#ffffff")


BOCCHE = {"linea": _linea, "ghigno": _ghigno, "sorriso": _sorriso, "aperta": _aperta, "urlo": _urlo, "denti": _denti, "broncio": _broncio, "smorfia": _smorfia}


def taglio_dietro(t, c):
    if t == "chignon":
        ellisse(34, 178, 54, 50, c)
        ellisse(34, 178, 34, 30, scuro(c, 1.25))
        macchia([(-112, 60), (-128, -20), (-134, -110), (-116, -160), (-98, -120), (-84, 0)], c)
        macchia([(112, 60), (124, -10), (128, -80), (114, -120), (98, -70), (84, 0)], c)
    elif t == "lungo":
        macchia([(-60, 140), (60, 140), (124, 70), (140, -60), (150, -200), (90, -220), (-90, -220), (-150, -200), (-140, -60), (-124, 70)], c)


def taglio_davanti(t, c):
    lu = scuro(c, 1.35)
    if t == "ciuffo":                 # mosso e alto, da ufficio
        macchia([(-112, 14), (-122, 80), (-96, 140), (-50, 176), (10, 184), (74, 168), (116, 120), (118, 60), (110, 12), (98, 50), (92, 84),
                 (50, 100), (0, 92), (-40, 104), (-80, 84), (-98, 48)], c)
        macchia([(-60, 128), (0, 158), (70, 142), (40, 150), (0, 146)], lu)
        macchia([(-34, 98), (4, 84), (36, 100), (10, 122)], c)
    elif t == "indietro":             # pettinato all'indietro col gel
        macchia([(-110, 10), (-116, 70), (-92, 128), (-40, 160), (20, 164), (80, 140), (114, 80), (110, 10), (98, 60), (70, 92), (0, 108), (-70, 92), (-98, 60)], c)
        for i in (-1, 0, 1):
            tratto([(i * 34 - 6, 112), (i * 40, 134), (i * 44 + 8, 146)], 6, lu, 2)
    elif t == "corto":
        macchia([(-110, 12), (-114, 70), (-88, 124), (-36, 150), (36, 150), (88, 124), (114, 70), (110, 12), (100, 58), (84, 92), (30, 104), (-30, 104), (-84, 92), (-100, 58)], c)
    elif t == "rasato":
        macchia([(-109, 24), (-110, 74), (-82, 122), (-30, 144), (30, 144), (82, 122), (110, 74), (109, 24), (100, 66), (74, 104), (0, 114), (-74, 104), (-100, 66)], c)
    elif t == "scodella":             # frangia dritta
        macchia([(-114, 0), (-124, 70), (-100, 134), (-44, 166), (30, 168), (96, 138), (124, 70), (114, 0), (104, 40, 1), (90, 54), (60, 48, 1), (30, 58), (0, 48, 1), (-30, 58), (-60, 48, 1), (-88, 56), (-104, 40, 1)], c)
        tratto([(-40, 146), (10, 154), (56, 142)], 9, lu, 3)
    elif t == "punte":
        pt = [(-110, 14)]
        for i in range(9):
            a = math.radians(170 - i * 20)
            pt += [(124 * math.cos(a), 40 + 124 * math.sin(a) + (18 if i % 2 else 0), 1), (106 * math.cos(a - 0.17), 40 + 104 * math.sin(a - 0.17), 1)]
        poligono([p[:2] for p in pt] + [(110, 14), (98, 62), (70, 96), (0, 106), (-70, 96), (-98, 62)], c)
    elif t in ("chignon", "lungo"):
        macchia([(-112, -16), (-122, 60), (-96, 130), (-36, 160), (34, 160), (96, 130), (122, 60), (112, -16), (104, 40), (76, 92), (24, 116, 1), (-20, 88), (-76, 52), (-100, 16)], c)
        tratto([(20, 122), (-30, 104), (-78, 66)], 7, lu, 2)


# ── braccia e mani ────────────────────────────────────────────────────────────
def braccio(spalla, gomito, polso, colore, largo=74, stretto=52):
    tratto([spalla, gomito], largo, colore, (largo + stretto) / 2, liscio=False)
    tratto([gomito, polso], (largo + stretto) / 2, colore, stretto, liscio=False)


def pugno(pelle):
    om = scuro(pelle, 0.8)
    macchia([(-36, -30), (-40, 20), (-20, 40), (22, 40), (40, 18), (36, -30), (0, -42)], pelle)
    for x in (-18, 1, 20):
        tratto([(x, 36), (x + 1, 10)], 4, om)
    tratto([(-34, -6), (0, -10), (18, -2)], 20, pelle)
    tratto([(-30, -17), (4, -21), (20, -12)], 4, om)


def artiglio(pelle):
    """Mano aperta con le dita piegate dalla rabbia, palmo verso di noi."""
    om = scuro(pelle, 0.8)
    macchia([(-34, -36), (-38, 6), (-24, 28), (22, 30), (36, 6), (30, -36), (0, -44)], pelle)
    for (a, b, c) in (((-28, 18), (-46, 56), (-30, 78)), ((-8, 26), (-14, 72), (4, 92)), ((12, 26), (20, 70), (36, 84)), ((28, 14), (48, 46), (58, 56))):
        tratto([a, b, c], 19, pelle, 14)
    tratto([(-32, -10), (-62, 6), (-66, 32)], 21, pelle, 15)
    tratto([(-18, -8), (4, -16), (22, -6)], 4, om)


def presa(pelle, dita=4):
    """Dita che spuntano da dietro un oggetto tenuto in mano (l'oggetto si disegna prima)."""
    om = scuro(pelle, 0.8)
    for i in range(dita):
        y = 34 - i * 23
        tratto([(26, y), (-20, y + 2)], 21, pelle, 18)
        if i:
            tratto([(20, y + 11.5), (-16, y + 12.5)], 3, om)


def telefono(corpo="#232838", schermo="#dff1ff", r=0, dietro=False):
    riquadro(-52, -100, 52, 100, corpo, 18)
    if dietro:
        riquadro(-40, 48, -6, 88, scuro(corpo, 0.7), 10)
        ellisse(-23, 76, 7, 7, "#9fb0c4")
        ellisse(-23, 59, 7, 7, "#9fb0c4")
    else:
        riquadro(-45, -90, 45, 90, schermo, 11)
        riquadro(-16, 80, 16, 86, corpo, 3)
