"""Dagli scatti di `strada_home.py` al sito: un WebP per edificio e l'anteprima social della home.
python strada_home_sito.py <cartella degli scatti>"""
import os
import sys

from PIL import Image

QUI = os.path.dirname(os.path.abspath(__file__))
FILE = os.path.join(QUI, "..", "src", "assets", "files")
VIA = ("umarell", "burocrazia", "duce", "lombroso", "generatori", "poveri-maschi", "magrogamer", "usa", "etero", "translator")

os.makedirs(os.path.join(FILE, "strada"), exist_ok=True)
og = Image.new("RGB", (1200, 630), "#131c42")
for i, n in enumerate(VIA):
    im = Image.open(os.path.join(sys.argv[1], "strada-%s.png" % n)).convert("RGB")
    im.save(os.path.join(FILE, "strada", n + ".webp"), quality=88, method=6)
    og.paste(im.resize((252, 315), Image.LANCZOS), (i % 5 * 252 - 30, i // 5 * 315))
og.save(os.path.join(FILE, "og", "home.jpg"), quality=88)
