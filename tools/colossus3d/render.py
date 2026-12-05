"""Scrap Colossus v0.6.5 renderer: ATLAS-09 (Ramon Linares, CC0) retinted + posed per atlas frame.
blender -b -P render.py -- '{"anims":["idle"],"out":"...","pct":100,"samples":16}'
Facing: the boss faces screen-LEFT natively (the game mirrors it when facing right)."""
import bpy, sys, json, math, os, importlib
from mathutils import Vector, Euler, Quaternion, Matrix
from bpy_extras.object_utils import world_to_camera_view
HERE = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, HERE)
import poses; importlib.reload(poses)
A = json.loads(sys.argv[sys.argv.index('--') + 1])
GLB = A.get('glb', '/workspace/sprite-candidates/colossus3d/online/_dl/atlas/public/models/atlas-09.glb')
OUT = A['out']; os.makedirs(OUT, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
S = bpy.context.scene
bpy.ops.import_scene.gltf(filepath=GLB)
for o in list(S.objects):
    if o.type == 'MESH' and 'icosphere' in o.name.lower(): bpy.data.objects.remove(o, do_unlink=True)
arm = next(o for o in S.objects if o.type == 'ARMATURE'); body = next(o for o in S.objects if o.type == 'MESH')
ACTS = {a.name.split('_ATLAS')[0]: a for a in bpy.data.actions}
arm.animation_data_create(); arm.animation_data.action = None
for t in list(arm.animation_data.nla_tracks): arm.animation_data.nla_tracks.remove(t)
for pb in arm.pose.bones: pb.rotation_mode = 'QUATERNION'; pb.rotation_quaternion = (1, 0, 0, 0); pb.location = (0, 0, 0)
bpy.context.view_layer.update()

# ------------------------------------------------------------------ materials: rust + furnace
EMIT = []   # (bsdf, base_strength)
def mat_new(name, color, metal=0.6, rough=0.55, emit=None, es=0.0):
    m = bpy.data.materials.new(name); m.use_nodes = True; b = m.node_tree.nodes['Principled BSDF']
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Metallic'].default_value = metal; b.inputs['Roughness'].default_value = rough
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = es; EMIT.append((b, es))
    return m
for m in bpy.data.materials:
    if not m.use_nodes: continue
    nt = m.node_tree; b = next((n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED'), None)
    if not b: continue
    lname = m.name.lower()
    if 'cannon' in lname:
        b.inputs['Base Color'].default_value = (1, 0.45, 0.1, 1); b.inputs['Emission Color'].default_value = (1, 0.42, 0.08, 1)
        b.inputs['Emission Strength'].default_value = 4; EMIT.append((b, 4.0)); continue
    bc = b.inputs['Base Color']
    hsv = nt.nodes.new('ShaderNodeHueSaturation'); hsv.inputs['Saturation'].default_value = 0.25; hsv.inputs['Value'].default_value = 1.15
    if bc.links: nt.links.new(bc.links[0].from_socket, hsv.inputs['Color'])
    else: hsv.inputs['Color'].default_value = bc.default_value
    mix = nt.nodes.new('ShaderNodeMixRGB'); mix.blend_type = 'MULTIPLY'; mix.inputs['Fac'].default_value = 0.92
    mix.inputs['Color2'].default_value = (1.0, 0.52, 0.28, 1) if 'armor' in lname else (0.75, 0.55, 0.42, 1)
    nt.links.new(hsv.outputs['Color'], mix.inputs['Color1'])
    nt.links.new(mix.outputs['Color'], bc)
    ec = b.inputs['Emission Color']
    if ec.links:   # emission map -> luminance -> furnace orange
        src = ec.links[0].from_socket
        bw = nt.nodes.new('ShaderNodeRGBToBW'); nt.links.new(src, bw.inputs['Color'])
        ramp = nt.nodes.new('ShaderNodeValToRGB'); nt.links.new(bw.outputs['Val'], ramp.inputs['Fac'])
        ramp.color_ramp.elements[0].color = (0, 0, 0, 1); ramp.color_ramp.elements[1].position = 0.75
        ramp.color_ramp.elements[1].color = (1.0, 0.42, 0.06, 1)
        e = ramp.color_ramp.elements.new(1.0); e.color = (1.0, 0.86, 0.55, 1)
        nt.links.new(ramp.outputs['Color'], ec)
        b.inputs['Emission Strength'].default_value = 3.0; EMIT.append((b, 3.0))
RUST = mat_new('ScrapRust', (0.32, 0.13, 0.06), 0.55, 0.8)
TEAL = mat_new('ScrapTeal', (0.08, 0.22, 0.22), 0.4, 0.65)
STEEL = mat_new('ScrapSteel', (0.12, 0.12, 0.13), 0.9, 0.45)
EYE = mat_new('EyeGlow', (1.0, 0.5, 0.1), 0, 0.3, (1.0, 0.45, 0.08), 18.0)

# ------------------------------------------------------------------ scrap accents parented to bones (model space, rest pose)
def bone_parent(ob, bone):
    bpy.context.view_layer.update(); mw = ob.matrix_world.copy(); ob.parent = arm; ob.parent_type = 'BONE'; ob.parent_bone = bone
    bpy.context.view_layer.update(); ob.matrix_world = mw
def box(name, loc, size, rot, mat, bone):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc, rotation=[math.radians(r) for r in rot]); ob = bpy.context.active_object
    ob.name = name; ob.scale = size; ob.data.materials.append(mat)
    bev = ob.modifiers.new('b', 'BEVEL'); bev.width = 0.08; bev.segments = 1
    bone_parent(ob, bone); return ob
def cyl(name, loc, r, d, rot, mat, bone, v=12):
    bpy.ops.mesh.primitive_cylinder_add(radius=r, depth=d, vertices=v, location=loc, rotation=[math.radians(x) for x in rot]); ob = bpy.context.active_object
    ob.name = name; ob.data.materials.append(mat); bone_parent(ob, bone); return ob
if A.get('props', True):
    # crushed car hulk wedged on the far (right) shoulder - the concept's silhouette bump
    box('CarBody', (-4.6, 1.2, 16.6), (2.2, 3.6, 1.2), (8, -18, 12), TEAL, 'shoulder.R')
    box('CarRoof', (-4.7, 1.4, 17.4), (1.8, 2.0, 0.7), (8, -18, 12), TEAL, 'shoulder.R')
    cyl('CarTire', (-3.6, -0.4, 16.2), 0.75, 0.5, (0, 90, 0), STEEL, 'shoulder.R', 14)
    # bolted scrap plates on the near arm and hip
    box('PlateArm', (5.9, -0.9, 12.6), (0.35, 2.0, 2.4), (4, 6, 10), RUST, 'upper_arm.L')
    box('PlateHip', (2.9, -1.9, 9.6), (1.6, 0.3, 1.5), (0, 0, -8), RUST, 'pelvis')
    box('PlateFore', (6.3, -1.0, 9.6), (0.3, 1.5, 1.8), (0, 4, 6), RUST, 'forearm.L')
    # exhaust stacks on the back
    for i, dx in enumerate((-1.2, 0.2)):
        cyl(f'Stack{i}', (dx, 2.6, 17.4 + i * 0.4), 0.42, 4.2, (-14, 0, 0), STEEL, 'chest')
    # hanging chain from the near hip
    for i in range(9):
        bpy.ops.mesh.primitive_torus_add(major_radius=0.36, minor_radius=0.11, location=(3.2, -1.9, 8.7 - i * 0.62), rotation=(0, math.radians(90) if i % 2 else 0, 0))
        ob = bpy.context.active_object; ob.name = f'Chain{i}'; ob.data.materials.append(STEEL); bone_parent(ob, 'pelvis')
    # single furnace eye slit
    box('Eye', (0.0, -2.35, 17.75), (1.5, 0.25, 0.32), (0, 0, 0), EYE, 'head')
# anchors
def anchor(name, loc, bone):
    e = bpy.data.objects.new(name, None); S.collection.objects.link(e); e.location = loc; bone_parent(e, bone); return e
EYE_A = anchor('EyeA', (0.0, -2.4, 17.75), 'head')
CORE_A = anchor('CoreA', tuple(A.get('core', (0.0, -2.6, 13.4))), 'chest')

# ------------------------------------------------------------------ stockier stance, face screen-left (-X)
arm.scale = (1.13, 1.10, 0.96)
arm.rotation_mode = 'XYZ'; arm.rotation_euler = (0, 0, math.radians(-90))
bpy.context.view_layer.update()

# ------------------------------------------------------------------ lights + camera (ortho)
K = 18.0 / 4.3
def light(name, typ, color, energy, loc, rot=None, size=None):
    L = bpy.data.lights.new(name, typ); L.color = color; L.energy = energy
    if size is not None:
        if typ == 'SUN': L.angle = size
        elif typ == 'POINT': L.shadow_soft_size = size
        else: L.size = size
    o = bpy.data.objects.new(name, L); S.collection.objects.link(o); o.location = tuple(Vector(loc) * K)
    if rot: o.rotation_euler = tuple(math.radians(r) for r in rot)
    return o
light('Moon', 'SUN', (0.62, 0.80, 0.95), 3.0, (0, 0, 5), (48, 15, 55), math.radians(5))
light('RimTeal', 'AREA', (0.35, 0.95, 1.0), 250 * K * K, (3.5, -3.0, 3.5), (60, -20, 40), 3.5 * K)
light('NeonMag', 'AREA', (1.0, 0.25, 0.75), 35 * K * K, (-2.5, -2.5, 1.2), (75, 30, 0), 2.5 * K)
light('Fill', 'AREA', (0.6, 0.68, 0.72), 70 * K * K, (-3.0, -5.0, 3.0), (70, 0, 0), 6 * K)
FL = bpy.data.lights.new('Furnace', 'POINT'); FL.color = (1.0, 0.42, 0.08); FL.shadow_soft_size = 1.5
FLO = bpy.data.objects.new('Furnace', FL); S.collection.objects.link(FLO); FLO.parent = CORE_A; FLO.location = (0, 0, 0)
FLO.matrix_parent_inverse = Matrix.Identity(4)
FLO.location = (0, 0, 0)
FURN_E = 55 * K * K

PPM = A.get('ppm', 37.0)          # render pixels per metre (2x the final sprite resolution)
W, H = A.get('res', [1400, 1300])
cam_d = bpy.data.cameras.new('Cam'); cam_d.type = 'ORTHO'; cam_d.ortho_scale = max(W, H) / PPM
cam = bpy.data.objects.new('Cam', cam_d); S.collection.objects.link(cam)
tgt = Vector((0, 0, A.get('look_z', 10.0)))
dirv = Vector(A.get('camdir', (-0.42, -0.91, 0.12))).normalized()
cam.location = tgt + dirv * 80; cam_d.clip_end = 300
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
S.camera = cam
w = bpy.data.worlds.new('Night'); w.use_nodes = True
w.node_tree.nodes['Background'].inputs['Color'].default_value = (0.01, 0.016, 0.02, 1); w.node_tree.nodes['Background'].inputs['Strength'].default_value = 0.2
S.world = w
S.render.engine = 'BLENDER_EEVEE_NEXT'; S.render.resolution_x, S.render.resolution_y = W, H
S.render.resolution_percentage = A.get('pct', 100); S.render.film_transparent = True
S.render.image_settings.file_format = 'PNG'; S.render.image_settings.color_mode = 'RGBA'
S.view_settings.view_transform = 'AgX'; S.view_settings.look = 'AgX - Medium High Contrast'; S.view_settings.exposure = A.get('exposure', 0.85)
S.eevee.taa_render_samples = A.get('samples', 16)

# ------------------------------------------------------------------ pose evaluation
def base_pose(src):
    """quaternion/location per bone from a baked clip at a frame, or rest."""
    out = {}
    if src:
        clip, fr = src
        arm.animation_data.action = ACTS[clip]
        S.frame_set(int(fr), subframe=fr - int(fr))
        for pb in arm.pose.bones: out[pb.name] = (pb.rotation_quaternion.copy(), pb.location.copy())
        arm.animation_data.action = None
    else:
        for pb in arm.pose.bones: out[pb.name] = (Quaternion(), Vector())
    return out
def apply(spec):
    base = base_pose(spec.get('src'))
    off = poses.offsets(spec)
    for pb in arm.pose.bones:
        q, l = base[pb.name]
        e = off.get(pb.name)
        pb.rotation_quaternion = q @ Euler([math.radians(x) for x in e], 'XYZ').to_quaternion() if e else q
        pb.location = l + Vector(off.get('@' + pb.name, (0, 0, 0)))
    E = spec.get('E', 1.0)
    for b, es in EMIT: b.inputs['Emission Strength'].default_value = es * E
    FL.energy = FURN_E * (0.35 + 0.65 * E)
    bpy.context.view_layer.update()
def px(ob_or_vec):
    v = ob_or_vec.matrix_world.translation if hasattr(ob_or_vec, 'matrix_world') else Vector(ob_or_vec)
    c = world_to_camera_view(S, cam, v); return [round(c.x * W, 1), round((1 - c.y) * H, 1)]

meta = {}
for name in A['anims']:
    specs = poses.ANIMS[name]()
    d = os.path.join(OUT, name); os.makedirs(d, exist_ok=True)
    rec = []
    for i, spec in enumerate(specs):
        apply(spec)
        S.render.filepath = os.path.join(d, f'{i:02d}.png')
        if not A.get('dry'): bpy.ops.render.render(write_still=True)
        rec.append({'feet': px(Vector((0, 0, 0))), 'eye': px(EYE_A), 'core': px(CORE_A), 'E': spec.get('E', 1.0)})
    meta[name] = rec
    json.dump(rec, open(os.path.join(d, 'anchors.json'), 'w'))
print('DONE', list(meta))
