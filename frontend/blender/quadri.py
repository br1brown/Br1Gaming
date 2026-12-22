"""Attrezzi per i quadri delle storie: stanze, oggetti e personaggi in metri, ripresi in prospettiva.

x a destra, y verso il fondo, z in su; la camera sta davanti (y negativa) e i personaggi la guardano.
Ogni quadro parte da una scena vuota: `esegui(storia, quadri)` li gira tutti, o solo quelli chiesti."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comune  # noqa: E402
from comune import *  # noqa: E402,F403
import personaggi as P  # noqa: E402

V = Vector
R = math.radians
FONT = "C:/Windows/Fonts/segoeuib.ttf"
STATO = {}


# ── forme ────────────────────────────────────────────────────────────────────
def _metti(o, loc=(0, 0, 0), rot=(0, 0, 0), padre=None):
    o.location, o.rotation_euler = loc, [R(a) for a in rot]
    o.parent = padre
    return o


def _nuovo(bm, colore, luce=0.0, liscio=False, ruvido=0.75, metallo=0.0):
    me = bpy.data.meshes.new("f")
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = liscio
    me.materials.append(mat(colore, ruvido, metallo, luce))
    o = bpy.data.objects.new("f", me)
    bpy.context.scene.collection.objects.link(o)
    return o


def box(x, y, z, w, d, h, colore, giro=0, padre=None, luce=0.0, smusso=0.012, rot=None, ruvido=0.75):
    """Scatola con la base al centro in (x, y, z)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(w, d, h), verts=bm.verts)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    o = _nuovo(bm, colore, luce, ruvido=ruvido)
    if smusso:
        m = o.modifiers.new("s", "BEVEL")
        m.width, m.segments = min(smusso, min(w, d, h) * 0.45), 2
    return _metti(o, (x, y, z), rot or (0, 0, giro), padre)


def cil(x, y, z, r, h, colore, r2=None, rot=(0, 0, 0), padre=None, luce=0.0, metallo=0.0, ruvido=0.6, lati=40):
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=lati, radius1=r, radius2=r if r2 is None else r2, depth=h)
    bmesh.ops.translate(bm, vec=(0, 0, h / 2), verts=bm.verts)
    o = _nuovo(bm, colore, luce, True, ruvido, metallo)
    m = o.modifiers.new("n", "EDGE_SPLIT")
    m.split_angle = R(40)
    return _metti(o, (x, y, z), rot, padre)


def palla(x, y, z, r, colore, padre=None, luce=0.0, k=(1, 1, 1), ruvido=0.7):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=36, v_segments=20, radius=r)
    o = _nuovo(bm, colore, luce, True, ruvido)
    o.scale = k
    return _metti(o, (x, y, z), padre=padre)


def filo(pt, r, colore, padre=None, luce=0.0, chiuso=False, liscio=True):
    cu = bpy.data.curves.new("filo", "CURVE")
    cu.dimensions, cu.bevel_depth, cu.bevel_resolution = "3D", r, 4
    cu.use_fill_caps = True
    s = cu.splines.new("BEZIER" if liscio else "POLY")
    n = s.bezier_points if liscio else s.points
    n.add(len(pt) - 1)
    for q, p in zip(n, pt):
        q.co = p if liscio else (*p, 1)
        if liscio:
            q.handle_left_type = q.handle_right_type = "AUTO"
    s.use_cyclic_u = chiuso
    cu.materials.append(mat(colore, 0.6, 0, luce))
    o = bpy.data.objects.new("filo", cu)
    bpy.context.scene.collection.objects.link(o)
    o.parent = padre
    return o


def lastra(pt, x, y, z, colore, spess=0.03, rot=(90, 0, 0), padre=None, luce=0.0, k=1.0):
    """Sagoma piatta con un po' di spessore; di serie sta in piedi, rivolta a noi."""
    cu = bpy.data.curves.new("lastra", "CURVE")
    cu.dimensions, cu.fill_mode, cu.extrude, cu.bevel_depth = "2D", "BOTH", spess / 2, 0.004
    s = cu.splines.new("POLY")
    s.points.add(len(pt) - 1)
    for q, p in zip(s.points, pt):
        q.co = (p[0] * k, p[1] * k, 0, 1)
    s.use_cyclic_u = True
    cu.materials.append(mat(colore, 0.7, 0, luce))
    o = bpy.data.objects.new("lastra", cu)
    bpy.context.scene.collection.objects.link(o)
    return _metti(o, (x, y, z), rot, padre)


def scritta(t, x, y, z, alto, colore, rot=(90, 0, 0), padre=None, luce=0.0, spess=0.006, sin=False):
    cu = bpy.data.curves.new("scritta", "FONT")
    cu.body, cu.font = t, bpy.data.fonts.load(FONT, check_existing=True)
    cu.size, cu.extrude = alto, spess
    cu.align_x, cu.align_y = "LEFT" if sin else "CENTER", "CENTER"
    cu.space_line = 0.85
    cu.materials.append(mat(colore, 0.6, 0, luce))
    o = bpy.data.objects.new("scritta", cu)
    bpy.context.scene.collection.objects.link(o)
    return _metti(o, (x, y, z), rot, padre)


def perno(x=0, y=0, z=0, giro=0, k=1.0, rot=None):
    o = bpy.data.objects.new("perno", None)
    bpy.context.scene.collection.objects.link(o)
    o.scale = (k, k, k)
    return _metti(o, (x, y, z), rot or (0, 0, giro))


# ── luce e ripresa ───────────────────────────────────────────────────────────
def lampada(x, y, z, forza, colore="#ffd9a0", grande=0.6, verso=None):
    l = bpy.data.lights.new("lampada", "AREA")
    l.energy, l.size, l.color = forza, grande, lineare(colore)
    o = bpy.data.objects.new("lampada", l)
    o.location = (x, y, z)
    o.rotation_euler = (V(verso or (x, y, 0)) - V((x, y, z))).to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.collection.objects.link(o)
    return o


def cielo(colore, forza, sole=None, colore_sole="#fff0d8", da=(-0.7, -0.9, 1.2)):
    n = bpy.context.scene.world.node_tree.nodes["Background"]
    n.inputs[0].default_value, n.inputs[1].default_value = (*lineare(colore), 1), forza
    o = bpy.data.objects["sole"]
    o.data.energy = sole or 0
    o.data.color = lineare(colore_sole)
    o.rotation_euler = V(da).to_track_quat("Z", "Y").to_euler()


def fondale(c1, c2, y=30):
    """Il cielo dietro a tutto: una parete lontana sfumata dall'orizzonte in su, che non fa luce."""
    o = box(0, y, -6, 200, 0.1, 46, c1, smusso=0)
    m = bpy.data.materials.new("fondale")
    m.use_nodes = True
    nt = m.node_tree
    nt.nodes.clear()
    e, out, g, rp = (nt.nodes.new(t) for t in ("ShaderNodeEmission", "ShaderNodeOutputMaterial", "ShaderNodeTexCoord", "ShaderNodeValToRGB"))
    s = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(g.outputs["Generated"], s.inputs[0])
    nt.links.new(s.outputs[2], rp.inputs[0])
    rp.color_ramp.elements[0].position, rp.color_ramp.elements[1].position = 0.12, 0.5
    rp.color_ramp.elements[0].color, rp.color_ramp.elements[1].color = (*lineare(c1), 1), (*lineare(c2), 1)
    nt.links.new(rp.outputs[0], e.inputs[0])
    nt.links.new(e.outputs[0], out.inputs[0])
    o.data.materials[0] = m
    o.visible_diffuse = o.visible_shadow = o.visible_glossy = False
    return o


def camera(da, verso, focale=40):
    c = bpy.context.scene.camera
    c.data.type, c.data.lens, c.data.clip_start = "PERSP", focale, 0.05
    c.location = da
    c.rotation_euler = (V(verso) - V(da)).to_track_quat("-Z", "Y").to_euler()


def esegui(storia, quadri):
    chiesti = list(comune.SOLO)
    comune.SOLO[:] = []
    for f in quadri:
        n = f.__name__
        if chiesti and n not in chiesti:
            continue
        comune._mat.clear()
        P._MATS.clear()
        P.REGISTRO.clear()
        sc = comune.scena(campioni=72)
        sc.render.use_persistent_data = False
        contorno_cycles(P)
        STATO["rnd"] = random.Random(n)
        cielo("#dfeaf7", 0.8, 2.6)
        f()
        og = n.startswith("copertina")
        sc.render.resolution_x, sc.render.resolution_y = (1200, 630) if og else (1200, 675)
        sc.render.filepath = os.path.join(USCITA, storia + "-" + n + ".png")
        bpy.ops.render.render(write_still=True)


# ── ambienti ─────────────────────────────────────────────────────────────────
def stanza(muro="#6d86b5", pavimento="#b98a5e", largo=6.4, fondo=1.9, alto=3.0, laterale=True, zoccolo="#f4efe6"):
    box(0, fondo - 3.2, -0.1, largo + 3, 7, 0.1, pavimento, smusso=0)
    for i in range(14):
        box(-4.6 + i * 0.7, fondo - 3.2, 0.0, 0.012, 7, 0.002, scura(pavimento, 0.8), smusso=0)
    box(0, fondo + 0.05, 0, largo + 3, 0.1, alto + 1.5, muro, smusso=0)
    box(0, fondo - 0.02, 0, largo + 3, 0.04, 0.12, zoccolo)
    if laterale:
        box(-largo / 2 - 0.05, fondo - 3.2, 0, 0.1, 6.4, alto + 1.5, scura(muro, 0.92), smusso=0)


def scura(c, k):
    h = c.lstrip("#")
    return "#%02x%02x%02x" % tuple(max(0, min(255, round(int(h[i:i + 2], 16) * k))) for i in (0, 2, 4))


def finestra(x, z, w=1.2, h=1.3, vetro="#9fd3ff", y=1.88, luce=1.0, telaio="#f7f3ea", tende=None):
    box(x, y, z, w + 0.14, 0.08, h + 0.14, telaio)
    box(x, y - 0.03, z + 0.07, w, 0.06, h, vetro, luce=luce, smusso=0)
    box(x, y - 0.07, z + 0.07, 0.05, 0.04, h, telaio)
    box(x, y - 0.07, z + 0.07 + h * 0.55, w, 0.04, 0.05, telaio)
    if tende:
        cil(x - w * 0.75, y - 0.14, z + h + 0.25, 0.022, w * 1.5, "#c9a24a", rot=(0, 90, 0))
        for s in (-1, 1):
            for i in range(5):
                cil(x + s * (w * 0.42 + i * 0.075), y - 0.14, z - 0.35, 0.05, h + 0.6, tende if i % 2 else scura(tende, 0.88))


def quadro_muro(x, z, w, h, colore, dentro="#efe3c8", y=1.86):
    box(x, y, z, w, 0.05, h, colore)
    box(x, y - 0.02, z + 0.05, w - 0.1, 0.05, h - 0.1, dentro, smusso=0)


def scrivania(x, y, w=1.6, d=0.7, colore="#8a5a34", padre=None, z=0.72):
    box(x, y, z, w, d, 0.05, colore, padre=padre)
    for s in (-1, 1):
        box(x + s * (w / 2 - 0.05), y, 0, 0.06, d - 0.08, z, scura(colore, 0.8), padre=padre)
    box(x, y - d / 2 + 0.06, 0.25, w - 0.1, 0.03, z - 0.25, scura(colore, 0.9), padre=padre)


def sedia(x, y, giro=0, colore="#6b4a2e", h=0.47):
    p = perno(x, y, 0, giro)
    box(0, 0, h - 0.05, 0.46, 0.44, 0.05, colore, padre=p)
    for a in (-0.19, 0.19):
        for b in (-0.18, 0.18):
            box(a, b, 0, 0.045, 0.045, h - 0.05, colore, padre=p)
        box(a, 0.2, h, 0.045, 0.04, 0.5, colore, padre=p)
    box(0, 0.2, h + 0.26, 0.42, 0.035, 0.22, colore, padre=p)


def poltrona(x, y, giro=0, colore="#7a4bd6", riga="#ffffff"):
    """La sedia da videogiocatore."""
    p = perno(x, y, 0, giro)
    for i in range(5):
        q = perno(0, 0, 0.05, i * 72)
        q.parent = p
        box(0, 0.16, 0, 0.05, 0.32, 0.04, "#22242e", padre=q)
    cil(0, 0, 0.06, 0.035, 0.34, "#555a66", padre=p)
    box(0, 0, 0.39, 0.54, 0.5, 0.09, "#23252f", padre=p, smusso=0.04)
    box(0, 0.27, 0.42, 0.56, 0.12, 0.98, "#23252f", padre=p, smusso=0.05)
    for s in (-1, 1):
        box(s * 0.22, 0.2, 0.5, 0.1, 0.06, 0.8, colore, padre=p, smusso=0.03)
        box(s * 0.33, 0, 0.62, 0.08, 0.34, 0.05, "#23252f", padre=p, smusso=0.02)
    box(0, 0.19, 1.18, 0.26, 0.06, 0.14, riga, padre=p, smusso=0.03)


def monitor(x, y, giro=0, w=0.62, colore="#2a2d38", z=0.77, marchio=None, padre=None, schermo="#bfe3ff", luce=1.5):
    """Con giro 0 lo schermo guarda il fondo (verso chi sta seduto), noi vediamo il dorso."""
    p = perno(x, y, z, giro)
    p.parent = padre
    cil(0, 0, 0, 0.12, 0.02, colore, padre=p)
    box(0, 0, 0, 0.05, 0.03, 0.2, colore, padre=p)
    box(0, 0, 0.13, w, 0.04, w * 0.6, colore, padre=p)
    box(0, 0.022, 0.145, w - 0.04, 0.008, w * 0.6 - 0.03, schermo, padre=p, luce=luce, smusso=0)
    if marchio:
        cil(0, -0.02, 0.13 + w * 0.3, 0.05, 0.006, marchio, rot=(90, 0, 0), padre=p, luce=1.2)
    return p


def tastiera(x, y, z=0.77, colore="#e8e6df", tasto="#ffffff", giro=0):
    p = perno(x, y, z, giro)
    box(0, 0, 0, 0.44, 0.15, 0.02, colore, padre=p)
    for i in range(11):
        for j in range(3):
            box(-0.19 + i * 0.038, -0.045 + j * 0.042, 0.02, 0.03, 0.034, 0.012, tasto, padre=p, smusso=0.003)


def libro(x, y, z, colore, giro=0, w=0.24, d=0.17, h=0.045):
    p = perno(x, y, z, giro)
    box(0, 0, 0, w, d, h, colore, padre=p, smusso=0.004)
    box(0.006, 0, 0.006, w, d - 0.012, h - 0.012, "#f7f1e2", padre=p, smusso=0)


def scaffale(x, y=1.7, w=1.3, piani=4, z=0.0, colore="#8a5a34"):
    r = STATO["rnd"]
    H = piani * 0.4
    box(x, y + 0.12, z, w, 0.03, H + 0.05, scura(colore, 0.8))
    for s in (-1, 1):
        box(x + s * w / 2, y, z, 0.04, 0.28, H + 0.05, colore)
    for i in range(piani + 1):
        box(x, y, z + i * 0.4, w, 0.28, 0.035, colore)
        if i == piani:
            break
        a = x - w / 2 + 0.06
        while a < x + w / 2 - 0.1:
            q, h = r.uniform(0.03, 0.06), r.uniform(0.2, 0.32)
            if r.random() > 0.14:
                box(a + q / 2, y, z + i * 0.4 + 0.035, q - 0.004, 0.2, h, r.choice(("#d8574a", "#3f73c8", "#f2b134", "#4fae7b", "#f4efe6", "#7a5bb0")), smusso=0.004)
            a += q


def letto(x, y, giro=0, coperta="#4f6fae"):
    p = perno(x, y, 0, giro)
    box(0, 0, 0.12, 1.05, 2.0, 0.2, "#8a5a34", padre=p)
    box(0, 0, 0.3, 1.0, 1.95, 0.2, "#f7f3ea", padre=p, smusso=0.06)
    box(0, -0.25, 0.34, 1.06, 1.5, 0.2, coperta, padre=p, smusso=0.08)
    box(0, 0.75, 0.5, 0.7, 0.36, 0.14, "#ffffff", padre=p, smusso=0.06)
    box(0, 1.02, 0, 1.1, 0.06, 0.95, "#8a5a34", padre=p, smusso=0.03)


def albero(x, y, h=3.0, c="#4c9a4a"):
    r = STATO["rnd"]
    cil(x, y, 0, 0.12 * h / 3, h * 0.5, "#7a5230", r2=0.08 * h / 3)
    for _ in range(7):
        palla(x + r.uniform(-.3, .3) * h / 3, y + r.uniform(-.3, .3) * h / 3, h * r.uniform(.5, .88), r.uniform(.4, .56) * h / 3, scura(c, r.uniform(.85, 1.15)))


def palazzo(x, y, w, d, h, colore, finestre="#ffe2a0", luce=0.0, giro=0):
    r = STATO["rnd"]
    p = perno(x, y, 0, giro)
    box(0, 0, 0, w, d, h, colore, padre=p, smusso=0.03)
    box(0, 0, h, w + 0.16, d + 0.16, 0.12, scura(colore, 0.8), padre=p)
    nx = max(2, int(w / 0.75))
    for j in range(int((h - 0.6) / 0.95)):
        for i in range(nx):
            a = r.random() < 0.6
            fx = -w / 2 + w * (i + 0.5) / nx
            box(fx, -d / 2, 0.5 + j * 0.95, 0.42, 0.05, 0.56, "#f7f3ea", padre=p)
            box(fx, -d / 2 - 0.015, 0.54 + j * 0.95, 0.34, 0.05, 0.48, finestre if a else "#4b6a8f", padre=p, luce=luce if a else 0, smusso=0)


# ── oggetti di scena ─────────────────────────────────────────────────────────
def cuore_pt(n=40):
    pt = []
    for i in range(n):
        t = math.tau * i / n
        pt.append((16 * math.sin(t) ** 3 / 32, (13 * math.cos(t) - 5 * math.cos(2 * t) - 2 * math.cos(3 * t) - math.cos(4 * t)) / 32))
    return pt


def cuore(x, y, z, k, colore="#ff4d6d", giro=0, luce=0.25):
    return lastra(cuore_pt(), x, y, z, colore, spess=0.05, rot=(90, giro, 0), k=k, luce=luce)


def pollice(x, y, z, k=1.0, colore="#3f7bf0", su=True, giro=0):
    """Il pollice dei «mi piace»."""
    p = perno(x, y, z, k=k, rot=(0, giro + (0 if su else 180), 0))
    box(-0.09, 0, -0.1, 0.07, 0.09, 0.17, "#ffffff", padre=p, smusso=0.015)
    box(0.03, 0, -0.1, 0.17, 0.1, 0.17, colore, padre=p, smusso=0.035, )
    box(-0.005, 0, 0.04, 0.07, 0.09, 0.17, colore, padre=p, smusso=0.03, rot=(0, 12, 0))
    return p


def fumetto(x, y, z, w, h, t="", colore="#ffffff", inchiostro="#1f2233", alto=0.09, coda=-1, giro=0, luce=0.12, k=1.0):
    """Nuvoletta di chat in 3D: coda a sinistra (-1), a destra (1) o assente (0)."""
    p = perno(x, y, z, giro, k)
    r = min(w, h) * 0.32
    pt = []
    for cx, cy, g in ((w / 2 - r, -h / 2 + r, -90), (w / 2 - r, h / 2 - r, 0), (-w / 2 + r, h / 2 - r, 90), (-w / 2 + r, -h / 2 + r, 180)):
        pt += [(cx + r * math.cos(R(g + i * 11.25)), cy + r * math.sin(R(g + i * 11.25))) for i in range(9)]
    lastra(pt, 0, 0, 0, colore, spess=0.05, padre=p, luce=luce)
    if coda:
        lastra([(coda * w * 0.36, -h / 2 + 0.02), (coda * w * 0.14, -h / 2 + 0.02), (coda * w * 0.44, -h / 2 - 0.1)], 0, 0, 0, colore, spess=0.045, padre=p, luce=luce)
    if t:
        scritta(t, 0, -0.034, 0, alto, inchiostro, padre=p)
    return p


def cartello(x, y, z, t, w=0.7, h=0.42, colore="#ffffff", inchiostro="#1f2233", alto=0.13, giro=0, asta=0.9, storto=0):
    p = perno(x, y, z, rot=(0, storto, giro))
    if asta:
        box(0, 0.02, -asta, 0.035, 0.03, asta + h * 0.5, "#b98a5e", padre=p)
    box(0, 0, 0, w, 0.025, h, colore, padre=p)
    scritta(t, 0, -0.018, h / 2, alto, inchiostro, padre=p)
    return p


def divieto(x, y, z, r, giro=0):
    p = perno(x, y, z, giro)
    n = 40
    filo([(r * math.cos(math.tau * i / n), 0, r * math.sin(math.tau * i / n)) for i in range(n)], r * 0.13, "#e2342b", p, 0.2, True, False)
    a = r * 0.72
    filo([(-a, 0, a), (a, 0, -a)], r * 0.12, "#e2342b", p, 0.2, liscio=False)
    return p


def tazza(x, y, z, colore="#ffffff"):
    cil(x, y, z, 0.04, 0.095, colore, r2=0.045)
    filo([(x + 0.04, y, z + 0.07), (x + 0.085, y, z + 0.055), (x + 0.04, y, z + 0.025)], 0.009, colore)


def birra(x, y, z, k=1.0):
    p = perno(x, y, z, k=k)
    cil(0, 0, 0, 0.05, 0.17, "#f2a81d", r2=0.055, padre=p, luce=0.15, ruvido=0.2)
    cil(0, 0, 0.165, 0.058, 0.045, "#fffaf0", padre=p)
    for i in range(5):
        palla(0.035 * math.cos(i * 1.26), 0.035 * math.sin(i * 1.26), 0.21, 0.025, "#fffaf0", padre=p)
    filo([(0.05, 0, 0.14), (0.11, 0, 0.12), (0.11, 0, 0.06), (0.05, 0, 0.035)], 0.012, "#e8d3a0", p)
    return p


def moneta(x, y, z, r=0.09, giro=0, rot=(90, 0, 0)):
    p = perno(x, y, z, rot=(rot[0], rot[1], rot[2] + giro))
    cil(0, 0, -0.012, r, 0.024, "#ffc629", padre=p, metallo=0.3, ruvido=0.35, luce=0.1)
    cil(0, 0, -0.015, r * 0.76, 0.03, "#ffdc6b", padre=p, luce=0.1)
    scritta("€", 0, 0, 0.018, r * 1.2, "#b07a10", rot=(0, 0, 0), padre=p)


def mazzetta(x, y, z, giro=0, k=1.0):
    p = perno(x, y, z, giro, k)
    box(0, 0, 0, 0.26, 0.12, 0.05, "#6fbf73", padre=p, smusso=0.004)
    box(0, 0, -0.002, 0.06, 0.125, 0.056, "#f7f3ea", padre=p, smusso=0.002)


def bandiera(x, y, z, colori, simbolo=None, w=1.1, h=0.7, asta=2.2, stella="#ffc629"):
    cil(x, y, z, 0.025, asta, "#c9a24a")
    palla(x, y, z + asta, 0.05, "#c9a24a")
    n = len(colori)
    for i, c in enumerate(colori):
        for j in range(12):                       # il telo ondeggia: strisce di tessere appena sfasate
            u = j / 12
            box(x + 0.03 + w * (u + 1 / 24), y + 0.05 * math.sin(u * 8), z + asta - 0.06 - h * (i + 1) / n, w / 12 + 0.004, 0.02, h / n + 0.002, c, smusso=0, giro=22 * math.cos(u * 8))
    if simbolo == "spirale":                      # nessuna bandiera vera: un ricciolo giallo con la stella nel mezzo
        cx, cz, n = x + 0.03 + w * 0.5, z + asta - 0.06 - h / 2, 90
        r = [h * (0.17 + 0.27 * i / n) for i in range(n + 1)]
        fuori = [(cx + r[i] * math.cos(i / n * 4.4 * math.pi), cz + r[i] * math.sin(i / n * 4.4 * math.pi)) for i in range(n + 1)]
        filo([(px, y - 0.075, pz) for px, pz in fuori], h * 0.036, "#ffc629")
        lastra(stella_pt(), cx, y - 0.1, cz, stella, spess=0.02, k=h * 0.16)
    elif simbolo:
        lastra(stella_pt(), x + w * 0.5, y - 0.09, z + asta - 0.06 - h / 2, stella, spess=0.02, k=h * 0.34)


def stella_pt(n=5, r=0.45):
    return [((1 if i % 2 == 0 else r) * math.sin(math.pi * i / n), (1 if i % 2 == 0 else r) * math.cos(math.pi * i / n)) for i in range(2 * n)]


def telefono(x, y, z, rot=(0, 0, 0), k=1.0, colore="#20232e", schermo="#cfe8ff", luce=1.2):
    """In piedi: schermo verso il fondo (chi lo tiene), noi vediamo il dorso."""
    p = perno(x, y, z, k=k, rot=rot)
    box(0, 0, -0.075, 0.078, 0.011, 0.155, colore, padre=p, smusso=0.005)
    box(0, 0.006, -0.068, 0.068, 0.002, 0.141, schermo, padre=p, luce=luce, smusso=0)
    box(-0.022, -0.007, 0.035, 0.022, 0.004, 0.03, scura(colore, 0.6), padre=p, smusso=0.002)
    return p


# ── persone ──────────────────────────────────────────────────────────────────
def persona(nome, spec, x=0, y=0, giro=0, umore="neutral", mani=None, testa=(0, 0, 0), busto=0.0, seduto=None, k=1.0, z=0.0, gomiti=None, piedi=None, base=None):
    """mani: {"L"|"R": (x, y, z)} dei polsi, nel sistema del personaggio (L è la destra di chi guarda).
    seduto: altezza della seduta. testa in gradi: (su/giù, piega, gira)."""
    s = dict(age="adult", corpo="uomo", hair_style="short", head=1.28, width=1.05, height=0.94, shoes="#2a2320")
    s.update(spec)
    ch = P.make_character(nome, s)
    if base is not None:
        base(ch)
    r = ch["rig"]
    r.location, r.scale, r.rotation_euler = (x, y, z), (k, k, k), (0, 0, R(giro))
    extra = {}
    if seduto is not None:
        extra = P.sit(ch, seat_h=seduto)
    if piedi:
        extra["feet"] = {a: V(b) for a, b in piedi.items()}
    if umore == "angry" or umore == "sad":
        for b in ch["F"]["brows"]:
            b.rotation_euler = (0, (-0.45 if umore == "angry" else 0.35) * b["lato"], 0)
            if umore == "angry":
                b.location.z -= ch["hr"] * 0.09
    elif umore == "smug":
        b = ch["F"]["brows"][0]
        b.location.z += ch["hr"] * 0.1
    P.pose(ch, hands={a: V(b) for a, b in (mani or {}).items()}, spine=busto, head=tuple(R(a) for a in testa), mood=umore,
           elbows={a: V(b) for a, b in (gomiti or {}).items()}, **extra)
    bpy.context.view_layer.update()
    ch["polso"] = lambda lato: r.matrix_world @ r.pose.bones["hand." + lato].tail
    return ch


def cuffie(colore="#23252f", cuscino="#ff4fa0"):
    def fai(name, spec, hr, sxy, ov, coll, on):
        m, n = P.mat("cuffie", colore, 0.5), P.mat("cuscino", cuscino, 0.6, emit=0.3)
        n_ = 14
        pt = [(math.cos(math.pi * i / n_) * hr * 1.12, 0, math.sin(math.pi * i / n_) * hr * 1.3) for i in range(n_ + 1)]
        out = [P.tube_curve(name + "_archetto", pt, hr * 0.075, m, coll)]
        for s in (-1, 1):
            out.append(P.cyl_obj(name + "_pad", hr * 0.36, hr * 0.36, hr * 0.22, (s * hr * 1.08, 0, 0), m, coll, rot=(0, math.pi / 2, 0)))
            out.append(P.cyl_obj(name + "_led", hr * 0.2, hr * 0.2, hr * 0.05, (s * hr * 1.21, 0, 0), n, coll, rot=(0, math.pi / 2, 0)))
        out.append(P.tube_curve(name + "_micro", [(-hr * 1.05, -hr * 0.2, -hr * 0.25), (-hr * 0.85, -hr * 0.95, -hr * 0.6), (-hr * 0.42, -hr * 1.2, -hr * 0.62)], hr * 0.035, m, coll))
        return out
    return fai


def folla(posti, umore="angry", seme=1, k=1.0, giro=0, mani=None):
    """Persone qualunque, tutte diverse."""
    r = random.Random(seme)
    for i, (x, y) in enumerate(posti):
        donna = r.random() < 0.45
        s = {"corpo": "donna" if donna else "uomo", "skin": r.choice(("#f0bf9b", "#d99a6c", "#8a5638", "#f6d0b0")), "hair": r.choice(("#2a1a12", "#6b3f22", "#c98d3e", "#9a9a9a", "#1c1c22")),
             "hair_style": r.choice(("bob", "long", "bun")) if donna else r.choice(("short", "riga", "ricci", "spiky")), "top": r.choice(("#d8574a", "#3f73c8", "#f2b134", "#4fae7b", "#7a5bb0", "#e07ba0")),
             "legs": r.choice(("#2d3f66", "#4a4f5c", "#6b5a44")), "width": r.uniform(.95, 1.15), "glasses": r.random() < .2}
        m = mani(i, r) if mani else None
        persona("folla%d_%d" % (seme, i), s, x, y, giro + r.uniform(-12, 12), umore if isinstance(umore, str) else umore[i % len(umore)], m, (r.uniform(-6, 6), r.uniform(-6, 6), r.uniform(-10, 10)), k=k)
