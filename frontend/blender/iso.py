"""La vista dall'alto dei due giochi: isometria 2:1, la stessa formula nel motore e in Blender.

Nel gioco: sx = (wx - wy) * c, sy = (wx + wy) * c / 2 - h  (wx scende a destra, wy scende a sinistra, h in px).
In Blender: X = wx, Y = -wy, Z = h / k, con la camera ortografica alta 30 gradi e girata di 45."""
import math

from comune import *  # noqa: F401,F403

ALTEZZA = math.cos(math.radians(30))


def px_per_unita(c):
    """Pixel per unità Blender perché un'unità di terreno valga `c` px in orizzontale."""
    return c * math.sqrt(2)


def k_altezza(c):
    """Px di altezza a schermo per unità Blender in verticale."""
    return px_per_unita(c) * ALTEZZA


def vista_iso():
    inquadra((1, -1, math.sqrt(2) * math.tan(math.radians(30))), 1500)


def b(g, x0, x1, y0, y1, z0, z1, m, s=0.0):
    """Scatola in coordinate del mondo (wx, wy, quota)."""
    return g.scatola(x0, x1, -y1, -y0, z0, z1, m, s)


def t(g, a, c, r, m, r2=None, lati=14):
    return g.tubo((a[0], -a[1], a[2]), (c[0], -c[1], c[2]), r, m, r2, lati)
