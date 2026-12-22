"""I palazzi di /burocrazia. blender -b -P burocrazia_palazzi.py -- <cartella> [prefissi]

Escono di giorno (`giorno.a`…) e come sole finestre accese (`luci.a`…): la sera la fa il gioco (core/services/daylight.ts).
Le misure: `s` = semilato in unità del mondo (è anche l'ingombro per le collisioni), `z` = altezza in px di gioco."""
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from iso import *  # noqa: E402,F403

C = 0.9
PPU, K = px_per_unita(C), k_altezza(C)
if __name__ == "__main__":
    sc = scena(campioni=48, sole=2.7, cielo=0.8, dir_sole=(0.25, -1.0, 1.25))
    vista_iso()

VETRO = mat("#7fb2d6", 0.15)
LUCE = mat("#7fb2d7", 0.15)          # le finestre che di notte si accendono
CORNICE, PORTA, CEMENTO = mat("#f4efe6", 0.7), mat("#4a3a30", 0.6), mat("#c3c6ca", 0.9, grana=0.08)
GHIAIA, METALLO, SCURO = mat("#a9a49b", 1.0, grana=0.2), mat("#aab2bb", 0.4, 0.4), mat("#3a3f47", 0.7)
FOGLIE, FOGLIE2, ERBA = mat("#4f9a45", 0.95), mat("#6cb554", 0.95), mat("#7fb851", 1.0)
LEGNO, BIANCO = mat("#a8743f", 0.8), mat("#f5f3ee", 0.6)
INSEGNA = mat("#fff3d0", 0.6)

PALAZZI = {
    # nome: semilato, altezza px, piani, muro, colonne di finestre, negozio, tetto
    "a": (32, 124, 7, "#9db9da", 4, None, "antenna"),
    "b": (34, 74, 4, "#e8c08e", 3, None, "cisterna"),
    "c": (34, 54, 2, "#e9d8b6", 3, "#c8463d", "clima"),
    "d": (30, 30, 1, "#f0d9b8", 2, None, "falde"),
    "e": (34, 90, 5, "#d98d6f", 3, None, "giardino"),
    "f": (33, 46, 2, "#a9cdb9", 3, "#2f8f5b", "clima"),
    "g": (34, 100, 6, "#c9b6da", 4, None, "cisterna"),
    "h": (34, 72, 3, "#e7b7a3", 3, "#e0a020", "giardino"),
}


def faccia(g, lato, s, u0, u1, z0, z1, sp, m, dentro=0.4, sm=0.0):
    """Riquadro appoggiato a una facciata: 'd' = quella a destra (+wx), 's' = quella a sinistra (+wy)."""
    if lato == "d":
        return b(g, s - dentro, s + sp, u0, u1, z0, z1, m, sm)
    return b(g, u0, u1, s - dentro, s + sp, z0, z1, m, sm)


def palazzo(nome):
    s, zpx, piani, colore, col, negozio, tetto = PALAZZI[nome]
    rnd = random.Random(nome)
    g = Gruppo("palazzo_" + nome)
    H = zpx / K
    muro = mat(colore, 0.9, grana=0.05)
    base = 15.0 if piani > 1 else H
    b(g, -s, s, -s, s, 0, H, muro, 0.4)
    b(g, -s - 1, s + 1, -s - 1, s + 1, 0, 2.2, CEMENTO, 0.3)
    # piano terra: portone o vetrina con tenda
    for lato in ("d", "s"):
        if negozio:
            faccia(g, lato, s, -s + 4, s - 4, 3, 12, 0.5, CORNICE)
            for k in range(3):
                w = (2 * s - 10) / 3
                u = -s + 5 + k * w
                faccia(g, lato, s, u + 0.6, u + w - 0.6, 3.6, 11.2, 0.9, LUCE)
            tenda, strisce = mat(negozio, 0.7), 8
            for k in range(strisce):
                w = (2 * s - 6) / strisce
                u0, u1 = -s + 3 + k * w, -s + 3 + (k + 1) * w
                m = tenda if k % 2 == 0 else BIANCO
                q = [(s, 15.2), (s, 13.6), (s + 7, 11), (s + 7, 12.2)]
                pt = [((x, -u, z) if lato == "d" else (u, -x, z)) for x, z in q for u in (u0, u1)]
                g.solido(pt, m)
            faccia(g, lato, s, -s * 0.55, s * 0.55, 15.8, 19.5, 1.0, tenda, sm=0.3)
            faccia(g, lato, s, -s * 0.42, s * 0.42, 16.9, 18.4, 1.3, INSEGNA)
        else:
            faccia(g, lato, s, -4.6, 4.6, 2, 12.6, 1.0, CORNICE, sm=0.3)
            faccia(g, lato, s, -3.4, 3.4, 2, 11.4, 1.3, PORTA)
            for u in (-s * 0.62, s * 0.62):
                finestra(g, lato, s, u, 4.5, 6.2, 7.0, rnd)
    # piani
    if piani > 1:
        alto = (H - base - 3) / (piani - 1) if not negozio else (H - 21 - 2) / (piani - 1)
        z0 = base + 1 if not negozio else 21
        for p in range(piani - 1):
            z = z0 + p * alto
            for lato in ("d", "s"):
                for k in range(col):
                    u = -s + (k + 0.5) * 2 * s / col
                    finestra(g, lato, s, u, z + alto * 0.2, min(7.5, 2 * s / col * 0.52), alto * 0.6, rnd, balcone=nome in "beh" and k == 1)
                if nome in "ag":
                    faccia(g, lato, s, -s, s, z - 0.7, z + 0.5, 0.7, CORNICE)
    # tetto
    if tetto == "falde":
        tegola, e = mat("#b8503a", 0.9, grana=0.15), s + 4
        g.solido([(x, y, H - 0.5) for x in (-e, e) for y in (-e, e)] + [(-s * 0.45, 0, H + 19), (s * 0.45, 0, H + 19)], tegola, 0.4)
        b(g, 10, 16, -14, -8, H + 6, H + 22, mat("#a5563f", 0.9), 0.3)
        b(g, 9.4, 16.6, -14.6, -7.4, H + 22, H + 23.4, CEMENTO)
        return g
    q = 1.6
    b(g, -s - q, s + q, -s - q, s + q, H - 1.2, H + 1.2, CORNICE, 0.4)
    for x0, x1, y0, y1 in ((-s, s, -s, -s + 2), (-s, s, s - 2, s), (-s, -s + 2, -s, s), (s - 2, s, -s, s)):
        b(g, x0, x1, y0, y1, H, H + 4, muro, 0.2)
    b(g, -s + 2, s - 2, -s + 2, s - 2, H + 0.5, H + 1.6, GHIAIA)
    b(g, -20, -6, -22, -8, H + 1, H + 12, muro, 0.3)               # vano scale
    b(g, -21, -5, -23, -7, H + 12, H + 13.2, CORNICE, 0.2)
    faccia(g, "s", -8, -16, -10, H + 1.6, H + 9.5, 0.4, PORTA)
    if tetto == "antenna":
        t(g, (10, -8, H), (10, -8, H + 34), 0.8, METALLO, 0.4)
        for z, l in ((22, 7), (26, 5.5), (30, 4)):
            t(g, (10 - l, -8, H + z), (10 + l, -8, H + z), 0.4, METALLO)
        g.palla((10, 8, H + 35), 1.3, mat("#e8362c", 0.4, luce=1.2))
        b(g, 4, 22, 8, 22, H + 1, H + 7, METALLO, 0.4)
    elif tetto == "cisterna":
        for dx in (-5, 5):
            for dy in (-5, 5):
                t(g, (12 + dx, 8 + dy, H), (12 + dx, 8 + dy, H + 9), 0.7, SCURO)
        t(g, (12, 8, H + 8), (12, 8, H + 21), 8.6, LEGNO, lati=24)
        t(g, (12, 8, H + 21), (12, 8, H + 27), 9.4, SCURO, 0.4, lati=24)
        for z in (11, 17):
            t(g, (12, 8, H + z), (12, 8, H + z + 0.8), 8.8, SCURO, lati=24)
    elif tetto == "clima":
        for x, y in ((4, -16), (4, 4), (-16, 8)):
            b(g, x, x + 14, y, y + 12, H + 1.6, H + 8.5, METALLO, 0.5)
            t(g, (x + 7, y + 6, H + 8.4), (x + 7, y + 6, H + 9.2), 4.4, SCURO, lati=24)
    else:
        b(g, -2, s - 4, -s + 5, s - 4, H + 1.4, H + 2.4, ERBA)
        for i in range(7):
            x, y = rnd.uniform(3, s - 8), rnd.uniform(-s + 9, s - 8)
            r = rnd.uniform(3, 5)
            g.palla((x, -y, H + 2 + r * 0.8), r, rnd.choice((FOGLIE, FOGLIE2)), grezza=0.35, seme=i)
        b(g, -22, -8, 8, 20, H + 7, H + 7.8, mat("#e9b44c", 0.8))      # ombrellone quadrato
        t(g, (-15, 14, H), (-15, 14, H + 7), 0.5, METALLO)
    return g


def finestra(g, lato, s, u, z, w, h, rnd, balcone=False):
    faccia(g, lato, s, u - w / 2 - 0.9, u + w / 2 + 0.9, z - 0.9, z + h + 0.9, 0.5, CORNICE)
    faccia(g, lato, s, u - w / 2, u + w / 2, z, z + h, 0.8, LUCE if rnd.random() < 0.55 else VETRO)
    faccia(g, lato, s, u - 0.3, u + 0.3, z, z + h, 1.0, CORNICE)
    if balcone:
        faccia(g, lato, s, u - w * 0.95, u + w * 0.95, z - 1.4, z - 0.4, 4.2, CEMENTO)
        faccia(g, lato, s, u - w * 0.95, u + w * 0.95, z - 0.4, z + 3, 4.2, SCURO, dentro=-3.6)
        for v in (u - w * 0.95, u + w * 0.95 - 0.6):
            faccia(g, lato, s, v, v + 0.6, z - 0.4, z + 3, 4.2, SCURO)


def principled(m):
    return m.node_tree.nodes["Principled BSDF"].inputs


def solo_luci(accese):
    """Buio pesto e finestre accese: resta l'immagine della sola luce, da posare sopra quella di giorno verso sera.
    `False` rimette il sole com'era."""
    sole, cielo = bpy.data.objects["sole"].data, bpy.context.scene.world.node_tree.nodes["Background"].inputs
    if accese:
        GIORNO[:] = [sole.energy, cielo[1].default_value]
    sole.energy, cielo[1].default_value = (0, 0) if accese else GIORNO
    for m, forza in ((LUCE, 1.0), (INSEGNA, 0.9)):
        i = principled(m)
        i["Emission Color"].default_value = (*lineare("#ffe08a"), 1)
        i["Emission Strength"].default_value = forza if accese else 0


GIORNO = []


def scatti():
    tutti = {n: palazzo(n) for n in PALAZZI}
    ombra = Gruppo("ombra")
    terra = b(ombra, -50, 50, -50, 50, -0.4, 0, CEMENTO)
    terra.is_shadow_catcher = True
    for serie, res in (("giorno", 2.5), ("luci", 1.25)):
        if serie == "luci":
            solo_luci(True)
        for n, g in tutti.items():
            s, zpx = PALAZZI[n][:2]
            terra.scale = ((s + 7) / 50, (s + 7) / 50, 1)      # solo il contatto col suolo: più in là coprirebbe i vicini
            solo(g, *(() if serie == "luci" else (ombra,)))
            l = (s + 12) * 2 * C
            scatta("%s.%s" % (serie, n), 2 * l, zpx + 50 + l, l, zpx + 50 + l / 2 - 8, PPU, res, {"foot": s})


if __name__ == "__main__":        # umarell_citta.py ne riusa i palazzi
    scatti()
