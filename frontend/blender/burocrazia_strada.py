"""Auto, alberi, uffici, casa e arredi di /burocrazia. blender -b -P burocrazia_strada.py -- <cartella> [prefissi]

Auto e uffici escono con le parti colorate in bianco più una sagoma (`….tinta`) di quelle parti: il colore lo mette
il gioco, così ogni forma pesa una volta sola qualunque sia il numero di colori.
Le auto sono modellate col muso verso +wx (verso "e") e poi girate."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iso import *  # noqa: E402,F403

C = 0.9
PPU, K = px_per_unita(C), k_altezza(C)
scena(campioni=64, sole=2.6, cielo=0.85, dir_sole=(0.25, -1.0, 1.25))
vista_iso()

TINTA = mat("#c9c9c9", 0.5)      # non bianco pieno: resta spazio per distinguere tetto e fiancate
VETRO, GOMMA, CERCHIO = mat("#2b4256", 0.12), mat("#22252a", 0.8), mat("#d5dae0", 0.35, 0.3)
FARO, STOP = mat("#ffe07a", 0.3, luce=0.9), mat("#ff2a1f", 0.3, luce=0.9)
NERO, BIANCO, TARGA = mat("#1c1f24", 0.6), mat("#f6f5f1", 0.6), mat("#f3f3ee", 0.6)
ROSSO = mat("#dc3a30", 0.5)
PIETRA, PIETRA_SC = mat("#efe6d2", 0.85, grana=0.06), mat("#cfc4ab", 0.9, grana=0.06)
LEGNO, CORNICE = mat("#7a5433", 0.8), mat("#fbf7ee", 0.7)
FOGLIE = [mat(c, 0.95) for c in ("#4f9a45", "#6cb554", "#3f8a4d")]
ERBA, TRONCO = mat("#79b552", 1.0, grana=0.1), mat("#7b5637", 0.95)
FERRO, LAMPADA = mat("#3b424c", 0.5, 0.3), mat("#ffe9ad", 0.4, luce=1.1)
ACCESO, ORO = mat("#ffcb62", 0.5, luce=0.7), mat("#e8b53a", 0.35, 0.3)

ombra = Gruppo("ombra")
terra = b(ombra, -50, 50, -50, 50, -0.4, 0, BIANCO)
terra.is_shadow_catcher = True


def con_tinta(nome, g, w, h, ox, oy, res, extra=None):
    """Scatto normale più la sagoma delle sole parti da colorare, con lo stesso riquadro."""
    scatta(nome, w, h, ox, oy, PPU, res, extra)
    ombra.mostra(False)
    pezzi = [o for o in g.coll.objects if o.type == "MESH" and o.data.materials[0] is not TINTA]
    for o in pezzi:
        o.is_holdout = True
    scatta(nome + ".tinta", w, h, ox, oy, PPU, res)
    for o in pezzi:
        o.is_holdout = False
    ombra.mostra(True)


def fianchi(g, punti, w, m, sm=0.0):
    """Profilo (x, z) di lato, largo 2w."""
    return g.sagoma([(x, -w, z) for x, z in punti], (0, 2 * w, 0), m, sm)


def abitacolo(g, giu, su, z0, z1, w, stretto=2.0):
    """Vetri a tronco di piramide con il tetto colorato sopra e i montanti."""
    xs = [(giu[0], z0, w), (giu[1], z0, w), (su[0], z1, w - stretto), (su[1], z1, w - stretto)]
    g.solido([(x, y, z) for x, z, l in xs for y in (-l, l)], VETRO, 0.8)
    b(g, su[0] - 0.6, su[1] + 0.6, -w + stretto - 0.5, w - stretto + 0.5, z1 - 0.7, z1 + 1.1, TINTA, 0.9)
    for y in (-1, 1):
        for a, c in ((giu[0], su[0]), (giu[1], su[1]), ((giu[0] + giu[1]) / 2 - 1, (su[0] + su[1]) / 2)):
            g.tubo((a, y * (w - 0.1), z0 - 0.4), (c, y * (w - stretto - 0.1), z1), 0.75, TINTA)


def ruote(g, xs, w, r=4.6):
    for x in xs:
        for y in (-1, 1):
            t(g, (x, y * (w - 2.6), r), (x, y * (w + 0.5), r), r, GOMMA, lati=28)
            t(g, (x, y * (w + 0.4), r), (x, y * (w + 0.9), r), r * 0.58, CERCHIO, lati=20)


def muso_coda(g, l, w, z, h=2.8):
    """Davanti fari larghi e mascherina, dietro una fascia rossa: il verso di marcia si legge anche da lontano."""
    for y in (-1, 1):
        y0, y1 = sorted((y * (w - 0.8), y * (w - 6.2)))
        b(g, l - 1, l + 0.5, y0 - 0.7, y1 + 0.7, z - 0.7, z + h + 0.7, NERO, 0.3)
        b(g, l - 1, l + 0.9, y0, y1, z, z + h, FARO, 0.4)
        b(g, -l - 0.7, -l + 1, y0, y1, z, z + h, STOP, 0.4)
    b(g, l - 1, l + 0.5, -w + 6.8, w - 6.8, z - 0.6, z + h - 0.4, NERO, 0.3)
    b(g, l - 1, l + 0.9, -w + 0.6, w - 0.6, 3, 5.6, NERO, 0.5)
    b(g, -l - 0.9, -l + 1, -w + 0.6, w - 0.6, 3, 5.6, NERO, 0.5)
    b(g, l, l + 1.1, -3, 3, 3.8, 5.4, TARGA)
    b(g, -l - 1.1, -l, -3, 3, 3.8, 5.4, TARGA)


def berlina(g):
    l, w = 23, 12
    fianchi(g, [(-l, 3.4), (-l, 10.5), (-l + 2, 12.4), (12, 12.4), (l - 1.5, 10.8), (l, 9), (l, 3.4)], w, TINTA, 1.3)
    abitacolo(g, (-16, 12), (-10, 4), 12, 19, w - 1)
    ruote(g, (-14, 14), w)
    muso_coda(g, l, w, 6.6)


def utilitaria(g):
    l, w = 18, 12
    fianchi(g, [(-l, 3.4), (-l, 12), (-l + 1.5, 13.2), (9, 13.2), (l - 1.5, 11.4), (l, 9), (l, 3.4)], w, TINTA, 1.6)
    abitacolo(g, (-16.5, 11), (-13, 4), 13, 21.5, w - 1)
    ruote(g, (-11, 11), w, 4.4)
    muso_coda(g, l, w, 6.6, 3.2)


def sportiva(g):
    l, w = 24, 12
    fianchi(g, [(-l, 3.2), (-l, 10), (-l + 2, 11), (4, 11), (l - 3, 10), (l, 8.2), (l, 3.2)], w, TINTA, 1.2)
    abitacolo(g, (-15, 9), (-8, 1), 10.6, 16.2, w - 1.2, 2.4)
    b(g, -23.5, -19.5, -11, 11, 14.2, 15.4, TINTA, 0.4)
    for y in (-8, 8):
        b(g, -22.2, -20.8, y - 0.6, y + 0.6, 10, 14.4, NERO)
    ruote(g, (-14.5, 14.5), w, 4.3)
    muso_coda(g, l, w, 5.2, 2.4)


def monovolume(g):
    l, w = 23, 12.5
    fianchi(g, [(-l, 3.4), (-l, 13), (-l + 1, 14), (14, 14), (l - 1, 11.6), (l, 9), (l, 3.4)], w, TINTA, 1.4)
    abitacolo(g, (-22, 16), (-20.5, 7), 13.8, 23.5, w - 0.8, 1.6)
    for y in (-7.5, 7.5):
        t(g, (-18, y, 25.6), (4, y, 25.6), 0.6, NERO)
    ruote(g, (-14, 14), w)
    muso_coda(g, l, w, 7.0, 3.2)


def camion(g):
    l, w = 27, 12.5
    b(g, -l, l - 1, -w + 2, w - 2, 4, 6.5, NERO)
    fianchi(g, [(11, 3.6), (11, 22), (12, 23), (l - 5, 23), (l - 1, 13.5), (l, 12), (l, 3.6)], w, TINTA, 1.2)
    g.solido([(x, y, z) for x, z in ((l - 4.6, 21.6), (l - 0.7, 13.9), (l - 5.6, 21.6), (l - 2, 13.9)) for y in (-w + 1.6, w - 1.6)], VETRO, 0.2)
    for y in (-1, 1):
        y0, y1 = sorted((y * (w - 0.5), y * (w + 0.35)))
        b(g, 14, l - 5, y0, y1, 14, 20.6, VETRO, 0.3)
    b(g, -l, 9.4, -w - 0.3, w + 0.3, 6.5, 30, BIANCO, 0.8)
    for y in (-1, 1):
        y0, y1 = sorted((y * w, y * (w + 0.7)))
        b(g, -l + 1.5, 8, y0, y1, 11, 18, TINTA)
    b(g, -l - 0.5, -l + 1, -w + 1.5, w - 1.5, 8, 28, PIETRA_SC, 0.3)
    b(g, -l - 0.8, -l, -0.3, 0.3, 8, 28, NERO)
    ruote(g, (-18, -7.5, 18), w, 4.8)
    muso_coda(g, l, w, 7.2, 3.0)
    for y in (-1, 1):
        y0, y1 = sorted((y * (w - 0.8), y * (w - 5)))
        b(g, -l - 1.0, -l + 1, y0, y1, 6.6, 9.4, STOP, 0.3)


AUTO = (("sedan", berlina, 23, 20), ("citycar", utilitaria, 18, 23), ("coupe", sportiva, 24, 18),
        ("minivan", monovolume, 23, 26), ("truck", camion, 27, 31))
for nome, fa, l, alto in AUTO:
    versi = [v for v in range(16) if richiesto("auto.%s.%d" % (nome, v))]
    if not versi:
        continue
    g = Gruppo("auto_" + nome)
    fa(g)
    # 16 versi a passi di 22,5 gradi: 0 = +wx (giù a destra), poi verso +wy. Le strade della città piegano e la vista gira.
    terra.scale = ((l + 6) / 50, (l + 6) / 50, 1)
    for verso in versi:
        g.perno.rotation_euler = (0, 0, math.radians(-22.5 * verso))
        solo(g, ombra)
        con_tinta("auto.%s.%d" % (nome, verso), g, 96, 84, 48, 54, 2.0)


def albero(g, tipo, seme):
    rnd = random.Random(seme)
    t(g, (0, 0, 0), (0, 0, 13), 1.9, TRONCO, 1.3)
    if tipo == "cono":
        for z, r in ((8, 11), (17, 8.6), (25, 5.8)):
            t(g, (0, 0, z), (0, 0, z + 13), r, FOGLIE[2], 0.4, lati=18)
    else:
        for i in range(7):
            a, d = i * 2.4, 0 if i == 0 else rnd.uniform(4, 6.5)
            z = 21 if i == 0 else rnd.uniform(15, 24)
            g.palla((d * math.cos(a), d * math.sin(a), z), 9 if i == 0 else rnd.uniform(5, 7), FOGLIE[(i + seme) % 2], grezza=0.3, seme=i + seme * 9)


ALBERI = (("tondo", 1.0), ("cono", 0.85), ("tondo", 1.15))
for i, (tipo, f) in enumerate(ALBERI):
    g = Gruppo("albero%d" % i)
    albero(g, tipo, i + 1)
    g.perno.scale = (f, f, f)
    terra.scale = (0.3, 0.3, 1)
    solo(g, ombra)
    scatta("albero.%d" % i, 64, 74, 32, 56, PPU, 2.5, {"foot": 6.4 * f})


def ufficio():
    """Ufficio pubblico: gradinata, colonne, frontone e bandiera. Tetto, stendardi e tappeto prendono il colore di stato."""
    g = Gruppo("ufficio")
    for i, (l, z) in enumerate(((25, 1.6), (23.5, 3.2), (22, 4.8))):
        b(g, -l, l, -l, l, z - 1.6, z, PIETRA_SC if i % 2 else PIETRA, 0.2)
    b(g, -17, 17, -17, 17, 4.8, 34, PIETRA, 0.3)
    for k in range(5):
        u = -18 + k * 9
        for x, y in ((19, u), (u, 19)):
            t(g, (x, y, 6), (x, y, 31), 1.75, CORNICE, 1.45, lati=20)
            b(g, x - 2.3, x + 2.3, y - 2.3, y + 2.3, 4.8, 6.2, PIETRA)
            b(g, x - 2.3, x + 2.3, y - 2.3, y + 2.3, 31, 32.4, PIETRA)
    for d in (0, 1):                # portoni e finestre dietro le colonne
        def q(u0, u1, z0, z1, m, sp=0.5):
            return b(g, 16.6, 17 + sp, u0, u1, z0, z1, m) if d else b(g, u0, u1, 16.6, 17 + sp, z0, z1, m)
        q(-3.2, 3.2, 4.8, 17, LEGNO)
        for u in (-13.5, 9.2):
            q(u, u + 4.4, 9, 18, ACCESO)
        for u in (-13.5, -4.5, 4.5 - 4.4 + 0.1, 9.2):
            q(u, u + 4.4, 22, 28, ACCESO)
        # stendardo colorato fra le colonne centrali e tappeto sui gradini
        (b(g, 21.4, 22.0, -3, 3, 15, 31, TINTA) if d else b(g, -3, 3, 21.4, 22.0, 15, 31, TINTA))
        for i, (l, z) in enumerate(((25, 1.6), (23.5, 3.2), (22, 4.8))):
            (b(g, 17, l + 0.25, -3.2, 3.2, z - 1.6, z + 0.25, TINTA) if d else b(g, -3.2, 3.2, 17, l + 0.25, z - 1.6, z + 0.25, TINTA))
    b(g, -22, 22, -22, 22, 32.4, 36, PIETRA, 0.3)
    b(g, -23, 23, -23, 23, 36, 37.4, CORNICE, 0.3)
    e = 21.5
    g.solido([(x, y, 37.4) for x in (-e, e) for y in (-e, e)] + [(x, y, 44) for x in (-11, 11) for y in (-11, 11)], TINTA, 0.4)
    t(g, (0, 0, 43), (0, 0, 50), 8, CORNICE, lati=28)
    g.palla((0, 0, 50), 8.4, TINTA, scala=(1, 1, 1))
    t(g, (0, 0, 57), (0, 0, 74), 0.6, ORO)
    g.sagoma([(0.4, 0, 73), (12, 0, 71.5), (12, 0, 65), (0.4, 0, 66)], (0, 0.6, 0), TINTA)
    return g


if richiesto("ufficio."):
    g = ufficio()
    terra.scale = (0.62, 0.62, 1)
    solo(g, ombra)
    con_tinta("ufficio.sede", g, 116, 150, 58, 112, 2.5)

def casa():
    g = Gruppo("casa")
    b(g, -28, 28, -28, 28, 0, 1.2, ERBA, 0.4)
    b(g, -17, 17, -15, 15, 1, 22, mat("#ffe2a8", 0.9, grana=0.06), 0.3)
    g.solido([(x, y, 21.5) for x in (-20, 20) for y in (-19, 19)] + [(-20, 0, 38), (20, 0, 38)], mat("#d6493a", 0.85, grana=0.2), 0.4)
    g.solido([(x, y, z) for x in (16.8, 17.2) for y, z in ((-14.5, 21), (14.5, 21), (0, 33.5))], mat("#ffe2a8", 0.9, grana=0.06))
    b(g, -11, -5, -11, -5, 28, 43, mat("#b0604a", 0.9), 0.3)
    b(g, -3.4, 3.4, 14.8, 15.8, 1, 13, CORNICE)
    b(g, -2.5, 2.5, 15, 16.2, 1, 12, mat("#2f7fc1", 0.6))
    g.palla((1.7, -16.4, 6.5), 0.5, ORO)
    for x in (-12, 7.4):
        b(g, x - 0.8, x + 5.4, 14.8, 15.5, 7.2, 15.2, CORNICE)
        b(g, x, x + 4.6, 15, 15.8, 8, 14.4, ACCESO)
    for y in (-10, 4):
        b(g, 16.8, 17.5, y - 0.8, y + 6.4, 7.2, 15.2, CORNICE)
        b(g, 17, 17.8, y, y + 5.6, 8, 14.4, ACCESO)
    for i in range(3):
        b(g, -2.6, 2.6, 17 + i * 3.8, 19.8 + i * 3.8, 1.1, 1.6, PIETRA_SC)
    for k in range(9):
        u = -27 + k * 6.75
        for x, y in ((27, u), (u, 27)):
            if x == 27 or abs(u) > 4:
                b(g, x - 0.7, x + 0.7, y - 0.7, y + 0.7, 1, 8, BIANCO, 0.2)
    for z in (3.4, 6.2):
        b(g, 26.7, 27.3, -27, 27, z, z + 1.1, BIANCO)
        b(g, -27, -6, 26.7, 27.3, z, z + 1.1, BIANCO)
        b(g, 6, 27, 26.7, 27.3, z, z + 1.1, BIANCO)
    for i, (x, y, r) in enumerate(((-21, 20, 4.4), (22, 19, 3.8), (22, -20, 4.6))):
        g.palla((x, -y, r), r, FOGLIE[i % 2], grezza=0.3, seme=i)
    return g


if richiesto("casa"):
    g = casa()
    terra.scale = (0.66, 0.66, 1)
    solo(g, ombra)
    scatta("casa", 124, 116, 62, 74, PPU, 2.5, {"foot": 20})

def lampione():
    g = Gruppo("lampione")
    t(g, (0, 0, 0), (0, 0, 2.5), 2.2, FERRO, 1.4)
    t(g, (0, 0, 2), (0, 0, 31), 0.95, FERRO, 0.7)
    t(g, (0, 0, 31), (0, 0, 36), 2.0, LAMPADA, 3.0, lati=8)
    t(g, (0, 0, 36), (0, 0, 39), 3.5, FERRO, 0.4, lati=8)
    return g


AIUOLE = (("#e8564a", "#ffd23f"), ("#d98ad0", "#fbfbf5"), ("#ff9f3f", "#6fb1ee"))


def aiuola(i):
    g = Gruppo("aiuola%d" % i)
    t(g, (0, 0, 0), (0, 0, 2.4), 12, PIETRA_SC, 11.4, lati=28)
    t(g, (0, 0, 2), (0, 0, 3.2), 10.4, FOGLIE[2], lati=28)
    rnd = random.Random(i)
    for k in range(16):
        a, d = k * 2.4, 2.4 * math.sqrt(k) * 0.98
        g.palla((d * math.cos(a), d * math.sin(a), 4.2 + rnd.random()), 1.5, mat(AIUOLE[i][k % 2], 0.7))
    return g


def transenna():
    """Transenna a bande bianche e rosse, come quelle del cantiere di Umarell: attorno alle auto che si sono scontrate."""
    g = Gruppo("transenna")
    for x in (-8, 8):
        b(g, x - 1.2, x + 1.2, -3.4, 3.4, 0, 1.6, NERO, 0.3)
        b(g, x - 0.7, x + 0.7, -0.6, 0.6, 1.4, 13, FERRO, 0.1)
    for z0, z1 in ((4.2, 8), (9.4, 13.6)):
        for i in range(6):
            b(g, -11.4 + i * 3.8, -7.6 + i * 3.8, -1, 1, z0, z1, ROSSO if i % 2 == 0 else BIANCO)
    t(g, (0, 0, 13.6), (0, 0, 16.4), 1.5, LAMPADA, 1.1, lati=8)
    return g


if richiesto("arredo.transenna"):
    g = transenna()
    terra.scale = (0.24, 0.24, 1)
    for verso in range(8):      # è uguale davanti e dietro: mezzo giro basta
        g.perno.rotation_euler = (0, 0, math.radians(-22.5 * verso))
        solo(g, ombra)
        scatta("arredo.transenna.%d" % verso, 44, 40, 22, 26, PPU, 2.5)

if richiesto("arredo."):
    g = lampione()
    terra.scale = (0.12, 0.12, 1)
    solo(g, ombra)
    scatta("arredo.lampione", 24, 56, 12, 48, PPU, 3.0)
    for i in range(len(AIUOLE)):
        g = aiuola(i)
        terra.scale = (0.28, 0.28, 1)
        solo(g, ombra)
        scatta("arredo.aiuola.%d" % i, 40, 32, 20, 18, PPU, 2.5)
