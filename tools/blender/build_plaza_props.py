"""
Blender 5.2 Sculpted Soft-Clay Miniature Diorama Props for QuackBoom Plaza & Battle Islands.
Replaces crude 2010 BoxGeometry blocks with Nintendo / Escape-from-Duckov tactile clay props,
all baked with 48-ray BVH Per-Vertex Ambient Occlusion and exported into `duckov_pack.bin` (DKV2).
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
    make_ellipsoid,
    make_cylinder,
    make_cone,
    make_rounded_box,
    make_capsule,
    make_torus,
    build_loft_z,
    build_tube_along_points,
    build_ao_bvh,
    extract_part_geometry,
)


def get_prop_palette():
    return {
        "stone_hi":    make_mat("P_StoneHi",     0xE8DEC9, roughness=0.72, metallic=0.0, coat=0.02),
        "stone_mid":   make_mat("P_StoneMid",    0xCBBCA5, roughness=0.76, metallic=0.0, coat=0.02),
        "stone_dk":    make_mat("P_StoneDk",     0x8F816E, roughness=0.80, metallic=0.0, coat=0.02),
        "slate_deck":  make_mat("P_SlateDeck",   0x35485C, roughness=0.56, metallic=0.14, coat=0.10),
        "slate_dk":    make_mat("P_SlateDk",     0x233142, roughness=0.52, metallic=0.18, coat=0.10),
        "brass":       make_mat("P_Brass",       0xE6B538, roughness=0.28, metallic=0.78, coat=0.20),
        "brass_dk":    make_mat("P_BrassDk",     0xA87822, roughness=0.34, metallic=0.72, coat=0.12),
        "steel":       make_mat("P_Steel",       0x48628A, roughness=0.32, metallic=0.72, coat=0.16),
        "steel_dk":    make_mat("P_SteelDk",     0x223454, roughness=0.38, metallic=0.68, coat=0.12),
        "cyan_glow":   make_mat("P_CyanGlow",    0x44EAFF, roughness=0.12, metallic=0.0, coat=0.40, glow=True),
        "warm_glow":   make_mat("P_WarmGlow",    0xFFE594, roughness=0.12, metallic=0.0, coat=0.40, glow=True),
        "wood_hi":     make_mat("P_WoodHi",      0xC99056, roughness=0.62, metallic=0.0, coat=0.04),
        "wood_mid":    make_mat("P_WoodMid",     0x9C6535, roughness=0.66, metallic=0.0, coat=0.04),
        "wood_dk":     make_mat("P_WoodDk",      0x6E4220, roughness=0.70, metallic=0.0, coat=0.03),
        "bark_a":      make_mat("P_BarkA",       0x996236, roughness=0.74, metallic=0.0, coat=0.02),
        "bark_b":      make_mat("P_BarkB",       0xB07544, roughness=0.72, metallic=0.0, coat=0.02),
        "coconut":     make_mat("P_Coconut",     0x5E381B, roughness=0.46, metallic=0.0, coat=0.14),
        "leaf_hi":     make_mat("P_LeafHi",      0x6BC44B, roughness=0.52, metallic=0.0, coat=0.08),
        "leaf_mid":    make_mat("P_LeafMid",     0x499E38, roughness=0.56, metallic=0.0, coat=0.06),
        "leaf_dk":     make_mat("P_LeafDk",      0x317A2B, roughness=0.60, metallic=0.0, coat=0.04),
        "pine_hi":     make_mat("P_PineHi",      0x58B442, roughness=0.56, metallic=0.0, coat=0.06),
        "pine_mid":    make_mat("P_PineMid",     0x3F9435, roughness=0.60, metallic=0.0, coat=0.04),
        "pine_dk":     make_mat("P_PineDk",      0x2D732A, roughness=0.64, metallic=0.0, coat=0.04),
        "canvas_crm":  make_mat("P_CanvasCream", 0xF5EBD4, roughness=0.74, metallic=0.0, coat=0.02),
        "canvas_red":  make_mat("P_CanvasRed",   0xD93E34, roughness=0.66, metallic=0.0, coat=0.04),
        "tent_inside": make_mat("P_TentInside",  0x3B2A20, roughness=0.88, metallic=0.0, coat=0.00),
        "olive_crate": make_mat("P_OliveCrate",  0x5A7442, roughness=0.58, metallic=0.06, coat=0.04),
        "hull_red":    make_mat("P_HullRed",     0xCF462E, roughness=0.44, metallic=0.04, coat=0.14),
        "iron_dk":     make_mat("P_IronDk",      0x2C3544, roughness=0.42, metallic=0.62, coat=0.08),
        "sand_warm":   make_mat("P_SandWarm",    0xE8D2A6, roughness=0.78, metallic=0.0, coat=0.02),
    }


def _make_curved_palm_frond(name, mat_hi, mat_mid):
    """Build one smooth arched soft-clay tropical palm leaf blade with central rib."""
    bm = bmesh.new()
    # Profile along +X (length ~1.12m), gently arching up then drooping down, curved cross-section!
    stations = [
        (0.00, 0.00, 0.040, 0.020),
        (0.18, 0.09, 0.115, 0.024),
        (0.42, 0.14, 0.162, 0.024),
        (0.68, 0.10, 0.148, 0.020),
        (0.92, -0.02, 0.102, 0.016),
        (1.12, -0.17, 0.036, 0.010),
    ]
    rings = []
    # Cross section: 6 points forming soft beveled diamond-arch leaf blade
    for (x, z, hw, th) in stations:
        r = [
            bm.verts.new((x,  0.0, z + th * 1.15)),       # top central spine
            bm.verts.new((x,  hw * 0.55, z + th * 0.35)), # left mid
            bm.verts.new((x,  hw,        z - th * 0.65)), # left edge droop
            bm.verts.new((x,  0.0,       z - th * 0.90)), # bottom spine
            bm.verts.new((x, -hw,        z - th * 0.65)), # right edge droop
            bm.verts.new((x, -hw * 0.55, z + th * 0.35)), # right mid
        ]
        rings.append(r)

    n = 6
    for i in range(len(rings) - 1):
        r0, r1 = rings[i], rings[i + 1]
        for k in range(n):
            nk = (k + 1) % n
            bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
    # Cap base & tip
    c0 = bm.verts.new((-0.02, 0.0, 0.0))
    c1 = bm.verts.new((1.18, 0.0, -0.22))
    for k in range(n):
        nk = (k + 1) % n
        bm.faces.new((rings[0][nk], rings[0][k], c0))
        bm.faces.new((rings[-1][k], rings[-1][nk], c1))

    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name + "_Mesh")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    set_smooth(obj)
    assign_mat(obj, mat_hi)
    return obj


def build_prop_by_id(prop_id):
    P = get_prop_palette()
    objs = []

    if prop_id == "prop:plaza_turntable":
        # Tactile brushed-brass & stone-slate champion turntable (top deck Z = 0.245, receives sharp duck shadows!)
        base_stone = make_cylinder("TT_BaseStone", (0, 0, 0.055), radius=1.06, depth=0.11, verts=16, bevel=0.028, mat=P["stone_mid"])
        step_brass = make_cylinder("TT_StepBrass", (0, 0, 0.135), radius=0.92, depth=0.095, verts=16, bevel=0.022, mat=P["brass_dk"])
        rim_brass = make_torus("TT_RimBrass", (0, 0, 0.215), major_r=0.77, minor_r=0.068, major_seg=28, minor_seg=12, mat=P["brass"])
        # Smooth matte slate-navy standing surface (top at Z=0.245) — contrasts white duck & catches soft shadow!
        deck = make_cylinder("TT_SlateDeck", (0, 0, 0.205), radius=0.73, depth=0.080, verts=28, bevel=0.014, mat=P["slate_deck"])
        inner_inlay = make_cylinder("TT_InnerDeck", (0, 0, 0.214), radius=0.54, depth=0.068, verts=28, bevel=0.010, mat=P["slate_dk"])
        # Subtle elegant recessed turquoise crystal accent ring (NOT a blinding pancake!)
        glow_ring = make_torus("TT_GlowRing", (0, 0, 0.246), major_r=0.56, minor_r=0.016, major_seg=28, minor_seg=8, mat=P["cyan_glow"])
        objs.extend([base_stone, step_brass, rim_brass, deck, inner_inlay, glow_ring])
        # 8 decorative rounded brass bolts around the bezel
        for i in range(8):
            a = (i / 8.0) * math.pi * 2.0 + math.pi / 8.0
            bx, by = math.cos(a) * 0.77, math.sin(a) * 0.77
            bolt = make_ellipsoid(f"TT_Bolt_{i}", (bx, by, 0.278), (0.042, 0.042, 0.024), segs=10, rings=6, mat=P["brass"])
            objs.append(bolt)
        return objs, 0.0, 0.40

    elif prop_id == "prop:plaza_hangar_pad":
        # Sleek brushed steel & cobalt showcase turntable for B1 Wardrobe (top deck Z = 0.245)
        base_dk = make_cylinder("HP_Base", (0, 0, 0.055), radius=0.98, depth=0.11, verts=24, bevel=0.025, mat=P["steel_dk"])
        step_mid = make_cylinder("HP_Step", (0, 0, 0.140), radius=0.84, depth=0.09, verts=24, bevel=0.020, mat=P["steel"])
        bezel = make_torus("HP_Bezel", (0, 0, 0.215), major_r=0.73, minor_r=0.058, major_seg=28, minor_seg=12, mat=P["steel"])
        deck = make_cylinder("HP_Deck", (0, 0, 0.205), radius=0.70, depth=0.080, verts=28, bevel=0.012, mat=P["slate_dk"])
        glow_ring = make_torus("HP_Glow", (0, 0, 0.248), major_r=0.58, minor_r=0.015, major_seg=28, minor_seg=8, mat=P["cyan_glow"])
        glow_outer = make_torus("HP_GlowOut", (0, 0, 0.115), major_r=0.88, minor_r=0.012, major_seg=28, minor_seg=8, mat=P["cyan_glow"])
        objs.extend([base_dk, step_mid, bezel, deck, glow_ring, glow_outer])
        for i in range(8):
            a = (i / 8.0) * math.pi * 2.0
            lug = make_rounded_box(
                f"HP_Lug_{i}",
                (math.cos(a) * 0.74, math.sin(a) * 0.74, 0.252),
                (0.08, 0.055, 0.042),
                rot=(0.0, 0.0, a),
                bevel=0.010, segs=2, mat=P["brass"],
            )
            objs.append(lug)
        return objs, 0.0, 0.36

    elif prop_id == "prop:plaza_stone_pad":
        # Rounded coastal limestone & timber stepping dais for rear squad teammates (top at Z = 0.32)
        base = make_cylinder("SP_Base", (0, 0, 0.085), radius=0.60, depth=0.17, verts=16, bevel=0.036, mat=P["stone_mid"])
        top_stone = make_cylinder("SP_Top", (0, 0, 0.225), radius=0.50, depth=0.14, verts=16, bevel=0.030, mat=P["stone_hi"])
        wood_cap = make_cylinder("SP_Wood", (0, 0, 0.300), radius=0.43, depth=0.042, verts=20, bevel=0.014, mat=P["wood_hi"])
        brass_ring = make_torus("SP_Ring", (0, 0, 0.290), major_r=0.45, minor_r=0.018, major_seg=20, minor_seg=8, mat=P["brass_dk"])
        p1 = make_ellipsoid("SP_Peb1", (-0.54, -0.34, 0.055), (0.14, 0.11, 0.075), rot=(0.1, -0.1, 0.4), segs=12, rings=8, mat=P["stone_dk"])
        p2 = make_ellipsoid("SP_Peb2", ( 0.48, -0.38, 0.042), (0.10, 0.08, 0.058), rot=(-0.1, 0.1, -0.5), segs=10, rings=6, mat=P["stone_mid"])
        objs.extend([base, top_stone, wood_cap, brass_ring, p1, p2])
        return objs, 0.0, 0.35

    elif prop_id == "prop:plaza_palm":
        # Lush sculpted soft-clay curved tropical palm tree!
        n_segs = 9
        prev_pt = Vector((0.0, 0.0, 0.0))
        crown_pt = Vector((0.0, 0.0, 0.0))
        for i in range(n_segs):
            t0 = i / n_segs
            t1 = (i + 1) / n_segs
            tm = (t0 + t1) * 0.5
            x = (tm ** 1.45) * 0.58
            y = math.sin(tm * 1.8) * 0.06
            z = tm * 2.02
            p0 = Vector(((t0 ** 1.45) * 0.58, math.sin(t0 * 1.8) * 0.06, t0 * 2.02))
            p1 = Vector(((t1 ** 1.45) * 0.58, math.sin(t1 * 1.8) * 0.06, t1 * 2.02))
            seg_dir = (p1 - p0).normalized()
            r_lo = 0.165 - t0 * 0.068
            r_hi = 0.165 - t1 * 0.068
            ring = make_cone(
                f"PalmTrunk_{i}",
                (x, y, z),
                r1=r_lo * 1.06,
                r2=r_hi * 0.94,
                depth=(p1 - p0).length * 1.12,
                rot=seg_dir.to_track_quat('Z', 'Y').to_euler(),
                verts=14,
                bevel=0.018,
                mat=P["bark_a"] if i % 2 == 0 else P["bark_b"],
            )
            objs.append(ring)
            crown_pt = p1

        # 3 plump glossy coconuts tucked under palm crown
        for k, ang in enumerate([0.4, 2.5, 4.6]):
            cx = crown_pt.x + math.cos(ang) * 0.115
            cy = crown_pt.y + math.sin(ang) * 0.115
            cz = crown_pt.z - 0.075
            coco = make_ellipsoid(f"PalmCoco_{k}", (cx, cy, cz), (0.088, 0.088, 0.098), segs=12, rings=8, mat=P["coconut"])
            objs.append(coco)

        # 9 graceful curved palm fronds in 2 lush staggered whorls
        frond_specs = [
            (0.0,  0.10, 1.02, True),
            (1.05, 0.16, 0.96, False),
            (2.10, 0.08, 1.04, True),
            (3.15, 0.14, 0.98, False),
            (4.20, 0.10, 1.02, True),
            (5.25, 0.15, 0.96, False),
            # Upper bright inner crown fronds
            (0.55, 0.44, 0.76, True),
            (2.65, 0.42, 0.78, True),
            (4.75, 0.46, 0.74, True),
        ]
        for k, (yaw, pitch_up, sc, bright) in enumerate(frond_specs):
            fr = _make_curved_palm_frond(f"PalmFrond_{k}", P["leaf_hi"] if bright else P["leaf_mid"], P["leaf_dk"])
            fr.scale = (sc, sc, sc)
            fr.location = (crown_pt.x, crown_pt.y, crown_pt.z + 0.02)
            fr.rotation_euler = (0.0, -pitch_up, yaw)
            apply_transform(fr, loc=True, rot=True, scale=True)
            objs.append(fr)

        return objs, 0.0, 0.55

    elif prop_id == "prop:plaza_tent":
        # Cozy coastal red-and-cream striped rounded canvas pavilion + wooden supply crate + olive keg
        # Tucked neatly beneath the 40-deg sloped roof so walls never clip through roof stripes!
        inner = make_rounded_box("Tent_Inner", (0.0, 0.04, 0.22), (0.62, 0.78, 0.44), bevel=0.05, segs=2, mat=P["tent_inside"])
        back_wall = make_rounded_box("Tent_Back", (0.0, 0.38, 0.22), (0.68, 0.14, 0.42), bevel=0.04, segs=2, mat=P["canvas_crm"])
        side_l = make_rounded_box("Tent_SideL", (-0.31, 0.04, 0.19), (0.10, 0.78, 0.36), bevel=0.03, segs=2, mat=P["canvas_crm"])
        side_r = make_rounded_box("Tent_SideR", ( 0.31, 0.04, 0.19), (0.10, 0.78, 0.36), bevel=0.03, segs=2, mat=P["canvas_crm"])
        objs.extend([inner, back_wall, side_l, side_r])

        # Rounded wooden ridge pole + front/back stakes
        ridge = make_capsule("Tent_Ridge", (0.0, -0.52, 0.78), (0.0, 0.52, 0.78), radius=0.040, segs=12, mat=P["wood_mid"])
        pole_f = make_capsule("Tent_PoleF", (0.0, -0.48, 0.02), (0.0, -0.48, 0.82), radius=0.030, segs=10, mat=P["wood_dk"])
        pole_b = make_capsule("Tent_PoleB", (0.0,  0.48, 0.02), (0.0,  0.48, 0.82), radius=0.030, segs=10, mat=P["wood_dk"])
        objs.extend([ridge, pole_f, pole_b])

        # 5 plump alternating coral-red & cream striped canvas roof panels on both slopes
        for side in (-1.0, 1.0):
            for s in range(5):
                sy = -0.38 + s * 0.19
                mat_s = P["canvas_red"] if s % 2 == 0 else P["canvas_crm"]
                panel = make_rounded_box(
                    f"Tent_Roof_{side}_{s}",
                    (side * 0.26, sy, 0.56),
                    (0.68, 0.195, 0.090),
                    rot=(0.0, side * math.radians(40.0), 0.0),
                    bevel=0.026, segs=2, mat=mat_s,
                )
                scallop = make_ellipsoid(
                    f"Tent_Scallop_{side}_{s}",
                    (side * 0.49, sy, 0.34),
                    (0.052, 0.094, 0.060),
                    segs=10, rings=6, mat=mat_s,
                )
                objs.extend([panel, scallop])

        # Cute rounded wooden supply crate + olive tactical barrel tucked beside tent
        crate = make_rounded_box("Tent_Crate", (0.72, -0.22, 0.17), (0.34, 0.34, 0.34), rot=(0, 0, 0.22), bevel=0.028, segs=2, mat=P["wood_hi"])
        crate_lid = make_rounded_box("Tent_CrateLid", (0.72, -0.22, 0.345), (0.37, 0.37, 0.055), rot=(0, 0, 0.22), bevel=0.018, segs=2, mat=P["wood_mid"])
        keg = make_cylinder("Tent_Keg", (0.52, -0.52, 0.16), radius=0.135, depth=0.32, verts=16, bevel=0.024, mat=P["olive_crate"])
        keg_b1 = make_torus("Tent_KegB1", (0.52, -0.52, 0.24), major_r=0.138, minor_r=0.012, major_seg=16, minor_seg=6, mat=P["iron_dk"])
        keg_b2 = make_torus("Tent_KegB2", (0.52, -0.52, 0.08), major_r=0.138, minor_r=0.012, major_seg=16, minor_seg=6, mat=P["iron_dk"])
        objs.extend([crate, crate_lid, keg, keg_b1, keg_b2])
        return objs, 0.0, 0.50

    elif prop_id == "prop:plaza_lighthouse":
        # Sculpted coastal sea-rock islet + smooth striped red-and-white miniature lighthouse + warm lantern beacon
        rock1 = make_ellipsoid("LH_Rock1", (0.0, 0.0, 0.16), (0.98, 0.72, 0.36), segs=16, rings=10, mat=P["stone_mid"])
        rock2 = make_ellipsoid("LH_Rock2", (-0.52, 0.12, 0.12), (0.56, 0.44, 0.26), segs=12, rings=8, mat=P["stone_dk"])
        turf = make_ellipsoid("LH_Turf", (0.02, -0.02, 0.38), (0.86, 0.62, 0.16), segs=16, rings=8, mat=P["leaf_mid"])
        objs.extend([rock1, rock2, turf])

        # Smooth tapered lighthouse tower rings (cream / red / cream / red)
        tower_bands = [
            (0.56, 0.24, 0.22, 0.26, P["canvas_crm"]),
            (0.80, 0.22, 0.20, 0.24, P["canvas_red"]),
            (1.02, 0.20, 0.18, 0.22, P["canvas_crm"]),
            (1.22, 0.18, 0.17, 0.18, P["canvas_red"]),
        ]
        for k, (tz, r1, r2, h, mat_t) in enumerate(tower_bands):
            seg = make_cone(f"LH_Tower_{k}", (0.10, 0.0, tz), r1=r1, r2=r2, depth=h, verts=18, bevel=0.012, mat=mat_t)
            objs.append(seg)

        gallery = make_cylinder("LH_Gallery", (0.10, 0.0, 1.33), radius=0.23, depth=0.06, verts=18, bevel=0.015, mat=P["iron_dk"])
        beacon = make_cylinder("LH_Beacon", (0.10, 0.0, 1.45), radius=0.145, depth=0.18, verts=16, bevel=0.012, mat=P["warm_glow"])
        dome = make_ellipsoid("LH_Dome", (0.10, 0.0, 1.56), (0.19, 0.19, 0.14), segs=16, rings=10, mat=P["canvas_red"])
        finial = make_ellipsoid("LH_Finial", (0.10, 0.0, 1.71), (0.045, 0.045, 0.055), segs=10, rings=6, mat=P["brass"])
        # Cute mini rounded bushes beside the lighthouse
        bush1 = make_ellipsoid("LH_Bush1", (-0.42, -0.10, 0.52), (0.20, 0.18, 0.17), segs=12, rings=8, mat=P["leaf_hi"])
        bush2 = make_ellipsoid("LH_Bush2", ( 0.50,  0.08, 0.50), (0.18, 0.16, 0.15), segs=12, rings=8, mat=P["leaf_hi"])
        objs.extend([gallery, beacon, dome, finial, bush1, bush2])
        return objs, 0.0, 0.50

    elif prop_id == "prop:plaza_boat":
        # Chunky soft-clay wooden sailboat with crisp billowing triangular canvas sails
        hull = make_ellipsoid("Boat_Hull", (0.0, 0.0, 0.06), (0.46, 0.21, 0.14), segs=18, rings=10, mat=P["hull_red"])
        for v in hull.data.vertices:
            if v.co.z > 0.11:
                v.co.z = 0.11
        hull.data.update()
        deck = make_ellipsoid("Boat_Deck", (0.0, 0.0, 0.11), (0.42, 0.18, 0.035), segs=16, rings=6, mat=P["wood_hi"])
        mast = make_capsule("Boat_Mast", (-0.03, 0.0, 0.10), (-0.03, 0.0, 0.84), radius=0.024, segs=10, mat=P["wood_dk"])
        boom = make_capsule("Boat_Boom", (-0.03, 0.0, 0.23), (0.36, 0.0, 0.23), radius=0.018, segs=8, mat=P["wood_mid"])

        def _make_billow_sail(sname, x_mast, x_tip, z_lo, z_hi, bulge_y, mat_s):
            bm = bmesh.new()
            rows, cols = 6, 6
            grid = []
            for r in range(rows):
                v_t = r / (rows - 1)  # 0 bottom -> 1 top tip
                z = z_lo + (z_hi - z_lo) * v_t
                row = []
                for c in range(cols):
                    u_t = c / (cols - 1)  # 0 mast -> 1 outer edge
                    x = x_mast + (x_tip - x_mast) * u_t * (1.0 - v_t * 0.90)
                    # Wind billow peaks in middle of sail
                    y = bulge_y * math.sin(u_t * math.pi) * math.sin(v_t * math.pi)
                    row.append(bm.verts.new((x, y, z)))
                grid.append(row)
            for r in range(rows - 1):
                for c in range(cols - 1):
                    bm.faces.new((grid[r][c], grid[r][c + 1], grid[r + 1][c + 1], grid[r + 1][c]))
            bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
            ms = bpy.data.meshes.new(sname + "_Mesh")
            bm.to_mesh(ms)
            bm.free()
            so = bpy.data.objects.new(sname, ms)
            bpy.context.collection.objects.link(so)
            sol = so.modifiers.new("Solidify", 'SOLIDIFY')
            sol.thickness = 0.026
            sol.offset = 0.0
            apply_all_modifiers(so)
            set_smooth(so)
            assign_mat(so, mat_s)
            return so

        sail1 = _make_billow_sail("Boat_MainSail", -0.01,  0.37, 0.24, 0.78, -0.085, P["canvas_crm"])
        sail2 = _make_billow_sail("Boat_JibSail",  -0.05, -0.34, 0.22, 0.68, -0.060, P["canvas_crm"])
        flag = make_rounded_box("Boat_Flag", (0.06, 0.0, 0.82), (0.14, 0.020, 0.070), bevel=0.008, segs=2, mat=P["canvas_red"])
        objs.extend([hull, deck, mast, boom, sail1, sail2, flag])
        return objs, 0.0, 0.35

    elif prop_id == "prop:plaza_boulders":
        # Cluster of 3 smooth rounded limestone beach boulders + grassy tuft
        b1 = make_ellipsoid("Bld_1", (0.0, 0.0, 0.09), (0.22, 0.18, 0.13), rot=(0.08, -0.12, 0.3), segs=14, rings=10, mat=P["stone_mid"])
        b2 = make_ellipsoid("Bld_2", (0.19, -0.08, 0.065), (0.14, 0.12, 0.09), rot=(-0.1, 0.15, -0.4), segs=12, rings=8, mat=P["stone_hi"])
        b3 = make_ellipsoid("Bld_3", (-0.18, 0.07, 0.055), (0.12, 0.10, 0.075), rot=(0.12, 0.05, 0.8), segs=10, rings=8, mat=P["stone_dk"])
        objs.extend([b1, b2, b3])
        return objs, 0.0, 0.28

    elif prop_id == "prop:arena_pine":
        # Stylized plush rounded multi-tier soft-clay pine tree for battle islands (replaces raw cones!)
        trunk = make_cone("Pine_Trunk", (0.0, 0.0, 0.22), r1=0.14, r2=0.09, depth=0.44, verts=12, bevel=0.016, mat=P["wood_dk"])
        objs.append(trunk)
        # 3 overlapping plush soft-clay scalloped foliage bells
        tiers = [
            (0.46, 0.56, 0.42, P["pine_dk"]),
            (0.82, 0.46, 0.38, P["pine_mid"]),
            (1.16, 0.34, 0.34, P["pine_hi"]),
        ]
        for k, (tz, rad, h, mat_p) in enumerate(tiers):
            stations = [
                (tz - h * 0.35, 0.0, rad * 0.72, rad * 0.72, rad * 0.72),
                (tz - h * 0.15, 0.0, rad * 1.00, rad * 1.00, rad * 1.00),
                (tz + h * 0.15, 0.0, rad * 0.82, rad * 0.82, rad * 0.82),
                (tz + h * 0.45, 0.0, rad * 0.46, rad * 0.46, rad * 0.46),
                (tz + h * 0.65, 0.0, rad * 0.12, rad * 0.12, rad * 0.12),
            ]
            bell = build_loft_z(f"Pine_Tier_{k}", stations, n_seg=14, mat=mat_p)
            # Subtle organic scallop undulation along lower rim for lush clay silhouette!
            for v in bell.data.vertices:
                ang = math.atan2(v.co.y, v.co.x)
                r_xy = math.hypot(v.co.x, v.co.y)
                if r_xy > 0.05:
                    wave = 1.0 + 0.08 * math.sin(ang * 6.0 + k * 1.1)
                    v.co.x *= wave
                    v.co.y *= wave
            bell.data.update()
            set_smooth(bell)
            objs.append(bell)
        return objs, 0.0, 0.55

    raise ValueError(f"Unknown prop id: {prop_id}")


def pack_prop(objs, ground_z=0.0, ao_dist=0.45):
    """Pack a diorama prop into `solid` + optional `glow` DKV2 parts with 48-ray BVH AO baking."""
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


ALL_PROP_IDS = [
    "prop:plaza_turntable",
    "prop:plaza_hangar_pad",
    "prop:plaza_stone_pad",
    "prop:plaza_palm",
    "prop:plaza_tent",
    "prop:plaza_lighthouse",
    "prop:plaza_boat",
    "prop:plaza_boulders",
    "prop:arena_pine",
]
