"""
Shared Blender 5.2 modeling, material, rendering, and DKV1 binary packing helpers
for QuackBoom ("Escape from Duckov" stylized soft-clay characters & 14 weapons).

Coordinate Convention:
  - In Blender: +Z up, -Y forward (characters) or +X forward (weapons).
  - Export transform to Three.js (pure -90 deg X rotation, det = +1, preserves winding):
      three_x =  blender_x
      three_y =  blender_z
      three_z = -blender_y
    Characters facing -Y in Blender automatically face +Z in Three.js!
    Weapons pointing +X in Blender automatically point +X in Three.js!
"""

import math
import os
import struct
import array
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from mathutils.bvhtree import BVHTree


def reset_scene(bg_color=(0.82, 0.84, 0.87, 1.0), bg_strength=0.95, exposure=0.22):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    scene.render.engine = 'BLENDER_EEVEE'
    scene.view_settings.view_transform = 'AgX'
    try:
        scene.view_settings.look = 'AgX - Punchy'
    except Exception:
        pass
    scene.view_settings.exposure = exposure

    world = bpy.data.worlds.new("StudioWorld")
    scene.world = world
    nt = world.node_tree
    nt.nodes.clear()
    bg = nt.nodes.new("ShaderNodeBackground")
    bg.inputs["Color"].default_value = bg_color
    bg.inputs["Strength"].default_value = bg_strength
    out = nt.nodes.new("ShaderNodeOutputWorld")
    nt.links.new(bg.outputs["Background"], out.inputs["Surface"])


def srgb_hex_to_rgb8(hex_rgb):
    return ((hex_rgb >> 16) & 0xFF, (hex_rgb >> 8) & 0xFF, hex_rgb & 0xFF)


def srgb_to_linear(hex_rgb):
    r, g, b = srgb_hex_to_rgb8(hex_rgb)

    def c(v):
        vf = v / 255.0
        return vf / 12.92 if vf <= 0.04045 else ((vf + 0.055) / 1.055) ** 2.4

    return (c(r), c(g), c(b), 1.0)


def make_mat(name, hex_rgb, roughness=0.55, metallic=0.0, coat=0.06, glow=False):
    if name in bpy.data.materials:
        return bpy.data.materials[name]
    mat = bpy.data.materials.new(name)
    bsdf = mat.node_tree.nodes.get("Principled BSDF")
    lin = srgb_to_linear(hex_rgb)
    bsdf.inputs["Base Color"].default_value = lin
    bsdf.inputs["Roughness"].default_value = roughness
    bsdf.inputs["Metallic"].default_value = metallic
    if "Coat Weight" in bsdf.inputs:
        bsdf.inputs["Coat Weight"].default_value = coat
    if "Coat Roughness" in bsdf.inputs:
        bsdf.inputs["Coat Roughness"].default_value = 0.12
    if glow:
        if "Emission Color" in bsdf.inputs:
            bsdf.inputs["Emission Color"].default_value = lin
        if "Emission Strength" in bsdf.inputs:
            bsdf.inputs["Emission Strength"].default_value = 2.4
    # Store exact export metadata cleanly on the material
    r8, g8, b8 = srgb_hex_to_rgb8(hex_rgb)
    mat["dkv_r"] = r8
    mat["dkv_g"] = g8
    mat["dkv_b"] = b8
    mat["dkv_rough"] = float(roughness)
    mat["dkv_metal"] = float(metallic)
    mat["dkv_glow"] = 1 if glow else 0
    return mat


def set_smooth(obj):
    if obj.type != 'MESH':
        return
    mesh = obj.data
    if len(mesh.polygons) > 0:
        mesh.polygons.foreach_set("use_smooth", [True] * len(mesh.polygons))
    mesh.update()


def assign_mat(obj, mat):
    obj.data.materials.clear()
    obj.data.materials.append(mat)


def apply_all_modifiers(obj):
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    for mod in list(obj.modifiers):
        try:
            bpy.ops.object.modifier_apply(modifier=mod.name)
        except Exception as e:
            print(f"Warn: failed to apply {mod.name} on {obj.name}: {e}")


def apply_transform(obj, loc=True, rot=True, scale=True):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.transform_apply(location=loc, rotation=rot, scale=scale)


def join_objects(objs, name):
    objs = [o for o in objs if o is not None]
    if not objs:
        return None
    if len(objs) == 1:
        objs[0].name = name
        return objs[0]
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    res = bpy.context.active_object
    res.name = name
    return res


def voxel_remesh_smooth(obj, voxel_size=0.006, smooth_iters=10, smooth_factor=0.5, decimate_ratio=0.14):
    rem = obj.modifiers.new("Remesh", 'REMESH')
    rem.mode = 'VOXEL'
    rem.voxel_size = voxel_size
    rem.use_smooth_shade = True

    sm = obj.modifiers.new("Smooth", 'SMOOTH')
    sm.factor = smooth_factor
    sm.iterations = smooth_iters

    if decimate_ratio is not None and decimate_ratio < 0.99:
        dec = obj.modifiers.new("Decimate", 'DECIMATE')
        dec.ratio = decimate_ratio

    apply_all_modifiers(obj)
    obj.data.validate(verbose=False)
    set_smooth(obj)
    return obj


def make_ellipsoid(name, loc, scale, rot=(0, 0, 0), segs=22, rings=14, mat=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=segs, ring_count=rings, radius=1.0, location=loc)
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = scale
    obj.rotation_euler = rot
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_cylinder(name, loc, radius, depth, rot=(0, 0, 0), verts=20, bevel=0.0, mat=None):
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        b = obj.modifiers.new("Bevel", 'BEVEL')
        b.width = bevel
        b.segments = 2
        apply_all_modifiers(obj)
    obj.location = loc
    obj.rotation_euler = rot
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_cone(name, loc, r1, r2, depth, rot=(0, 0, 0), verts=20, bevel=0.0, mat=None):
    bpy.ops.mesh.primitive_cone_add(vertices=verts, radius1=r1, radius2=r2, depth=depth, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    if bevel > 0:
        b = obj.modifiers.new("Bevel", 'BEVEL')
        b.width = bevel
        b.segments = 2
        apply_all_modifiers(obj)
    obj.location = loc
    obj.rotation_euler = rot
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_rounded_box(name, loc, size, rot=(0, 0, 0), bevel=0.012, segs=3, mat=None):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(0, 0, 0))
    obj = bpy.context.active_object
    obj.name = name
    obj.scale = size
    apply_transform(obj, loc=False, rot=False, scale=True)
    if bevel > 0:
        b = obj.modifiers.new("Bevel", 'BEVEL')
        b.width = min(bevel, min(size) * 0.44)
        b.segments = segs
        apply_all_modifiers(obj)
    obj.location = loc
    obj.rotation_euler = rot
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_capsule(name, p0, p1, radius, segs=16, mat=None):
    v0 = Vector(p0)
    v1 = Vector(p1)
    diff = v1 - v0
    length = diff.length
    mid = (v0 + v1) * 0.5
    bm = bmesh.new()
    # UV sphere stretched into capsule along local Z
    bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=10, radius=radius)
    half = length * 0.5
    for v in bm.verts:
        if v.co.z > 0:
            v.co.z += half
        elif v.co.z < 0:
            v.co.z -= half
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    obj.location = mid
    if length > 1e-6:
        obj.rotation_euler = diff.normalized().to_track_quat('Z', 'Y').to_euler()
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def make_torus(name, loc, major_r, minor_r, rot=(0, 0, 0), major_seg=24, minor_seg=10, mat=None):
    bpy.ops.mesh.primitive_torus_add(
        major_segments=major_seg,
        minor_segments=minor_seg,
        major_radius=major_r,
        minor_radius=minor_r,
        location=(0, 0, 0),
    )
    obj = bpy.context.active_object
    obj.name = name
    obj.location = loc
    obj.rotation_euler = rot
    apply_transform(obj, loc=True, rot=True, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def build_loft_z(name, stations, n_seg=28, cap_bottom=True, cap_top=True, mat=None):
    """
    Build a smooth closed loft along Z.
    stations: list of (z, y_center, rx, ry_front, ry_back)
    """
    bm = bmesh.new()
    rings = []
    for (z, yc, rx, ry_f, ry_b) in stations:
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            x = rx * math.sin(ang)
            cy = -math.cos(ang)
            y = yc + (ry_f * cy if cy < 0 else ry_b * cy)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))

    if cap_bottom:
        z0, yc0 = stations[0][0], stations[0][1]
        cb = bm.verts.new((0.0, yc0, z0 - 0.005))
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((rings[0][ns], rings[0][s], cb))

    if cap_top:
        zt, yct = stations[-1][0], stations[-1][1]
        ct = bm.verts.new((0.0, yct, zt + 0.005))
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((rings[-1][s], rings[-1][ns], ct))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def build_lathe_x(name, profile, n_seg=20, mat=None):
    """
    Lathe a profile around the +X axis (ideal for barrels, bats, bottles, rockets!).
    profile: list of (x, radius) from back to front.
    """
    bm = bmesh.new()
    rings = []
    for (px, rad) in profile:
        r = max(rad, 1e-4)
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new((px, r * math.cos(ang), r * math.sin(ang))))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r1[s], r1[ns], r0[ns]))

    c0 = bm.verts.new((profile[0][0], 0.0, 0.0))
    for s in range(n_seg):
        ns = (s + 1) % n_seg
        bm.faces.new((rings[0][s], rings[0][ns], c0))

    c1 = bm.verts.new((profile[-1][0], 0.0, 0.0))
    for s in range(n_seg):
        ns = (s + 1) % n_seg
        bm.faces.new((rings[-1][ns], rings[-1][s], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def build_rounded_buckle(name, width=0.09, height=0.075, bar=0.016, depth=0.02, mat=None):
    """Hollow rounded rectangle buckle centered at origin facing -Y."""
    curve_data = bpy.data.curves.new(name + "_Curve", type='CURVE')
    curve_data.dimensions = '3D'
    curve_data.bevel_depth = bar * 0.52
    curve_data.bevel_resolution = 2
    curve_data.resolution_u = 4

    spline = curve_data.splines.new('POLY')
    hw = max(0.005, (width - bar) * 0.5)
    hh = max(0.005, (height - bar) * 0.5)
    r = min(hw, hh) * 0.34
    corners = [
        (hw - r, hh - r, 0.0, math.pi * 0.5),
        (-hw + r, hh - r, math.pi * 0.5, math.pi),
        (-hw + r, -hh + r, math.pi, math.pi * 1.5),
        (hw - r, -hh + r, math.pi * 1.5, math.pi * 2.0),
    ]
    pts = []
    steps = 2
    for cx, cz, a0, a1 in corners:
        for k in range(steps + 1):
            a = a0 + (a1 - a0) * k / steps
            pts.append((cx + r * math.cos(a), 0.0, cz + r * math.sin(a)))

    spline.points.add(len(pts) - 1)
    for i, (x, y, z) in enumerate(pts):
        spline.points[i].co = (x, y, z, 1.0)
    spline.use_cyclic_u = True

    obj = bpy.data.objects.new(name, curve_data)
    bpy.context.collection.objects.link(obj)
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj
    bpy.ops.object.convert(target='MESH')
    obj = bpy.context.active_object
    obj.scale = (1.0, depth / max(0.004, bar * 1.04), 1.0)
    apply_transform(obj, loc=False, rot=False, scale=True)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


def build_tube_along_points(name, pts, radii, n_seg=14, cap_start=True, cap_end=True, mat=None):
    """Build a smooth round tube/curve along 3D points with per-station radius."""
    bm = bmesh.new()
    vecs = [Vector(p) for p in pts]
    if isinstance(radii, (int, float)):
        radii = [float(radii)] * len(vecs)
    rings = []
    prev_up = Vector((0.0, 0.0, 1.0))
    for i, p in enumerate(vecs):
        if i == 0:
            t = (vecs[1] - vecs[0]).normalized()
        elif i == len(vecs) - 1:
            t = (vecs[-1] - vecs[-2]).normalized()
        else:
            t = (vecs[i + 1] - vecs[i - 1]).normalized()
        if abs(t.dot(prev_up)) > 0.96:
            prev_up = Vector((1.0, 0.0, 0.0)) if abs(t.x) < 0.8 else Vector((0.0, 1.0, 0.0))
        side = t.cross(prev_up).normalized()
        up = side.cross(t).normalized()
        prev_up = up
        r = radii[i]
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            off = side * (r * math.cos(ang)) + up * (r * math.sin(ang))
            ring.append(bm.verts.new(p + off))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))

    if cap_start:
        c0 = bm.verts.new(vecs[0])
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((rings[0][ns], rings[0][s], c0))
    if cap_end:
        c1 = bm.verts.new(vecs[-1])
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((rings[-1][s], rings[-1][ns], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    if mat:
        assign_mat(obj, mat)
    return obj


# ---------------------------------------------------------------------------
# True BVH Raytraced Per-Vertex Ambient Occlusion (48-Ray Fibonacci Hemisphere)
# ---------------------------------------------------------------------------

def _make_hemisphere_dirs(n_samples=48):
    """Cosine-weighted golden-spiral hemisphere directions in local tangent space (+Z = normal)."""
    dirs = []
    golden_angle = math.pi * (3.0 - math.sqrt(5.0))
    for i in range(n_samples):
        # Concentrate smoothly across hemisphere, keep z >= 0.16 to avoid self-grazing on curved meshes
        u = (i + 0.5) / n_samples
        z = math.sqrt(0.03 + 0.97 * u)
        r = math.sqrt(max(0.0, 1.0 - z * z))
        theta = golden_angle * i
        dirs.append((r * math.cos(theta), r * math.sin(theta), z))
    return dirs


_AO_DIRS_48 = _make_hemisphere_dirs(48)


def build_ao_bvh(objs):
    """Build a single world-space BVHTree across all solid meshes of an asset for cross-part AO."""
    depsgraph = bpy.context.evaluated_depsgraph_get()
    all_verts = []
    all_tris = []
    v_offset = 0
    for obj in objs:
        if obj is None or obj.type != 'MESH':
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()
        mw = eval_obj.matrix_world
        for v in mesh.vertices:
            all_verts.append(mw @ v.co)
        for tri in mesh.loop_triangles:
            v0, v1, v2 = tri.vertices
            all_tris.append((v0 + v_offset, v1 + v_offset, v2 + v_offset))
        v_offset += len(mesh.vertices)
        eval_obj.to_mesh_clear()
    if not all_tris:
        return None
    return BVHTree.FromPolygons(all_verts, all_tris)


def _bake_vertex_ao(world_pts, world_nrms, indices, bvh, ground_z=None, max_dist=0.24, ray_bias=0.0045):
    """
    Cast 48 hemisphere rays per unique vertex against combined asset BVH + optional ground plane,
    then run 1 fast adjacency smoothing pass for silky Pixar-grade crevice & contact occlusion!
    """
    n_verts = len(world_pts)
    if n_verts == 0:
        return bytes()
    if bvh is None and ground_z is None:
        return bytes([255] * n_verts)

    ao_vals = [1.0] * n_verts
    inv_n = 1.0 / len(_AO_DIRS_48)
    ground_max = max_dist * 1.25

    for i in range(n_verts):
        p = world_pts[i]
        n = world_nrms[i]
        # Build orthonormal tangent frame (T, B, N)
        up = Vector((0.0, 0.0, 1.0)) if abs(n.z) < 0.9 else Vector((1.0, 0.0, 0.0))
        t = up.cross(n).normalized()
        b = n.cross(t)
        origin = p + n * ray_bias

        occ = 0.0
        for (dx, dy, dz) in _AO_DIRS_48:
            wdir = t * dx + b * dy + n * dz
            best_t = None
            if bvh is not None:
                hit_loc, _hit_n, _hit_idx, hit_dist = bvh.ray_cast(origin, wdir, max_dist)
                if hit_loc is not None and hit_dist > 0.0005:
                    best_t = hit_dist / max_dist
            if ground_z is not None and wdir.z < -1e-4:
                gt = (ground_z - origin.z) / wdir.z
                if 0.0 < gt < ground_max:
                    gn = gt / ground_max
                    # Ground plane gives softer broad contact grounding (0.68 weight)
                    g_occ = (1.0 - gn) ** 1.35 * 0.68
                    if best_t is None:
                        occ += g_occ
                        continue
                    mesh_occ = (1.0 - best_t) ** 1.30
                    occ += max(mesh_occ, g_occ)
                    continue
            if best_t is not None:
                occ += (1.0 - best_t) ** 1.30

        raw_ao = 1.0 - min(1.0, occ * inv_n * 1.48)
        # Keep readable gentle lift so shadows never crush to muddy black
        ao_vals[i] = max(0.14, min(1.0, raw_ao))

    # 1-pass Laplacian adjacency smoothing over triangle graph for velvety smooth transitions
    adj = [set() for _ in range(n_verts)]
    for t_i in range(0, len(indices), 3):
        a, b_i, c = indices[t_i], indices[t_i + 1], indices[t_i + 2]
        adj[a].add(b_i)
        adj[a].add(c)
        adj[b_i].add(a)
        adj[b_i].add(c)
        adj[c].add(a)
        adj[c].add(b_i)

    smooth_ao = [1.0] * n_verts
    for i in range(n_verts):
        nb = adj[i]
        if nb:
            avg_nb = sum(ao_vals[j] for j in nb) / len(nb)
            smooth_ao[i] = ao_vals[i] * 0.60 + avg_nb * 0.40
        else:
            smooth_ao[i] = ao_vals[i]

    return bytes(max(0, min(255, int(round(v * 255.0)))) for v in smooth_ao)


# ---------------------------------------------------------------------------
# DKV2 Quantized Binary Mesh Pack Writer (Blender -> Three.js, with Baked BVH AO!)
# ---------------------------------------------------------------------------

def bl_to_three_pos(v):
    """Pure -90 deg X rotation (det=+1): Blender (+Z up, -Y fwd) -> Three.js (+Y up, +Z fwd)."""
    return (float(v.x), float(v.z), float(-v.y))


def bl_to_three_nrm(n):
    return (float(n.x), float(n.z), float(-n.y))


def extract_part_geometry(
    objs,
    pivot_bl=(0.0, 0.0, 0.0),
    scale=1.0,
    glow_only=False,
    solid_only=False,
    ao_bvh=None,
    ao_ground_z=None,
    ao_dist=0.24,
):
    """
    Merge one or more Blender mesh objects into a single indexed vertex-colored Three.js mesh
    relative to `pivot_bl` (in Blender space, scaled by `scale`), with optional 48-ray BVH AO baking!
    Returns dict { pivot, bmin, bmax, pos_i16, nrm_i8, col_u8, pbr_u8, ao_u8, idx_u16 } or None.
    """
    piv_t = (
        pivot_bl[0] * scale,
        pivot_bl[2] * scale,
        -pivot_bl[1] * scale,
    )
    depsgraph = bpy.context.evaluated_depsgraph_get()

    positions = []  # flat floats (x,y,z) relative to piv_t
    normals = []    # flat int8 (nx,ny,nz)
    colors = []     # flat uint8 (r,g,b)
    pbrs = []       # flat uint8 (rough, metal)
    indices = []    # flat uint16
    world_pts = []  # Blender world Vector per unique vertex (for BVH AO)
    world_nrms = [] # Blender world normal Vector per unique vertex

    # Deduplicate vertices per (quantized pos, normal, material) for compact index buffers
    v_map = {}

    for obj in objs:
        if obj is None or obj.type != 'MESH':
            continue
        eval_obj = obj.evaluated_get(depsgraph)
        mesh = eval_obj.to_mesh()
        mesh.calc_loop_triangles()

        mw = eval_obj.matrix_world
        nrm_m = mw.to_3x3().inverted_safe().transposed()
        mats = mesh.materials
        # Smooth feather markings must not split the skin at material seams.
        tint = mesh.color_attributes.get("PlumageTint")

        verts = mesh.vertices
        loops = mesh.loops

        for tri in mesh.loop_triangles:
            mat = mats[tri.material_index] if (0 <= tri.material_index < len(mats)) else None
            is_glow = int(mat.get("dkv_glow", 0)) == 1 if mat else False
            if glow_only and not is_glow:
                continue
            if solid_only and is_glow:
                continue

            if mat:
                r8 = int(mat.get("dkv_r", 230))
                g8 = int(mat.get("dkv_g", 230))
                b8 = int(mat.get("dkv_b", 230))
                rough8 = max(0, min(255, int(round(float(mat.get("dkv_rough", 0.55)) * 255.0))))
                metal8 = max(0, min(255, int(round(float(mat.get("dkv_metal", 0.0)) * 255.0))))
            else:
                r8, g8, b8, rough8, metal8 = 230, 230, 230, 140, 0

            tri_idx = []
            for li in tri.loops:
                vi = loops[li].vertex_index
                if tint is not None:
                    r8, g8, b8 = (round(c*255) for c in tint.data[vi].color_srgb[:3])
                v_world = mw @ verts[vi].co
                n_raw = verts[vi].normal if tri.use_smooth else tri.normal
                n_world = (nrm_m @ n_raw).normalized()

                tx, ty, tz = bl_to_three_pos(v_world)
                px = tx * scale - piv_t[0]
                py = ty * scale - piv_t[1]
                pz = tz * scale - piv_t[2]
                nx, ny, nz = bl_to_three_nrm(n_world)

                nx8 = max(-127, min(127, int(round(nx * 127.0))))
                ny8 = max(-127, min(127, int(round(ny * 127.0))))
                nz8 = max(-127, min(127, int(round(nz * 127.0))))
                key = (
                    round(px * 4000.0),
                    round(py * 4000.0),
                    round(pz * 4000.0),
                    nx8, ny8, nz8,
                    r8, g8, b8, rough8, metal8,
                )
                idx = v_map.get(key)
                if idx is None:
                    idx = len(positions) // 3
                    v_map[key] = idx
                    positions.extend((px, py, pz))
                    normals.extend((nx8, ny8, nz8))
                    colors.extend((r8, g8, b8))
                    pbrs.extend((rough8, metal8))
                    world_pts.append(v_world.copy())
                    world_nrms.append(n_world.copy())
                tri_idx.append(idx)

            indices.extend(tri_idx)

        eval_obj.to_mesh_clear()

    vert_count = len(positions) // 3
    tri_count = len(indices) // 3
    if vert_count == 0 or tri_count == 0:
        return None
    if vert_count > 65535:
        raise ValueError(f"Part exceeds 65535 vertices ({vert_count})!")

    if glow_only:
        ao_u8 = bytes([255] * vert_count)
    else:
        ao_u8 = _bake_vertex_ao(
            world_pts,
            world_nrms,
            indices,
            bvh=ao_bvh,
            ground_z=ao_ground_z,
            max_dist=ao_dist,
        )

    xs = positions[0::3]
    ys = positions[1::3]
    zs = positions[2::3]
    bmin = (min(xs), min(ys), min(zs))
    bmax = (max(xs), max(ys), max(zs))

    pos_i16 = array.array('h')
    for i in range(vert_count):
        for axis in range(3):
            lo = bmin[axis]
            hi = bmax[axis]
            val = positions[i * 3 + axis]
            if hi - lo < 1e-7:
                q = 0
            else:
                norm = (val - lo) / (hi - lo) * 2.0 - 1.0
                q = max(-32767, min(32767, int(round(norm * 32767.0))))
            pos_i16.append(q)

    return {
        "pivot": piv_t,
        "bmin": bmin,
        "bmax": bmax,
        "vert_count": vert_count,
        "tri_count": tri_count,
        "pos_i16": pos_i16.tobytes(),
        "nrm_i8": array.array('b', normals).tobytes(),
        "col_u8": bytes(colors),
        "pbr_u8": bytes(pbrs),
        "ao_u8": ao_u8,
        "idx_u16": array.array('H', indices).tobytes(),
    }


def write_dkv1_pack(models_dict, out_path):
    """
    Write DKV2 binary pack (includes per-vertex raytraced BVH AO byte `ao_u8`).
    models_dict: ordered dict { model_name: { part_name: part_data_dict } }
    """
    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    buf = bytearray()
    buf.extend(b'DKV2')
    buf.extend(struct.pack('<H', len(models_dict)))

    total_verts = 0
    total_tris = 0
    for model_name, parts in models_dict.items():
        valid_parts = [(pn, pd) for pn, pd in parts.items() if pd is not None]
        nb = model_name.encode('utf-8')
        buf.extend(struct.pack('<B', len(nb)))
        buf.extend(nb)
        buf.extend(struct.pack('<B', len(valid_parts)))

        for part_name, pd in valid_parts:
            pnb = part_name.encode('utf-8')
            buf.extend(struct.pack('<B', len(pnb)))
            buf.extend(pnb)
            buf.extend(struct.pack('<3f', *pd["pivot"]))
            buf.extend(struct.pack('<3f', *pd["bmin"]))
            buf.extend(struct.pack('<3f', *pd["bmax"]))
            buf.extend(struct.pack('<II', pd["vert_count"], pd["tri_count"]))
            buf.extend(pd["pos_i16"])
            buf.extend(pd["nrm_i8"])
            buf.extend(pd["col_u8"])
            buf.extend(pd["pbr_u8"])
            buf.extend(pd.get("ao_u8", bytes([255] * pd["vert_count"])))
            buf.extend(pd["idx_u16"])
            total_verts += pd["vert_count"]
            total_tris += pd["tri_count"]

    with open(out_path, 'wb') as f:
        f.write(buf)
    size_kb = len(buf) / 1024.0
    print(f"[DKV2] Wrote {out_path}: {len(models_dict)} models, {total_verts} verts, {total_tris} tris, {size_kb:.1f} KB")
    return size_kb


def setup_studio_lights(target=(0.0, 0.0, 0.45), dist_scale=1.0):
    def add_area(name, loc, tgt, energy, size, color=(1.0, 1.0, 1.0)):
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy * (dist_scale ** 2)
        ld.size = size * dist_scale
        ld.color = color
        lo = bpy.data.objects.new(name, ld)
        bpy.context.collection.objects.link(lo)
        lo.location = Vector(tgt) + Vector(loc) * dist_scale
        direction = Vector(tgt) - lo.location
        lo.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()
        return lo

    add_area("KeyLight", (-2.2, -2.6, 2.8), target, energy=230.0, size=2.6, color=(1.0, 0.98, 0.95))
    add_area("FillLight", (2.5, -2.0, 1.8), target, energy=115.0, size=3.4, color=(0.95, 0.98, 1.0))
    add_area("RimLight", (0.5, 2.6, 2.2), target, energy=115.0, size=2.4, color=(1.0, 0.99, 0.97))


def stitch_grid_images(panel_paths, cols, out_path):
    """Stitch equal-size rendered PNG panels into a cols x rows contact sheet."""
    imgs = [bpy.data.images.load(p) for p in panel_paths]
    pw, ph = imgs[0].size
    rows = (len(imgs) + cols - 1) // cols
    tw = pw * cols
    th = ph * rows
    stitched = bpy.data.images.new("GridSheet", width=tw, height=th, alpha=True)
    # Fill light gray background
    out_px = array.array('f', [0.82, 0.84, 0.87, 1.0] * (tw * th))
    for idx, im in enumerate(imgs):
        r = idx // cols
        c = idx % cols
        # Top row is row 0 -> Blender image rows go bottom-to-top
        y_base = (rows - 1 - r) * ph
        x_base = c * pw
        src = array.array('f', im.pixels[:])
        for row in range(ph):
            s_off = row * pw * 4
            d_off = ((y_base + row) * tw + x_base) * 4
            out_px[d_off:d_off + pw * 4] = src[s_off:s_off + pw * 4]
    stitched.pixels.foreach_set(out_px)
    stitched.filepath_raw = out_path
    stitched.file_format = 'PNG'
    stitched.save()
    for im in imgs:
        bpy.data.images.remove(im)
    bpy.data.images.remove(stitched)
    for p in panel_paths:
        try:
            os.remove(p)
        except OSError:
            pass
