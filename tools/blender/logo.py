"""Baut das Logo (Strahlen-Stern) als 3D-Modell für den ersten Bildschirm.

Aufruf (Blender im Hintergrund, ohne Fenster):
  blender -b --factory-startup -P tools/blender/logo.py -- img/logo.glb

Aufbau:
  - 12 Strahlen, jeder ein eigenes Objekt ("ray_00" ... "ray_11"), damit die Website sie beim Intro
    einzeln herauswachsen lassen kann. Der Ursprung jedes Strahls liegt in der Mitte des Sterns,
    die Strahlen zeigen entlang ihrer lokalen +Y-Achse.
  - Querschnitt eines Strahls: flaches Sechseck mit Grat vorne und hinten. Die schrägen Facetten
    spiegeln die Umgebung unterschiedlich – das macht den Chrom-Look aus.
  - Jeder Strahl wird nach außen breiter, das Ende ist leicht schräg, und er ist ein wenig nach
    vorn oder hinten geneigt, damit der Stern räumlich wirkt und nicht flach.
  - Eine gewölbte Mitte ("hub", abgeflachte Kugel) verdeckt die Stelle, an der sich die Strahlen
    überschneiden.
Export ohne Y-oben-Umrechnung: der Stern liegt in der XY-Ebene und schaut nach +Z (zur Kamera).
Material: warmes Weiß; Farbe und Chrom setzt die Website (js/hero.js).
"""
import math
import random
import sys

import bpy
import bmesh

OUT = sys.argv[sys.argv.index("--") + 1] if "--" in sys.argv else "logo.glb"
random.seed(7)

# (Winkel in Grad, Länge, Breite außen) – bewusst unregelmäßig, wie von Hand gezeichnet
RAYS = [
    (92, 1.00, 0.246), (118, 0.92, 0.232), (64, 0.95, 0.232), (14, 0.78, 0.217),
    (-6, 1.00, 0.246), (-34, 0.80, 0.217), (-62, 0.70, 0.203), (-84, 1.00, 0.246),
    (-112, 0.86, 0.232), (-148, 0.62, 0.203), (176, 1.00, 0.246), (154, 0.66, 0.203),
]
DEPTH = 0.34       # Dicke eines Strahls (vom vorderen bis zum hinteren Grat)
EDGE = 0.22        # Höhe der Seitenkante als Anteil der Dicke
PITCH = 0.22       # max. Neigung eines Strahls nach vorn/hinten (rad)
INNER = 0.05       # Abstand des Strahl-Anfangs von der Mitte
W_IN = 0.09        # Breite innen


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def material():
    m = bpy.data.materials.new("logo")
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    bsdf.inputs["Base Color"].default_value = (0.98, 0.96, 0.93, 1)
    bsdf.inputs["Roughness"].default_value = 0.35
    return m


def bevel(obj, width, segments=4):
    mod = obj.modifiers.new("bevel", "BEVEL")
    mod.width = width
    mod.segments = segments
    mod.limit_method = "ANGLE"
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.modifier_apply(modifier="bevel")
    bpy.ops.object.shade_smooth()
    obj.select_set(False)


def make_ray(i, angle, length, w_out, mat):
    me = bpy.data.meshes.new(f"ray_{i:02d}")
    bm = bmesh.new()
    cut = random.uniform(-0.035, 0.035)  # schräges Ende
    d = DEPTH * random.uniform(0.9, 1.0)
    e = d * EDGE

    def ring(y, w, y_tilt=0.0):
        pts = [(-w / 2, -e), (-w / 2, e), (0, d / 2), (w / 2, e), (w / 2, -e), (0, -d / 2)]
        # x-abhängiger Versatz in y ergibt das schräge Ende
        return [bm.verts.new((x, y + y_tilt * (x / max(w, 1e-6)) * 2, z)) for x, z in pts]

    inner = ring(INNER, W_IN)
    outer = ring(length, w_out, cut)
    for k in range(6):
        n = (k + 1) % 6
        bm.faces.new((inner[k], inner[n], outer[n], outer[k]))
    bm.faces.new(list(reversed(inner)))
    bm.faces.new(outer)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    obj = bpy.data.objects.new(me.name, me)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    bevel(obj, 0.018, 3)  # nur leicht runden, die Facetten sollen scharf glänzen
    # Neigung um X kippt den Strahl nach vorn/hinten, Drehung um Z gibt die Richtung (0° = rechts)
    obj.rotation_euler = (random.uniform(-PITCH, PITCH), 0, math.radians(angle - 90))
    return obj


def make_hub(mat):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=48, ring_count=24, radius=0.22)
    hub = bpy.context.active_object
    hub.scale = (1, 1, 0.85)
    bpy.ops.object.transform_apply(scale=True)
    bpy.ops.object.shade_smooth()
    hub.name = "hub"
    hub.data.name = "hub"
    hub.data.materials.append(mat)
    hub.select_set(False)
    return hub


def main():
    reset()
    mat = material()
    for i, (a, l, w) in enumerate(RAYS):
        make_ray(i, a, l, w, mat)
    make_hub(mat)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=OUT, export_format="GLB", use_selection=True,
        export_apply=True, export_yup=False, export_texcoords=False,
        export_materials="EXPORT",
    )
    print("logo exported:", OUT)


main()
