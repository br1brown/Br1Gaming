"""La vista da terra di /umarell: si sta sul marciapiede, a due passi dall'umarell, con lo spigolo del palazzo davanti.

La camera è orizzontale (le verticali restano verticali) e l'origine dell'immagine è il punto dell'orizzonte in mezzo.
La stessa formula sta in `proietta` di umarell.scene.ts, con le stesse tre misure: se cambiano là, cambiano qui."""
import math

import bpy
from mathutils import Vector

import comune

OCCHIO, DISTANZA, FUOCO = 46, 440, 640       # altezza dell'occhio, distanza dal centro del palazzo, px per unità a distanza 1
R2 = math.sqrt(2)


def profondo(wx, wy):
    return DISTANZA - (wx + wy) / R2


def proietta(wx, wy, h):
    k = FUOCO / profondo(wx, wy)
    return (wx - wy) / R2 * k, (OCCHIO - h) * k


def vista_da_terra():
    cam = bpy.context.scene.camera
    cam.location = (DISTANZA / R2, -DISTANZA / R2, OCCHIO)
    cam.rotation_euler = Vector((1, -1, 0)).to_track_quat("Z", "Y").to_euler()
    cam.data.type, cam.data.sensor_width, cam.data.clip_start = "PERSP", 36, 5


def scatta(nome, x0, x1, y0, y1, res):
    """Il riquadro fra x0..x1 e y0..y1 (px di gioco dall'orizzonte, y in giù)."""
    comune.scatta(nome, x1 - x0, y1 - y0, -x0, -y0, 1, res, fuoco=FUOCO)


def foto(nome, g, res, *altri):
    """Un pezzo al suo posto, col riquadro preso dalla sua sagoma."""
    if not comune.richiesto(nome):
        return
    bpy.context.view_layer.update()
    p = [proietta(q.x, -q.y, q.z) for o in g.coll.objects if o.type == "MESH" and o.visible_camera and not o.is_holdout
         for q in (o.matrix_world @ v.co for v in o.data.vertices)]
    comune.solo(g, *altri)
    scatta(nome, math.floor(min(q[0] for q in p)) - 4, math.ceil(max(q[0] for q in p)) + 4,
           math.floor(min(q[1] for q in p)) - 4, math.ceil(max(q[1] for q in p)) + 4, res)
