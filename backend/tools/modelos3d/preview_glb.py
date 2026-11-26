#!/usr/bin/env python3
"""Vistas rápidas de los GLB optimizados (solo para revisión local)."""
import bpy
import math
import os
import sys
from mathutils import Vector

AQUI = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(AQUI, '..', '..', '..'))
MODELOS = os.path.join(ROOT, 'backend', 'public', 'models', 'exhibidores', 'sketchfab')
SALIDA = os.path.join(ROOT, 'assets', 'modelos3d', 'sketchfab', 'preview')


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.context.scene.render.engine = 'CYCLES'
    bpy.context.scene.cycles.device = 'CPU'
    bpy.context.scene.cycles.samples = 12
    bpy.context.scene.cycles.use_denoising = False
    bpy.context.scene.render.resolution_x = 512
    bpy.context.scene.render.resolution_y = 512
    bpy.context.scene.render.resolution_percentage = 100
    bpy.context.scene.render.image_settings.file_format = 'PNG'
    bpy.context.scene.render.film_transparent = True
    bpy.context.scene.view_settings.view_transform = 'Filmic'
    if not bpy.context.scene.world:
        bpy.context.scene.world = bpy.data.worlds.new('VMWorld')
    bpy.context.scene.world.use_nodes = True
    nodos = bpy.context.scene.world.node_tree.nodes
    fondo = nodos.get('Background')
    if fondo:
        fondo.inputs['Color'].default_value = (0.045, 0.035, 0.055, 1)
        fondo.inputs['Strength'].default_value = 0.8


def bbox(objetos):
    mn = Vector((float('inf'),) * 3)
    mx = Vector((float('-inf'),) * 3)
    for o in objetos:
        for c in o.bound_box:
            v = o.matrix_world @ Vector(c)
            mn.x = min(mn.x, v.x); mn.y = min(mn.y, v.y); mn.z = min(mn.z, v.z)
            mx.x = max(mx.x, v.x); mx.y = max(mx.y, v.y); mx.z = max(mx.z, v.z)
    return mn, mx


def mirar(cam, objetivo):
    direccion = objetivo - cam.location
    cam.rotation_euler = direccion.to_track_quat('-Z', 'Y').to_euler()


def luz(nombre, tipo, energia, loc, tam, color=(1, 0.9, 0.82)):
    data = bpy.data.lights.new(nombre, tipo)
    data.energy = energia
    data.color = color
    if tipo == 'AREA':
        data.shape = 'DISK'
        data.size = tam
    obj = bpy.data.objects.new(nombre, data)
    bpy.context.scene.collection.objects.link(obj)
    obj.location = loc
    return obj


def render(slug):
    reset()
    path = os.path.join(MODELOS, slug + '.glb')
    bpy.ops.import_scene.gltf(filepath=path)
    bpy.context.view_layer.update()
    objetos = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    mn, mx = bbox(objetos)
    centro = (mn + mx) / 2
    dims = mx - mn
    escala = max(dims.x, dims.y, dims.z)

    bpy.ops.object.camera_add()
    cam = bpy.context.object
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = escala * 1.35
    bpy.context.scene.camera = cam
    mirar(cam, centro)
    luz('key', 'AREA', 900, (2.2, centro.y + 1.5, centro.z + 2.8), 4.0)
    luz('fill', 'AREA', 500, (-2.4, centro.y - 0.5, centro.z + 1.2), 4.0, (0.75, 0.85, 1.0))
    luz('rim', 'AREA', 700, (0.2, centro.y + 2.0, centro.z - 2.0), 3.0, (1.0, 0.7, 0.85))

    os.makedirs(SALIDA, exist_ok=True)
    vistas = {
        'frente': Vector((centro.x, centro.y, centro.z + escala * 2.4)),
        'lado': Vector((centro.x + escala * 2.4, centro.y, centro.z)),
        'planta': Vector((centro.x, centro.y + escala * 2.4, centro.z)),
    }
    for nombre, pos in vistas.items():
        cam.location = pos
        mirar(cam, centro)
        bpy.context.scene.render.filepath = os.path.join(SALIDA, f'{slug}-{nombre}.png')
        bpy.ops.render.render(write_still=True)
        print('VMPREVIEW', bpy.context.scene.render.filepath)


if __name__ == '__main__':
    argv = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    slugs = argv or ['collar-oro', 'camisa-formal', 'chaqueta-denim', 'zapatillas-beige', 'vestido-blanco']
    for slug in slugs:
        render(slug)
