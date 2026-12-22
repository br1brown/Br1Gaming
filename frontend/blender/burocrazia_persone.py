"""L'impiegato di /burocrazia, visto dall'alto. blender -b -P burocrazia_persone.py -- <cartella> [prefissi]

`omino.cammina.<verso>.<0-7>`, `omino.fermo.<verso>`, `omino.sale.<verso>` (in piedi sul tetto dell'auto).
Il verso va da 0 a 7 a passi di 45 gradi: 0 = +wy (giù a sinistra), 2 = +wx (giù a destra), 4 = -wy, 6 = -wx."""
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comune import *  # noqa: E402,F403
import personaggi as P  # noqa: E402

V = Vector
scena(campioni=40, sole=2.6, cielo=0.95, dir_sole=(0.25, -1.0, 1.25))
contorno_cycles(P)


def cravatta(name, spec, c):
    J, rig, coll, w = c["J"], c["rig"], c["coll"], c["w"]
    uz = J["upchest"].z
    o = P.box_obj(name + "_cravatta", (0.075, 0.03, 0.30), (0, -0.135 * w, uz - 0.12), P.mat("cravatta", "#e0342b", 0.6), coll, rot=(-0.06, 0, 0))
    P.bone_child(o, rig, "chest")
    # zaino di pratiche: un faldone giallo legato sulla schiena, così si riconosce anche di spalle
    z = P.box_obj(name + "_faldone", (0.36, 0.17, 0.42), (0, 0.25 * w, uz - 0.12), P.mat("faldone", "#ffc629", 0.7), coll)
    P.add_outline(z, 0.012)
    f = P.box_obj(name + "_fogli", (0.31, 0.12, 0.46), (0, 0.25 * w, uz - 0.10), P.mat("fogli", "#ffffff", 0.8), coll)
    e = P.box_obj(name + "_etichetta", (0.17, 0.02, 0.13), (0, 0.34 * w, uz - 0.08), P.mat("fogli", "#ffffff", 0.8), coll)
    for o in (z, f, e):
        P.bone_child(o, rig, "chest")
    return [z, f, e]


ch = P.make_character("impiegato", {
    "age": "adult", "width": 1.18, "height": 0.86, "head": 1.45, "corpo": "uomo", "skin": "#f0b98d", "hair": "#4a2c1a",
    "hair_style": "short", "glasses": True, "top": "#f6f8fb", "legs": "#2d4a86", "shoes": "#2a2320", "corpo_extra": cravatta,
})
rig, J = ch["rig"], ch["J"]
inquadra((0, -1, math.tan(math.radians(30))), 20)
tau = math.tau


def foto(nome):
    bpy.context.view_layer.update()
    scatta(nome, 44, 52, 22, 44, 21, res=3.0)


def mani(a, larghe=0.0):
    z = J["wri.L"].z + 0.06
    return {"L": V((0.27 + larghe, 0.20 * a, z + 0.08 * abs(a))), "R": V((-0.27 - larghe, -0.20 * a, z + 0.08 * abs(a)))}


for v in range(8):
    # la camera sta di tre quarti: il verso 0 del mondo (+wy) scende a sinistra dello schermo
    rig.rotation_euler = (0, 0, math.radians(v * 45 - 45))
    n = "omino.fermo.%d" % v
    if richiesto(n):
        P.pose(ch, hands=mani(0), feet={"L": J["ank.L"], "R": J["ank.R"]}, hips=V((0, 0, 0)), spine=0.05, head=(0, 0, 0), mood="neutral")
        foto(n)
    n = "omino.sale.%d" % v
    if richiesto(n) and v % 2 == 0:
        # in equilibrio sul tetto: gambe larghe piegate, braccia aperte
        P.pose(ch, hands={"L": V((0.50, -0.06, J["sh.L"].z - 0.02)), "R": V((-0.50, -0.02, J["sh.R"].z + 0.10))},
               feet={"L": J["ank.L"] + V((0.10, -0.10, 0)), "R": J["ank.R"] + V((-0.10, 0.12, 0))}, hips=V((0, 0, -0.10)), spine=0.16, head=(-0.08, 0, 0), mood="joy")
        foto(n)
    for i in range(8):
        n = "omino.cammina.%d.%d" % (v, i)
        if not richiesto(n):
            continue
        a = tau * i / 8
        piedi = {}
        for lato, f in (("L", a), ("R", a + math.pi)):
            piedi[lato] = J["ank." + lato] + V((0, -0.24 * math.sin(f), 0.13 * max(0, math.cos(f))))
        P.pose(ch, hands=mani(math.sin(a)), feet=piedi, hips=V((0, -0.03, -0.035 + 0.03 * math.cos(2 * a))), spine=0.13, head=(-0.02, 0, 0), mood="neutral")
        foto(n)
