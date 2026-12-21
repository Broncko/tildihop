# Probestrecke für das Lauf-Spiel (Spike, Ansatz B/C): vorgerenderter Lauf aus der Ego-Perspektive.
# Winterwald in der Abendsonne, Kamera auf Kinderaugenhöhe, drei Hindernisse (Springen, Ducken,
# Schritt nach links). Die Kamera führt die Bewegung vor; die Zeitpunkte gehen als JSON an die Spiellogik.
#
# Aufruf (ohne Fenster):
#   blender -b -P tools/blender/probestrecke.py -- --out .shots/blender [--frames 1,90,165] [--scale 50]
#   --build-only: Szene nur aufbauen (für lauf_export.py).
#   --frames: nur diese Bilder rendern (Vorschau), sonst alle; --scale: Auflösung in Prozent von 1920×1080.
#   --assets DIR: CC0-Assets von Poly Haven verwenden (Ordner je Asset, siehe tools/blender/assets.py):
#     HDRI horn-koppe_snow, Texturen snow_02/bark_brown_02, Modelle dead_tree_trunk,
#     boulder_01, tree_stump_01 (optional fir_tree_01). Ohne --assets: alles prozedural.
import bpy
import json
import math
import os
import random
import sys

from mathutils import Vector, noise

# ---------------------------------------------------------------- Parameter
FPS = 30
SECONDS = 10
SPEED = 4.2  # m/s, zügiges Kinderlaufen
EYE = 1.25  # Augenhöhe (Kind)
PATH_AMP, PATH_LEN = 3.0, 12.0  # Weg: x = AMP · sin(y / LEN)
SEED = 7

# Hindernisse: Zeitpunkt, an dem die Kamera das Hindernis erreicht
OBSTACLES = [
    {"type": "JUMP", "t": 3.0, "kind": "log"},
    {"type": "DUCK", "t": 5.5, "kind": "beam"},
    {"type": "LEFT", "t": 8.0, "kind": "rock"},
]

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []
def arg(name, default=None):
    return argv[argv.index(name) + 1] if name in argv else default

OUT = os.path.abspath(arg("--out", ".shots/blender"))
ONLY = [int(f) for f in arg("--frames", "").split(",") if f]
SCALE = int(arg("--scale", "100"))
ASSETS = os.path.abspath(arg("--assets")) if arg("--assets") else None
random.seed(SEED)


def path_x(y):
    return PATH_AMP * math.sin(y / PATH_LEN)


def path_dx(y):
    return PATH_AMP / PATH_LEN * math.cos(y / PATH_LEN)


def path_point(s):
    """Punkt auf dem Weg (s ≈ Strecke entlang y), Tangente und Normale (nach rechts)."""
    p = Vector((path_x(s), s, 0.0))
    t = Vector((path_dx(s), 1.0, 0.0)).normalized()
    n = Vector((t.y, -t.x, 0.0))  # rechts von der Laufrichtung
    return p, t, n


def smooth(a, b, x):
    u = min(1.0, max(0.0, (x - a) / (b - a)))
    return u * u * (3 - 2 * u)


def ground_h(x, y):
    """Gelände: Weg flach, daneben sanfte Schneehügel."""
    d = abs(x - path_x(y))
    hills = noise.fractal(Vector((x * 0.04, y * 0.04, 0.3)), 0.6, 2.0, 4) * 2.2
    drifts = noise.noise(Vector((x * 0.25, y * 0.25, 1.7))) * 0.25
    return (hills + drifts) * smooth(2.2, 9.0, d) + 0.06 * smooth(1.6, 2.4, d)


# ---------------------------------------------------------------- Szene leeren
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.fps = FPS
scene.frame_start = 1
scene.frame_end = FPS * SECONDS


# ---------------------------------------------------------------- Materialien
def node_mat(name):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new("ShaderNodeOutputMaterial")
    bsdf = nt.nodes.new("ShaderNodeBsdfPrincipled")
    nt.links.new(bsdf.outputs["BSDF"], out.inputs["Surface"])
    return m, nt, bsdf


def snow_mix(nt, bsdf, base_color_socket, threshold=0.55):
    """Schnee oben auf Flächen (Normale zeigt nach oben) über die Grundfarbe mischen."""
    geo = nt.nodes.new("ShaderNodeNewGeometry")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    nt.links.new(geo.outputs["Normal"], sep.inputs[0])
    nz = nt.nodes.new("ShaderNodeTexNoise")
    nz.inputs["Scale"].default_value = 6.0
    add = nt.nodes.new("ShaderNodeMath")
    add.operation = "ADD"
    nt.links.new(sep.outputs["Z"], add.inputs[0])
    sub = nt.nodes.new("ShaderNodeMath")
    sub.operation = "MULTIPLY_ADD"
    nt.links.new(nz.outputs["Fac"], sub.inputs[0])
    sub.inputs[1].default_value = 0.5
    sub.inputs[2].default_value = -0.25
    nt.links.new(sub.outputs[0], add.inputs[1])
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = threshold
    ramp.color_ramp.elements[1].position = threshold + 0.08
    nt.links.new(add.outputs[0], ramp.inputs["Fac"])
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    nt.links.new(ramp.outputs["Color"], mix.inputs["Factor"])
    nt.links.new(base_color_socket, mix.inputs["A"])
    mix.inputs["B"].default_value = (0.92, 0.95, 1.0, 1)
    nt.links.new(mix.outputs["Result"], bsdf.inputs["Base Color"])
    rough = nt.nodes.new("ShaderNodeMapRange")
    nt.links.new(ramp.outputs["Color"], rough.inputs["Value"])
    rough.inputs["To Min"].default_value = 0.8
    rough.inputs["To Max"].default_value = 0.5
    nt.links.new(rough.outputs["Result"], bsdf.inputs["Roughness"])
    return ramp


def bump(nt, bsdf, scale, strength, detail=6):
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = scale
    n.inputs["Detail"].default_value = detail
    b = nt.nodes.new("ShaderNodeBump")
    b.inputs["Strength"].default_value = strength
    nt.links.new(n.outputs["Fac"], b.inputs["Height"])
    nt.links.new(b.outputs["Normal"], bsdf.inputs["Normal"])


# Schnee-Boden mit getretenem Weg (Farbattribut "path")
snow, nt, bsdf = node_mat("Schnee")
attr = nt.nodes.new("ShaderNodeAttribute")
attr.attribute_name = "path"
mixc = nt.nodes.new("ShaderNodeMix")
mixc.data_type = "RGBA"
nt.links.new(attr.outputs["Fac"], mixc.inputs["Factor"])
mixc.inputs["A"].default_value = (0.9, 0.93, 0.98, 1)
mixc.inputs["B"].default_value = (0.42, 0.38, 0.36, 1)
nt.links.new(mixc.outputs["Result"], bsdf.inputs["Base Color"])
bsdf.inputs["Roughness"].default_value = 0.55
bsdf.inputs["Subsurface Weight"].default_value = 0.15
bsdf.inputs["Subsurface Radius"].default_value = (0.6, 0.7, 1.0)
bsdf.inputs["Specular IOR Level"].default_value = 0.35
bump(nt, bsdf, 18.0, 0.25)

bark, nt, bsdf = node_mat("Rinde")
# Längsrillen: Rauschen in Objektkoordinaten, entlang der Stammachse (z) stark gestreckt
tc = nt.nodes.new("ShaderNodeTexCoord")
mp = nt.nodes.new("ShaderNodeMapping")
mp.inputs["Scale"].default_value = (14.0, 14.0, 1.2)
nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
wave = nt.nodes.new("ShaderNodeTexNoise")
wave.inputs["Scale"].default_value = 2.5
wave.inputs["Detail"].default_value = 8.0
wave.inputs["Roughness"].default_value = 0.65
nt.links.new(mp.outputs["Vector"], wave.inputs["Vector"])
ramp = nt.nodes.new("ShaderNodeValToRGB")
ramp.color_ramp.elements[0].position = 0.35
ramp.color_ramp.elements[0].color = (0.07, 0.045, 0.03, 1)
ramp.color_ramp.elements[1].position = 0.7
ramp.color_ramp.elements[1].color = (0.3, 0.21, 0.14, 1)
nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
snow_mix(nt, bsdf, ramp.outputs["Color"], 0.6)
bump(nt, bsdf, 30.0, 0.5)

needles, nt, bsdf = node_mat("Nadeln")
info = nt.nodes.new("ShaderNodeObjectInfo")
nramp = nt.nodes.new("ShaderNodeValToRGB")
nramp.color_ramp.elements[0].color = (0.02, 0.09, 0.05, 1)
nramp.color_ramp.elements[1].color = (0.06, 0.18, 0.08, 1)
nt.links.new(info.outputs["Random"], nramp.inputs["Fac"])
snow_mix(nt, bsdf, nramp.outputs["Color"], 0.72)
bump(nt, bsdf, 40.0, 0.6)

stone, nt, bsdf = node_mat("Fels")
sn = nt.nodes.new("ShaderNodeTexNoise")
sn.inputs["Scale"].default_value = 3.0
sramp = nt.nodes.new("ShaderNodeValToRGB")
sramp.color_ramp.elements[0].color = (0.16, 0.17, 0.19, 1)
sramp.color_ramp.elements[1].color = (0.38, 0.38, 0.4, 1)
nt.links.new(sn.outputs["Fac"], sramp.inputs["Fac"])
snow_mix(nt, bsdf, sramp.outputs["Color"], 0.45)
bump(nt, bsdf, 12.0, 0.7)


# ---------------------------------------------------------------- CC0-Assets (optional)
def asset(*parts):
    return os.path.join(ASSETS, *parts)


def image(path, data=False):
    im = bpy.data.images.load(path, check_existing=True)
    if data:
        im.colorspace_settings.name = "Non-Color"
    return im


def pbr(nt, bsdf, folder, vector):
    """Foto-Textur (Diffuse, Rauheit, Normal) an den Principled-Shader hängen; liefert die Farbe."""
    def tex(name, data):
        t = nt.nodes.new("ShaderNodeTexImage")
        t.image = image(asset(folder, name), data)
        nt.links.new(vector, t.inputs["Vector"])
        return t
    diff = tex("Diffuse.jpg", False)
    rough = tex("Rough.jpg", True)
    nrm = tex("nor_gl.jpg", True)
    nmap = nt.nodes.new("ShaderNodeNormalMap")
    nt.links.new(nrm.outputs["Color"], nmap.inputs["Color"])
    nt.links.new(rough.outputs["Color"], bsdf.inputs["Roughness"])
    nt.links.new(nmap.outputs["Normal"], bsdf.inputs["Normal"])
    return diff.outputs["Color"], nmap


def add_snow(mat, threshold):
    """Schnee auf nach oben zeigende Flächen eines importierten Materials legen."""
    nt = mat.node_tree
    bsdf = next((n for n in nt.nodes if n.type == "BSDF_PRINCIPLED"), None)
    if not bsdf:
        return
    link = next((l for l in nt.links if l.to_socket == bsdf.inputs["Base Color"]), None)
    if link:
        src = link.from_socket
        nt.links.remove(link)
    else:
        rgb = nt.nodes.new("ShaderNodeRGB")
        rgb.outputs[0].default_value = bsdf.inputs["Base Color"].default_value
        src = rgb.outputs[0]
    rough_src = next((l.from_socket for l in nt.links if l.to_socket == bsdf.inputs["Roughness"]), None)
    snow_mix(nt, bsdf, src, threshold)
    if rough_src:  # Rauheit der Foto-Textur behalten (snow_mix ersetzt die Verbindung)
        nt.links.new(rough_src, bsdf.inputs["Roughness"])


templates = bpy.data.collections.new("Vorlagen")
scene.collection.children.link(templates)


def import_model(aid, snow_threshold=None):
    """glTF importieren; die Meshes dienen als Vorlage für Instanzen (selbst nicht gerendert)."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=asset(aid, f"{aid}_1k.gltf"))
    objs = [o for o in bpy.data.objects if o not in before]
    meshes = []
    for o in objs:
        for c in o.users_collection:
            c.objects.unlink(o)
        templates.objects.link(o)
        if o.type == "MESH":
            o.data.transform(o.matrix_world)  # Import-Drehung (y-oben → z-oben) in die Daten übernehmen
            o.matrix_world.identity()
            meshes.append(o.data)
    if snow_threshold is not None:
        for mat in {m for me in meshes for m in me.materials if m}:
            add_snow(mat, snow_threshold)
    return meshes


_bottoms = {}


def bottom(me):
    """Unterkante eines Meshes (gemerkt: die Tannen haben Millionen Punkte)."""
    if me.name not in _bottoms:
        import numpy as np
        co = np.empty(len(me.vertices) * 3, dtype=np.float32)
        me.vertices.foreach_get("co", co)
        _bottoms[me.name] = float(co[2::3].min())
    return _bottoms[me.name]


def place(me, loc, scale=(1, 1, 1), rot=(0, 0, 0), name="Asset", coll=None):
    o = bpy.data.objects.new(name, me)
    o.location = loc
    o.scale = scale
    o.rotation_euler = rot
    (coll or scene.collection).objects.link(o)
    return o


if ASSETS:
    # Schnee-Boden aus Foto-Texturen; getretener Weg dunkler und unebener
    snow, nt, bsdf = node_mat("Schnee")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (0.45, 0.45, 0.45)  # Textur deckt ca. 2,2 m
    nt.links.new(tc.outputs["Object"], mp.inputs["Vector"])
    # Von der Foto-Textur nur Struktur und Rauheit: ihre Farbe wirkt als Boden grau wie Eis
    _, nmap = pbr(nt, bsdf, "snow_02", mp.outputs["Vector"])
    attr = nt.nodes.new("ShaderNodeAttribute")
    attr.attribute_name = "path"
    tint = nt.nodes.new("ShaderNodeMix")
    tint.data_type = "RGBA"
    nt.links.new(attr.outputs["Fac"], tint.inputs["Factor"])
    tint.inputs["A"].default_value = (0.9, 0.93, 0.98, 1)
    tint.inputs["B"].default_value = (0.5, 0.47, 0.46, 1)
    nt.links.new(tint.outputs["Result"], bsdf.inputs["Base Color"])
    strength = nt.nodes.new("ShaderNodeMapRange")
    nt.links.new(attr.outputs["Fac"], strength.inputs["Value"])
    strength.inputs["To Min"].default_value = 0.5
    strength.inputs["To Max"].default_value = 1.6
    nt.links.new(strength.outputs["Result"], nmap.inputs["Strength"])
    bsdf.inputs["Subsurface Weight"].default_value = 0.12
    bsdf.inputs["Subsurface Radius"].default_value = (0.6, 0.7, 1.0)

    # Rinde für Pfosten (Zylinder mit UVs)
    bark, nt, bsdf = node_mat("Rinde")
    uv = nt.nodes.new("ShaderNodeTexCoord")
    mp = nt.nodes.new("ShaderNodeMapping")
    mp.inputs["Scale"].default_value = (2.0, 1.0, 1.0)
    nt.links.new(uv.outputs["UV"], mp.inputs["Vector"])
    color, _ = pbr(nt, bsdf, "bark_brown_02", mp.outputs["Vector"])
    snow_mix(nt, bsdf, color, 0.6)

    FIRS = import_model("fir_tree_01", 0.55) if int(arg("--firs", "0")) else []
    TRUNK = import_model("dead_tree_trunk", 0.6)[0]
    BOULDER = import_model("boulder_01", 0.5)[0]
    PEBBLES = [BOULDER]  # rock_07/rock_09 wirken vergrößert wie Holzbrocken
    STUMP = import_model("tree_stump_01", 0.5)[0]


# ---------------------------------------------------------------- Gelände
def make_ground():
    size, res = 140, 220
    bpy.ops.mesh.primitive_grid_add(x_subdivisions=res, y_subdivisions=res, size=size, location=(0, 30, 0))
    g = bpy.context.active_object
    g.name = "Boden"
    me = g.data
    col = me.color_attributes.new("path", "FLOAT_COLOR", "POINT")
    for v in me.vertices:
        w = g.matrix_world @ v.co
        v.co.z = ground_h(w.x, w.y)
        d = abs(w.x - path_x(w.y))
        k = 1 - smooth(0.8, 1.7, d)
        k *= 0.55 + 0.45 * (0.5 + 0.5 * noise.noise(Vector((w.x * 2.5, w.y * 2.5, 4.0))))
        col.data[v.index].color = (k, k, k, 1)
    for p in me.polygons:
        p.use_smooth = True
    me.materials.append(snow)
    return g


make_ground()


# ---------------------------------------------------------------- Bäume (eine Vorlage, viele Instanzen)
def join(objs, name):
    bpy.ops.object.select_all(action="DESELECT")
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.active_object
    o.name = name
    return o


def make_pine():
    parts = []
    bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=0.22, depth=2.4, location=(0, 0, 1.2))
    trunk = bpy.context.active_object
    trunk.data.materials.append(bark)
    parts.append(trunk)
    levels = 9
    for i in range(levels):
        f = i / (levels - 1)
        r = 2.4 * (1 - f) ** 1.1 + 0.35
        h = 2.0 - f * 0.8
        z = 1.2 + i * 0.95
        bpy.ops.mesh.primitive_cone_add(vertices=28, radius1=r, radius2=0.04, depth=h, location=(0, 0, z + h / 2))
        c = bpy.context.active_object
        # Zweigspitzen: Rand gezackt, Spitzen hängen nach unten, leicht schief
        tilt = Vector((random.uniform(-0.08, 0.08), random.uniform(-0.08, 0.08), 0))
        for v in c.data.vertices:
            if v.co.z < 0:
                a = math.atan2(v.co.y, v.co.x)
                tip = 0.5 + 0.5 * math.cos(a * 9 + i * 2.1)
                k = 0.78 + 0.32 * tip + random.uniform(-0.05, 0.05)
                v.co.x *= k
                v.co.y *= k
                v.co.z -= 0.45 * tip * r / 2.4 + 0.1
                v.co += tilt * r
        c.data.materials.append(needles)
        parts.append(c)
    t = join(parts, "Tanne")
    for p in t.data.polygons:
        p.use_smooth = False
    return t


pine = make_pine()
pine.location = (0, -500, 0)  # Vorlage außer Sicht
trees = bpy.data.collections.new("Wald")
scene.collection.children.link(trees)
# Echte Fichten (fir_tree_01, je 2,3 Mio. Dreiecke, Nadeln als Alpha-Karten) sind mit Eevee auf dem
# M4 nicht tragbar: 10 Stück kosten ca. 40 min pro Bild, und die Schneeschicht färbt die Nadelkarten weiß.
# Standard daher 0 (Low-Poly-Tannen); --firs N setzt N Fichten nah an den Weg.
FIRS_N = int(arg("--firs", "0"))
NEAR = 16.0 if FIRS_N else 0.0  # bis hierhin echte Fichten, dahinter Low-Poly-Tannen
if ASSETS and FIRS_N:
    near = 0
    tries = 0
    while near < FIRS_N and tries < 20000:
        tries += 1
        y = random.uniform(-10, 85)
        x = path_x(y) + random.uniform(-NEAR, NEAR)
        d = abs(x - path_x(y))
        if d < 3.8 or (d < 6.5 and random.random() < 0.5):
            continue
        me = random.choice(FIRS)
        s = random.uniform(0.5, 0.8)
        place(me, (x, y, ground_h(x, y) - bottom(me) * s - 0.15), (s, s, s),
              (0, 0, random.uniform(0, 6.28)), f"Fichte.{near:03d}", trees)
        near += 1
placed = 0
tries = 0
while placed < 650 and tries < 20000:
    tries += 1
    y = random.uniform(-15, 95)
    x = path_x(y) + random.uniform(-45, 45)
    d = abs(x - path_x(y))
    if d < 3.6 or (d < 6 and random.random() < 0.6) or (ASSETS and d < NEAR):
        continue
    o = bpy.data.objects.new(f"Tanne.{placed:03d}", pine.data)  # verknüpfte Daten = Instanz
    s = random.uniform(0.65, 1.45)
    o.scale = (s, s, s * random.uniform(0.9, 1.15))
    o.location = (x, y, ground_h(x, y) - 0.2)
    o.rotation_euler = (random.uniform(-0.03, 0.03), random.uniform(-0.03, 0.03), random.uniform(0, 6.28))
    trees.objects.link(o)
    placed += 1


# ---------------------------------------------------------------- Felsen und Hindernisse
def rock(loc, scale, seed):
    bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=4, radius=1, location=loc)
    r = bpy.context.active_object
    for v in r.data.vertices:
        k = 1 + 0.28 * noise.fractal(v.co * 1.3 + Vector((seed, 0, 0)), 0.6, 2.0, 4)
        v.co *= k
    r.scale = scale
    r.data.materials.append(stone)
    for p in r.data.polygons:
        p.use_smooth = True
    return r


def log(center, axis_angle, length, radius, z):
    bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=radius, depth=length, location=(center.x, center.y, z))
    o = bpy.context.active_object
    o.rotation_euler = (0, math.pi / 2, axis_angle)
    o.data.materials.append(bark)
    for p in o.data.polygons:
        p.use_smooth = True
    return o


events = []
for ob in OBSTACLES:
    s = SPEED * ob["t"]
    p, t, n = path_point(s)
    heading = math.atan2(t.y, t.x)  # Laufrichtung in der XY-Ebene
    across = heading + math.pi / 2
    if ASSETS and ob["kind"] == "log":
        s3 = (1.55, 2.1, 2.1)  # Stamm (3 m) auf ca. 4,7 m Länge und 0,6 m Dicke
        place(TRUNK, (p.x, p.y, -bottom(TRUNK) * s3[2] - 0.04), s3, (0, 0, heading - math.pi / 2), "Baumstamm")
        place(BOULDER, p + n * 2.7 + Vector((0, 0, -0.25)), (0.5, 0.5, 0.45), (0, 0, 1.0), "Stein")
    elif ASSETS and ob["kind"] == "beam":
        s3 = (1.7, 1.25, 1.25)
        mid = (bottom(TRUNK) + max(v.co.z for v in TRUNK.vertices)) / 2
        place(TRUNK, (p.x, p.y, 1.02 - mid * s3[2]), s3, (0, 0, heading - math.pi / 2), "Balken")
        for side in (-1, 1):
            q = p + n * side * 2.2
            bpy.ops.mesh.primitive_cylinder_add(vertices=16, radius=0.15, depth=1.4, location=(q.x, q.y, 0.6))
            bpy.context.active_object.data.materials.append(bark)
    elif ASSETS and ob["kind"] == "rock":
        k = 1.25  # deutlich als Hindernis erkennbar
        place(BOULDER, (p + n * 0.3).to_3d() + Vector((0, 0, -bottom(BOULDER) * k - 0.2)), (k, k, k), (0, 0, 2.2), "Felsen")
    elif ob["kind"] == "log":
        log(p, -math.pi / 2 + heading, 4.6, 0.3, 0.28)
        rock(p + n * 2.6 + Vector((0, 0, 0.1)), (0.6, 0.5, 0.4), 3)
    elif ob["kind"] == "beam":
        log(p, -math.pi / 2 + heading, 5.0, 0.17, 1.02)
        for side in (-1, 1):
            q = p + n * side * 2.2
            bpy.ops.mesh.primitive_cylinder_add(vertices=12, radius=0.14, depth=1.3, location=(q.x, q.y, 0.6))
            post = bpy.context.active_object
            post.data.materials.append(bark)
    elif ob["kind"] == "rock":
        rock(p + n * 0.35 + Vector((0, 0, 0.2)), (1.0, 0.85, 0.75), 11)
    events.append({"type": ob["type"], "t": ob["t"], "window": [round(ob["t"] - 0.45, 2), round(ob["t"] + 0.25, 2)]})

# kleine Felsen und Baumstümpfe am Wegrand
if ASSETS:
    for i in range(60):
        y = random.uniform(0, 80)
        x = path_x(y) + random.choice((-1, 1)) * random.uniform(2.2, 7)
        me = random.choice(PEBBLES)
        k = random.uniform(0.15, 0.45)
        place(me, (x, y, ground_h(x, y) - bottom(me) * k - 0.08), (k, k * random.uniform(0.8, 1.2), k), (0, 0, random.uniform(0, 6.28)), "Stein")
    for i in range(7):
        y = random.uniform(5, 70)
        x = path_x(y) + random.choice((-1, 1)) * random.uniform(3.2, 7)
        place(STUMP, (x, y, ground_h(x, y) - bottom(STUMP) * 0.8 - 0.05), (0.8, 0.8, 0.8), (0, 0, random.uniform(0, 6.28)), "Stumpf")
for i in range(0 if ASSETS else 40):
    y = random.uniform(0, 80)
    side = random.choice((-1, 1))
    x = path_x(y) + side * random.uniform(2.3, 6)
    rock(Vector((x, y, ground_h(x, y) - 0.05)), tuple(random.uniform(0.15, 0.5) for _ in range(3)), i)


# ---------------------------------------------------------------- Schneefall (Partikel über dem Weg)
bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=0.03, location=(0, -500, 0))
flake = bpy.context.active_object
flake.name = "Flocke"
fm, fnt, fb = node_mat("Flocke")
fb.inputs["Base Color"].default_value = (1, 1, 1, 1)
fb.inputs["Emission Color"].default_value = (1, 1, 1, 1)
fb.inputs["Emission Strength"].default_value = 0.6
flake.data.materials.append(fm)
bpy.ops.mesh.primitive_plane_add(size=1, location=(0, 25, 9))
em = bpy.context.active_object
em.name = "Schneewolke"
em.scale = (24, 60, 1)
ps_mod = em.modifiers.new("Schnee", "PARTICLE_SYSTEM")
ps = ps_mod.particle_system.settings
ps.count = 14000
ps.frame_start = -200
ps.frame_end = FPS * SECONDS
ps.lifetime = 400
ps.emit_from = "FACE"
ps.normal_factor = 0.0
ps.object_align_factor[2] = -0.6
ps.factor_random = 0.25
ps.effector_weights.gravity = 0.0
ps.brownian_factor = 0.12
ps.render_type = "OBJECT"
ps.instance_object = flake
ps.particle_size = 1.0
ps.size_random = 0.6
ps.use_rotation_instance = False
em.show_instancer_for_render = False

# ---------------------------------------------------------------- Licht und Himmel
bpy.ops.object.light_add(type="SUN", location=(0, 0, 20))
sun = bpy.context.active_object
sun.data.energy = 7.5
sun.data.color = (1.0, 0.78, 0.55)
sun.data.angle = math.radians(1.5)
# Sonne tief, seitlich hinter der Kamera (links): Schnee glitzert, Baumschatten fallen schräg über den Weg
sun_dir = Vector((0.55, 0.78, -0.3)).normalized()  # Richtung, in die das Licht fällt
sun.rotation_euler = sun_dir.to_track_quat("-Z", "Y").to_euler()
sun_elev = math.asin(-sun_dir.z)
sun_az = math.atan2(-sun_dir.x, -sun_dir.y)

world = bpy.data.worlds.new("Himmel")
scene.world = world
world.use_nodes = True
wn = world.node_tree
for n in list(wn.nodes):
    wn.nodes.remove(n)
wout = wn.nodes.new("ShaderNodeOutputWorld")
bg = wn.nodes.new("ShaderNodeBackground")
sky = wn.nodes.new("ShaderNodeTexSky")
sky.sky_type = "NISHITA"
sky.sun_elevation = sun_elev
sky.sun_rotation = sun_az
sky.sun_disc = False
sky.air_density = 1.2
sky.dust_density = 2.5
bg.inputs["Strength"].default_value = 0.5
if ASSETS:
    env = wn.nodes.new("ShaderNodeTexEnvironment")
    env.image = image(asset("horn-koppe_snow", "horn-koppe_snow_4k.hdr"))
    emap = wn.nodes.new("ShaderNodeMapping")
    emap.inputs["Rotation"].default_value = (0, 0, math.radians(float(arg("--hdri-rot", "0"))))
    wn.links.new(wn.nodes.new("ShaderNodeTexCoord").outputs["Generated"], emap.inputs["Vector"])
    wn.links.new(emap.outputs["Vector"], env.inputs["Vector"])
    wn.links.new(env.outputs["Color"], bg.inputs["Color"])
    bg.inputs["Strength"].default_value = float(arg("--hdri-strength", "0.6"))
    sun.data.energy = 9.0
    if hasattr(world, "sun_threshold"):
        world.sun_threshold = 1e4  # Sonne kommt vom Sonnenlicht, nicht doppelt aus dem HDRI
else:
    wn.links.new(sky.outputs["Color"], bg.inputs["Color"])
wn.links.new(bg.outputs["Background"], wout.inputs["Surface"])
# Dunst: kein Welt-Volumen (Eevee rendert damit im Hintergrundmodus schwarz), sondern Tiefennebel
# über den Mist-Pass im Compositor (siehe unten).
world.mist_settings.start = 12
world.mist_settings.depth = 110
world.mist_settings.falloff = "QUADRATIC"


# ---------------------------------------------------------------- Kamera (Ego-Perspektive)
def jump_z(t):
    """Höhenänderung der Kamera: Sprungbogen über JUMP, Abtauchen unter DUCK (Summe aller Hindernisse)."""
    z = 0.0
    for ob in OBSTACLES:
        if ob["type"] == "JUMP":
            a, b = ob["t"] - 0.32, ob["t"] + 0.3
            if a <= t <= b:
                z += 0.55 * math.sin(math.pi * (t - a) / (b - a))
        elif ob["type"] == "DUCK":
            z -= 0.62 * smooth(ob["t"] - 0.55, ob["t"] - 0.2, t) * (1 - smooth(ob["t"] + 0.15, ob["t"] + 0.5, t))
    return z


def side_x(t):
    off = 0.0
    for ob in OBSTACLES:
        if ob["type"] in ("LEFT", "RIGHT"):
            sign = -1 if ob["type"] == "LEFT" else 1
            off += sign * 1.35 * smooth(ob["t"] - 0.9, ob["t"] - 0.45, t) * (1 - smooth(ob["t"] + 0.45, ob["t"] + 0.9, t))
    return off


def cam_pose(t):
    s = SPEED * t
    p, tan, n = path_point(s)
    run = 0.0 if any(abs(t - ob["t"]) < 0.5 and ob["type"] != "LEFT" for ob in OBSTACLES) else 1.0
    bob = 0.035 * math.sin(t * 2 * math.pi * 2.6) * run  # Laufschritte
    sway = 0.02 * math.sin(t * 2 * math.pi * 1.3)
    eye = p + n * (side_x(t) + sway) + Vector((0, 0, EYE + jump_z(t) + bob))
    ahead, _, _ = path_point(s + 7)
    target = ahead + n * side_x(t + 0.3) * 0.6 + Vector((0, 0, EYE * 0.82 + jump_z(t) * 0.5))
    return eye, target


bpy.ops.object.camera_add()
cam = bpy.context.active_object
scene.camera = cam
cam.data.lens = 22
cam.data.sensor_width = 36
cam.data.clip_end = 300
for f in range(scene.frame_start, scene.frame_end + 1):
    t = (f - 1) / FPS
    eye, target = cam_pose(t)
    cam.location = eye
    cam.rotation_euler = (target - eye).to_track_quat("-Z", "Y").to_euler()
    cam.keyframe_insert("location", frame=f)
    cam.keyframe_insert("rotation_euler", frame=f)


# ---------------------------------------------------------------- Rendern
# --build-only: nur die Szene aufbauen (z. B. für tools/blender/lauf_export.py), nicht rendern
if "--build-only" not in argv:
    r = scene.render
    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    r.engine = "BLENDER_EEVEE_NEXT" if "BLENDER_EEVEE_NEXT" in engines else "BLENDER_EEVEE"
    if arg("--engine"):
        r.engine = arg("--engine")  # z. B. BLENDER_WORKBENCH zur Fehlersuche
    ee = scene.eevee
    for k, v in {
        "taa_render_samples": 48, "use_raytracing": True, "use_shadows": True, "shadow_ray_count": 2,
        "volumetric_end": 140.0, "volumetric_tile_size": "8", "use_volumetric_shadows": True,
        "fast_gi_method": "GLOBAL_ILLUMINATION",
    }.items():
        if hasattr(ee, k):
            try:
                setattr(ee, k, v)
            except Exception:
                pass
    if hasattr(r, "use_motion_blur"):
        r.use_motion_blur = True
        r.motion_blur_shutter = 0.4
    r.resolution_x, r.resolution_y = 1920, 1080
    r.resolution_percentage = SCALE
    r.image_settings.file_format = "PNG"
    scene.view_settings.view_transform = "AgX"
    try:
        scene.view_settings.look = "AgX - Medium High Contrast"
    except TypeError:
        pass

    # Compositor: Tiefennebel in Horizontfarbe und leichtes Leuchten heller Stellen
    scene.view_layers[0].use_pass_mist = True
    scene.use_nodes = True
    cn = scene.node_tree
    for n in list(cn.nodes):
        cn.nodes.remove(n)
    rl = cn.nodes.new("CompositorNodeRLayers")
    fog = cn.nodes.new("CompositorNodeMixRGB")
    fog.blend_type = "MIX"
    fog.inputs[2].default_value = (0.6, 0.73, 0.93, 1)  # bläulicher Winterdunst
    fac = cn.nodes.new("CompositorNodeMath")
    fac.operation = "MULTIPLY"
    fac.inputs[1].default_value = 0.5
    cn.links.new(rl.outputs["Mist"], fac.inputs[0])
    cn.links.new(fac.outputs[0], fog.inputs[0])
    cn.links.new(rl.outputs["Image"], fog.inputs[1])
    glare = cn.nodes.new("CompositorNodeGlare")
    glare.glare_type = "FOG_GLOW"
    glare.quality = "MEDIUM"
    glare.threshold = 0.9
    glare.mix = -0.85
    cn.links.new(fog.outputs[0], glare.inputs["Image"])
    sat = cn.nodes.new("CompositorNodeHueSat")
    sat.inputs["Saturation"].default_value = 1.18
    cn.links.new(glare.outputs["Image"], sat.inputs["Image"])
    comp = cn.nodes.new("CompositorNodeComposite")
    cn.links.new(sat.outputs["Image"], comp.inputs["Image"])
    r.use_compositing = True

    os.makedirs(os.path.join(OUT, "frames"), exist_ok=True)
    with open(os.path.join(OUT, "probestrecke.json"), "w") as fh:
        json.dump({"fps": FPS, "seconds": SECONDS, "speed": SPEED, "events": events}, fh, indent=2)

    # Schneefall für alle Bilder vorab berechnen (sonst fehlen die Flocken beim direkten Sprung auf ein Bild)
    scene.frame_set(scene.frame_start)
    with bpy.context.temp_override(scene=scene, point_cache=ps_mod.particle_system.point_cache):
        bpy.ops.ptcache.bake_all(bake=True)

    frames = ONLY or list(range(scene.frame_start, scene.frame_end + 1))
    for f in frames:
        scene.frame_set(f)
        r.filepath = os.path.join(OUT, "frames", f"{f:04d}.png")
        bpy.ops.render.render(write_still=True)
    print("FERTIG", len(frames), "Bilder")
