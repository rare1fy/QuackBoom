"""
Build ALL 12 Escape-from-Duckov stylized soft-clay characters in Blender 5.2 (v3 Art-Director Polish):
  - 4 Hero Ducks:  duck_snowball, duck_squeaky, duck_mallard, duck_chonker
  - 2 Hero Geese:  goose_white_boss, goose_lion_king
  - 6 Enemy/Boss:  goose_enemy_0, goose_enemy_1, goose_enemy_2, goose_enemy_3,
                   goose_boss_red, goose_boss_emperor

v3 User-Feedback Precision Fixes:
  1. Ducks reshaped from overly-bloated 1:1 ball -> sleek Option B pear/bowling-pin silhouette
     (plump rounded lower belly r=0.232 tapering gracefully to a trimmer r=0.168 head column,
      compact low-slung curved wings, short stout orange webbed feet).
  2. ALL helmets, officer caps, hoods, goggles & crowns snugly fitted flush onto the skull dome
     (tight inner-radius match + lowered brim hugging right above eyebrows -> ZERO air gaps!).
  3. ALL 8 geese now feature ONE continuous, silky-smooth, zero-seam unified Neck + Head sculpt
     (smooth pear-flared neck base curving seamlessly into cheek fullness & round skull crown,
      zero ball-on-cylinder crease!).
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
    build_ao_bvh,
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


def build_webbed_feet(mat_orange, x_span=0.095, leg_h=0.090, foot_scale=0.92, y_off=0.0):
    feet = []
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        parts = []
        leg = make_cylinder(
            f"tmp_leg_{side}",
            (0.0, 0.008, leg_h * 0.56),
            radius=0.026 * foot_scale,
            depth=leg_h * 0.95,
            verts=12,
            mat=mat_orange,
        )
        parts.append(leg)

        fh = 0.021 * foot_scale
        heel = make_ellipsoid(f"tmp_heel_{side}", (0.0, 0.008, fh), (0.044 * foot_scale, 0.040 * foot_scale, fh), segs=10, rings=6)
        parts.append(heel)
        for idx, (tx, ty, rx, ry, yaw) in enumerate([
            (-0.042, -0.076, 0.025, 0.060,  24.0),
            ( 0.000, -0.094, 0.028, 0.070,   0.0),
            ( 0.042, -0.076, 0.025, 0.060, -24.0),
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
            (0.0, -0.046 * foot_scale, fh * 0.82),
            (0.056 * foot_scale, 0.046 * foot_scale, fh * 0.72),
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


# ---------------------------------------------------------------------------
# Sleek Option-B Pear / Bowling-Pin Duck Body (Trimmer waist, fuller dome filling helmet!)
# ---------------------------------------------------------------------------

def build_pear_duck_body(mat_body, fat_scale=1.0, mallard_mats=None):
    """
    Matches the user's approved Option B silhouette strictly:
      - Plump rounded pear belly at Z=0.13..0.28 (rx = 0.252 * fat_scale)
      - Graceful smooth inward pear taper up to a compact cute head column (rx = 0.178 at face Z=0.47)
      - Full upper skull dome (Z=0.52..0.642) so helmets/caps hug tightly right above eyebrows with ZERO gap!
    """
    fs = fat_scale
    # (z, y_center, rx, ry_front, ry_back)
    stations = [
        (0.068,  0.004, 0.068 * fs, 0.068 * fs, 0.068 * fs),
        (0.095,  0.004, 0.162 * fs, 0.155 * fs, 0.168 * fs),
        (0.145,  0.003, 0.228 * fs, 0.216 * fs, 0.236 * fs),
        (0.205,  0.002, 0.252 * fs, 0.236 * fs, 0.256 * fs),  # widest plump Option-B pear bottom!
        (0.270,  0.000, 0.242 * fs, 0.228 * fs, 0.242 * fs),
        (0.335, -0.004, 0.210 * fs, 0.198 * fs, 0.208 * fs),  # graceful pear taper
        (0.400, -0.008, 0.186 * fs, 0.178 * fs, 0.185 * fs),  # lower cheek / jaw
        (0.468, -0.010, 0.178 * fs, 0.172 * fs, 0.178 * fs),  # eye / face level
        (0.528, -0.010, 0.174 * fs, 0.170 * fs, 0.174 * fs),  # brow / helmet brim level (fills helmet 100%!)
        (0.582, -0.010, 0.154 * fs, 0.152 * fs, 0.154 * fs),  # upper skull dome
        (0.620, -0.010, 0.106 * fs, 0.105 * fs, 0.106 * fs),
        (0.642, -0.010, 0.048 * fs, 0.048 * fs, 0.048 * fs),
    ]
    torso = build_loft_z("tmp_pear_torso", stations, n_seg=24, mat=mat_body)
    sub = torso.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_all_modifiers(torso)

    torso_ref = torso.copy()
    torso_ref.data = torso.data.copy()
    torso_ref.name = "tmp_torso_ref"
    bpy.context.collection.objects.link(torso_ref)

    # Compact cute upturned duck tail at lower pear back
    tail_pts = [
        (0.0, 0.145 * fs, 0.178),
        (0.0, 0.220 * fs, 0.184),
        (0.0, 0.282 * fs, 0.210),
        (0.0, 0.320 * fs, 0.246),
        (0.0, 0.336 * fs, 0.272),
    ]
    tail_r = [0.122 * fs, 0.096 * fs, 0.064 * fs, 0.036 * fs, 0.014 * fs]
    tail = build_tube_along_points("tmp_duck_tail", tail_pts, tail_r, n_seg=12, mat=mat_body)

    if mallard_mats is not None:
        m_grn, m_wht, m_tan = mallard_mats
        lower_st = [s for s in stations if s[0] <= 0.375]
        lower_st.append((0.395, -0.007, 0.148 * fs, 0.142 * fs, 0.142 * fs))
        lower_t = build_loft_z("tmp_mal_lo", lower_st, n_seg=24, mat=m_tan)
        bpy.data.objects.remove(torso, do_unlink=True)
        body_lo = join_objects([lower_t, tail], "Mallard_Belly")
        voxel_remesh_smooth(body_lo, voxel_size=0.011, smooth_iters=8, smooth_factor=0.5, decimate_ratio=0.052)
        assign_mat(body_lo, m_tan)

        upper_st = [
            (0.345, -0.005, 0.178 * fs, 0.170 * fs, 0.174 * fs),
            (0.372, -0.006, 0.195 * fs, 0.186 * fs, 0.192 * fs),
            (0.400, -0.008, 0.186 * fs, 0.178 * fs, 0.185 * fs),
            (0.468, -0.010, 0.178 * fs, 0.172 * fs, 0.178 * fs),
            (0.528, -0.010, 0.174 * fs, 0.170 * fs, 0.174 * fs),
            (0.582, -0.010, 0.154 * fs, 0.152 * fs, 0.154 * fs),
            (0.620, -0.010, 0.106 * fs, 0.105 * fs, 0.106 * fs),
            (0.642, -0.010, 0.048 * fs, 0.048 * fs, 0.048 * fs),
        ]
        head_grn = build_loft_z("Mallard_GreenHead", upper_st, n_seg=22, mat=m_grn)
        set_smooth(head_grn)

        # Razor-sharp flush snow-white neck collar right at the pear taper (Z=0.352..0.390)
        bm_r = bmesh.new()
        n_seg = 24
        r_rings = []
        for z in (0.390, 0.371, 0.352):
            ring = []
            for s in range(n_seg):
                ang = 2.0 * math.pi * s / n_seg
                ring.append(bm_r.verts.new((0.30 * math.sin(ang), -0.30 * math.cos(ang), z)))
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
        sol.thickness = 0.009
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


def build_dumpling_wings(mat_wing, x_attach=0.205, z_attach=0.295, scale=0.88, scalloped=False):
    """
    Build independent Left (+X) and Right (-X) wings with deep-socketed rounded shoulder ball-joints
    embedded snugly inside the torso wall (`x_piv = x_attach - 0.032`) so wings NEVER detach from
    the body during jumping, flapping, backflipping, or weapon-aiming at any angle up to 85 deg!
    Returns (wing_L, wing_R, piv_L, piv_R).
    """
    x_piv = x_attach - 0.032
    y_piv = 0.008
    piv_l = ( x_piv, y_piv, z_attach)
    piv_r = (-x_piv, y_piv, z_attach)
    out = {}

    for side, sgn in (("L", 1.0), ("R", -1.0)):
        parts = []
        # Rounded shoulder ball-joint centered right on the pivot (embedded deep inside torso!)
        shoulder = make_ellipsoid(
            f"tmp_w_sh_{side}",
            (0.0, 0.0, 0.0),
            (0.056 * scale, 0.068 * scale, 0.064 * scale),
            segs=12, rings=8,
        )
        parts.append(shoulder)

        if scalloped:
            # Goose scalloped wing: smooth curved bridge from buried shoulder out to plump scalloped blade
            main = make_ellipsoid(
                f"tmp_w_main_{side}",
                (sgn * 0.036 * scale, 0.004, -0.062 * scale),
                (0.048 * scale, 0.094 * scale, 0.118 * scale),
                rot=(math.radians(-10.0), -sgn * math.radians(22.0), sgn * math.radians(5.0)),
                segs=12, rings=8,
            )
            f1 = make_ellipsoid(
                f"tmp_w_f1_{side}",
                (sgn * 0.044 * scale, 0.072 * scale, -0.015 * scale),
                (0.032 * scale, 0.054 * scale, 0.036 * scale),
                rot=(math.radians(15), -sgn * math.radians(16.0), 0.0),
                segs=8, rings=6,
            )
            f2 = make_ellipsoid(
                f"tmp_w_f2_{side}",
                (sgn * 0.048 * scale, 0.082 * scale, -0.066 * scale),
                (0.032 * scale, 0.058 * scale, 0.036 * scale),
                rot=(math.radians(4), -sgn * math.radians(18.0), 0.0),
                segs=8, rings=6,
            )
            f3 = make_ellipsoid(
                f"tmp_w_f3_{side}",
                (sgn * 0.044 * scale, 0.064 * scale, -0.114 * scale),
                (0.030 * scale, 0.050 * scale, 0.034 * scale),
                rot=(math.radians(-12), -sgn * math.radians(18.0), 0.0),
                segs=8, rings=6,
            )
            parts.extend([main, f1, f2, f3])
            w = join_objects(parts, f"Wing_{side}")
            voxel_remesh_smooth(w, voxel_size=0.010, smooth_iters=9, smooth_factor=0.5, decimate_ratio=0.085)
        else:
            # Cute curved pear-hugging duck wing seamlessly fused onto deep rounded shoulder joint!
            blade = make_ellipsoid(
                f"tmp_w_blade_{side}",
                (sgn * 0.036 * scale, 0.004, -0.056 * scale),
                (0.046 * scale, 0.088 * scale, 0.118 * scale),
                rot=(math.radians(-12.0), -sgn * math.radians(22.0), sgn * math.radians(6.0)),
                segs=14, rings=10,
            )
            for v in blade.data.vertices:
                if v.co.z < -0.05 * scale:
                    t = min(1.0, abs(v.co.z + 0.05 * scale) / (0.12 * scale))
                    v.co.y *= (1.0 - 0.16 * t)
            blade.data.update()
            parts.append(blade)
            w = join_objects(parts, f"Wing_{side}")
            voxel_remesh_smooth(w, voxel_size=0.010, smooth_iters=9, smooth_factor=0.5, decimate_ratio=0.095)

        w.location = (sgn * x_piv, y_piv, z_attach)
        apply_transform(w, loc=True, rot=True, scale=True)
        set_smooth(w)
        assign_mat(w, mat_wing)
        out[side] = w

    return out["L"], out["R"], piv_l, piv_r


def build_duck_bill(mat_top, mat_bot, mat_tongue, y_root=-0.158, z_mid=0.456, width_scale=0.88, open_mouth=False):
    ws = width_scale
    bm = bmesh.new()
    stations_u = [
        (y_root + 0.022, z_mid + 0.021, 0.070 * ws, 0.034, 0.017, 0.000, 0.000),
        (y_root - 0.016, z_mid + 0.015, 0.102 * ws, 0.028, 0.018, 0.008, 0.006),
        (y_root - 0.058, z_mid + 0.007, 0.124 * ws, 0.022, 0.017, 0.015, 0.010),
        (y_root - 0.098, z_mid + 0.007, 0.114 * ws, 0.016, 0.014, 0.016, 0.008),
        (y_root - 0.124, z_mid + 0.017, 0.068 * ws, 0.011, 0.010, 0.010, 0.003),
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

    c0 = bm.verts.new((0.0, y_root + 0.028, z_mid + 0.021))
    c1 = bm.verts.new((0.0, y_root - 0.136, z_mid + 0.023))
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

    jaw_drop = -0.019 if open_mouth else 0.0
    bm2 = bmesh.new()
    stations_l = [
        (y_root + 0.018, z_mid - 0.010,                   0.066 * ws, 0.013, 0.017, 0.000),
        (y_root - 0.022, z_mid - 0.016 + jaw_drop * 0.35, 0.092 * ws, 0.013, 0.018, 0.008),
        (y_root - 0.064, z_mid - 0.018 + jaw_drop * 0.70, 0.102 * ws, 0.012, 0.017, 0.014),
        (y_root - 0.096, z_mid - 0.010 + jaw_drop * 0.95, 0.076 * ws, 0.010, 0.013, 0.012),
        (y_root - 0.112, z_mid + 0.000 + jaw_drop,        0.042 * ws, 0.008, 0.009, 0.006),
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

    c20 = bm2.verts.new((0.0, y_root + 0.022, z_mid - 0.010))
    c21 = bm2.verts.new((0.0, y_root - 0.120, z_mid + 0.004 + jaw_drop))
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
        (0.0, y_root - 0.042, z_mid - 0.008 + jaw_drop * 0.45),
        (0.044 * ws, 0.034, 0.011),
        segs=8, rings=6, mat=mat_tongue,
    )
    return obj_u, [obj_l, tongue]


def build_minimal_eyes_and_brows(
    mat_eye, mat_brow, eye_x=0.068, eye_y=-0.165, eye_z=0.518, eye_r=0.020,
    half_lid=False, brow_style="cocky", brow_z_off=0.030, brow_scale=1.0,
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
            eye.location = (sgn * eye_x, eye_y, eye_z + eye_r * 0.14)
            eye.rotation_euler = (0.0, 0.0, -sgn * math.radians(22.0))
            apply_transform(eye, loc=True, rot=True, scale=True)
            set_smooth(eye)
            assign_mat(eye, mat_eye)
            eye_objs.append(eye)
        else:
            eye = make_ellipsoid(
                f"Eye_{side}",
                (sgn * eye_x, eye_y, eye_z),
                (eye_r, eye_r * 0.65, eye_r * 1.08),
                rot=(0.0, 0.0, -sgn * math.radians(22.0)),
                segs=12, rings=8, mat=mat_eye,
            )
            eye_objs.append(eye)

    brows = {}
    pivs = {}
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        bw = eye_r * 2.55 * brow_scale
        bh = eye_r * 0.54
        bd = eye_r * 0.56
        dz = brow_z_off
        tilt_y = 0.0

        if brow_style == "deadpan":
            bw = eye_r * 2.70 * brow_scale
            bh = eye_r * 0.48
            dz = brow_z_off * 0.78
        elif brow_style == "cocky":
            if sgn > 0:
                dz = brow_z_off * 1.15
                tilt_y = math.radians(14.0)
            else:
                dz = brow_z_off * 0.85
                tilt_y = math.radians(-4.0)
        elif brow_style == "fierce":
            bw = eye_r * 2.80 * brow_scale
            bh = eye_r * 0.58
            dz = brow_z_off * 0.90
            tilt_y = -sgn * math.radians(25.0)
        elif brow_style == "excited":
            bw = eye_r * 2.30
            bh = eye_r * 0.48
            dz = brow_z_off * 1.20
            tilt_y = sgn * math.radians(14.0)
        elif brow_style == "stern":
            bw = eye_r * 2.85
            bh = eye_r * 0.60
            dz = brow_z_off * 0.84
            tilt_y = -sgn * math.radians(16.0)

        piv = (sgn * eye_x, eye_y - eye_r * 0.22, eye_z + dz)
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
# Snug-Fit Headgear (ZERO Air Gaps — Inner Shell Hugs Skull Dome Tightly!)
# ---------------------------------------------------------------------------

def build_snug_military_helmet(mat_shell, mat_band, mat_buckle, loc, head_r=0.165, tilt_deg=-9.0, solid_badge=True):
    """
    M1 tactical helmet sized DIRECTLY to `head_r` so the inner dome & brim sit
    100% flush against the duck/goose skull with ZERO floating gap!
    """
    r = head_r + 0.005  # snug 5mm skin clearance!
    bm = bmesh.new()
    # Profile ratios relative to snug head_r: hugs skull tightly, subtle lip flare at very edge
    profile = [
        (0.001, 1.10),
        (0.32,  1.07),
        (0.64,  0.96),
        (0.88,  0.77),
        (0.99,  0.52),
        (1.03,  0.25),
        (1.06,  0.04),
        (1.14, -0.10),   # crisp M1 rolled rim dipping softly over ears & nape like Option B!
    ]
    n_seg = 24
    rings = []
    for p_i, (rmul, zmul) in enumerate(profile):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            x = r * rmul * math.sin(ang)
            y = -r * rmul * math.cos(ang) * 1.03
            z = r * zmul
            if p_i >= 5:
                t_rim = (p_i - 4) / (len(profile) - 5)
                ff = math.cos(ang)  # +1 front, -1 back
                # Gentle front arch clearing eyebrows cleanly, dipping lower over ears & nape!
                z += t_rim * r * (0.14 * max(0.0, ff) - 0.10 * max(0.0, -ff))
                y -= t_rim * r * 0.08 * max(0.0, ff)
            ring.append(bm.verts.new((x, y, z)))
        rings.append(ring)

    for r_i in range(len(rings) - 1):
        r0, r1 = rings[r_i], rings[r_i + 1]
        for s in range(n_seg):
            ns = (s + 1) % n_seg
            bm.faces.new((r0[s], r0[ns], r1[ns], r1[s]))
    crown = bm.verts.new((0.0, 0.0, r * 1.13))
    for s in range(n_seg):
        ns = (s + 1) % n_seg
        bm.faces.new((rings[0][ns], rings[0][s], crown))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mh = bpy.data.meshes.new("Helmet_Mesh")
    bm.to_mesh(mh)
    bm.free()
    helmet = bpy.data.objects.new("Helmet", mh)
    bpy.context.collection.objects.link(helmet)

    # Solidify OUTWARD (offset = +1.0) so inner wall stays flush on head_r!
    sol = helmet.modifiers.new("Solidify", 'SOLIDIFY')
    sol.thickness = max(0.012, r * 0.095)
    sol.offset = 1.0
    sol.use_rim = True
    apply_all_modifiers(helmet)

    hloc = Vector(loc)
    hrot = Euler((math.radians(tilt_deg), 0.0, 0.0), 'XYZ')
    helmet.location = hloc
    helmet.rotation_euler = hrot
    apply_transform(helmet, loc=True, rot=True, scale=True)
    set_smooth(helmet)
    assign_mat(helmet, mat_shell)

    # Flush red/blue band Shrinkwrapped tightly around lower helmet dome
    bm_b = bmesh.new()
    b_rings = []
    for rmul, zmul in [(1.14, 0.44), (1.16, 0.31), (1.18, 0.19)]:
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm_b.verts.new((r * rmul * math.sin(ang), -r * rmul * math.cos(ang) * 1.035, r * zmul)))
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
    sw.offset = 0.002
    sol_b = band.modifiers.new("Solidify", 'SOLIDIFY')
    sol_b.thickness = max(0.010, r * 0.070)
    sol_b.offset = 1.0
    apply_all_modifiers(band)
    set_smooth(band)
    assign_mat(band, mat_band)

    fb_verts = [v.co for v in band.data.vertices if abs(v.co.x) < r * 0.20]
    fy = min(v.y for v in fb_verts)
    fz = sum(v.z for v in fb_verts if v.y < fy + r * 0.14) / max(1, sum(1 for v in fb_verts if v.y < fy + r * 0.14))

    sc = r / 0.17
    if solid_badge:
        badge = make_rounded_box(
            "HelmetBadge",
            (0.0, fy - 0.003 * sc, fz),
            (0.068 * sc, 0.022 * sc, 0.056 * sc),
            rot=(math.radians(4.0), 0.0, 0.0),
            bevel=0.008 * sc,
            segs=2,
            mat=mat_buckle,
        )
    else:
        badge = build_rounded_buckle(
            "HelmetBadge",
            width=0.074 * sc,
            height=0.058 * sc,
            bar=0.013 * sc,
            depth=0.018 * sc,
            mat=mat_buckle,
        )
        badge.location = (0.0, fy - 0.003 * sc, fz)
        badge.rotation_euler = (math.radians(4.0), 0.0, 0.0)
        apply_transform(badge, loc=True, rot=True, scale=True)

    return [helmet, band, badge]


def build_snug_officer_cap(mat_top, mat_visor, mat_gold, loc, head_r=0.165, tilt_deg=-6.0):
    """Naval officer peaked cap sized directly to `head_r` so cap band hugs skull tightly (ZERO gap!)."""
    objs = []
    r = head_r + 0.004
    sc = r / 0.168
    stations = [
        (0.000,  0.000, r * 1.00, r * 1.03, r * 1.03),
        (0.042 * sc, 0.000, r * 1.04, r * 1.07, r * 1.06),
        (0.105 * sc, 0.004 * sc, r * 1.24, r * 1.26, r * 1.24),
        (0.155 * sc, 0.006 * sc, r * 1.18, r * 1.22, r * 1.18),
        (0.180 * sc, 0.004 * sc, r * 0.82, r * 0.84, r * 0.82),
        (0.190 * sc, 0.002 * sc, r * 0.36, r * 0.36, r * 0.36),
    ]
    crown = build_loft_z("CapCrown", stations, n_seg=22, mat=mat_top)
    objs.append(crown)

    band = make_cylinder("CapBand", (0.0, 0.0, 0.028 * sc), radius=r * 1.05, depth=0.050 * sc, verts=22, bevel=0.005 * sc, mat=mat_visor)
    cord = make_torus("CapGoldCord", (0.0, -0.004 * sc, 0.046 * sc), major_r=r * 1.06, minor_r=0.013 * sc, major_seg=22, minor_seg=6, mat=mat_gold)
    objs.extend([band, cord])

    visor = make_ellipsoid(
        "CapVisor",
        (0.0, -r * 0.88, 0.012 * sc),
        (r * 0.96, r * 0.65, 0.020 * sc),
        rot=(math.radians(14.0), 0.0, 0.0),
        segs=16, rings=8, mat=mat_visor,
    )
    objs.append(visor)

    star = make_cylinder(
        "CapStar",
        (0.0, -r * 1.22, 0.118 * sc),
        radius=0.038 * sc,
        depth=0.020 * sc,
        rot=(math.radians(82.0), 0.0, 0.0),
        verts=5,
        bevel=0.004 * sc,
        mat=mat_gold,
    )
    wing_l = make_rounded_box(
        "CapWingL",
        (0.050 * sc, -r * 1.18, 0.119 * sc),
        (0.058 * sc, 0.016 * sc, 0.022 * sc),
        rot=(0.0, math.radians(-18.0), math.radians(-14.0)),
        bevel=0.004 * sc,
        segs=2,
        mat=mat_gold,
    )
    wing_r = make_rounded_box(
        "CapWingR",
        (-0.050 * sc, -r * 1.18, 0.119 * sc),
        (0.058 * sc, 0.016 * sc, 0.022 * sc),
        rot=(0.0, math.radians(18.0), math.radians(14.0)),
        bevel=0.004 * sc,
        segs=2,
        mat=mat_gold,
    )
    objs.extend([star, wing_l, wing_r])

    mat_t = Matrix.Translation(Vector(loc)) @ Euler((math.radians(tilt_deg), 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
    for o in objs:
        o.matrix_world = mat_t @ o.matrix_world
        apply_transform(o, loc=True, rot=True, scale=True)
    return objs


def build_waist_belt(torso_ref, mat_belt, mat_buckle, z_center=0.205, height=0.042, buckle_style="hollow"):
    bm = bmesh.new()
    n_seg = 26
    b_rings = []
    for z in (z_center + height * 0.5, z_center, z_center - height * 0.5):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new((0.30 * math.sin(ang), -0.30 * math.cos(ang), z)))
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
    sol.thickness = 0.014
    sol.offset = 1.0
    apply_all_modifiers(belt)
    set_smooth(belt)
    assign_mat(belt, mat_belt)

    front_y = min(v.co.y for v in belt.data.vertices if abs(v.co.x) < 0.045)
    if buckle_style == "hex":
        bk = make_cylinder(
            "BeltBuckle",
            (0.0, front_y - 0.006, z_center),
            radius=0.046,
            depth=0.022,
            rot=(math.radians(90.0), 0.0, 0.0),
            verts=6,
            bevel=0.006,
            mat=mat_buckle,
        )
    elif buckle_style == "solid":
        bk = make_rounded_box(
            "BeltBuckle",
            (0.0, front_y - 0.004, z_center),
            (0.064, 0.020, 0.052),
            bevel=0.008,
            segs=2,
            mat=mat_buckle,
        )
    else:
        bk = build_rounded_buckle("BeltBuckle", width=0.068, height=0.056, bar=0.012, depth=0.016, mat=mat_buckle)
        bk.location = (0.0, front_y - 0.003, z_center)
        apply_transform(bk, loc=True, rot=True, scale=True)

    return [belt, bk]


def build_goggles(head_ref, mat_strap, mat_rim, mat_lens, z_center=0.600, radius_x=0.17, lens_r=0.048, y_front=-0.160, tilt_deg=-14.0):
    objs = []
    bm = bmesh.new()
    n_seg = 24
    s_rings = []
    for dz in (0.018, 0.0, -0.018):
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            x = (radius_x + 0.06) * math.sin(ang)
            y = -(radius_x + 0.06) * math.cos(ang)
            z = z_center + dz - math.cos(ang) * math.sin(math.radians(tilt_deg)) * radius_x * 0.45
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
    sol.thickness = 0.012
    sol.offset = 1.0
    apply_all_modifiers(strap)
    set_smooth(strap)
    assign_mat(strap, mat_strap)
    objs.append(strap)

    span = lens_r * 1.24
    for side, sgn in (("L", 1.0), ("R", -1.0)):
        gx = sgn * span
        gy = y_front + 0.014
        gz = z_center + 0.010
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
            depth=0.024,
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
        (0.0, y_front + 0.004, z_center + 0.010),
        (span * 0.72, 0.024, 0.022),
        bevel=0.005,
        segs=2,
        mat=mat_strap,
    )
    objs.append(bridge)
    return objs


def build_headband_and_tails(head_ref, mat_band, z_center=0.580, radius_x=0.17, band_h=0.052):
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
    sol.thickness = 0.014
    sol.offset = 1.0
    apply_all_modifiers(band)
    set_smooth(band)
    assign_mat(band, mat_band)

    actual_back_y = max(v.co.y for v in band.data.vertices if abs(v.co.x) < 0.045)
    knot = make_ellipsoid("BandKnot", (0.0, actual_back_y + 0.004, z_center), (0.032, 0.028, 0.030), segs=10, rings=8, mat=mat_band)

    t1_pts = [
        (0.0, actual_back_y + 0.006, z_center + 0.004),
        (0.040, actual_back_y + 0.068, z_center + 0.030),
        (0.078, actual_back_y + 0.132, z_center + 0.024),
        (0.106, actual_back_y + 0.188, z_center + 0.044),
    ]
    t2_pts = [
        (0.0, actual_back_y + 0.006, z_center - 0.005),
        (-0.038, actual_back_y + 0.064, z_center - 0.038),
        (-0.068, actual_back_y + 0.122, z_center - 0.076),
        (-0.088, actual_back_y + 0.170, z_center - 0.070),
    ]
    tail1 = build_tube_along_points("BandTail1", t1_pts, [0.020, 0.022, 0.020, 0.011], n_seg=8, mat=mat_band)
    tail2 = build_tube_along_points("BandTail2", t2_pts, [0.018, 0.020, 0.018, 0.010], n_seg=8, mat=mat_band)

    return [band, knot], [tail1, tail2], (0.0, actual_back_y + 0.004, z_center)


def build_boss_crown(mat_gold, mat_gem, mat_base, loc, prongs=3, scale=1.0):
    objs = []
    base = make_cylinder(
        "CrownBase",
        (0.0, 0.0, 0.028 * scale),
        radius=0.102 * scale,
        depth=0.062 * scale,
        verts=20,
        bevel=0.008 * scale,
        mat=mat_base,
    )
    objs.append(base)
    if mat_base != mat_gold:
        rim_lo = make_torus("CrownRimLo", (0.0, 0.0, 0.005 * scale), major_r=0.104 * scale, minor_r=0.013 * scale, major_seg=20, minor_seg=6, mat=mat_gold)
        objs.append(rim_lo)

    wall = make_cone(
        "CrownWall",
        (0.0, 0.0, 0.078 * scale),
        r1=0.098 * scale,
        r2=0.118 * scale,
        depth=0.078 * scale,
        verts=20,
        bevel=0.005 * scale,
        mat=mat_gold,
    )
    objs.append(wall)

    for k in range(prongs):
        ang = 2.0 * math.pi * k / prongs
        is_front = (k == 0)
        ph = (0.110 if is_front else 0.084) * scale
        px = 0.108 * math.sin(ang) * scale
        py = -0.108 * math.cos(ang) * scale
        spike = make_cone(
            f"CrownProng_{k}",
            (px, py, (0.090 + ph * 0.42) * scale),
            r1=0.034 * scale,
            r2=0.010 * scale,
            depth=ph,
            rot=(math.cos(ang) * math.radians(-12), math.sin(ang) * math.radians(12), 0.0),
            verts=8,
            mat=mat_gold,
        )
        pearl = make_ellipsoid(
            f"CrownPearl_{k}",
            (px * 1.12, py * 1.12, (0.090 + ph * 0.90) * scale),
            (0.021 * scale, 0.021 * scale, 0.021 * scale),
            segs=8, rings=6, mat=mat_gold,
        )
        objs.extend([spike, pearl])

    gem = make_ellipsoid(
        "CrownGem",
        (0.0, -0.108 * scale, 0.052 * scale),
        (0.024 * scale, 0.017 * scale, 0.034 * scale),
        segs=8, rings=6, mat=mat_gem,
    )
    objs.append(gem)

    mat_t = Matrix.Translation(Vector(loc)) @ Euler((math.radians(-6.0), 0.0, 0.0), 'XYZ').to_matrix().to_4x4()
    for o in objs:
        o.matrix_world = mat_t @ o.matrix_world
        apply_transform(o, loc=True, rot=True, scale=True)
    return objs


def build_flush_vest(torso_ref, mat_vest, z_lo=0.285, z_hi=0.455, open_front_cos=None, thickness=0.015):
    bm = bmesh.new()
    n_seg = 26
    v_rings = []
    steps = 5
    for k in range(steps):
        z = z_hi - (z_hi - z_lo) * (k / (steps - 1))
        ring = []
        for s in range(n_seg):
            ang = 2.0 * math.pi * s / n_seg
            ring.append(bm.verts.new((0.32 * math.sin(ang), -0.32 * math.cos(ang), z)))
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
# 100% SEAMLESS Goose Anatomy (Unified Continuous Neck+Head Sculpt — ZERO Seam!)
# ---------------------------------------------------------------------------

def build_seamless_goose_base(mat_body, mat_orange, mat_orange_lo, mat_tongue, mat_knob=None, knob_scale=1.0, body_scale=1.0):
    """
    100% UNIFIED SEAMLESS Goose Body (Belly + Tail + Chest + Neck + Head = ONE SINGLE Watertight Mesh!):
      - Literally ZERO seam between tail & belly, ZERO seam between chest & neck, ZERO seam between neck & head!
      - Smooth continuous loft from plump boat-belly (Z=0.08..0.34) organically flaring into the long goose neck
        (Z=0.40..0.64) and smoothly rounding into plump cheeks & skull dome (Z=0.70..0.904), fused with upturned tail
        via Voxel Remesh + 12-pass Laplacian Smooth.
      - `head` bone carries bill, eyes, brows, knob & headgear pivoted right at skull center (0, -0.044, 0.778),
        identical to how the 4 seamless pear ducks work!
    """
    bs = body_scale
    # Single continuous Loft from bottom belly all the way to top of goose skull!
    # (z, y_center, rx, ry_front, ry_back)
    full_stations = [
        (0.082,  0.016, 0.068 * bs, 0.068 * bs, 0.072 * bs),
        (0.115,  0.016, 0.168 * bs, 0.160 * bs, 0.178 * bs),
        (0.180,  0.012, 0.232 * bs, 0.218 * bs, 0.254 * bs),
        (0.255,  0.008, 0.244 * bs, 0.228 * bs, 0.262 * bs),  # widest plump boat-belly
        (0.325,  0.000, 0.220 * bs, 0.204 * bs, 0.228 * bs),  # upper plump chest
        (0.385, -0.012, 0.176 * bs, 0.166 * bs, 0.176 * bs),  # smooth organic chest-to-neck fillet!
        (0.440, -0.024, 0.136 * bs, 0.132 * bs, 0.134 * bs),  # seamless lower neck flare (ZERO crease!)
        (0.500, -0.034, 0.116 * bs, 0.114 * bs, 0.114 * bs),  # sleek lower-mid neck
        (0.565, -0.039, 0.112 * bs, 0.112 * bs, 0.112 * bs),  # mid neck
        (0.628, -0.041, 0.115 * bs, 0.115 * bs, 0.115 * bs),  # upper neck gently thickening
        (0.688, -0.043, 0.127 * bs, 0.129 * bs, 0.127 * bs),  # seamless jaw/cheek transition
        (0.745, -0.044, 0.138 * bs, 0.140 * bs, 0.138 * bs),  # plump cheeks
        (0.800, -0.044, 0.138 * bs, 0.140 * bs, 0.138 * bs),  # eye / forehead level (fills helmets 100%!)
        (0.850, -0.044, 0.122 * bs, 0.124 * bs, 0.122 * bs),  # upper skull dome
        (0.884, -0.044, 0.084 * bs, 0.086 * bs, 0.084 * bs),
        (0.904, -0.044, 0.036 * bs, 0.036 * bs, 0.036 * bs),
    ]
    unified_loft = build_loft_z("tmp_g_full", full_stations, n_seg=24, mat=mat_body)
    sub = unified_loft.modifiers.new("Subsurf", 'SUBSURF')
    sub.levels = 1
    sub.render_levels = 1
    apply_all_modifiers(unified_loft)

    # Keep clean high-res reference mesh for Shrinkwrapping vests, belts, goggles & headbands!
    body_ref = unified_loft.copy()
    body_ref.data = unified_loft.data.copy()
    body_ref.name = "tmp_g_body_ref"
    bpy.context.collection.objects.link(body_ref)

    tail_pts = [
        (0.0, 0.145 * bs, 0.215),
        (0.0, 0.224 * bs, 0.232),
        (0.0, 0.288 * bs, 0.278),
        (0.0, 0.324 * bs, 0.332),
        (0.0, 0.334 * bs, 0.372),
    ]
    tail = build_tube_along_points("tmp_g_tail", tail_pts, [0.128 * bs, 0.102 * bs, 0.070 * bs, 0.040 * bs, 0.017 * bs], n_seg=12, mat=mat_body)

    # Fuse Belly + Tail + Neck + Head into ONE single watertight clay sculpture (ZERO seams anywhere!)
    body = join_objects([unified_loft, tail], "Goose_UnifiedBody")
    voxel_remesh_smooth(body, voxel_size=0.011, smooth_iters=12, smooth_factor=0.5, decimate_ratio=0.048)
    assign_mat(body, mat_body)

    feet = build_webbed_feet(mat_orange, x_span=0.098 * bs, leg_h=0.098, foot_scale=0.94)
    wing_l, wing_r, piv_wl, piv_wr = build_dumpling_wings(mat_body, x_attach=0.220 * bs, z_attach=0.308, scale=1.02 * bs, scalloped=True)

    bill_u, jaw_objs = build_duck_bill(
        mat_orange, mat_orange_lo, mat_tongue,
        y_root=-0.160 * bs, z_mid=0.730, width_scale=0.82 * bs, open_mouth=False,
    )

    head_objs = [bill_u]
    if mat_knob is not None:
        ks = knob_scale * bs
        knob = make_ellipsoid(
            "Goose_Knob",
            (0.0, -0.168 * bs - 0.014 * ks, 0.792 + 0.010 * ks),
            (0.046 * ks, 0.046 * ks, 0.044 * ks),
            segs=14, rings=10, mat=mat_knob,
        )
        head_objs.append(knob)

    return [body] + feet, body_ref, (wing_l, wing_r, piv_wl, piv_wr), head_objs, body_ref, jaw_objs


# ---------------------------------------------------------------------------
# Pack & Build All 12 Characters
# ---------------------------------------------------------------------------

def pack_character(part_map, pivots, scale=1.0):
    """Extract bone parts into DKV2 dict with full cross-part 48-ray BVH AO baking + ground occlusion!"""
    out = {}
    merged_map = dict(part_map)
    if merged_map.get("eyeDots") and merged_map.get("head"):
        merged_map["head"] = list(merged_map["head"]) + list(merged_map["eyeDots"])
        del merged_map["eyeDots"]
    # Build unified BVH across ALL visible character parts (body + helmet + bill + wings + jaw + accessories)
    # so helmet brim casts real soft AO onto forehead, bill casts AO onto cheeks, wings onto belly, feet onto ground!
    all_occ_objs = []
    for pname, objs in merged_map.items():
        if pname in ("browL", "browR"):
            continue
        if objs:
            all_occ_objs.extend(objs)
    ao_bvh = build_ao_bvh(all_occ_objs)
    for pname, objs in merged_map.items():
        if not objs:
            continue
        piv = pivots.get(pname, (0.0, 0.0, 0.0))
        data = extract_part_geometry(
            objs,
            pivot_bl=piv,
            scale=scale,
            ao_bvh=None if pname in ("browL", "browR") else ao_bvh,
            ao_ground_z=0.0 if pname in ("belly", "wings", "wingL", "wingR") else None,
            ao_dist=0.22,
        )
        if data is not None:
            out[pname] = data
    return out


def build_character_by_id(char_id):
    P = get_palette()

    # ================================================================ 4 HERO DUCKS (Exact Option B Pear!)
    if char_id == "duck_snowball":
        body, torso_ref = build_pear_duck_body(P["white"], fat_scale=1.00)
        feet = build_webbed_feet(P["orange"], x_span=0.100, leg_h=0.086)
        belt_objs = build_waist_belt(torso_ref, P["olive"], P["gold"], z_center=0.190, height=0.042, buckle_style="hollow")
        wing_l, wing_r, piv_wl, piv_wr = build_dumpling_wings(P["white"], x_attach=0.220, z_attach=0.280, scale=0.92)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.168, z_mid=0.432, width_scale=0.90)
        # SNUG M1 helmet seated low right above the eyebrows, hugging the r=0.174 forehead dome — ZERO air gap!
        helmet_objs = build_snug_military_helmet(P["olive"], P["red"], P["gold"], loc=(0.0, -0.010, 0.520), head_r=0.173, tilt_deg=-7.0, solid_badge=True)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.068, eye_y=-0.174, eye_z=0.486, eye_r=0.020,
            half_lid=True, brow_style="deadpan", brow_z_off=0.026,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + belt_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": [bill_u] + helmet_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.01, 0.445),
            "jaw": (0.0, -0.166, 0.422),
            "eyeDots": (0.0, -0.174, 0.486),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_squeaky":
        body, torso_ref = build_pear_duck_body(P["yellow"], fat_scale=1.00)
        feet = build_webbed_feet(P["orange"], x_span=0.100, leg_h=0.086)
        belt_objs = build_waist_belt(torso_ref, P["leather"], P["gold"], z_center=0.188, height=0.038, buckle_style="solid")
        wing_l, wing_r, piv_wl, piv_wr = build_dumpling_wings(P["yellow"], x_attach=0.220, z_attach=0.280, scale=0.92)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.168, z_mid=0.432, width_scale=0.88, open_mouth=True)
        goggle_objs = build_goggles(torso_ref, P["leather"], P["brass"], P["lens_cyan"], z_center=0.546, radius_x=0.175, lens_r=0.048, y_front=-0.170, tilt_deg=-15.0)
        tuft1 = make_ellipsoid("Tuft1", (-0.010, -0.010, 0.666), (0.022, 0.020, 0.040), rot=(math.radians(-10), math.radians(15), 0), segs=10, rings=8, mat=P["yellow"])
        tuft2 = make_ellipsoid("Tuft2", ( 0.020,  0.004, 0.654), (0.018, 0.016, 0.030), rot=(math.radians(8), math.radians(-22), 0), segs=10, rings=8, mat=P["yellow"])
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.068, eye_y=-0.174, eye_z=0.488, eye_r=0.020,
            half_lid=False, brow_style="excited", brow_z_off=0.030,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + belt_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": [bill_u, tuft1, tuft2] + goggle_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.01, 0.445),
            "jaw": (0.0, -0.166, 0.422),
            "eyeDots": (0.0, -0.174, 0.488),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_mallard":
        body, torso_ref = build_pear_duck_body(
            P["mallard_tan"], fat_scale=1.00,
            mallard_mats=(P["mallard_grn"], P["white"], P["mallard_tan"]),
        )
        feet = build_webbed_feet(P["orange"], x_span=0.100, leg_h=0.086)
        wing_l, wing_r, piv_wl, piv_wr = build_dumpling_wings(P["mallard_tan"], x_attach=0.220, z_attach=0.280, scale=0.92)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.168, z_mid=0.432, width_scale=0.90)

        # Diagonal leather bandolier across pear belly + 2 shotgun shells
        bm_s = bmesh.new()
        n_seg = 28
        s_rings = []
        for dz in (0.020, 0.0, -0.020):
            ring = []
            for s in range(n_seg):
                ang = 2.0 * math.pi * s / n_seg
                x = 0.32 * math.sin(ang)
                y = -0.32 * math.cos(ang)
                z = 0.244 + 0.078 * math.sin(ang) + dz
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
        sol.thickness = 0.015
        sol.offset = 1.0
        apply_all_modifiers(bandolier)
        set_smooth(bandolier)
        assign_mat(bandolier, P["leather"])

        shells = []
        for idx, (sx, sz) in enumerate([(0.022, 0.258), (0.060, 0.270)]):
            sh_rot = (math.radians(10.0), math.radians(-22.0), math.radians(-12.0))
            sh_red = make_cylinder(f"ShellRed_{idx}", (sx, -0.240, sz), radius=0.016, depth=0.058, rot=sh_rot, verts=10, bevel=0.003, mat=P["red"])
            sh_cap = make_cylinder(f"ShellCap_{idx}", (sx - 0.008, -0.242, sz + 0.026), radius=0.0175, depth=0.020, rot=sh_rot, verts=10, bevel=0.002, mat=P["gold"])
            shells.extend([sh_red, sh_cap])

        band_head, band_tails, tail_piv = build_headband_and_tails(torso_ref, P["red"], z_center=0.538, radius_x=0.178, band_h=0.050)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.068, eye_y=-0.174, eye_z=0.486, eye_r=0.020,
            half_lid=False, brow_style="fierce", brow_z_off=0.030,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + [bandolier] + shells,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": [bill_u] + band_head,
            "jaw": jaw_objs,
            "bandTail": band_tails,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.01, 0.445),
            "jaw": (0.0, -0.166, 0.422),
            "bandTail": tail_piv,
            "eyeDots": (0.0, -0.174, 0.486),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "duck_chonker":
        body, torso_ref = build_pear_duck_body(P["cream"], fat_scale=1.04)
        feet = build_webbed_feet(P["orange"], x_span=0.104, leg_h=0.084)
        wing_l, wing_r, piv_wl, piv_wr = build_dumpling_wings(P["cream"], x_attach=0.230, z_attach=0.278, scale=0.94)
        bill_u, jaw_objs = build_duck_bill(P["orange"], P["orange_low"], P["tongue"], y_root=-0.176, z_mid=0.430, width_scale=0.92)

        # Clean full-wrap navy officer tunic collar + gold epaulettes + brass chest buttons (no floating side patches!)
        collar_objs = [build_flush_vest(torso_ref, P["navy"], z_lo=0.295, z_hi=0.365, open_front_cos=None, thickness=0.016)]
        for sgn in (1.0, -1.0):
            ep = make_rounded_box(
                f"Epaulette_{sgn}",
                (sgn * 0.214, -0.022, 0.356),
                (0.076, 0.060, 0.022),
                rot=(0.0, sgn * math.radians(24.0), 0.0),
                bevel=0.007,
                segs=2,
                mat=P["gold"],
            )
            btn = make_ellipsoid(
                f"ChestBtn_{sgn}",
                (sgn * 0.036, -0.222, 0.330),
                (0.016, 0.012, 0.016),
                segs=10, rings=6, mat=P["gold"],
            )
            collar_objs.extend([ep, btn])

        # SNUG naval officer cap sitting right above eyebrows — ZERO floating gap!
        cap_objs = build_snug_officer_cap(P["crimson"], P["visor_blk"], P["gold"], loc=(0.0, -0.010, 0.526), head_r=0.180, tilt_deg=-5.0)
        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.072, eye_y=-0.181, eye_z=0.484, eye_r=0.021,
            half_lid=True, brow_style="deadpan", brow_z_off=0.026,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        part_map = {
            "belly": [body] + feet + collar_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": [bill_u] + cap_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.12),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.01, 0.445),
            "jaw": (0.0, -0.174, 0.420),
            "eyeDots": (0.0, -0.181, 0.484),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    # ================================================================ 2 HERO GEESE (100% SEAMLESS Neck+Head!)
    elif char_id == "goose_white_boss":
        belly_objs, torso_ref, wing_pack, head_objs, head_ref, jaw_objs = build_seamless_goose_base(
            P["white"], P["orange"], P["orange_low"], P["tongue"], mat_knob=None,
        )
        wing_l, wing_r, piv_wl, piv_wr = wing_pack
        vest = build_flush_vest(torso_ref, P["cobalt"], z_lo=0.280, z_hi=0.448, open_front_cos=None, thickness=0.015)
        collar_ring = make_torus("GoldCollar", (0.0, -0.028, 0.446), major_r=0.140, minor_r=0.021, major_seg=22, minor_seg=8, mat=P["gold"])
        belly_objs.extend([vest, collar_ring])

        # Continuous dorsal blue armor ridge along back of seamless unified neck
        for k, nz in enumerate([0.495, 0.562, 0.630]):
            plate = make_rounded_box(
                f"NeckArmor_{k}",
                (0.0, 0.072, nz),
                (0.086, 0.052, 0.056),
                bevel=0.014,
                segs=2,
                mat=P["cobalt"],
            )
            belly_objs.append(plate)

        # Snug cobalt hood wrapping back & crown of seamless goose head + bold crimson mohawk!
        hood = make_ellipsoid("CobaltHood", (0.0, -0.008, 0.790), (0.152, 0.146, 0.140), segs=20, rings=12, mat=P["cobalt"])
        for v in hood.data.vertices:
            if v.co.y < -0.068 and v.co.z < 0.875:
                v.co.y = -0.068 + (v.co.y + 0.068) * 0.22
        hood.data.update()
        mohawk = make_rounded_box(
            "RedMohawk",
            (0.0, -0.022, 0.960),
            (0.064, 0.195, 0.135),
            rot=(math.radians(-12.0), 0.0, 0.0),
            bevel=0.020,
            segs=2,
            mat=P["red"],
        )
        head_objs.extend([hood, mohawk])

        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.056, eye_y=-0.172, eye_z=0.782, eye_r=0.020,
            half_lid=True, brow_style="cocky", brow_z_off=0.028, brow_scale=0.80,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        if head_ref is not torso_ref:
            bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": head_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.14),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.044, 0.778),  # skull center pivot (whole belly+neck+head is one seamless mesh!)
            "jaw": (0.0, -0.160, 0.720),
            "eyeDots": (0.0, -0.172, 0.782),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    elif char_id == "goose_lion_king":
        belly_objs, torso_ref, wing_pack, head_objs, head_ref, jaw_objs = build_seamless_goose_base(
            P["taupe"], P["orange"], P["orange_low"], P["tongue"], mat_knob=None,
        )
        wing_l, wing_r, piv_wl, piv_wr = wing_pack
        vest = build_flush_vest(torso_ref, P["charcoal"], z_lo=0.265, z_hi=0.432, open_front_cos=None, thickness=0.015)
        zip_bar = make_rounded_box("LionZip", (0.0, -0.228, 0.345), (0.022, 0.014, 0.138), rot=(math.radians(14.0), 0.0, 0.0), bevel=0.004, segs=2, mat=P["gold"])
        belly_objs.extend([vest, zip_bar])
        for sgn in (1.0, -1.0):
            trim = make_torus(
                f"LionGoldTrim_{sgn}",
                (sgn * 0.200, -0.005, 0.328),
                major_r=0.068,
                minor_r=0.013,
                rot=(0.0, math.radians(82.0), 0.0),
                major_seg=16, minor_seg=6, mat=P["gold"],
            )
            belly_objs.append(trim)

        # Continuous plush chocolate-brown lion-mane horseshoe framing cheeks, chin & back of head
        mane_puffs = [
            ( 0.000, -0.106, 0.658, 0.088),  # front lion beard seamlessly merged into cheek puffs
            ( 0.088, -0.068, 0.672, 0.080),
            (-0.088, -0.068, 0.672, 0.080),
            ( 0.112,  0.022, 0.662, 0.080),
            (-0.112,  0.022, 0.662, 0.080),
            ( 0.000,  0.070, 0.655, 0.090),
            ( 0.138, -0.012, 0.732, 0.074),
            (-0.138, -0.012, 0.732, 0.074),
            ( 0.135,  0.032, 0.802, 0.074),
            (-0.135,  0.032, 0.802, 0.074),
            ( 0.090,  0.072, 0.858, 0.074),
            (-0.090,  0.072, 0.858, 0.074),
            ( 0.000,  0.082, 0.780, 0.100),
            ( 0.000,  0.042, 0.868, 0.096),
        ]
        for k, (mx, my, mz, mr) in enumerate(mane_puffs):
            head_objs.append(make_ellipsoid(f"Mane_{k}", (mx, my, mz), (mr, mr, mr), segs=12, rings=8, mat=P["mane_brown"]))

        c1 = make_ellipsoid("LionCrest1", (0.0, -0.044, 0.944), (0.046, 0.054, 0.060), segs=12, rings=8, mat=P["red"])
        c2 = make_ellipsoid("LionCrest2", (0.0,  0.018, 0.928), (0.036, 0.042, 0.046), segs=10, rings=8, mat=P["red"])
        goggles = build_goggles(head_ref, P["mane_brown"], P["brass"], P["lens_slate"], z_center=0.848, radius_x=0.142, lens_r=0.043, y_front=-0.162, tilt_deg=-15.0)
        head_objs.extend([c1, c2] + goggles)

        eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
            P["eye_blk"], P["brow_blk"], eye_x=0.056, eye_y=-0.172, eye_z=0.778, eye_r=0.020,
            half_lid=False, brow_style="stern", brow_z_off=0.028, brow_scale=0.80,
        )
        bpy.data.objects.remove(torso_ref, do_unlink=True)
        if head_ref is not torso_ref:
            bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
            "head": head_objs,
            "jaw": jaw_objs,
            "eyeDots": eye_objs,
            "browL": [brow_l],
            "browR": [brow_r],
        }
        pivots = {
            "belly": (0.0, 0.0, 0.14),
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.044, 0.778),
            "jaw": (0.0, -0.160, 0.720),
            "eyeDots": (0.0, -0.172, 0.778),
            "browL": pbl,
            "browR": pbr,
        }
        return char_id, part_map, pivots

    # ================================================================ 6 ENEMY & BOSS GEESE (100% SEAMLESS!)
    elif char_id.startswith("goose_enemy_") or char_id.startswith("goose_boss_"):
        is_boss = char_id.startswith("goose_boss_")
        is_emperor = (char_id == "goose_boss_emperor")
        bs = 1.06 if is_boss else 1.00
        ks = 1.32 if is_boss else 0.96

        belly_objs, torso_ref, wing_pack, head_objs, head_ref, jaw_objs = build_seamless_goose_base(
            P["white"], P["orange"], P["orange_low"], P["tongue"],
            mat_knob=P["knob_red"], knob_scale=ks, body_scale=bs,
        )
        wing_l, wing_r, piv_wl, piv_wr = wing_pack

        band_tails = []
        tail_piv = (0.0, 0.10, 0.83)

        if is_emperor:
            mantle = build_flush_vest(torso_ref, P["crimson"], z_lo=0.320, z_hi=0.452, open_front_cos=0.86, thickness=0.020)
            trim_top = make_torus("MantleGoldTop", (0.0, -0.026, 0.450), major_r=0.144 * bs, minor_r=0.015, major_seg=22, minor_seg=6, mat=P["gold"])
            clasp_chain = make_capsule("MantleChain", (-0.090 * bs, -0.180 * bs, 0.405), (0.090 * bs, -0.180 * bs, 0.405), radius=0.012, segs=8, mat=P["gold"])
            clasp_l = make_ellipsoid("MantleBtnL", ( 0.090 * bs, -0.180 * bs, 0.405), (0.021, 0.015, 0.021), segs=10, rings=6, mat=P["gold"])
            clasp_r = make_ellipsoid("MantleBtnR", (-0.090 * bs, -0.180 * bs, 0.405), (0.021, 0.015, 0.021), segs=10, rings=6, mat=P["gold"])
            belly_objs.extend([mantle, trim_top, clasp_chain, clasp_l, clasp_r])

            # Seated snugly right onto skull crown (Z=0.865)!
            crown_objs = build_boss_crown(P["gold"], P["gem_red"], P["obsidian"], loc=(0.0, -0.044, 0.865), prongs=5, scale=1.16)
            head_objs.extend(crown_objs)

            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.068 * bs, eye_y=-0.165 * bs, eye_z=0.774, eye_r=0.022,
                half_lid=True, brow_style="fierce", brow_z_off=0.028, brow_scale=0.84,
            )

        elif char_id == "goose_boss_red":
            belt_objs = build_waist_belt(torso_ref, P["iron"], P["gold"], z_center=0.220, height=0.046, buckle_style="hex")
            belly_objs.extend(belt_objs)
            crown_objs = build_boss_crown(P["gold"], P["gem_cyan"], P["gold"], loc=(0.0, -0.044, 0.865), prongs=3, scale=1.08)
            head_objs.extend(crown_objs)
            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.068 * bs, eye_y=-0.165 * bs, eye_z=0.774, eye_r=0.022,
                half_lid=True, brow_style="fierce", brow_z_off=0.028, brow_scale=0.84,
            )

        else:
            belt_objs = build_waist_belt(torso_ref, P["iron"], P["iron"], z_center=0.215, height=0.042, buckle_style="hollow")
            belly_objs.extend(belt_objs)

            if char_id == "goose_enemy_0":
                # SNUG cobalt helmet seated right above eyebrows, hugging the r=0.138 goose skull!
                helm = build_snug_military_helmet(P["cobalt"], P["sky_blue"], P["gold"], loc=(0.0, -0.044, 0.808), head_r=0.136, tilt_deg=-7.0, solid_badge=False)
                head_objs.extend(helm)
            elif char_id == "goose_enemy_1":
                gog = build_goggles(head_ref, P["iron"], P["brass"], P["lens_amber"], z_center=0.842, radius_x=0.140, lens_r=0.041, y_front=-0.156, tilt_deg=-15.0)
                head_objs.extend(gog)
            elif char_id == "goose_enemy_2":
                b_head, band_tails, tail_piv = build_headband_and_tails(head_ref, P["cobalt"], z_center=0.832, radius_x=0.140, band_h=0.044)
                head_objs.extend(b_head)
            else:
                # SNUG officer cap hugging goose skull right above eyebrows!
                cap = build_snug_officer_cap(P["navy"], P["visor_blk"], P["gold"], loc=(0.0, -0.044, 0.812), head_r=0.138, tilt_deg=-5.0)
                head_objs.extend(cap)

            eye_objs, brow_l, brow_r, pbl, pbr = build_minimal_eyes_and_brows(
                P["eye_blk"], P["brow_blk"], eye_x=0.062, eye_y=-0.166, eye_z=0.774, eye_r=0.020,
                half_lid=(char_id in ("goose_enemy_0", "goose_enemy_3")),
                brow_style="fierce", brow_z_off=0.026, brow_scale=0.82,
            )

        bpy.data.objects.remove(torso_ref, do_unlink=True)
        if head_ref is not torso_ref:
            bpy.data.objects.remove(head_ref, do_unlink=True)
        part_map = {
            "belly": belly_objs,
            "wingL": [wing_l],
            "wingR": [wing_r],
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
            "wingL": piv_wl,
            "wingR": piv_wr,
            "head": (0.0, -0.044, 0.778),
            "jaw": (0.0, -0.160, 0.720),
            "bandTail": tail_piv,
            "eyeDots": (0.0, -0.164 * bs, 0.774),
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
