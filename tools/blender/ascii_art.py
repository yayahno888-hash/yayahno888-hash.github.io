"""Macht aus dem 3D-Logo und dem Namen ASCII-Art für die Website.

Aufruf (Blender im Hintergrund, ohne Fenster):
  blender -b --factory-startup -P tools/blender/ascii_art.py -- img/logo.glb tools/ascii

Ablauf:
  1. Logo (img/logo.glb) laden und von vorne mit einer orthografischen Kamera rendern
  2. Namen als 3D-Text anlegen und genauso rendern
  3. Jedes Bild in ein Raster aus Zeichen umwandeln: helle Pixel = dichte Zeichen ("@#"),
     dunkle = leere ("  "). Zeichen sind etwa doppelt so hoch wie breit, darum halb so viele Zeilen.
Ergebnis: tools/ascii/star.txt und tools/ascii/name.txt (werden in index.html eingefügt).
"""
import os
import sys

import bpy

args = [a for a in (sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []) if a != "--frames"]
GLB = args[0] if args else "img/logo.glb"
OUT = args[1] if len(args) > 1 else "tools/ascii"
RAMP = " .:-=+*#%@"


def scene_base(width, height):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = "BLENDER_EEVEE"
    scene.render.resolution_x = width
    scene.render.resolution_y = height
    scene.render.film_transparent = False
    scene.view_settings.view_transform = "Standard"
    world = bpy.data.worlds.new("w")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs[0].default_value = (0, 0, 0, 1)
    scene.world = world
    return scene


def white_material():
    """Leuchtendes Weiß mit leichter Schattierung, damit Kanten im ASCII sichtbar bleiben"""
    m = bpy.data.materials.new("w")
    m.use_nodes = True
    bsdf = m.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Emission Color"].default_value = (1, 1, 1, 1)
    bsdf.inputs["Emission Strength"].default_value = 0.7
    return m


def camera(scale, tilt=0.0, front=False):
    """front=True: Blick entlang +Y (so liegt das importierte Logo, glTF dreht die Achsen),
    sonst von oben entlang -Z (Text liegt flach in XY)"""
    cam = bpy.data.objects.new("cam", bpy.data.cameras.new("cam"))
    cam.data.type = "ORTHO"
    cam.data.ortho_scale = scale
    if front:
        cam.location = (0, -10, tilt * 10)
        cam.rotation_euler = (1.5708 - tilt, 0, 0)
    else:
        cam.location = (0, 0, 10)
    bpy.context.collection.objects.link(cam)
    bpy.context.scene.camera = cam
    sun = bpy.data.objects.new("sun", bpy.data.lights.new("sun", "SUN"))
    sun.data.energy = 3
    sun.rotation_euler = (0.5, -0.4, 0)
    bpy.context.collection.objects.link(sun)


def render_to_ascii(cols, name, keep_rows=False):
    scene = bpy.context.scene
    path = os.path.abspath(os.path.join(OUT, name + ".png"))
    scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
    img = bpy.data.images.load(path)
    w, h = img.size
    px = list(img.pixels)
    rows = round(cols * h / w / 2)
    lines = []
    for r in range(rows):
        line = ""
        for c in range(cols):
            # Mittelwert eines kleinen Blocks, Bild steht in Blender auf dem Kopf (unten = Zeile 0)
            x0, x1 = int(c * w / cols), int((c + 1) * w / cols)
            y0, y1 = int((rows - r - 1) * h / rows), int((rows - r) * h / rows)
            total, n = 0.0, 0
            for y in range(y0, max(y1, y0 + 1)):
                for x in range(x0, max(x1, x0 + 1)):
                    i = (y * w + x) * 4
                    total += 0.3 * px[i] + 0.59 * px[i + 1] + 0.11 * px[i + 2]
                    n += 1
            v = min(0.999, total / n)
            line += RAMP[int(v * len(RAMP))]
        lines.append(line.rstrip())
    os.remove(path)
    bpy.data.images.remove(img)
    if keep_rows:  # Animation: alle Bilder gleich hoch lassen, sonst springt die Figur
        return lines
    # leere Zeilen oben und unten weg
    while lines and not lines[0].strip():
        lines.pop(0)
    while lines and not lines[-1].strip():
        lines.pop()
    with open(os.path.join(OUT, name + ".txt"), "w", encoding="utf-8") as f:
        f.write("\n".join(lines) + "\n")
    print("ascii written:", name, len(lines), "rows")


def star():
    scene_base(400, 400)
    bpy.ops.import_scene.gltf(filepath=GLB)
    mat = white_material()
    for o in bpy.context.scene.objects:
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat)
    camera(2.25, tilt=0.12, front=True)
    render_to_ascii(48, "star")


def name():
    scene_base(1600, 420)
    bpy.ops.object.text_add()
    txt = bpy.context.active_object
    txt.data.body = "KYRYLO YAKHNO"
    txt.data.align_x = "CENTER"
    txt.data.align_y = "CENTER"
    txt.data.extrude = 0.08
    txt.data.space_character = 1.05
    txt.data.offset = 0.025  # Striche etwas dicker
    txt.scale = (1, 1.9, 1)  # höher, damit die Buchstaben im ASCII genug Zeilen bekommen
    txt.data.materials.append(white_material())
    camera(9.2)
    render_to_ascii(92, "name")


def spin_frames(count=36, cols=30):
    """Kleiner Stern, der sich einmal ganz dreht und dabei leicht kippt: Bilder für die Animation
    im Footer. Ergebnis: img/ascii-star.json (Liste von Bildern, jedes Bild eine Liste von Zeilen)."""
    import json
    import math
    scene_base(240, 240)
    bpy.ops.import_scene.gltf(filepath=GLB)
    mat = white_material()
    pivot = bpy.data.objects.new("pivot", None)
    bpy.context.collection.objects.link(pivot)
    for o in list(bpy.context.scene.objects):
        if o.type == "MESH":
            o.data.materials.clear()
            o.data.materials.append(mat)
        if o.parent is None and o is not pivot and o.type != "CAMERA":
            o.parent = pivot
    camera(2.35, front=True)
    frames = []
    for i in range(count):
        a = i / count * 2 * math.pi
        # Drehung in der Bildebene (Y-Achse nach dem glTF-Import) plus leichtes Kippen für Tiefe
        pivot.rotation_euler = (math.sin(a) * 0.35, -a, math.cos(a) * 0.25)
        frames.append(render_to_ascii(cols, f"f{i:02d}", keep_rows=True))
    # gemeinsame leere Ränder oben/unten entfernen
    rows = len(frames[0])
    top = min(next((r for r in range(rows) if f[r].strip()), rows) for f in frames)
    bottom = max(max((r for r in range(rows) if f[r].strip()), default=0) for f in frames)
    frames = [f[top:bottom + 1] for f in frames]
    with open(os.path.join("img", "ascii-star.json"), "w", encoding="utf-8") as fh:
        json.dump(frames, fh, separators=(",", ":"))
    print("ascii frames:", count, "x", bottom - top + 1, "rows")


os.makedirs(OUT, exist_ok=True)
if "--frames" in sys.argv:
    spin_frames()
else:
    star()
    name()
