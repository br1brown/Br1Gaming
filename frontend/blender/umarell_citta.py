"""La città attorno al cantiere di /umarell, vista da terra. blender -b -P umarell_citta.py -- <cartella> [prefissi]

Quattro immagini, tutte con l'origine sull'orizzonte (terra.py):
  citta   strade, isolati e vicini fino in fondo; il cielo resta trasparente, lo colora il gioco
  luci    le sole finestre accese dei vicini, che il gioco posa sulla città verso sera
  sito    il cantiere e il marciapiede dove sta l'umarell, più nitidi
  fronte  solo ciò che nel cantiere sta davanti al palazzo: la scena lo disegna sopra
I palazzi dei vicini hanno le facciate su due lati soli: ognuno si gira per mostrarle a chi guarda."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import comune  # noqa: E402

comune.SOLO[:] = [s for s in comune.SOLO if s in ("citta", "luci", "sito", "fronte")] or ["citta", "luci", "sito", "fronte"]
import umarell_cantiere as cantiere  # noqa: E402  (prepara lui la scena)
import burocrazia_palazzi as case  # noqa: E402
import terra  # noqa: E402
from iso import *  # noqa: E402,F403

terra.vista_da_terra()
SCENA = bpy.context.scene
ASFALTO, MARCIA, LINEA = mat("#6b7280", 0.95, grana=0.03), mat("#d6d0c4", 0.95), mat("#f1efe8", 0.8)
PRATO, PIAZZA, ACQUA = mat("#86bb5c", 1.0, grana=0.04), mat("#cdbfa6", 0.95, grana=0.04), mat("#6fb8dc", 0.15)
MEZZO, CENTRO = 279, (0, 0)          # mezzeria della strada attorno al cantiere
# strade che partono dal cantiere (gradi) e distanza a cui incontrano il secondo giro: niente squadre
RAGGI = [(6, 640), (57, 760), (101, 620), (146, 700), (188, 610), (231, 720), (279, 600), (322, 760)]
rnd = random.Random(21)


def stampo(g):
    """Il gruppo esce dalla scena: si vedono solo le sue copie."""
    SCENA.collection.children.unlink(g.coll)
    return g.coll


def copia(g, coll, x, y, giro=0.0, k=1.0):
    o = bpy.data.objects.new("copia", None)
    o.instance_type, o.instance_collection = "COLLECTION", coll
    o.location, o.scale, o.rotation_euler = (x, -y, 0), (k, k, k), (0, 0, giro)
    g.coll.objects.link(o)
    o.parent = g.perno
    return o


def rientra(poly, d):
    """Il poligono (in giro, wx/wy) stretto di `d` su ogni lato."""
    n, out = len(poly), []
    area = sum(poly[i - 1][0] * poly[i][1] - poly[i][0] * poly[i - 1][1] for i in range(n))
    s = 1 if area > 0 else -1
    rette = []
    for i in range(n):
        (x0, y0), (x1, y1) = poly[i], poly[(i + 1) % n]
        L = math.hypot(x1 - x0, y1 - y0)
        nx_, ny_ = -(y1 - y0) / L * s, (x1 - x0) / L * s
        rette.append((nx_, ny_, nx_ * x0 + ny_ * y0 + d))
    for i in range(n):
        a, c = rette[i - 1], rette[i]
        det = a[0] * c[1] - a[1] * c[0]
        out.append(((a[2] * c[1] - a[1] * c[2]) / det, (a[0] * c[2] - a[2] * c[0]) / det) if abs(det) > 0.05 else poly[i])
    return out


def bordo(p, poly):
    """Distanza dal contorno, negativa fuori, e verso del punto più vicino."""
    dentro, best = False, (1e9, 1, 0)
    for i in range(len(poly)):
        (x0, y0), (x1, y1) = poly[i - 1], poly[i]
        if (y0 > p[1]) != (y1 > p[1]) and p[0] < (x1 - x0) * (p[1] - y0) / (y1 - y0) + x0:
            dentro = not dentro
        L2 = (x1 - x0) ** 2 + (y1 - y0) ** 2
        u = max(0, min(1, ((p[0] - x0) * (x1 - x0) + (p[1] - y0) * (y1 - y0)) / L2))
        dx, dy = p[0] - x0 - u * (x1 - x0), p[1] - y0 - u * (y1 - y0)
        d = math.hypot(dx, dy)
        if d < best[0]:
            best = (d, dx / max(d, 1e-6), dy / max(d, 1e-6))
    return best if dentro else (-best[0], 1, 0)


def sul_quadrato(gradi):
    c, s = math.cos(math.radians(gradi)), math.sin(math.radians(gradi))
    k = MEZZO / max(abs(c), abs(s))
    return CENTRO[0] + c * k, CENTRO[1] + s * k


def sul_raggio(gradi, r):
    return CENTRO[0] + math.cos(math.radians(gradi)) * r, CENTRO[1] + math.sin(math.radians(gradi)) * r


def solaio(g, poly, z0, z1, m):
    g.sagoma([(x, -y, z0) for x, y in poly], (0, 0, z1 - z0), m)


def tratteggio(g, a, c):
    L = math.hypot(c[0] - a[0], c[1] - a[1])
    ux, uy = (c[0] - a[0]) / L, (c[1] - a[1]) / L
    s = 50
    while s < L - 50:
        p, q = (a[0] + ux * s, a[1] + uy * s), (a[0] + ux * min(s + 20, L - 40), a[1] + uy * min(s + 20, L - 40))
        n = (-uy * 1.5, ux * 1.5)
        solaio(g, [(p[0] + n[0], p[1] + n[1]), (q[0] + n[0], q[1] + n[1]), (q[0] - n[0], q[1] - n[1]), (p[0] - n[0], p[1] - n[1])], -3.4, -3.0, LINEA)
        s += 40


# ── le copie ──
PAL = {}
for nome in case.PALAZZI:
    PAL[nome] = (stampo(case.palazzo(nome)), case.PALAZZI[nome][0], case.PALAZZI[nome][1] / case.K)
ALBERI = []
for i in range(3):
    g = Gruppo("albero")
    cantiere.albero(g, 0, 0, 1.0, 20 + i * 5)
    ALBERI.append(stampo(g))

# ── suolo, isolati, vicini ──
suolo, cose = cantiere.sito()
citta = Gruppo("citta")
solaio(citta, [(-1500, -1500), (1500, -1500), (1500, 1500), (-1500, 1500)], -6, -3.6, ASFALTO)
vicini, verde = [], []
isolati = []
for i, (a0, r0) in enumerate(RAGGI):
    a1, r1 = RAGGI[(i + 1) % len(RAGGI)]
    if a1 < a0:
        a1 += 360
    spigolo = [sul_quadrato(c) for c in (45, 135, 225, 315, 405) if a0 < c < a1]
    dentro = [sul_quadrato(a0)] + spigolo + [sul_quadrato(a1)]
    am, rm = (a0 + a1) / 2, (r0 + r1) / 2 * 1.05
    isolati.append((1, dentro + [sul_raggio(a1, r1), sul_raggio(am, rm), sul_raggio(a0, r0)]))
    isolati.append((2, [sul_raggio(a0, r0), sul_raggio(am, rm), sul_raggio(am, 1500), sul_raggio(a0, 1450)]))
    isolati.append((2, [sul_raggio(am, rm), sul_raggio(a1, r1), sul_raggio(a1, 1450), sul_raggio(am, 1500)]))
    tratteggio(citta, sul_quadrato(a0), sul_raggio(a0, r0))
    tratteggio(citta, sul_raggio(a0, r0), sul_raggio(am, rm))
    tratteggio(citta, sul_raggio(am, rm), sul_raggio(a1, r1))
    for v in (a0, am):
        tratteggio(citta, sul_raggio(v, (r0 if v == a0 else rm)), sul_raggio(v, 1450))
ang = [sul_quadrato(c) for c in (45, 135, 225, 315)]
for i in range(4):
    tratteggio(citta, ang[i - 1], ang[i])

for k, (giro, poly) in enumerate(isolati):
    est, inn = rientra(poly, 46), rientra(poly, 62)
    solaio(citta, est, -4, -0.6, MARCIA)
    parco = k in (3, 13, 18)
    solaio(citta, inn, -1, 0.0, PIAZZA if k == 9 else PRATO)
    phi = math.atan2(poly[1][1] - poly[0][1], poly[1][0] - poly[0][0]) + rnd.uniform(-0.12, 0.12)
    c, s = math.cos(phi), math.sin(phi)
    x0, x1, y0, y1 = min(p[0] for p in inn), max(p[0] for p in inn), min(p[1] for p in inn), max(p[1] for p in inn)
    posti, passo = [], 22
    for ix in range(int((x1 - x0) / passo) + 1):
        for iy in range(int((y1 - y0) / passo) + 1):
            p = (x0 + ix * passo, y0 + iy * passo)
            d, nx_, ny_ = bordo(p, inn)
            if d > 12 and math.hypot(p[0], p[1]) < 1350:
                posti.append([p[0], p[1], (d - 3) / (abs(nx_ * c + ny_ * s) + abs(-nx_ * s + ny_ * c))])
    if parco:
        q = max(posti, key=lambda p: p[2])
        if q[2] > 60:
            citta.tubo((q[0], -q[1], 0.1), (q[0], -q[1], 0.6), q[2] * 0.72, ACQUA, lati=48)
        for p in posti:
            if rnd.random() < 0.18 and math.hypot(p[0] - q[0], p[1] - q[1]) > q[2]:
                verde.append((p[0], p[1], rnd.uniform(0.9, 1.4)))
        continue
    while True:
        tetto_ = rnd.uniform(52, 78)
        q = max(posti, key=lambda p: (min(p[2], tetto_), -p[2]), default=None)
        if not q or q[2] < 40:
            break
        h = min(q[2], tetto_)
        x, y = q[0], q[1]
        if rnd.random() < 0.12:
            verde += [(x + rnd.uniform(-30, 30), y + rnd.uniform(-30, 30), rnd.uniform(0.9, 1.4)) for _ in range(3)]
        else:
            vicini.append((x, y, h, phi, rnd.choice("bcdefh" if giro == 1 else "abcegh"), giro))
        for p in posti:
            dx, dy = p[0] - x, p[1] - y
            p[2] = min(p[2], max(abs(dx * c + dy * s), abs(-dx * s + dy * c)) - h - 6)
    for p in posti:
        if p[2] > 14 and rnd.random() < 0.35:
            verde.append((p[0], p[1], rnd.uniform(0.7, 1.1)))
for x, y, z in verde:
    copia(citta, rnd.choice(ALBERI), x, y, rnd.uniform(0, 6), z)
CASE = [(copia(citta, PAL[n][0], x, y, 0, h / PAL[n][1]), x, y, h, phi, n) for x, y, h, phi, n, _ in vicini]
print("vicini", len(CASE), "alberi", len(verde))



# il marciapiede si allarga in una piazzetta: è lì che si sta a guardare
piazza = Gruppo("piazza")
las = [mat(c, 0.95) for c in ("#d3cfc6", "#cbc7bd", "#dad6cd", "#d6d0c4")]
for i in range(-6, 16):
    for j in range(-6, 16):
        x, y = 208 + i * 24, 208 + j * 24
        if x > 40 and y > 40 and (x >= 208 or y >= 208) and x + y < 560:
            b(piazza, x + 0.5, x + 23.5, y + 0.5, y + 23.5, -2, 0, rnd.choice(las), 0.5)
b(piazza, 40, 420, 208, 420, -4, -0.5, mat("#b3aea3", 0.95))
b(piazza, 208, 420, 40, 208, -4, -0.5, mat("#b3aea3", 0.95))


def verso(x, y, phi):
    """Rotazione (a schermo) che porta le due facciate dalla parte di chi guarda."""
    cx = cy = terra.DISTANZA / terra.R2
    a = math.atan2(cy - y, cx - x)
    return phi + math.floor((a - phi) / (math.pi / 2)) * math.pi / 2


def ingombra(x, y, mezzo):
    """Sta in mezzo fra chi guarda e il cantiere, o addosso alla camera."""
    d, lato = terra.profondo(x, y), abs(x - y) / terra.R2
    return d < 60 + mezzo or ((x + y) / terra.R2 > -120 and lato - mezzo < 0.52 * d)


for o, x, y, h, phi, n in CASE:
    o.rotation_euler = (0, 0, -verso(x, y, phi))
    o.hide_render = ingombra(x, y, h * 1.4)
for o in citta.coll.objects:
    if o.type == "EMPTY" and o is not citta.perno and not any(o is c[0] for c in CASE):
        o.hide_render = ingombra(o.location.x, -o.location.y, 25)


def copre(o):
    """Vero se nasconde le campate del piano terra: si prolunga la vista fino alla facciata e si guarda a che altezza arriva."""
    c = Vector((terra.DISTANZA / terra.R2, terra.DISTANZA / terra.R2, terra.OCCHIO))
    for v in o.data.vertices:
        p = Vector((v.co.x, -v.co.y, v.co.z))
        for asse in (0, 1):
            d = p - c
            if p[asse] <= 79 or d[asse] >= 0:
                continue
            q = c + d * ((78 - c[asse]) / d[asse])
            if -82 < q[1 - asse] < 82 and q.z > 15:
                return True
    return False


# gli alberi davanti al palazzo: via interi, aiuola compresa
def centro(o):
    p = [q.co for q in o.data.vertices]
    return (min(q.x for q in p) + max(q.x for q in p)) / 2, -(min(q.y for q in p) + max(q.y for q in p)) / 2


for x, y in ((182, 50), (182, 130), (132, 182)):
    for o in list(cose.coll.objects) + list(suolo.coll.objects):
        if o.type == "MESH" and max(abs(centro(o)[0] - x), abs(centro(o)[1] - y)) < 20 and (o.name in cose.coll.objects or max(q.co.z for q in o.data.vertices) > 0.5):
            o.hide_render = True
davanti = []
for o in cose.coll.objects:
    if o.type != "MESH":
        continue
    cx, cy = centro(o)
    scavo = math.hypot(cx - cantiere.SCAVO[0], cy - cantiere.SCAVO[1]) < 48 and max(abs(cx), abs(cy)) < 149
    o.hide_render = o.hide_render or copre(o) or scavo
    if max(cx, cy) > 80 and min(cx, cy) > -130 and not o.hide_render:
        davanti.append(o)

solo(suolo, cose, citta, piazza)
terra.scatta("citta", -1000, 1000, -420, 580, 0.95)
case.solo_luci(True)
terra.scatta("luci", -1000, 1000, -420, 200, 0.5)
case.solo_luci(False)
solo(suolo, cose, piazza)
terra.scatta("sito", -480, 480, -190, 500, 1.9)
for o in cose.coll.objects:
    if o.type == "MESH" and o not in davanti:
        o.hide_render = True
solo(cose)
terra.scatta("fronte", -480, 480, -190, 200, 1.9)
