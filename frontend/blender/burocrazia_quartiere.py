"""La pianta di /burocrazia: le vie di un quartiere vero (San Vitale, Bologna) semplificate per il gioco.

python burocrazia_quartiere.py <vie.json> [anteprima.png]

`vie.json` = risposta di Overpass (`way["highway"~...](sud,ovest,nord,est);out geom tags;`) più `c: [lat, lon, dlat, dlon]`.
Le strade del gioco sono larghe quasi un isolato vero: gli incroci troppo vicini si fondono, i vicoli ciechi cadono, gli
isolati enormi si dividono, e una distensione allarga ciò che non ci sta. Resta l'andamento delle vie, non la mappa.
Dati © OpenStreetMap contributors, licenza ODbL: la scritta sta anche nel gioco."""
import json
import math
import os
import sys

import networkx as nx

SCALA = 2.75               # unità del gioco per metro
RITAGLIO = (-330, 480, -400, 400)   # metri attorno al centro: ovest, est, nord, sud
MIN_LATO, MIN_STRADA, MIN_ANGOLO = 215, 185, 52   # incrocio-incrocio, incrocio-strada altrui, gradi fra due vie
AREA_MIN, AREA_MAX = 62000, 165000
QUI = os.path.dirname(os.path.abspath(__file__))


def dist(a, b):
    return math.hypot(a[0] - b[0], a[1] - b[1])


def angolo(o, a, b):
    d = abs(math.atan2(a[1] - o[1], a[0] - o[0]) - math.atan2(b[1] - o[1], b[0] - o[0])) % (2 * math.pi)
    return math.degrees(min(d, 2 * math.pi - d))


def proietta(p, a, b):
    L = dist(a, b) ** 2 or 1
    u = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / L
    return u, (a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u)


def incrociano(a, b, c, d):
    o = lambda p, q, r: (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])
    return o(a, b, c) * o(a, b, d) < 0 and o(c, d, a) * o(c, d, b) < 0


def fondi(G, P, a, b):
    n = (G.degree(a) + 1) / (G.degree(a) + G.degree(b) + 2)
    P[a] = (P[a][0] * n + P[b][0] * (1 - n), P[a][1] * n + P[b][1] * (1 - n))
    for v in list(G[b]):
        if v != a:
            G.add_edge(a, v)
    G.remove_node(b)
    del P[b]


def pulisci(G, P, soglia):
    while True:
        via = [n for n in G if G.degree(n) < 2]
        for n in via:
            G.remove_node(n)
            del P[n]
        if via:
            continue
        for n in list(G):        # un punto di passaggio quasi dritto non serve
            if G.degree(n) == 2:
                a, b = G[n]
                if not G.has_edge(a, b) and angolo(P[n], P[a], P[b]) > 180 - soglia:
                    G.remove_node(n)
                    del P[n]
                    G.add_edge(a, b)
                    break
        else:
            return


def vicini(G, P, lim):
    ns = list(G)
    return min(((dist(P[a], P[b]), a, b) for i, a in enumerate(ns) for b in ns[i + 1:]), default=(1e9, 0, 0)) if ns else (1e9, 0, 0)


def togli_incroci(G, P):
    for (a, b) in list(G.edges):
        for (c, d) in list(G.edges):
            if len({a, b, c, d}) == 4 and G.has_edge(a, b) and G.has_edge(c, d) and incrociano(P[a], P[b], P[c], P[d]):
                togli(G, P, sorted(((a, b), (c, d)), key=lambda e: -dist(P[e[0]], P[e[1]])))
                return togli_incroci(G, P)


def facce(G, P):
    giro = {n: sorted(G[n], key=lambda v: math.atan2(P[v][1] - P[n][1], P[v][0] - P[n][0])) for n in G}
    visti, out = set(), []
    for a in sorted(G):
        for b in giro[a]:
            if (a, b) in visti:
                continue
            f, u, v = [], a, b
            while (u, v) not in visti:
                visti.add((u, v))
                f.append(u)
                k = giro[v].index(u)
                u, v = v, giro[v][k - 1]
            area = sum(P[f[i - 1]][0] * P[f[i]][1] - P[f[i]][0] * P[f[i - 1]][1] for i in range(len(f))) / 2
            out.append((area, f))
    return [(s, f) for s, f in out if s > 0]


def distendi(G, P, giri=700):
    casa, isolati = dict(P), []
    for giro in range(giri):
        F = {n: [(casa[n][0] - P[n][0]) * 0.01, (casa[n][1] - P[n][1]) * 0.01] for n in G}

        def spingi(n, dx, dy, k):
            F[n][0] += dx * k
            F[n][1] += dy * k
        ns = list(G)
        for i, a in enumerate(ns):
            for b in ns[i + 1:]:
                d = dist(P[a], P[b])
                if d < MIN_LATO:
                    k = (MIN_LATO - d) / max(d, 1) * 0.2
                    dx, dy = P[a][0] - P[b][0], P[a][1] - P[b][1]
                    spingi(a, dx, dy, k)
                    spingi(b, -dx, -dy, k)
        for n in ns:
            for a, b in G.edges:
                if n in (a, b):
                    continue
                u, q = proietta(P[n], P[a], P[b])
                d = dist(P[n], q)
                if 0 < u < 1 and d < MIN_STRADA:
                    k = (MIN_STRADA - d) / max(d, 1) * 0.2
                    dx, dy = P[n][0] - q[0], P[n][1] - q[1]
                    spingi(n, dx, dy, k)
                    spingi(a, -dx, -dy, k * (1 - u))
                    spingi(b, -dx, -dy, k * u)
            v = sorted(G[n], key=lambda m: math.atan2(P[m][1] - P[n][1], P[m][0] - P[n][0]))
            for i in range(len(v)):
                a, b = v[i - 1], v[i]
                if a != b and angolo(P[n], P[a], P[b]) < MIN_ANGOLO:
                    dx, dy = P[a][0] - P[b][0], P[a][1] - P[b][1]
                    spingi(a, dx, dy, 0.03)
                    spingi(b, -dx, -dy, 0.03)
        # un isolato troppo piccolo si gonfia
        if giro % 10 == 0:
            isolati = facce(G, P)
        for _, f in isolati:
            v = [P[n] for n in f]
            area = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(v, v[1:] + v[:1])) / 2
            if area < AREA_MIN:
                c = (sum(p[0] for p in v) / len(v), sum(p[1] for p in v) / len(v))
                for n in f:
                    spingi(n, P[n][0] - c[0], P[n][1] - c[1], 0.05 * (1 - area / AREA_MIN))
        for n in ns:
            m = math.hypot(*F[n])
            k = min(1, 12 / m) if m else 0
            P[n] = (P[n][0] + F[n][0] * k, P[n][1] + F[n][1] * k)


def togli(G, P, vie):
    """Toglie la prima via che si può togliere senza dividere il quartiere."""
    ponti = {frozenset(e) for e in nx.bridges(G)}
    G.remove_edge(*next(e for e in vie if frozenset(e) not in ponti))
    pulisci(G, P, 25)


def posto(P, f):
    """Distanza dalle vie del punto più interno dell'isolato."""
    v = [P[n] for n in f]
    x0, x1, y0, y1 = min(p[0] for p in v), max(p[0] for p in v), min(p[1] for p in v), max(p[1] for p in v)
    best = 0
    for i in range(1, 16):
        for k in range(1, 16):
            p = (x0 + (x1 - x0) * i / 16, y0 + (y1 - y0) * k / 16)
            dentro, d = False, 1e9
            for a, b in zip(v, v[1:] + v[:1]):
                if (a[1] > p[1]) != (b[1] > p[1]) and p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]:
                    dentro = not dentro
                u, q = proietta(p, a, b)
                d = min(d, dist(p, a if u < 0 else b if u > 1 else q))
            if dentro:
                best = max(best, d)
    return best


def difetti(G, P):
    out = [(a, b) for a, b in G.edges if dist(P[a], P[b]) < MIN_LATO * 0.8]
    for n in G:
        for a, b in G.edges:
            if n not in (a, b):
                u, q = proietta(P[n], P[a], P[b])
                if 0 < u < 1 and dist(P[n], q) < MIN_STRADA * 0.8:
                    out.append((a, b))
        v = list(G[n])
        out += [max(((n, a), (n, b)), key=lambda e: dist(P[e[0]], P[e[1]])) for i, a in enumerate(v) for b in v[i + 1:] if angolo(P[n], P[a], P[b]) < MIN_ANGOLO * 0.8]
    return out


def dividi(G, P):
    """Una via nuova in mezzo all'isolato troppo grande, fra i punti medi di due lati lontani."""
    for s, f in sorted(facce(G, P), reverse=True):
        if s < AREA_MAX:
            return False
        n, best = len(f), None
        lati = [(f[i - 1], f[i]) for i in range(n)]
        mezzi = [((P[a][0] + P[b][0]) / 2, (P[a][1] + P[b][1]) / 2) for a, b in lati]
        punti = [(m, e) for m, e in zip(mezzi, lati) if dist(P[e[0]], P[e[1]]) > MIN_LATO * 1.7] + [(P[v], v) for v in f if G.degree(v) < 4]
        for i, (p, e) in enumerate(punti):
            for q, g in punti[i + 1:]:
                if isinstance(e, int) and isinstance(g, int) and (G.has_edge(e, g)):
                    continue
                if (isinstance(e, int) and not isinstance(g, int) and e in g) or (isinstance(g, int) and not isinstance(e, int) and g in e):
                    continue
                if any(incrociano(p, q, P[a], P[b]) for a, b in lati if a not in (e, g) and b not in (e, g) and (a, b) not in (e, g)):
                    continue
                d = dist(p, q)
                c = ((p[0] + q[0]) / 2, (p[1] + q[1]) / 2)
                m = (sum(P[v][0] for v in f) / n, sum(P[v][1] for v in f) / n)
                voto = d + 2 * dist(c, m)
                if d > MIN_LATO and (best is None or voto < best[0]):
                    best = (voto, p, e, q, g)
        if not best:
            continue
        ids = []
        for p, e in (best[1:3], best[3:5]):
            if isinstance(e, int):
                ids.append(e)
            else:
                k = max(G) + 1
                P[k] = p
                G.remove_edge(*e)
                G.add_edge(e[0], k)
                G.add_edge(k, e[1])
                ids.append(k)
        G.add_edge(*ids)
        return True
    return False


def main():
    j = json.load(open(sys.argv[1]))
    la, lo = j["c"][:2]
    o, e, n, s = RITAGLIO
    G, P, ids = nx.Graph(), {}, {}
    for w in j["elements"]:
        prima = None
        for g in w["geometry"]:
            x, y = (g["lon"] - lo) * 111320 * math.cos(math.radians(la)), (la - g["lat"]) * 110540
            if not (o < x < e and n < y < s):
                prima = None
                continue
            k = ids.setdefault((g["lat"], g["lon"]), len(ids))
            P[k] = (x * SCALA, y * SCALA)
            G.add_node(k)
            if prima is not None and prima != k:
                G.add_edge(prima, k)
            prima = k
    pulisci(G, P, 25)
    while (v := vicini(G, P, 0))[0] < MIN_LATO * 0.72:
        fondi(G, P, v[1], v[2])
    togli_incroci(G, P)
    pulisci(G, P, 25)
    G.remove_nodes_from([k for c in list(nx.connected_components(G))[0:] if len(c) < len(G) / 2 for k in c])
    P = {k: P[k] for k in G}
    for _ in range(60):
        distendi(G, P, 40)
        togli_incroci(G, P)
        d = difetti(G, P)
        if d:
            togli(G, P, sorted(set(d), key=d.count, reverse=True))
            continue
        if not dividi(G, P):
            break
    distendi(G, P, 300)
    togli_incroci(G, P)
    pulisci(G, P, 12)
    G = nx.convert_node_labels_to_integers(G, label_attribute="v")
    P = {k: P[G.nodes[k]["v"]] for k in G}
    x0, y0 = min(p[0] for p in P.values()), min(p[1] for p in P.values())
    P = {k: (round(p[0] - x0), round(p[1] - y0)) for k, p in P.items()}
    F = facce(G, P)
    lati = [dist(P[a], P[b]) for a, b in G.edges]
    gradi = [G.degree(n) for n in G]
    print("%d incroci, %d vie, %d isolati, %dx%d, lati %d-%d, gradi %s, connesso %s, difetti %d, posto minimo %d" % (
        len(G), G.number_of_edges(), len(F), max(p[0] for p in P.values()), max(p[1] for p in P.values()), min(lati), max(lati),
        {g: gradi.count(g) for g in set(gradi)}, nx.is_connected(G), len(difetti(G, P)), min(posto(P, f) for _, f in F)))
    righe = lambda v: ",\n    ".join(", ".join("[%s]" % ", ".join(map(str, t)) for t in v[i:i + 10]) for i in range(0, len(v), 10))
    with open(os.path.join(QUI, "..", "src", "app", "pages", "burocrazia", "burocrazia.quartiere.ts"), "w", encoding="utf8", newline="\n") as f:
        f.write("// GENERATO da frontend/blender/burocrazia_quartiere.py, non modificare a mano.\n"
                "// Andamento delle vie di San Vitale, Bologna: dati © OpenStreetMap contributors (licenza ODbL), semplificati per il gioco.\n\n"
                "/** Incroci: [x, y] in unità del mondo. */\nexport const JUNCTIONS: readonly (readonly [number, number])[] = [\n    %s,\n];\n"
                "/** Vie: coppie di incroci. */\nexport const STREETS: readonly (readonly [number, number])[] = [\n    %s,\n];\n"
                "/** Isolati: incroci del contorno, in giro. */\nexport const BLOCKS: readonly (readonly number[])[] = [\n    %s,\n];\n" % (
                    righe([P[k] for k in sorted(P)]), righe(sorted(G.edges)), righe([f for _, f in F])))
    if len(sys.argv) > 2:
        from PIL import Image, ImageDraw
        k = 0.34
        im = Image.new("RGB", (int(max(p[0] for p in P.values()) * k) + 80, int(max(p[1] for p in P.values()) * k) + 80), "#8fbf72")
        d = ImageDraw.Draw(im)
        q = {n: (p[0] * k + 40, p[1] * k + 40) for n, p in P.items()}
        for a, b in G.edges:
            d.line((q[a], q[b]), fill="#666d7a", width=int(106 * k))
        for n, p in q.items():
            r = 53 * k
            d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill="#666d7a")
            d.text((p[0] - 6, p[1] - 5), str(n), fill="white")
        im.save(sys.argv[2])


main()
