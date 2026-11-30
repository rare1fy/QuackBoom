"""
Build ALL 12 Escape-from-Duckov stylized soft-clay characters in Blender 5.2 (v2 polished):
  - 4 Hero Ducks:  duck_snowball, duck_squeaky, duck_mallard, duck_chonker
  - 2 Hero Geese:  goose_white_boss, goose_lion_king
  - 6 Enemy/Boss:  goose_enemy_0, goose_enemy_1, goose_enemy_2, goose_enemy_3,
                   goose_boss_red, goose_boss_emperor

v2 Art-Director Fixes:
  - Mallard: razor-sharp smooth white neck collar covering color split (zero sawtooth!)
  - Lion King: flush Shrinkwrapped open-front charcoal vest with gold trim + continuous lion-mane horseshoe
  - White Boss: sleek upper-chest cobalt armor bib flush to gold collar + sculpted cobalt hood/neck spine
  - Geese: chubbier, slightly shorter flared goose neck matching ref_enemy_geese_trio proportions
  - Emperor Boss: flush royal crimson mantle with gold hem & connected front clasp
  - Optimized smooth low-poly triangle budget (~2.2k-3.5k tris/char) for < 1MB total pack!
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from duckov_common import (
    make_mat,
    set_smooth,
    assign_mat,
    apply_all_modifiers,
    apply_transform,
    join_objects,
    voxel_remesh_smooth,
    make_ellipsoid,
    make_cylinder,
    make_cone,
    make_rounded_box,
    make_capsule,
    make_torus,
    build_loft_z,
    build_rounded_buckle,
    build_tube_along_points,
    extract_part_geometry,
)


def get_palette():
    return {
        "white":       make_mat("Mat_DuckWhite",    0xF7F3EB, roughness=0.56, metallic=0.0, coat=0.06),
        "cream":       make_mat("Mat_DuckCream",    0xF3EAD8, roughness=0.56, metallic=0.0, coat=0.06),
        "yellow":      make_mat("Mat_DuckYellow",   0xFBD028, roughness=0.50, metallic=0.0, coat=0.10),
        "mallard_grn": make_mat("Mat_MallardGreen", 0x1E8A47, roughness=0.46, metallic=0.04, coat=0.12),
        "mallard_tan": make_mat("Mat_MallardTan",   0xB8916A, roughness=0.58, metallic=0.0, coat=0.05),
        "taupe":       make_mat("Mat_GooseTaupe",   0xD8CCB8, roughness=0.58, metallic=0.0, coat=0.05),
        "mane_brown":  make_mat("Mat_ManeBrown",    0x785038, roughness=0.60, metallic=0.0, coat=0.04),
        "orange":      make_mat("Mat_DuckOrange",   0xF48622, roughness=0.34, metallic=0.0, coat=0.18),
        "orange_low":  make_mat("Mat_DuckOrangeLo", 0xE27216, roughness=0.36, metallic=0.0, coat=0.15),
        "tongue":      make_mat("Mat_TonguePink",   0xEB4E62, roughness=0.42, metallic=0.0, coat=0.12),
        "olive":       make_mat("Mat_Olive",        0x6B8045, roughness=0.56, metallic=0.0, coat=0.05),
        "olive_dark":  make_mat("Mat_OliveDark",    0x4F6132, roughness=0.58, metallic=0.0, coat=0.04),
        "red":         make_mat("Mat_Red",          0xD63442, roughness=0.46, metallic=0.0, coat=0.08),
        "crimson":     make_mat("Mat_Crimson",      0xB82436, roughness=0.46, metallic=0.04, coat=0.08),
        "knob_red":    make_mat("Mat_KnobRed",      0xE82D32, roughness=0.28, metallic=0.0, coat=0.26),
        "gold":        make_mat("Mat_Gold",         0xF0BE2E, roughness=0.26, metallic=0.68, coat=0.20),
        "brass":       make_mat("Mat_Brass",        0xC8962E, roughness=0.32, metallic=0.62, coat=0.15),
        "leather":     make_mat("Mat_Leather",      0x6E472B, roughness=0.62, metallic=0.0, coat=0.04),
        "navy":        make_mat("Mat_Navy",         0x333C4D, roughness=0.52, metallic=0.10, coat=0.06),
        "charcoal":    make_mat("Mat_Charcoal",     0x3B3738, roughness=0.56, metallic=0.06, coat=0.05),
        "obsidian":    make_mat("Mat_Obsidian",     0x222028, roughness=0.36, metallic=0.24, coat=0.15),
        "visor_blk":   make_mat("Mat_VisorBlack",   0x1C1E24, roughness=0.18, metallic=0.10, coat=0.45),
        "cobalt":      make_mat("Mat_Cobalt",       0x3668D6, roughness=0.44, metallic=0.14, coat=0.12),
        "sky_blue":    make_mat("Mat_SkyBlue",      0x6CB4F2, roughness=0.46, metallic=0.04, coat=0.10),
        "lens_cyan":   make_mat("Mat_LensCyan",     0x36D8F8, roughness=0.14, metallic=0.10, coat=0.50),
        "lens_slate":  make_mat("Mat_LensSlate",    0x6A86A6, roughness=0.18, metallic=0.15, coat=0.42),
        "lens_amber":  make_mat("Mat_LensAmber",    0xFF9E2C, roughness=0.16, metallic=0.10, coat=0.45),
        "iron":        make_mat("Mat_Iron",         0x4A4E58, roughness=0.46, metallic=0.35, coat=0.08),
        "gem_cyan":    make_mat("Mat_GemCyan",      0x4CE8FF, roughness=0.10, metallic=0.10, coat=0.60, glow=True),
        "gem_red":     make_mat("Mat_GemRed",       0xFF2828, roughness=0.10, metallic=0.10, coat=0.60, glow=True),
        "eye_blk":     make_mat("Mat_EyeBlack",     0x141010, roughness=0.10, metallic=0.0, coat=0.70),
        "brow_blk":    make_mat("Mat_BrowDark",     0x231A16, roughness=0.50, metallic=0.0, coat=0.04),
    }


def build_webbed_feet(mat_orange, x_span=0.115, leg_h=0.095, foot_scale=1.0, y_off=0.0):
    feet = []
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        parts = []
        leg = make_cylinder(
            f"tmp_leg_{side}",
            (0.0, 0.008, leg_h * 0.56),
            radius=0.028 * foot_scale,
            depth=leg_h * 0.95,
            verts=12,
            mat=mat_orange,
        )
        parts.append(leg)

        fh = 0.022 * foot_scale
        heel = make_ellipsoid(f"tmp_heel_{side}", (0.0, 0.008, fh), (0.045 * foot_scale, 0.042 * foot_scale, fh), segs=10, rings=6)
        parts.append(heel)
        for idx, (tx, ty, rx, ry, yaw) in enumerate([
            (-0.042, -0.078, 0.026, 0.062,  24.0),
            ( 0.000, -0.096, 0.029, 0.072,   0.0),
            ( 0.042, -0.078, 0.026, 0.062, -24.0),
        ]):
            t = make_ellipsoid(
                f"tmp_toe_{side}_{idx}",
                (tx * 0.56 * foot_scale, ty * 0.56 * foot_scale, fh * 0.92),
                (rx * foot_scale, ry * foot_scale, fh * 0.90),
                rot=(0.0, 0.0, math.radians(yaw)),
                segs=8, rings=6,
            )
            parts.append(t)
        web = make_ellipsoid(
            f"tmp_web_{side}",
            (0.0, -0.048 * foot_scale, fh * 0.82),
            (0.058 * foot_scale, 0.048 * foot_scale, fh * 0.72),
            segs=8, rings=6,
        )
        parts.append(web)

        foot = join_objects(parts, f"Foot_{side}")
        voxel_remesh_smooth(foot, voxel_size=0.009, smooth_iters=8, smooth_factor=0.5, decimate_ratio=0.075)
        min_z = min(v.co.z for v in foot.data.vertices)
        for v in foot.data.vertices:
            v.co.z -= min_z
            if v.co.z < 0.008:
                v.co.z *= 0.18
        min_z2 = min(v.co.z for v in foot.data.vertices)
        for v in foot.data.vertices:
            v.co.z -= min_z2
        foot.data.update()

        foot.location = (sgn * x_span, y_off, 0.0)
        foot.rotation_euler = (0.0, 0.0, -sgn * math.radians(12.0))
        apply_transform(foot, loc=True, rot=True, scale=True)
        set_smooth(foot)
        assign_mat(foot, mat_orange)
        feet.append(foot)
    return feet


def build_dumpling_duck_body(mat_body, fat_scale=1.0, height_scale=1.0, mallard_mats=None):
    hs = height_scale
    fs = fat_scale
    stations = [
        (0.068,       0.004, 0.065 * fs, 0.065 * fs, 0.065 * fs),
        (0.095,       0.004, 0.165 * fs, 0.160 * fs, 0.168 * fs),
        (0.145,       0.003, 0.236 * fs, 0.228 * fs, 0.240 * fs),
        (0.215,       0.002, 0.272 * fs, 0.262 * fs, 0.272 * fs),
        (0.295,       0.000, 0.270 * fs, 0.258 * fs, 0.264 * fs),
        (0.375 * hs, -0.004, 0.248 * fs, 0.238 * fs, 0.240 * fs),
        (0.455 * hs, -0.008, 0.228 * fs, 0.220 * fs, 0.220 * fs),
        (0.530 * hs, -0.010, 0.205 * fs, 0.198 * fs, 0.198 * fs),
        (0.595 * hs, -0.010, 0.150 * fs, 0.146 * fs, 0.146 * fs),
        (0.635 * hs, -0.010, 0.072 * fs, 0.070 * fs, 0.070 * fs),
    ]
    torso = build_loft_z("tmp_dumpling_torso", stations, n_seg=24, mat=mat_body)
    sub = torso.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_all_modifiers(torso)

    torso_ref = torso.copy()
    torso_ref.data = torso.data.copy()
    torso_ref.name = "tmp_torso_ref"
    bpy.context.collection.objects.link(torso_ref)

    tail_pts = [
        (0.0, 0.150 * fs, 0.190),
        (0.0, 0.225 * fs, 0.195),
        (0.0, 0.288 * fs, 0.220),
        (0.0, 0.332 * fs, 0.260),
        (0.0, 0.352 * fs, 0.292),
    ]
    tail_r = [0.135 * fs, 0.108 * fs, 0.072 * fs, 0.038 * fs, 0.014 * fs]
    tail = build_tube_along_points("tmp_duck_tail", tail_pts, tail_r, n_seg=12, mat=mat_body)

    if mallard_mats is not None:
        # Mallard RAZOR-SHARP 3-color construction (zero jagged triangles!):
        # 1) Lower tan dumpling belly + tail (capped cleanly at Z = 0.382)
        # 2) Upper emerald-green dome (clean quad loft from Z = 0.365 to 0.635)
        # 3) Sleek flush snow-white collar band Shrinkwrapped right across Z = 0.348..0.398!
        m_grn, m_wht, m_tan = mallard_mats
        # Lower belly + tail remeshed seamlessly
        lower_st = [s for s in stations if s[0] <= 0.385 * hs]
        lower_st.append((0.405 * hs, -0.005, 0.160 * fs, 0.155 * fs, 0.155 * fs))
        lower_t = build_loft_z("tmp_mal_lo", lower_st, n_seg=24, mat=m_tan)
        bpy.data.objects.remove(torso, do_unlink=True)
        body_lo = join_objects([lower_t, tail], "Mallard_Belly")
        voxel_remesh_smooth(body_lo, voxel_size=0.011, smooth_iters=8, smooth_factor=0.5, decimate_ratio=0.055)
        assign_mat(body_lo, m_tan)

        # Clean upper emerald green head dome starting cleanly inside white collar
        upper_st = [
            (0.355 * hs, -0.004, 0.220 * fs, 0.212 * fs, 0.214 * fs),
            (0.378 * hs, -0.004, 0.248 * fs, 0.238 * fs, 0.240 * fs),
            (0.455 * hs, -0.008, 0.228 * fs, 0.220 * fs, 0.220 * fs),
            (0.530 * hs, -0.010, 0.205 * fs, 0.198 * fs, 0.198 * fs),
            (0.595 * hs, -0.010, 0.150 * fs, 0.146 * fs, 0.146 * fs),
            (0.635 * hs, -0.010, 0.072 * fs, 0.070 * fs, 0.070 * fs),
        ]
        head_grn = build_loft_z("Mallard_GreenHead", upper_st, n_seg=26, mat=m_grn)
        set_smooth(head_grn)

        # Crisp smooth pure-white neck collar band Shrinkwrapped over the join!
        bm_r = bmesh.new()
        n_seg = 28
        r_rings = []
        for z in (0.398 * hs, 0.376 * hs, 0.354 * hs):
            ring = []
            for s in range(n_seg):
                ang = 2.0 * math.pi * s / n_seg
                ring.append(bm_r.verts.new((0.32 * math.sin(ang), -0.32 * math.cos(ang), z)))
            r_rings.append(ring)
        for r_i in range(len(r_rings) - 1):
            r0, r1 = r_rings[r_i], r_rings[r_i + 1]
            for s in range(n_seg):
                ns = (s + 1) % n_seg
                bm_r.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
        bmesh.ops.recalc_face_normals(bm_r, faces=bm_r.faces)
        mr = bpy.data.meshes.new("Mallard_Collar_Mesh")
        bm_r.to_mesh(mr)
        bm_r.free()
        collar = bpy.data.objects.new("Mallard_Collar", mr)
        bpy.context.collection.objects.link(collar)
        sw = collar.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
        sw.target = torso_ref
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.offset = 0.002
        sol = collar.modifiers.new("Solidify", 'SOLIDIFY')
        sol.thickness = 0.010
        sol.offset = 1.0
        apply_all_modifiers(collar)
        set_smooth(collar)
        assign_mat(collar, m_wht)

        body = join_objects([body_lo, head_grn, collar], "Duck_Body")
        set_smooth(body)
        return body, torso_ref

    body = join_objects([torso, tail], "Duck_Body")
    voxel_remesh_smooth(body, voxel_size=0.011, smooth_iters=10, smooth_factor=0.5, decimate_ratio=0.052)
    assign_mat(body, mat_body)
    return body, torso_ref


def build_dumpling_wings(mat_wing, x_attach=0.235, z_attach=0.315, scale=1.0, scalloped=False):
    objs = []
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        if scalloped:
            main = make_ellipsoid(
                f"tmp_w_main_{side}",
                (0.0, 0.0, -0.065 * scale),
                (0.045 * scale, 0.095 * scale, 0.115 * scale),
                segs=12, rings=8,
            )
            f1 = make_ellipsoid(
                f"tmp_w_f1_{side}",
                (0.0, 0.075 * scale, -0.015 * scale),
                (0.032 * scale, 0.055 * scale, 0.035 * scale),
                rot=(math.radians(15), 0.0, 0.0),
                segs=8, rings=6,
            )
            f2 = make_ellipsoid(
                f"tmp_w_f2_{side}",
                (0.0, 0.085 * scale, -0.065 * scale),
                (0.032 * scale, 0.058 * scale, 0.035 * scale),
                rot=(math.radians(4), 0.0, 0.0),
                segs=8, rings=6,
            )
            f3 = make_ellipsoid(
                f"tmp_w_f3_{side}",
                (0.0, 0.065 * scale, -0.115 * scale),
                (0.030 * scale, 0.050 * scale, 0.034 * scale),
                rot=(math.radians(-12), 0.0, 0.0),
                segs=8, rings=6,
            )
            w = join_objects([main, f1, f2, f3], f"Wing_{side}")
            voxel_remesh_smooth(w, voxel_size=0.010, smooth_iters=8, smooth_factor=0.5, decimate_ratio=0.075)
        else:
            w = make_ellipsoid(
                f"Wing_{side}",
                (0.0, 0.0, -0.055 * scale),
                (0.044 * scale, 0.082 * scale, 0.108 * scale),
                segs=14, rings=10,
            )
            for v in w.data.vertices:
                if v.co.z < -0.06 * scale:
                    t = min(1.0, abs(v.co.z + 0.06 * scale) / (0.11 * scale))
                    v.co.x *= (1.0 - 0.25 * t)
                    v.co.y *= (1.0 - 0.22 * t)
            w.data.update()

        w.location = (sgn * x_attach, 0.010, z_attach)
        w.rotation_euler = (math.radians(-8.0), -sgn * math.radians(22.0), sgn * math.radians(6.0))
        apply_transform(w, loc=True, rot=True, scale=True)
        set_smooth(w)
        assign_mat(w, mat_wing)
        objs.append(w)
    return objs


def build_duck_bill(mat_top, mat_bot, mat_tongue, y_root=-0.205, z_mid=0.435, width_scale=1.0, open_mouth=False):
    ws = width_scale
    bm = bmesh.new()
    stations_u = [
        (y_root + 0.020, z_mid + 0.022, 0.072 * ws, 0.036, 0.018, 0.000, 0.000),
        (y_root - 0.018, z_mid + 0.016, 0.104 * ws, 0.030, 0.019, 0.008, 0.006),
        (y_root - 0.062, z_mid + 0.008, 0.126 * ws, 0.023, 0.018, 0.015, 0.010),
        (y_root - 0.104, z_mid + 0.008, 0.116 * ws, 0.017, 0.015, 0.016, 0.008),
        (y_root - 0.132, z_mid + 0.018, 0.070 * ws, 0.012, 0.011, 0.010, 0.003),
    ]
    n_seg = 14
    rings = []
    for (y, zc, hw, th, bh, arch, cdrop) in stations_u:
        ring = []
        for i in range(n_seg):
            ang = 2.0 * math.pi * i / n_seg
            ca, sa = math.cos(ang), math.sin(ang)
            x = hw * ca
            z_off = th * (sa ** 0.78) if sa >= 0 else -bh * (abs(sa) ** 0.72)
            mouth_c = (0.005 if open_mouth else -cdrop) * (ca * ca)
            y_c = y + arch * (ca * ca)
            ring.append(bm.verts.new((x, y_c, zc + z_off + mouth_c)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    c0 = bm.verts.new((0.0, y_root + 0.025, z_mid + 0.022))
    c1 = bm.verts.new((0.0, y_root - 0.144, z_mid + 0.024))
    for i in range(n_seg):
        ni = (i + 1) % n_seg
        bm.faces.new((rings[0][ni], rings[0][i], c0))
        bm.faces.new((rings[-1][i], rings[-1][ni], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mu = bpy.data.meshes.new("Bill_Upper_Mesh")
    bm.to_mesh(mu)
    bm.free()
    obj_u = bpy.data.objects.new("Bill_Upper", mu)
    bpy.context.collection.objects.link(obj_u)
    set_smooth(obj_u)
    assign_mat(obj_u, mat_top)

    jaw_drop = -0.020 if open_mouth else 0.0
    bm2 = bmesh.new()
    stations_l = [
        (y_root + 0.015, z_mid - 0.010,                   0.068 * ws, 0.014, 0.018, 0.000),
        (y_root - 0.024, z_mid - 0.016 + jaw_drop * 0.35, 0.094 * ws, 0.014, 0.019, 0.008),
        (y_root - 0.068, z_mid - 0.018 + jaw_drop * 0.70, 0.104 * ws, 0.013, 0.018, 0.014),
        (y_root - 0.102, z_mid - 0.010 + jaw_drop * 0.95, 0.078 * ws, 0.010, 0.014, 0.012),
        (y_root - 0.120, z_mid + 0.000 + jaw_drop,        0.044 * ws, 0.008, 0.009, 0.006),
    ]
    rings2 = []
    for (y, zc, hw, th, bh, arch) in stations_l:
        ring = []
        for i in range(n_seg):
            ang = 2.0 * math.pi * i / n_seg
            ca, sa = math.cos(ang), math.sin(ang)
            x = hw * ca
            z_off = th * (sa ** 0.8) if sa >= 0 else -bh * (abs(sa) ** 0.72)
            y_c = y + arch * (ca * ca)
            ring.append(bm2.verts.new((x, y_c, zc + z_off)))
        rings2.append(ring)

    for r_i in range(len(rings2) - 1):
        r0, r1 = rings2[r_i], rings2[r_i + 1]
        for i in range(n_seg):
            ni = (i + 1) % n_seg
            bm2.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    c20 = bm2.verts.new((0.0, y_root + 0.020, z_mid - 0.010))
    c21 = bm2.verts.new((0.0, y_root - 0.128, z_mid + 0.004 + jaw_drop))
    for i in range(n_seg):
        ni = (i + 1) % n_seg
        bm2.faces.new((rings2[0][ni], rings2[0][i], c20))
        bm2.faces.new((rings2[-1][i], rings2[-1][ni], c21))

    bmesh.ops.recalc_face_normals(bm2, faces=bm2.faces)
    ml = bpy.data.meshes.new("Bill_Lower_Mesh")
    bm2.to_mesh(ml)
    bm2.free()
    obj_l = bpy.data.objects.new("Bill_Lower", ml)
    bpy.context.collection.objects.link(obj_l)
    set_smooth(obj_l)
    assign_mat(obj_l, mat_bot)

    tongue = make_ellipsoid(
        "Duck_Tongue",
        (0.0, y_root - 0.045, z_mid - 0.008 + jaw_drop * 0.45),
        (0.046 * ws, 0.036, 0.012),
        segs=8, rings=6, mat=mat_tongue,
    )
    return obj_u, [obj_l, tongue]


def build_minimal_eyes_and_brows(
    mat_eye, mat_brow, eye_x=0.088, eye_y=-0.218, eye_z=0.502, eye_r=0.023,
    half_lid=False, brow_style="cocky", brow_z_off=0.036,
):
    eye_objs = []
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        if half_lid:
            bm = bmesh.new()
            bmesh.ops.create_uvsphere(bm, u_segments=12, v_segments=8, radius=1.0)
            for v in bm.verts:
                if v.co.z > 0.05:
                    v.co.z = 0.05
                v.co.x *= eye_r * 1.18
                v.co.y *= eye_r * 0.65
                v.co.z *= eye_r * 1.10
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            me = bpy.data.meshes.new(f"Eye_{side}_Mesh")
            bm.to_mesh(me)
            bm.free()
            eye = bpy.data.objects.new(f"Eye_{side}", me)
            bpy.context.collection.objects.link(eye)
            eye.location = (sgn * eye_x, eye_y, eye_z + eye_r * 0.15)
            eye.rotation_euler = (0.0, 0.0, -sgn * math.radians(20.0))
            apply_transform(eye, loc=True, rot=True, scale=True)
            set_smooth(eye)
            assign_mat(eye, mat_eye)
            eye_objs.append(eye)
        else:
            eye = make_ellipsoid(
                f"Eye_{side}",
                (sgn * eye_x, eye_y, eye_z),
                (eye_r, eye_r * 0.65, eye_r * 1.08),
                rot=(0.0, 0.0, -sgn * math.radians(20.0)),
                segs=12, rings=8, mat=mat_eye,
            )
            eye_objs.append(eye)

    brows = {}
    pivs = {}
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bw = eye_r * 2.75
        bh = eye_r * 0.56
        bd = eye_r * 0.60
        dz = brow_z_off
        tilt_y = 0.0

        if brow_style == "deadpan":
            bw = eye_r * 2.90
            bh = eye_r * 0.50
            dz = brow_z_off * 0.78
        elif brow_style == "cocky":
            if sgn > 0:
                dz = brow_z_off * 1.15
                tilt_y = math.radians(14.0)
            else:
                dz = brow_z_off * 0.85
                tilt_y = math.radians(-4.0)
        elif brow_style == "fierce":
            bw = eye_r * 3.05
            bh = eye_r * 0.62
            dz = brow_z_off * 0.90
            tilt_y = -sgn * math.radians(26.0)
        elif brow_style == "excited":
            bw = eye_r * 2.30
            bh = eye_r * 0.48
            dz = brow_z_off * 1.25
            tilt_y = sgn * math.radians(14.0)
        elif brow_style == "stern":
            bw = eye_r * 2.95
            bh = eye_r * 0.62
            dz = brow_z_off * 0.82
            tilt_y = -sgn * math.radians(16.0)

        piv = (sgn * eye_x, eye_y - eye_r * 0.25, eye_z + dz)
        brow = make_rounded_box(
            f"Brow_{side}",
            piv,
            (bw, bd, bh),
            rot=(0.0, tilt_y, -sgn * math.radians(22.0)),
            bevel=bh * 0.40,
            segs=2,
            mat=mat_brow,
        )
        brows[side] = brow
        pivs[side] = piv

    return eye_objs, brows["L"], brows["R"], pivs["L"], pivs["R"]


# ---------------------------------------------------------------------------
# Hats, Belts, Goggles, Crowns, Vests
# ---------------------------------------------------------------------------

def build_military_helmet(mat_shell, mat_band, mat_buckle, loc, scale=1.0, tilt_deg=-9.0, solid_badge=True):
    bm = bmesh.new()
    profile = [
        (0.001, 0.228),
        (0.065, 0.221),
        (0.130, 0.200),
        (0.178, 0.165),
        (0.202, 0.120),
        (0.210, 0.068),
        (0.218, 0.025),
        (0.240, -0.018),
    ]
    n_seg = 22
    rings = []
    for p_i, (rad, pz) in enumerate(profile):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            x = rad * math.sin(ang) * scale
            y = -rad * math.cos(ang) * 1.03 * scale
            z = pz * scale
            if p_i >= 5:
                t_rim = (p_i - 4) / (len(profile) - 5)
                ff = math.cos(ang)
                z += t_rim * (0.018 * max(0.0, ff) - 0.014 * max(0.0, -ff)) * scale
                y -= t_rim * 0.012 * max(0.0, ff) * scale
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    crown = bm.verts.new((0.0, 0.0, 0.229 * scale))
    for s in range(n_seg):
        ns = (s + 1) % n_seg
        bm.faces.new((rings[0][ns], rings[0][s], crown))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mh = bpy.data.meshes.new("Helmet_Mesh")
    bm.to_mesh(mh)
    bm.free()
    helmet = bpy.data.objects.new("Helmet", mh)
    bpy.context.collection.objects.link(helmet)

    sol = helmet.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.018 * scale
    sol.offset = 0.2
    sol.use_rim = True
    apply_all_modifiers(helmet)

    hloc = Vector(loc)
    hrot = Euler((math.radians(tilt_deg), 0.0, 0.0), 'XYZ')
    helmet.location = hloc
    helmet.rotation_euler = hrot
    apply_transform(helmet, loc=True, rot=True, scale=True)
    set_smooth(helmet)
    assign_mat(helmet, mat_shell)

    bm_b = bmesh.new()
    b_rings = []
    for rad, pz in [(0.220, 0.092), (0.224, 0.068), (0.228, 0.044)]:
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm_b.verts.new((rad * math.sin(ang) * scale, -rad * math.cos(ang) * 1.035 * scale, pz * scale)))
        b_rings.append(ring)
    for r_i in range(len(b_rings) - 1):
        r0, r1 = b_rings[r_i], b_rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm_b.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm_b, faces=bm_b.faces)
    mb = bpy.data.meshes.new("HelmetBand_Mesh")
    bm_b.to_mesh(mb)
    bm_b.free()
    band = bpy.data.objects.new("HelmetBand", mb)
    bpy.context.collection.objects.link(band)
    band.location = hloc
    band.rotation_euler = hrot
    apply_transform(band, loc=True, rot=True, scale=True)

    sw = band.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
    sw.target = helmet
    sw.wrap_method = 'NEAREST_SURFACEPOINT'
    sw.offset = 0.003 * scale
    sol_b = band.modifiers.new("Solidify", 'SOLIDIFY')
    sol_b.thickness = 0.013 * scale
    sol_b.offset = 1.0
    apply_all_modifiers(band)
    set_smooth(band)
    assign_mat(band, mat_band)

    fb_verts = [v.co for v in band.data.vertices if abs(v.co.x) < 0.035 * scale]
    fy = min(v.y for v in fb_verts)
    fz = sum(v.z for v in fb_verts if v.y < fy + 0.025 * scale) / max(1, sum(1 for v in fb_verts if v.y < fy + 0.025 * scale))

    if solid_badge:
        badge = make_rounded_box(
            "HelmetBadge",
            (0.0, fy - 0.004 * scale, fz),
            (0.072 * scale, 0.024 * scale, 0.066 * scale),
            rot=(math.radians(4.0), 0.0, 0.0),
            bevel=0.009 * scale,
            segs=2,
            mat=mat_buckle,
        )
    else:
        badge = build_rounded_buckle(
            "HelmetBadge",
            width=0.084 * scale,
            height=0.068 * scale,
            bar=0.015 * scale,
            depth=0.020 * scale,
            mat=mat_buckle,
        )
        badge.location = (0.0, fy - 0.003 * scale, fz)
        badge.rotation_euler = (math.radians(4.0), 0.0, 0.0)
        apply_transform(badge, loc=True, rot=True, scale=True)

    return [helmet, band, badge]


def build_waist_belt(torso_ref, mat_belt, mat_buckle, z_center=0.205, height=0.044, buckle_style="hollow"):
    bm = bmesh.new()
    n_seg = 26
    b_rings = []
    for z in (z_center + height * 0.5, z_center, z_center - height * 0.5):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new((0.32 * math.sin(ang), -0.32 * math.cos(ang), z)))
        b_rings.append(ring)
    for r_i in range(len(b_rings) - 1):
        r0, r1 = b_rings[r_i], b_rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mb = bpy.data.meshes.new("Belt_Mesh")
    bm.to_mesh(mb)
    bm.free()
    belt = bpy.data.objects.new("Belt", mb)
    bpy.context.collection.objects.link(belt)

    sw = belt.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
    sw.target = torso_ref
    sw.wrap_method = 'NEAREST_SURFACEPOINT'
    sw.offset = 0.002
    sol = belt.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.015
    sol.offset = 1.0
    apply_all_modifiers(belt)
    set_smooth(belt)
    assign_mat(belt, mat_belt)

    front_y = min(v.co.y for v in belt.data.vertices if abs(v.co.x) < 0.045)
    if buckle_style == "hex":
        bk = make_cylinder(
            "BeltBuckle",
            (0.0, front_y - 0.006, z_center),
            radius=0.048,
            depth=0.024,
            rot=(math.radians(90.0), 0.0, 0.0),
            verts=6,
            bevel=0.006,
            mat=mat_buckle,
        )
    elif buckle_style == "solid":
        bk = make_rounded_box(
            "BeltBuckle",
            (0.0, front_y - 0.004, z_center),
            (0.068, 0.022, 0.056),
            bevel=0.008,
            segs=2,
            mat=mat_buckle,
        )
    else:
        bk = build_rounded_buckle("BeltBuckle", width=0.072, height=0.060, bar=0.013, depth=0.018, mat=mat_buckle)
        bk.location = (0.0, front_y - 0.003, z_center)
        apply_transform(bk, loc=True, rot=True, scale=True)

    return [belt, bk]


def build_goggles(head_ref, mat_strap, mat_rim, mat_lens, z_center=0.585, radius_x=0.20, lens_r=0.055, y_front=-0.205, tilt_deg=-14.0):
    objs = []
    bm = bmesh.new()
    n_seg = 24
    s_rings = []
    for dz in (0.020, 0.0, -0.020):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            x = (radius_x + 0.06) * math.sin(ang)
            y = -(radius_x + 0.06) * math.cos(ang)
            z = z_center + dz - math.cos(ang) * math.sin(math.radians(tilt_deg)) * radius_x * 0.5
            ring.append(bm.verts.new((x, y, z)))
        s_rings.append(ring)
    for r_i in range(len(s_rings) - 1):
        r0, r1 = s_rings[r_i], s_rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ms = bpy.data.meshes.new("GoggleStrap_Mesh")
    bm.to_mesh(ms)
    bm.free()
    strap = bpy.data.objects.new("GoggleStrap", ms)
    bpy.context.collection.objects.link(strap)

    sw = strap.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
    sw.target = head_ref
    sw.wrap_method = 'NEAREST_SURFACEPOINT'
    sw.offset = 0.002
    sol = strap.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.013
    sol.offset = 1.0
    apply_all_modifiers(strap)
    set_smooth(strap)
    assign_mat(strap, mat_strap)
    objs.append(strap)

    span = lens_r * 1.28
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        gx = sgn * span
        gy = y_front + 0.018
        gz = z_center + 0.014
        grot = (math.radians(90.0 + tilt_deg), 0.0, -sgn * math.radians(18.0))
        rim = make_torus(
            f"GoggleRim_{side}",
            (gx, gy, gz),
            major_r=lens_r,
            minor_r=lens_r * 0.25,
            rot=grot,
            major_seg=16,
            minor_seg=8,
            mat=mat_rim,
        )
        cup = make_cylinder(
            f"GoggleCup_{side}",
            (gx, gy + 0.012, gz),
            radius=lens_r * 0.95,
            depth=0.026,
            rot=grot,
            verts=14,
            mat=mat_strap,
        )
        lens = make_ellipsoid(
            f"GoggleLens_{side}",
            (gx, gy - 0.005, gz),
            (lens_r * 0.85, lens_r * 0.26, lens_r * 0.85),
            rot=(math.radians(tilt_deg), 0.0, -sgn * math.radians(18.0)),
            segs=12, rings=8, mat=mat_lens,
        )
        objs.extend([rim, cup, lens])

    bridge = make_rounded_box(
        "GoggleBridge",
        (0.0, y_front + 0.006, z_center + 0.014),
        (span * 0.72, 0.026, 0.024),
        bevel=0.006,
        segs=2,
        mat=mat_strap,
    )
    objs.append(bridge)
    return objs


def build_officer_cap(mat_top, mat_visor, mat_gold, loc, scale=1.0, tilt_deg=-8.0):
    objs = []
    stations = [
        (0.000, 0.000, 0.195, 0.205, 0.205),
        (0.048, 0.000, 0.202, 0.212, 0.210),
        (0.110, 0.004, 0.242, 0.248, 0.245),
        (0.165, 0.006, 0.232, 0.240, 0.232),
        (0.192, 0.004, 0.160, 0.165, 0.160),
        (0.202, 0.002, 0.070, 0.070, 0.070),
    ]
    scaled_st = [(z * scale, yc * scale, rx * scale, rf * scale, rb * scale) for (z, yc, rx, rf, rb) in stations]
    crown = build_loft_z("CapCrown", scaled_st, n_seg=22, mat=mat_top)
    objs.append(crown)

    band = make_cylinder("CapBand", (0.0, 0.0, 0.032 * scale), radius=0.206 * scale, depth=0.056 * scale, verts=22, bevel=0.005 * scale, mat=mat_visor)
    cord = make_torus("CapGoldCord", (0.0, -0.004 * scale, 0.052 * scale), major_r=0.208 * scale, minor_r=0.015 * scale, major_seg=22, minor_seg=6, mat=mat_gold)
    objs.extend([band, cord])

    visor = make_ellipsoid(
        "CapVisor",
        (0.0, -0.155 * scale, 0.014 * scale),
        (0.188 * scale, 0.125 * scale, 0.022 * scale),
        rot=(math.radians(14.0), 0.0, 0.0),
        segs=16, rings=8, mat=mat_visor,
    )
    objs.append(visor)

    star = make_cylinder(
        "CapStar",
        (0.0, -0.235 * scale, 0.125 * scale),
        radius=0.044 * scale,
        depth=0.022 * scale,
        rot=(math.radians(82.0), 0.0, 0.0),
        verts=5,
        bevel=0.004 * scale,
        mat=mat_gold,
    )
    wing_l = make_rounded_box(
        "CapWingL",
        (0.058 * scale, -0.228 * scale, 0.126 * scale),
        (0.068 * scale, 0.018 * scale, 0.026 * scale),
        rot=(0.0, math.radians(-18.0), math.radians(-14.0)),
        bevel=0.005 * scale,
        segs=2,
        mat=mat_gold,
    )
    wing_r = make_rounded_box(
        "CapWingR",
        (-0.058 * scale, -0.228 * scale, 0.126 * scale),
        (0.068 * scale, 0.018 * scale, 0.026 * scale),
        rot=(0.0, math.radians(18.0), math.radians(14.0)),
        bevel=0.005 * scale,
        segs=2,
        mat=mat_gold,
    )
    objs.extend([star, wing_l, wing_r])

    mat_t = Matrix.Translation(Vector(loc)) @ Euler((math.radians(tilt_deg), 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
    for o in objs:
        o.matrix_world = mat_t @ o.matrix_world
        apply_transform(o, loc=True, rot=True, scale=True)
    return objs


def build_headband_and_tails(head_ref, mat_band, z_center=0.565, radius_x=0.22, band_h=0.056):
    bm = bmesh.new()
    n_seg = 24
    rings = []
    for dz in (band_h * 0.5, 0.0, -band_h * 0.5):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new(((radius_x + 0.06) * math.sin(ang), -(radius_x + 0.06) * math.cos(ang), z_center + dz)))
        rings.append(ring)
    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mb = bpy.data.meshes.new("Headband_Mesh")
    bm.to_mesh(mb)
    bm.free()
    band = bpy.data.objects.new("Headband", mb)
    bpy.context.collection.objects.link(band)

    sw = band.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
    sw.target = head_ref
    sw.wrap_method = 'NEAREST_SURFACEPOINT'
    sw.offset = 0.002
    sol = band.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = 0.015
    sol.offset = 1.0
    apply_all_modifiers(band)
    set_smooth(band)
    assign_mat(band, mat_band)

    actual_back_y = max(v.co.y for v in band.data.vertices if abs(v.co.x) < 0.045)
    knot = make_ellipsoid("BandKnot", (0.0, actual_back_y + 0.005, z_center), (0.036, 0.030, 0.034), segs=10, rings=8, mat=mat_band)

    t1_pts = [
        (0.0, actual_back_y + 0.008, z_center + 0.004),
        (0.045, actual_back_y + 0.075, z_center + 0.032),
        (0.085, actual_back_y + 0.145, z_center + 0.025),
        (0.115, actual_back_y + 0.205, z_center + 0.048),
    ]
    t2_pts = [
        (0.0, actual_back_y + 0.008, z_center - 0.006),
        (-0.042, actual_back_y + 0.070, z_center - 0.042),
        (-0.075, actual_back_y + 0.135, z_center - 0.085),
        (-0.095, actual_back_y + 0.185, z_center - 0.078),
    ]
    tail1 = build_tube_along_points("BandTail1", t1_pts, [0.022, 0.024, 0.022, 0.012], n_seg=8, mat=mat_band)
    tail2 = build_tube_along_points("BandTail2", t2_pts, [0.020, 0.022, 0.020, 0.011], n_seg=8, mat=mat_band)

    return [band, knot], [tail1, tail2], (0.0, actual_back_y + 0.005, z_center)


def build_boss_crown(mat_gold, mat_gem, mat_base, loc, prongs=3, scale=1.0):
    objs = []
    base = make_cylinder(
        "CrownBase",
        (0.0, 0.0, 0.032 * scale),
        radius=0.112 * scale,
        depth=0.064 * scale,
        verts=20,
        bevel=0.008 * scale,
        mat=mat_base,
    )
    objs.append(base)
    if mat_base != mat_gold:
        rim_lo = make_torus("CrownRimLo", (0.0, 0.0, 0.008 * scale), major_r=0.114 * scale, minor_r=0.014 * scale, major_seg=20, minor_seg=6, mat=mat_gold)
        objs.append(rim_lo)

    wall = make_cone(
        "CrownWall",
        (0.0, 0.0, 0.082 * scale),
        r1=0.106 * scale,
        r2=0.128 * scale,
        depth=0.082 * scale,
        verts=20,
        bevel=0.005 * scale,
        mat=mat_gold,
    )
    objs.append(wall)

    for k in range(prongs):
        ang = 2.0 * math.pi * k / prongs
        is_front = (k == 0)
        ph = (0.115 if is_front else 0.088) * scale
        px = 0.116 * math.sin(ang) * scale
        py = -0.116 * math.cos(ang) * scale
        spike = make_cone(
            f"CrownProng_{k}",
            (px, py, (0.095 + ph * 0.42) * scale),
            r1=0.036 * scale,
            r2=0.010 * scale,
            depth=ph,
            rot=(math.cos(ang) * math.radians(-12), math.sin(ang) * math.radians(12), 0.0),
            verts=8,
            mat=mat_gold,
        )
        pearl = make_ellipsoid(
            f"CrownPearl_{k}",
            (px * 1.12, py * 1.12, (0.095 + ph * 0.90) * scale),
            (0.022 * scale, 0.022 * scale, 0.022 * scale),
            segs=8, rings=6, mat=mat_gold,
        )
        objs.extend([spike, pearl])

    gem = make_ellipsoid(
        "CrownGem",
        (0.0, -0.118 * scale, 0.056 * scale),
        (0.026 * scale, 0.018 * scale, 0.036 * scale),
        segs=8, rings=6, mat=mat_gem,
    )
    objs.append(gem)

    mat_t = Matrix.Translation(Vector(loc)) @ Euler((math.radians(-6.0), 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
    for o in objs:
        o.matrix_world = mat_t @ o.matrix_world
        apply_transform(o, loc=True, rot=True, scale=True)
    return objs


def build_flush_vest(torso_ref, mat_vest, z_lo=0.285, z_hi=0.455, open_front_cos=None, thickness=0.015):
    """Build a crisp, flush Shrinkwrapped vest/armor bib on a torso_ref (zero bulging blobs!)."""
    bm = bmesh.new()
    n_seg = 28
    v_rings = []
    steps = 5
    for k in range(steps):
        z = z_hi - (z_hi - z_lo) * (k / (steps - 1))
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new((0.34 * math.sin(ang), -0.34 * math.cos(ang), z)))
        v_rings.append(ring)
    for r_i in range(len(v_rings) - 1):
        r0, r1 = v_rings[r_i], v_rings[r_i + 1]
        for s in range(n_seg):
            ang = 2.0 * math.pi * (s + 0.5) / n_seg
            if open_front_cos is not None and math.cos(ang) > open_front_cos:
                continue
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mv = bpy.data.meshes.new("FlushVest_Mesh")
    bm.to_mesh(mv)
    bm.free()
    vest = bpy.data.objects.new("FlushVest", mv)
    bpy.context.collection.objects.link(vest)

    sw = vest.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
    sw.target = torso_ref
    sw.wrap_method = 'NEAREST_SURFACEPOINT'
    sw.offset = 0.003
    sol = vest.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = thickness
    sol.offset = 1.0
    apply_all_modifiers(vest)
    set_smooth(vest)
    assign_mat(vest, mat_vest)
    return vest


# ---------------------------------------------------------------------------
# Goose Base Anatomy (Chubbier, Shorter Flared Neck matching ref_enemy_geese_trio!)
# ---------------------------------------------------------------------------

def build_goose_base(mat_body, mat_orange, mat_orange_lo, mat_tongue, mat_knob=None, knob_scale=1.0, body_scale=1.0):
    bs = body_scale
    # 1. Fat round dumpling-boat goose torso (Z = 0.08..0.46)
    stations = [
        (0.082,  0.015, 0.070 * bs, 0.070 * bs, 0.074 * bs),
        (0.115,  0.015, 0.175 * bs, 0.165 * bs, 0.185 * bs),
        (0.180,  0.012, 0.242 * bs, 0.225 * bs, 0.262 * bs),
        (0.255,  0.008, 0.256 * bs, 0.236 * bs, 0.274 * bs),
        (0.335,  0.000, 0.228 * bs, 0.210 * bs, 0.238 * bs),
        (0.405, -0.015, 0.174 * bs, 0.164 * bs, 0.174 * bs),
        (0.455, -0.032, 0.130 * bs, 0.128 * bs, 0.128 * bs),
    ]
    torso = build_loft_z("tmp_g_torso", stations, n_seg=24, mat=mat_body)
    sub = torso.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_all_modifiers(torso)

    torso_ref = torso.copy()
    torso_ref.data = torso.data.copy()
    torso_ref.name = "tmp_g_torso_ref"
    bpy.context.collection.objects.link(torso_ref)

    tail_pts = [
        (0.0, 0.150 * bs, 0.220),
        (0.0, 0.232 * bs, 0.238),
        (0.0, 0.298 * bs, 0.285),
        (0.0, 0.335 * bs, 0.342),
        (0.0, 0.345 * bs, 0.382),
    ]
    tail = build_tube_along_points("tmp_g_tail", tail_pts, [0.132 * bs, 0.105 * bs, 0.072 * bs, 0.042 * bs, 0.018 * bs], n_seg=12, mat=mat_body)

    belly = join_objects([torso, tail], "Goose_Body")
    voxel_remesh_smooth(belly, voxel_size=0.011, smooth_iters=10, smooth_factor=0.5, decimate_ratio=0.052)
    assign_mat(belly, mat_body)

    feet = build_webbed_feet(mat_orange, x_span=0.102 * bs, leg_h=0.102, foot_scale=0.96)
    wings = build_dumpling_wings(mat_body, x_attach=0.236 * bs, z_attach=0.312, scale=1.06 * bs, scalloped=True)

    # 2. Chubbier, slightly shorter flared goose neck (Z = 0.41..0.69) with seamless spherical ends!
    neck_stations = [
        (0.395, -0.032, 0.132 * bs, 0.132 * bs, 0.132 * bs),
        (0.455, -0.036, 0.126 * bs, 0.126 * bs, 0.126 * bs),
        (0.545, -0.038, 0.118 * bs, 0.118 * bs, 0.118 * bs),
        (0.635, -0.040, 0.118 * bs, 0.118 * bs, 0.118 * bs),
        (0.700, -0.042, 0.124 * bs, 0.124 * bs, 0.124 * bs),
    ]
    neck = build_loft_z("Goose_Neck", neck_stations, n_seg=20, mat=mat_body)

    # 3. Round plump goose head seated cleanly at Z = 0.768 (12% more compact & cuter!)
    head_sphere = make_ellipsoid("Goose_Head", (0.0, -0.042, 0.768), (0.148 * bs, 0.150 * bs, 0.142 * bs), segs=20, rings=14, mat=mat_body)
    head_ref = head_sphere.copy()
    head_ref.data = head_sphere.data.copy()
    head_ref.name = "tmp_g_head_ref"
    bpy.context.collection.objects.link(head_ref)

    bill_u, jaw_objs = build_duck_bill(
        mat_orange, mat_orange_lo, mat_tongue,
        y_root=-0.168 * bs, z_mid=0.722, width_scale=0.86 * bs, open_mouth=False,
    )

    head_objs = [head_sphere, bill_u]
    if mat_knob is not None:
        ks = knob_scale * bs
        knob = make_ellipsoid(
            "Goose_Knob",
            (0.0, -0.178 * bs - 0.015 * ks, 0.790 + 0.010 * ks),
            (0.050 * ks, 0.050 * ks, 0.048 * ks),
            segs=14, rings=10, mat=mat_knob,
        )
        head_objs.append(knob)

    return [belly] + feet, torso_ref, wings, [neck], head_objs, head_ref, jaw_objs


# ---------------------------------------------------------------------------
# Build Individual Characters -> Part Dictionaries Ready for DKV1 Packing
# ---------------------------------------------------------------------------

def pack_character(part_map, pivots, scale=1.0):
    """Extract bone parts into DKV1 dict; merge eyeDots into head (0 extra draw call!) and export brow anchors."""
    out = {}
    merged_map = dict(part_map)
    if merged_map.get("eyeDots") and merged_map.get("head"):
        merged_map["head"] = list(merged_map["head"]) + list(merged_map["eyeDots"])
        del merged_map["eyeDots"]
    for pname, objs in merged_map.items():
        if not objs:
            continue
        piv = pivots.get(pname, (0.0, 0.0, 0.0))
        data = extract_part_geometry(objs, pivot_bl=piv, scale=scale)
        if data is not None:
            out[pname] = data
    return out


def build_character_by_id(char_id):
    P = get_palette()

    # ================================================================ 4 HERO DUCKS
    if char_id == "duck_snowball":
        body, torso_ref = build_dumpling_duck_body(P["white"], fat_scale=1.02, height_scale=1.0)
        feet = build_webbed_feet(P["orange"], x_span=0.112, leg_h=0.090)
        belt_objs = build_waist_belt(torso_ref, P["olive"], P["gold"], z_center=0.198, height=0.044, buckle_style="hollow")
        wings = build_dumpling_wings(P["white"], x_attach=0.252, z_attach=0.305, scale=0.95)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.218, z_mid=0.432, width_scale=1.0)
        helmet_objs = build_military_helmet(P["olive"], P["red"], P["gold"], loc=(0.0, -0.008, 0.565), scale=1.06, tilt_deg=-8.0, solid_badge=True)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.088, eye_y=-0.222, eye_z=0.502, eye_r=0.023,
            half_lid=True, brow_style="deadpan", brow_z_off=0.034,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + belt_objs,
            "wings": wings,
            "head": [bill_u] + helmet_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wings": (0.0, 0.01, 0.305),
            "head": (0.0, -0.01, 0.455),
            "jaw": (0.0, -0.215, 0.420),
            "eyeDots": (0.0, -0.222, 0.502),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_squeaky":
        body, torso_ref = build_dumpling_duck_body(P["yellow"], fat_scale=1.00, height_scale=1.02)
        feet = build_webbed_feet(P["orange"], x_span=0.110, leg_h=0.092)
        belt_objs = build_waist_belt(torso_ref, P["leather"], P["gold"], z_center=0.195, height=0.040, buckle_style="solid")
        wings = build_dumpling_wings(P["yellow"], x_attach=0.248, z_attach=0.305, scale=0.95)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.215, z_mid=0.435, width_scale=0.98, open_mouth=True)
        goggle_objs = build_goggles(torso_ref, P["leather"], P["brass"], P["lens_cyan"], z_center=0.585, radius_x=0.21, lens_r=0.056, y_front=-0.205, tilt_deg=-15.0)
        tuft1 = make_ellipsoid("Tuft1", (-0.012, -0.010, 0.670), (0.024, 0.022, 0.044), rot=(math.radians(-10), math.radians(15), 0), segs=10, rings=8, mat=P["yellow"])
        tuft2 = make_ellipsoid("Tuft2", ( 0.022,  0.005, 0.658), (0.020, 0.018, 0.032), rot=(math.radians(8), math.radians(-22), 0), segs=10, rings=8, mat=P["yellow"])
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.088, eye_y=-0.220, eye_z=0.506, eye_r=0.023,
            half_lid=False, brow_style="excited", brow_z_off=0.036,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + belt_objs,
            "wings": wings,
            "head": [bill_u, tuft1, tuft2] + goggle_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wings": (0.0, 0.01, 0.305),
            "head": (0.0, -0.01, 0.455),
            "jaw": (0.0, -0.212, 0.422),
            "eyeDots": (0.0, -0.220, 0.506),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_mallard":
        body, torso_ref = build_dumpling_duck_body(
            P["mallard_tan"], fat_scale=1.02, height_scale=1.02,
            mallard_mats=(P["mallard_grn"], P["white"], P["mallard_tan"]),
        )
        feet = build_webbed_feet(P["orange"], x_span=0.112, leg_h=0.092)
        wings = build_dumpling_wings(P["mallard_tan"], x_attach=0.252, z_attach=0.305, scale=0.95)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.218, z_mid=0.435, width_scale=1.0)

        bm_s = bmesh.new()
        n_seg = 28
        s_rings = []
        for dz in (0.022, 0.0, -0.022):
            ring = []
            for s in range(n_seg):
                ang = 2.0 * math.pi * s / n_seg
                x = 0.34 * math.sin(ang)
                y = -0.34 * math.cos(ang)
                z = 0.262 + 0.088 * math.sin(ang) + dz
                ring.append(bm_s.verts.new((x, y, z)))
            s_rings.append(ring)
        for r_i in range(len(s_rings) - 1):
            r0, r1 = s_rings[r_i], s_rings[r_i + 1]
            for s in range(n_seg):
                ns = (s + 1) % n_seg
                bm_s.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
        bmesh.ops.recalc_face_normals(bm_s, faces=bm_s.faces)
        ms = bpy.data.meshes.new("Bandolier_Mesh")
        bm_s.to_mesh(ms)
        bm_s.free()
        bandolier = bpy.data.objects.new("Bandolier", ms)
        bpy.context.collection.objects.link(bandolier)
        sw = bandolier.modifiers.new("Shrinkwrap", 'SHRINKWRAP')
        sw.target = torso_ref
        sw.wrap_method = 'NEAREST_SURFACEPOINT'
        sw.offset = 0.002
        sol = bandolier.modifiers.new("Solidify", 'SOLIDIFY')
        sol.thickness = 0.016
        sol.offset = 1.0
        apply_all_modifiers(bandolier)
        set_smooth(bandolier)
        assign_mat(bandolier, P["leather"])

        shells = []
        for idx, (sx, sz) in enumerate([(0.026, 0.278), (0.068, 0.292)]):
            sh_rot = (math.radians(10.0), math.radians(-22.0), math.radians(-12.0))
            sh_red = make_cylinder(f"ShellRed_{idx}", (sx, -0.264, sz), radius=0.017, depth=0.062, rot=sh_rot, verts=10, bevel=0.003, mat=P["red"])
            sh_cap = make_cylinder(f"ShellCap_{idx}", (sx - 0.009, -0.266, sz + 0.028), radius=0.0185, depth=0.022, rot=sh_rot, verts=10, bevel=0.002, mat=P["gold"])
            shells.extend([sh_red, sh_cap])

        band_head, band_tails, tail_piv = build_headband_and_tails(torso_ref, P["red"], z_center=0.562, radius_x=0.22, band_h=0.056)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.088, eye_y=-0.224, eye_z=0.502, eye_r=0.023,
            half_lid=False, brow_style="fierce", brow_z_off=0.036,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + [bandolier] + shells,
            "wings": wings,
            "head": [bill_u] + band_head,
            "jaw": jaw_objs,
            "bandTail": band_tails,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wings": (0.0, 0.01, 0.305),
            "head": (0.0, -0.01, 0.455),
            "jaw": (0.0, -0.215, 0.422),
            "bandTail": tail_piv,
            "eyeDots": (0.0, -0.224, 0.502),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_chonker":
        body, torso_ref = build_dumpling_duck_body(P["cream"], fat_scale=1.06, height_scale=0.98)
        feet = build_webbed_feet(P["orange"], x_span=0.118, leg_h=0.088)
        wings = build_dumpling_wings(P["cream"], x_attach=0.262, z_attach=0.300, scale=0.96)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.225, z_mid=0.428, width_scale=1.02)

        collar_objs = [build_flush_vest(torso_ref, P["navy"], z_lo=0.326, z_hi=0.394, open_front_cos=0.90, thickness=0.017)]
        for sgn in (1.0, -1.0):
            ep = make_rounded_box(
                f"Epaulette_{sgn}",
                (sgn * 0.245, -0.025, 0.382),
                (0.088, 0.068, 0.026),
                rot=(0.0, sgn * math.radians(22.0), 0.0),
                bevel=0.008,
                segs=2,
                mat=P["gold"],
            )
            collar_objs.append(ep)

        cap_objs = build_officer_cap(P["crimson"], P["visor_blk"], P["gold"], loc=(0.0, -0.010, 0.562), scale=1.08, tilt_deg=-7.0)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.092, eye_y=-0.230, eye_z=0.495, eye_r=0.024,
            half_lid=True, brow_style="deadpan", brow_z_off=0.032,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + collar_objs,
            "wings": wings,
            "head": [bill_u] + cap_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wings": (0.0, 0.01, 0.300),
            "head": (0.0, -0.01, 0.455),
            "jaw": (0.0, -0.222, 0.415),
            "eyeDots": (0.0, -0.230, 0.495),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    # ================================================================ 2 HERO GEESE
    elif char_id == "goose_white_boss":
        belly_objs, torso_ref, wings, neck_objs, head_objs, head_ref, jaw_objs = build_goose_base(
            P["white"], P["orange"], P["orange_low"], P["tongue"], mat_knob=None,
        )
        # Sleek upper-chest cobalt armor bib flush right up to gold collar!
        vest = build_flush_vest(torso_ref, P["cobalt"], z_lo=0.285, z_hi=0.450, open_front_cos=None, thickness=0.015)
        collar_ring = make_torus("GoldCollar", (0.0, -0.028, 0.448), major_r=0.142, minor_r=0.022, major_seg=22, minor_seg=8, mat=P["gold"])
        belly_objs.extend([vest, collar_ring])

        # Continuous dorsal blue armor ridge along back of neck
        for k, nz in enumerate([0.495, 0.560, 0.625]):
            plate = make_rounded_box(
                f"NeckArmor_{k}",
                (0.0, 0.076, nz),
                (0.090, 0.056, 0.058),
                bevel=0.015,
                segs=2,
                mat=P["cobalt"],
            )
            neck_objs.append(plate)

        # Cobalt-blue sculpted helmet hood wrapping crown/back/sides + bold crimson mohawk!
        hood = make_ellipsoid("CobaltHood", (0.0, 0.004, 0.785), (0.168, 0.155, 0.156), segs=20, rings=12, mat=P["cobalt"])
        for v in hood.data.vertices:
            if v.co.y < -0.072 and v.co.z < 0.875:
                v.co.y = -0.072 + (v.co.y + 0.072) * 0.20
        hood.data.update()
        mohawk = make_rounded_box(
            "RedMohawk",
            (0.0, -0.015, 0.962),
            (0.070, 0.205, 0.142),
            rot=(math.radians(-12.0), 0.0, 0.0),
            bevel=0.022,
            segs=2,
            mat=P["red"],
        )
        head_objs.extend([hood, mohawk])

        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.070, eye_y=-0.180, eye_z=0.776, eye_r=0.022,
            half_lid=True, brow_style="cocky", brow_z_off=0.032,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wings": wings,
            "neck": neck_objs,
            "head": head_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.14),
            "wings": (0.0, 0.01, 0.312),
            "neck": (0.0, -0.036, 0.425),
            "head": (0.0, -0.042, 0.695),
            "jaw": (0.0, -0.168, 0.712),
            "eyeDots": (0.0, -0.180, 0.776),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "goose_lion_king":
        belly_objs, torso_ref, wings, neck_objs, head_objs, head_ref, jaw_objs = build_goose_base(
            P["taupe"], P["orange"], P["orange_low"], P["tongue"], mat_knob=None,
        )
        # Flush open-front charcoal vest (Shrinkwrapped onto torso_ref — ZERO hip tumors!) + gleaming gold shoulder trim!
        vest = build_flush_vest(torso_ref, P["charcoal"], z_lo=0.255, z_hi=0.440, open_front_cos=0.78, thickness=0.015)
        belly_objs.append(vest)
        for sgn in (1.0, -1.0):
            trim = make_torus(
                f"LionGoldTrim_{sgn}",
                (sgn * 0.210, -0.005, 0.330),
                major_r=0.070,
                minor_r=0.014,
                rot=(0.0, math.radians(82.0), 0.0),
                major_seg=16, minor_seg=6, mat=P["gold"],
            )
            belly_objs.append(trim)

        # Continuous horseshoe of smooth plump chocolate-brown lion-mane puffs framing cheeks, chin & back of head!
        mane_neck = [
            ( 0.000, -0.112, 0.655, 0.092),  # lush front lion beard merged cleanly into cheek puffs
            ( 0.092, -0.072, 0.668, 0.082),
            (-0.092, -0.072, 0.668, 0.082),
            ( 0.115,  0.025, 0.655, 0.082),
            (-0.115,  0.025, 0.655, 0.082),
            ( 0.000,  0.075, 0.648, 0.094),
        ]
        for k, (mx, my, mz, mr) in enumerate(mane_neck):
            neck_objs.append(make_ellipsoid(f"ManeNeck_{k}", (mx, my, mz), (mr, mr, mr * 1.02), segs=12, rings=8, mat=P["mane_brown"]))

        mane_head = [
            ( 0.145, -0.010, 0.725, 0.076),
            (-0.145, -0.010, 0.725, 0.076),
            ( 0.142,  0.035, 0.798, 0.076),
            (-0.142,  0.035, 0.798, 0.076),
            ( 0.095,  0.075, 0.855, 0.076),
            (-0.095,  0.075, 0.855, 0.076),
            ( 0.000,  0.088, 0.775, 0.105),
            ( 0.000,  0.045, 0.865, 0.102),
        ]
        for k, (mx, my, mz, mr) in enumerate(mane_head):
            head_objs.append(make_ellipsoid(f"ManeHead_{k}", (mx, my, mz), (mr, mr, mr), segs=12, rings=8, mat=P["mane_brown"]))

        c1 = make_ellipsoid("LionCrest1", (0.0, -0.045, 0.942), (0.048, 0.058, 0.064), segs=12, rings=8, mat=P["red"])
        c2 = make_ellipsoid("LionCrest2", (0.0,  0.022, 0.926), (0.038, 0.044, 0.048), segs=10, rings=8, mat=P["red"])
        goggles = build_goggles(head_ref, P["mane_brown"], P["brass"], P["lens_slate"], z_center=0.852, radius_x=0.16, lens_r=0.046, y_front=-0.172, tilt_deg=-16.0)
        head_objs.extend([c1, c2] + goggles)

        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.070, eye_y=-0.180, eye_z=0.770, eye_r=0.021,
            half_lid=False, brow_style="stern", brow_z_off=0.032,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wings": wings,
            "neck": neck_objs,
            "head": head_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.14),
            "wings": (0.0, 0.01, 0.312),
            "neck": (0.0, -0.036, 0.425),
            "head": (0.0, -0.042, 0.695),
            "jaw": (0.0, -0.168, 0.712),
            "eyeDots": (0.0, -0.180, 0.770),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    # ================================================================ 6 ENEMY & BOSS GEESE
    elif char_id.startswith("goose_enemy_") or char_id.startswith("goose_boss_"):
        is_boss = char_id.startswith("goose_boss_")
        is_emperor = (char_id == "goose_boss_emperor")
        bs = 1.06 if is_boss else 1.00
        ks = 1.35 if is_boss else 0.98

        belly_objs, torso_ref, wings, neck_objs, head_objs, head_ref, jaw_objs = build_goose_base(
            P["white"], P["orange"], P["orange_low"], P["tongue"],
            mat_knob=P["knob_red"], knob_scale=ks, body_scale=bs,
        )

        band_tails = []
        tail_piv = (0.0, 0.11, 0.81)

        if is_emperor:
            # Flush royal crimson shoulder mantle with gold neck rim, gold bottom trim & connected front clasp!
            mantle = build_flush_vest(torso_ref, P["crimson"], z_lo=0.325, z_hi=0.455, open_front_cos=0.86, thickness=0.020)
            trim_top = make_torus("MantleGoldTop", (0.0, -0.028, 0.454), major_r=0.148 * bs, minor_r=0.016, major_seg=22, minor_seg=6, mat=P["gold"])
            # Connected gold clasp bar bridging the two front lapels
            clasp_chain = make_capsule("MantleChain", (-0.095 * bs, -0.188 * bs, 0.408), (0.095 * bs, -0.188 * bs, 0.408), radius=0.013, segs=8, mat=P["gold"])
            clasp_l = make_ellipsoid("MantleBtnL", ( 0.095 * bs, -0.188 * bs, 0.408), (0.022, 0.016, 0.022), segs=10, rings=6, mat=P["gold"])
            clasp_r = make_ellipsoid("MantleBtnR", (-0.095 * bs, -0.188 * bs, 0.408), (0.022, 0.016, 0.022), segs=10, rings=6, mat=P["gold"])
            belly_objs.extend([mantle, trim_top, clasp_chain, clasp_l, clasp_r])

            crown_objs = build_boss_crown(P["gold"], P["gem_red"], P["obsidian"], loc=(0.0, -0.040, 0.875), prongs=5, scale=1.18)
            head_objs.extend(crown_objs)

            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.088 * bs, eye_y=-0.172 * bs, eye_z=0.766, eye_r=0.024,
                half_lid=True, brow_style="fierce", brow_z_off=0.032,
            )

        elif char_id == "goose_boss_red":
            belt_objs = build_waist_belt(torso_ref, P["iron"], P["gold"], z_center=0.220, height=0.048, buckle_style="hex")
            belly_objs.extend(belt_objs)
            crown_objs = build_boss_crown(P["gold"], P["gem_cyan"], P["gold"], loc=(0.0, -0.040, 0.875), prongs=3, scale=1.08)
            head_objs.extend(crown_objs)
            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.088 * bs, eye_y=-0.172 * bs, eye_z=0.766, eye_r=0.024,
                half_lid=True, brow_style="fierce", brow_z_off=0.032,
            )

        else:
            belt_objs = build_waist_belt(torso_ref, P["iron"], P["iron"], z_center=0.215, height=0.044, buckle_style="hollow")
            belly_objs.extend(belt_objs)

            if char_id == "goose_enemy_0":
                helm = build_military_helmet(P["cobalt"], P["sky_blue"], P["gold"], loc=(0.0, -0.042, 0.806), scale=0.78, tilt_deg=-8.0, solid_badge=False)
                head_objs.extend(helm)
            elif char_id == "goose_enemy_1":
                gog = build_goggles(head_ref, P["iron"], P["brass"], P["lens_amber"], z_center=0.850, radius_x=0.15, lens_r=0.044, y_front=-0.162, tilt_deg=-15.0)
                head_objs.extend(gog)
            elif char_id == "goose_enemy_2":
                b_head, band_tails, tail_piv = build_headband_and_tails(head_ref, P["cobalt"], z_center=0.832, radius_x=0.15, band_h=0.046)
                head_objs.extend(b_head)
            else:
                cap = build_officer_cap(P["navy"], P["visor_blk"], P["gold"], loc=(0.0, -0.042, 0.842), scale=0.80, tilt_deg=-8.0)
                head_objs.extend(cap)

            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.078, eye_y=-0.172, eye_z=0.766, eye_r=0.022,
                half_lid=(char_id in ("goose_enemy_0", "goose_enemy_3")),
                brow_style="fierce", brow_z_off=0.030,
            )

        bpy.data.objects.remove(torso_ref, do_unlink=True)
        bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wings": wings,
            "neck": neck_objs,
            "head": head_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        if band_tails:
            part_map["bandTail"] = band_tails
        pivots = {
            "belly": (0.0, 0.0, 0.14),
            "wings": (0.0, 0.01, 0.312),
            "neck": (0.0, -0.036, 0.425),
            "head": (0.0, -0.042, 0.695),
            "jaw": (0.0, -0.168, 0.712),
            "bandTail": tail_piv,
            "eyeDots": (0.0, -0.172 * bs, 0.766),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    raise ValueError(f"Unknown character id: {char_id}")


ALL_CHARACTER_IDS = [
    "duck_snowball",
    "duck_squeaky",
    "duck_mallard",
    "duck_chonker",
    "goose_white_boss",
    "goose_lion_king",
    "goose_enemy_0",
    "goose_enemy_1",
    "goose_enemy_2",
    "goose_enemy_3",
    "goose_boss_red",
    "goose_boss_emperor",
]
