# Lädt die CC0-Assets für tools/blender/probestrecke.py von Poly Haven (öffentliche API, Lizenz CC0).
#   python3 tools/blender/assets.py <ziel-ordner> [--firs]
# Je Asset ein Unterordner: HDRI als .hdr, Texturen als JPG (Diffuse, Rough, nor_gl, Displacement),
# Modelle als glTF mit Texturen. Keine .blend-Dateien (die könnten Skripte enthalten).
# --firs lädt zusätzlich fir_tree_01 (ca. 490 MB, in Eevee sehr langsam, siehe probestrecke.py).
import json
import os
import sys
import urllib.request

UA = {"User-Agent": "tildihop-asset-fetch"}
JOBS = [
    ("horn-koppe_snow", "hdri", "4k"),  # Winterhimmel, Licht
    ("snow_02", "tex", "2k"),  # Struktur und Rauheit des Schnees
    ("bark_brown_02", "tex", "2k"),  # Pfosten
    ("dead_tree_trunk", "model", "1k"),  # Baumstamm (Springen) und Balken (Ducken)
    ("boulder_01", "model", "1k"),  # Felsen (Ausweichen) und Steine am Wegrand
    ("tree_stump_01", "model", "1k"),  # Baumstümpfe am Wegrand
]


def get(url):
    with urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=120) as r:
        return r.read()


def save(url, path):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if not os.path.exists(path):
        with open(path, "wb") as fh:
            fh.write(get(url))
    return os.path.getsize(path)


def main():
    if len(sys.argv) < 2:
        sys.exit("Aufruf: python3 tools/blender/assets.py <ziel-ordner> [--firs]")
    out = sys.argv[1]
    jobs = JOBS + ([("fir_tree_01", "model", "1k")] if "--firs" in sys.argv else [])
    for aid, kind, res in jobs:
        files = json.loads(get(f"https://api.polyhaven.com/files/{aid}"))
        base = os.path.join(out, aid)
        total = 0
        if kind == "hdri":
            total += save(files["hdri"][res]["hdr"]["url"], os.path.join(base, f"{aid}_{res}.hdr"))
        elif kind == "tex":
            for m in ["Diffuse", "nor_gl", "Rough", "Displacement"]:
                f = files[m][res].get("jpg") or files[m][res].get("png")
                total += save(f["url"], os.path.join(base, f"{m}.{f['url'].rsplit('.', 1)[1]}"))
        else:
            g = files["gltf"][res]["gltf"]
            total += save(g["url"], os.path.join(base, os.path.basename(g["url"])))
            for rel, inc in g.get("include", {}).items():
                total += save(inc["url"], os.path.join(base, rel))
        print(f"{aid}: {total / 1e6:.1f} MB")


if __name__ == "__main__":
    main()
