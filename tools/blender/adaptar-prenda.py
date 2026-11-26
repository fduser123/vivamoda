"""
VivaModa · Adaptador de prendas de Softwear para el probador AR

Toma un GLB de prenda con esqueleto SMPL-X (56-57 huesos, Draco) y devuelve un
GLB que `ar-lens/prenda3d.js` puede usar tal cual:

  · decodifica Draco al importar (Blender trae libdraco)
  · quita el armature: el probador calcula sus propios 13 huesos por distancia,
    y el esqueleto de 57 huesos sólo estorba (y pesa)
  · une las mallas en una sola (los grupos por material se conservan)
  · decima a un presupuesto de triángulos (400-770 k no dan 30 fps con vídeo)
  · exporta sin Draco, sin skins y sin animaciones, con texturas embebidas

Uso:
  blender --background --python tools/blender/adaptar-prenda.py -- \
      --in  <entrada.glb> --out <salida.glb> [--tris 35000]

Notas:
  · La malla se queda en la pose de bind (de pie, brazos algo separados), que es
    la que espera el rig: las mangas caen y los hombros están en su sitio.
  · Decimate COLLAPSE respeta las UV, así que la textura no se descoloca.
"""

import sys
import math
import os
import bpy

argv = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else []


def arg(nombre, defecto=None):
    if nombre in argv:
        i = argv.index(nombre)
        return argv[i + 1] if i + 1 < len(argv) else None
    return defecto


ENTRADA = arg("--in")
SALIDA = arg("--out")
OBJETIVO = int(arg("--tris", "35000") or 35000)


def log(*a):
    print("[adaptar-prenda]", *a)


if not ENTRADA or not os.path.exists(ENTRADA):
    log("ERROR: falta --in o el archivo no existe")
    sys.exit(2)
if not SALIDA:
    log("ERROR: falta --out")
    sys.exit(2)


def triangulos(objeto):
    malla = objeto.data
    return sum(len(p.vertices) - 2 for p in malla.polygons)


# ── 1. Importar limpio ───────────────────────────────────────────────
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=ENTRADA)

mallas = [o for o in bpy.context.scene.objects if o.type == "MESH"]
armaduras = [o for o in bpy.context.scene.objects if o.type == "ARMATURE"]
if not mallas:
    log("ERROR: el GLB no trae mallas")
    sys.exit(3)

log(f"importado: {len(mallas)} malla(s), {len(armaduras)} armature(s)")
antes = sum(triangulos(o) for o in mallas)
log(f"triángulos de entrada: {antes:,}")

# ── 2. Quitar el esqueleto conservando la pose de bind ───────────────
bpy.ops.object.select_all(action="DESELECT")
for o in mallas:
    for mod in list(o.modifiers):
        if mod.type == "ARMATURE":
            o.modifiers.remove(mod)
    # El padre armature puede aportar transformación: se conserva la del mundo.
    if o.parent and o.parent.type == "ARMATURE":
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        bpy.ops.object.parent_clear(type="CLEAR_KEEP_TRANSFORM")
        o.select_set(False)

for o in armaduras:
    bpy.data.objects.remove(o, do_unlink=True)
log("armature eliminado (la malla queda en bind pose)")

# ── 3. Unir en una sola malla ────────────────────────────────────────
bpy.ops.object.select_all(action="DESELECT")
for o in mallas:
    o.select_set(True)
bpy.context.view_layer.objects.active = mallas[0]
if len(mallas) > 1:
    bpy.ops.object.join()
malla = bpy.context.view_layer.objects.active
log(f"malla única: {malla.name!r} · {len(malla.material_slots)} materiales")

# ── 4. Decimar al presupuesto ────────────────────────────────────────
actual = triangulos(malla)
if actual > OBJETIVO:
    ratio = OBJETIVO / actual
    bpy.ops.object.select_all(action="DESELECT")
    malla.select_set(True)
    bpy.context.view_layer.objects.active = malla
    mod = malla.modifiers.new("decimar", "DECIMATE")
    mod.decimate_type = "COLLAPSE"
    mod.ratio = ratio
    mod.use_collapse_triangulate = True
    bpy.ops.object.modifier_apply(modifier=mod.name)
    log(f"decimado {actual:,} → {triangulos(malla):,} (ratio {ratio:.3f})")
else:
    log(f"sin decimar: ya trae {actual:,}")

# ── 5. Suavizar normales (las prendas de CLO traen facetas) ──────────
for poly in malla.data.polygons:
    poly.use_smooth = True
if hasattr(malla.data, "use_auto_smooth"):
    malla.data.use_auto_smooth = True
    malla.data.auto_smooth_angle = math.radians(50)

# ── 6. Exportar ──────────────────────────────────────────────────────
os.makedirs(os.path.dirname(SALIDA), exist_ok=True)
bpy.ops.object.select_all(action="DESELECT")
malla.select_set(True)
bpy.context.view_layer.objects.active = malla

kwargs = dict(
    filepath=SALIDA,
    export_format="GLB",
    use_selection=True,
    export_apply=True,
    export_skins=False,
    export_animations=False,
    export_yup=True,
    export_materials="EXPORT",
    export_image_format="AUTO",
    export_texcoords=True,
    export_normals=True,
    export_draco_mesh_compression_enable=False,
    export_cameras=False,
    export_lights=False,
)
try:
    bpy.ops.export_scene.gltf(**kwargs)
except TypeError as err:
    log(f"aviso: reintentando sin flags opcionales ({err})")
    for k in ("export_image_format", "export_draco_mesh_compression_enable", "export_yup"):
        kwargs.pop(k, None)
    bpy.ops.export_scene.gltf(**kwargs)

log(f"OK → {SALIDA} ({os.path.getsize(SALIDA) / 1024 / 1024:.2f} MB)")
