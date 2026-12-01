"""
Build ALL 14 handheld weapons + 6 distinct projectiles in Blender 5.2 in matching
chunky, smooth, beveled Escape-from-Duckov soft-clay / vinyl-toy aesthetic!

Orientation in Blender space (converted via pure -90 deg X to Three.js):
  +X = forward (barrel / muzzle / swing / missile nose)
  +Z = up (becomes +Y in Three.js!)
  (0, 0, 0) = grip / hold pivot for handheld weapons, or center for thrown projectiles
"""

import math
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler
from duckov_common import (
    make_mat,
    set_smooth,
    assign_mat,
    apply_transform,
    make_ellipsoid,
    make_cylinder,
    make_cone,
    make_rounded_box,
    make_capsule,
    make_torus,
    build_lathe_x,
    build_tube_along_points,
    build_ao_bvh,
    extract_part_geometry,
)


def get_weapon_palette():
    return {
        "olive":       make_mat("W_Olive",       0x567844, roughness=0.52, metallic=0.14, coat=0.06),
        "olive_dark":  make_mat("W_OliveDark",   0x3C5630, roughness=0.56, metallic=0.14, coat=0.05),
        "brass":       make_mat("W_Brass",       0xE6B536, roughness=0.28, metallic=0.72, coat=0.20),
        "brass_dark":  make_mat("W_BrassDark",   0xA87A24, roughness=0.34, metallic=0.68, coat=0.12),
        "gold_pure":   make_mat("W_GoldPure",    0xFFD842, roughness=0.20, metallic=0.82, coat=0.30),
        "iron_dark":   make_mat("W_IronDark",    0x2A303A, roughness=0.38, metallic=0.62, coat=0.10),
        "steel":       make_mat("W_Steel",       0x808C9C, roughness=0.30, metallic=0.76, coat=0.15),
        "steel_hi":    make_mat("W_SteelHi",     0xB2BCC8, roughness=0.26, metallic=0.78, coat=0.18),
        "walnut":      make_mat("W_Walnut",      0x764828, roughness=0.58, metallic=0.02, coat=0.08),
        "walnut_dk":   make_mat("W_WalnutDark",  0x54311A, roughness=0.62, metallic=0.02, coat=0.06),
        "ash":         make_mat("W_AshWood",     0xE8C282, roughness=0.50, metallic=0.02, coat=0.12),
        "ash_dark":    make_mat("W_AshDark",     0xC49654, roughness=0.54, metallic=0.02, coat=0.08),
        "red":         make_mat("W_Red",         0xE63E32, roughness=0.40, metallic=0.06, coat=0.14),
        "red_dark":    make_mat("W_RedDark",     0xB52820, roughness=0.44, metallic=0.06, coat=0.10),
        "ivory":       make_mat("W_Ivory",       0xF5EFE0, roughness=0.54, metallic=0.0,  coat=0.06),
        "banana":      make_mat("W_Banana",      0xFFDA28, roughness=0.34, metallic=0.0,  coat=0.20),
        "banana_stem": make_mat("W_BananaStem",  0x84B626, roughness=0.52, metallic=0.0,  coat=0.06),
        "banana_tip":  make_mat("W_BananaTip",   0x54361C, roughness=0.58, metallic=0.0,  coat=0.04),
        "blue_tank":   make_mat("W_TankBlue",    0x3282E4, roughness=0.34, metallic=0.28, coat=0.22),
        "blue_dark":   make_mat("W_TankBlueDk",  0x1F5AA8, roughness=0.38, metallic=0.28, coat=0.16),
        "emerald":     make_mat("W_Emerald",     0x28A866, roughness=0.16, metallic=0.06, coat=0.55),
        "cork":        make_mat("W_Cork",        0xB68854, roughness=0.72, metallic=0.0,  coat=0.02),
        "wool":        make_mat("W_Wool",        0xF8F5EE, roughness=0.68, metallic=0.0,  coat=0.03),
        "sheep_face":  make_mat("W_SheepFace",   0x302B30, roughness=0.56, metallic=0.0,  coat=0.06),
        "eye_blk":     make_mat("W_EyeBlack",    0x100E10, roughness=0.12, metallic=0.0,  coat=0.65),
        "lens_cyan":   make_mat("W_LensCyan",    0x5CE6FF, roughness=0.12, metallic=0.08, coat=0.50, glow=True),
        "flame_org":   make_mat("W_FlameOrg",    0xFF8820, roughness=0.20, metallic=0.0,  coat=0.10, glow=True),
        "flame_yel":   make_mat("W_FlameYel",    0xFFF066, roughness=0.16, metallic=0.0,  coat=0.10, glow=True),
        "flame_cyan":  make_mat("W_FlameCyan",   0x5AE8FF, roughness=0.16, metallic=0.0,  coat=0.10, glow=True),
    }


def build_single_banana(name, loc, rot, scale, P):
    """Curved plump cartoon banana along Z."""
    pts = [
        (-0.04 * scale, 0.0, -0.18 * scale),
        ( 0.04 * scale, 0.0, -0.10 * scale),
        ( 0.07 * scale, 0.0,  0.00 * scale),
        ( 0.04 * scale, 0.0,  0.10 * scale),
        (-0.03 * scale, 0.0,  0.17 * scale),
    ]
    rads = [0.022 * scale, 0.048 * scale, 0.056 * scale, 0.046 * scale, 0.024 * scale]
    body = build_tube_along_points(name, pts, rads, n_seg=12, mat=P["banana"])
    tip = make_ellipsoid(name + "_tip", (-0.045 * scale, 0.0, -0.195 * scale), (0.020 * scale, 0.020 * scale, 0.020 * scale), segs=8, rings=6, mat=P["banana_tip"])
    stem = make_cylinder(name + "_stem", (-0.045 * scale, 0.0, 0.195 * scale), radius=0.018 * scale, depth=0.048 * scale, rot=(0.0, math.radians(-26.0), 0.0), verts=8, mat=P["banana_stem"])
    mat_t = Matrix.Translation(Vector(loc)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
    for o in (body, tip, stem):
        o.matrix_world = mat_t @ o.matrix_world
        apply_transform(o, loc=True, rot=True, scale=True)
    return [body, tip, stem]


def build_weapon_by_id(wid):
    """Build one weapon or projectile in clean Blender scene. Returns list of mesh objects."""
    P = get_weapon_palette()
    objs = []

    if wid == "weap:bazooka":
        # Chunky cylindrical olive bazooka tube + flared rear exhaust bell + brass rings + wood grip + red warhead!
        tube = build_lathe_x("BazTube", [
            (-0.48, 0.155),
            (-0.44, 0.155),
            (-0.37, 0.108),
            (-0.34, 0.102),
            ( 0.36, 0.102),
            ( 0.40, 0.116),
            ( 0.43, 0.116),
            ( 0.43, 0.078),
        ], n_seg=20, mat=P["olive"])
        tube.location = (0.0, 0.0, 0.09)
        apply_transform(tube)
        objs.append(tube)

        # Rear brass bell collar & front/back brass hoops
        objs.append(make_torus("BazRingF", (0.31, 0.0, 0.09), major_r=0.106, minor_r=0.018, rot=(0, math.radians(90), 0), major_seg=20, minor_seg=8, mat=P["brass"]))
        objs.append(make_torus("BazRingB", (-0.19, 0.0, 0.09), major_r=0.106, minor_r=0.018, rot=(0, math.radians(90), 0), major_seg=20, minor_seg=8, mat=P["brass"]))
        objs.append(make_torus("BazBellRim", (-0.47, 0.0, 0.09), major_r=0.152, minor_r=0.020, rot=(0, math.radians(90), 0), major_seg=20, minor_seg=8, mat=P["brass"]))
        # Dark bore cap inside rear bell
        objs.append(make_cylinder("BazBore", (-0.47, 0.0, 0.09), radius=0.098, depth=0.02, rot=(0, math.radians(90), 0), verts=16, mat=P["iron_dark"]))

        # Plump warhead peeking out front muzzle
        warhead = build_lathe_x("BazWarhead", [
            (0.40, 0.080),
            (0.47, 0.082),
            (0.54, 0.072),
            (0.60, 0.044),
            (0.63, 0.012),
        ], n_seg=18, mat=P["red"])
        warhead.location = (0.0, 0.0, 0.09)
        apply_transform(warhead)
        objs.append(warhead)
        objs.append(make_cylinder("BazStripe", (0.445, 0.0, 0.09), radius=0.084, depth=0.046, rot=(0, math.radians(90), 0), verts=18, mat=P["ivory"]))

        # Walnut pistol grip & foregrip + brass optic scope on side-top
        objs.append(make_capsule("BazGrip", (0.0, 0.0, 0.03), (-0.03, 0.0, -0.10), radius=0.040, segs=12, mat=P["walnut"]))
        objs.append(make_capsule("BazFore", (0.20, 0.0, 0.02), (0.21, 0.0, -0.07), radius=0.034, segs=12, mat=P["walnut_dk"]))
        objs.append(make_cylinder("BazScope", (0.12, -0.09, 0.225), radius=0.042, depth=0.15, rot=(0, math.radians(90), 0), verts=14, bevel=0.008, mat=P["brass"]))
        objs.append(make_ellipsoid("BazLens", (0.195, -0.09, 0.225), (0.014, 0.034, 0.034), segs=12, rings=8, mat=P["lens_cyan"]))
        objs.append(make_rounded_box("BazScopeMount", (0.12, -0.055, 0.18), (0.055, 0.04, 0.06), bevel=0.006, mat=P["iron_dark"]))

    elif wid == "weap:grenade":
        # Plump rounded olive pineapple grenade + ribbed rings + brass fuse + safety spoon + pull ring
        body = make_ellipsoid("GrenBody", (0.02, 0.0, 0.02), (0.135, 0.135, 0.155), segs=18, rings=12, mat=P["olive"])
        objs.append(body)
        # Smooth pineapple horizontal & vertical ribs
        for dz in (-0.055, 0.02, 0.095):
            r_ring = 0.138 if abs(dz - 0.02) < 0.02 else 0.118
            objs.append(make_torus(f"GrenRib_{dz}", (0.02, 0.0, dz), major_r=r_ring, minor_r=0.016, major_seg=18, minor_seg=6, mat=P["olive_dark"]))
        # Top steel neck + brass striker head
        objs.append(make_cylinder("GrenNeck", (0.02, 0.0, 0.185), radius=0.055, depth=0.075, verts=16, bevel=0.008, mat=P["steel"]))
        objs.append(make_rounded_box("GrenHead", (0.02, 0.0, 0.235), (0.115, 0.095, 0.048), bevel=0.012, mat=P["brass_dark"]))
        # Curved brass spoon lever down the back (-X)
        spoon_pts = [(0.02, 0.0, 0.245), (-0.08, 0.0, 0.242), (-0.145, 0.0, 0.165), (-0.155, 0.0, 0.025)]
        objs.append(build_tube_along_points("GrenSpoon", spoon_pts, [0.022, 0.022, 0.020, 0.016], n_seg=10, mat=P["brass"]))
        # Iconic gleaming brass pull ring
        objs.append(make_torus("GrenPin", (0.135, -0.025, 0.215), major_r=0.052, minor_r=0.012, rot=(math.radians(90), 0, 0), major_seg=18, minor_seg=8, mat=P["gold_pure"]))

    elif wid == "weap:cluster":
        # Chunky bright-red cluster bomb sphere + dark-iron belt + brass fuse & ring
        objs.append(make_ellipsoid("ClusBody", (0.02, 0.0, 0.02), (0.142, 0.142, 0.152), segs=18, rings=12, mat=P["red"]))
        objs.append(make_torus("ClusBand", (0.02, 0.0, 0.02), major_r=0.144, minor_r=0.022, major_seg=20, minor_seg=8, mat=P["iron_dark"]))
        # 4 rounded red-brass frag studs around equator
        for k in range(4):
            a = k * math.pi * 0.5 + math.pi * 0.25
            objs.append(make_ellipsoid(f"ClusStud_{k}", (0.02 + 0.135 * math.cos(a), 0.135 * math.sin(a), 0.085), (0.032, 0.032, 0.032), segs=10, rings=8, mat=P["brass"]))
        objs.append(make_cylinder("ClusNeck", (0.02, 0.0, 0.195), radius=0.054, depth=0.070, verts=14, bevel=0.008, mat=P["brass"]))
        objs.append(make_torus("ClusPin", (0.125, -0.02, 0.210), major_r=0.048, minor_r=0.012, rot=(math.radians(90), 0, 0), major_seg=16, minor_seg=8, mat=P["gold_pure"]))

    elif wid == "weap:banana":
        # Iconic 3-banana bright yellow bunch wrapped in red explosive band + brass detonator!
        objs.extend(build_single_banana("Ban1", (-0.06, -0.04, 0.0), (0, 0, math.radians(-14)), 1.05, P))
        objs.extend(build_single_banana("Ban2", ( 0.02,  0.04, 0.01), (0, 0, math.radians(10)),  1.05, P))
        objs.extend(build_single_banana("Ban3", ( 0.07, -0.03, -0.01), (0, 0, math.radians(24)), 1.02, P))
        objs.append(make_torus("BanRedTie", (-0.01, 0.0, 0.185), major_r=0.082, minor_r=0.022, major_seg=18, minor_seg=8, mat=P["red"]))
        objs.append(make_cylinder("BanCap", (-0.01, 0.0, 0.245), radius=0.040, depth=0.055, verts=14, bevel=0.008, mat=P["gold_pure"]))

    elif wid == "weap:holy":
        # Holy Hand Grenade / 圣光金鸭蛋: gleaming 24K golden egg + crimson velvet band + pure-gold cross topper!
        egg = make_ellipsoid("HolyEgg", (0.02, 0.0, 0.01), (0.145, 0.145, 0.180), segs=22, rings=14, mat=P["gold_pure"])
        for v in egg.data.vertices:
            if v.co.z > 0.01:
                t = (v.co.z - 0.01) / 0.180
                v.co.x = 0.02 + (v.co.x - 0.02) * (1.0 - 0.16 * t)
                v.co.y *= (1.0 - 0.16 * t)
        egg.data.update()
        objs.append(egg)
        objs.append(make_torus("HolyBelt", (0.02, 0.0, 0.01), major_r=0.146, minor_r=0.020, major_seg=22, minor_seg=8, mat=P["red"]))
        objs.append(make_torus("HolyCollar", (0.02, 0.0, 0.175), major_r=0.055, minor_r=0.016, major_seg=18, minor_seg=8, mat=P["red"]))
        # Chunky gleaming rounded cross topper
        objs.append(make_rounded_box("HolyCrossV", (0.02, 0.0, 0.265), (0.044, 0.044, 0.155), bevel=0.012, mat=P["gold_pure"]))
        objs.append(make_rounded_box("HolyCrossH", (0.02, 0.0, 0.285), (0.140, 0.044, 0.044), bevel=0.012, mat=P["gold_pure"]))
        # Subtle radiant star gem on cross center
        objs.append(make_ellipsoid("HolyGem", (0.02, -0.026, 0.285), (0.022, 0.012, 0.022), segs=10, rings=8, mat=P["flame_yel"]))

    elif wid in ("weap:dynamite", "proj:dynamite"):
        # Bundle of 3 chunky glossy-red dynamite cylinders + 2 dark-iron straps + brass buckles + curving fuse & glowing spark!
        z_off = 0.21 if wid == "proj:dynamite" else 0.05
        for k, (ox, oy, m) in enumerate([(-0.058, -0.045, P["red"]), (0.062, -0.045, P["red"]), (0.002, 0.055, P["red_dark"])]):
            objs.append(make_cylinder(f"DynStick_{k}", (ox, oy, z_off), radius=0.054, depth=0.41, verts=16, bevel=0.010, mat=m))
            objs.append(make_cylinder(f"DynEnd_{k}", (ox, oy, z_off + 0.205), radius=0.042, depth=0.014, verts=14, mat=P["ivory"]))
        for dz in (-0.09, 0.10):
            objs.append(make_rounded_box(f"DynStrap_{dz}", (0.002, 0.0, z_off + dz), (0.245, 0.235, 0.052), bevel=0.014, mat=P["iron_dark"]))
            objs.append(make_rounded_box(f"DynBk_{dz}", (0.002, -0.122, z_off + dz), (0.082, 0.030, 0.066), bevel=0.008, mat=P["brass"]))
        fuse_pts = [
            (0.002, 0.0, z_off + 0.205),
            (0.015, 0.0, z_off + 0.265),
            (0.058, -0.01, z_off + 0.305),
            (0.095, -0.015, z_off + 0.325),
        ]
        objs.append(build_tube_along_points("DynFuse", fuse_pts, 0.016, n_seg=8, mat=P["ivory"]))
        objs.append(make_ellipsoid("DynSparkOut", (0.102, -0.015, z_off + 0.335), (0.048, 0.048, 0.048), segs=12, rings=8, mat=P["flame_org"]))
        objs.append(make_ellipsoid("DynSparkIn",  (0.108, -0.015, z_off + 0.342), (0.028, 0.028, 0.028), segs=10, rings=6, mat=P["flame_yel"]))

    elif wid in ("weap:sheep", "proj:sheep"):
        # Adorable chubby fluffy cloud-sheep bomb facing +X with cute black head, tiny legs & TNT pack on back!
        z_base = 0.0 if wid == "proj:sheep" else -0.14
        # Fluffy cloud wool puffs merged
        for k, (px, py, pz, r) in enumerate([
            ( 0.00,  0.00, z_base + 0.19, 0.145),
            ( 0.09,  0.05, z_base + 0.21, 0.095),
            ( 0.09, -0.05, z_base + 0.21, 0.095),
            (-0.10,  0.04, z_base + 0.20, 0.100),
            (-0.10, -0.04, z_base + 0.20, 0.100),
            (-0.16,  0.00, z_base + 0.22, 0.068),  # puff tail
            ( 0.00,  0.00, z_base + 0.27, 0.105),
        ]):
            objs.append(make_ellipsoid(f"SheepWool_{k}", (px, py, pz), (r, r, r * 0.92), segs=12, rings=8, mat=P["wool"]))
        # Cute dark round head facing +X + droopy ears + tiny dot eyes
        objs.append(make_ellipsoid("SheepHead", (0.185, 0.0, z_base + 0.225), (0.092, 0.082, 0.084), segs=14, rings=10, mat=P["sheep_face"]))
        objs.append(make_ellipsoid("SheepPoof", (0.160, 0.0, z_base + 0.300), (0.058, 0.058, 0.036), segs=10, rings=8, mat=P["wool"]))
        for sgn in (1.0, -1.0):
            objs.append(make_ellipsoid(f"SheepEar_{sgn}", (0.155, sgn * 0.088, z_base + 0.215), (0.028, 0.050, 0.024), rot=(sgn * math.radians(30), 0, 0), segs=10, rings=6, mat=P["sheep_face"]))
            objs.append(make_ellipsoid(f"SheepEye_{sgn}", (0.258, sgn * 0.034, z_base + 0.240), (0.015, 0.016, 0.016), segs=8, rings=6, mat=P["ivory"]))
            objs.append(make_ellipsoid(f"SheepPup_{sgn}", (0.270, sgn * 0.036, z_base + 0.240), (0.009, 0.009, 0.009), segs=8, rings=6, mat=P["eye_blk"]))
        # 4 stubby black legs
        for lx in (-0.08, 0.08):
            for ly in (-0.065, 0.065):
                objs.append(make_cylinder(f"SheepLeg_{lx}_{ly}", (lx, ly, z_base + 0.06), radius=0.026, depth=0.12, verts=10, bevel=0.006, mat=P["sheep_face"]))
        # Red TNT explosive saddle + glowing spark on top!
        objs.append(make_rounded_box("SheepTNT", (-0.01, 0.0, z_base + 0.345), (0.115, 0.135, 0.072), bevel=0.014, mat=P["red"]))
        objs.append(make_ellipsoid("SheepSpark", (-0.01, 0.0, z_base + 0.415), (0.036, 0.036, 0.036), segs=10, rings=6, mat=P["flame_yel"]))

    elif wid == "weap:petrol":
        # Smooth lathe-turned emerald-green Molotov bottle + cork + glowing rag wick & flame puff!
        bottle = build_lathe_x("PetrolBottle", [
            (-0.18, 0.085),
            (-0.15, 0.115),
            ( 0.02, 0.115),
            ( 0.09, 0.082),
            ( 0.14, 0.044),
            ( 0.23, 0.042),
            ( 0.25, 0.052),
            ( 0.27, 0.050),
        ], n_seg=20, mat=P["emerald"])
        # Rotate upright along Z!
        bottle.rotation_euler = (0.0, math.radians(-90.0), 0.0)
        apply_transform(bottle)
        objs.append(bottle)
        # Ivory paper label band + glowing amber fuel level hint
        objs.append(make_cylinder("PetrolLabel", (0.0, 0.0, -0.05), radius=0.119, depth=0.095, verts=20, mat=P["ivory"]))
        objs.append(make_cylinder("PetrolCork", (0.0, 0.0, 0.275), radius=0.036, depth=0.045, verts=14, mat=P["cork"]))
        wick_pts = [(0.0, 0.0, 0.285), (0.025, 0.0, 0.345), (0.065, 0.0, 0.375)]
        objs.append(build_tube_along_points("PetrolWick", wick_pts, [0.024, 0.022, 0.016], n_seg=8, mat=P["ivory"]))
        objs.append(make_ellipsoid("PetrolFlameOut", (0.082, 0.0, 0.405), (0.062, 0.056, 0.082), segs=12, rings=8, mat=P["flame_org"]))
        objs.append(make_ellipsoid("PetrolFlameIn",  (0.082, 0.0, 0.412), (0.036, 0.034, 0.050), segs=10, rings=6, mat=P["flame_yel"]))

    elif wid == "weap:shotgun":
        # Chunky rounded double-barreled shotgun with walnut stock, steel receiver, twin cylindrical barrels & brass bead sight!
        # Walnut stock curving gently back & down
        stock_pts = [(-0.34, 0.0, -0.075), (-0.22, 0.0, -0.055), (-0.11, 0.0, -0.015), (-0.02, 0.0, 0.015)]
        objs.append(build_tube_along_points("ShotStock", stock_pts, [0.064, 0.056, 0.044, 0.042], n_seg=14, mat=P["walnut"]))
        objs.append(make_rounded_box("ShotButt", (-0.355, 0.0, -0.078), (0.026, 0.092, 0.132), bevel=0.008, mat=P["brass"]))
        # Polished steel receiver + brass hammer + trigger guard
        objs.append(make_rounded_box("ShotRec", (0.04, 0.0, 0.032), (0.19, 0.105, 0.115), bevel=0.018, mat=P["steel"]))
        objs.append(make_torus("ShotTrig", (0.01, 0.0, -0.048), major_r=0.042, minor_r=0.012, rot=(math.radians(90), 0, 0), major_seg=16, minor_seg=6, mat=P["iron_dark"]))
        objs.append(make_ellipsoid("ShotHammer", (-0.02, 0.0, 0.102), (0.028, 0.032, 0.026), segs=10, rings=8, mat=P["brass"]))
        # Rounded walnut forend
        objs.append(make_rounded_box("ShotFore", (0.24, 0.0, -0.002), (0.25, 0.112, 0.076), bevel=0.020, mat=P["walnut_dk"]))
        # Twin parallel smooth cylindrical barrels!
        for sy in (-0.036, 0.036):
            objs.append(make_cylinder(f"ShotBrl_{sy}", (0.36, sy, 0.064), radius=0.035, depth=0.52, rot=(0, math.radians(90), 0), verts=16, bevel=0.005, mat=P["iron_dark"]))
        # Muzzle band & bright brass bead sight
        objs.append(make_rounded_box("ShotBand", (0.575, 0.0, 0.064), (0.048, 0.150, 0.084), bevel=0.012, mat=P["steel_hi"]))
        objs.append(make_ellipsoid("ShotSight", (0.590, 0.0, 0.118), (0.018, 0.018, 0.020), segs=10, rings=8, mat=P["gold_pure"]))

    elif wid == "weap:bat":
        # Smooth lathe-turned warm ash baseball bat along +X + ivory/red wrapped grip + gold pommel!
        bat = build_lathe_x("BatWood", [
            (-0.13, 0.056),
            (-0.10, 0.056),
            (-0.08, 0.035),
            ( 0.10, 0.038),
            ( 0.28, 0.066),
            ( 0.48, 0.092),
            ( 0.60, 0.090),
            ( 0.64, 0.068),
            ( 0.66, 0.020),
        ], n_seg=22, mat=P["ash"])
        objs.append(bat)
        # Wrapped handle grip + red home-run rings + brass pommel
        objs.append(make_cylinder("BatGrip", (0.0, 0.0, 0.0), radius=0.040, depth=0.175, rot=(0, math.radians(90), 0), verts=18, mat=P["ivory"]))
        objs.append(make_torus("BatPommel", (-0.115, 0.0, 0.0), major_r=0.054, minor_r=0.016, rot=(0, math.radians(90), 0), major_seg=18, minor_seg=8, mat=P["brass"]))
        objs.append(make_torus("BatRingRed", (0.52, 0.0, 0.0), major_r=0.091, minor_r=0.014, rot=(0, math.radians(90), 0), major_seg=20, minor_seg=8, mat=P["red"]))
        objs.append(make_torus("BatRingGold", (0.47, 0.0, 0.0), major_r=0.090, minor_r=0.011, rot=(0, math.radians(90), 0), major_seg=20, minor_seg=8, mat=P["gold_pure"]))

    elif wid == "weap:firepunch":
        # Oversized chunky glossy crimson boxing glove facing +X + gold cuff + stylized glowing flame crown!
        objs.append(make_ellipsoid("GloveMain", (0.17, 0.0, 0.03), (0.165, 0.145, 0.140), segs=18, rings=12, mat=P["red"]))
        objs.append(make_ellipsoid("GloveThumb", (0.13, -0.125, -0.02), (0.085, 0.062, 0.062), rot=(0, 0, math.radians(-22)), segs=12, rings=8, mat=P["red_dark"]))
        objs.append(make_cylinder("GloveCuff", (-0.01, 0.0, 0.02), radius=0.098, depth=0.11, rot=(0, math.radians(90), 0), verts=18, bevel=0.014, mat=P["ivory"]))
        objs.append(make_torus("GloveTrim", (-0.04, 0.0, 0.02), major_r=0.102, minor_r=0.018, rot=(0, math.radians(90), 0), major_seg=18, minor_seg=8, mat=P["gold_pure"]))
        # Glowing stylized fire tongues licking off knuckles
        for k, (fx, fy, fz, r) in enumerate([
            (0.28,  0.00, 0.14, 0.062),
            (0.22,  0.09, 0.13, 0.048),
            (0.22, -0.09, 0.13, 0.048),
            (0.32,  0.00, 0.04, 0.052),
        ]):
            objs.append(make_ellipsoid(f"GloveFire_{k}", (fx, fy, fz), (r * 1.2, r * 0.85, r * 1.15), segs=10, rings=8, mat=P["flame_org"] if k < 3 else P["flame_yel"]))

    elif wid == "weap:blowtorch":
        # Chunky cobalt-blue pressurized fuel tank + brass curved nozzle pipe + glowing cyan-orange plasma flame cone!
        objs.append(make_capsule("TorchTank", (-0.02, 0.0, -0.11), (-0.02, 0.0, 0.06), radius=0.088, segs=18, mat=P["blue_tank"]))
        objs.append(make_torus("TorchBand", (-0.02, 0.0, -0.03), major_r=0.090, minor_r=0.014, major_seg=18, minor_seg=8, mat=P["brass"]))
        objs.append(make_cylinder("TorchValve", (-0.02, 0.0, 0.155), radius=0.036, depth=0.065, verts=14, mat=P["brass_dark"]))
        # Curved brass pipe forward to nozzle
        pipe_pts = [(-0.02, 0.0, 0.175), (0.06, 0.0, 0.195), (0.24, 0.0, 0.175), (0.34, 0.0, 0.160)]
        objs.append(build_tube_along_points("TorchPipe", pipe_pts, 0.024, n_seg=12, mat=P["brass"]))
        objs.append(make_cone("TorchNozzle", (0.39, 0.0, 0.158), r1=0.026, r2=0.048, depth=0.095, rot=(0, math.radians(90), 0), verts=16, mat=P["iron_dark"]))
        # Glowing cyan core + warm outer flame cone
        objs.append(make_cone("TorchFlameIn",  (0.49, 0.0, 0.158), r1=0.034, r2=0.006, depth=0.14, rot=(0, math.radians(90), 0), verts=12, mat=P["flame_cyan"]))
        objs.append(make_cone("TorchFlameOut", (0.52, 0.0, 0.158), r1=0.048, r2=0.008, depth=0.19, rot=(0, math.radians(90), 0), verts=12, mat=P["flame_org"]))

    elif wid == "weap:airstrike":
        # Cute chunky olive tactical walkie-talkie with antenna, glowing cyan screen, red launch button & brass accents!
        objs.append(make_rounded_box("RadioBody", (0.04, 0.0, 0.04), (0.22, 0.15, 0.28), bevel=0.028, segs=3, mat=P["olive"]))
        objs.append(make_rounded_box("RadioScreen", (0.04, -0.075, 0.105), (0.145, 0.022, 0.088), bevel=0.008, mat=P["lens_cyan"]))
        objs.append(make_ellipsoid("RadioBtnRed", (-0.01, -0.080, 0.015), (0.028, 0.018, 0.028), segs=12, rings=8, mat=P["red"]))
        objs.append(make_ellipsoid("RadioBtnYel", ( 0.07, -0.080, 0.015), (0.024, 0.016, 0.024), segs=12, rings=8, mat=P["gold_pure"]))
        # Speaker grill bars
        for dz in (-0.045, -0.072):
            objs.append(make_rounded_box(f"RadioSpk_{dz}", (0.04, -0.076, dz), (0.135, 0.016, 0.016), bevel=0.004, mat=P["iron_dark"]))
        # Top antenna + brass knob
        objs.append(make_cylinder("RadioAntBase", (0.095, 0.0, 0.21), radius=0.028, depth=0.06, verts=12, mat=P["brass"]))
        objs.append(make_capsule("RadioAnt", (0.095, 0.0, 0.23), (0.110, 0.0, 0.44), radius=0.014, segs=10, mat=P["iron_dark"]))
        objs.append(make_ellipsoid("RadioAntTip", (0.110, 0.0, 0.45), (0.024, 0.024, 0.024), segs=10, rings=8, mat=P["red"]))
        objs.append(make_cylinder("RadioKnob", (-0.02, 0.0, 0.205), radius=0.026, depth=0.05, verts=12, bevel=0.006, mat=P["brass"]))

    elif wid == "weap:jetpack":
        # Twin chunky rounded cobalt-blue jetpack tanks joined by olive bridge + brass bands + flared iron nozzles!
        for sgn in (-1.0, 1.0):
            tx = sgn * 0.125
            objs.append(make_capsule(f"JetTank_{sgn}", (tx, 0.0, -0.12), (tx, 0.0, 0.14), radius=0.092, segs=18, mat=P["blue_tank"]))
            objs.append(make_torus(f"JetBandHi_{sgn}", (tx, 0.0, 0.09), major_r=0.094, minor_r=0.014, major_seg=18, minor_seg=8, mat=P["brass"]))
            objs.append(make_torus(f"JetBandLo_{sgn}", (tx, 0.0, -0.08), major_r=0.094, minor_r=0.014, major_seg=18, minor_seg=8, mat=P["brass"]))
            objs.append(make_ellipsoid(f"JetCap_{sgn}", (tx, 0.0, 0.235), (0.055, 0.055, 0.032), segs=12, rings=8, mat=P["red"]))
            objs.append(make_cone(f"JetNoz_{sgn}", (tx, 0.0, -0.255), r1=0.084, r2=0.048, depth=0.105, verts=16, mat=P["iron_dark"]))
        objs.append(make_rounded_box("JetBridge", (0.0, 0.01, 0.02), (0.20, 0.11, 0.18), bevel=0.022, mat=P["olive"]))
        objs.append(make_ellipsoid("JetGauge", (0.0, -0.058, 0.04), (0.044, 0.018, 0.044), segs=12, rings=8, mat=P["lens_cyan"]))

    # ================================================================ PROJECTILES
    elif wid == "proj:rocket":
        # Chunky flying rocket facing +X with red warhead, olive body, 4 rounded fins & bright flame tail!
        body = build_lathe_x("RkBody", [
            (-0.24, 0.058),
            (-0.18, 0.072),
            ( 0.12, 0.078),
            ( 0.22, 0.068),
            ( 0.30, 0.036),
            ( 0.34, 0.008),
        ], n_seg=18, mat=P["red"])
        objs.append(body)
        objs.append(make_cylinder("RkMid", (-0.04, 0.0, 0.0), radius=0.080, depth=0.18, rot=(0, math.radians(90), 0), verts=18, mat=P["olive"]))
        objs.append(make_cylinder("RkStripe", (0.09, 0.0, 0.0), radius=0.082, depth=0.05, rot=(0, math.radians(90), 0), verts=18, mat=P["ivory"]))
        for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            fy = 0.095 * math.cos(a)
            fz = 0.095 * math.sin(a)
            fin = make_rounded_box(f"RkFin_{a}", (-0.19, fy, fz), (0.13, 0.022, 0.095), rot=(a + math.pi * 0.5, 0, 0), bevel=0.006, mat=P["brass"])
            objs.append(fin)
        objs.append(make_cone("RkFlameOut", (-0.32, 0.0, 0.0), r1=0.060, r2=0.008, depth=0.16, rot=(0, math.radians(-90), 0), verts=12, mat=P["flame_org"]))
        objs.append(make_cone("RkFlameIn",  (-0.29, 0.0, 0.0), r1=0.036, r2=0.006, depth=0.10, rot=(0, math.radians(-90), 0), verts=10, mat=P["flame_yel"]))

    elif wid == "proj:clusterFrag":
        objs.append(make_ellipsoid("CFragCore", (0, 0, 0), (0.095, 0.095, 0.095), segs=14, rings=10, mat=P["iron_dark"]))
        objs.append(make_torus("CFragRing", (0, 0, 0), major_r=0.096, minor_r=0.018, major_seg=16, minor_seg=6, mat=P["red"]))
        objs.append(make_ellipsoid("CFragSpk", (0, 0, 0.105), (0.034, 0.034, 0.034), segs=10, rings=6, mat=P["flame_org"]))

    elif wid == "proj:miniBanana":
        objs.extend(build_single_banana("MiniBan", (0, 0, 0), (0, 0, 0), 0.92, P))

    elif wid == "proj:goldEgg":
        egg = make_ellipsoid("GoldEgg", (0, 0, 0), (0.125, 0.125, 0.160), segs=18, rings=12, mat=P["gold_pure"])
        for v in egg.data.vertices:
            if v.co.z > 0:
                t = v.co.z / 0.160
                v.co.x *= (1.0 - 0.16 * t)
                v.co.y *= (1.0 - 0.16 * t)
        egg.data.update()
        objs.append(egg)
        objs.append(make_torus("GoldEggBand", (0, 0, 0.01), major_r=0.128, minor_r=0.018, major_seg=18, minor_seg=6, mat=P["red"]))
        objs.append(make_ellipsoid("GoldEggSpk", (0, 0, 0.175), (0.038, 0.038, 0.038), segs=10, rings=6, mat=P["flame_yel"]))

    elif wid == "proj:missile":
        # Chunky red-white striped cartoon airstrike missile facing +X!
        body = build_lathe_x("MisBody", [
            (-0.28, 0.072),
            (-0.20, 0.096),
            ( 0.16, 0.102),
            ( 0.28, 0.088),
            ( 0.38, 0.044),
            ( 0.43, 0.010),
        ], n_seg=20, mat=P["ivory"])
        objs.append(body)
        objs.append(make_cone("MisNose", (0.33, 0.0, 0.0), r1=0.092, r2=0.012, depth=0.20, rot=(0, math.radians(90), 0), verts=18, mat=P["red"]))
        objs.append(make_cylinder("MisStripe", (-0.02, 0.0, 0.0), radius=0.104, depth=0.09, rot=(0, math.radians(90), 0), verts=20, mat=P["red"]))
        for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
            fy = 0.125 * math.cos(a)
            fz = 0.125 * math.sin(a)
            objs.append(make_rounded_box(f"MisFin_{a}", (-0.23, fy, fz), (0.15, 0.024, 0.125), rot=(a + math.pi * 0.5, 0, 0), bevel=0.006, mat=P["iron_dark"]))
        objs.append(make_cone("MisFlameOut", (-0.38, 0.0, 0.0), r1=0.072, r2=0.010, depth=0.18, rot=(0, math.radians(-90), 0), verts=12, mat=P["flame_org"]))
        objs.append(make_cone("MisFlameIn",  (-0.34, 0.0, 0.0), r1=0.044, r2=0.008, depth=0.12, rot=(0, math.radians(-90), 0), verts=10, mat=P["flame_yel"]))

    else:
        raise ValueError(f"Unknown weapon/proj id: {wid}")

    return objs


def pack_weapon(objs):
    """Split a weapon/projectile cleanly into `solid` and `glow` DKV2 geometry parts with baked BVH AO."""
    out = {}
    ao_bvh = build_ao_bvh(objs)
    solid = extract_part_geometry(
        objs, pivot_bl=(0.0, 0.0, 0.0), scale=1.0, solid_only=True,
        ao_bvh=ao_bvh, ao_ground_z=None, ao_dist=0.18,
    )
    glow = extract_part_geometry(objs, pivot_bl=(0.0, 0.0, 0.0), scale=1.0, glow_only=True)
    if solid is not None:
        out["solid"] = solid
    if glow is not None:
        out["glow"] = glow
    return out


ALL_WEAPON_IDS = [
    "weap:bazooka",
    "weap:grenade",
    "weap:cluster",
    "weap:banana",
    "weap:holy",
    "weap:dynamite",
    "weap:sheep",
    "weap:petrol",
    "weap:shotgun",
    "weap:bat",
    "weap:firepunch",
    "weap:blowtorch",
    "weap:airstrike",
    "weap:jetpack",
    "proj:rocket",
    "proj:clusterFrag",
    "proj:miniBanana",
    "proj:dynamite",
    "proj:goldEgg",
    "proj:missile",
    "proj:sheep",
]
