"""Le copertine dei due giochi: lo stesso plastico di /umarell e /burocrazia, visto da terra in prospettiva.
blender -b -P copertine_giochi.py -- <cartella> [umarell] [burocrazia]

Esce la scena su fondo trasparente (`copertina.<gioco>.png`); cielo e scritte li mette `copertine/componi.mjs`."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comune  # noqa: E402

COSA = list(comune.SOLO) or ["umarell", "burocrazia"]
comune.SOLO[:] = ["luci.nessuna"]                 # gli altri script qui prestano i modelli, non scattano
SC = comune.scena(campioni=96, sole=3.0, cielo=0.75, dir_sole=(-0.7, -0.75, 1.0))
comune.scena = lambda *a, **k: SC                 # una scena sola per tutti
import personaggi as P  # noqa: E402

FATTI = {}
_make = P.make_character


def _cattura(nome, spec, coll=None):
    FATTI[nome] = _make(nome, spec, coll)
    return FATTI[nome]


P.make_character = _cattura
import burocrazia_palazzi as case  # noqa: E402
import burocrazia_strada as strada  # noqa: E402
import umarell_cantiere as cant  # noqa: E402
from iso import *  # noqa: E402,F403

V = Vector


def stampo(g):
    SC.collection.children.unlink(g.coll)
    return g.coll


def copia(g, coll, x, y, z=0.0, giro=0.0, k=1.0):
    o = bpy.data.objects.new("copia", None)
    o.instance_type, o.instance_collection = "COLLECTION", coll
    o.location, o.scale, o.rotation_euler = (x, -y, z), (k, k, k), (0, 0, giro)
    g.coll.objects.link(o)
    return o


def camera(da, verso, focale):
    c = SC.camera
    c.data.type, c.data.lens = "PERSP", focale
    c.data.shift_x = c.data.shift_y = 0
    c.location = da
    c.rotation_euler = (V(verso) - V(da)).to_track_quat("-Z", "Y").to_euler()


def scatto(nome, w=1200, h=630, k=1.5):
    SC.render.resolution_x, SC.render.resolution_y = round(w * k), round(h * k)
    SC.render.filepath = os.path.join(USCITA, nome + ".png")
    bpy.ops.render.render(write_still=True)


def accendi(nome, si=True, mai=()):
    for o in bpy.data.objects:
        if o.name.startswith(nome):
            o.hide_render = not si or any(q in o.name for q in mai)


def in_scena(ch, x, y, z, giro, k):
    """Il personaggio nel plastico: è modellato in metri, qui un metro vale una quindicina di unità."""
    ch["rig"].location, ch["rig"].scale, ch["rig"].rotation_euler = (x, -y, z), (k, k, k), (0, 0, giro)


def umarell():
    import umarell_citta as citta
    import umarell_persone  # noqa: F401
    accendi("operaio", False)
    accendi("umarell", True, ("_ciglio", "_dito"))
    for g in (citta.suolo, citta.cose, citta.citta):
        g.perno.rotation_euler = (0, 0, 0)
    for o, x, y, *_ in citta.CASE:
        o.hide_render = y > 150
    g = Gruppo("palazzo")
    cant.piano()
    pezzi = {n: stampo_nome(n) for n in ("piano", "ferri")}
    n = 3
    for i in range(n):
        copia(g, pezzi["piano"], 0, 0, i * cant.PIANO)
    copia(g, pezzi["ferri"], 0, 0, n * cant.PIANO)
    muri = {}
    for lato in "sd":
        for tipo in ("pieno", "finestra", "balcone", "porta"):
            nome = "m.%s.%s" % (lato, tipo)
            cant.pannello(nome, lato, tipo, len(muri) + 3)
            for o in bpy.data.collections[nome].objects:
                o.hide_render = o.is_holdout
            muri[lato + tipo] = stampo_nome(nome)
    for p, file in enumerate((("finestra", "porta", "finestra"), ("balcone", "pieno", "balcone"), ("pieno", None, None))):
        for k, tipo in enumerate(file):
            if tipo:
                copia(g, muri["s" + tipo], -50 + k * 50, 78, p * cant.PIANO)
                copia(g, muri["d" + (tipo if tipo != "porta" else "pieno")], 78, 50 - k * 50, p * cant.PIANO)
    cant.gru()
    gru, bozz, banc = (stampo_nome(q) for q in ("gru", "bozzello", "bancale"))
    tx, ty, z = -118, -70, cant.BRACCIO_Z - 80
    copia(g, gru, tx, ty, -80)
    gi, sc_ = cant.GIALLO, cant.GIALLO_SC
    b(g, tx - 9, tx + 9, ty - 9, ty + 9, z - 10, z + 14, gi, 1.5)
    for y in (ty - 5, ty + 5):
        t(g, (tx - 90, y, z + 14), (tx + 330, y, z + 14), 1.6, gi)
    t(g, (tx - 5, ty, z + 25), (tx + 330, ty, z + 25), 1.6, gi)
    for i in range(27):
        x = tx + i * 12
        for y in (ty - 5, ty + 5):
            t(g, (x, y, z + 14), (x + 6, ty, z + 25), 0.8, sc_, lati=8)
            t(g, (x + 6, ty, z + 25), (x + 12, y, z + 14), 0.8, sc_, lati=8)
    t(g, (tx, ty, z + 14), (tx, ty, z + 62), 2.4, gi, 0.8)
    for x in (tx + 210, tx - 84):
        t(g, (tx, ty, z + 60), (x, ty, z + 24), 0.6, cant.NERO, lati=6)
    b(g, tx - 92, tx - 66, ty - 9, ty + 9, z - 8, z + 14, cant.CEMENTO_SC, 1)
    bx, bz = tx + 196, 158
    for d in (-3, 3):
        t(g, (bx + d, ty, bz + 48), (bx + d, ty, z + 14), 0.5, cant.NERO, lati=6)
    copia(g, bozz, bx, ty, bz + 48)
    for dx in (-13, 13):
        for dy in (-12, 12):
            t(g, (bx, ty, bz + 36), (bx + dx, ty + dy, bz + 2), 0.4, cant.NERO, lati=6)
    copia(g, banc, bx, ty, bz, 0.3)
    solo(g, citta.suolo, citta.cose, citta.citta)
    for o in citta.cose.coll.objects:             # lampione e panchina gli finirebbero in testa
        if o.type == "MESH" and o.data.vertices and all(q.co.y < -165 and q.co.x < 60 for q in o.data.vertices):
            o.hide_render = True
    for o in citta.suolo.coll.objects:            # il blocco che nel gioco fa solo ombra: qui il palazzo c'è davvero
        o.hide_render = o.hide_render or not o.visible_camera
    # lui: in primo piano, mani dietro la schiena, girato verso il cantiere quel tanto che si vedano baffi e occhiali
    ch = FATTI["umarell"]
    J = ch["J"]
    P.pose(ch, hands=umarell_persone.polsi(ch), feet={"L": J["ank.L"] + V((0.03, -0.02, 0)), "R": J["ank.R"] + V((-0.03, 0.05, 0))},
           hips=V((0, 0, 0)), spine=0.05, head=(-0.2, 0, -0.12), mood="smug", elbows=umarell_persone.GOMITI)
    in_scena(ch, -47, 236, 9, math.radians(80), 29)
    camera((-10, -330, 34), (-10, 0, 34), 23)
    SC.camera.data.shift_x, SC.camera.data.shift_y = 0.06, 0.19
    bpy.context.view_layer.update()
    scatto("copertina.umarell")


def stampo_nome(nome):
    c = bpy.data.collections[nome]
    SC.collection.children.unlink(c)
    c.hide_render = False
    return c


def burocrazia():
    import burocrazia_persone  # noqa: F401
    ASFALTO, MARCIA, LINEA = mat("#6b7280", 0.95, grana=0.03), mat("#d6d0c4", 0.95), mat("#f1efe8", 0.8)
    g = Gruppo("via")
    rnd = random.Random(4)
    b(g, -900, 900, -1600, 300, -4, 0, ASFALTO)
    for s in (-1, 1):
        x0, x1 = sorted((s * 74, s * 900))
        b(g, x0, x1, -1600, 300, 0, 3, MARCIA, 0.6)
    b(g, -900, 900, -1600, -560, 0, 3, MARCIA, 0.6)
    for x in (-24, 24):
        for i in range(24):
            b(g, x - 1.3, x + 1.3, 200 - i * 34, 218 - i * 34, 0, 0.3, LINEA)
    for i in range(8):                                    # strisce davanti all'ufficio
        b(g, -66 + i * 17, -57 + i * 17, -545, -505, 0, 0.35, LINEA)
    # la sede: in fondo alla via, col colore dello sportello acceso
    strada.TINTA = mat("#e0342b", 0.6)
    sede = stampo(strada.ufficio())
    copia(g, sede, 0, -640, 3, 0.0, 2.7).rotation_euler = (0, 0, 0)
    pal = {n: (stampo(case.palazzo(n)), case.PALAZZI[n][0]) for n in case.PALAZZI}
    for s, ordine in ((-1, "ghebacfe"), (1, "cbagfehb")):
        y = 60
        for n in ordine:
            c, m = pal[n]
            k = 1.35
            # le facciate dei modelli sono due, verso -y e +x di Blender: a destra si girano di un quarto
            copia(g, c, s * (74 + 26 + m * k), y - m * k, 3, 0 if s < 0 else -math.pi / 2, k)
            y -= 2 * m * k + 5
    alberi = []
    for i in range(3):
        a = Gruppo("alb%d" % i)
        strada.albero(a, ("tondo", "cono", "tondo")[i], i + 1)
        alberi.append(stampo(a))
    for i in range(9):
        for s in (-1, 1):
            copia(g, alberi[(i + (s > 0)) % 3], s * 86, 0 - i * 66, 3, i, 1.0)
    # il traffico: auto vere del gioco, a passo d'uomo su tre corsie
    colori = ["#f2b21c", "#2f7fc1", "#e8564a", "#f4f1e8", "#2f9e78", "#7a5bc0", "#ef8a3a", "#5cb8d6"]
    forme = [strada.berlina, strada.utilitaria, strada.monovolume, strada.sportiva, strada.camion]
    modelli = {}

    def auto(f, c, x, y, su):
        if (f, c) not in modelli:
            strada.TINTA = mat(c, 0.45)
            a = Gruppo("auto")
            f(a)
            modelli[f, c] = stampo(a)
        copia(g, modelli[f, c], x, y, 0, (math.pi / 2 if su else -math.pi / 2) + rnd.uniform(-0.03, 0.03))
    auto(strada.berlina, "#f2b21c", -2, 40, True)          # quella sotto i suoi piedi
    auto(strada.monovolume, "#2f7fc1", -49, 0, True)
    auto(strada.utilitaria, "#e8564a", 49, 14, True)
    auto(strada.camion, "#2f9e78", 49, -66, True)
    for i in range(1, 9):
        for j, x in enumerate((-49, 0, 49)):
            if (i, j) in ((1, 2),):
                continue
            auto(forme[rnd.choice((0, 1, 2, 3, 0, 1, 4))], rnd.choice(colori), x + rnd.uniform(-3, 3), -20 - i * 56 + rnd.uniform(-6, 6), True)
    # lui: a mezz'aria sopra le auto, faldone in spalla e fogli che volano
    ch = FATTI["impiegato"]
    J = ch["J"]
    accendi("impiegato", True)
    P.pose(ch, hands={"L": V((0.62, -0.18, J["sh.L"].z + 0.30)), "R": V((-0.55, -0.22, J["sh.R"].z + 0.42))},
           feet={"L": J["ank.L"] + V((0.06, -0.52, 0.42)), "R": J["ank.R"] + V((-0.04, 0.42, 0.30))},
           hips=V((0, 0, 0.0)), spine=0.18, head=(-0.12, 0, -0.1), mood="open")
    in_scena(ch, -14, 66, 27, math.radians(24), 19)
    foglio, riga, timbro = mat("#fdfbf4", 0.85), mat("#9aa3ad", 0.8), mat("#d8342c", 0.6)
    for i, (x, y, z, r, k) in enumerate(((22, 40, 58, 0.5, 1.0), (40, 10, 72, 1.3, 1.1), (-44, 40, 66, 2.2, 0.9), (12, 0, 84, 2.9, 1.0),
                                         (60, 34, 46, 4.0, 0.9), (-30, -10, 90, 5.2, 1.1), (34, -40, 96, 0.9, 1.2))):
        f = Gruppo("foglio%d" % i)
        b(f, -5, 5, -7, 7, -0.12, 0.12, foglio)
        for j in range(5):
            b(f, -3.6, 3.6 - (j % 2) * 1.6, -5 + j * 1.6, -4.5 + j * 1.6, 0.12, 0.2, riga)
        b(f, 0.6, 4, 3.4, 5.8, 0.12, 0.22, timbro)
        o = copia(g, stampo(f), x, y, z, 0, k)
        o.rotation_euler = (1.15 + 0.5 * math.sin(r * 3), 0.5 * math.cos(r * 2), r * 0.35 - 0.6)
    solo(g)
    camera((-26, -150, 26), (14, 60, 50), 24)
    SC.camera.data.shift_x = 0.13
    bpy.context.view_layer.update()
    scatto("copertina.burocrazia")


for cosa in COSA:
    globals()[cosa]()
