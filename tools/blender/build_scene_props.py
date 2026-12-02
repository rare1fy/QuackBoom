"""
Blender 5.2 Sculpted Soft-Clay Battle Scene Props & Landmarks for QuackBoom (worm-28).
Covers all 6 themed biomes (meadow, rust, magma, glacier, desert, sakura) + upgraded gameplay
props (barrel, mine, heal/ammo crates) + floating hot-air balloon.
Every prop uses rounded beveled soft-clay geometry with 48-ray BVH AO baked into DKV2!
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
    make_ellipsoid,
    make_cylinder,
    make_cone,
    make_rounded_box,
    make_capsule,
    make_torus,
    build_loft_z,
    build_ao_bvh,
    extract_part_geometry,
)


def get_scene_palette():
    return {
        # Gameplay props
        "barrel_red":   make_mat("S_BarrelRed",   0xE03A2E, roughness=0.40, metallic=0.14, coat=0.16),
        "barrel_yel":   make_mat("S_BarrelYel",   0xF7C92C, roughness=0.42, metallic=0.10, coat=0.14),
        "iron_dk":      make_mat("S_IronDk",      0x2D3542, roughness=0.38, metallic=0.68, coat=0.10),
        "steel_mid":    make_mat("S_SteelMid",    0x5B6E82, roughness=0.36, metallic=0.65, coat=0.12),
        "steel_lt":     make_mat("S_SteelLt",     0x95A6B8, roughness=0.32, metallic=0.68, coat=0.14),
        "brass":        make_mat("S_Brass",       0xE6B63C, roughness=0.28, metallic=0.78, coat=0.20),
        "olive":        make_mat("S_Olive",       0x44663C, roughness=0.54, metallic=0.10, coat=0.06),
        "olive_lt":     make_mat("S_OliveLt",     0x5E8550, roughness=0.50, metallic=0.08, coat=0.06),
        "white_med":    make_mat("S_WhiteMed",    0xF5F7FA, roughness=0.44, metallic=0.02, coat=0.14),
        "wood_hi":      make_mat("S_WoodHi",      0xC98D52, roughness=0.62, metallic=0.0,  coat=0.04),
        "wood_mid":     make_mat("S_WoodMid",     0x9B6334, roughness=0.66, metallic=0.0,  coat=0.04),
        "wood_dk":      make_mat("S_WoodDk",      0x683E1E, roughness=0.70, metallic=0.0,  coat=0.03),
        # Meadow / Cottage / Windmill
        "stucco":       make_mat("S_Stucco",      0xF2E7D3, roughness=0.72, metallic=0.0,  coat=0.02),
        "stone_mid":    make_mat("S_StoneMid",    0xB8AD9C, roughness=0.76, metallic=0.0,  coat=0.02),
        "stone_dk":     make_mat("S_StoneDk",     0x7E766B, roughness=0.80, metallic=0.0,  coat=0.02),
        "roof_red":     make_mat("S_RoofRed",     0xD94C38, roughness=0.54, metallic=0.0,  coat=0.08),
        "roof_terra":   make_mat("S_RoofTerra",   0xC7643C, roughness=0.58, metallic=0.0,  coat=0.06),
        "warm_glow":    make_mat("S_WarmGlow",    0xFFE58A, roughness=0.14, metallic=0.0,  coat=0.35, glow=True),
        # Rust / Industrial
        "rust_org":     make_mat("S_RustOrg",     0xD96B2B, roughness=0.48, metallic=0.32, coat=0.08),
        "rust_yel":     make_mat("S_RustYel",     0xF0B82E, roughness=0.44, metallic=0.22, coat=0.10),
        "cont_blue":    make_mat("S_ContBlue",    0x2E74B0, roughness=0.44, metallic=0.26, coat=0.10),
        "cont_red":     make_mat("S_ContRed",     0xC44634, roughness=0.44, metallic=0.24, coat=0.10),
        # Glacier
        "snow_hi":      make_mat("S_SnowHi",      0xF2F8FF, roughness=0.58, metallic=0.0,  coat=0.12),
        "snow_sh":      make_mat("S_SnowSh",      0xCBE2F5, roughness=0.54, metallic=0.0,  coat=0.14),
        "ice_hi":       make_mat("S_IceHi",       0x8CE8FF, roughness=0.18, metallic=0.04, coat=0.48),
        "ice_mid":      make_mat("S_IceMid",      0x44B8E8, roughness=0.20, metallic=0.06, coat=0.45),
        "ice_glow":     make_mat("S_IceGlow",     0x9CF4FF, roughness=0.12, metallic=0.0,  coat=0.40, glow=True),
        "spruce_dk":    make_mat("S_SpruceDk",    0x275E4E, roughness=0.62, metallic=0.0,  coat=0.04),
        "spruce_mid":   make_mat("S_SpruceMid",   0x357A62, roughness=0.58, metallic=0.0,  coat=0.05),
        # Desert
        "cactus_hi":    make_mat("S_CactusHi",    0x59B349, roughness=0.52, metallic=0.0,  coat=0.08),
        "cactus_mid":   make_mat("S_CactusMid",   0x3F8F38, roughness=0.56, metallic=0.0,  coat=0.06),
        "flower_yel":   make_mat("S_FlowerYel",   0xFFE14A, roughness=0.42, metallic=0.0,  coat=0.12),
        "sandstone":    make_mat("S_Sandstone",   0xDEB076, roughness=0.72, metallic=0.0,  coat=0.02),
        "sandstone_dk": make_mat("S_SandstoneDk", 0xB5814C, roughness=0.76, metallic=0.0,  coat=0.02),
        "gold_cap":     make_mat("S_GoldCap",     0xF7CA3E, roughness=0.22, metallic=0.84, coat=0.25),
        # Sakura
        "sakura_hi":    make_mat("S_SakuraHi",    0xFFC2D6, roughness=0.56, metallic=0.0,  coat=0.06),
        "sakura_mid":   make_mat("S_SakuraMid",   0xF792B4, roughness=0.58, metallic=0.0,  coat=0.06),
        "sakura_lt":    make_mat("S_SakuraLt",    0xFFE3EC, roughness=0.54, metallic=0.0,  coat=0.06),
        "torii_red":    make_mat("S_ToriiRed",    0xD9342C, roughness=0.38, metallic=0.04, coat=0.20),
        "slate_roof":   make_mat("S_SlateRoof",   0x2F3847, roughness=0.50, metallic=0.10, coat=0.10),
        # Magma
        "basalt_dk":    make_mat("S_BasaltDk",    0x2E1C26, roughness=0.66, metallic=0.08, coat=0.06),
        "basalt_mid":   make_mat("S_BasaltMid",   0x4A2B36, roughness=0.62, metallic=0.08, coat=0.06),
        "lava_glow":    make_mat("S_LavaGlow",    0xFF6B1E, roughness=0.18, metallic=0.0,  coat=0.20, glow=True),
        # Balloon
        "bal_red":      make_mat("S_BalRed",      0xEB463B, roughness=0.46, metallic=0.0,  coat=0.10),
        "bal_yel":      make_mat("S_BalYel",      0xFFCE38, roughness=0.46, metallic=0.0,  coat=0.10),
        "bal_blue":     make_mat("S_BalBlue",     0x3298EB, roughness=0.46, metallic=0.0,  coat=0.10),
        "bal_cream":    make_mat("S_BalCream",    0xFAF3E3, roughness=0.50, metallic=0.0,  coat=0.08),
    }


def build_scene_prop_by_id(prop_id):
    P = get_scene_palette()
    objs = []

    if prop_id == "prop:arena_barrel":
        # Chunky soft-clay explosive red/yellow oil drum (height 0.90m, radius 0.255m)
        b_lo = make_cylinder("Brl_Lo", (0, 0, 0.16), radius=0.248, depth=0.28, verts=14, bevel=0.016, mat=P["barrel_red"])
        b_md = make_cylinder("Brl_Md", (0, 0, 0.45), radius=0.252, depth=0.30, verts=14, bevel=0.012, mat=P["barrel_yel"])
        b_hi = make_cylinder("Brl_Hi", (0, 0, 0.74), radius=0.248, depth=0.28, verts=14, bevel=0.016, mat=P["barrel_red"])
        objs.extend([b_lo, b_md, b_hi])
        for k, hz in enumerate((0.05, 0.30, 0.60, 0.85)):
            hoop = make_torus(f"Brl_Hoop_{k}", (0, 0, hz), major_r=0.252, minor_r=0.022, major_seg=14, minor_seg=6, mat=P["iron_dk"])
            objs.append(hoop)
        badge = make_rounded_box("Brl_Badge", (0, -0.252, 0.45), (0.14, 0.036, 0.14), rot=(0, math.pi / 4, 0), bevel=0.010, segs=1, mat=P["barrel_red"])
        bung = make_cylinder("Brl_Bung", (0.09, -0.05, 0.895), radius=0.048, depth=0.045, verts=10, bevel=0.008, mat=P["brass"])
        objs.extend([badge, bung])
        return objs, 0.0, 0.36

    elif prop_id == "prop:arena_mine":
        # Smooth soft-clay olive proximity landmine (r=0.26m, h=0.20m)
        base = make_cone("Mn_Base", (0, 0, 0.058), r1=0.26, r2=0.21, depth=0.115, verts=14, bevel=0.018, mat=P["olive"])
        dome = make_cone("Mn_Dome", (0, 0, 0.135), r1=0.20, r2=0.13, depth=0.065, verts=14, bevel=0.014, mat=P["olive_lt"])
        cap = make_cylinder("Mn_Cap", (0, 0, 0.178), radius=0.082, depth=0.036, verts=12, bevel=0.008, mat=P["iron_dk"])
        objs.extend([base, dome, cap])
        for i in range(4):
            a = i * math.pi * 0.5 + math.pi * 0.25
            bolt = make_ellipsoid(f"Mn_Bolt_{i}", (math.cos(a) * 0.19, math.sin(a) * 0.19, 0.135), (0.032, 0.032, 0.028), segs=8, rings=6, mat=P["brass"])
            objs.append(bolt)
        return objs, 0.0, 0.22

    elif prop_id == "prop:arena_crate_heal":
        # Rounded soft-clay first-aid supply crate
        body = make_rounded_box("CrH_Body", (0, 0, 0.30), (0.56, 0.52, 0.56), bevel=0.045, segs=2, mat=P["white_med"])
        band_b = make_rounded_box("CrH_B", (0, 0, 0.055), (0.61, 0.56, 0.085), bevel=0.020, segs=1, mat=P["steel_lt"])
        band_t = make_rounded_box("CrH_T", (0, 0, 0.545), (0.61, 0.56, 0.085), bevel=0.020, segs=1, mat=P["steel_lt"])
        objs.extend([body, band_b, band_t])
        for sy in (-0.265, 0.265):
            ch = make_rounded_box(f"CrH_CH_{sy}", (0, sy, 0.30), (0.28, 0.042, 0.10), bevel=0.012, segs=1, mat=P["barrel_red"])
            cv = make_rounded_box(f"CrH_CV_{sy}", (0, sy, 0.30), (0.10, 0.042, 0.28), bevel=0.012, segs=1, mat=P["barrel_red"])
            objs.extend([ch, cv])
        return objs, 0.0, 0.35

    elif prop_id == "prop:arena_crate_ammo":
        # Chunky timber & brass riveted munitions crate
        body = make_rounded_box("CrA_Body", (0, 0, 0.30), (0.56, 0.52, 0.56), bevel=0.036, segs=2, mat=P["wood_hi"])
        rim_b = make_rounded_box("CrA_B", (0, 0, 0.055), (0.62, 0.56, 0.09), bevel=0.020, segs=1, mat=P["wood_dk"])
        rim_t = make_rounded_box("CrA_T", (0, 0, 0.545), (0.62, 0.56, 0.09), bevel=0.020, segs=1, mat=P["wood_dk"])
        objs.extend([body, rim_b, rim_t])
        for sx in (-0.275, 0.275):
            for sz in (0.06, 0.54):
                cor = make_rounded_box(f"CrA_C_{sx}_{sz}", (sx, 0, sz), (0.11, 0.58, 0.11), bevel=0.018, segs=1, mat=P["brass"])
                objs.append(cor)
        shell = make_capsule("CrA_Sh", (0, -0.27, 0.20), (0, -0.27, 0.38), radius=0.068, segs=10, mat=P["brass"])
        objs.append(shell)
        return objs, 0.0, 0.35

    elif prop_id == "prop:scene_windmill":
        # Storybook stone-and-stucco miniature windmill tower (pivot at Z=0, blade hub attaches near y=-0.46, z=1.52)
        base = make_cone("WM_Base", (0, 0, 0.26), r1=0.66, r2=0.58, depth=0.52, verts=14, bevel=0.028, mat=P["stone_mid"])
        body = make_cone("WM_Body", (0, 0, 1.04), r1=0.56, r2=0.40, depth=1.12, verts=14, bevel=0.024, mat=P["stucco"])
        ring = make_torus("WM_Ring", (0, 0, 0.52), major_r=0.58, minor_r=0.036, major_seg=14, minor_seg=6, mat=P["wood_mid"])
        roof = make_cone("WM_Roof", (0, 0, 1.84), r1=0.52, r2=0.04, depth=0.56, verts=14, bevel=0.020, mat=P["roof_red"])
        fin = make_ellipsoid("WM_Fin", (0, 0, 2.13), (0.065, 0.065, 0.075), segs=8, rings=6, mat=P["brass"])
        door = make_rounded_box("WM_Door", (0, -0.59, 0.24), (0.28, 0.14, 0.44), bevel=0.032, segs=1, mat=P["wood_dk"])
        win = make_ellipsoid("WM_Win", (0, -0.49, 0.96), (0.11, 0.06, 0.13), segs=10, rings=6, mat=P["warm_glow"])
        win_f = make_torus("WM_WinF", (0, -0.50, 0.96), major_r=0.125, minor_r=0.022, rot=(math.pi / 2, 0, 0), major_seg=12, minor_seg=6, mat=P["wood_mid"])
        hub = make_cylinder("WM_Hub", (0, -0.47, 1.48), radius=0.095, depth=0.20, rot=(math.pi / 2, 0, 0), verts=10, bevel=0.015, mat=P["wood_dk"])
        objs.extend([base, body, ring, roof, fin, door, win, win_f, hub])
        return objs, 0.0, 0.55

    elif prop_id == "prop:scene_cottage":
        # Cozy coastal Mediterranean red-roof stucco cottage for meadow distant islands
        found = make_rounded_box("Ct_Found", (0, 0, 0.12), (1.14, 0.86, 0.24), bevel=0.035, segs=1, mat=P["stone_mid"])
        wall = make_rounded_box("Ct_Wall", (0, 0, 0.56), (1.02, 0.76, 0.68), bevel=0.042, segs=2, mat=P["stucco"])
        roof_l = make_rounded_box("Ct_RoofL", (-0.28, 0, 1.04), (0.76, 0.92, 0.14), rot=(0, math.radians(-32), 0), bevel=0.030, segs=1, mat=P["roof_red"])
        roof_r = make_rounded_box("Ct_RoofR", ( 0.28, 0, 1.04), (0.76, 0.92, 0.14), rot=(0, math.radians( 32), 0), bevel=0.030, segs=1, mat=P["roof_red"])
        ridge = make_capsule("Ct_Ridge", (0, -0.44, 1.24), (0, 0.44, 1.24), radius=0.068, segs=10, mat=P["roof_terra"])
        chim = make_rounded_box("Ct_Chim", (0.30, 0.14, 1.28), (0.18, 0.18, 0.36), bevel=0.025, segs=1, mat=P["stone_dk"])
        door = make_rounded_box("Ct_Door", (-0.18, -0.39, 0.36), (0.24, 0.08, 0.42), bevel=0.022, segs=1, mat=P["wood_mid"])
        win = make_rounded_box("Ct_Win", (0.24, -0.39, 0.52), (0.22, 0.06, 0.22), bevel=0.020, segs=1, mat=P["warm_glow"])
        objs.extend([found, wall, roof_l, roof_r, ridge, chim, door, win])
        return objs, 0.0, 0.48

    elif prop_id == "prop:scene_crane":
        # Sculpted soft-clay industrial harbor gantry crane (replaces raw stick BoxGeometry!)
        foot_l = make_rounded_box("Crn_FL", (-0.68, 0, 0.14), (0.44, 0.54, 0.28), bevel=0.04, segs=1, mat=P["iron_dk"])
        foot_r = make_rounded_box("Crn_FR", ( 0.68, 0, 0.14), (0.44, 0.54, 0.28), bevel=0.04, segs=1, mat=P["iron_dk"])
        leg_l = make_capsule("Crn_LL", (-0.64, 0, 0.22), (-0.42, 0, 2.85), radius=0.115, segs=10, mat=P["rust_org"])
        leg_r = make_capsule("Crn_LR", ( 0.64, 0, 0.22), ( 0.42, 0, 2.85), radius=0.115, segs=10, mat=P["rust_org"])
        brace1 = make_capsule("Crn_Br1", (-0.56, 0, 1.05), (0.56, 0, 1.05), radius=0.065, segs=8, mat=P["steel_mid"])
        brace2 = make_capsule("Crn_Br2", (-0.48, 0, 2.00), (0.48, 0, 2.00), radius=0.065, segs=8, mat=P["steel_mid"])
        boom = make_rounded_box("Crn_Boom", (0.58, 0, 2.95), (2.75, 0.34, 0.30), bevel=0.055, segs=1, mat=P["rust_yel"])
        apex = make_cone("Crn_Apex", (0.0, 0, 3.35), r1=0.38, r2=0.10, depth=0.58, verts=8, bevel=0.025, mat=P["rust_org"])
        guy1 = make_capsule("Crn_G1", (0.0, 0, 3.55), (1.72, 0, 3.05), radius=0.024, segs=6, mat=P["iron_dk"])
        guy2 = make_capsule("Crn_G2", (0.0, 0, 3.55), (-0.68, 0, 3.05), radius=0.024, segs=6, mat=P["iron_dk"])
        cab = make_rounded_box("Crn_Cab", (0.28, -0.22, 2.58), (0.54, 0.42, 0.44), bevel=0.055, segs=1, mat=P["rust_yel"])
        cab_win = make_rounded_box("Crn_Win", (0.34, -0.43, 2.60), (0.32, 0.04, 0.20), bevel=0.012, segs=1, mat=P["warm_glow"])
        cable = make_capsule("Crn_Cbl", (1.58, 0, 2.82), (1.58, 0, 1.80), radius=0.024, segs=6, mat=P["iron_dk"])
        box = make_rounded_box("Crn_Box", (1.58, 0, 1.56), (0.76, 0.40, 0.44), bevel=0.045, segs=1, mat=P["cont_blue"])
        objs.extend([foot_l, foot_r, leg_l, leg_r, brace1, brace2, boom, apex, guy1, guy2, cab, cab_win, cable, box])
        return objs, 0.0, 0.65

    elif prop_id == "prop:scene_container":
        # Chunky rounded corrugated shipping container + industrial pressure pipe valve
        body = make_rounded_box("Cnt_Body", (0, 0, 0.42), (1.42, 0.68, 0.78), bevel=0.055, segs=2, mat=P["cont_blue"])
        top_r = make_rounded_box("Cnt_Top", (0, 0, 0.80), (1.46, 0.72, 0.08), bevel=0.022, segs=1, mat=P["steel_mid"])
        bot_r = make_rounded_box("Cnt_Bot", (0, 0, 0.05), (1.46, 0.72, 0.09), bevel=0.022, segs=1, mat=P["iron_dk"])
        objs.extend([body, top_r, bot_r])
        for rx in (-0.44, -0.15, 0.15, 0.44):
            rib = make_rounded_box(f"Cnt_Rib_{rx}", (rx, -0.34, 0.42), (0.09, 0.045, 0.62), bevel=0.015, segs=1, mat=P["steel_lt"])
            objs.append(rib)
        pipe = make_cylinder("Cnt_Pipe", (0.52, -0.10, 0.96), radius=0.08, depth=0.34, verts=10, bevel=0.015, mat=P["rust_org"])
        wheel = make_torus("Cnt_Whl", (0.52, -0.10, 1.13), major_r=0.11, minor_r=0.022, major_seg=12, minor_seg=6, mat=P["rust_yel"])
        objs.extend([pipe, wheel])
        return objs, 0.0, 0.45

    elif prop_id == "prop:scene_industrial_silo":
        # Rounded riveted industrial fuel silo + twin smokestacks + glowing control hatch
        tank = make_cylinder("Sl_Tank", (-0.25, 0, 0.78), radius=0.62, depth=1.48, verts=16, bevel=0.045, mat=P["steel_mid"])
        dome = make_ellipsoid("Sl_Dome", (-0.25, 0, 1.50), (0.60, 0.60, 0.24), segs=14, rings=8, mat=P["steel_lt"])
        band = make_torus("Sl_Band", (-0.25, 0, 0.85), major_r=0.63, minor_r=0.032, major_seg=16, minor_seg=6, mat=P["rust_yel"])
        st1 = make_cone("Sl_St1", (0.58, 0.08, 1.15), r1=0.22, r2=0.15, depth=2.24, verts=12, bevel=0.020, mat=P["iron_dk"])
        st1_r = make_cylinder("Sl_St1R", (0.58, 0.08, 1.98), radius=0.175, depth=0.22, verts=12, bevel=0.012, mat=P["cont_red"])
        st2 = make_cone("Sl_St2", (0.98, -0.06, 0.88), r1=0.18, r2=0.13, depth=1.70, verts=12, bevel=0.018, mat=P["iron_dk"])
        st2_r = make_cylinder("Sl_St2R", (0.98, -0.06, 1.48), radius=0.15, depth=0.18, verts=12, bevel=0.012, mat=P["rust_org"])
        win = make_rounded_box("Sl_Win", (-0.25, -0.62, 0.56), (0.28, 0.06, 0.22), bevel=0.018, segs=1, mat=P["warm_glow"])
        objs.extend([tank, dome, band, st1, st1_r, st2, st2_r, win])
        return objs, 0.0, 0.55

    elif prop_id == "prop:scene_snow_pine":
        # Plush snow-draped alpine soft-clay spruce tree
        trunk = make_cone("SPn_Tr", (0, 0, 0.22), r1=0.13, r2=0.085, depth=0.44, verts=10, bevel=0.014, mat=P["wood_dk"])
        objs.append(trunk)
        tiers = [
            (0.48, 0.55, 0.42, P["spruce_dk"]),
            (0.84, 0.44, 0.38, P["spruce_mid"]),
            (1.16, 0.32, 0.34, P["spruce_mid"]),
        ]
        for k, (tz, rad, h, mat_f) in enumerate(tiers):
            bell = build_loft_z(f"SPn_T{k}", [
                (tz - h * 0.32, 0.0, rad * 0.72, rad * 0.72, rad * 0.72),
                (tz - h * 0.12, 0.0, rad * 1.00, rad * 1.00, rad * 1.00),
                (tz + h * 0.22, 0.0, rad * 0.76, rad * 0.76, rad * 0.76),
                (tz + h * 0.58, 0.0, rad * 0.16, rad * 0.16, rad * 0.16),
            ], n_seg=12, mat=mat_f)
            objs.append(bell)
            # Soft cream-white snow cap nestled onto upper rim of each foliage tier!
            snow = build_loft_z(f"SPn_S{k}", [
                (tz + h * 0.05, 0.0, rad * 0.96, rad * 0.96, rad * 0.96),
                (tz + h * 0.26, 0.0, rad * 0.80, rad * 0.80, rad * 0.80),
                (tz + h * 0.62, 0.0, rad * 0.18, rad * 0.18, rad * 0.18),
            ], n_seg=12, mat=P["snow_hi"])
            objs.append(snow)
        top_puff = make_ellipsoid("SPn_Top", (0, 0, 1.40), (0.12, 0.12, 0.11), segs=10, rings=6, mat=P["snow_hi"])
        objs.append(top_puff)
        return objs, 0.0, 0.50

    elif prop_id == "prop:scene_ice_crystal":
        # Faceted-yet-beveled glowing glacial crystal cluster
        specs = [
            (0.0,   0.0,  0.54, 0.16, 1.08, (0.04, 0.08, 0.2),  P["ice_hi"]),
            (-0.22, 0.04, 0.36, 0.12, 0.74, (0.05, -0.32, 0.8), P["ice_mid"]),
            ( 0.20, -0.05,0.34, 0.11, 0.68, (-0.08, 0.35, -0.4), P["ice_hi"]),
            ( 0.03, 0.14, 0.24, 0.09, 0.46, (0.28, 0.12, 1.1),  P["ice_glow"]),
        ]
        for k, (x, y, z, r, h, rot, mat_c) in enumerate(specs):
            c = make_cone(f"IC_{k}", (x, y, z), r1=r, r2=r * 0.28, depth=h, rot=rot, verts=6, bevel=0.018, mat=mat_c)
            objs.append(c)
        base = make_ellipsoid("IC_Base", (0, 0, 0.08), (0.36, 0.28, 0.12), segs=10, rings=6, mat=P["snow_sh"])
        objs.append(base)
        return objs, 0.0, 0.38

    elif prop_id == "prop:scene_igloo":
        # Rounded storybook snow igloo with arched tunnel entry and warm glowing interior!
        dome = make_ellipsoid("Ig_Dome", (0, 0.06, 0.12), (0.72, 0.72, 0.62), segs=16, rings=10, mat=P["snow_hi"])
        for v in dome.data.vertices:
            if v.co.z < 0.0:
                v.co.z = 0.0
        dome.data.update()
        band1 = make_torus("Ig_B1", (0, 0.06, 0.26), major_r=0.70, minor_r=0.025, major_seg=16, minor_seg=6, mat=P["snow_sh"])
        band2 = make_torus("Ig_B2", (0, 0.06, 0.50), major_r=0.56, minor_r=0.022, major_seg=16, minor_seg=6, mat=P["snow_sh"])
        tunnel = make_cylinder("Ig_Tun", (0, -0.62, 0.20), radius=0.27, depth=0.46, rot=(math.pi / 2, 0, 0), verts=14, bevel=0.028, mat=P["snow_hi"])
        for v in tunnel.data.vertices:
            if v.co.z < 0.0:
                v.co.z = 0.0
        tunnel.data.update()
        arch_rim = make_torus("Ig_Rim", (0, -0.84, 0.20), major_r=0.24, minor_r=0.045, rot=(math.pi / 2, 0, 0), major_seg=14, minor_seg=6, mat=P["snow_sh"])
        for v in arch_rim.data.vertices:
            if v.co.z < 0.0:
                v.co.z = 0.0
        arch_rim.data.update()
        glow = make_ellipsoid("Ig_Glow", (0, -0.86, 0.19), (0.19, 0.05, 0.18), segs=10, rings=6, mat=P["warm_glow"])
        objs.extend([dome, band1, band2, tunnel, arch_rim, glow])
        return objs, 0.0, 0.45

    elif prop_id == "prop:scene_cactus":
        # Plump, lovable soft-clay saguaro desert cactus with sunny yellow blossom!
        stem = make_capsule("Cac_Main", (0, 0, 0.14), (0, 0, 1.18), radius=0.165, segs=12, mat=P["cactus_mid"])
        arm_l1 = make_capsule("Cac_L1", (-0.12, 0, 0.56), (-0.36, 0, 0.58), radius=0.115, segs=10, mat=P["cactus_hi"])
        arm_l2 = make_capsule("Cac_L2", (-0.36, 0, 0.58), (-0.36, 0, 0.96), radius=0.110, segs=10, mat=P["cactus_hi"])
        arm_r1 = make_capsule("Cac_R1", ( 0.12, 0, 0.72), ( 0.34, 0, 0.74), radius=0.105, segs=10, mat=P["cactus_hi"])
        arm_r2 = make_capsule("Cac_R2", ( 0.34, 0, 0.74), ( 0.34, 0, 1.06), radius=0.100, segs=10, mat=P["cactus_hi"])
        flower = make_ellipsoid("Cac_Flw", (0, 0, 1.35), (0.10, 0.10, 0.075), segs=10, rings=6, mat=P["flower_yel"])
        peb = make_ellipsoid("Cac_Peb", (0.16, -0.10, 0.05), (0.15, 0.12, 0.075), segs=8, rings=6, mat=P["sandstone_dk"])
        objs.extend([stem, arm_l1, arm_l2, arm_r1, arm_r2, flower, peb])
        return objs, 0.0, 0.42

    elif prop_id == "prop:scene_obelisk":
        # Weathered soft-clay desert sandstone obelisk with stepped plinth & gleaming golden pyramidion!
        step1 = make_rounded_box("Ob_S1", (0, 0, 0.08), (0.76, 0.76, 0.16), bevel=0.028, segs=1, mat=P["sandstone_dk"])
        step2 = make_rounded_box("Ob_S2", (0, 0, 0.22), (0.56, 0.56, 0.14), bevel=0.024, segs=1, mat=P["sandstone"])
        shaft = make_cone("Ob_Sh", (0, 0, 1.06), r1=0.28, r2=0.17, depth=1.56, rot=(0, 0, math.pi / 4), verts=4, bevel=0.032, mat=P["sandstone"])
        collar = make_rounded_box("Ob_Col", (0, 0, 1.80), (0.28, 0.28, 0.07), bevel=0.014, segs=1, mat=P["sandstone_dk"])
        tip = make_cone("Ob_Tip", (0, 0, 2.02), r1=0.19, r2=0.015, depth=0.38, rot=(0, 0, math.pi / 4), verts=4, bevel=0.012, mat=P["gold_cap"])
        objs.extend([step1, step2, shaft, collar, tip])
        return objs, 0.0, 0.50

    elif prop_id == "prop:scene_sakura_tree":
        # Graceful twisted dark-wood trunk + dreamy puffy soft-clay cloud-like cherry blossom canopy!
        tr1 = make_capsule("Sak_T1", (0.0, 0.0, 0.06), (0.10, 0.0, 0.62), radius=0.145, segs=10, mat=P["wood_dk"])
        tr2 = make_capsule("Sak_T2", (0.10, 0.0, 0.58), (-0.18, 0.02, 1.04), radius=0.095, segs=10, mat=P["wood_dk"])
        tr3 = make_capsule("Sak_T3", (0.08, 0.0, 0.60), ( 0.34, -0.02, 1.00), radius=0.085, segs=10, mat=P["wood_dk"])
        objs.extend([tr1, tr2, tr3])
        puffs = [
            ( 0.00,  0.00, 1.34, 0.56, 0.44, 0.38, P["sakura_hi"]),
            (-0.46,  0.04, 1.14, 0.42, 0.36, 0.32, P["sakura_mid"]),
            ( 0.48, -0.03, 1.10, 0.40, 0.34, 0.30, P["sakura_mid"]),
            (-0.18, -0.14, 1.48, 0.36, 0.30, 0.26, P["sakura_lt"]),
            ( 0.26,  0.12, 1.44, 0.34, 0.28, 0.26, P["sakura_lt"]),
            ( 0.02,  0.16, 1.12, 0.38, 0.30, 0.26, P["sakura_hi"]),
        ]
        for k, (x, y, z, rx, ry, rz, m) in enumerate(puffs):
            p = make_ellipsoid(f"Sak_P{k}", (x, y, z), (rx, ry, rz), segs=12, rings=8, mat=m)
            objs.append(p)
        return objs, 0.0, 0.55

    elif prop_id == "prop:scene_torii":
        # Iconic vermilion soft-clay Torii shrine gate with dark curved eaves + stone lantern
        for sgn in (-1.0, 1.0):
            base = make_cylinder(f"Tor_B{sgn}", (sgn * 0.54, 0, 0.12), radius=0.125, depth=0.24, verts=10, bevel=0.020, mat=P["slate_roof"])
            post = make_capsule(f"Tor_P{sgn}", (sgn * 0.54, 0, 0.16), (sgn * 0.48, 0, 1.54), radius=0.088, segs=10, mat=P["torii_red"])
            objs.extend([base, post])
        nuki = make_rounded_box("Tor_Nuki", (0, 0, 1.24), (1.38, 0.12, 0.12), bevel=0.026, segs=1, mat=P["torii_red"])
        kasagi = make_rounded_box("Tor_Kas", (0, 0, 1.52), (1.66, 0.20, 0.14), bevel=0.034, segs=1, mat=P["torii_red"])
        cap = make_rounded_box("Tor_Cap", (0, 0, 1.62), (1.76, 0.24, 0.10), bevel=0.028, segs=1, mat=P["slate_roof"])
        plaque = make_rounded_box("Tor_Plq", (0, -0.02, 1.38), (0.20, 0.14, 0.22), bevel=0.020, segs=1, mat=P["slate_roof"])
        plaque_g = make_rounded_box("Tor_PlqG", (0, -0.095, 1.38), (0.10, 0.025, 0.14), bevel=0.006, segs=1, mat=P["gold_cap"])
        # Cute stone lantern beside gate
        l_post = make_cylinder("Tor_LP", (0.94, -0.06, 0.24), radius=0.08, depth=0.48, verts=8, bevel=0.014, mat=P["stone_mid"])
        l_glow = make_rounded_box("Tor_LG", (0.94, -0.06, 0.56), (0.18, 0.18, 0.18), bevel=0.025, segs=1, mat=P["warm_glow"])
        l_hat = make_cone("Tor_LH", (0.94, -0.06, 0.72), r1=0.22, r2=0.04, depth=0.18, verts=8, bevel=0.016, mat=P["stone_dk"])
        objs.extend([nuki, kasagi, cap, plaque, plaque_g, l_post, l_glow, l_hat])
        return objs, 0.0, 0.50

    elif prop_id == "prop:scene_magma_spire":
        # Sculpted basalt volcanic rock cluster with glowing molten crystal heart
        s1 = make_cone("Mg_S1", (0.0, 0.0, 0.62), r1=0.34, r2=0.14, depth=1.24, verts=7, bevel=0.032, mat=P["basalt_dk"])
        s2 = make_cone("Mg_S2", (-0.30, 0.04, 0.36), r1=0.24, r2=0.11, depth=0.72, rot=(0.06, -0.24, 0.3), verts=7, bevel=0.024, mat=P["basalt_mid"])
        s3 = make_cone("Mg_S3", ( 0.28, -0.04, 0.42), r1=0.22, r2=0.09, depth=0.84, rot=(-0.05, 0.22, -0.4), verts=7, bevel=0.024, mat=P["basalt_mid"])
        core = make_cone("Mg_Core", (0.04, -0.18, 0.46), r1=0.14, r2=0.03, depth=0.68, rot=(0.12, 0.08, 0.0), verts=6, bevel=0.015, mat=P["lava_glow"])
        core2 = make_cone("Mg_Core2", (-0.18, -0.14, 0.28), r1=0.10, r2=0.02, depth=0.42, rot=(0.10, -0.26, 0.0), verts=6, bevel=0.012, mat=P["lava_glow"])
        objs.extend([s1, s2, s3, core, core2])
        return objs, 0.0, 0.42

    elif prop_id == "prop:scene_balloon":
        # Storybook striped soft-clay hot-air balloon drifting through the sky!
        # Built as 6 plump alternating colored balloon gores around Z (center Z=1.35)
        n_gores = 8
        gore_mats = [P["bal_red"], P["bal_cream"], P["bal_yel"], P["bal_cream"], P["bal_blue"], P["bal_cream"], P["bal_yel"], P["bal_cream"]]
        for i in range(n_gores):
            a = (i / n_gores) * math.pi * 2.0
            gx = math.cos(a) * 0.22
            gy = math.sin(a) * 0.22
            gore = make_ellipsoid(
                f"Bal_G{i}",
                (gx, gy, 1.38),
                (0.46, 0.46, 0.68),
                segs=10, rings=8,
                mat=gore_mats[i],
            )
            # Taper bottom of balloon gently toward throat
            for v in gore.data.vertices:
                if v.co.z < 1.32:
                    t = max(0.0, min(1.0, (1.32 - v.co.z) / 0.68))
                    shrink = 1.0 - 0.56 * (t ** 1.35)
                    v.co.x *= shrink
                    v.co.y *= shrink
            gore.data.update()
            objs.append(gore)
        collar = make_torus("Bal_Col", (0, 0, 0.72), major_r=0.22, minor_r=0.038, major_seg=14, minor_seg=6, mat=P["bal_red"])
        burner = make_ellipsoid("Bal_Burn", (0, 0, 0.64), (0.10, 0.10, 0.09), segs=8, rings=6, mat=P["warm_glow"])
        basket = make_rounded_box("Bal_Bsk", (0, 0, 0.20), (0.36, 0.36, 0.32), bevel=0.048, segs=1, mat=P["wood_mid"])
        rim = make_torus("Bal_Rim", (0, 0, 0.35), major_r=0.20, minor_r=0.028, major_seg=12, minor_seg=6, mat=P["wood_hi"])
        for sx in (-0.14, 0.14):
            for sy in (-0.14, 0.14):
                rope = make_capsule(f"Bal_R_{sx}_{sy}", (sx, sy, 0.36), (sx * 1.25, sy * 1.25, 0.72), radius=0.014, segs=6, mat=P["wood_dk"])
                objs.append(rope)
        objs.extend([collar, burner, basket, rim])
        return objs, None, 0.45

    raise ValueError(f"Unknown scene prop id: {prop_id}")


def pack_scene_prop(objs, ground_z=0.0, ao_dist=0.45):
    out = {}
    ao_bvh = build_ao_bvh(objs)
    solid = extract_part_geometry(
        objs, pivot_bl=(0.0, 0.0, 0.0), scale=1.0, solid_only=True,
        ao_bvh=ao_bvh, ao_ground_z=ground_z, ao_dist=ao_dist,
    )
    glow = extract_part_geometry(objs, pivot_bl=(0.0, 0.0, 0.0), scale=1.0, glow_only=True)
    if solid is not None:
        out["solid"] = solid
    if glow is not None:
        out["glow"] = glow
    return out


ALL_SCENE_PROP_IDS = [
    "prop:arena_barrel",
    "prop:arena_mine",
    "prop:arena_crate_heal",
    "prop:arena_crate_ammo",
    "prop:scene_windmill",
    "prop:scene_cottage",
    "prop:scene_crane",
    "prop:scene_container",
    "prop:scene_industrial_silo",
    "prop:scene_snow_pine",
    "prop:scene_ice_crystal",
    "prop:scene_igloo",
    "prop:scene_cactus",
    "prop:scene_obelisk",
    "prop:scene_sakura_tree",
    "prop:scene_torii",
    "prop:scene_magma_spire",
    "prop:scene_balloon",
]
