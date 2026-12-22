"""Umarell e operaio: i personaggi animati di /umarell. blender -b -P umarell_persone.py -- <cartella> [prefissi]

I nomi dei fotogrammi sono <chi>.<gesto>.<n>: la scena li legge dal manifest e ne fa le animazioni."""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from comune import *  # noqa: E402,F403
import personaggi as P  # noqa: E402

sc = scena(campioni=48, sole=2.4, cielo=0.72, dir_sole=(-0.25, -1.0, 0.9))
contorno_cycles(P)
sc.cycles.transparent_max_bounces = 16
V = Vector


def coppola(name, spec, hr, sxy, ov, coll, on):
    """La coppola: una calotta schiacciata che scende sulla fronte, con la visiera corta."""
    m = P.mat(name + "_coppola", "#7a5f3e", 0.95, bump=0.02)
    c = P.uv_sphere(name + "_coppola", hr * 1.08, (1.0, 1.08, 0.5), (0, hr * 0.02, hr * 0.7), m, 48, 24, coll)
    P.add_outline(c, 0.009)
    v = P.uv_sphere(name + "_visiera", hr * 0.72, (1.0, 0.8, 0.14), (0, -hr * 0.76, hr * 0.64), m, 32, 16, coll)
    v.rotation_euler = (0.22, 0, 0)
    P.add_outline(v, 0.007)
    b = P.uv_sphere(name + "_bottone", hr * 0.09, (1, 1, 0.6), (0, 0, hr * 1.22), m, 16, 8, coll)
    baffi = P.mat(name + "_baffi", "#f3f1ea", 0.9)
    fuori = [c, v, b]
    for x in (-1, 1):
        o = P.uv_sphere(name + "_baffo", hr * 0.2, (1.25, 0.5, 0.55), on(x * hr * 0.17, -hr * 0.235, hr * 0.03), baffi, 24, 12, coll)
        o.rotation_euler = (0, x * 0.35, 0)
        P.add_outline(o, 0.005)
        fuori.append(o)
    for x in (-1, 1):                              # sopracciglia: solo nei ritratti, sotto la coppola non si vedrebbero
        o = P.uv_sphere(name + "_ciglio" + "SD"[x > 0], hr * 0.15, (1.5, 0.5, 0.42), on(x * hr * 0.36, hr * 0.36, hr * 0.05), baffi, 24, 12, coll)
        P.add_outline(o, 0.005)
        o.hide_render = True
        fuori.append(o)
    return fuori


def casco(name, spec, hr, sxy, ov, coll, on):
    m = P.mat(name + "_casco", "#ffc61a", 0.35)
    c = P.uv_sphere(name + "_casco", hr * 1.16, (1.0, 1.08, 0.86), (0, 0, hr * 0.42), m, 48, 24, coll)
    t = P.cyl_obj(name + "_tesa", hr * 1.22, hr * 1.28, hr * 0.1, (0, -hr * 0.1, hr * 0.42), m, coll)
    P.add_outline(c, 0.012)
    return [c, t]


def polsi(ch, su=0.0):
    """Mani dietro la schiena, una nell'altra: la posa dell'umarell."""
    z = ch["J"]["wri.L"].z + 0.075 + su
    return {"L": V((0.055, 0.235, z)), "R": V((-0.05, 0.25, z + 0.02))}


GOMITI = {"L": V((0.35, 0.1, 0.2)), "R": V((-0.35, 0.1, 0.2))}


def mescola(a, b, t):
    t = max(0.0, min(1.0, t))
    t = t * t * (3 - 2 * t)
    return a.lerp(b, t)


def corredo(name, spec, c):
    """Quello che un umarell di oggi si porta al cantiere: gilet catarifrangente sopra la camicia, borsello a
    tracolla, giornale sotto il braccio, calzini bianchi nei sandali."""
    J, R, rig, coll = c["J"], c["R"], c["rig"], c["coll"]
    hz, uz, w = J["hip_c"].z, J["upchest"].z, c["w"]
    fuori = []
    giallo, banda = P.mat("gilet", "#cfe01c", 0.8), P.mat("banda", "#dfe4e6", 0.5)
    prof = [(0.0, hz - 0.13), (0.205 * w, hz - 0.13), (0.215 * w, hz - 0.02), (0.205 * w, J["spine"].z + 0.03),
            (0.195 * w, J["chest"].z), (0.185 * w, uz - 0.03), (0.13, uz + 0.045), (0.085, uz + 0.07)]
    fuori.append(P.garment(name + "_gilet", prof, giallo, rig, coll, 1.0, 0.86))
    for z, r in ((hz + 0.02, 0.219), (J["chest"].z - 0.06, 0.205)):
        fuori.append(P.garment(name + "_banda", [(r * w, z), (r * w, z + 0.022), (r * w, z + 0.045)], banda, rig, coll, 1.0, 0.86))
    # camicia: bottoni e apertura del gilet
    apre = P.mat("apertura", "#b9c714", 0.8)
    o = P.box_obj(name + "_apertura", (0.012, 0.012, 0.46), (0, -0.184 * w, hz + 0.13), apre, coll, rot=(-0.05, 0, 0))
    P.bone_child(o, rig, "spine")
    # borsello: tracolla dalla spalla destra al fianco sinistro
    cuoio = P.mat("borsello", "#7a4a2a", 0.6)
    pts = [(-0.10, 0.06, uz + 0.10), (-0.13, -0.09, uz + 0.075), (-0.07, -0.215, uz - 0.08), (0.06, -0.245, J["chest"].z - 0.10), (0.20, -0.20, hz + 0.06), (0.275, -0.03, hz - 0.05)]
    o = P.tube_curve(name + "_tracolla", pts, 0.013, cuoio, coll)
    P.bone_child(o, rig, "chest")
    b = P.box_obj(name + "_borsello", (0.07, 0.21, 0.17), (0.275, -0.02, hz - 0.12), cuoio, coll)
    m = b.modifiers.new("s", "BEVEL"); m.width = 0.02; m.segments = 3
    f = P.box_obj(name + "_fibbia", (0.02, 0.05, 0.03), (0.312, -0.02, hz - 0.12), P.mat("ottone", "#d9b24a", 0.3), coll)
    for o in (b, f):
        P.bone_child(o, rig, "hips")
    # giornale arrotolato nella mano sinistra
    carta = P.mat("giornale", "#f1ece0", 0.9)
    p = J["hand.L"]
    g = P.cyl_obj(name + "_giornale", 0.036, 0.036, 0.36, (p.x, p.y - 0.03, p.z), carta, coll, rot=(math.pi / 2, 0, 0))
    P.add_outline(g, 0.007)
    rosa = P.cyl_obj(name + "_testata", 0.0375, 0.0375, 0.07, (p.x, p.y - 0.11, p.z), P.mat("rosa", "#ef9f97", 0.9), coll, rot=(math.pi / 2, 0, 0))
    for o in (g, rosa):
        P.bone_child(o, rig, "hand.L")
    # sandali: due fasce e la suola sul calzino bianco
    for s in ("L", "R"):
        a, t = J["ank." + s], J["toe." + s]
        suola = P.box_obj(name + "_suola", (0.115, 0.25, 0.022), (a.x, (a.y + t.y) / 2 - 0.005, 0.008), cuoio, coll)
        z1 = P.box_obj(name + "_fascia", (0.112, 0.035, 0.085), (a.x, t.y + 0.035, 0.052), cuoio, coll)
        z2 = P.box_obj(name + "_fascia", (0.108, 0.03, 0.105), (a.x, a.y - 0.035, 0.062), cuoio, coll)
        for o in (suola, z1, z2):
            m = o.modifiers.new("s", "BEVEL"); m.width = 0.014; m.segments = 2
            P.bone_child(o, rig, "foot." + s)
    return fuori


def umarell():
    ch = P.make_character("umarell", {
        "age": "adult", "width": 1.16, "height": 0.92, "head": 1.18, "corpo": "uomo", "skin": "#eab892",
        "hair": "#eceae4", "hair_style": "bald", "naso": 1.9, "glasses": True,
        "top": "#4f86b8", "legs": "#b59a6c", "shoes": "#f4f2ea", "testa_extra": coppola, "corpo_extra": corredo,
    })
    rig = ch["rig"]
    J = ch["J"]
    d = (J["hand.R"] - J["wri.R"]).normalized()
    # vertici già al loro posto (origine a zero): bone_child tiene conto della sola posizione dell'oggetto
    dito = P.uv_sphere("umarell_dito", 0.021, (1, 1, 3.4), (0, 0, 0), bpy.data.materials["umarell_pelle"], 16, 12)
    dito.data.transform(Matrix.Translation(J["hand.R"] + d * 0.075 + V((0, -0.02, 0))) @ d.to_track_quat("Z", "Y").to_matrix().to_4x4())
    P.add_outline(dito, 0.007)
    bpy.context.view_layer.update()
    P.bone_child(dito, rig, "hand.R")
    rig.rotation_euler = (0, 0, math.radians(GIRO))    # quasi di profilo: guarda il cantiere, ma la faccia si vede
    ris = polsi(ch)
    spalla = J["sh.R"]
    punta = V((-0.16, -0.62, spalla.z - 0.07))        # il braccio verso il cantiere, all'altezza della spalla
    alto = V((-0.46, 0.02, spalla.z + 0.42))
    fianco = V((-0.36, -0.12, J["hip_c"].z + 0.12))
    mento = V((-0.07, -0.27, J["neck1"].z - 0.03))
    piedi = {"L": J["ank.L"] + V((0.03, -0.02, 0)), "R": J["ank.R"] + V((-0.03, 0.05, 0))}

    rotolo = [o for o in bpy.data.objects if "_giornale" in o.name or "_testata" in o.name]

    def foto(nome, mani=None, gomiti=None, bacino=V((0, 0, 0)), schiena=0.10, testa=(0.05, 0, 0), umore="neutral"):
        if not richiesto(nome):
            return
        P.pose(ch, hands=mani or ris, feet=piedi, hips=bacino, spine=schiena, head=(testa[0] - 0.14, testa[1], testa[2]), mood=umore, elbows=gomiti or GOMITI)
        dito.hide_render = not (nome.startswith("uma.critica") and nome[-1] in "12345678")
        for o in rotolo:                               # con le mani sulle orecchie spunterebbe dalla testa
            o.hide_render = nome.startswith("uma.rumore")
        bpy.context.view_layer.update()
        scatta(nome, 190, 205, 80, 180, 84, res=2.4)

    tau = math.tau
    # aspetta: respira, molleggia appena e gira la testa a controllare (ciclo)
    for i in range(10):
        a = tau * i / 10
        foto("uma.fermo.%d" % i, mani=polsi(ch, 0.006 * math.sin(a)), bacino=V((0.012 * math.sin(a), 0, -0.006 + 0.006 * math.cos(a))),
             schiena=0.10 + 0.012 * math.sin(a), testa=(0.05 + 0.05 * math.sin(a), 0.22 * math.sin(a), 0))
    # critica: il braccio esce, punta il cantiere, dà tre colpetti e torna dietro la schiena
    corsa = [0.35, 0.8, 1.0, 1.0, 1.0, 1.0, 1.0, 0.8, 0.45, 0.1]
    for i, k in enumerate(corsa):
        su = (0.07 if i % 2 else -0.05) if k == 1.0 else 0
        via = mescola(ris["R"], fianco, k * 2) if k < 0.5 else mescola(fianco, punta + V((0, 0, su)), k * 2 - 1)
        foto("uma.critica.%d" % i, mani={"L": ris["L"], "R": via}, gomiti={"L": GOMITI["L"], "R": V((-0.3, 0.1, 0.1))},
             bacino=V((0, -0.03 * k, 0)), schiena=0.10 + 0.10 * k, testa=(0.04 - 0.05 * k + (0.05 if su > 0 else 0), 0, 0),
             umore="open" if k > 0.5 and i % 2 else "angry")
    # perfetta: pugno alzato, contento
    for i, k in enumerate([0.4, 0.85, 1.0, 1.0, 1.0, 1.0, 1.0, 0.75, 0.4, 0.1]):
        su = (0.08 if i % 2 else -0.04) if k == 1.0 else 0
        via = mescola(ris["R"], fianco, k * 2) if k < 0.5 else mescola(fianco, alto + V((0, 0, su)), k * 2 - 1)
        foto("uma.perfetta.%d" % i, mani={"L": ris["L"], "R": via}, gomiti={"L": GOMITI["L"], "R": V((-0.4, 0, 0.3))},
             bacino=V((0, 0, 0.012 if su > 0 else 0)), schiena=0.10 - 0.10 * k, testa=(-0.12 * k, 0, 0), umore="joy" if k > 0.5 else "happy")
    # sbagliato: "ma va'!", il braccio parte dal petto e manda tutti a quel paese
    petto, via_da = V((-0.02, -0.34, J["chest"].z)), V((-0.62, 0.06, spalla.z + 0.30))
    for i, k in enumerate([0.0, 0.0, 0.5, 1.0, 1.0, 1.0, 0.9, 0.0, 0.5, 1.0]):
        foto("uma.sbaglio.%d" % i, mani={"L": ris["L"], "R": mescola(petto, via_da, k)}, gomiti={"L": GOMITI["L"], "R": V((-0.35, 0.1, 0.0))},
             bacino=V((0, 0.02 * k, 0)), schiena=0.14 - 0.10 * k, testa=(0.02 - 0.06 * k, -0.35 * k, 0), umore="open" if 0.4 < k and i % 3 else "angry")
    # cicli per le battute: durano quanto la voce, la bocca si apre e si chiude
    orecchi = {"L": V((0.27, -0.02, J["neck1"].z + 0.2)), "R": V((-0.27, -0.02, J["neck1"].z + 0.2))}
    for i in range(6):
        a = tau * i / 6
        s, c = math.sin(a), math.cos(a)
        parla = i % 2 == 0
        # ai miei tempi: guarda in alto e la mano racconta all'indietro
        foto("uma.ricordo.%d" % i, mani={"L": ris["L"], "R": V((-0.40 - 0.06 * c, -0.20 + 0.05 * s, spalla.z + 0.16 + 0.07 * s))},
             gomiti={"L": GOMITI["L"], "R": V((-0.35, 0.05, 0.0))}, schiena=0.0, testa=(-0.16 + 0.03 * s, -0.12, 0.05 * s), umore="open" if parla else "smug")
        # polvere: sventola la mano davanti al naso, l'altra al petto
        foto("uma.polvere.%d" % i, mani={"L": petto + V((0.06, 0, -0.02)), "R": V((-0.02 - 0.20 * c, -0.46, J["neck1"].z + 0.10))},
             gomiti={"L": V((0.25, 0, 0.0)), "R": V((-0.35, 0, 0.0))}, schiena=0.12 + 0.05 * s, bacino=V((0, 0.02, 0)), testa=(0.12 + 0.04 * s, 0.16 * c, 0), umore="open" if parla else "sad")
        # rumore: si tappa le orecchie
        foto("uma.rumore.%d" % i, mani=orecchi, gomiti={"L": V((0.5, 0, 0.1)), "R": V((-0.5, 0, 0.1))},
             schiena=0.08 + 0.02 * s, testa=(0.10, 0.18 * s, 0), umore="open" if parla else "smug")
        # furia: i pugni battono l'aria
        foto("uma.furia.%d" % i, mani={"L": V((0.24, -0.40, spalla.z + 0.02 + 0.13 * c)), "R": V((-0.24, -0.40, spalla.z + 0.02 - 0.13 * c))},
             gomiti={"L": V((0.35, 0.05, -0.1)), "R": V((-0.35, 0.05, -0.1))}, schiena=0.16, bacino=V((0, -0.02, 0.008 * c)), testa=(0.0 + 0.05 * s, 0, 0), umore="open" if parla else "angry")
    # finito: applaude (ciclo)
    for i in range(6):
        ap = 0.5 + 0.5 * math.cos(tau * i / 6)
        z = J["chest"].z + 0.02
        foto("uma.applauso.%d" % i, mani={"L": V((0.035 + 0.2 * ap, -0.36, z)), "R": V((-0.035 - 0.2 * ap, -0.36, z + 0.02))},
             gomiti={"L": V((0.2, 0, 0.1)), "R": V((-0.2, 0, 0.1))}, schiena=0.04, bacino=V((0, 0, 0.008 * ap)),
             testa=(-0.04 + 0.05 * ap, 0, 0), umore="joy")
    # la faccia accanto al fumetto: una per umore, girata verso le parole. A pochi pixel contano le sopracciglia
    # e la bocca, quindi qui la coppola sta più su e i baffi si alzano quando grida
    def pezzi(parte):
        return [o for o in bpy.data.objects if o.name.startswith("umarell" + parte)]
    rig.rotation_euler = (0, 0, math.radians(20))
    dito.hide_render = True
    inquadra((0, -1, 0.12), 20)
    fermi = {o.name: (o.location.copy(), o.rotation_euler.copy(), o.scale.copy()) for q in ("_coppola", "_visiera", "_bottone", "_baffo", "_ciglio", "_bocca") for o in pezzi(q)}
    #         sopracciglia: inclinazione, altezza   baffi   bocca   testa
    ritratti = {"neutral": (0.0, 0.0, 0.0, 1.0, (0, 0, 0)), "angry": (0.38, -0.01, 0.0, 1.3, (0.1, 0, 0)), "smug": (-0.12, 0.03, 0.01, 1.3, (-0.12, 0, 0.16)),
                "sad": (-0.55, 0.02, 0.0, 1.2, (0.12, 0, -0.14)), "joy": (-0.2, 0.05, 0.03, 1.3, (-0.06, 0, 0.05)), "open": (0.38, 0.015, 0.035, 1.5, (0, 0, 0))}
    for umore, (piega, su, baffo, bocca, testa) in ritratti.items():
        P.pose(ch, hands=ris, feet=piedi, hips=V((0, 0, 0)), spine=0.02, head=testa, mood=umore, elbows=GOMITI)
        for nome, (luogo, giro, scala) in fermi.items():
            o = bpy.data.objects[nome]
            o.location, o.rotation_euler, o.scale = luogo.copy(), giro.copy(), scala.copy()
            if "_ciglio" in nome:
                o.hide_render = False
                o.location.z += su
                o.rotation_euler.y += piega * (-1 if "_ciglioD" in nome else 1)
            elif "_baffo" in nome:
                o.location.z += baffo
            elif "_bocca" in nome:
                c = sum((V(q) for q in o.bound_box), V((0, 0, 0))) / 8        # cresce sul posto, non dal centro della testa
                o.matrix_basis = o.matrix_basis @ Matrix.Translation(c) @ Matrix.Scale(bocca, 4) @ Matrix.Translation(-c)
            else:
                o.location.z += 0.07
        bpy.context.view_layer.update()
        scatta("faccia." + umore, 96, 96, 48, 284, 150, res=2.0)
    for o in bpy.data.objects:
        if o.name.startswith("umarell"):
            o.hide_render = True


def operaio():
    ch = P.make_character("operaio", {
        "age": "adult", "width": 1.0, "height": 0.9, "head": 1.25, "skin": "#d99e74", "hair": "#2a1a12", "hair_style": "short",
        "top": "#ff7a1a", "legs": "#2f4a7a", "shoes": "#2a2320", "testa_extra": casco,
    })
    rig = ch["rig"]
    J = ch["J"]
    banda = P.mat("banda", "#f4f4e6", 0.4, emit=0.25)
    for z in (0.02, -0.13):
        o = P.cyl_obj("operaio_banda", 0.178, 0.178, 0.035, (0, 0, J["chest"].z + z), banda, bpy.context.scene.collection)
        o.scale = (1.0, 0.79, 1)
        P.bone_child(o, rig, "chest")
    ferro = P.mat("cazzuola", "#a9b2bb", 0.3)
    c = P.box_obj("operaio_cazzuola", (0.10, 0.17, 0.02), J["hand.R"] + V((0, -0.14, -0.03)), ferro, bpy.context.scene.collection)
    P.bone_child(c, rig, "hand.R")
    # due versi: "s" guarda la facciata di sinistra, "d" quella di destra (vista da terra)
    for verso, giro in (("s", -45), ("d", 45)):
        rig.rotation_euler = (0, 0, math.radians(giro))
        for i in range(8):
            n = "operaio.%s.%d" % (verso, i)
            if not richiesto(n):
                continue
            a = math.tau * i / 8
            P.pose(ch, hands={"L": V((0.2, -0.34, J["chest"].z - 0.05)), "R": V((-0.12, -0.38 - 0.05 * math.sin(a), J["chest"].z + 0.03 + 0.17 * math.cos(a)))},
                   hips=V((0, 0, 0.012 * math.cos(a))), spine=0.10 + 0.04 * math.sin(a), head=(0.06 + 0.05 * math.sin(a), 0, 0), mood="neutral")
            bpy.context.view_layer.update()
            scatta(n, 44, 54, 22, 46, 24, res=2.4)


GIRO = 52
inquadra((0, -1, 0.2), 20)       # da vicino e quasi alla sua altezza
umarell()
inquadra((0, -1, -0.12), 20)     # lui invece sta in alto, sui solai
operaio()
