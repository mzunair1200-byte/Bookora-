"""Build the Bookora hardcover book in Blender and export it for the app.

Run with Blender's Python (the `bpy` module or Blender itself):
    blender --background --python Blender/make_book.py
    # or: python Blender/make_book.py   (with `pip install bpy`)

Outputs:
    Blender/book.blend                    editable source (open in Blender)
    Frontend/assets/models/book.glb       what the app loads (React Three Fiber)
    Blender/book_preview.png              quick Cycles render

Axes (Blender is Z-up; the glTF export converts to Y-up for three.js):
    X = width, spine on the -X side
    Z = height (becomes Y in the app)
    -Y = front cover (becomes +Z in the app, facing the camera)

Material names matter: the app can recolor the "Cover" material per book
(TINT_MATERIAL_NAME in Frontend/src/components/book3d/model.js).
"""
import math
import os

import bpy  # must come first: the pip `bpy` module puts bmesh/mathutils on the path
import bmesh

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
GLB_PATH = os.path.join(ROOT, "Frontend", "assets", "models", "book.glb")
BLEND_PATH = os.path.join(HERE, "book.blend")
PREVIEW_PATH = os.path.join(HERE, "book_preview.png")

# ---- dimensions (Blender units ~ app units; matches the procedural book: 1.4 x 2.0 x 0.36)
W = 1.40          # page width
H = 2.00          # page height
D = 0.36          # total thickness
BOARD = 0.045     # cover board thickness
OVERHANG = 0.04   # how far the boards stick out past the pages (top, bottom, fore-edge)
SPINE_R = D / 2   # rounded spine radius


def hex_rgba(h, a=1.0):
    """sRGB hex -> linear RGBA (Blender color inputs are linear)."""
    h = h.lstrip("#")
    def lin(c):
        c = c / 255
        return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4
    return (lin(int(h[0:2], 16)), lin(int(h[2:4], 16)), lin(int(h[4:6], 16)), a)


def material(name, color, roughness=0.5, metallic=0.0):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    bsdf = mat.node_tree.nodes["Principled BSDF"]
    bsdf.inputs["Base Color"].default_value = hex_rgba(color)
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    return mat


def new_object(name, mesh, mat):
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.data.materials.append(mat)
    return obj


def smooth(obj, angle_deg=35):
    """Smooth shading on curved parts, sharp on flat edges."""
    for p in obj.data.polygons:
        p.use_smooth = True
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    bpy.ops.object.shade_auto_smooth(angle=math.radians(angle_deg))
    obj.select_set(False)


def bevel(obj, width, segments=3):
    m = obj.modifiers.new("Bevel", "BEVEL")
    m.width = width
    m.segments = segments
    m.limit_method = "ANGLE"
    return m


def cover_shell(mat):
    """Front board + rounded spine + back board as one U-shaped shell (top view profile, extruded in Z)."""
    half_h = H / 2 + OVERHANG
    fore = W / 2 + OVERHANG             # fore-edge x of the boards
    spine_x = -W / 2                    # where the flat boards meet the spine curve
    front_y, back_y = -D / 2, D / 2

    # profile from the front fore-edge, around the spine, to the back fore-edge
    profile = [(fore, front_y), (spine_x, front_y)]
    steps = 16
    for i in range(1, steps):
        a = -math.pi / 2 - math.pi * i / steps          # sweep around the -X side
        profile.append((spine_x + SPINE_R * math.cos(a) * 0.55, SPINE_R * math.sin(a) * -1))
    profile += [(spine_x, back_y), (fore, back_y)]

    bm = bmesh.new()
    bottom = [bm.verts.new((x, y, -half_h)) for x, y in profile]
    top = [bm.verts.new((x, y, half_h)) for x, y in profile]
    for i in range(len(profile) - 1):
        bm.faces.new((bottom[i], bottom[i + 1], top[i + 1], top[i]))
    mesh = bpy.data.meshes.new("CoverMesh")
    bm.to_mesh(mesh)
    bm.free()

    obj = new_object("Cover", mesh, mat)
    solid = obj.modifiers.new("Thickness", "SOLIDIFY")
    solid.thickness = BOARD
    solid.offset = 1.0                   # grow outward, away from the pages
    solid.use_even_offset = True
    bevel(obj, 0.012)
    smooth(obj)
    return obj


def page_texture(size=256, line_every=3):
    """Fine paper-edge lines (generated in Blender, packed so the .glb carries it)."""
    import random
    random.seed(7)
    img = bpy.data.images.new("PageEdges", width=size, height=size)
    base = hex_rgba("#F3ECDD")
    px = []
    for y in range(size):
        # each row is one "sheet": slightly varied tone, a darker gap every few rows
        shade = 0.78 if y % line_every == 0 else 0.97 + random.uniform(-0.03, 0.02)
        for _ in range(size):
            px += [base[0] * shade, base[1] * shade, base[2] * shade, 1.0]
    img.pixels = px
    img.pack()
    return img


def pages_material():
    mat = material("Pages", "#F3ECDD", roughness=0.92)
    nodes, links = mat.node_tree.nodes, mat.node_tree.links
    tex = nodes.new("ShaderNodeTexImage")
    tex.image = page_texture()
    links.new(tex.outputs["Color"], nodes["Principled BSDF"].inputs["Base Color"])
    return mat


def page_block(mat):
    inner = D - 2 * 0.004                # pages sit just inside the boards
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.0, 0.0, 0.0))
    obj = bpy.context.active_object
    obj.name = "Pages"
    obj.scale = (W, inner, H)
    bpy.ops.object.transform_apply(scale=True)
    obj.data.materials.append(mat)
    # Box-project UVs so texture rows follow the thickness axis (Y) on the fore-edge and top/bottom
    uv = obj.data.uv_layers.active.data
    for poly in obj.data.polygons:
        n = poly.normal
        for li in poly.loop_indices:
            co = obj.data.vertices[obj.data.loops[li].vertex_index].co
            if abs(n.x) > 0.5:      # fore-edge / spine side: lines run vertically (along Z)
                uv[li].uv = (co.z / H + 0.5, (co.y / D + 0.5) * 24)
            elif abs(n.z) > 0.5:    # top / bottom edges: lines run along X
                uv[li].uv = (co.x / W + 0.5, (co.y / D + 0.5) * 24)
            else:                   # faces hidden under the boards
                uv[li].uv = (co.x / W + 0.5, co.z / H + 0.5)
    bevel(obj, 0.02, segments=2)
    return obj


def foil_bands(mat):
    """Gold foil: a band across the front cover and two thin rings on the spine."""
    objs = []
    # front cover band
    bpy.ops.mesh.primitive_cube_add(size=1, location=(0.04, -D / 2 - BOARD - 0.002, 0.26))
    band = bpy.context.active_object
    band.name = "FoilFront"
    band.scale = (W * 0.86, 0.004, 0.085)
    bpy.ops.object.transform_apply(scale=True)
    band.data.materials.append(mat)
    objs.append(band)
    # spine rings: short slices of the spine curve, slightly proud of the cover
    for z in (H / 2 - 0.22, -H / 2 + 0.22):
        bpy.ops.mesh.primitive_cylinder_add(vertices=32, radius=1, depth=0.045, location=(-W / 2, 0, z))
        ring = bpy.context.active_object
        ring.name = "FoilSpine"
        ring.scale = (SPINE_R * 0.55 + BOARD + 0.004, SPINE_R + BOARD + 0.004, 1)
        bpy.ops.object.transform_apply(scale=True)
        # keep only the half that sits on the spine (-X side)
        bm = bmesh.new()
        bm.from_mesh(ring.data)
        bmesh.ops.delete(bm, geom=[v for v in bm.verts if v.co.x > -W / 2 + 0.001], context="VERTS")
        bm.to_mesh(ring.data)
        bm.free()
        ring.data.materials.append(mat)
        smooth(ring)
        objs.append(ring)
    return objs


def ribbon(mat):
    """Bookmark ribbon slipping out of the bottom, with a gentle curl."""
    width, length, x = 0.07, 0.42, -0.25
    bm = bmesh.new()
    rows = []
    segs = 10
    for i in range(segs + 1):
        t = i / segs
        z = -H / 2 + 0.1 - t * length
        y = 0.02 - 0.12 * t * t                         # curls toward the front as it falls
        rows.append((bm.verts.new((x - width / 2, y, z)), bm.verts.new((x + width / 2, y, z))))
    for (a, b), (c, d) in zip(rows, rows[1:]):
        bm.faces.new((a, b, d, c))
    # notched (swallowtail) end
    end_a, end_b = rows[-1]
    tip = bm.verts.new((x, end_a.co.y + 0.01, end_a.co.z + 0.05))
    bm.faces.new((end_a, tip, end_b))
    mesh = bpy.data.meshes.new("RibbonMesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = new_object("Ribbon", mesh, mat)
    s = obj.modifiers.new("Thickness", "SOLIDIFY")
    s.thickness = 0.006
    smooth(obj, 60)
    return obj


def build():
    bpy.ops.wm.read_factory_settings(use_empty=True)

    mats = {
        "Cover": material("Cover", "#1F3A5F", roughness=0.62),          # cloth-bound board; app may recolor it
        "Pages": pages_material(),
        "Foil": material("Foil", "#D4A84B", roughness=0.28, metallic=1.0),
        "Ribbon": material("Ribbon", "#E4572E", roughness=0.55),
    }

    parts = [cover_shell(mats["Cover"]), page_block(mats["Pages"]), ribbon(mats["Ribbon"])]
    parts += foil_bands(mats["Foil"])

    # One parent so the app gets a single, centered model
    root = bpy.data.objects.new("Book", None)
    bpy.context.collection.objects.link(root)
    for p in parts:
        p.parent = root
    return root


def export(root):
    os.makedirs(os.path.dirname(GLB_PATH), exist_ok=True)
    bpy.ops.object.select_all(action="SELECT")
    bpy.ops.export_scene.gltf(
        filepath=GLB_PATH,
        export_format="GLB",
        export_yup=True,          # Blender Z-up -> glTF Y-up
        export_apply=True,        # bake bevel/solidify modifiers into the mesh
        use_selection=True,
        export_materials="EXPORT",
    )
    bpy.ops.wm.save_as_mainfile(filepath=BLEND_PATH)


def render_preview():
    scene = bpy.context.scene
    cam_data = bpy.data.cameras.new("Camera")
    cam_data.lens = 70
    cam = bpy.data.objects.new("Camera", cam_data)
    scene.collection.objects.link(cam)
    cam.location = (-3.0, -5.4, 1.7)  # 3/4 view from the spine side
    direction = cam.location.copy()
    cam.rotation_euler = (-direction).to_track_quat("-Z", "Y").to_euler()
    scene.camera = cam

    for name, loc, energy, size in (("Key", (-3, -4, 5), 900, 4), ("Fill", (5, -3, 2), 250, 6), ("Rim", (2, 5, 4), 500, 3)):
        light = bpy.data.lights.new(name, "AREA")
        light.energy, light.size = energy, size
        obj = bpy.data.objects.new(name, light)
        obj.location = loc
        obj.rotation_euler = (-obj.location.copy()).to_track_quat("-Z", "Y").to_euler()
        scene.collection.objects.link(obj)

    world = bpy.data.worlds.new("World")
    world.use_nodes = True
    world.node_tree.nodes["Background"].inputs["Color"].default_value = hex_rgba("#F6F3EE")
    world.node_tree.nodes["Background"].inputs["Strength"].default_value = 0.6
    scene.world = world

    scene.render.engine = "CYCLES"
    scene.cycles.device = "CPU"
    scene.cycles.samples = 48
    scene.render.resolution_x = scene.render.resolution_y = 900
    scene.render.film_transparent = False
    scene.render.filepath = PREVIEW_PATH
    bpy.ops.render.render(write_still=True)


if __name__ == "__main__":
    book = build()
    export(book)
    render_preview()
    print("Exported", GLB_PATH, os.path.getsize(GLB_PATH), "bytes")
