"""Render short visitor clips from the approved editable mascot.
Usage: blender -b ArchiveNova-Mascote-Animado.blend --python scripts/nova-mascot-render-visitors.py -- ./visitor-frames
No changes are saved to the original .blend file.
"""
import bpy
import sys
from pathlib import Path
from mathutils import Vector

out = Path(sys.argv[sys.argv.index('--') + 1]).resolve()
scene = bpy.context.scene

def area(name, location, energy, color, size):
    data = bpy.data.lights.new(name, 'AREA')
    data.energy, data.color, data.shape, data.size = energy, color, 'DISK', size
    obj = bpy.data.objects.new(name, data)
    scene.collection.objects.link(obj)
    obj.location = location
    obj.rotation_euler = (Vector((0, 0, 1.5)) - obj.location).to_track_quat('-Z', 'Y').to_euler()

scene.world = bpy.data.worlds.new('Visitor world')
scene.world.use_nodes = True
background = scene.world.node_tree.nodes['Background']
background.inputs[0].default_value = (.12, .12, .15, 1)
background.inputs[1].default_value = .7
area('Softbox', (-4, -4, 6), 650, (1, .98, .97), 4)
area('Fill', (4, -3, 4), 340, (.89, .92, 1), 4)
area('Back', (0, 4, 5), 350, (1, .93, .96), 3)
data = bpy.data.cameras.new('Visitor camera')
camera = bpy.data.objects.new('Visitor camera', data)
scene.collection.objects.link(camera)
scene.camera = camera
data.type = 'ORTHO'
camera.location = (-2.2, -8.5, 3.7)
scene.render.engine = 'CYCLES'
scene.cycles.samples = 32
scene.cycles.use_denoising = False
scene.render.resolution_x = scene.render.resolution_y = 224
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.file_format = 'PNG'
scene.view_settings.view_transform = 'AgX'
scene.render.threads_mode = 'FIXED'
scene.render.threads = 8
for folder, clip, start, end, scale, height in [
    ('wave', 'Aceno', 9, 65, 3.62, 1.52),
    ('read', 'Leitura', 18, 103, 3.62, 1.52),
    ('jump', 'Pulo', 1, 48, 4.18, 1.81),
]:
    (out / folder).mkdir(parents=True, exist_ok=True)
    data.ortho_scale = scale
    camera.rotation_euler = (Vector((.14, 0, height)) - camera.location).to_track_quat('-Z', 'Y').to_euler()
    for obj in scene.objects:
        if obj.animation_data:
            for track in obj.animation_data.nla_tracks:
                track.mute = track.name != clip
    for i in range(40):
        frame = start + (end - start) * i / 39
        scene.frame_set(int(frame), subframe=frame - int(frame))
        scene.render.filepath = str(out / folder / f'{i:03}.png')
        bpy.ops.render.render(write_still=True)
