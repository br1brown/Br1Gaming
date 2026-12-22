"""I modelli 3D di /burocrazia in prima persona: gli stessi pezzi delle immagini, in versione leggera.

blender -b -P burocrazia_modelli.py -- <cartella> modelli
(«modelli» è un prefisso che nessuno scatto usa: gli altri script si importano senza rendere niente.)

Scrive direttamente nel sito `assets/files/burocrazia/modelli.bin` e `pages/burocrazia/burocrazia.modelli.ts` (l'indice).
Ogni vertice sono 8 byte: x, y, z interi a 16 bit (centesimi di unità del mondo; y scende a sinistra come nel gioco,
z è la quota), colore (posto nella tavolozza) e tipo di superficie. Niente normali: le ricava lo shader."""
import array
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import bmesh  # noqa: E402
import comune  # noqa: E402
from mathutils import Matrix, Vector, noise  # noqa: E402

UNITA = 100
_tubo = comune.Gruppo.tubo


def tubo(self, a, b, r, m, r2=None, lati=20):
    return _tubo(self, a, b, r, m, r2, 5 if r < 1 else 8 if r < 5 else 12)


def palla(self, c, r, m, scala=(1, 1, 1), grezza=0.0, seme=0):
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=1 if r < 3 else 2, radius=r)
    if grezza:
        for v in bm.verts:
            v.co *= 1 + grezza * noise.noise(v.co * (2.2 / r) + Vector((seme * 7.1, seme, 0)))
    bmesh.ops.scale(bm, vec=scala, verts=bm.verts)
    bmesh.ops.translate(bm, vec=c, verts=bm.verts)
    return self.aggiungi(bm, m)


comune.Gruppo.tubo, comune.Gruppo.palla = tubo, palla
import burocrazia_strada as strada  # noqa: E402  (prima questo: azzera la scena, i materiali dopo)
import burocrazia_palazzi as palazzi  # noqa: E402

# tipo di superficie, letto dallo shader
PIENO, TINTA, LUCE, FINESTRA, VETRO = range(5)
colori, vertici, indici, indice = [], array.array("h"), array.array("H"), {}


def aspetto(m):
    k = next(k for k, v in comune._mat.items() if v is m)
    tipo = PIENO
    if m is strada.TINTA:
        tipo = TINTA
    elif m in (strada.FARO, strada.STOP):
        tipo = LUCE
    elif m in (palazzi.LUCE, palazzi.INSEGNA, strada.ACCESO, strada.LAMPADA):
        tipo = FINESTRA
    elif m in (strada.VETRO, palazzi.VETRO):
        tipo = VETRO
    if k[0] not in colori:
        colori.append(k[0])
    return colori.index(k[0]) | tipo << 8


def esporta(nome, g, scala=1.0, corpo=None, giri=0):
    """`corpo` = (semilato, altezza) del muro pieno: le facce nascoste lì dentro non servono.
    `giri` = 180 copia sull'altro lato ciò che sta su una facciata (da vicino si vedono tutte e quattro)."""
    v0, i0, visti, quanti = len(vertici) // 4, len(indici), {}, 0
    for o in g.coll.objects:
        if o.type != "MESH":
            continue
        m, me = aspetto(o.data.materials[0]), o.data
        me.calc_loop_triangles()
        cen = sum((v.co for v in me.vertices), Vector()) / len(me.vertices)
        specchia = giri and corpo and cen.z < corpo[1] - 1 and max(abs(cen.x), abs(cen.y)) > corpo[0] * 0.8
        for giro in ((0, math.pi) if specchia else (0,)):
            r = Matrix.Rotation(giro, 3, "Z")
            pt = [r @ v.co for v in me.vertices]
            for t in me.loop_triangles:
                if corpo and all(max(abs(pt[i].x), abs(pt[i].y)) < corpo[0] - 0.05 and pt[i].z < corpo[1] - 0.05 for i in t.vertices):
                    continue
                if all(pt[i].z < 0.05 for i in t.vertices):      # il fondo, contro terra
                    continue
                for i in t.vertices:
                    p = pt[i] * scala
                    k = (round(p.x * UNITA), round(-p.y * UNITA), round(p.z * UNITA), m)
                    if k not in visti:
                        visti[k] = quanti
                        quanti += 1
                        vertici.extend(k)
                    indici.append(visti[k])
    indice[nome] = (v0, i0, len(indici) - i0)
    assert quanti < 65536
    print("MODELLO", nome, quanti, "vertici", indice[nome][2] // 3, "triangoli")


for nome in palazzi.PALAZZI:
    s, zpx = palazzi.PALAZZI[nome][:2]
    esporta("palazzo." + nome, palazzi.palazzo(nome), 1.0, (s, zpx / palazzi.K), 180)
for nome, fa, _, _ in strada.AUTO:
    g = comune.Gruppo("m_" + nome)
    fa(g)
    esporta("auto." + nome, g)
for i, (tipo, f) in enumerate(strada.ALBERI):
    g = comune.Gruppo("m_albero%d" % i)
    strada.albero(g, tipo, i + 1)
    esporta("albero.%d" % i, g, f)
esporta("ufficio", strada.ufficio(), 1.0, (17, 34), 180)
esporta("casa", strada.casa())
esporta("lampione", strada.lampione())
esporta("transenna", strada.transenna())
for i in range(len(strada.AIUOLE)):
    esporta("aiuola.%d" % i, strada.aiuola(i))

qui = os.path.dirname(os.path.abspath(__file__))
with open(os.path.join(qui, "../src/assets/files/burocrazia/modelli.bin"), "wb") as f:
    f.write(vertici.tobytes() + indici.tobytes())
righe = "\n".join("    '%s': [%d, %d, %d]," % (n, *v) for n, v in indice.items())
with open(os.path.join(qui, "../src/app/pages/burocrazia/burocrazia.modelli.ts"), "w", encoding="utf-8", newline="\n") as f:
    f.write("""// GENERATO da frontend/blender/burocrazia_modelli.py, non modificare a mano.

/** Quanti byte di vertici (8 l'uno) prima degli indici (2 l'uno) in `buro.modelli`. */
export const VERTEX_BYTES = %d;
/** Unità intere dei vertici per unità del mondo. */
export const VERTEX_SCALE = %d;
/** Tavolozza dei colori. */
export const COLORS: readonly string[] = [%s];
/** Modello → primo vertice, primo indice, quanti indici. */
export const MODELS: Readonly<Record<string, readonly [number, number, number]>> = {
%s
};
""" % (len(vertici) * 2, UNITA, ", ".join("'%s'" % c for c in colori), righe))
print("TOTALE", len(vertici) * 2 + len(indici) * 2, "byte,", len(colori), "colori")
