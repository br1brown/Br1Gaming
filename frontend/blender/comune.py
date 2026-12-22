"""Attrezzi comuni ai generatori di sprite (girano dentro Blender in background, vedi README.md).

Ogni sprite è uno "scatto": un'immagine trasparente in cui l'origine del mondo cade su un pixel noto.
Il ritaglio dei bordi vuoti e il foglio unico li fa dopo `atlante.py`, che da quel pixel ricava l'anchor."""
import json
import math
import os
import sys

import bmesh
import bpy
from mathutils import Matrix, Vector

# La fabbrica dei personaggi (maglia, scheletro, volti) sta nel kit delle storie animate, fuori dal repo.
KIT = os.environ.get("KIT_BLENDER", os.path.expanduser("~/.claude/skills/storie-animate/templates/blender"))
sys.path.insert(0, KIT)

USCITA = sys.argv[sys.argv.index("--") + 1]
SOLO = sys.argv[sys.argv.index("--") + 2:]      # prefissi dei nomi da rifare; vuoto = tutto
os.makedirs(USCITA, exist_ok=True)


def lineare(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c)


def scena(campioni=48, sole=3.2, cielo=0.75, dir_sole=(-0.5, -0.9, 1.1), colore_cielo="#dfeaf7"):
    """Scena vuota, fondo trasparente, un sole e un cielo morbido. Colori "Standard": quelli scritti qui escono uguali."""
    bpy.ops.wm.read_factory_settings(use_empty=True)
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    pref = bpy.context.preferences.addons["cycles"].preferences
    for tipo in ("OPTIX", "CUDA"):
        try:
            pref.compute_device_type = tipo
            pref.get_devices()
            for d in pref.devices:
                d.use = d.type == tipo
            if any(d.use for d in pref.devices):
                sc.cycles.device = "GPU"
                break
        except TypeError:
            continue
    sc.cycles.samples = campioni
    sc.cycles.use_denoising = True
    sc.cycles.max_bounces = 4
    sc.render.use_persistent_data = True
    sc.render.film_transparent = True
    sc.render.image_settings.file_format = "PNG"
    sc.render.image_settings.color_mode = "RGBA"
    sc.view_settings.view_transform = "Standard"
    w = bpy.data.worlds.new("cielo")
    w.use_nodes = True
    w.node_tree.nodes["Background"].inputs[0].default_value = (*lineare(colore_cielo), 1)
    w.node_tree.nodes["Background"].inputs[1].default_value = cielo
    sc.world = w
    l = bpy.data.lights.new("sole", "SUN")
    l.energy = sole
    l.angle = 0.12
    l.color = (1.0, 0.95, 0.86)
    o = bpy.data.objects.new("sole", l)
    o.rotation_euler = Vector(dir_sole).to_track_quat("Z", "Y").to_euler()
    sc.collection.objects.link(o)
    cd = bpy.data.cameras.new("camera")
    cd.type = "ORTHO"
    cd.clip_end = 5000
    cam = bpy.data.objects.new("camera", cd)
    sc.collection.objects.link(cam)
    sc.camera = cam
    return sc


def inquadra(verso, distanza=500):
    """Camera ortografica che guarda l'origine arrivando da `verso`."""
    cam = bpy.context.scene.camera
    v = Vector(verso).normalized()
    cam.location = v * distanza
    cam.rotation_euler = v.to_track_quat("Z", "Y").to_euler()


SCATTI = {}


def richiesto(nome):
    return not SOLO or any(nome.startswith(s) for s in SOLO)


def scatta(nome, w, h, ox, oy, px_per_unita, res=1.0, extra=None, fuoco=None):
    """Immagine di w×h px di gioco con l'origine del mondo in (ox, oy); `res` = pixel veri per px di gioco.
    Con `fuoco` (px di gioco) la camera è prospettica e (ox, oy) è il centro dell'obiettivo."""
    if not richiesto(nome):
        return
    sc = bpy.context.scene
    W, H = round(w * res), round(h * res)
    M = max(W, H)
    sc.render.resolution_x, sc.render.resolution_y = W, H
    sc.render.resolution_percentage = 100
    c = sc.camera.data
    if fuoco:
        c.lens = fuoco * res * c.sensor_width / M
    else:
        c.ortho_scale = M / (px_per_unita * res)
    c.shift_x = (W / 2 - ox * res) / M
    c.shift_y = (oy * res - H / 2) / M
    sc.render.filepath = os.path.join(USCITA, nome + ".png")
    bpy.ops.render.render(write_still=True)
    SCATTI[nome] = {"ox": ox * res, "oy": oy * res, "res": res, **(extra or {})}
    with open(os.path.join(USCITA, nome + ".json"), "w") as f:
        json.dump(SCATTI[nome], f)


# ---------------------------------------------------------------- materiali e forme

_mat = {}


def mat(colore, ruvido=0.8, metallo=0.0, luce=0.0, grana=0.0):
    k = (colore, ruvido, metallo, luce, grana)
    if k in _mat:
        return _mat[k]
    m = bpy.data.materials.new("m_%d" % len(_mat))
    m.use_nodes = True
    nt = m.node_tree
    b = nt.nodes["Principled BSDF"]
    c = (*lineare(colore), 1)
    b.inputs["Base Color"].default_value = c
    b.inputs["Roughness"].default_value = ruvido
    b.inputs["Metallic"].default_value = metallo
    b.inputs["Specular IOR Level"].default_value = 0.3
    if luce:
        b.inputs["Emission Color"].default_value = c
        b.inputs["Emission Strength"].default_value = luce
    if grana:       # macchie leggere: cemento, terra, intonaco
        n = nt.nodes.new("ShaderNodeTexNoise")
        n.inputs["Scale"].default_value = grana
        n.inputs["Detail"].default_value = 6
        tc = nt.nodes.new("ShaderNodeTexCoord")
        nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
        r = nt.nodes.new("ShaderNodeValToRGB")
        r.color_ramp.elements[0].position = 0.35
        r.color_ramp.elements[1].position = 0.65
        r.color_ramp.elements[0].color = (*[x * 0.82 for x in c[:3]], 1)
        r.color_ramp.elements[1].color = (*[min(1, x * 1.1) for x in c[:3]], 1)
        nt.links.new(n.outputs["Fac"], r.inputs[0])
        nt.links.new(r.outputs[0], b.inputs["Base Color"])
    _mat[k] = m
    return m


class Gruppo:
    """Un insieme di pezzi che si accende, si spegne e si gira insieme."""

    def __init__(self, nome):
        self.coll = bpy.data.collections.new(nome)
        bpy.context.scene.collection.children.link(self.coll)
        self.perno = bpy.data.objects.new(nome, None)
        self.coll.objects.link(self.perno)

    def aggiungi(self, bm, m, smusso=0.0, liscio=False):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        me = bpy.data.meshes.new("p")
        bm.to_mesh(me)
        bm.free()
        me.materials.append(m)
        o = bpy.data.objects.new("p", me)
        self.coll.objects.link(o)
        o.parent = self.perno
        if liscio:
            for p in me.polygons:
                p.use_smooth = True
        if smusso:
            b = o.modifiers.new("smusso", "BEVEL")
            b.width = smusso
            b.segments = 2
            b.limit_method = "ANGLE"
        return o

    def scatola(self, x0, x1, y0, y1, z0, z1, m, smusso=0.0):
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1)
        bmesh.ops.scale(bm, vec=(abs(x1 - x0), abs(y1 - y0), abs(z1 - z0)), verts=bm.verts)
        bmesh.ops.translate(bm, vec=((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2), verts=bm.verts)
        return self.aggiungi(bm, m, smusso)

    def solido(self, facce_punti, m, smusso=0.0):
        """Poliedro convesso dai suoi vertici."""
        bm = bmesh.new()
        for p in facce_punti:
            bm.verts.new(p)
        bmesh.ops.convex_hull(bm, input=bm.verts)
        bmesh.ops.dissolve_limit(bm, angle_limit=0.01, verts=bm.verts, edges=bm.edges)
        return self.aggiungi(bm, m, smusso)

    def sagoma(self, punti, spinta, m, smusso=0.0):
        """Poligono (anche concavo) spinto lungo un vettore."""
        bm = bmesh.new()
        f = bm.faces.new([bm.verts.new(p) for p in punti])
        r = bmesh.ops.extrude_face_region(bm, geom=[f])
        bmesh.ops.translate(bm, vec=spinta, verts=[v for v in r["geom"] if isinstance(v, bmesh.types.BMVert)])
        return self.aggiungi(bm, m, smusso)

    def tubo(self, a, b, r, m, r2=None, lati=20):
        a, b = Vector(a), Vector(b)
        bm = bmesh.new()
        bmesh.ops.create_cone(bm, cap_ends=True, segments=lati, radius1=r, radius2=r if r2 is None else r2, depth=(b - a).length)
        q = (b - a).to_track_quat("Z", "Y").to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=Matrix.Translation((a + b) / 2) @ q, verts=bm.verts)
        o = self.aggiungi(bm, m, 0, True)
        e = o.modifiers.new("spigoli", "EDGE_SPLIT")
        e.split_angle = math.radians(40)
        return o

    def palla(self, c, r, m, scala=(1, 1, 1), grezza=0.0, seme=0):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=4 if not grezza else 3, radius=r)
        if grezza:
            from mathutils import noise
            for v in bm.verts:
                v.co *= 1 + grezza * noise.noise(v.co * (2.2 / r) + Vector((seme * 7.1, seme, 0)))
        bmesh.ops.scale(bm, vec=scala, verts=bm.verts)
        bmesh.ops.translate(bm, vec=c, verts=bm.verts)
        return self.aggiungi(bm, m, 0, True)

    def mostra(self, si=True):
        self.coll.hide_render = not si


def solo(*gruppi):
    """Accende questi gruppi e spegne ogni altro."""
    for c in bpy.context.scene.collection.children:
        c.hide_render = not any(c is g.coll for g in gruppi)


def contorno_cycles(P):
    """Il contorno a penna del kit è un guscio che Eevee nasconde da davanti; Cycles non lo sa fare, glielo si dice
    nel materiale: trasparente visto di fronte e per le ombre."""
    m = P.outline_mat()
    nt = m.node_tree
    em = next(n for n in nt.nodes if n.type == "EMISSION")
    usc = next(n for n in nt.nodes if n.type == "OUTPUT_MATERIAL")
    geo, luce = nt.nodes.new("ShaderNodeNewGeometry"), nt.nodes.new("ShaderNodeLightPath")
    mx = nt.nodes.new("ShaderNodeMath")
    mx.operation = "MAXIMUM"
    nt.links.new(geo.outputs["Backfacing"], mx.inputs[0])
    inv = nt.nodes.new("ShaderNodeMath")        # solo la camera lo vede: per la luce il guscio non esiste
    inv.operation = "SUBTRACT"
    inv.inputs[0].default_value = 1.0
    nt.links.new(luce.outputs["Is Camera Ray"], inv.inputs[1])
    nt.links.new(inv.outputs[0], mx.inputs[1])
    tr, mix = nt.nodes.new("ShaderNodeBsdfTransparent"), nt.nodes.new("ShaderNodeMixShader")
    nt.links.new(mx.outputs[0], mix.inputs[0])
    nt.links.new(em.outputs[0], mix.inputs[1])
    nt.links.new(tr.outputs[0], mix.inputs[2])
    nt.links.new(mix.outputs[0], usc.inputs[0])
