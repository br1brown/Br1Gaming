"""Le immagini dei generatori, in stile corporate piatto. blender -b -P generatori.py -- <cartella> [nomi]

Per ognuno due disegni diversi con lo stesso soggetto: `<nome>.png` quadrato (`mini_<nome>`, un primo piano che si
legge anche a 48 px) e `<nome>-og.png` 1200×630 (`<nome>`, la scena intera, l'anteprima quando si condivide)."""
import math
import os
import random
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from corporate import *  # noqa: E402,F403

ARG = sys.argv[sys.argv.index("--") + 1:]
CARTELLA, SOLO = ARG[0], ARG[1:]
BLU, NOTTE, CARTA = "#2f5bea", "#1b2340", "#f7f4ec"


def fondo(c, disco=None, x=0, y=60, r=330):
    riquadro(-2000, -1500, 2000, 1500, c)
    if disco:
        ellisse(x, y, r, r, disco)


def pianta(x, y, k, c, c2):
    """La pianta d'ordinanza delle illustrazioni aziendali."""
    with Gruppo(x, y, 0, k):
        for a, l in ((-38, 210), (-12, 280), (16, 260), (42, 190)):
            with Gruppo(0, 0, -a):
                macchia([(0, 0, 1), (-34, l * .45), (0, l, 1), (34, l * .45)], c if a < 0 else c2)
                tratto([(0, 10), (0, l * .8)], 4, scuro(c, 0.8))
        poligono([(-52, 20), (52, 20), (38, -90), (-38, -90)], "#ffffff")
        riquadro(-58, 6, 58, 30, "#e7e3da", 6)


def grafico(x, y, k, c, c2):
    with Gruppo(x, y, 0, k):
        riquadro(-130, -100, 130, 100, "#ffffff", 16)
        for i, h in enumerate((40, 70, 55, 105, 140)):
            riquadro(-104 + i * 43, -80, -76 + i * 43, -80 + h, c if i < 4 else c2, 5)


def collo(pelle, y=0):
    tratto([(0, y + 40), (0, y - 90)], 92, scuro(pelle, 0.8), liscio=False)


def busto(c, larghe=225, giu=-640, stretto=0.84):
    macchia([(-60, -66, 1), (60, -66, 1), (150, -88), (larghe, -150), (larghe + 14, -260), (larghe * stretto + 12, giu, 1),
             (-larghe * stretto - 12, giu, 1), (-larghe - 14, -260), (-larghe, -150), (-150, -88)], c)


def ombra_busto(c, larghe=225):
    macchia([(-60, -66, 1), (-20, -74), (-60, -260), (-70, -640, 1), (-larghe * .84 - 12, -640, 1), (-larghe - 14, -260), (-larghe, -150), (-150, -88)], scuro(c, 0.88))


def giacca(c, camicia, cravatta=None):
    busto(c)
    ombra_busto(c)
    poligono([(-62, -58), (62, -58), (0, -400)], camicia)
    if cravatta:
        poligono([(-20, -84), (20, -84), (14, -116), (-14, -116)], cravatta)
        poligono([(-14, -116), (14, -116), (30, -320), (0, -372), (-30, -320)], cravatta)
        for i in range(4):
            poligono([(-17 - i * 2.4, -160 - i * 42), (17 + i * 2.4, -140 - i * 42), (18 + i * 2.4, -152 - i * 42), (-18 - i * 2.4, -172 - i * 42)], scuro(cravatta, 1.3))
    poligono([(-62, -58), (-20, -92), (-40, -120), (-86, -80)], scuro(camicia, 0.93))
    poligono([(62, -58), (20, -92), (40, -120), (86, -80)], scuro(camicia, 0.97))
    poligono([(-70, -62), (0, -410), (-54, -300), (-118, -236), (-92, -216), (-122, -84)], scuro(c, 1.32))
    poligono([(70, -62), (0, -410), (54, -300), (118, -236), (92, -216), (122, -84)], scuro(c, 1.32))
    ellisse(0, -460, 9, 9, scuro(c, 1.6))


def incel():
    """L'elegantone col mattone: ne sta per scagliare uno, ma con garbo."""
    fondo("#ffd166", "#ffe29a", -40)
    pianta(-560, -260, 1.2, "#2f9e78", "#4fbf96")
    grafico(520, 230, 1.0, "#9db7f5", "#ff6b57")
    with Gruppo(-40, 0):
        braccio((-190, -170), (-262, -380), (-250, -640), scuro("#27345e", .85), 110, 90)
        collo("#f0bf9b")
        giacca("#27345e", "#d6e6fb", "#3f73d8")
        with Gruppo(0, 150, 3):
            volto("#f0bf9b", "#4a2f22", "ciuffo", "fessura", ((-4, 8), (0, 16)), "ghigno", barba="#5d3d2c", gira=0.25)
        braccio((200, -180), (300, -430), (330, -200), "#27345e", 112, 78)
        riquadro(292, -196, 368, -172, "#ffffff", 8)
        with Gruppo(332, -140, -6):
            macchia([(-32, -40), (-44, 10), (-30, 34), (34, 34), (44, 6), (30, -40)], "#f0bf9b")
            riquadro(-112, 34, 112, 132, "#d2643c", 6)
            riquadro(-112, 34, 112, 50, "#b04d2b", 6)
            for i in range(4):
                for j in range(2):
                    riquadro(-98 + i * 50, 56 + j * 36, -62 + i * 50, 84 + j * 36, "#7c2f1a", 5)
            for x in (-34, -10, 14, 38):
                tratto([(x, 22), (x + 2, 52)], 21, "#f0bf9b", 17)
            tratto([(-44, 6), (-62, 46)], 23, "#f0bf9b", 18)


def antiveg():
    """Ha appena sentito la parola «tofu»."""
    fondo("#7bd3a8", "#a5e6c6")
    for x, y, r in ((-560, 180, -20), (540, 230, 24), (-470, -230, 14)):       # carote e insalata: il nemico
        with Gruppo(x, y, r, 1.15):
            for a in (-26, 0, 26):
                with Gruppo(0, 74, a):
                    macchia([(0, 0, 1), (-16, 40), (0, 88, 1), (16, 40)], "#2f9e5f")
            macchia([(-40, 66), (0, 82), (40, 66), (24, -30), (0, -130), (-24, -30)], "#ff8a3d")
            for i in (0, 1, 2):
                tratto([(-22 + i * 9, 34 - i * 40), (2 + i * 5, 30 - i * 40)], 5, "#d96a22")
    p = "#f2b795"
    collo(p)
    busto("#ffffff", 238)
    ombra_busto("#eef1f6", 238)
    macchia([(-70, -56, 1), (70, -56, 1), (44, -106), (0, -122), (-44, -106)], scuro(p, .84))
    tratto([(-70, -60), (-44, -108), (0, -124), (44, -108), (70, -60)], 13, "#dfe5ee")
    with Gruppo(0, 150, -4):
        volto("#f59a7f", "#5b3a28", "rasato", "fessura", (-17, -10), "denti")
        for s in (-1, 1):
            tratto([(s * 10, 50), (s * 6, 34)], 6, "#c9553f")
        tratto([(66, 108), (74, 92), (64, 82), (72, 66)], 6, "#d9624a")      # la vena
    for s in (-1, 1):
        with Gruppo(0, 0, 0, 1, s):
            braccio((216, -180), (330, -400), (300, -190), p, 90, 62)
            tratto([(206, -168), (266, -286)], 122, "#ffffff" if s > 0 else "#dfe5ee", 116)
            with Gruppo(300, -146, -6, 1.3):
                pugno(p)
            for a in (-34, 0, 34):                                   # i pugni tremano
                with Gruppo(300, -146, a):
                    tratto([(0, 78), (0, 104)], 9, "#1f2233")
    for x, y, a in ((-180, 330, 25), (0, 372, 0), (180, 330, -25)):
        with Gruppo(x, y, a):
            tratto([(0, 0), (0, 46)], 13, "#1f2233")


def locali():
    """Lo spritz del centro, in formato divinità."""
    fondo("#2b2f5b", "#3a4079", 0, 40, 360)
    for i, (x, h, c) in enumerate(((-820, 330, "#1f2346"), (-640, 430, "#232850"), (-450, 300, "#1f2346"), (400, 380, "#232850"), (590, 300, "#1f2346"), (760, 440, "#232850"))):
        riquadro(x - 100, -700, x + 100, -260 + h, c)
        for a in range(3):
            for b in range(5):
                if (a * 3 + b * 5 + i) % 4:
                    riquadro(x - 72 + a * 54, -250 + h - 70 - b * 70, x - 42 + a * 54, -250 + h - 32 - b * 70, "#ffd166" if (a + b + i) % 3 else "#46508f", 4)
    for i in range(11):                                       # le lucine del dehors
        x = -900 + i * 180
        ellisse(x, 316 - 34 * math.cos(i * 1.9) - 14, 13, 18, ("#ffd166", "#ff6b57", "#7bd3a8")[i % 3])
    tratto([(-900 + i * 90, 340 - 34 * math.cos(i * .95)) for i in range(21)], 6, "#565fa5")
    ellisse(0, -400, 150, 24, "#dfe9ff")
    ellisse(0, -394, 118, 15, "#b9c8f2")
    poligono(morbida([(-13, -396), (-18, -270), (-13, -180), (13, -180), (18, -270), (13, -396)]), "#dfe9ff")
    coppa = [(-168, 300, 1), (-196, 120), (-170, -60), (-90, -160), (0, -186), (90, -160), (170, -60), (196, 120), (168, 300, 1)]
    macchia(coppa, "#8f9bd8")
    macchia([(-180, 214, 1), (-186, 90), (-160, -52), (-84, -146), (0, -170), (84, -146), (160, -52), (186, 90), (180, 214, 1)], "#ff8a2b")
    macchia([(-180, 214, 1), (-186, 90), (-160, -52), (-84, -146), (0, -170), (-60, -40), (-90, 214, 1)], "#f26b1d")
    macchia([(-150, -66), (-84, -146), (0, -170), (84, -146), (150, -66), (60, -100), (-60, -100)], "#e2452a")
    for x, y, r, k in ((-70, 170, 12, 1), (60, 200, -16, 1.05), (-8, 90, 30, .9), (-110, 90, -20, .75)):
        with Gruppo(x, y, r, k):
            riquadro(-44, -44, 44, 44, "#ffd9a8", 12)
            riquadro(-30, -20, -8, 30, "#fff3df", 7)
    with Gruppo(120, 226, -14):                              # la fetta d'arancia
        ellisse(0, 0, 104, 104, "#ff9f1c")
        ellisse(0, 0, 90, 90, "#fff0d0")
        for i in range(8):
            with Gruppo(0, 0, i * 45):
                macchia([(0, 12, 1), (-28, 68), (0, 82), (28, 68)], "#ffb03a")
    tratto([(-60, 380), (-20, -90)], 17, "#ffffff")
    for i in range(5):
        tratto([(-56 + i * 7, 330 - i * 86), (-49 + i * 7, 306 - i * 86)], 17, "#ff6b57", liscio=False)
    tratto([(-150, 250), (-162, 110), (-146, 10)], 15, "#ffffff", 8, a=0.6)
    for i, (x, y) in enumerate(((40, 20), (70, 60), (30, -60), (-40, -30), (96, -10), (0, 40))):
        ellisse(x, y, 8, 8, "#ffc07a")


def mbeb():
    """Braccia conserte, polo, occhiali da sole in testa: aspetta che qualcuno gli dia ragione."""
    fondo("#ff7d5c", "#ff9d80")
    for x in (-600, 560):                                       # il suo mondo: calcio e grigliata
        with Gruppo(x, 170 if x < 0 else -40, 0, 1.1):
            if x < 0:
                ellisse(0, 0, 104, 104, "#ffffff")
                poligono([(40 * math.cos(math.radians(90 + i * 72)), 40 * math.sin(math.radians(90 + i * 72))) for i in range(5)], INK)
                for i in range(5):
                    a = math.radians(90 + i * 72)
                    tratto([(40 * math.cos(a), 40 * math.sin(a)), (84 * math.cos(a), 84 * math.sin(a))], 6, INK)
                    ellisse(90 * math.cos(a), 90 * math.sin(a), 17, 17, INK)
            else:
                tratto([(-60, -30), (-100, -260)], 11, INK)
                tratto([(60, -30), (100, -260)], 11, INK)
                ellisse(0, 0, 130, 84, INK, da=180, fino=360)
                riquadro(-136, -6, 136, 10, "#6b7280", 6)
                for i in range(3):
                    tratto([(-80 + i * 62, 26), (-34 + i * 62, 26)], 32, "#a63d2a")
                for i in (-50, 14, 66):
                    tratto([(i, 66), (i + 16, 100), (i, 134), (i + 12, 168)], 9, "#ffffff", 3, a=.7)
    p = "#f5c5a3"
    collo(p)
    busto("#2f6f8f", 236)
    ombra_busto("#2f6f8f", 236)
    poligono([(-26, -78), (26, -78), (12, -210), (-12, -210)], p)
    poligono([(-64, -54), (-14, -86), (-40, -150), (-98, -78)], "#ffffff")
    poligono([(64, -54), (14, -86), (40, -150), (98, -78)], "#ffffff")
    ellisse(110, -190, 13, 13, "#ffd166")
    with Gruppo(0, 150):
        volto(p, "#8a5a34", "corto", "annoiati", (0, (0, 10)), "broncio", gira=-0.1)
        for s in (-1, 1):
            ellisse(s * 46, 116, 42, 26, INK, s * 6)
            tratto([(s * 64, 126), (s * 36, 128)], 6, "#67729a")
        tratto([(-14, 120), (14, 120)], 10, INK)
        for s in (-1, 1):
            tratto([(s * 84, 108), (s * 106, 60)], 8, INK)
    # braccia conserte: un avambraccio passa sopra, l'altro sotto
    s1, s2 = scuro(p, .87), p
    tratto([(-224, -170), (-262, -350)], 112, "#285f7b", 104, liscio=False)
    tratto([(224, -170), (262, -350)], 112, "#2f6f8f", 104, liscio=False)
    tratto([(264, -372), (120, -384), (-96, -330)], 74, s1, 58)
    tratto([(-264, -378), (-90, -392), (116, -330)], 76, s2, 60)
    with Gruppo(150, -318, -58, .95):
        for i in range(4):
            tratto([(-30 + i * 20, 0), (-28 + i * 19, 46)], 21, s2, 17)
    with Gruppo(-128, -318, 40, .8):
        tratto([(0, -10), (6, 34)], 26, s1, 20)
    riquadro(-226, -412, -186, -346, "#1f2233", 8)
    ellisse(-206, -379, 25, 25, "#ffd166")
    ellisse(-206, -379, 18, 18, "#ffffff")


def startup():
    """L'inventore: l'app risolve un problema che non ha nessuno."""
    fondo("#6f5bf0", "#8b7af6")
    grafico(-590, -150, 1.0, "#c9c0ff", "#ffd166")
    with Gruppo(560, 190, 18, 1.0):                                  # il razzo immancabile
        macchia([(-34, -96), (0, -190, 1), (34, -96)], "#ffd166")
        poligono([(-52, -40), (-96, -120), (-40, -100)], "#ff6b57")
        poligono([(52, -40), (96, -120), (40, -100)], "#ff6b57")
        macchia([(-54, -100, 1), (-62, 20), (0, 160, 1), (62, 20), (54, -100, 1)], "#ffffff")
        ellisse(0, 24, 27, 27, "#6f5bf0")
        ellisse(0, 24, 18, 18, "#bfe3ff")
    p = "#8a5236"
    with Gruppo(40, 0):
        braccio((200, -170), (330, -380), (396, -220), "#20263f", 112, 84)
        with Gruppo(414, -160, -40):
            macchia([(-32, -36), (-36, 12), (0, 34), (34, 12), (30, -36)], p)
            for i in range(3):
                tratto([(8 + i * 11, 20 - i * 12), (46 + i * 8, 58 - i * 24)], 20, p, 15)
            tratto([(-26, 10), (-20, 72)], 23, p, 17)
        collo(p)
        busto("#2b3355")
        ombra_busto("#2b3355")
        poligono([(-60, -58), (0, -118), (-44, -156), (-104, -82)], "#ff6b57")
        poligono([(60, -58), (0, -118), (44, -156), (104, -82)], "#ff8a78")
        poligono([(-34, -78), (34, -78), (0, -116)], scuro(p, .8))
        with Gruppo(0, 150, -7):
            volto(p, "#1d1a22", "rasato", "sgranati", (3, 22), "aperta", gira=-0.2)
        braccio((-206, -180), (-330, -330), (-316, -60), "#2b3355", 116, 86)
        riquadro(-364, -92, -270, -52, "#ff8a78", 10)
        with Gruppo(-318, 76, 12, 1.25):
            macchia([(-44, -108), (-40, -50), (40, -50), (38, -108)], p)
            telefono("#141827", "#ffffff")
            ellisse(0, 22, 30, 36, "#ffd166")                       # la lampadina
            riquadro(-14, -24, 14, -8, "#9fa8c2", 4)
            tratto([(-24, -44), (24, -44)], 8, "#c9c0ff")
            tratto([(-24, -62), (10, -62)], 8, "#c9c0ff")
            with Gruppo(56, 0):
                presa(p)
            tratto([(-54, -60), (-58, 0), (-46, 26)], 25, p, 19)


SEGNI = "♈♉♊♋♌♍♎♏♐♑♒♓"


def oroscopo():
    """La ruota dello zodiaco come un grafico a torta: previsioni con la stessa affidabilità."""
    fondo("#241b52", "#33276e", 0, 0, 480)
    rnd = random.Random(5)
    for _ in range(60):
        x, y = rnd.uniform(-980, 980), rnd.uniform(-520, 520)
        if math.hypot(x, y) > 440:
            r = rnd.uniform(3, 8)
            macchia([(x, y + r * 2.2, 1), (x + r * .5, y + r * .5, 1), (x + r * 2.2, y, 1), (x + r * .5, y - r * .5, 1), (x, y - r * 2.2, 1), (x - r * .5, y - r * .5, 1), (x - r * 2.2, y, 1), (x - r * .5, y + r * .5, 1)], "#ffe29a")
    ellisse(0, 0, 404, 404, "#ffd166")
    col = ("#ff6b57", "#7bd3a8", "#6f9bff", "#c78bf0")
    for i in range(12):
        a0, a1 = 90 - i * 30 - 15, 90 - i * 30 + 15
        poligono([(0, 0)] + [(386 * math.cos(math.radians(a0 + 1 + j * 2.8)), 386 * math.sin(math.radians(a0 + 1 + j * 2.8))) for j in range(11)], col[i % 4])
        a = math.radians(90 - i * 30)
        ellisse(296 * math.cos(a), 296 * math.sin(a), 58, 58, CARTA)
        testo(296 * math.cos(a), 296 * math.sin(a) - 3, SEGNI[i], 92, "#241b52", font="seguisym.ttf")
    ellisse(0, 0, 206, 206, "#ffd166")
    ellisse(0, 0, 192, 192, "#33276e")
    for i in range(12):                                          # il sole al centro
        with Gruppo(0, 0, i * 30):
            macchia([(-24, 112, 1), (0, 172 if i % 2 else 150, 1), (24, 112, 1)], "#ffb03a")
    ellisse(0, 0, 122, 122, "#ffd166")
    macchia([(-122, 0), (-86, -86), (0, -122), (30, -118), (-40, -60), (-60, 20), (-30, 110), (-86, 86)], "#ffbe3d")
    for s in (-1, 1):
        tratto([(s * 40 - 18, 20), (s * 40, 10), (s * 40 + 18, 20)], 8, INK)
        ellisse(s * 64, -20, 17, 10, "#ff7d6b", a=.6)
    tratto([(-26, -36), (2, -48), (32, -28)], 8, INK)


def ex():
    """«Ehi»: il messaggio delle 2:47."""
    fondo("#ff8fa3", "#ffb3c0", 0, 20, 390)
    for x, y, k, r in ((-560, 200, 1.0, -16), (580, 130, 1.25, 14), (470, -260, .7, -10), (-480, -230, .8, 12)):
        with Gruppo(x, y, r, k):
            macchia([(0, -84, 1), (-92, 20), (-52, 82), (0, 44, 1), (52, 82), (92, 20)], "#e23e5c")
            poligono([(4, 48), (-20, 18), (14, -8), (-14, -40), (0, -84), (16, -44), (44, -10), (10, 20)], "#ff8fa3" if abs(x) > 500 else "#ffb3c0")
    p = "#f0bf9b"
    with Gruppo(0, 20, -10):
        tratto([(330, -640), (250, -330)], 210, "#3b4a86", 180, liscio=False)
        tratto([(266, -380), (236, -290)], 172, "#ffffff", 168, liscio=False)
        macchia([(140, -330), (110, -200), (120, -60), (210, -20), (300, -140), (330, -300), (250, -380)], p)
        with Gruppo(0, 0, 0, 1.0):
            riquadro(-190, -372, 190, 372, "#1f2233", 52)
            riquadro(-172, -354, 172, 354, "#f4f6fb", 40)
            riquadro(-172, 236, 172, 354, "#ffffff", 40)
            riquadro(-172, 226, 172, 280, "#ffffff")
            riquadro(-58, 326, 58, 346, "#1f2233", 10)
            ellisse(-112, 272, 34, 34, "#e23e5c")
            testo(-112, 271, "EX", 38, "#ffffff")
            testo(-62, 284, "NON RISPONDERE", 25, INK, centro=False)
            testo(-62, 256, "sta scrivendo…", 21, "#5f6b85", centro=False)
            testo(0, 200, "02:47", 24, "#7a859c")
            riquadro(-150, 112, 30, 178, "#dfe4ee", 30)
            testo(-60, 144, "Ehi", 40, INK)
            riquadro(-150, 24, 118, 92, "#dfe4ee", 30)
            testo(-16, 57, "Dormi?", 40, INK)
            riquadro(-150, -92, 146, 6, "#dfe4ee", 30)
            testo(-2, -26, "Ho sognato", 36, INK)
            testo(-2, -64, "il tuo cane", 36, INK)
            riquadro(-150, -172, -34, -112, "#dfe4ee", 30)
            for i in range(3):
                ellisse(-120 + i * 28, -142, 9, 9, "#8a94ab")
            riquadro(-150, -330, 150, -270, "#e6eaf2", 30)
            tratto([(-122, -300), (-122, -286), (-122, -314)], 4, "#e23e5c")
        for i in range(4):
            tratto([(-226, 40 - i * 78), (-168, 34 - i * 78)], 62, scuro(p, .9) if i % 2 else p, 54)
        macchia([(210, -330), (170, -240), (90, -140), (70, -92), (100, -70), (170, -110), (260, -190), (320, -280)], p)
        macchia([(78, -98), (100, -74), (128, -84), (104, -112)], "#ffd9d0")


def buca():
    """Sul divano, sorridente, mentre scrive «guarda, ho 39 di febbre»."""
    fondo("#8fd0f0", "#b3e1f7", 0, 90)
    pianta(-640, -60, 1.25, "#2f9e78", "#4fbf96")
    riquadro(-560, -240, 560, 60, "#f2a03d", 70)
    riquadro(-540, -240, -6, 40, "#ffb75e", 46)
    riquadro(6, -240, 540, 40, "#ffb75e", 46)
    riquadro(-690, -700, 690, -200, "#e58c26", 60)
    riquadro(-690, -700, -500, -90, "#f2a03d", 60)
    riquadro(500, -700, 690, -90, "#f2a03d", 60)
    p = "#f6c6a6"
    for x, d in ((300, 0), (366, 20)):                      # i piedi per aria, coi calzini a righe
        tratto([(x - 60, -180), (x, 100 + d)], 66, "#3b4a86", 56, liscio=False)
        tratto([(x, 90 + d), (x + 8, 180 + d)], 56, "#ffffff", 54, liscio=False)
        for i in range(3):
            tratto([(x - 24, 112 + d + i * 26), (x + 32, 108 + d + i * 26)], 11, "#e23e5c", liscio=False)
        macchia([(x - 20, 170 + d), (x + 36, 170 + d), (x + 44, 214 + d), (x + 6, 232 + d), (x - 50, 222 + d), (x - 44, 192 + d)], "#ffffff")
    with Gruppo(-40, -30):
        macchia([(-70, -60, 1), (60, -60, 1), (190, -110), (330, -190), (360, -330), (-240, -330), (-226, -160), (-160, -90)], "#7a86c8")
        macchia([(-70, -60, 1), (-30, -70), (-60, -200), (-80, -330, 1), (-240, -330, 1), (-226, -160), (-160, -90)], "#6a76b8")
        collo(p)
        macchia([(-70, -56, 1), (66, -56, 1), (40, -116), (0, -130), (-40, -116)], scuro(p, .82))
        with Gruppo(0, 150, -6):
            volto(p, "#6b3f2a", "chignon", "giu", (3, 4), "sorriso", gira=0.3, orecchini="#ffd166")
        tratto([(-206, -170), (-230, -340)], 92, "#6a76b8", 86, liscio=False)
        tratto([(-226, -356), (20, -372)], 70, scuro(p, .9), 50, liscio=False)
        tratto([(226, -200), (270, -356)], 86, "#7a86c8", 80, liscio=False)
        tratto([(268, -372), (150, -352)], 66, p, 50, liscio=False)
        with Gruppo(84, -262, -14, 1.0):
            macchia([(-70, -110), (-66, -40), (-30, -30), (-24, -110)], scuro(p, .92))
            macchia([(70, -110), (66, -40), (30, -30), (24, -110)], p)
            telefono("#e23e5c", dietro=True)
            for s in (-1, 1):
                for i in range(3):
                    tratto([(s * 64, -70 + i * 24), (s * 30, -66 + i * 24)], 22, p if s > 0 else scuro(p, .93), 18)
    riquadro(210, 176, 560, 330, "#ffffff", 40)                  # la scusa
    poligono([(262, 190), (330, 190), (226, 128)], "#ffffff")
    testo(385, 278, "Febbre a 39,", 44, INK)
    testo(385, 224, "scusami tanto!", 44, INK)


def annunci():
    """Ha appena letto la paga."""
    fondo("#4fb3d9", "#7cc9e6")
    with Gruppo(-570, 40, -7, 1.1):
        riquadro(-150, -210, 150, 210, "#ffffff", 14)
        riquadro(-150, 140, 150, 210, "#ff6b57", 14)
        riquadro(-150, 140, 150, 170, "#ff6b57")
        testo(0, 175, "CERCASI", 50, "#ffffff")
        testo(0, 92, "STAGISTA", 44, INK)
        testo(0, 48, "con 10 anni", 32, INK)
        testo(0, 14, "di esperienza", 32, INK)
        tratto([(-110, -26), (110, -26)], 5, "#c7ced9")
        testo(0, -70, "Paga:", 34, INK)
        testo(0, -122, "visibilità", 50, "#e23e5c")
        testo(0, -176, "no perditempo", 27, "#5f6b85")
    with Gruppo(560, -30, 6, 1.0):                             # la valigetta
        tratto([(-50, 90), (-50, 134), (50, 134), (50, 90)], 17, "#7a4a28", liscio=False)
        riquadro(-150, -100, 150, 94, "#a9683a", 22)
        riquadro(-150, -14, 150, 8, "#7a4a28")
        riquadro(-24, -34, 24, 26, "#ffd166", 7)
    p = "#5f3826"
    collo(p)
    busto("#f7f4ec")
    ombra_busto("#f0ece2")
    poligono([(-30, -74), (30, -74), (0, -150)], scuro(p, .8))
    poligono([(-62, -54), (-8, -112), (-46, -146), (-94, -80)], "#ffffff")
    poligono([(62, -54), (8, -112), (46, -146), (94, -80)], "#ffffff")
    tratto([(0, -150), (0, -640)], 5, "#d8d2c4")
    for y in (-200, -290, -380):
        ellisse(0, y, 7, 7, "#c4bdad")
    with Gruppo(0, 150, 3):
        volto(p, "#17141a", "punte", "sgranati", (5, 26), "smorfia", barba="#17141a", gira=-0.15)
        macchia([(126, 60, 1), (112, 22), (126, 6), (140, 22)], "#ffffff")   # la goccia di sudore
    braccio((-208, -180), (-262, -400), (-92, -330), "#e9e4d8", 112, 84)
    with Gruppo(-70, -256, 10, 1.05):
        macchia([(-60, -120), (-56, -40), (40, -40), (40, -120)], p)
        telefono("#dfe4ee", dietro=True)
        with Gruppo(48, -10):
            presa(p)
        tratto([(-58, -60), (-60, -6), (-46, 22)], 25, p, 19)
    braccio((208, -180), (300, -390), (214, -190), "#f7f4ec", 112, 84)
    with Gruppo(196, -110, 24, 1.05):
        macchia([(-34, -46), (-40, 4), (-22, 30), (24, 30), (40, 2), (30, -46)], p)
        for i in range(4):
            tratto([(-24 + i * 17, 20), (-34 + i * 20, 84 - abs(i - 1.5) * 9)], 19, p, 15)
        tratto([(-30, -8), (-66, 26)], 21, p, 16)


def complotto():
    """L'uomo col cappello, quello che sa. La lavagna coi fili rossi è compresa."""
    fondo("#d9a86c")
    rnd = random.Random(2)
    for _ in range(130):
        ellisse(rnd.uniform(-990, 990), rnd.uniform(-560, 560), 4, 3, "#c48f52")
    punti = [(-600, 220), (-360, 60), (-640, -180), (360, 230), (640, 90), (520, -210), (-300, 330)]
    for i, (x, y) in enumerate(punti):
        with Gruppo(x, y, (-7, 5, 4, -4, 8, -6, 3)[i], 1.0):
            riquadro(-92, -74, 92, 74, "#ffffff", 4)
            if i == 0:                                      # il triangolo con l'occhio
                poligono([(-66, -52), (66, -52), (0, 58)], "#2f9e78")
                ellisse(0, -12, 26, 15, "#ffffff")
                ellisse(0, -12, 10, 11, INK)
            elif i == 1:
                testo(0, 0, "?!", 100, "#e23e5c")
            elif i == 2:                                    # il disco volante
                ellisse(0, 12, 34, 28, "#9fd8f5")
                ellisse(0, -4, 70, 19, "#6b7280")
            elif i == 3:                                    # la terra piatta
                ellisse(0, -4, 70, 26, "#4fb3d9")
                macchia([(-40, 0), (-10, 10), (20, 4), (10, -12), (-24, -14)], "#7bd3a8")
            elif i == 4:
                testo(0, 0, "5G", 90, BLU)
            elif i == 5:                                    # il piccione è un drone
                macchia([(-60, -8), (-20, 18), (22, 34), (46, 28), (62, 16), (40, 6), (16, -28), (-28, -28)], "#8a94ab")
                ellisse(34, 20, 5, 5, "#e23e5c")
                tratto([(22, 34), (22, 56)], 4, INK)
                ellisse(22, 58, 6, 6, "#e23e5c")
            else:
                testo(0, -6, "LORO", 62, INK)
    for a, c in ((0, 1), (1, 2), (0, 6), (6, 3), (3, 4), (4, 5), (1, 3), (2, 5)):
        tratto([(punti[a][0], punti[a][1] + 56), (punti[c][0], punti[c][1] + 56)], 6, "#d8342c", liscio=False)
    for x, y in punti:
        ellisse(x, y + 58, 12, 12, "#d8342c")
        ellisse(x - 3, y + 62, 4, 4, "#ffb0a8")
    c, m, b2 = "#262a40", "#323754", "#1a1d2e"
    macchia([(-120, -30, 1), (120, -30, 1), (240, -110), (310, -230), (340, -640, 1), (-340, -640, 1), (-310, -230), (-240, -110)], c)
    macchia([(120, -30, 1), (240, -110), (310, -230), (340, -640, 1), (150, -640, 1), (170, -250)], m)
    ellisse(0, 90, 104, 128, b2)                                # la faccia in ombra
    for s in (-1, 1):
        ellisse(s * 40, 92, 21, 10, "#ffe29a", s * 7)
        ellisse(s * 40 + 5, 92, 7, 9, b2)
    poligono([(-150, 26), (-40, -150), (0, -240), (-190, -150)], m)
    poligono([(150, 26), (40, -150), (0, -240), (190, -150)], scuro(m, 1.2))
    poligono([(-150, 26), (-96, 60), (-20, -100), (-40, -150)], c)
    poligono([(150, 26), (96, 60), (20, -100), (40, -150)], m)
    macchia([(-240, 132), (-120, 158), (0, 164), (120, 158), (240, 132), (170, 106), (0, 118), (-170, 106)], c)
    macchia([(-126, 146, 1), (-118, 270), (-80, 316), (-20, 296), (30, 312), (92, 306), (120, 260), (126, 146, 1), (0, 160)], c)
    macchia([(30, 158, 1), (30, 312), (92, 306), (120, 260), (126, 146, 1)], m)
    macchia([(-126, 146, 1), (-123, 190, 1), (0, 204), (123, 190, 1), (126, 146, 1), (0, 158)], "#d8342c")
    # il dito davanti alla bocca
    braccio((250, -240), (300, -470), (70, -190), scuro(c, 1.5), 124, 92)
    with Gruppo(36, -96, 12, 1.1):
        macchia([(-36, -66), (-44, -10), (-26, 24), (28, 24), (42, -6), (34, -66)], "#8b6b52")
        tratto([(-22, 10), (-26, 112)], 25, "#8b6b52", 19)
        for i in range(3):
            tratto([(0 + i * 17, 22), (2 + i * 16, 0)], 21, "#7a5c45", 19)


# ── le miniature: stesso soggetto, altra posa, tutto grande ───────────────────
def spalle(c, colletto=None):
    busto(c, 190)
    ombra_busto(c, 190)
    if colletto:
        poligono([(-64, -54), (-8, -104), (-46, -146), (-98, -80)], colletto)
        poligono([(64, -54), (8, -104), (46, -146), (98, -80)], colletto)


def mini_incel():
    """Sbuca da dietro il mattone."""
    fondo("#ffd166", "#ffe29a", 0, 20, 270)
    collo("#f0bf9b")
    giacca("#27345e", "#d6e6fb", "#3f73d8")
    with Gruppo(0, 74, 4, 1.12):
        volto("#f0bf9b", "#4a2f22", "ciuffo", "fessura", ((-8, 8), (4, 20)), "ghigno", barba="#5d3d2c", gira=0.1)
    with Gruppo(0, -128, -7, 1.0):
        riquadro(-190, -84, 190, 72, "#d2643c", 12)
        riquadro(-190, -84, 190, -56, "#b04d2b", 12)
        for i in range(4):
            for j in range(2):
                riquadro(-164 + i * 85, -42 + j * 54, -106 + i * 85, 0 + j * 54, "#7c2f1a", 8)
        for s in (-1, 1):
            for i in range(4):
                tratto([(s * 206, 44 - i * 34), (s * 146, 46 - i * 34)], 32, "#f0bf9b" if s > 0 else scuro("#f0bf9b", .92), 27)


def mini_antiveg():
    """A tavola, con l'unica verdura che riconosce: la fiorentina."""
    fondo("#7bd3a8", "#a5e6c6", 0, 20, 270)
    p = "#f2b795"
    collo(p)
    spalle("#ffffff")
    with Gruppo(0, 76, 3, 1.12):
        volto("#f59a7f", "#5b3a28", "rasato", "sgranati", (-20, -4), "denti")
        for s in (-1, 1):
            tratto([(s * 10, 62), (s * 6, 46)], 7, "#c9553f")
    with Gruppo(0, -152, -8, 1.0):
        macchia([(-196, 10), (-150, 86), (-40, 92), (60, 66), (170, 78), (200, 0), (140, -76), (20, -66), (-110, -84)], "#ffe3d3")
        macchia([(-176, 8), (-140, 68), (-40, 74), (60, 48), (158, 60), (180, 0), (130, -58), (20, -48), (-104, -66)], "#c8323c")
        macchia([(-150, 40), (-60, 56), (40, 32), (20, 14), (-60, 34), (-140, 20)], "#e25a5e")
        tratto([(-120, -20), (-20, -8), (90, 4)], 26, "#ffffff", 22)
        tratto([(-20, -8), (-6, 58)], 22, "#ffffff", 18)
        tratto([(60, -30), (130, -26)], 9, "#ffd0c8")


def mini_locali():
    """L'aperitivo visto da vicino: bicchiere basso, arancia, oliva."""
    fondo("#2b2f5b", "#454c8c", 0, 0, 262)
    with Gruppo(0, -20, 8, 1.04):
        poligono([(-140, 150), (140, 150), (112, -200), (-112, -200)], "#a9b6ea")
        poligono([(-128, 92), (128, 92), (104, -178), (-104, -178)], "#ff8a2b")
        poligono([(-128, 92), (-40, 92), (-46, -178), (-104, -178)], "#f26b1d")
        poligono([(-112, -90), (112, -90), (104, -178), (-104, -178)], "#e2452a")
        for x, y, r in ((-58, 60, 14), (48, 26, -18)):
            with Gruppo(x, y, r, 1.05):
                riquadro(-46, -46, 46, 46, "#ffd9a8", 12)
                riquadro(-32, -22, -8, 32, "#fff3df", 7)
        with Gruppo(108, 158, -10, .92):
            ellisse(0, 0, 104, 104, "#ff9f1c")
            ellisse(0, 0, 88, 88, "#fff0d0")
            for i in range(8):
                with Gruppo(0, 0, i * 45):
                    macchia([(0, 12, 1), (-28, 66), (0, 80), (28, 66)], "#ffb03a")
        tratto([(-160, 240), (-10, 96)], 9, "#f7e2b0")
        for x, y in ((-122, 204), (-72, 156)):
            ellisse(x, y, 36, 32, "#8fbf4a", 45)
            ellisse(x - 12, y + 12, 9, 9, "#e2452a")
        tratto([(-106, 60), (-92, -120)], 13, "#ffffff", 8, a=.6)


def mini_mbeb():
    """Gli occhiali sono scesi, la salsiccia è salita."""
    fondo("#ff7d5c", "#ff9d80", 0, 20, 270)
    p = "#f5c5a3"
    collo(p)
    spalle("#2f6f8f", "#ffffff")
    with Gruppo(-24, 64, -4, 1.16):
        volto(p, "#8a5a34", "corto", "aperti", (0, (2, 16)), "ghigno", gira=-0.1)
        for s in (-1, 1):
            macchia([(s * 6, 22), (s * 82, 26), (s * 84, -8), (s * 54, -34), (s * 16, -26)], INK)
            tratto([(s * 30, 10), (s * 48, -12)], 8, "#67729a")
            tratto([(s * 82, 18), (s * 108, 12)], 9, INK)
        tratto([(-16, 18), (16, 18)], 12, INK)
    with Gruppo(150, -60, 14, 1.0):
        tratto([(0, -260), (0, -20)], 15, "#dfe4ee")
        for x in (-20, 0, 20):
            tratto([(x, -34), (x, 34)], 8, "#dfe4ee")
        tratto([(-20, -34), (20, -34)], 11, "#dfe4ee")
        tratto([(-66, 14), (0, 48), (66, 14)], 58, "#a63d2a", 58)
        for x in (-36, 0, 36):
            tratto([(x - 7, 24), (x + 7, 52)], 7, "#7c2a1c")


def mini_startup():
    """L'idea, nel momento esatto in cui arriva."""
    fondo("#6f5bf0", "#8b7af6", 0, 20, 270)
    p = "#8a5236"
    collo(p, -40)
    with Gruppo(0, -40):
        spalle("#2b3355", "#ff6b57")
    with Gruppo(0, -22, 0, 1.04):
        volto(p, "#1d1a22", "rasato", "sgranati", (3, 26), "aperta")
    for a in (-72, -44, 44, 72):
        with Gruppo(0, 158, a):
            tratto([(0, 88), (0, 124)], 13, "#ffd166")
    with Gruppo(0, 158, 0, 1.12):
        macchia([(-26, -40), (-34, -6), (-54, 32), (-34, 74), (0, 86), (34, 74), (54, 32), (34, -6), (26, -40)], "#ffd166")
        macchia([(-34, 24), (-20, 60), (4, 70), (-10, 50), (-20, 24)], "#fff0b8")
        tratto([(-14, -30), (-14, 16), (0, 2), (14, 16), (14, -30)], 6, "#e58c26", liscio=False)
        riquadro(-26, -66, 26, -38, "#c3cadb", 7)


def mini_oroscopo():
    """Sole e luna, e uno dei due sa come andrà il tuo mercoledì."""
    fondo("#241b52", "#33276e", 0, 0, 262)
    for x, y, r in ((-190, 170, 17), (178, 190, 12), (200, -170, 18), (-196, -150, 11), (0, 226, 9)):
        macchia([(x, y + r * 2.2, 1), (x + r * .5, y + r * .5, 1), (x + r * 2.2, y, 1), (x + r * .5, y - r * .5, 1), (x, y - r * 2.2, 1), (x - r * .5, y - r * .5, 1), (x - r * 2.2, y, 1), (x - r * .5, y + r * .5, 1)], "#ffe29a")
    for i in range(12):
        with Gruppo(0, 0, i * 30 + 8):
            macchia([(-32, 138, 1), (0, 222 if i % 2 else 196, 1), (32, 138, 1)], "#ffb03a")
    ellisse(0, 0, 154, 154, "#ffd166")
    # la luna copre metà faccia
    macchia([(20, 153, 1), (-70, 137), (-138, 68), (-154, 0), (-138, -68), (-70, -137), (20, -153, 1), (-40, -80), (-4, -20), (-22, 14), (-46, 80)], "#8fa6ff")
    macchia([(-60, 128), (-128, 60), (-142, 0), (-128, -60), (-60, -128), (-104, -60), (-116, 0), (-104, 60)], "#b3c3ff")
    tratto([(-96, 22), (-72, 8), (-48, 22)], 12, INK)
    ellisse(62, 20, 15, 21, INK)
    ellisse(67, 28, 5, 5, "#ffffff")
    tratto([(38, 62), (62, 72), (88, 62)], 11, INK, 7)
    tratto([(-26, -54), (18, -74), (66, -48)], 12, INK)
    ellisse(98, -30, 22, 13, "#ff7d6b", a=.6)


def mini_ex():
    """Il cuore, rotto, che riceve posta."""
    fondo("#ff8fa3", "#ffb3c0", 0, 0, 262)
    with Gruppo(-18, -46, -8, 1.75):
        macchia([(0, -84, 1), (-92, 20), (-52, 82), (0, 44, 1), (52, 82), (92, 20)], "#e23e5c")
        macchia([(-70, 26), (-52, 62), (-30, 62), (-50, 40)], "#ff7d92")
        poligono([(4, 50), (-16, 18), (14, -8), (-12, -40), (0, -86), (12, -44), (36, -10), (6, 20)], "#ffb3c0")
        for s in (-1, 1):
            ellisse(s * 40 - 2, 18, 6.5, 9, INK)
            tratto([(s * 28 - 2, 34 + s * 0), (s * 48 - 2, 30)], 5, INK)
        macchia([(-44, 4, 1), (-50, -14), (-44, -22), (-38, -14)], "#bfe6ff")
    with Gruppo(84, 132, 6, 1.1):
        riquadro(-104, -52, 104, 56, "#ffffff", 40)
        poligono([(-64, -40), (-14, -46), (-74, -92)], "#ffffff")
        testo(0, 4, "Ehi", 92, INK)
        ellisse(98, 52, 28, 28, "#e23e5c")
        testo(98, 51, "1", 40, "#ffffff")


def mini_buca():
    """Termometro, borsa del ghiaccio e occhiolino: moribonda."""
    fondo("#8fd0f0", "#b3e1f7", 0, 20, 270)
    p = "#f6c6a6"
    with Gruppo(0, -30):
        collo(p)
        spalle("#7a86c8")
        macchia([(-70, -56, 1), (66, -56, 1), (40, -116), (0, -130), (-40, -116)], scuro(p, .82))
    with Gruppo(0, 22, -4, 1.1):
        with Gruppo(0, 0):
            volto(p, "#6b3f2a", "chignon", "aperti", (3, (2, 12)), "sorriso", gira=0.15, orecchini="#ffd166")
        ellisse(-40, 2, 24, 22, p)                                # l'occhiolino
        tratto([(-62, 2), (-40, -9), (-18, 2)], 9, INK)
        for x in (-46, 72):
            ellisse(x, -54, 27, 16, "#ff6b57", a=.5)
        tratto([(18, -96), (124, -142)], 21, "#ffffff")
        tratto([(18, -96), (124, -142)], 9, "#e23e5c", liscio=False)
        ellisse(126, -143, 15, 15, "#e23e5c")
        macchia([(-98, 116), (-86, 184), (-30, 206), (40, 200), (84, 168), (92, 112), (0, 128)], "#4f8fe0")
        macchia([(-80, 126), (-70, 176), (-30, 192), (-44, 150)], "#86b6f2")
        riquadro(-28, 190, 26, 224, "#ffffff", 9)


def mini_annunci():
    """La paga, scritta grande."""
    fondo("#4fb3d9", "#7cc9e6", 0, 20, 270)
    p = "#5f3826"
    collo(p)
    spalle("#f7f4ec", "#ffffff")
    with Gruppo(0, 84, 3, 1.1):
        volto(p, "#17141a", "punte", "sgranati", (8, 26), "smorfia", barba="#17141a")
        macchia([(134, 64, 1), (116, 16), (134, -6), (152, 16)], "#ffffff")
    with Gruppo(0, -146, -5, 1.0):
        riquadro(-176, -130, 176, 92, "#ffffff", 14)
        riquadro(-176, 40, 176, 92, "#ff6b57", 14)
        riquadro(-176, 40, 176, 60, "#ff6b57")
        testo(0, 66, "PAGA", 50, "#ffffff")
        testo(0, -36, "0 €", 150, INK)
        for s in (-1, 1):
            for i in range(3):
                tratto([(s * 198, 26 - i * 34), (s * 146, 28 - i * 34)], 31, p, 26)


def mini_complotto():
    """Ti sta guardando. Anche lui."""
    fondo("#d9a86c", "#e8c08c", 0, 10, 270)
    c, m, b2 = "#262a40", "#323754", "#1a1d2e"
    macchia([(-120, -70, 1), (120, -70, 1), (220, -130), (270, -640, 1), (-270, -640, 1), (-220, -130)], c)
    ellisse(0, 0, 128, 150, b2)
    ellisse(-52, 14, 28, 15, "#ffe29a", 7)
    ellisse(-46, 14, 10, 13, b2)
    poligono([(-176, -60), (-40, -190), (0, -300), (-230, -240)], m)
    poligono([(176, -60), (40, -190), (0, -300), (230, -240)], scuro(m, 1.2))
    macchia([(-246, 78), (-120, 100), (0, 106), (120, 100), (246, 78), (170, 46), (0, 60), (-170, 46)], c)
    macchia([(-140, 90, 1), (-130, 208), (-88, 252), (-20, 232), (34, 248), (102, 242), (134, 198), (140, 90, 1), (0, 104)], c)
    macchia([(34, 102, 1), (34, 248), (102, 242), (134, 198), (140, 90, 1)], m)
    macchia([(-140, 90, 1), (-137, 132, 1), (0, 146), (137, 132, 1), (140, 90, 1), (0, 102)], "#d8342c")
    with Gruppo(62, -4, 0, 1.0):                               # la lente, e l'occhio che ci sta dietro
        tratto([(64, -76), (128, -178)], 38, "#7a4a28", 44)
        ellisse(0, 0, 104, 104, "#ffd166")
        ellisse(0, 0, 84, 84, "#dff3ff")
        ellisse(0, 0, 70, 50, "#ffffff")
        ellisse(0, 0, 38, 42, "#2f9e78")
        ellisse(0, 0, 21, 25, INK)
        ellisse(12, 14, 9, 9, "#ffffff")
        tratto([(-70, 6), (0, 58), (70, 6)], 12, INK)
        tratto([(-52, 40), (-26, 62)], 11, "#ffffff", a=.8)


TUTTI = (incel, antiveg, locali, mbeb, startup, oroscopo, ex, buca, annunci, complotto)

for f in TUTTI:
    n = f.__name__
    if SOLO and n not in SOLO:
        continue
    tela()
    f()
    scatta(os.path.join(CARTELLA, n + "-og.png"), 1200, 630, 0, 20, 1560)
    tela()
    globals()["mini_" + n]()
    scatta(os.path.join(CARTELLA, n + ".png"), 600, 600, 0, 0, 500)
