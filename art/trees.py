"""Pictures of whole trees, seen slightly from above, for the far slopes: `python trees.py folder_with_models ../public/film/real/trees.webp`.

The models are "Island Tree 01", "Island Tree 02" and "Searsia Burchellii" from Poly Haven (CC0, 1k glTF).
Lit by a plain white sky, so the picture holds colour and the shade between the leaves; the site adds sun and air.
"""
import sys, math, os, tempfile
import bpy
from mathutils import Vector
from PIL import Image

src, out = sys.argv[1:3]
SIZE = 320
TURNS = [0.3, 2.4]
names = ['island_tree_01', 'island_tree_02', 'searsia_burchellii']
sheet = Image.new('RGBA', (SIZE * len(names) * len(TURNS), SIZE))
at = 0
for name in names:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f'{src}/{name}/{name}.gltf')
    s = bpy.context.scene
    s.render.engine = 'CYCLES'
    s.cycles.samples = 24
    s.cycles.use_denoising = False
    s.cycles.transparent_max_bounces = 12
    s.cycles.max_bounces = 3
    s.render.film_transparent = True
    s.view_settings.view_transform = 'Standard'
    s.render.resolution_x = s.render.resolution_y = SIZE
    s.world = bpy.data.worlds.new('sky')
    s.world.use_nodes = True
    s.world.node_tree.nodes['Background'].inputs[0].default_value = (1, 1, 1, 1)
    s.world.node_tree.nodes['Background'].inputs[1].default_value = 1.15
    points = [o.matrix_world @ Vector(c) for o in s.objects if o.type == 'MESH' for c in o.bound_box]
    low = Vector(min(p[i] for p in points) for i in range(3))
    high = Vector(max(p[i] for p in points) for i in range(3))
    mid = (low + high) / 2
    span = max(math.hypot(high.x - low.x, high.y - low.y) * 0.86, (high.z - low.z) * 1.08)
    print(name, 'height', round(high.z - low.z, 1), 'span', round(span, 1), flush=True)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = span
    s.collection.objects.link(cam)
    s.camera = cam
    for turn in TURNS:
        away = Vector((math.cos(turn), math.sin(turn), 0.32)).normalized()
        # The foot of the trunk sits at the bottom of the picture.
        aim = Vector((mid.x, mid.y, low.z + span * 0.47))
        cam.location = aim + away * 60
        cam.data.clip_end = 200
        cam.rotation_euler = (-away).to_track_quat('-Z', 'Y').to_euler()
        s.render.filepath = os.path.join(tempfile.gettempdir(), 'tree.png')
        s.render.image_settings.color_mode = 'RGBA'
        bpy.ops.render.render(write_still=True)
        sheet.paste(Image.open(s.render.filepath).convert('RGBA'), (at, 0))
        at += SIZE
sheet.save(out, quality=78, method=6)
print(sheet.size, os.path.getsize(out))
