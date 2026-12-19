"""
Bookora marketing images, rendered in Blender (Cycles), headless.

    python make_scenes.py            # final renders  -> Blender/renders/*.png
    python make_scenes.py --preview  # fast low-res check of composition and light

Two scenes, both lit by low warm sun through window blinds (the stripes of light are
real shadows from slats the camera can't see):
  desk  - wide hero: a stack of cloth hardcovers + a mug on a walnut desk, dark wall
  shelf - tall panel for login/register: a row of spines on a shelf

Everything is procedural (no downloaded textures/HDRIs), so the script is the source.
Needs:  pip install bpy   (Python 3.13)
"""
import math
import os
import random
import sys

import bpy  # noqa: E402  (bpy must be imported before bmesh)
import bmesh  # noqa: F401

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, "renders")
PREVIEW = "--preview" in sys.argv
ONLY = next((a.split("=", 1)[1] for a in sys.argv if a.startswith("--only=")), None)

# Brand palette (matches Frontend/src/theme/covers.js) for the cloth covers
CLOTH = ["#1F3A5F", "#2F5D50", "#E9C46A", "#7A3B45", "#D8CFC0", "#264653", "#E4572E", "#5B4B8A", "#B7C9B0", "#1B1A17"]


# --------------------------------------------------------------------------- helpers
def lin(hex_color, a=1.0):
    """sRGB hex -> linear RGBA (Blender colour inputs are linear)."""
    h = hex_color.lstrip("#")
    def f(c):
        c = int(c, 16) / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (f(h[0:2]), f(h[2:4]), f(h[4:6]), a)


def principled(name, color, rough=0.5, metal=0.0, sheen=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = lin(color)
    b.inputs["Roughness"].default_value = rough
    b.inputs["Metallic"].default_value = metal
    if sheen:
        b.inputs["Sheen Weight"].default_value = sheen
    return m


def add_bump(mat, scale, strength, detail=8.0, coord="Object"):
    """Fine procedural bump (cloth weave, paper grain, plaster)."""
    nt = mat.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    noise = nt.nodes.new("ShaderNodeTexNoise")
    noise.inputs["Scale"].default_value = scale
    noise.inputs["Detail"].default_value = detail
    bump = nt.nodes.new("ShaderNodeBump")
    bump.inputs["Strength"].default_value = strength
    nt.links.new(tc.outputs[coord], noise.inputs["Vector"])
    nt.links.new(noise.outputs["Fac"], bump.inputs["Height"])
    nt.links.new(bump.outputs["Normal"], nt.nodes["Principled BSDF"].inputs["Normal"])
    return mat


def cloth(color):
    """Book cloth: matte, a touch of sheen, fine weave bump, slight colour variation."""
    m = principled(f"Cloth{color}", color, rough=0.78, sheen=0.25)
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    n = nt.nodes.new("ShaderNodeTexNoise")
    n.inputs["Scale"].default_value = 3.0
    mix = nt.nodes.new("ShaderNodeMix")
    mix.data_type = "RGBA"
    mix.inputs["A"].default_value = lin(color)
    c = lin(color)
    mix.inputs["B"].default_value = (c[0] * 0.82, c[1] * 0.82, c[2] * 0.82, 1)
    mix.inputs["Factor"].default_value = 0.0
    nt.links.new(tc.outputs["Object"], n.inputs["Vector"])
    nt.links.new(n.outputs["Fac"], mix.inputs["Factor"])
    nt.links.new(mix.outputs["Result"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return add_bump(m, scale=420, strength=0.18, detail=2)


def pages_mat():
    """Cream page edges: thin bands along the book's thickness axis (local Y)."""
    m = principled("Pages", "#EDE3CF", rough=0.9)
    nt = m.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    wave = nt.nodes.new("ShaderNodeTexWave")
    wave.wave_type = "BANDS"
    wave.bands_direction = "Y"
    wave.inputs["Scale"].default_value = 60
    wave.inputs["Distortion"].default_value = 1.5
    wave.inputs["Detail"].default_value = 2
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].color = lin("#CDBFA4")
    ramp.color_ramp.elements[1].color = lin("#F2EADA")
    nt.links.new(tc.outputs["Object"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Color"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    return m


def foil_mat():
    return principled("Foil", "#C9A24A", rough=0.3, metal=1.0)


def cube(name, size, loc, mat, bevel=0.0, parent=None):
    bpy.ops.mesh.primitive_cube_add(size=1, location=loc)
    o = bpy.context.active_object
    o.name = name
    o.scale = size
    bpy.ops.object.transform_apply(scale=True)
    if bevel:
        b = o.modifiers.new("Bevel", "BEVEL")
        b.width = bevel
        b.segments = 3
    o.data.materials.append(mat)
    if parent:
        o.parent = parent
    return o


def hardcover(w, h, d, color, foil=True, rng=None):
    """A cloth hardcover centred at the origin: X = width (spine at -X), Y = thickness, Z = height.
    Returns an empty that parents the parts, so it can be placed/rotated as one."""
    rng = rng or random.Random(0)
    root = bpy.data.objects.new("Book", None)
    bpy.context.collection.objects.link(root)
    board, over = 0.022, 0.025
    cl = cloth(color)
    # boards
    for side in (-1, 1):
        cube("Board", (w, board, h + 2 * over), (over / 2, side * (d / 2 - board / 2), 0), cl, bevel=0.006, parent=root)
    # page block (inset from the boards on top, bottom and fore-edge)
    cube("Pages", (w - 0.01, d - 2 * board, h), (-0.005 + 0.0, 0, 0), PAGES, bevel=0.004, parent=root)
    # rounded spine: a squashed cylinder along Z on the -X side
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=h + 2 * over, location=(-w / 2 + over / 2, 0, 0))
    sp = bpy.context.active_object
    sp.name = "Spine"
    sp.scale = (d * 0.2, d / 2, 1)
    bpy.ops.object.transform_apply(scale=True)
    for p in sp.data.polygons:
        p.use_smooth = True
    sp.data.materials.append(cl)
    sp.parent = root
    if foil:
        # two foil bands across the spine, and a title block, like a real cloth binding
        for z in (h / 2 - 0.09, -h / 2 + 0.09):
            bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=1, depth=0.012, location=(-w / 2 + over / 2, 0, z))
            f = bpy.context.active_object
            f.scale = (d * 0.2 + 0.0015, d / 2 + 0.0015, 1)
            bpy.ops.object.transform_apply(scale=True)
            f.data.materials.append(FOIL)
            f.parent = root
        # One foil-stamped title bar along the spine: the minimal cloth-binding look
        # (broken "letters" read as Morse code at hero size, so keep it to one clean mark).
        front = -w / 2 + over / 2 - d * 0.2          # outermost point of the rounded spine
        bar = h * rng.uniform(0.16, 0.24)
        cube("Title", (0.003, d * 0.07, bar), (front - 0.0008, 0, h * rng.uniform(0.02, 0.14)), FOIL, parent=root)
    return root


def place(obj, loc, rot_deg):
    obj.location = loc
    obj.rotation_euler = tuple(math.radians(a) for a in rot_deg)


def blinds_sun(direction_deg, strength, color="#FFD7A8", slat=0.05, gap=0.12, count=18, dist=4.0,
               angle_deg=1.2, window_w=3.2, offset=(0.0, 0.0)):
    """Low sun through a window with venetian blinds. The window frame and slats sit along the
    sun's path but are invisible to the camera, so all you see is a striped patch of light."""
    sun_data = bpy.data.lights.new("Sun", "SUN")
    sun_data.energy = strength
    sun_data.color = lin(color)[:3]
    sun_data.angle = math.radians(angle_deg)   # small angle = crisp stripes
    sun = bpy.data.objects.new("Sun", sun_data)
    bpy.context.collection.objects.link(sun)
    sun.rotation_euler = tuple(math.radians(a) for a in direction_deg)

    # Slats live in a frame aligned to the sun, `dist` units from the origin towards the sun
    frame = bpy.data.objects.new("Blinds", None)
    bpy.context.collection.objects.link(frame)
    frame.rotation_euler = sun.rotation_euler
    bpy.context.view_layer.update()
    to_sun = sun.matrix_world.to_3x3() @ __import__("mathutils").Vector((0, 0, 1))
    frame.location = to_sun * dist
    black = principled("Slat", "#000000", rough=1)
    ox, oy = offset
    win_h = count * (slat + gap)
    parts = []
    for i in range(count):
        y = oy + (i - count / 2) * (slat + gap)
        parts.append(cube("Slat", (window_w, slat, 0.01), (ox, y, 0), black, parent=frame))
    # Wall around the window: four big boards leaving a window_w x win_h opening
    big = 30
    parts.append(cube("WinL", (big, big, 0.01), (ox - window_w / 2 - big / 2, oy, 0), black, parent=frame))
    parts.append(cube("WinR", (big, big, 0.01), (ox + window_w / 2 + big / 2, oy, 0), black, parent=frame))
    parts.append(cube("WinT", (window_w, big, 0.01), (ox, oy + win_h / 2 + big / 2, 0), black, parent=frame))
    parts.append(cube("WinB", (window_w, big, 0.01), (ox, oy - win_h / 2 - big / 2, 0), black, parent=frame))
    for o in parts:
        o.visible_camera = False
        o.visible_glossy = False
        o.visible_diffuse = False   # cast shadows only
    return sun


def soft_fill(loc, look_at, power, size=3.0, color="#FFE9D2"):
    """Big, dim area light so shadows aren't pure black (like light bouncing around a room)."""
    from mathutils import Vector
    data = bpy.data.lights.new("Fill", "AREA")
    data.energy = power
    data.size = size
    data.color = lin(color)[:3]
    o = bpy.data.objects.new("Fill", data)
    bpy.context.collection.objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(look_at) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def camera(loc, look_at, lens, fstop, focus_dist):
    from mathutils import Vector
    cam_data = bpy.data.cameras.new("Cam")
    cam_data.lens = lens
    cam_data.dof.use_dof = True
    cam_data.dof.aperture_fstop = fstop
    cam_data.dof.focus_distance = focus_dist
    cam = bpy.data.objects.new("Cam", cam_data)
    bpy.context.collection.objects.link(cam)
    cam.location = loc
    direction = Vector(look_at) - Vector(loc)
    cam.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()
    bpy.context.scene.camera = cam
    return cam


def world(color, strength):
    w = bpy.data.worlds.new("World")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = lin(color)
    bg.inputs["Strength"].default_value = strength
    bpy.context.scene.world = w


def render(name, res, samples):
    sc = bpy.context.scene
    sc.render.engine = "CYCLES"
    sc.cycles.device = "CPU"
    sc.cycles.samples = 24 if PREVIEW else samples
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = res
    sc.render.resolution_percentage = 30 if PREVIEW else 100
    sc.view_settings.view_transform = "AgX"
    sc.view_settings.look = "AgX - Medium High Contrast"
    sc.render.image_settings.file_format = "PNG"
    sc.render.filepath = os.path.join(OUT, f"{name}{'_preview' if PREVIEW else ''}.png")
    os.makedirs(OUT, exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print("wrote", sc.render.filepath)


def reset():
    global PAGES, FOIL
    bpy.ops.wm.read_factory_settings(use_empty=True)
    PAGES, FOIL = pages_mat(), foil_mat()



# --------------------------------------------------------------------------- scenes
def desk_scene():
    """Wide hero. Subject sits right of centre so text can live on the darker left."""
    reset()
    rng = random.Random(11)
    walnut = principled("Walnut", "#3B2618", rough=0.42)
    nt = walnut.node_tree
    tc = nt.nodes.new("ShaderNodeTexCoord")
    wave = nt.nodes.new("ShaderNodeTexNoise")
    wave.inputs["Scale"].default_value = 2.5
    wave.inputs["Detail"].default_value = 6
    wave.inputs["Roughness"].default_value = 0.6
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    ramp.color_ramp.elements[0].position = 0.35
    ramp.color_ramp.elements[1].position = 0.7
    ramp.color_ramp.elements[0].color = lin("#2E1D10")
    ramp.color_ramp.elements[1].color = lin("#4F331F")
    mapping = nt.nodes.new("ShaderNodeMapping")
    mapping.inputs["Scale"].default_value = (0.25, 9, 1)    # squash X: long, irregular grain streaks
    nt.links.new(tc.outputs["Object"], mapping.inputs["Vector"])
    nt.links.new(mapping.outputs["Vector"], wave.inputs["Vector"])
    nt.links.new(wave.outputs["Fac"], ramp.inputs["Fac"])
    nt.links.new(ramp.outputs["Color"], nt.nodes["Principled BSDF"].inputs["Base Color"])
    add_bump(walnut, 60, 0.02)
    cube("Desk", (14, 6, 0.1), (0, 0.6, -0.05), walnut, bevel=0.02)

    wall = add_bump(principled("Plaster", "#2B2622", rough=0.95), 6, 0.25)
    cube("Wall", (14, 0.1, 6), (0, 2.6, 2.9), wall)

    # The stack: biggest at the bottom, each nudged and turned a little
    books = [  # (w, h, d, colour)
        (1.55, 2.15, 0.34, "#1F3A5F"),
        (1.42, 2.0, 0.28, "#D8CFC0"),
        (1.36, 1.86, 0.36, "#2F5D50"),
        (1.22, 1.7, 0.22, "#E4572E"),
        (1.18, 1.62, 0.3, "#E9C46A"),
    ]
    z = 0.0
    for i, (w, h, d, col) in enumerate(books):
        b = hardcover(w, h, d, col, rng=rng)
        # Lying flat: thickness (local Y) points up; spine faces the camera (-Y in world)
        place(b, (1.05 + rng.uniform(-0.08, 0.08), 0.2 + rng.uniform(-0.06, 0.06), z + d / 2),
              (90, 0, 90 + rng.uniform(-7, 7)))  # spine faces the camera
        z += d
    # One book standing, leaning on the stack, spine out
    lean = hardcover(1.3, 1.95, 0.3, "#7A3B45", rng=rng)
    place(lean, (2.3, 0.45, 0.98), (0, -13, 96))  # spine toward the camera

    # Ceramic mug behind-left of the stack
    glaze = principled("Glaze", "#E8E1D4", rough=0.18)
    bpy.ops.mesh.primitive_cylinder_add(vertices=128, radius=0.36, depth=0.85, location=(-0.25, 0.9, 0.425))
    mug = bpy.context.active_object
    bm_mod = mug.modifiers.new("Shell", "SOLIDIFY")
    bm_mod.thickness = 0.035
    me = mug.data
    # open top: delete the top cap
    bm_ = __import__("bmesh").new()
    bm_.from_mesh(me)
    top = [f for f in bm_.faces if f.normal.z > 0.9]
    __import__("bmesh").ops.delete(bm_, geom=top, context="FACES")
    bm_.to_mesh(me)
    bm_.free()
    for p in me.polygons:
        p.use_smooth = True
    rim = mug.modifiers.new("Rounded", "BEVEL")
    rim.width = 0.012
    rim.segments = 4
    rim.limit_method = "ANGLE"
    me.materials.append(glaze)
    bpy.ops.mesh.primitive_torus_add(major_radius=0.2, minor_radius=0.045, location=(-0.63, 0.9, 0.45), rotation=(math.radians(90), 0, 0))
    handle = bpy.context.active_object
    handle.scale = (1, 1.25, 1)  # taller than wide, like a real handle
    for p in handle.data.polygons:
        p.use_smooth = True
    handle.data.materials.append(glaze)
    # coffee surface
    coffee = principled("Coffee", "#1A0F08", rough=0.08)
    bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=0.325, depth=0.01, location=(-0.25, 0.9, 0.72))
    bpy.context.active_object.data.materials.append(coffee)

    world("#1A1410", 0.25)
    blinds_sun(direction_deg=(58, 0, 52), strength=5.5, offset=(0.3, 0.0))
    soft_fill(loc=(-3.5, -3.5, 2.5), look_at=(0.5, 0.4, 0.6), power=260)
    camera(loc=(-0.6, -7.4, 2.0), look_at=(0.75, 0.3, 0.75), lens=50, fstop=2.4, focus_dist=7.45)
    render("desk", (2400, 1200), 160)


def shelf_scene():
    """Tall panel: a row of spines on a shelf, light raking across them."""
    reset()
    rng = random.Random(5)
    oak = add_bump(principled("Oak", "#4A3324", rough=0.5), 40, 0.05)
    cube("Shelf", (6, 2.2, 0.12), (0, 0.4, -0.06), oak, bevel=0.01)
    back = add_bump(principled("Back", "#221E1B", rough=0.95), 6, 0.25)
    cube("Back", (6, 0.1, 6), (0, 1.25, 2.6), back)

    x = -1.9
    while x < 2.2:
        w = rng.uniform(1.1, 1.5)
        h = rng.uniform(1.6, 2.25)
        d = rng.uniform(0.18, 0.4)
        col = rng.choice(CLOTH)
        b = hardcover(w, h, d, col, foil=rng.random() < 0.8, rng=rng)
        tilt = rng.uniform(-1.5, 1.5)
        # Standing up, spine facing the camera (-Y): rotate so local -X points to -Y
        place(b, (x + d / 2, 0.15 + rng.uniform(-0.05, 0.05), h / 2 + 0.025), (0, tilt, 90))
        x += d + rng.uniform(0.0, 0.025)
        if rng.random() < 0.08:
            x += 0.25  # the odd gap, like a real shelf

    world("#16120F", 0.25)
    blinds_sun(direction_deg=(62, 0, 40), strength=5.5, slat=0.05, gap=0.13, count=16, window_w=2.6)
    soft_fill(loc=(-3.0, -3.5, 2.2), look_at=(0.0, 0.2, 1.0), power=200)
    camera(loc=(0.15, -6.6, 1.25), look_at=(0.1, 0.2, 1.05), lens=72, fstop=2.0, focus_dist=6.7)
    render("shelf", (1200, 1600), 160)


if __name__ == "__main__":
    if ONLY in (None, "desk"):
        desk_scene()
    if ONLY in (None, "shelf"):
        shelf_scene()
