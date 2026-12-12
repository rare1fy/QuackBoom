"""Sculpt QuackBoom's twelve birds and export the shared body, face and wing rigs."""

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
        "peach":       make_mat("Cheeks", 0xFFA391, roughness=.68),
        "apricot":     make_mat("Apricot", 0xFF8642, roughness=.65),
        "mouth":       make_mat("Smile", 0x6A2429, roughness=.62),
        "cinnamon":    make_mat("Dimples", 0xA94712, roughness=.52),
        "chestnut":    make_mat("ManeLights", 0xA55729, roughness=.57),
        "white":       make_mat("Mat_DuckWhite",    0xF7F3EB, roughness=0.56, metallic=0.0, coat=0.06),
        "cream":       make_mat("Mat_DuckCream",    0xF3EAD8, roughness=0.56, metallic=0.0, coat=0.06),
        "yellow":      make_mat("Mat_DuckYellow",   0xFBD028, roughness=0.50, metallic=0.0, coat=0.10),
        "mallard_grn": make_mat("Mat_MallardGreen", 0x0D8966, roughness=0.46, metallic=0.04, coat=0.12),
        "mallard_tan": make_mat("Mat_MallardTan",   0xB8916A, roughness=0.58, metallic=0.0, coat=0.05),
        "taupe":       make_mat("Mat_GooseTaupe",   0xD8CCB8, roughness=0.58, metallic=0.0, coat=0.05),
        "mane_brown":  make_mat("Mat_ManeBrown",    0x785038, roughness=0.60, metallic=0.0, coat=0.04),
        "orange":      make_mat("Mat_DuckOrange",   0xF48622, roughness=0.34, metallic=0.0, coat=0.18),
        "orange_low":  make_mat("Mat_DuckOrangeLo", 0xE27216, roughness=0.36, metallic=0.0, coat=0.15),
        "tongue":      make_mat("Mat_TonguePink",   0xEB4E62, roughness=0.42, metallic=0.0, coat=0.12),
        "olive":       make_mat("Mat_Olive",        0x508570, roughness=0.56, metallic=0.0, coat=0.05),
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


# The cheek, chin and breast are stations of the same skin. Each ring stores
# height, depth of centre, half width and the front/back radii, in metres.
def build_skin(stations, plumage, is_goose, mallard=None):
    skin = build_loft_z("Chest_to_Crown", stations, n_seg=28, mat=plumage)
    sub = skin.modifiers.new("Flow", 'SUBSURF')
    sub.levels = sub.render_levels = 1
    apply_all_modifiers(skin)

    # Model the tail before remeshing. Keep the smooth back as a clothing form.
    form = skin.copy()
    form.data = skin.data.copy()
    bpy.context.collection.objects.link(form)
    tail = build_tube_along_points("Tail", [
        (0, .155, .202), (0, .242, .213), (0, .298, .242),
        (0, .346, .294 if is_goose else .276),
        (0, .366, .365 if is_goose else .313),
    ], [.115, .098, .067, .040, .012], n_seg=12, mat=plumage)
    skin = join_objects([skin, tail], "Plumage")
    voxel_remesh_smooth(skin, voxel_size=.010, smooth_iters=6, decimate_ratio=.054)
    assign_mat(skin, plumage)
    if mallard:
        skin.data.materials.append(mallard)
        for face in skin.data.polygons:
            if face.center.z > .338:
                face.material_index = 1
    return skin, form


def duck_shape(cid):
    # A high round chick, a square-jawed sprinter and a low broad officer.
    waist, cheek, crown, chin, forehead = {
        'duck_snowball': (.229, .233, .211, .347, .682),
        'duck_squeaky':  (.204, .241, .224, .334, .706),
        'duck_mallard':  (.240, .216, .198, .360, .672),
        'duck_chonker':  (.272, .245, .226, .343, .669),
    }[cid]
    shoulder = .241 if cid == 'duck_mallard' else waist * .84
    return [
        (.062, .020, .057, .070, .077),
        (.082, .020, waist*.64, .159, .152),
        (.134, .021, waist*.91, .224, .216),
        (.199, .016, waist*1.04, .244, .243),
        (.257, .009, waist, .236, .231),
        (.297, .005, shoulder, .203, .191),
        (chin-.012, .002, .155, .154, .144),
        (chin+.008, -.015, .160, .159, .150),
        (chin+.040, -.033, cheek*.90, .196, .180),
        (.427, -.037, cheek*1.022, .212, .197),
        (.465, -.035, cheek, .214, .203),
        (.520, -.031, crown*1.026, .206, .204),
        (.570, -.027, crown, .198, .197),
        (.612, -.024, crown*.898, .175, .172),
        (forehead-.020, -.023, crown*.59, .118, .112),
        (forehead, -.023, .047, .046, .046),
    ]


def goose_shape(cid):
    # A reverse curve in profile, from the proud chest back to the nape,
    # then forwards into the chin. Never stretch the face with the neck.
    girth, neck, head, lead, lift = {
        'goose_white_boss':   (1.02, .091, .191, .091, .000),
        'goose_lion_king':    (1.10, .107, .183, .074, -.023),
        'goose_enemy_0':      (1.00, .092, .177, .097, -.019),
        'goose_enemy_1':      ( .94, .083, .169, .114, .010),
        'goose_enemy_2':      ( .97, .085, .182, .124, -.034),
        'goose_enemy_3':      (1.05, .101, .188, .080, -.011),
        'goose_boss_red':     (1.07, .095, .192, .088, .000),
        'goose_boss_emperor': (1.13, .111, .201, .065, .006),
    }[cid]
    z = .747 + lift
    profile = [
        (.077, .022, .075, .081, .086),
        (.103, .022, .164*girth, .171, .187),
        (.168, .023, .225*girth, .234, .249),
        (.245, .010, .251*girth, .251, .275),
        (.312, -.006, .232*girth, .232, .228),
        (.372, -.027, .187*girth, .189, .181),
        (.423, -.043, .142*girth, .141, .134),
        (.476, -.037, neck*1.14, .114, .110),
        (.535, -.011, neck, .094, .102),
        (z-.149, -.014, neck*.96, .095, .101),
        (z-.125, -lead*.51, head*.59, .121, .118),
        (z-.101, -lead*.88, head*.85, .159, .146),
        (z-.056, -lead, head*1.03, .181, .172),
        (z+.002, -lead, head, .179, .174),
        (z+.077, -lead+.006, head*.94, .161, .160),
        (z+.124, -lead+.012, head*.76, .132, .130),
        (z+.158, -lead+.014, head*.42, .076, .075),
        (z+.167, -lead+.014, .038, .035, .035),
    ]
    return profile, girth, head, lead, z


def build_wings(mat, span, height, scale, goose):
    wings, pivots = [], []
    for side in (1, -1):
        pivot = (side*span, -.010, height)
        pivots.append(pivot)
        # A shoulder anchored inside the breast flows into three overlapping
        # flight feathers. The broad outer fan shows from both cameras.
        parts = []
        for i, (x, y, z, rx, ry, rz, sweep, splay) in enumerate([
            (.008, .004, .000, .066, .079, .065, 0, 0),
            (.063, .014, -.055, .073, .124, .105, 19, 31),
            (.092, -.054, -.078, .044, .057, .092, 12, 16),
            (.103, .014, -.096, .044, .066, .103, 23, 19),
            (.087, .086, -.074, .042, .061, .100, 40, 22),
        ]):
            if goose and i >= 2:
                y += .006*(i-1)
                rz *= 1.06
            # Only the outer blade needs a full profile. The root is buried.
            segs, rings = [(8,5), (12,8), (8,6), (8,6), (8,6)][i]
            lobe = make_ellipsoid("Feather", (0,0,0), (rx*scale, ry*scale, rz*scale),
                                  segs=segs, rings=rings)
            if i >= 2:
                for v in lobe.data.vertices:
                    t = max(0.0, -v.co.z/(rz*scale))
                    v.co.x *= 1-.36*t*t
                    v.co.y *= 1-.30*t*t
                    v.co.y += .018*t*t
                lobe.data.update()
            lobe.location = (side*x*scale, y*scale, z*scale)
            lobe.rotation_euler = (math.radians(sweep), math.radians(-side*splay), 0)
            apply_transform(lobe)
            parts.append(lobe)
        wing = join_objects(parts, "Wing_L" if side == 1 else "Wing_R")
        # Overlapping flight feathers keep an unbroken shoulder even in a wide flap.
        set_smooth(wing)
        wing.location = pivot
        apply_transform(wing)
        assign_mat(wing, mat)
        wings.append(wing)
    return wings, pivots


def surface(form, x, z):
    ok, pt, normal, _ = form.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    if not ok:
        raise ValueError(f"Facial landmark off skin at {x}, {z}")
    return pt.y, normal


def build_expression(P, skin, eye_z, spacing, eye_radius, style):
    # Angles and heights are paired with the in-game brow poses.
    left, right, left_lift, right_lift = {
        'skipper': (5, -22, .065, .055), 'joy': (-6, 7, .065, .065),
        'rush': (21, -17, .058, .059), 'smug': (-9, -5, .066, .060),
        'chief': (18, 1, .055, .063), 'lion': (14, -11, .061, .060),
        'stern': (20, -18, .058, .059), 'schemer': (-5, -23, .065, .053),
        'royal': (24, -22, .052, .052), 'bully': (23, -11, .052, .057),
    }[style]
    eyes, brows, pivots, cheeks = [], [], [], []
    for side, tilt, lift in [(1, left, left_lift), (-1, right, right_lift)]:
        x = side*spacing
        y, _ = surface(skin, x, eye_z)
        eye = make_ellipsoid("Eye", (0,0,0), (eye_radius, .022, .046 if style == 'joy' else .042),
                             segs=12, rings=9, mat=P['eye_blk'])
        # Shape a raised outer lid without folding the top of the eyeball flat.
        if style in ('rush', 'royal', 'bully', 'schemer'):
            for vertex in eye.data.vertices:
                p = vertex.co
                if p.z > 0:
                    bias = .28 if style == 'royal' else .18
                    p.z *= 1 - bias + side*p.x/eye_radius*.29
            eye.data.update()
        eye.location = (x, y-.003, eye_z)
        eye.rotation_euler.z = side*math.radians(24)
        apply_transform(eye)
        eyes.append(eye)
        # In the game the highlights are view dependent and move with the eyes.
        glint = make_ellipsoid("Studio_glint", (x+side*.009-.007, y-.022, eye_z+.012),
                               (.009, .006, .010), segs=8, rings=6, mat=P['white'])
        glint["studio_only"] = True
        eyes.append(glint)
        z = eye_z+lift
        y, _ = surface(skin, x, z)
        pivots.append((x, y-.003, z))
        brows.append(make_rounded_box(
            "Brow", pivots[-1], (.069, .017, .017), bevel=.008, segs=2,
            rot=(0, math.radians(-tilt), side*math.radians(24)), mat=P["brow_blk"]))
        if style in ('skipper', 'joy', 'smug', 'chief', 'lion'):
            cx, cz = x*1.53, eye_z-.050
            cy, normal = surface(skin, cx, cz)
            # Tangent to the cheek rather than a sticker in front of the face.
            blush = make_ellipsoid("Cheek", (0, 0, 0), (.032, .005, .014),
                                    segs=12, rings=6, mat=P['peach'] if style != 'joy' else P['apricot'])
            blush.rotation_euler = Vector((0, -1, 0)).rotation_difference(normal).to_euler()
            blush.location = (cx, cy, cz)
            apply_transform(blush)
            cheeks.append(blush)
    return eyes, brows, pivots, cheeks


def build_bill(P, skin, eye_z, width, smile, gape, goose):
    # Cross sections run from deep inside the cheek to a rounded, turned-up
    # lip. Both halves share the smile line even while the lower bill opens.
    mid = eye_z - .080
    front, _ = surface(skin, 0, mid+.012)
    root = front+.049
    reach = .158 if goose else .137
    def lobe(name, material, table):
        bm = bmesh.new()
        rows = []
        for t, w, height, depth, offset in table:
            row = []
            for i in range(16):
                a = math.tau*i/16
                u, v = math.cos(a), math.sin(a)
                x = width*w*u
                y = root - reach*t + .017*w*u*u
                z = mid + offset + smile*(w*u)**2 + .008*w*u
                z += height*v if v >= 0 else depth*v
                row.append(bm.verts.new((x, y, z)))
            rows.append(row)
        for row, nxt in zip(rows, rows[1:]):
            for i in range(16):
                bm.faces.new((row[i-1], row[i], nxt[i], nxt[i-1]))
        for j, sign in [(0, 1), (-1, -1)]:
            t, _, _, _, offset = table[j]
            pole = bm.verts.new((0, root-t*reach+sign*.005, mid+offset))
            for i in range(16):
                bm.faces.new((rows[j][i-1], pole, rows[j][i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()
        lip = bpy.data.objects.new(name, mesh)
        bpy.context.collection.objects.link(lip)
        set_smooth(lip)
        assign_mat(lip, material)
        return lip

    upper = lobe("Bill_upper", P['orange'], [
        (0, .53, .023, .012, .009), (.15, .93, .031, .015, .014),
        (.31, 1, .034, .014, .011), (.52, .93, .031, .013, .010),
        (.75, .84, .023, .013, .010), (.91, .64, .017, .012, .012),
        (.98, .34, .011, .009, .014), (1, .12, .006, .005, .014)])
    lower = lobe("Bill_lower", P['orange_low'], [
        (.05, .53, .011, .013, -.013), (.24, .91, .010, .018, -.016),
        (.50, .87, .010, .022, -.020-gape*.48),
        (.72, .76, .010, .018, -.018-gape*.83),
        (.85, .58, .009, .014, -.012-gape),
        (.91, .31, .007, .011, -.011-gape), (.93, .13, .004, .007, -.011-gape)])
    inside = lobe("Smile", P['mouth'], [
        (.08, .40, .006, .007, -.003), (.31, .94, .007, .010, -.005),
        (.59, .83, .008, .010+gape*.65, -.006), (.78, .66, .010, .008+gape*.92, -.005),
        (.88, .39, .007, .005+gape, -.004), (.91, .12, .006, .005+gape, -.004)])
    top = [upper]
    lower_parts = [lower, inside]
    if gape > .012:
        lower_parts.append(make_ellipsoid("Tongue", (0, root-.82*reach, mid-.011-gape*.81),
                            (.049, .021, .010), segs=12, rings=6, mat=P["tongue"]))
    for sign in (-1, 1):
        x = sign*.031
        y = root-.48*reach
        ok, pt, normal, _ = upper.ray_cast(Vector((x,y,mid+.14)), Vector((0,0,-1)))
        if ok:
            top.append(make_ellipsoid("Nostril", pt, (.006, .011, .003),
                       rot=Vector((0,0,1)).rotation_difference(normal).to_euler(),
                       segs=8, rings=4, mat=P["cinnamon"]))
    return top, lower_parts, (0, root-.009, mid-.008)


def neckerchief(P, gold=False):
    # Two relaxed folds and an off-centre knot, with a flared trailing end.
    cloth = P['red'] if not gold else P['white']
    fold = P['crimson'] if not gold else P['cream']
    pieces = []
    for i, mat in enumerate([fold, cloth]):
        wrap = make_torus("ScarfFold", (0,0,0), .177, .032, major_seg=28, minor_seg=8, mat=mat)
        for v in wrap.data.vertices:
            p = v.co
            p.y *= 1.04
            p.y -= .012
            p.z = p.z*.84 + .331 + .017*i + p.x*(.105 if i == 0 else -.070) + min(p.y, 0)*.088
        wrap.data.update()
        pieces.append(wrap)
    if not gold:
        pieces.append(make_ellipsoid("ScarfKnot", (.138, -.153, .323), (.045,.040,.044),
                                     segs=12,rings=8, mat=cloth))
        for i, col in enumerate([cloth,fold]):
            tip = build_tube_along_points("ScarfEnd",
                [(.143,-.143,.325),(.200,-.118,.328),(.258,-.061,.344-i*.038),
                 (.303+i*.024,.012,.365-i*.052),(.347+i*.014,.059,.375-i*.058)],
                 [.022,.031,.039,.026,.006], n_seg=10, mat=col)
            for v in tip.data.vertices:
                v.co.z = .326 + (v.co.z-.326)*.79
            tip.data.update()
            pieces.append(tip)
    return pieces


def badge_star(y, z, radius, mat):
    bm = bmesh.new()
    rim = []
    for i in range(10):
        a = math.tau*i/10
        r = radius*(.51 if i%2 else 1.0)
        rim.append(bm.verts.new((r*math.sin(a), y, z+r*math.cos(a))))
    for offset in [-.012, .008]:
        centre = bm.verts.new((0, y+offset, z))
        for j in range(10):
            bm.faces.new((rim[j-1], rim[j], centre))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new("Star")
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new("Star", mesh)
    bpy.context.collection.objects.link(obj)
    assign_mat(obj, mat)
    return obj


def build_snug_military_helmet(mat_shell, mat_band, mat_buckle, loc, head_r=0.165, tilt_deg=-9.0, solid_badge=True):
    """
    M1 tactical helmet sized DIRECTLY to `head_r` so the inner dome & brim sit
    100% flush against the duck/goose skull with ZERO floating gap!
    """
    r = head_r + 0.005  # snug 5mm skin clearance!
    bm = bmesh.new()
    # Profile ratios relative to snug head_r: hugs skull tightly, subtle lip flare at very edge
    profile = [
        (0.08, 1.10),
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
            z = r * zmul * .79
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
    crown = bm.verts.new((0.0, 0.0, r * .873))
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
        disk = make_cylinder("Crest_Rim", (0,fy-.002,fz), .046,.019,rot=(math.pi/2,0,0),
                             verts=20,bevel=.005,mat=mat_buckle)
        field = make_cylinder("Crest_Field", (0,fy-.013,fz), .037,.006,rot=(math.pi/2,0,0),
                              verts=20,mat=mat_band)
        return [helmet, band, disk, field, badge_star(fy-.018, fz, .034, mat_buckle)]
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
    sc = r / 0.168 * .81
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


def build_flush_vest(torso_ref, mat_vest, z_lo, z_hi, open_front_cos=None, thickness=.015):
    """Follow horizontal cuts through the chest so a bent neck cannot grab the hem."""
    bm = bmesh.new()
    rings = []
    segments = 28
    for k in range(7):
        z = z_lo+(z_hi-z_lo)*(k/6)
        ring = []
        for i in range(segments):
            ang = math.tau*i/segments
            radial = Vector((math.sin(ang), -math.cos(ang), 0))
            start = Vector((0,0,z)) + radial*.40
            found, pt, _, _ = torso_ref.ray_cast(start, -radial)
            if not found:
                raise ValueError(f"Costume outside chest at {z}")
            lip = .005 if k in (0, 6) else .008
            ring.append(bm.verts.new(pt + radial*(lip+thickness)))
        rings.append(ring)
    for row, nxt in zip(rings, rings[1:]):
        for i in range(segments):
            if open_front_cos is not None and math.cos(math.tau*(i-.5)/segments) > open_front_cos:
                continue
            bm.faces.new((row[i-1], row[i], nxt[i], nxt[i-1]))
    mesh = bpy.data.meshes.new("Bodice")
    bm.to_mesh(mesh)
    bm.free()
    vest = bpy.data.objects.new("Bodice", mesh)
    bpy.context.collection.objects.link(vest)
    lining = vest.modifiers.new("Lining", 'SOLIDIFY')
    lining.thickness = thickness+.005
    lining.offset = -1
    apply_all_modifiers(vest)
    set_smooth(vest)
    assign_mat(vest, mat_vest)
    return vest

def pack_character(part_map, pivots, scale=1.0, bake_ao=True):
    """Extract bone parts into DKV2 dict with full cross-part 48-ray BVH AO baking + ground occlusion!"""
    out = {}
    merged_map = dict(part_map)
    if merged_map.get("eyeDots") and merged_map.get("head"):
        merged_map["head"] = list(merged_map["head"]) + [o for o in merged_map["eyeDots"] if not o.get("studio_only")]
        del merged_map["eyeDots"]
    # Build unified BVH across ALL visible character parts (body + helmet + bill + wings + jaw + accessories)
    # so helmet brim casts real soft AO onto forehead, bill casts AO onto cheeks, wings onto belly, feet onto ground!
    all_occ_objs = []
    for pname, objs in merged_map.items():
        if pname in ("browL", "browR"):
            continue
        if objs:
            all_occ_objs.extend(objs)
    ao_bvh = build_ao_bvh(all_occ_objs) if bake_ao else None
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
    goose = char_id.startswith("goose_")
    if char_id not in ALL_CHARACTER_IDS:
        raise ValueError(char_id)
    if goose:
        profile, bs, radius, lead, eye_z = goose_shape(char_id)
        style, separation, eye_radius, width, smile, gape = {
            'goose_white_boss':   ('chief',   .468, .036, .102, .018, .004),
            'goose_lion_king':    ('lion',    .468, .036, .095, .012, .006),
            'goose_enemy_0':      ('stern',   .468, .034, .094, .009, .003),
            'goose_enemy_1':      ('schemer', .451, .032, .089, .021, .006),
            'goose_enemy_2':      ('bully',   .454, .034, .101, .011, .012),
            'goose_enemy_3':      ('stern',   .479, .036, .100, .004, .001),
            'goose_boss_red':     ('schemer', .500, .036, .108, .024, .011),
            'goose_boss_emperor': ('royal',   .453, .038, .109, -.003, .001),
        }[char_id]
        spacing = separation*radius
        plumage = P['taupe'] if style == 'lion' else P['white']
        wing_span = .195*bs
        head_piv = (0, -lead, eye_z)
    else:
        profile = duck_shape(char_id)
        # Hue, attitude, wing span, eye landmarks and the three smile controls.
        color, style, wing_span, eye_z, spacing, eye_radius, width, smile, gape = {
            "duck_snowball": ("white", "skipper", .182, .482, .094, .036, .105, .019, .002),
            "duck_squeaky": ("yellow", "joy", .163, .478, .097, .039, .101, .025, .027),
            "duck_mallard": ("mallard_tan", "rush", .202, .481, .087, .034, .113, .012, .002),
            "duck_chonker": ("cream", "smug", .212, .473, .105, .035, .130, .019, .003),
        }[char_id]
        plumage = P[color]
        head_piv = (0, -.032, .457)
        bs = 1.0
    body, torso_ref = build_skin(profile, plumage, goose, P['mallard_grn'] if style == 'rush' else None)
    bpy.context.view_layer.update()
    feet = build_webbed_feet(P["orange"], x_span=.106*bs, leg_h=.099 if goose else .091, foot_scale=1.12, y_off=-.016)
    wings, hinges = build_wings(plumage, wing_span, .313 if goose else .279, bs if goose else .93, goose)
    eyes, brows, origins, cheeks = build_expression(P, body, eye_z, spacing, eye_radius, style)
    head_objs, jaw_objs, hinge = build_bill(P, body, eye_z, width, smile, gape, goose)
    head_objs.extend(cheeks)
    belly_objs = [body, *feet]
    band_tails = []
    tail_piv = None
    if char_id == "duck_snowball":
        belly_objs.extend(build_waist_belt(torso_ref, P["olive_dark"], P["gold"], .178, .047))
        belly_objs.extend(neckerchief(P))
        head_objs.extend(build_snug_military_helmet(P["olive"], P["red"], P["gold"],
                         loc=(0,-.026,.548), head_r=.203, tilt_deg=-6))
    elif char_id == "duck_squeaky":
        belly_objs.extend(build_waist_belt(torso_ref, P["leather"], P["gold"], .175, .041, "solid"))
        head_objs.extend(build_goggles(torso_ref, P["leather"], P["brass"], P["lens_cyan"],
                         z_center=.620, radius_x=.205, lens_r=.056, y_front=-.216, tilt_deg=-18))
        for i in range(3):
            head_objs.append(make_ellipsoid("Crest", ((i-1)*.039, -.014+i*.030, .706-.012*i),
                             (.026,.038,.072-.011*i), rot=(math.radians(-30), math.radians(24-i*27), 0),
                             segs=10, rings=8, mat=P['yellow']))
    elif char_id == "duck_mallard":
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


        belly_objs.extend([bandolier, *shells, *neckerchief(P, gold=True)])
        band, band_tails, tail_piv = build_headband_and_tails(torso_ref, P["red"], .595, .195, .065)
        head_objs.extend(band)
    elif char_id == "duck_chonker":
        belly_objs.append(build_flush_vest(torso_ref, P["navy"], .188, .327))
        for sign in (1,-1):
            for z in (.223, .278):
                y, _ = surface(body, sign*.063, z)
                belly_objs.append(make_ellipsoid("Button", (sign*.063, y-.026, z), (.017,.011,.017),
                                  segs=10,rings=6,mat=P['gold']))
        head_objs.extend(build_snug_officer_cap(P["crimson"], P["visor_blk"], P["gold"],
                         loc=(0,-.023,.554), head_r=.211, tilt_deg=-7))
    elif char_id == "goose_white_boss":
        belly_objs.append(build_flush_vest(torso_ref, P["cobalt"], .226, .435))
        belly_objs.append(make_torus("Collar", (0,-.043,.433), .142, .021, major_seg=24,minor_seg=8,mat=P['gold']))
        hood = make_ellipsoid("CobaltHood", (0,-lead+.050,eye_z+.019), (.205,.174,.174), segs=24,rings=14,mat=P["cobalt"])
        head_objs.append(hood)
        for i in range(5):
            head_objs.append(make_ellipsoid("Plume", (0,-lead-.04+i*.056,eye_z+.205-.013*i),
                             (.034,.060,.087-.007*i), rot=(math.radians(-25-5*i),0,0),
                             segs=10,rings=8,mat=P['red' if i<3 else 'crimson']))
    elif char_id == "goose_lion_king":
        belly_objs.append(build_flush_vest(torso_ref, P["charcoal"], .249, .433))
        belly_objs.append(make_torus("Collar", (0,-.042,.427), .155,.016,major_seg=24,minor_seg=8,mat=P['gold']))
        for i in range(12):
            a = i*math.tau/12
            x, z = .181*math.sin(a), .152*math.cos(a)
            head_objs.append(make_ellipsoid("Mane", (x,-lead+.028,eye_z+z),
                             (.081,.119,.096 if i%2 else .108), rot=(.14,a,0),segs=12,rings=8,
                             mat=P["mane_brown" if i%2 else "chestnut"]))
        head_objs.append(make_ellipsoid("Crest", (0,-lead,eye_z+.235), (.043,.059,.073),
                         rot=(-.42,0,0),segs=12,rings=8,mat=P["red"]))
        head_objs.extend(build_goggles(torso_ref,P['mane_brown'],P['brass'],P['lens_slate'],
                         z_center=eye_z+.124,radius_x=.192,lens_r=.050,y_front=-lead-.171,tilt_deg=-18))
    else:
        # The red frontal shield follows the bill bridge rather than hiding the eyebrows.
        y, _ = surface(body, 0, eye_z-.015)
        head_objs.append(make_ellipsoid("Shield", (0,y-.006,eye_z-.016), (.033,.029,.041),
                         rot=(.4,0,0),segs=12,rings=8,mat=P["knob_red"]))
        is_emperor = char_id == "goose_boss_emperor"
        if is_emperor:
            mantle = build_flush_vest(torso_ref, P["crimson"], z_lo=0.244, z_hi=0.439, open_front_cos=0.86, thickness=0.020)
            trim_top = make_torus("MantleGoldTop", (0.0, -0.043, 0.434), major_r=.159, minor_r=.022, major_seg=24, minor_seg=8, mat=P["gold"])
            clasp_chain = make_capsule("MantleChain", (-0.090 * bs, -0.192 * bs, 0.405), (0.090 * bs, -0.192 * bs, 0.405), radius=0.012, segs=8, mat=P["gold"])
            clasp_l = make_ellipsoid("MantleBtnL", ( 0.090 * bs, -0.192 * bs, 0.405), (0.021, 0.015, 0.021), segs=10, rings=6, mat=P["gold"])
            clasp_r = make_ellipsoid("MantleBtnR", (-0.090 * bs, -0.192 * bs, 0.405), (0.021, 0.015, 0.021), segs=10, rings=6, mat=P["gold"])
            belly_objs.extend([mantle, trim_top, clasp_chain, clasp_l, clasp_r])


        else:
            belly_objs.extend(build_waist_belt(torso_ref,P["iron"],P["gold"] if char_id=='goose_boss_red' else P["iron"],
                              .221,.045,"hex" if char_id=='goose_boss_red' else "hollow"))
        if char_id.startswith('goose_boss_'):
            head_objs.extend(build_boss_crown(P['gold'], P['gem_red' if is_emperor else 'gem_cyan'],
                             P['obsidian' if is_emperor else 'gold'], (0,-lead+.012,eye_z+.117),
                             prongs=5 if is_emperor else 3, scale=1.24 if is_emperor else 1.16))
        elif char_id == "goose_enemy_0":
            head_objs.extend(build_snug_military_helmet(P["cobalt"],P["sky_blue"],P["gold"],
                             (0,-lead+.008,eye_z+.068), head_r=.166, tilt_deg=-6, solid_badge=False))
        elif char_id == "goose_enemy_1":
            head_objs.extend(build_goggles(torso_ref,P['iron'],P['brass'],P['lens_amber'],
                             z_center=eye_z+.116,radius_x=.182,lens_r=.044,y_front=-lead-.151,tilt_deg=-16))
        elif char_id == "goose_enemy_2":
            band, band_tails, tail_piv = build_headband_and_tails(torso_ref,P["cobalt"],eye_z+.106,.176,.057)
            head_objs.extend(band)
        else:
            head_objs.extend(build_snug_officer_cap(P["navy"],P["visor_blk"],P["gold"],
                             (0,-lead+.008,eye_z+.072),head_r=.178,tilt_deg=-6))
    bpy.data.objects.remove(torso_ref, do_unlink=True)
    parts = {
        "belly": belly_objs, "wingL": [wings[0]], "wingR": [wings[1]],
        "head": head_objs, "jaw": jaw_objs, "eyeDots": eyes,
        "browL": [brows[0]], "browR": [brows[1]],
    }
    pivots = {
        "belly": (0, 0, .14 if goose else .12), "wingL": hinges[0], "wingR": hinges[1],
        "head": head_piv, "jaw": hinge, "eyeDots": (0, head_piv[1], eye_z),
        "browL": origins[0], "browR": origins[1],
    }
    if band_tails:
        parts["bandTail"] = band_tails
        pivots["bandTail"] = tail_piv
    return char_id, parts, pivots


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
