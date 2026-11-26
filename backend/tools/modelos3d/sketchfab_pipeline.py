#!/usr/bin/env python3
"""
Pipeline local para los siete modelos de Sketchfab de VivaModa.

Uso:
  blender -b --python sketchfab_pipeline.py -- --mode inspect
  blender -b --python sketchfab_pipeline.py -- --mode optimize

No descarga nada: trabaja sobre assets/modelos3d/sketchfab/raw/.
Los GLB finales van a backend/public/models/exhibidores/sketchfab/.
"""
import bpy
import json
import os
import sys
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(AQUI, '..', '..', '..'))
RAW = os.path.join(ROOT, 'assets', 'modelos3d', 'sketchfab', 'raw')
OUT = os.path.join(ROOT, 'backend', 'public', 'models', 'exhibidores', 'sketchfab')
INFO = os.path.join(ROOT, 'assets', 'modelos3d', 'sketchfab', 'optimizacion.json')

# target = presupuesto de triángulos; tex = lado máximo de textura.
PIEZAS = [
    {
        'slug': 'vestido-blanco', 'gltf': 'vestido-blanco/scene.gltf',
        'nombre': 'White Evening Gown Dress', 'autor': 'Style3D CG',
        'target': 16000, 'tex': 1024,
    },
    {
        'slug': 'bolso-simple', 'gltf': 'bolso-simple/scene.gltf',
        'nombre': 'Simple Handbag (Mockup Asset) GameReady', 'autor': 'kane_sk06',
        'target': 9000, 'tex': 1024,
    },
    {
        'slug': 'collar-oro', 'gltf': 'collar-oro/scene.gltf',
        'nombre': 'Gold necklace / chain', 'autor': 'Mckai',
        'target': 7000, 'tex': 512,
    },
    {
        'slug': 'pantalon', 'gltf': 'pantalon/scene.gltf',
        'nombre': 'pants', 'autor': 'MalahovaVladislava',
        'target': 12000, 'tex': 1024,
    },
    {
        'slug': 'camisa-formal', 'gltf': 'camisa-formal/scene.gltf',
        'nombre': 'Realistic Dress Shirt', 'autor': 'MotionStudioArts',
        'target': 14000, 'tex': 1024,
    },
    {
        'slug': 'chaqueta-denim', 'gltf': 'chaqueta-denim/scene.gltf',
        'nombre': 'Modern Denim Jacket', 'autor': 'OsvaldoOrtega',
        'target': 10000, 'tex': 1024,
    },
    {
        'slug': 'zapatillas-beige', 'gltf': 'zapatillas-beige/scene.gltf',
        'nombre': 'beige cute Sneakers', 'autor': 'biea5930',
        'target': 14000, 'tex': 1024,
    },
]


def args():
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    modo = 'inspect'
    for i, a in enumerate(argv):
        if a == '--mode' and i + 1 < len(argv):
            modo = argv[i + 1]
    return modo


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.unit_settings.system = 'METRIC'


def mallas():
    return [o for o in bpy.context.scene.objects if o.type == 'MESH']


def tris_de(obj):
    me = obj.data
    me.calc_loop_triangles()
    return len(me.loop_triangles)


def bbox(objetos):
    mn = Vector((float('inf'),) * 3)
    mx = Vector((float('-inf'),) * 3)
    for o in objetos:
        for c in o.bound_box:
            v = o.matrix_world @ Vector(c)
            mn.x = min(mn.x, v.x); mn.y = min(mn.y, v.y); mn.z = min(mn.z, v.z)
            mx.x = max(mx.x, v.x); mx.y = max(mx.y, v.y); mx.z = max(mx.z, v.z)
    return mn, mx


def importar(pieza):
    reset()
    ruta = os.path.join(RAW, pieza['gltf'])
    if not os.path.exists(ruta):
        raise FileNotFoundError(ruta)
    bpy.ops.import_scene.gltf(filepath=ruta)
    bpy.context.view_layer.update()
    return mallas()


def describir(pieza, objetos):
    mn, mx = bbox(objetos)
    dims = mx - mn
    imgs = []
    for img in bpy.data.images:
        if img.users == 0 or img.size[0] == 0:
            continue
        imgs.append({
            'nombre': img.name,
            'ancho': int(img.size[0]),
            'alto': int(img.size[1]),
            'archivo': os.path.basename(img.filepath or ''),
            'empaquetada': bool(img.packed_file),
        })
    mats = sorted({m.name for o in objetos for m in (o.data.materials if o.data else []) if m})
    return {
        'slug': pieza['slug'],
        'nombre': pieza['nombre'],
        'autor': pieza['autor'],
        'objetos': len(objetos),
        'triangulos': sum(tris_de(o) for o in objetos),
        'dimensiones': [round(dims.x, 4), round(dims.y, 4), round(dims.z, 4)],
        'materiales': len(mats),
        'texturas': imgs,
    }


def inspeccionar():
    filas = []
    for p in PIEZAS:
        objetos = importar(p)
        fila = describir(p, objetos)
        filas.append(fila)
        print('VMJSON ' + json.dumps(fila, ensure_ascii=False))
    os.makedirs(os.path.dirname(INFO), exist_ok=True)
    with open(os.path.join(os.path.dirname(INFO), 'inspeccion.json'), 'w', encoding='utf-8') as f:
        json.dump(filas, f, ensure_ascii=False, indent=2)


def empaquetar_limpio(objetos):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objetos:
        o.hide_set(False)
        o.select_set(True)
    if objetos:
        bpy.context.view_layer.objects.active = objetos[0]
    bpy.ops.object.parent_clear(type='CLEAR_KEEP_TRANSFORM')
    # Fuera empties/armaduras que ya no aportan.
    for o in list(bpy.context.scene.objects):
        if o.type in {'EMPTY', 'ARMATURE', 'CAMERA', 'LIGHT'}:
            bpy.data.objects.remove(o, do_unlink=True)
    objetos = mallas()
    bpy.ops.object.select_all(action='DESELECT')
    for o in objetos:
        o.select_set(True)
    if objetos:
        bpy.context.view_layer.objects.active = objetos[0]
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    for o in objetos:
        if o.data.users > 1:
            o.data = o.data.copy()
    return objetos


def decimar(objetos, target):
    total = sum(tris_de(o) for o in objetos)
    if total <= target * 1.02:
        return total, total
    ratio = max(0.04, target / max(1, total))
    for o in objetos:
        t = tris_de(o)
        if t < 900:
            continue
        bpy.ops.object.select_all(action='DESELECT')
        o.select_set(True)
        bpy.context.view_layer.objects.active = o
        mod = o.modifiers.new('VM_Decimate', 'DECIMATE')
        mod.decimate_type = 'COLLAPSE'
        mod.ratio = max(0.06, ratio)
        mod.use_collapse_triangulate = True
        bpy.ops.object.modifier_apply(modifier=mod.name)
    return total, sum(tris_de(o) for o in objetos)


def unir_y_centrar(objetos):
    bpy.ops.object.select_all(action='DESELECT')
    for o in objetos:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objetos[0]
    bpy.ops.object.join()
    obj = bpy.context.view_layer.objects.active

    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mn, mx = bbox([obj])
    centro = (mn + mx) / 2
    obj.location.x -= centro.x
    obj.location.y -= mn.y
    obj.location.z -= centro.z
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mn, mx = bbox([obj])
    dims = mx - mn
    mayor = max(dims.x, dims.y, dims.z) or 1.0
    obj.scale = (1.0 / mayor, 1.0 / mayor, 1.0 / mayor)
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)

    mn, mx = bbox([obj])
    centro = (mn + mx) / 2
    obj.location.x -= centro.x
    obj.location.y -= mn.y
    obj.location.z -= centro.z
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    obj.name = 'VM_Sketchfab'
    return obj


def reducir_texturas(maxtex):
    for img in bpy.data.images:
        if img.users == 0 or img.size[0] == 0:
            continue
        w, h = int(img.size[0]), int(img.size[1])
        if max(w, h) <= maxtex:
            continue
        s = maxtex / max(w, h)
        nw, nh = max(1, int(w * s)), max(1, int(h * s))
        img.scale(nw, nh)
        # El exportador usa el buffer escalado; empaquetar evita que vuelva
        # a leer el archivo original de la carpeta raw.
        try:
            img.pack()
        except Exception:
            pass


def optimizar():
    os.makedirs(OUT, exist_ok=True)
    filas = []
    for p in PIEZAS:
        objetos = importar(p)
        antes = describir(p, objetos)
        objetos = empaquetar_limpio(objetos)
        total_antes, total_despues = decimar(objetos, p['target'])
        reducir_texturas(p['tex'])
        obj = unir_y_centrar(mallas())
        if not obj:
            raise RuntimeError('Sin malla tras unir ' + p['slug'])
        salida = os.path.join(OUT, p['slug'] + '.glb')
        bpy.ops.object.select_all(action='DESELECT')
        obj.select_set(True)
        bpy.context.view_layer.objects.active = obj
        bpy.ops.export_scene.gltf(
            filepath=salida,
            export_format='GLB',
            use_selection=True,
            export_apply=True,
            export_animations=False,
            export_skins=False,
            export_morph=False,
            export_yup=True,
            export_image_format='AUTO',
            export_cameras=False,
            export_lights=False,
            export_texcoords=True,
            export_normals=True,
            export_tangents=False,
            export_materials='EXPORT',
        )
        mn, mx = bbox([obj])
        dims = mx - mn
        fila = {
            'slug': p['slug'],
            'nombre': p['nombre'],
            'autor': p['autor'],
            'archivo': '/models/exhibidores/sketchfab/' + p['slug'] + '.glb',
            'bytes': os.path.getsize(salida),
            'triangulosAntes': antes['triangulos'],
            'triangulosDespues': sum(tris_de(o) for o in mallas()),
            'dimensionesNormalizadas': [round(dims.x, 4), round(dims.y, 4), round(dims.z, 4)],
            'texturas': antes['texturas'],
        }
        filas.append(fila)
        print('VMOUT ' + json.dumps(fila, ensure_ascii=False))
    with open(INFO, 'w', encoding='utf-8') as f:
        json.dump(filas, f, ensure_ascii=False, indent=2)
    print('VMDONE ' + INFO)


if __name__ == '__main__':
    modo = args()
    if modo == 'optimize':
        optimizar()
    else:
        inspeccionar()
