"""Il cantiere di /umarell, visto da terra (terra.py). blender -b -P umarell_cantiere.py -- <cartella> [prefissi]

Coordinate del mondo come in umarell.scene.ts: wx scende a destra, wy scende a sinistra, altezze in unità.
Il palazzo sta al centro: 3 campate per facciata, 5 piani, 6 tamponamenti a piano = i 30 mattoni del gioco.
Le misure qui sotto sono le stesse della scena: se cambiano là, cambiano qui."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iso import *  # noqa: E402,F403
import terra  # noqa: E402

PASSO, LATO, PIANO, SOLAIO = 50, 78, 46, 5       # campata, semilato del palazzo, altezza di piano, spessore solaio
LUCE, PIANI = PIANO - SOLAIO, 5
RES = 2.0

scena(campioni=64, sole=2.7, cielo=0.8, dir_sole=(0.25, -1.0, 1.25))
terra.vista_da_terra()

CEMENTO, CEMENTO_SC = mat("#c9ccd0", 0.9, grana=0.06), mat("#8d939b", 0.95, grana=0.06)
LEGNO, LEGNO_SC = mat("#cfa062", 0.9), mat("#8c6a3d", 0.9)
ACCIAIO, RUGGINE = mat("#a7b0ba", 0.35, 0.5), mat("#9a5030", 0.8)
GIALLO, GIALLO_SC = mat("#f7bb0c", 0.45), mat("#d69a00", 0.5)
NERO, GRIGIO = mat("#26282c", 0.7), mat("#5b6169", 0.6)
VETRO, ACCESO = mat("#6fa9cf", 0.12), mat("#ffcb62", 0.5, luce=1.1)
ARANCIO, ARANCIO_SC = mat("#f58c14", 0.4), mat("#c96a00", 0.5)
BIANCO, ROSSO, BLU = mat("#f5f3ee", 0.6), mat("#dc3a30", 0.5), mat("#2f76c4", 0.5)
MATTONI = [mat(c, 0.92) for c in ("#c8623a", "#b75431", "#d47349", "#ab4d2c", "#cc6a42")]
MALTA = mat("#dccdb2", 0.95)
TERRA, TERRA_SC = mat("#b98a5a", 1.0, grana=0.03), mat("#8f6540", 1.0, grana=0.05)
ERBA, FOGLIE, FOGLIE2 = mat("#7fb851", 1.0, grana=0.05), mat("#4f9a45", 0.95), mat("#6cb554", 0.95)


def quota(piano_):
    """Altezza del pavimento di un piano (floorH nella scena)."""
    return piano_ * PIANO + 1.6


def posa(g, x, y, h):
    g.perno.location = (x, -y, h)
    return g


def ombra_sola(o):
    """Non si vede, ma fa ombra."""
    o.visible_camera = False
    return o


def sagoma_vuota(o):
    """Fa ombra e buca l'immagine dove starebbe davanti: il pezzo vero lo disegna già un altro sprite."""
    o.is_holdout = True
    return o


# ── il cantiere: terra, transenne e tutto ciò che sta fermo. Attorno, la città: umarell_citta.py ──
A, REC = -150, 150        # linee delle transenne: il cortile è uguale sui quattro lati
BORDO = 58                # marciapiede oltre le transenne, su tutti e quattro i lati


def transenna(g, x, y, lungo_x, m):
    n = 37
    prof = [(7, 0), (7, 3), (3, 8), (2.4, 15), (-2.4, 15), (-3, 8), (-7, 3), (-7, 0)]
    if lungo_x:
        g.sagoma([(x + 0.5, -(y + d), z + 2) for d, z in prof], (n - 1, 0, 0), m, 0.7)
    else:
        g.sagoma([(x + d, -(y + 0.5), z + 2) for d, z in prof], (0, -(n - 1), 0), m, 0.7)


def albero(g, x, y, s, seme):
    t(g, (x, y, 0), (x, y, 26 * s), 2.6 * s, LEGNO_SC, r2=1.7 * s)
    for i, (dx, dy, z, r) in enumerate(((0, 0, 36, 15), (-9, 3, 30, 10), (8, -4, 31, 11), (2, 7, 42, 9))):
        g.palla((x + dx * s, -(y + dy * s), z * s), r * s, FOGLIE if i % 2 == 0 else FOGLIE2, (1, 1, 0.92), grezza=0.35, seme=seme + i)


def pallet(g, x, y, z=0.0, seme=2, telo=False):
    for d in (-11, 0, 11):
        b(g, x - 15, x + 15, y + d - 2, y + d + 2, z, z + 2.4, LEGNO_SC)
    for i in range(5):
        b(g, x - 15 + i * 6.3, x - 15 + i * 6.3 + 5, y - 14, y + 14, z + 2.4, z + 3.8, LEGNO, 0.3)
    rnd = random.Random(seme)
    for r in range(4):
        for i in range(3):
            for j in range(2):
                b(g, x - 13.5 + i * 9.1, x - 13.5 + i * 9.1 + 8.6, y - 13 + j * 13.2, y - 13 + j * 13.2 + 12.6,
                  z + 4 + r * 5, z + 8.6 + r * 5, rnd.choice(MATTONI), 0.6)


def sito():
    """Restituisce (suolo, cose): il suolo sta sempre sotto al palazzo, le cose alte possono finirci davanti."""
    g = Gruppo("suolo")
    rnd = random.Random(8)
    E0, E1 = A - BORDO, REC + BORDO
    b(g, E0, E1, E0, E1, -4, -0.6, mat("#e3ded3", 0.9), 1.2)
    las = [mat(c, 0.95) for c in ("#d3cfc6", "#cbc7bd", "#dad6cd")]
    n, q = 12, (E1 - E0) / 12
    for i in range(n):
        for w in range(2):
            u0, u1 = E0 + i * q + 0.5, E0 + (i + 1) * q - 0.5
            for v0 in (REC + 8 + w * 24, A - 8 - (w + 1) * 24):
                b(g, u0, u1, v0, v0 + 23, -2, 0, rnd.choice(las), 0.5)
                if u0 > A - 9 and u1 < REC + 9:
                    b(g, v0, v0 + 23, u0, u1, -2, 0, rnd.choice(las), 0.5)
    # terra del cantiere, coi solchi delle ruote
    b(g, A - 7, REC + 7, A - 7, REC + 7, -3, -0.1, TERRA, 0.5)
    for i in range(90):
        x, y = rnd.uniform(A + 6, REC), rnd.uniform(A + 6, REC)
        if max(abs(x), abs(y)) > LATO + 8:
            g.palla((x, -y, -0.4), rnd.uniform(0.8, 2.6), rnd.choice((TERRA, TERRA_SC, CEMENTO_SC)), (1, 1, 0.6), grezza=0.4, seme=i)
    for d in (0, 13):
        for i in range(30):
            b(g, -130 + d, -122 + d, -140 + i * 8, -136 + i * 8, -0.4, 0.15, TERRA_SC, 0.1)
    # platea del palazzo e la sua ombra
    b(g, -LATO - 5, LATO + 5, -LATO - 5, LATO + 5, -2, 1.0, CEMENTO_SC, 0.8)
    b(g, -LATO, LATO, -LATO, LATO, 0, 1.6, CEMENTO, 0.6)
    ombra_sola(b(g, -LATO, LATO, -LATO, LATO, LUCE, PIANO * 1.6, CEMENTO))      # dal soffitto in su: sotto deve entrare luce
    # transenne bianche e rosse tutto intorno
    suolo, g = g, Gruppo("cose")
    for i in range(8):
        x = A + i * 37.5
        for v in (REC, A):
            transenna(g, x, v, True, ROSSO if i % 2 == 0 else BIANCO)
            transenna(g, v, x, False, BIANCO if i % 2 == 0 else ROSSO)
    # scorte: bancali, sabbia, tubi, sacchi
    pallet(g, 98, 92, seme=1)
    pallet(g, 98, 60, seme=3)
    pallet(g, 98, 60, 24, seme=4)
    for i in range(8):
        g.palla((-20 + rnd.uniform(-15, 15), -(95 + rnd.uniform(-5, 4)), 1), 11, mat("#e6cd92", 1.0), (1.2, 0.8, 0.75), grezza=0.25, seme=i)
    for i, (dy, dz) in enumerate(((0, 0), (7, 0), (14, 0), (3.5, 6), (10.5, 6), (7, 12))):
        t(g, (92, -20 - dy, 4 + dz), (92 + 1, -20 - dy, 4 + dz), 3.4, GRIGIO)
        t(g, (92, -20 - dy, 4 + dz), (108, -20 - dy, 4 + dz), 3.4, BLU if i % 2 else GRIGIO)
    for i in range(5):
        b(g, 20 + (i % 3) * 12, 31 + (i % 3) * 12, 90, 104, (i // 3) * 5, 5 + (i // 3) * 5, MALTA, 1.8)
    # betoniera
    cx, cy = -58, 96
    for dx in (-9, 9):
        for dy in (-7, 7):
            t(g, (cx + dx, cy + dy, 0), (cx + dx * 0.4, cy, 15), 1.1, NERO)
    asse, c = Vector((0.75, -0.2, 0.8)).normalized(), Vector((cx, -cy, 19))
    g.tubo(c - asse * 9, c - asse * 2, 5, ARANCIO, 9.5, 28)
    g.tubo(c - asse * 2, c + asse * 3, 9.5, ARANCIO, lati=28)
    g.tubo(c + asse * 3, c + asse * 12, 9.5, ARANCIO, 5, 28)
    g.tubo(c + asse * 11.9, c + asse * 12.3, 4.2, NERO, lati=28)
    g.tubo(c - asse * 0.5, c + asse * 1, 10.3, GRIGIO, lati=28)
    b(g, cx - 15, cx - 8, cy - 5, cy + 5, 9, 19, BLU, 1)
    # bagno chimico e baracca
    x, y = 20, -128
    b(g, x - 11, x + 11, y - 11, y + 11, 1, 40, BLU, 1.5)
    b(g, x - 12, x + 12, y - 12, y + 12, 39, 43, BIANCO, 1.5)
    b(g, x - 8, x + 8, y + 11, y + 11.8, 3, 37, mat("#4593e0", 0.45), 0.8)
    b(g, x - 3, x + 3, y + 11.6, y + 12.2, 26, 32, BIANCO, 0.3)
    b(g, x + 5, x + 6.6, y + 11.6, y + 13, 17, 21, NERO, 0.3)
    x, y = -92, -120
    b(g, x - 34, x + 34, y - 15, y + 15, 3, 34, mat("#e9e4d8", 0.7), 1)
    b(g, x - 36, x + 36, y - 17, y + 17, 34, 37, BLU, 1)
    b(g, x + 12, x + 24, y + 15, y + 15.8, 3, 28, BLU, 0.5)
    b(g, x - 24, x - 2, y + 15, y + 15.8, 15, 28, VETRO, 0.5)
    b(g, x + 34, x + 34.8, y - 8, y + 8, 15, 28, VETRO, 0.5)
    # cartello di cantiere a strisce, coni
    for d in (0, 34):
        t(g, (-140 + d, 99, 0), (-140 + d, 99, 40), 1.1, LEGNO_SC)
    b(g, -144, -102, 98.5, 100.5, 19, 42, GIALLO, 0.6)
    for i in range(4):
        b(g, -140, -108 - (i % 2) * 9, 100.5, 101, 36 - i * 4.6, 38 - i * 4.6, NERO)
    for x, y in ((92, 22), (100, 8), (64, 100)):
        b(g, x - 4, x + 4, y - 4, y + 4, 0, 1.2, ARANCIO, 0.3)
        t(g, (x, y, 1), (x, y, 13), 3, ARANCIO, 0.8)
        t(g, (x, y, 5), (x, y, 8.4), 2.4, BIANCO, 1.75)
    # marciapiede: alberi nelle aiuole, panchine, cestino, lampioni
    for x, y, sc_, k in ((182, 50, 1.0, 3), (182, 130, 0.85, 11), (-182, -30, 1.0, 5), (-182, 110, 0.9, 7), (-100, -182, 0.95, 9), (130, -182, 1.0, 13), (132, 182, 0.8, 15)):
        b(suolo, x - 11, x + 11, y - 11, y + 11, -1, 1, ERBA, 1)
        albero(g, x, y, sc_, k)
    for x, y in ((-110, 180), (60, -188)):
        b(g, x, x + 42, y, y + 12, 8, 10, LEGNO, 0.5)
        b(g, x, x + 42, y - 2, y, 12, 21, LEGNO, 0.5)
        for u in (x + 4, x + 38):
            b(g, u - 1.5, u + 1.5, y - 1, y + 11, 0, 8, NERO, 0.4)
    t(g, (-52, 186, 0), (-52, 186, 13), 5, mat("#3f7a52", 0.6), 6)
    for x, y, v in ((*LAMPIONE, -1), (-198, -120, 1)):
        t(g, (x, y, 0), (x, y, 4), 3, NERO, 2)
        t(g, (x, y, 0), (x, y, 66), 1.5, NERO)
        t(g, (x, y, 66), (x + v * 16, y, 69), 1.2, NERO)
        x0, x1 = sorted((x + v * 11, x + v * 23))
        b(g, x0, x1, y - 2.6, y + 2.6, 67.5, 70, NERO, 0.8)
        b(g, x0 + 1, x1 - 1, y - 2, y + 2, 66.8, 67.6, BIANCO)
    return suolo, g


LAMPIONE = (198, -90)


# ── palazzo ──
PILASTRI = [-75, -25, 25, 75]


def piano():
    """La struttura di un piano: pilastri, solaio sopra, dentro si vede il vuoto. Origine: centro del pavimento."""
    g = Gruppo("piano")
    for x in PILASTRI:
        for y in PILASTRI:
            b(g, x - 3, x + 3, y - 3, y + 3, 0, LUCE + 1, CEMENTO if max(x, y) == 75 else CEMENTO_SC, 0.4)
    b(g, -LATO, LATO, -LATO, LATO, LUCE, PIANO, CEMENTO, 0.7)
    b(g, -20, 20, -26, 18, 0, LUCE, CEMENTO_SC, 0.5)                    # vano scala
    for x, y in ((50, 30), (-50, 40), (0, 55), (45, -30)):
        t(g, (x, y, 0), (x, y, LUCE), 1.0, ROSSO)
    for i in range(PIANI):
        terra.foto("cantiere.piano.%d" % i, posa(g, 0, 0, quota(i)), 1.7)
    g = Gruppo("ferri")                                                  # ferri di ripresa, sull'ultimo solaio
    rnd = random.Random(1)
    for x in PILASTRI:
        for y in PILASTRI:
            for dx in (-1.8, 1.8):
                for dy in (-1.8, 1.8):
                    t(g, (x + dx, y + dy, 0), (x + dx, y + dy, rnd.uniform(9, 13)), 0.5, RUGGINE, lati=6)
    for i in range(PIANI):
        terra.foto("cantiere.ferri.%d" % i, posa(g, 0, 0, quota(i + 1)), 1.7)


def tetto():
    g = Gruppo("tetto")
    b(g, -LATO + 2, LATO - 2, -LATO + 2, LATO - 2, 0, 1, mat("#9c5b45", 0.95))
    for q in ((-LATO - 2, LATO + 2, LATO - 4, LATO + 2), (-LATO - 2, LATO + 2, -LATO - 2, -LATO + 4),
              (LATO - 4, LATO + 2, -LATO - 2, LATO + 2), (-LATO - 2, -LATO + 4, -LATO - 2, LATO + 2)):
        b(g, *q, 0, 9, BIANCO, 0.8)
    b(g, -24, 16, -44, -6, 0, 26, mat("#e8dcc6", 0.9), 0.8)
    b(g, -26, 18, -46, -4, 26, 29, CEMENTO, 0.6)
    b(g, -10, 2, -6, -5, 0, 20, mat("#4d7f96", 0.6), 0.5)
    for i in range(3):                                                   # pannelli solari
        x = 34 + (i % 1)
        y = -56 + i * 24
        g.solido([(x, -y, 2), (x + 26, -y, 2), (x, -(y - 14), 11), (x + 26, -(y - 14), 11), (x, -(y - 1), 1), (x + 26, -(y - 1), 1)], mat("#244a86", 0.2))
    for i, (x, y) in enumerate(((-56, 52), (-36, 56), (-58, 30), (-10, 58), (12, 54))):
        b(g, x - 7, x + 7, y - 7, y + 7, 0, 6, mat("#b4623e", 0.9), 0.6)
        g.palla((x, -y, 11), 8.5, FOGLIE if i % 2 else FOGLIE2, grezza=0.35, seme=i)
    t(g, (-40, -40, 0), (-40, -40, 44), 0.9, ACCIAIO)
    for z, r in ((40, 9), (35, 7), (30, 5)):
        t(g, (-40 - r, -40, z), (-40 + r, -40, z), 0.6, ACCIAIO)
    terra.foto("cantiere.tetto", posa(g, 0, 0, quota(PIANI)), 1.7)


def pannello(nome, lato, tipo, seme, dove, acceso=False):
    """Un tamponamento, al suo posto `dove`. Origine: centro in basso della campata, sul filo esterno.
    `u` corre lungo la facciata da sinistra a destra (a schermo), `d` esce verso chi guarda."""
    g = Gruppo(nome)
    rnd = random.Random(seme)

    def p(u0, u1, d0, d1, z0, z1, m, s=0.0):
        if lato == "s":
            return b(g, u0, u1, d0, d1, z0, z1, m, s)
        return b(g, d0, d1, -u1, -u0, z0, z1, m, s)
    M = 22
    p(-M, M, -5, -3, 0, LUCE, MALTA)
    buco = {"finestra": (-11, 11, 12, 33), "balcone": (-12, 12, 0, 33), "porta": (-13, 13, 0, 34)}.get(tipo)
    corsi = 8
    h = LUCE / corsi
    for r in range(corsi):
        u = -M - (6 if r % 2 else 0)
        while u < M:
            u0, u1, z0, z1 = max(-M, u), min(M, u + 11.4), r * h + 0.3, (r + 1) * h - 0.3
            m, sp = rnd.choice(MATTONI), rnd.uniform(-0.3, 0.3)
            pezzi = [(u0, u1)]
            if buco and z1 > buco[2] and z0 < buco[3]:
                pezzi = [(u0, min(u1, buco[0])), (max(u0, buco[1]), u1)]
            for a, c in pezzi:
                if c - a > 0.8:
                    p(a, c, -4, -0.6 + sp, z0, z1, m, 0.4)
            u += 12
    if buco:
        a, c, z0, z1 = buco
        p(a, c, -5, -2.6, z0, z1, NERO)
        for q in ((a, a + 2, z0, z1), (c - 2, c, z0, z1), (a, c, z1 - 2, z1)):
            p(q[0], q[1], -4, 0.8, q[2], q[3], BIANCO, 0.4)
        vetro = ACCESO if acceso else VETRO
        if tipo == "porta":
            legno = mat("#b06f35" if acceso else "#7a4a28", 0.6)
            p(a + 2, c - 2, -4, -1.4, 0, z1 - 8, legno, 0.4)
            p(-0.4, 0.4, -4, -1.1, 0, z1 - 8, NERO)
            for s in (-1, 1):
                p(min(s * 2.6, s * 9), max(s * 2.6, s * 9), -3, -0.9, 3, 11, legno, 0.5)
                p(min(s * 2.6, s * 9), max(s * 2.6, s * 9), -3, -0.9, 13.5, 23, vetro, 0.3)
            p(a + 2, c - 2, -4, -1.6, z1 - 7, z1 - 2, vetro)
            p(a - 4, c + 4, -2, 10, z1 + 0.5, z1 + 3, BIANCO, 0.6)      # pensilina
            p(a - 2, c + 2, -1, 6, -1, 1, CEMENTO, 0.5)
        else:
            p(a + 2, c - 2, -4, -1.8, z0 + (2 if tipo == "finestra" else 0), z1 - 2, vetro)
            p(-0.8, 0.8, -4, -0.6, z0, z1, BIANCO)
            if tipo == "finestra":
                p(a - 2, c + 2, -2, 3, z0 - 2.4, z0, BIANCO, 0.5)
                verde = mat("#3f7f6a", 0.7)
                for s in (-1, 1):                                          # persiane aperte
                    x0 = a - 8 if s < 0 else c + 0.6
                    p(x0, x0 + 7.4, -1, 1.2, z0 - 0.5, z1, verde, 0.3)
                    for i in range(6):
                        p(x0 + 1, x0 + 6.4, 0.8, 1.8, z0 + 1.6 + i * 3.1, z0 + 3.2 + i * 3.1, verde, 0.2)
            else:
                p(-20, 20, -1, 15, -4, 0, CEMENTO, 0.6)                    # balcone con ringhiera e gerani
                for i in range(12):
                    p(-19.6 + i * 3.5, -18.7 + i * 3.5, 13.6, 14.4, 0, 13, NERO)
                for u in (-19.6, 18.8):
                    for i in range(4):
                        p(u, u + 0.8, i * 3.6, i * 3.6 + 0.8, 0, 13, NERO)
                    p(u, u + 0.9, -1, 14.6, 12.6, 13.8, NERO)
                p(-19.8, 19.8, 13.4, 14.8, 12.6, 13.8, NERO)
                p(-14, 6, 14.8, 18.5, 7, 11, mat("#b4623e", 0.9), 0.5)
                for i in range(6):
                    c0 = (-12 + i * 3.3, 16.6, 12.5)
                    q = (c0[0], -c0[1], c0[2]) if lato == "s" else (c0[1], c0[0], c0[2])
                    g.palla(q, 2.5, ROSSO if i % 2 else FOGLIE2, grezza=0.4, seme=i)
    # la struttura attorno, già disegnata da un'altra immagine: qui fa ombra e copre ciò che da sotto non si vedrebbe
    for q in ((-30, 30, -30, 3, LUCE, PIANO), (-30, 30, -30, 3, -SOLAIO, 0), (-28, -22, -6, 0, 0, LUCE), (22, 28, -6, 0, 0, LUCE)):
        sagoma_vuota(p(*q, CEMENTO))
    terra.foto(nome, posa(g, *dove), 1.9)
    bpy.data.collections.remove(g.coll)


# ── gru: la torre è un'immagine, il braccio che ruota lo disegna la scena ──
BRACCIO_Z = 326          # quota del braccio, in unità
GRU, SCAVO = (116, -116), (-146, 138)       # dove stanno la gru e l'escavatore


def gru():
    g = Gruppo("gru")
    b(g, -17, 17, -17, 17, 0, 6, CEMENTO, 1.2)
    b(g, -13, 13, -13, 13, 6, 11, CEMENTO_SC, 1)
    r = 7
    for x in (-r, r):
        for y in (-r, r):
            t(g, (x, y, 10), (x, y, BRACCIO_Z - 14), 1.2, GIALLO)
    n = 21
    for i in range(n):
        z0, z1 = 10 + (BRACCIO_Z - 24) * i / n, 10 + (BRACCIO_Z - 24) * (i + 1) / n
        s = 1 if i % 2 else -1
        for f in (-r, r):
            t(g, (-r * s, f, z0), (r * s, f, z1), 0.7, GIALLO_SC, lati=8)
            t(g, (f, -r * s, z0), (f, r * s, z1), 0.7, GIALLO_SC, lati=8)
            t(g, (-r, f, z1), (r, f, z1), 0.7, GIALLO_SC, lati=8)
            t(g, (f, -r, z1), (f, r, z1), 0.7, GIALLO_SC, lati=8)
    b(g, -9, 9, -9, 9, BRACCIO_Z - 15, BRACCIO_Z - 10, GRIGIO, 1)
    terra.foto("cantiere.gruTorre", posa(g, *GRU, 0), 1.7)
    g = Gruppo("bozzello")                       # origine: attacco delle funi
    b(g, -5, 5, -5, 5, -8, 0, GIALLO, 1.4)
    b(g, -5.2, 5.2, -5.2, 5.2, -6, -4, NERO)
    t(g, (0, 0, -8), (0, 0, -13), 1.2, GRIGIO)
    solo(g)
    da_sotto()
    scatta("cantiere.bozzello", 18, 28, 9, 8, 1, 3)
    g = Gruppo("bancale")                        # origine: centro del fondo
    pallet(g, 0, 0, seme=2)
    da_sotto()
    solo(g)
    scatta("cantiere.bancale", 52, 48, 26, 36, 1, 3)
    terra.vista_da_terra()


def da_sotto():
    """Ciò che pende dalla gru si guarda un po' da sotto: 1 px per unità, la scena lo scala con la distanza."""
    inquadra((1, -1, -0.3), 1500)
    bpy.context.scene.camera.data.type = "ORTHO"


# ── escavatore: ciclo di scavo in fotogrammi ──
def escavatore():
    n = 10
    for i in range(n):
        a = math.tau * i / n
        g = Gruppo("escavatore%d" % i)
        # guarda verso -wx... la pala lavora lungo wy, verso chi guarda a sinistra
        for x in (-13, 7):
            g.sagoma([(x, y, z) for y, z in ((24, 6), (20, 11), (-20, 11), (-24, 6), (-20, 0.4), (20, 0.4))], (6, 0, 0), NERO, 1.5)
            for k in range(5):
                g.tubo((x - 0.6, -16 + k * 8, 5.6), (x + 6.6, -16 + k * 8, 5.6), 3.2, GRIGIO)
        b(g, -7, 7, -14, 14, 9, 13, NERO, 1)
        b(g, -14, 14, -22, 12, 13, 24, ARANCIO, 2.5)
        b(g, -13, 13, -26, -14, 13, 27, ARANCIO, 3)
        b(g, -13, 1, -6, 13, 23, 44, ARANCIO, 2.2)
        b(g, -14, 2, -7, 14, 43.5, 46, ARANCIO_SC, 0.8)
        b(g, -11, -1, 12.6, 13.6, 26, 41, VETRO, 0.8)
        b(g, 0.6, 1.6, -4, 11, 27, 41, VETRO, 0.8)
        t(g, (9, -16, 26), (9, -16, 36), 1.6, NERO)
        g.palla((-6, 0, 47.5), 1.8, mat("#ffb020", 0.4, luce=0.6))
        # braccio nel piano (wy, z): spalla, gomito, benna
        al, be, ga = math.radians(48 + 14 * math.sin(a)), math.radians(-62 + 20 * math.sin(a + 1.2)), math.radians(-150 + 40 * math.sin(a + 0.6))
        s0 = (13, 20)
        s1 = (s0[0] + 40 * math.cos(al), s0[1] + 40 * math.sin(al))
        s2 = (s1[0] + 34 * math.cos(be), s1[1] + 34 * math.sin(be))

        def asta(p, q, w0, w1, m):
            d = Vector((q[0] - p[0], q[1] - p[1])).normalized()
            nn = (-d.y, d.x)
            pts = [(p[0] + nn[0] * w0, p[1] + nn[1] * w0), (q[0] + nn[0] * w1, q[1] + nn[1] * w1),
                   (q[0] - nn[0] * w1, q[1] - nn[1] * w1), (p[0] - nn[0] * w0, p[1] - nn[1] * w0)]
            g.sagoma([(4, -y, z) for y, z in pts], (6, 0, 0), m, 0.8)
        asta(s0, s1, 4.5, 3.4, ARANCIO)
        asta(s1, s2, 3.6, 2.4, ARANCIO)
        mez = ((s0[0] + s1[0]) / 2, (s0[1] + s1[1]) / 2)
        t(g, (10.5, 12, 15), (10.5, mez[0], mez[1]), 1.3, ACCIAIO)
        t(g, (3.5, 12, 15), (3.5, mez[0], mez[1]), 1.3, ACCIAIO)
        c, s = math.cos(ga), math.sin(ga)
        pala = [(0, -4), (13, -5), (17, 3), (9, 9), (0, 5)]
        g.sagoma([(0, -(s2[0] + y * c - z * s), s2[1] + y * s + z * c) for y, z in pala], (14, 0, 0), GRIGIO, 1)
        g.perno.rotation_euler = (0, 0, math.radians(75))         # di fianco, col braccio verso il palazzo
        terra.foto("cantiere.escavatore.%d" % i, posa(g, *SCAVO, 0), 1.6)


def scatti():
    piano()
    tetto()
    for f in range(PIANI):                     # le 30 campate, ognuna al suo posto (BAY_LIST nella scena)
        for k in range(6):
            lato, j = "s" if k < 3 else "d", k % 3
            tipo = ("balcone" if f else "porta" if lato == "s" else "pieno") if j == 1 else "finestra"
            dove = ((j - 1) * PASSO, 75, quota(f)) if lato == "s" else (75, (1 - j) * PASSO, quota(f))
            for acceso in (False, True) if tipo != "pieno" else (False,):
                n = "cantiere.muro.%d%s" % (f * 6 + k, ".luce" if acceso else "")
                if richiesto(n):
                    pannello(n, lato, tipo, 10 + f * 6 + k, dove, acceso)
    gru()
    escavatore()


if __name__ == "__main__":
    scatti()
