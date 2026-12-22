"""Impacchetta gli scatti di Blender in fogli WebP e scrive il manifest TypeScript.

python atlante.py <umarell|burocrazia> <cartella degli scatti>

Ogni scatto perde i bordi vuoti; il manifest tiene, per ogni fotogramma, dove sta nel foglio e dove cade la sua
origine (`ax`, `ay`, in pixel veri del foglio) così la scena lo appoggia al punto giusto. `res` = pixel per px di gioco."""
import glob
import json
import os
import sys
import time

import numpy as np
from PIL import Image

QUI = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(QUI, "..", "src")

# Il server del sito (AssetHandler dell'Engine) riduce ogni immagine a 1920 px e la ricomprime: un foglio più largo
# arriverebbe rimpicciolito e i ritagli del manifest non tornerebbero. Qui la qualità è alta apposta: è la sorgente.
GIOCHI = {
    "umarell": {
        "manifest": "app/pages/umarell/umarell.sprites.ts",
        "fogli": [
            {"id": "uma.foglio.omino", "file": "umarell/omino.webp", "prefissi": ["uma.fermo", "uma.critica", "uma.perfetta", "uma.sbaglio"], "larghezza": 1920, "qualita": 86},
            {"id": "uma.foglio.gesti", "file": "umarell/gesti.webp", "prefissi": ["uma.ricordo", "uma.polvere", "uma.rumore", "uma.furia", "uma.applauso"], "larghezza": 1920, "qualita": 86},
            {"id": "uma.foglio.muri", "file": "umarell/muri.webp", "prefissi": ["cantiere.muro."], "larghezza": 1536, "qualita": 86},
            {"id": "uma.foglio.cantiere", "file": "umarell/cantiere.webp", "prefissi": ["cantiere.piano", "cantiere.ferri", "cantiere.tetto", "cantiere.gru", "cantiere.b", "cantiere.esc", "operaio."], "larghezza": 1920, "qualita": 86},
            {"id": "uma.citta", "file": "umarell/citta.webp", "prefissi": ["citta"], "sfuma": 150, "larghezza": 1902, "qualita": 78},
            {"id": "uma.luci", "file": "umarell/luci.webp", "prefissi": ["luci"], "luce": True, "larghezza": 1024, "qualita": 60},
            {"id": "uma.sito", "file": "umarell/sito.webp", "prefissi": ["sito", "fronte"], "sfuma": 60, "larghezza": 1826, "qualita": 82},
        ],
    },
    "burocrazia": {
        "manifest": "app/pages/burocrazia/burocrazia.sprites.ts",
        "fogli": [
            {"id": "buro.foglio.luci", "file": "burocrazia/luci.webp", "prefissi": ["luci."], "luce": True, "larghezza": 512, "qualita": 80},
            {"id": "buro.foglio.giorno", "file": "burocrazia/palazzi-giorno.webp", "prefissi": ["giorno."], "velo": True, "larghezza": 1024, "qualita": 90},
            {"id": "buro.foglio.strada", "file": "burocrazia/strada.webp", "prefissi": ["albero.", "casa", "ufficio.", "arredo."], "velo": True, "larghezza": 1024, "qualita": 90},
            {"id": "buro.foglio.auto", "file": "burocrazia/auto.webp", "prefissi": ["auto."], "velo": True, "larghezza": 1920, "qualita": 68, "scala": 0.93},
            {"id": "buro.foglio.omino", "file": "burocrazia/omino.webp", "prefissi": ["omino."], "larghezza": 1024, "qualita": 90},
        ],
    },
}
# Immagini uguali messe in fila, per il CSS (background-position): niente manifest.
STRISCE = {"umarell": [{"id": "uma.facce", "file": "umarell/facce.webp",
                       "pezzi": ["faccia." + u for u in ("neutral", "angry", "smug", "sad", "joy", "open")]}]}
BORDO = 2      # vuoto fra i fotogrammi: senza, ingrandendo si vedrebbe una riga del vicino


def impacchetta(pezzi, larghezza):
    """Skyline: ogni pezzo, dal più alto, va dove il profilo già occupato è più basso."""
    pezzi = sorted(pezzi, key=lambda p: (-p["img"].height, -p["img"].width))
    profilo = [(0, 0, larghezza)]                    # (x, y, larghezza)
    alto = 0
    for p in pezzi:
        w, h = p["img"].width + BORDO, p["img"].height + BORDO
        meglio = None
        for i, (x, _, _) in enumerate(profilo):
            if x + w > larghezza:
                continue
            y, resta, j = 0, w, i
            while resta > 0:
                y = max(y, profilo[j][1])
                resta -= profilo[j][2]
                j += 1
            if meglio is None or (y, x) < meglio[:2]:
                meglio = (y, x)
        if meglio is None:
            raise SystemExit("%s più largo del foglio (%d px)" % (p["nome"], larghezza))
        y, x = meglio
        p["x"], p["y"] = x, y
        nuovo = []
        for sx, sy, sw in profilo:
            if sx + sw <= x or sx >= x + w:
                nuovo.append((sx, sy, sw))
                continue
            if sx < x:
                nuovo.append((sx, sy, x - sx))
            if sx + sw > x + w:
                nuovo.append((x + w, sy, sx + sw - x - w))
        nuovo.append((x, y + h, w))
        profilo = sorted(nuovo)
        alto = max(alto, y + h)
    return alto


def senza_velo(img, soglia=34):
    """Il piano che raccoglie le ombre lascia ovunque un velo quasi invisibile, col suo bordo dritto: si toglie quello
    e si riscala il resto. Tocca solo il nero trasparente, cioè l'ombra."""
    a = np.asarray(img).copy()
    ombra = (a[..., :3].max(axis=2) < 12) & (a[..., 3] < 235)
    v = a[..., 3].astype(float)
    a[..., 3] = np.where(ombra, np.clip((v - soglia) * 255 / (255 - soglia), 0, 255), v).astype(np.uint8)
    return Image.fromarray(a, "RGBA")


def sola_luce(img):
    """Da luce su fondo nero a colore pieno con trasparenza: dove non arriva luce non resta niente."""
    a = np.asarray(img).astype(float)
    forza = a[..., :3].max(axis=2)
    a[..., :3] = a[..., :3] * 255 / np.maximum(forza, 1)[..., None]
    a[..., 3] = np.clip((forza - 26) * 255 / 205, 0, 255)
    return Image.fromarray(a.clip(0, 255).astype(np.uint8), "RGBA")


def sfuma(img, largo):
    """I bordi svaniscono: su uno schermo molto largo la città finisce nella foschia, non con un taglio."""
    a = np.asarray(img).copy()
    h, w = a.shape[:2]
    y, x = np.mgrid[0:h, 0:w]
    d = np.clip(np.minimum(np.minimum(x, w - 1 - x), np.minimum(y, h - 1 - y)) / largo, 0, 1)
    a[..., 3] = (a[..., 3] * d * d * (3 - 2 * d)).astype(np.uint8)
    return Image.fromarray(a, "RGBA")


def sostituisci(nuovo, dest):
    """Su Windows il server di sviluppo acceso può tenere aperto il foglio di prima: si riprova qualche volta."""
    for giro in range(10):
        try:
            return os.replace(nuovo, dest)
        except OSError:
            if giro == 9:
                raise SystemExit("%s è in uso: ferma il server di sviluppo e rilancia" % dest)
            time.sleep(1)


def main():
    gioco, scatti = GIOCHI[sys.argv[1]], sys.argv[2]
    righe, totale = [], 0
    mappa_path = os.path.join(SRC, "assets", "mapping.json")
    mappa = json.load(open(mappa_path, encoding="utf8"))
    for foglio in gioco["fogli"]:
        pezzi = []
        for f in sorted(glob.glob(os.path.join(scatti, "*.png"))):
            nome = os.path.basename(f)[:-4]
            if not any(nome.startswith(p) for p in foglio["prefissi"]):
                continue
            img, m = Image.open(f).convert("RGBA"), json.load(open(f[:-4] + ".json"))
            if foglio.get("velo"):
                img = senza_velo(img)
            if foglio.get("luce"):
                img = sola_luce(img)
            if foglio.get("sfuma"):
                img = sfuma(img, foglio["sfuma"])
            if foglio.get("scala"):
                k = foglio["scala"]
                img = img.resize((round(img.width * k), round(img.height * k)), Image.LANCZOS)
                m = {n: v * k for n, v in m.items() if n in ("ox", "oy", "res")}
            q = img.getchannel("A").point(lambda a: 255 if a > 3 else 0).getbbox()
            if not q:
                raise SystemExit(nome + ": scatto vuoto")
            pezzi.append({"nome": nome, "img": img.crop(q), "ax": m["ox"] - q[0], "ay": m["oy"] - q[1], "res": m["res"]})
        alto = impacchetta(pezzi, foglio["larghezza"])
        if alto > 1920:
            raise SystemExit("%s: %d px di altezza, il server lo ridurrebbe a 1920" % (foglio["file"], alto))
        tela = Image.new("RGBA", (foglio["larghezza"], alto))
        for p in pezzi:
            tela.paste(p["img"], (p["x"], p["y"]))
        dest = os.path.join(SRC, "assets", "files", foglio["file"])
        tela.save(dest + ".nuovo", "WEBP", quality=foglio["qualita"], alpha_quality=90, method=6)
        sostituisci(dest + ".nuovo", dest)
        peso = os.path.getsize(dest)
        totale += peso
        print("%s  %dx%d  %d fotogrammi  %.0f KB" % (foglio["file"], tela.width, alto, len(pezzi), peso / 1024))
        mappa[foglio["id"]] = foglio["file"]
        righe.append("    '%s': {" % foglio["id"])
        for p in sorted(pezzi, key=lambda p: p["nome"]):
            righe.append("        '%s': [%d, %d, %d, %d, %g, %g, %g]," % (
                p["nome"], p["x"], p["y"], p["img"].width, p["img"].height, round(p["ax"], 1), round(p["ay"], 1), p["res"]))
        righe.append("    },")
    for striscia in STRISCE.get(sys.argv[1], []):
        pezzi = [Image.open(os.path.join(scatti, n + ".png")).convert("RGBA") for n in striscia["pezzi"]]
        tela = Image.new("RGBA", (sum(p.width for p in pezzi), pezzi[0].height))
        for i, p in enumerate(pezzi):
            tela.paste(p, (i * p.width, 0))
        dest = os.path.join(SRC, "assets", "files", striscia["file"])
        tela.save(dest + ".nuovo", "WEBP", quality=88, method=6)
        sostituisci(dest + ".nuovo", dest)
        mappa[striscia["id"]] = striscia["file"]
        totale += os.path.getsize(dest)
        print("%s  %.0f KB" % (striscia["file"], os.path.getsize(dest) / 1024))
    json.dump(mappa, open(mappa_path, "w", encoding="utf8", newline="\n"), indent=2, ensure_ascii=False)
    open(mappa_path, "a", newline="\n").write("\n")
    with open(os.path.join(SRC, gioco["manifest"]), "w", encoding="utf8", newline="\n") as f:
        f.write("// GENERATO da frontend/blender/atlante.py, non modificare a mano (come si rifà: frontend/blender/README.md).\n\n"
                "import type { SheetFrame } from '../../core/services/phaser-loader';\n\n"
                "/** Fogli di fotogrammi: id in `mapping.json` → fotogrammi per nome. */\n"
                "export const FOGLI: Readonly<Record<string, Readonly<Record<string, SheetFrame>>>> = {\n" + "\n".join(righe) + "\n};\n")
    print("totale %.0f KB" % (totale / 1024))


main()
