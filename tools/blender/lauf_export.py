# Spike #19: Teststrecke für das Lauf-Spiel mit vorgebackenem Licht exportieren.
# Baut die Szene aus probestrecke.py (prozedural), backt Licht und Schatten mit Cycles in Texturen
# und exportiert Meshes (glTF), Texturen (JPG) und Spieldaten (JSON) für den three.js-Prototyp.
#
#   blender -b -P tools/blender/lauf_export.py -- --out docs/spikes/lauf/assets [--samples 32] [--size 4096]
#
# Ausgabe:
#   strecke.glb        Boden, Requisiten (Hindernisse, Pfosten, Steine), Tannen-Vorlage – ohne Materialien
#   boden.jpg          Lightmap des Bodens (Licht, Himmel, Baumschatten, Schnee)
#   requisiten.jpg     Lightmap der Requisiten
#   tanne.jpg          Tannen-Vorlage, mit eigenem Licht gebacken (für alle Instanzen)
#   strecke.json       Pfad, Tempo, Hindernisse (Typ, Zeit, Weg-Position), Tannen (Position, Drehung, Größe)
# Koordinaten in strecke.json wie in Blender (z oben, Laufrichtung +y); three.js: (x, z, −y).
import bpy
import bmesh
import json
import math
import os
import runpy
import sys
import time

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

OUT = os.path.abspath(arg("--out", "docs/spikes/lauf/assets"))
SAMPLES = int(arg("--samples", "32"))  # mit Entrauschen genügen wenige Samples
SIZE = int(arg("--size", "4096"))
# Gebackenes Licht über 1 würde im 8-Bit-JPG abgeschnitten (Schnee in der Sonne). Deshalb mit
# verringerter Lichtstärke backen; der Faktor steht in strecke.json, three.js gleicht ihn aus.
EXPOSURE = float(arg("--exposure", "0.5"))
# Diagnose (Spike #19): --only boden|requisiten|tanne backt nur diesen Schritt (kein Export),
# --device gpu|cpu, --denoise gpu|cpu|off, --tile N (Kachelgröße beim Backen)
ONLY = arg("--only")
DEVICE = arg("--device", "gpu")
DENOISE = arg("--denoise", "gpu")
TILE = arg("--tile")
os.makedirs(OUT, exist_ok=True)
t_start = time.time()

# ---------------------------------------------------------------- Szene aufbauen (ohne Rendern)
here = os.path.dirname(os.path.abspath(__file__))
sys.argv = [sys.argv[0], "--", "--build-only", "--out", os.path.join(OUT, "_tmp")]
g = runpy.run_path(os.path.join(here, "probestrecke.py"))
scene = bpy.context.scene

# Schneefall und Kamera gehören nicht ins Spiel
for name in ("Schneewolke", "Flocke"):
    o = bpy.data.objects.get(name)
    if o:
        bpy.data.objects.remove(o, do_unlink=True)

ground = bpy.data.objects["Boden"]
tree_tpl = bpy.data.objects["Tanne"]
wald = bpy.data.collections["Wald"]
tree_objs = [o for o in wald.objects]
props = [o for o in scene.objects
         if o.type == "MESH" and o not in (ground, tree_tpl) and o not in tree_objs]

# ---------------------------------------------------------------- Cycles auf der GPU
scene.render.engine = "CYCLES"
prefs = bpy.context.preferences.addons["cycles"].preferences
prefs.compute_device_type = "METAL"
prefs.get_devices()
# Nur die GPU: die CPU als zweites Gerät macht das Backen langsamer (gemessen: 15,7 statt 13,4 s)
for d in prefs.devices:
    d.use = (d.type == "METAL") if DEVICE == "gpu" else (d.type == "CPU")
scene.cycles.device = "GPU" if DEVICE == "gpu" else "CPU"
scene.cycles.samples = SAMPLES
# Entrauschen auf der GPU. Blender entrauscht Bakes standardmäßig mit OpenImageDenoise auf der CPU:
# bei 4096² ca. 150 s und alle Kerne ausgelastet; auf der GPU ca. 12 s (Messung in Spike #19).
scene.cycles.use_denoising = DENOISE != "off"
scene.cycles.denoiser = "OPENIMAGEDENOISE"
scene.cycles.denoising_use_gpu = DENOISE == "gpu"
if TILE:
    scene.cycles.use_auto_tile = True
    scene.cycles.tile_size = int(TILE)
print("GERAETE", [d.name for d in prefs.devices if d.use], "Entrauschen:", DENOISE, "Kachel:", scene.cycles.tile_size)
scene.render.bake.margin = 8

for o in scene.objects:
    if o.type == "LIGHT":
        o.data.energy *= EXPOSURE
bg = next(n for n in scene.world.node_tree.nodes if n.type == "BACKGROUND")
bg.inputs["Strength"].default_value *= EXPOSURE


def select_only(obj):
    bpy.ops.object.select_all(action="DESELECT")
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def lightmap_uv(obj, name="Lightmap"):
    """Eigene, überlappungsfreie UV-Karte für das Backen."""
    me = obj.data
    uv = me.uv_layers.get(name) or me.uv_layers.new(name=name)
    me.uv_layers.active = uv
    select_only(obj)
    bpy.ops.object.mode_set(mode="EDIT")
    bpy.ops.mesh.select_all(action="SELECT")
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004)
    bpy.ops.object.mode_set(mode="OBJECT")
    return uv


def bake(obj, image_name, size, uv_name=None, kind="COMBINED"):
    """Licht in eine Textur backen. Jedes Material des Objekts bekommt einen aktiven Bild-Knoten."""
    img = bpy.data.images.new(image_name, size, size, alpha=False, float_buffer=False)
    for slot in obj.material_slots:
        nt = slot.material.node_tree
        n = nt.nodes.new("ShaderNodeTexImage")
        n.image = img
        n.name = "BakeTarget"
        nt.nodes.active = n
    if uv_name:
        obj.data.uv_layers.active = obj.data.uv_layers[uv_name]
    select_only(obj)
    t = time.time()
    bpy.ops.object.bake(type=kind, use_clear=True, margin=8)
    print(f"BAKE {image_name}: {time.time() - t:.0f} s")
    return img


def save_jpg(img, path, quality=88):
    img.filepath_raw = path
    img.file_format = "JPEG"
    scene.render.image_settings.quality = quality
    img.save()


# Eigene Materialien je Requisite: das gemeinsame Rinden-/Felsmaterial bekäme sonst mehrere Bild-Knoten
def unique_materials(objs):
    for o in objs:
        for slot in o.material_slots:
            if slot.material and slot.material.users > 1:
                slot.material = slot.material.copy()


# ---------------------------------------------------------------- Requisiten zusammenfassen
unique_materials(props)
bpy.ops.object.select_all(action="DESELECT")
for o in props:
    o.select_set(True)
bpy.context.view_layer.objects.active = props[0]
# Fein unterteilte Felsen (Ikosphären) für Echtzeit vereinfachen
for o in props:
    if len(o.data.polygons) > 1500:
        d = o.modifiers.new("Vereinfachen", "DECIMATE")
        d.ratio = float(arg("--decimate", "0.3"))
bpy.ops.object.convert(target="MESH")  # Modifikatoren übernehmen
bpy.ops.object.join()
prop = bpy.context.active_object
prop.name = "Requisiten"
bpy.ops.object.transform_apply(location=False, rotation=True, scale=True)

# ---------------------------------------------------------------- Backen
# Boden: vorhandene Gitter-UV (planar, überlappungsfrei)
if ONLY in (None, "boden"):
    img = bake(ground, "boden", SIZE, ground.data.uv_layers[0].name)
    save_jpg(img, os.path.join(OUT, "boden.jpg"))

if ONLY in (None, "requisiten"):
    lightmap_uv(prop)
    img = bake(prop, "requisiten", 2048, "Lightmap")
    save_jpg(img, os.path.join(OUT, "requisiten.jpg"))

# Tannen-Vorlage: allein (sie steht abseits bei y = −500) mit Himmel und Sonne gebacken
if ONLY in (None, "tanne"):
    # Tannen-Vorlage für Echtzeit vereinfachen (650 Instanzen: ca. 1000 → 500 Dreiecke je Baum)
    tree_tpl.data = tree_tpl.data.copy()  # eigene Daten (die Instanzen teilen sich das Original)
    dm = tree_tpl.modifiers.new("Vereinfachen", "DECIMATE")
    dm.ratio = float(arg("--tree-decimate", "0.5"))
    select_only(tree_tpl)
    bpy.ops.object.modifier_apply(modifier=dm.name)
    lightmap_uv(tree_tpl)
    img = bake(tree_tpl, "tanne", 1024, "Lightmap")
    save_jpg(img, os.path.join(OUT, "tanne.jpg"))

if ONLY:
    print(f"FERTIG (nur {ONLY}, Gerät {DEVICE}, Entrauschen {DENOISE}) in {time.time() - t_start:.0f} s")
    sys.exit(0)

# ---------------------------------------------------------------- Spieldaten
path_amp, path_len = g["PATH_AMP"], g["PATH_LEN"]
obstacles = []
for ob in g["OBSTACLES"]:
    s = g["SPEED"] * ob["t"]
    obstacles.append({"type": ob["type"], "kind": ob["kind"], "t": ob["t"], "s": round(s, 3)})
trees = [[round(o.location.x, 2), round(o.location.y, 2), round(o.location.z, 2), round(o.rotation_euler.z, 3),
          round(o.scale.x, 3), round(o.scale.z, 3)] for o in tree_objs]
data = {
    "path": {"amp": path_amp, "len": path_len}, "speed": g["SPEED"], "eye": g["EYE"],
    "seconds": g["SECONDS"], "obstacles": obstacles, "trees": trees,
    "sun": list(g["sun_dir"]), "bake": {"samples": SAMPLES, "size": SIZE, "exposure": EXPOSURE},
}
with open(os.path.join(OUT, "strecke.json"), "w") as fh:
    json.dump(data, fh, separators=(",", ":"))

# ---------------------------------------------------------------- Export (ohne Materialien, Lightmap-UV als erste UV)
tree_tpl.location = (0, 0, 0)
for o in (prop, tree_tpl):
    uvs = o.data.uv_layers
    keep = uvs["Lightmap"]
    for uv in [u for u in uvs if u.name != "Lightmap"]:
        uvs.remove(uv)
for o in (ground, prop, tree_tpl):
    o.data.materials.clear()
bpy.ops.object.select_all(action="DESELECT")
for o in (ground, prop, tree_tpl):
    o.select_set(True)
bpy.ops.export_scene.gltf(
    filepath=os.path.join(OUT, "strecke.glb"), export_format="GLB", use_selection=True,
    export_materials="NONE", export_texcoords=True, export_normals=True, export_apply=True, export_yup=True,
)
print(f"FERTIG in {time.time() - t_start:.0f} s")
