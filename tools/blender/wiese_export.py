# Spike #19: Modelle für die Szene „Bunte Wiese“ (docs/spikes/wiese) aufbereiten.
# Quelle: CC0-Modelle von Quaternius (tools/blender/wiese_assets.sh).
#   blender -b -P tools/blender/wiese_export.py -- --src <ordner> --out docs/spikes/wiese/assets
# Ergebnis:
#   natur.glb        Bäume, Büsche, Blumen, Steine (Texturen verkleinert, WebP)
#   requisiten.glb   Münze, Stern, Kanone … – kantige Formen gerundet (Bevel/Subdivision)
#   <figur>.glb      je Figur eine Datei mit Skelett und nur den benötigten Animationen;
#                    kantige Tiere werden verschweißt, unterteilt und weich schattiert
import bpy
import os
import re
import sys

argv = sys.argv[sys.argv.index("--") + 1:]
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

SRC = os.path.abspath(arg("--src"))
OUT = os.path.abspath(arg("--out"))
NATURE = os.path.join(SRC, "nature/quaternius/stylized-nature-megakit/glTF")
SHOW = os.path.join(SRC, "show/public/glb")
os.makedirs(OUT, exist_ok=True)

NATUR = {  # Modell: Texturgröße kommt aus TEX
    "CommonTree_1", "CommonTree_3", "CommonTree_5", "CherryBlossom_1", "CherryBlossom_3", "TallThick_1",
    "TwistedTree_1", "Birch_1", "Birch_3", "Pine_1", "Pine_3", "Bush_Common", "Bush_Common_Flowers",
    "Bush_Large_Flowers", "Bush_Long_1", "Flower_1_Group", "Flower_2_Group", "Flower_3_Group", "Flower_4_Group",
    "Flower_6", "Flower_7_Group", "Mushroom_RedCap", "Rock_Big_1", "Rock_Big_2", "Rock_Medium_1", "Rock_Medium_3",
    "RockPath_Round_Wide", "RockPath_Round_Small_1", "RockPath_Round_Small_2", "Grass_Common_Tall", "Clover_1", "Fern_1",
}
REQUISITEN = {  # Modell: (Bevel-Breite relativ zur Größe, Subdivision)
    "Coin": (0.012, 0), "Star": (0, 1), "Cannon": (0, 1), "Cloud_1": (0, 1), "Cloud_2": (0, 1), "Cloud_3": (0, 1),
    "Tower": (0.004, 0), "Goal_Flag": (0.01, 1), "SpikyBall": (0, 0), "Cannonball": (0, 1),
    "Cube_Question": (0, 0), "Bouncer": (0, 0),
}
FIGUREN = {  # Ausgabe: (Datei, Subdivision, Animationen)
    "biene": ("platformer_game_pack/Bee", 0, ["Flying"]),
    "krabbe": ("platformer_game_pack/Crab", 0, ["Walk", "Dance", "Jump"]),
    "monster": ("platformer_game_pack/Enemy", 1, ["Walk", "Dance", "Jump", "Bite_Front", "Idle"]),
    "kuh": ("animals_pack/Cow", 1, ["Gallop", "Idle", "Eating"]),
    "alpaka": ("animals_pack/Alpaca", 1, ["Gallop", "Idle"]),
    "fuchs": ("animals_pack/Fox", 1, ["Gallop", "Gallop_Jump"]),
    "koi": ("cute_fish_pack/Koi", 1, ["Swimming_Fast"]),
    "kugelfisch": ("cute_fish_pack/Puffer", 1, ["Swimming_Fast"]),
    "trex": ("dinosaurs_pack/Trex", 2, ["TRex_Run", "TRex_Attack", "TRex_Idle"]),
    "drache": (os.path.join(SRC, "monsters/Assets/Quaternius/Ultimate Monsters/Flying/glTF/Dragon_Evolved.gltf"), 1,
               ["Flying_Idle", "Fast_Flying", "Headbutt", "Yes", "HitReact", "Death"]),
}
TEX = [("Bark", 512), ("Leaves", 1024), ("Rocks", 1024), ("PathRocks", 512), ("", 512)]


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def load(path):
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path, merge_vertices=True, import_shading="SMOOTH")
    new = [o for o in bpy.data.objects if o not in before]
    for o in [o for o in new if o.name.startswith("Icosphere")]:  # Hilfsobjekt des Importers (Knochenform)
        new.remove(o)
        bpy.data.objects.remove(o)
    return new


def apply_mod(o, kind, first=True, **kw):
    m = o.modifiers.new(kind, kind)
    for k, v in kw.items():
        setattr(m, k, v)
    bpy.context.view_layer.objects.active = o
    if first:
        bpy.ops.object.modifier_move_to_index(modifier=m.name, index=0)
    bpy.ops.object.modifier_apply(modifier=m.name)


def round_off(o, bevel, sub):
    if o.data.users > 1:
        o.data = o.data.copy()
    if bevel:
        apply_mod(o, "BEVEL", width=max(o.dimensions) * bevel / max(o.matrix_world.to_scale()), segments=2, limit_method="ANGLE", angle_limit=0.6)
    if sub:
        apply_mod(o, "SUBSURF", levels=sub, render_levels=sub, boundary_smooth="PRESERVE_CORNERS")
    for p in o.data.polygons:
        p.use_smooth = True
    if bevel:
        apply_mod(o, "WEIGHTED_NORMAL", first=False, keep_sharp=False)


def export(name, **kw):
    path = os.path.join(OUT, name + ".glb")
    bpy.ops.export_scene.gltf(filepath=path, export_format="GLB", export_image_format="WEBP", export_image_quality=85,
                              export_yup=True, **kw)
    tris = sum(len(p.vertices) - 2 for o in bpy.data.objects if o.type == "MESH" for p in o.data.polygons)
    print(f"FERTIG {name}: {os.path.getsize(path) / 1e6:.2f} MB, {tris} Dreiecke")


only = arg("--only")

if only in (None, "natur"):
    reset()
    for m in sorted(NATUR):
        objs = load(os.path.join(NATURE, m + ".gltf"))
        meshes = [o for o in objs if o.type == "MESH"]
        meshes[0].name = m
        assert len(meshes) == 1, m
    for o in bpy.data.objects:  # gleiche Materialien nur einmal
        for s in o.material_slots:
            base = re.sub(r"\.\d{3}$", "", s.material.name)
            if base != s.material.name and base in bpy.data.materials:
                s.material = bpy.data.materials[base]
    bpy.ops.outliner.orphans_purge(do_recursive=True)
    for img in bpy.data.images:
        size = next(s for k, s in TEX if img.name.startswith(k))
        if img.size[0] > size:
            img.scale(size, int(size * img.size[1] / img.size[0]))
    print("BILDER", [(i.name, i.size[0]) for i in bpy.data.images])
    export("natur", export_animations=False)

if only in (None, "requisiten"):
    reset()
    for m, (bevel, sub) in REQUISITEN.items():
        objs = load(os.path.join(SHOW, "platformer_game_pack", m + ".glb"))
        meshes = [o for o in objs if o.type == "MESH"]
        for o in meshes:
            for mod in list(o.modifiers):
                o.modifiers.remove(mod)
            mw = o.matrix_world.copy()
            o.parent = None
            o.matrix_world = mw
        bpy.ops.object.select_all(action="DESELECT")
        for o in meshes:
            o.select_set(True)
        bpy.context.view_layer.objects.active = meshes[0]
        if len(meshes) > 1:
            bpy.ops.object.join()
        o = bpy.context.view_layer.objects.active
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        round_off(o, bevel, sub)
        o.name = m
        for other in [x for x in bpy.data.objects if x.type != "MESH"]:
            bpy.data.objects.remove(other)
    export("requisiten", export_animations=False)

for name, (path, sub, clips) in FIGUREN.items():
    if only not in (None, name, "figuren"):
        continue
    reset()
    load(path if os.path.isabs(path) else os.path.join(SHOW, path + ".glb"))
    for o in [o for o in bpy.data.objects if o.type == "MESH"]:
        round_off(o, 0, sub)
    for a in list(bpy.data.actions):
        if a.name.split("|")[-1] not in clips:
            for o in bpy.data.objects:
                if o.animation_data:
                    for tr in list(o.animation_data.nla_tracks):
                        if any(s.action == a for s in tr.strips):
                            o.animation_data.nla_tracks.remove(tr)
            bpy.data.actions.remove(a)
    print("AKTIONEN", name, [a.name for a in bpy.data.actions])
    export(name, export_animation_mode="ACTIONS", export_optimize_animation_size=True)
