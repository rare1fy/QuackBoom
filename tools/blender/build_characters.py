"""Sculpt QuackBoom's birds and export the shared body, face and wing rigs."""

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
    make_rounded_box,
    make_torus,
    build_loft_z,
    build_rounded_buckle,
    build_tube_along_points,
    build_ao_bvh,
    extract_part_geometry,
)


def get_palette():
    return {
        "sage":       make_mat("Sage", 0x719F8A, roughness=.76),
        "butter":     make_mat("Butter", 0xFFE68B),
        "duck_brown": make_mat("Cinnamon", 0xA66039),
        "tan":        make_mat("Toffee", 0xDB904E),
        "ink":        make_mat("InkBlue", 0x293552),
        "marine":     make_mat("Marine", 0x304F8C),
        "arctic":     make_mat("ArcticGrey", 0xA7AFC3),
        "fog":        make_mat("WarmGrey", 0xBCAFA6),
        "slate":      make_mat("Slate", 0x54677F),
        "ash":        make_mat("Ash", 0xA49791),
        "buff":       make_mat("Wheat", 0xEDB87E),
        "ice":        make_mat("Ice", 0xA8E2FF),
        "honey":      make_mat("Honey", 0xFFBB33, roughness=.43),
        "purse":      make_mat("Purse", 0xC16B32),
        "scarlet":    make_mat("Scarlet", 0xE34331),
        "poppy":      make_mat("Poppy", 0xF45046, roughness=.71),
        "coral":      make_mat("Coral", 0xFF8960, roughness=.70),
        "snap":       make_mat("Snap", 0x825646, roughness=.77),
        "mouth":       make_mat("Smile", 0x6A2429, roughness=.62),
        "chestnut":    make_mat("ManeLights", 0xA55729, roughness=.57),
        "white":       make_mat("Mat_DuckWhite",    0xF7F3EB, roughness=0.56, metallic=0.0, coat=0.06),
        "cream":       make_mat("Mat_DuckCream",    0xF3EAD8, roughness=0.56, metallic=0.0, coat=0.06),
        "yellow":      make_mat("Mat_DuckYellow",   0xFBD028, roughness=0.50, metallic=0.0, coat=0.10),
        "mallard_grn": make_mat("Mat_MallardGreen", 0x0D8966, roughness=0.46, metallic=0.04, coat=0.12),
        "mallard_tan": make_mat("Mat_MallardTan",   0xB8916A, roughness=0.58, metallic=0.0, coat=0.05),
        "taupe":       make_mat("Mat_GooseTaupe",   0xD8CCB8, roughness=0.58, metallic=0.0, coat=0.05),
        "mane_brown":  make_mat("Mat_ManeBrown",    0x785038, roughness=0.60, metallic=0.0, coat=0.04),
        "orange":      make_mat("Mat_DuckOrange",   0xF48622, roughness=0.63, coat=0.03),
        "orange_low":  make_mat("Mat_DuckOrangeLo", 0xE27216, roughness=0.66, coat=0.02),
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
        "eye_blk":     make_mat("Mat_EyeBlack",     0x16141B, roughness=.68),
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
            (-0.054, -0.076, 0.024, 0.055,  24.0),
            ( 0.000, -0.094, 0.028, 0.070,   0.0),
            ( 0.054, -0.076, 0.024, 0.055, -24.0),
        ]):
            t = make_ellipsoid(
                f"tmp_toe_{side}_{idx}",
                (tx * 0.68 * foot_scale, ty * 0.56 * foot_scale, fh * 0.92),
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
        voxel_remesh_smooth(foot, voxel_size=0.009, smooth_iters=5, smooth_factor=0.5, decimate_ratio=0.091)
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
        foot.rotation_euler = (0.0, 0.0, sgn * math.radians(15.0))
        apply_transform(foot, loc=True, rot=True, scale=True)
        set_smooth(foot)
        assign_mat(foot, mat_orange)
        feet.append(foot)
    return feet


# The cheek, chin and breast are stations of the same skin. Each ring stores
# height, depth of centre, half width and the front/back radii, in metres.
def build_skin(stations, plumage, is_goose):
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

    return skin, form


def duck_shape(cid):
    if cid == 'duck_snowball':
        # The broadest part sits halfway down the pear, below the short wings.
        return [
            (.064, .012, .068, .080, .083),
            (.076, .012, .132, .140, .146),
            (.113, .011, .184, .181, .192),
            (.169, .009, .213, .210, .217),
            (.229, .006, .211, .211, .213),
            (.292, .001, .192, .196, .195),
            (.344, -.006, .159, .164, .160),
            (.385, -.012, .125, .133, .128),
            (.406, -.020, .124, .130, .123),
            (.430, -.026, .154, .157, .150),
            (.476, -.029, .168, .166, .164),
            (.526, -.029, .166, .164, .165),
            (.577, -.025, .157, .158, .159),
            (.630, -.020, .140, .139, .146),
            (.683, -.017, .097, .096, .100),
            (.697, -.015, .033, .034, .033),
        ]
    # Front widths, depth, chin height and cheek fullness from the turnarounds.
    waist, depth, cheek, chin, crown = {
        'duck_squeaky': (.192, .188, .204, .341, .684),
        'duck_mallard': (.231, .218, .190, .405, .733),
        'duck_chonker': (.269, .239, .217, .370, .625),
    }[cid]
    shoulder = waist*(.79 if cid == 'duck_chonker' else .68)
    floor = .035 if cid == 'duck_chonker' else .060
    shape = [
        (floor, .012, waist*.36, depth*.38, depth*.40),
        (floor+.019, .013, waist*.68, depth*.70, depth*.72),
        (floor+.068, .014, waist*.93, depth*.96, depth*.98),
        (.193, .009, waist*1.04, depth*1.04, depth*1.07),
        (.250, .003, waist, depth, depth*1.02),
        (chin-.045, -.006, shoulder*1.22, depth*.88, depth*.88),
        (chin-.009, -.015, shoulder, shoulder, shoulder),
    ]
    for t, r in [(0,.60),(.07,.79),(.19,.95),(.34,1.03),(.49,.985),
                 (.66,.91),(.81,.78),(.93,.55),(.99,.31),(1,.12)]:
        shape.append((chin+(crown-chin)*t, -.032+.012*t, cheek*r, cheek*r, cheek*r*.96))
    return shape


def goose_shape(cid):
    # Long sweeping S for the runner, upright chest for the captain, low chin
    # and a broad waist for the village boss. Keep the cheek independent.
    girth, neck, head, lead, z = {
        'goose_white_boss':   (.220, .054, .139, .078, .824),
        'goose_lion_king':    (.217, .064, .148, .105, .822),
        'goose_enemy_0':      (.218, .066, .166, .087, .787),
        'goose_enemy_1':      (.207, .061, .164, .142, .806),
        'goose_enemy_2':      (.221, .063, .159, .155, .773),
        'goose_enemy_3':      (.243, .071, .150, .061, .810),
        'goose_boss_red':     (.239, .071, .165, .085, .763),
        'goose_boss_emperor': (.251, .068, .141, .072, .852),
        'goose_boss_slate':   (.237, .074, .161, .098, .839),
        'goose_boss_pharaoh': (.218, .061, .144, .086, .868),
    }[cid]
    depth = girth*.72+.072
    bend = .024 if cid in ('goose_white_boss','goose_boss_emperor') else -lead*.35
    profile = [
        (.074, .019, girth*.32, .076, .079),
        (.092, .021, girth*.65, depth*.65, depth*.73),
        (.152, .024, girth*.93, depth*.93, depth*1.03),
        (.221, .014, girth*1.035, depth*1.03, depth*1.13),
        (.302, -.006, girth*.98, depth*.96, depth*.96),
        (.365, -.023, girth*.81, depth*.81, depth*.74),
        (.426, -.040, girth*.57, depth*.59, depth*.52),
        (.478, -.043, neck*1.32, neck*1.43, neck*1.38),
        (.544, -.034, neck*1.05, neck*1.12, neck*1.11),
        (z-.185, bend, neck*.94, neck, neck),
        (z-.147, bend*.81-lead*.17, neck, neck*1.12, neck*1.12),
    ]
    for h, r, offset in [(-.121,.62,.72),(-.093,.87,.96),(-.049,1,1),
                         (.002,1,1),(.057,.93,.96),(.107,.72,.93),
                         (.140,.40,.90),(.148,.13,.89)]:
        profile.append((z+h, -lead*offset, head*r, head*r, head*r*.97))
    return profile, girth/.223, head, lead, z


def build_wings(mat, start, reach, rise, width, tip=None):
    """Tapered paddles curve out from the shoulder before sweeping back."""
    wings, hinges = [], []
    for side, label in [(1, 'L'), (-1, 'R')]:
        x0, z0 = start
        x1, z1 = reach
        wing = make_ellipsoid('Wing_'+label, (0,0,0), (1,1,1), segs=16, rings=12, mat=mat)
        if tip:
            wing.data.materials.append(tip)
            for face in wing.data.polygons:
                if face.center.z < -.22 + .10*math.cos(9*face.center.y):
                    face.material_index = 1
        for v in wing.data.vertices:
            p = v.co
            t = .5-.5*p.z
            p.x = side*(x0+(x1-x0)*t + .023*math.sin(t*math.pi)) + .042*p.x
            p.z = z0+(z1-z0)*t + width*.6*p.y
            p.y = -.079+rise*t + width*p.y
        wing.data.update()
        wings.append(wing)
        hinges.append((side*x0, -.055, z0-.029))
    return wings, hinges


def surface(form, x, z):
    ok, pt, normal, _ = form.ray_cast(Vector((x, -1, z)), Vector((0, 1, 0)))
    if not ok:
        raise ValueError(f"Facial landmark off skin at {x}, {z}")
    return pt.y, normal


def build_expression(P, skin, eye_z, spacing, radius, style):
    # A pair of matte ink dots. On a tiny face even 2 mm of asymmetry reads.
    eyes = []
    for side in (1, -1):
        x = side*spacing
        y, _ = surface(skin, x, eye_z)
        if style == 'skipper':
            rx, rz = (.014, .009) if side > 0 else (.011, .011)
        else:
            flat = {'joy':1.1,'rush':.82,'smug':.75,'schemer':.75,'royal':.73,
                    'lion':.88,'bully':.82,'chief':.88,'stern':.9}[style]
            rx = radius
            rz = radius*(flat if side > 0 or style in ('joy','stern','royal') else .98)
        eyes.append(make_ellipsoid("Eye", (x, y-.002, eye_z), (rx,.007,rz),
                     rot=(0,0,side*math.radians(24)), segs=14, rings=9, mat=P['eye_blk']))
    return eyes


def build_button_bill(P, skin, eye_z, width, pitch, gape, goose):
    """Two rounded pads meet on a tilted seam. The hinge is buried in the face."""
    height = width*.365
    depth = width*(.88 if goose else .77)
    z = eye_z-.023
    front, _ = surface(skin, 0, z)
    y = front-depth*.26
    pads = []
    for sign, name, mat in [(1, 'Bill_upper', 'orange'), (-1, 'Bill_lower', 'orange_low')]:
        # Broad nearly flat rims with a small rounded return into the mouth.
        stations = []
        for lift, size in [(-.06,.76),(.02,.96),(.13,1),(.42,.98),(.74,.84),(.96,.56),(1.02,.22)]:
            w = width*size*(1 if sign == 1 else .97)
            d = depth*size*(1 if sign == 1 else .95)
            stations.append((sign*(height*lift+.001+gape*.5), 0, w, d, d))
        pad = build_loft_z(name, sorted(stations), n_seg=20, mat=P[mat])
        for v in pad.data.vertices:
            p = v.co
            if abs(p.x)+abs(p.y) < .00001:
                p.z = sign*(height*1.03+.001+gape*.5) if p.z*sign > height*.5 else 0
            p.z += pitch*p.x + .002*(p.x/width)**2
            p.y += .007*(p.x/width)**2
        pad.data.update()
        pad.location = (0,y,z)
        apply_transform(pad)
        pads.append(pad)
    seam = make_ellipsoid("BillSeam", (0,y,z), (width*.948,depth*.945,.002+gape*.68),
                          rot=(0,-math.atan(pitch),0), segs=20, rings=6, mat=P["mouth"])
    return [pads[0]], [pads[1],seam], (0, front+.022, z)


def backwards_cap(P):
    """Rolled opening over the forehead, cap peak behind the head."""
    green, accent = P['sage'], P['coral']
    parts = []
    cap = build_loft_z("BackwardsCap", [
        (.572,-.022,.162,.166,.171), (.582,-.022,.162,.166,.171),
        (.620,-.019,.162,.163,.170), (.659,-.016,.149,.149,.155),
        (.693,-.014,.124,.123,.128), (.718,-.013,.087,.087,.090),
        (.733,-.013,.041,.041,.043), (.736,-.013,.015,.016,.016),
    ], n_seg=40, cap_bottom=False, mat=green)
    for v in cap.data.vertices:
        p = v.co
        arch = math.sqrt(max(0, 1-(p.x/.063)**2)) if p.y < -.105 else 0
        t = max(0,(.736-p.z)/.164)
        p.z += (-.223*(p.y+.022)+.056*arch)*t
    cap.data.update()
    rim = cap.modifiers.new("RolledEdge", 'SOLIDIFY')
    rim.offset, rim.thickness = 1, .008
    bevel = cap.modifiers.new("SoftSeam", 'BEVEL')
    bevel.width, bevel.segments = .003, 2
    bevel.limit_method = 'ANGLE'
    bevel.angle_limit = .78
    apply_all_modifiers(cap)
    set_smooth(cap)
    parts.append(cap)

    peak = build_loft_z("RearPeak", [
        (-.011,.160,.112,.068,.075), (-.009,.160,.130,.081,.085),
        (.000,.160,.139,.086,.091), (.009,.160,.136,.084,.089),
        (.014,.160,.120,.074,.079),
    ], n_seg=32, mat=green)
    for v in peak.data.vertices:
        p = v.co
        p.z += .559-.24*(p.y-.126)-.025*(p.x/.139)**2
    peak.data.update()
    parts.extend([peak,
        make_ellipsoid("CapButton", (0,-.013,.747), (.022,.022,.014), segs=16,rings=8,mat=accent),
        make_rounded_box("Snapback", (0,-.195,.629), (.120,.020,.033),
                         bevel=.008, segs=3, mat=accent)])
    for i in (-1,0,1):
        parts.append(make_ellipsoid("Snap", (.030*i,-.205,.629), (.006,.002,.006),
                                    segs=10, rings=6, mat=P['snap']))
    for x,z,angle,length in [(-.013,.673,-.18,.052),(.017,.685,.37,.064)]:
        parts.append(make_ellipsoid("Tuft", (x,-.181,z), (.019,.019,length),
                                    rot=(-.13,angle,0), segs=14,rings=10,mat=P['white']))
    return parts


def scout_scarf(P, form):
    # Follow the changing chest section from collar to the point of the bib.
    # Both rolled edges tuck under the skin. Use a single curved surface so
    # the inside of the fold cannot intersect itself at the nape.
    profile = [(0,-.006),(.025,.004),(.08,.010),(.32,.014),(.58,.014),
               (.80,.012),(.94,.009),(.985,.005),(1,-.006)]
    cloth = build_loft_z("Bandana", [(i,0,1,1,1) for i in range(len(profile))],
                         n_seg=40, cap_bottom=False, cap_top=False, mat=P['poppy'])
    for v in cloth.data.vertices:
        p = v.co
        t, offset = profile[round(p.z)]
        angle = math.atan2(p.x,-p.y)
        point = max(0,1-abs(angle)/1.27)
        z = .405+.006*p.x - (1-t)*(.043+.084*point)
        axis = Vector((p.x,p.y,0))
        hit, pos, _, _ = form.ray_cast(axis*.4+Vector((0,0,z)), -axis)
        if not hit:
            raise ValueError('Missing neck section')
        v.co = pos+axis*offset
    set_smooth(cloth)
    parts = [cloth, make_ellipsoid("ScarfKnot", (.146,-.055,.388),(.025,.026,.025),
                                    segs=12,rings=8,mat=P["poppy"])]
    for i in range(2):
        parts.append(make_ellipsoid("ScarfEnd", (.186,-.050+i*.015,.405-i*.055),
                    (.023,.019,.056),rot=(-.20,1.14+i*1.09,0),segs=14,rings=8,mat=P["poppy"]))
    return parts


def paddle_wings(mat):
    wings, hinges = [], []
    for side, label in [(1,'L'), (-1,'R')]:
        pivot = (side*.139,-.012,.342)
        wing = make_ellipsoid('Wing_'+label, (0,0,0), (.045,.071,.124),
                              segs=16, rings=12, mat=mat)
        for v in wing.data.vertices:
            p = v.co
            f = .5-p.z/.248
            p.x += side*(.014+.056*f+.011*math.sin(f*math.pi))
            p.y *= .92+.11*f
        wing.data.update()
        wing.rotation_euler.x = .66
        wing.location = (pivot[0],.011,.275)
        apply_transform(wing)
        wings.append(wing)
        hinges.append(pivot)
    return wings, hinges


def place(parts, center, rot=(0,0,0)):
    """Work on the accessory at the origin, then seat it as a unit."""
    frame = Matrix.Translation(Vector(center)) @ Euler(rot).to_matrix().to_4x4()
    for obj in parts:
        obj.matrix_world = frame @ obj.matrix_world
        apply_transform(obj)
    return parts


def patch(name, rows, mat, wrap=False):
    """Grid, with optional closed rings. Rows run from hem to collar."""
    bm = bmesh.new()
    previous = None
    for points in rows:
        ring = [bm.verts.new(p) for p in points]
        if previous:
            for i in range(0 if wrap else 1, len(ring)):
                bm.faces.new((previous[i-1], previous[i], ring[i], ring[i-1]))
        previous = ring
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    assign_mat(obj, mat)
    set_smooth(obj)
    return obj


def fit(form, a, z, ease, cy=0):
    axis = Vector((math.sin(a), -math.cos(a), 0))
    hit, pos, _, _ = form.ray_cast(axis*.55+Vector((0,cy,z)), -axis)
    if not hit:
        raise ValueError(f'Missed section of {form.name} at {a}, {z}')
    return pos+axis*ease


def wrap(form, name, mat, edges, cy=0, ease=.014, trim=None, stripe=None):
    # Bridge the small differences between the tailoring form and the baked
    # voxel skin. Ease rolls off at both edges, tucking into the bird.
    sections = [(0,-.008),(.025,ease*.7),(.065,ease),(.18,ease),
                (.35,ease),(.45,ease),(.55,ease),(.68,ease),(.82,ease),
                (.935,ease),(.975,ease*.7),(1,-.008)]
    cols = 40
    rows = [[] for _ in sections]
    for i in range(cols):
        a = math.tau*i/cols
        low, high = edges(math.sin(a), math.cos(a))
        for row, (t, d) in zip(rows, sections):
            row.append(fit(form, a, low+(high-low)*t, d, cy))
    obj = patch(name, rows, mat, True)
    for color, bands in ((trim, (0,1,9,10)), (stripe, (5,))):
        if color:
            obj.data.materials.append(color)
            for face in obj.data.polygons:
                if face.index//cols in bands:
                    face.material_index = len(obj.data.materials)-1
    return obj


def piping(form, name, mat, path, radius=.008, ease=.018):
    pts = [fit(form, a, z, ease, cy) for a,z,cy in path]
    return build_tube_along_points(name, pts, radius, n_seg=8, mat=mat)


def roundel(name, loc, r, mat, rot=(0,0,0)):
    return make_ellipsoid(name, loc, (r,r*.49,r), rot=rot, segs=14, rings=8, mat=mat)


def belt(P, form, z, blue=False):
    strap = P['lens_slate'] if blue else P['mallard_tan']
    metal = P['ice'] if blue else P['gold']
    buckle = build_rounded_buckle('Clasp', .108 if blue else .089, .072, .015, .020, metal)
    y, _ = surface(form, 0, z)
    place([buckle], (0,y-.022,z))
    return [wrap(form, 'Belt', strap, lambda s,c: (z-.027,z+.027)), buckle]


def pouch(P, form, a, z, cloth, button, w=.112, square=False, envelope=False):
    h = w*.85
    parts = [make_rounded_box("Pocket", (0,0,0), (w,.045,h), bevel=.018, segs=3, mat=cloth),
             make_rounded_box("Flap", (0,-.019,.212*h), (w*1.01,.027,h*.61),
                              bevel=.012, segs=3, mat=cloth)]
    if square:
        parts.append(make_rounded_box("Latch", (0,-.035,-.08*h), (w*.24,.018,w*.24),
                                     bevel=.008, segs=2, mat=button))
    else:
        parts.append(roundel("Snap", (0,-.035,-.055*h), w*(.18 if envelope else .131), button))
    if envelope:
        for s in (-1,1):
            parts.append(make_ellipsoid("GoldFold", (s*w*.218,-.034,h*.19), (.007,.005,w*.32),
                                        rot=(0,s*.89,0), segs=10,rings=6,mat=button))
    return place(parts, fit(form,a,z,.028), (0,0,a))


def headband(form, mat, z, cy, tilt, height, stripe=None):
    def edges(s,c):
        mid = z+c*tilt
        return mid-height*.5, mid+height*.5
    return wrap(form, 'Sweatband', mat, edges, cy, .014, stripe=stripe)


def ribbons(form, mat, z, cy, side=False):
    a = 2.10 if side else math.pi
    knot = fit(form, a, z, .014, cy)
    ball = make_ellipsoid("Knot", knot, (.031,.028,.032), segs=12, rings=8, mat=mat)
    tails = []
    for i in (1,-1):
        center = (.064,.053,-.033+.042*i) if side else (i*.046,.040,-.035)
        tilt = 1.13+i*.52 if side else -i*.95
        tails.append(make_ellipsoid("Tie", center, (.030,.021,.073), rot=(.32,tilt,.43 if side else 0),
                                    segs=14, rings=9, mat=mat))
    return ball, place(tails, knot), tuple(knot)


def goggles(form, cy, z, radius, strap, rim, glass, hood=False):
    parts = []
    if not hood:
        parts.append(headband(form, strap, z-.051, cy, .040, .048))
    for s in (-1,1):
        x = s*radius*1.04
        y = cy-.106 if hood else surface(form,x,z)[0]
        # Circular, raised rims. Front normal tilted towards the crown.
        pieces = [make_cylinder('Housing', (0,0,0), radius, radius*.60, rot=(math.pi/2,0,0),
                                verts=20, bevel=radius*.115, mat=rim),
                  make_ellipsoid('Glass', (0,-radius*.291,0), (radius*.80,radius*.20,radius*.80),
                                 segs=18,rings=10,mat=glass)]
        parts.extend(place(pieces, (x,y-.011,z), (-.61,0,s*.40)))
    y = cy-.140 if hood else surface(form,0,z)[0]-.012
    parts.append(make_rounded_box("Bridge", (0,y,z), (.058,.030,.027), bevel=.009, segs=2, mat=rim))
    return parts


def peaked_cap(P, loc, radius, sailor):
    top = P['ink' if sailor else 'scarlet']
    ribbon = P['marine' if sailor else 'gold']
    r = radius
    def disc(name, profile, mat):
        return build_loft_z(name, [(z*r,0,d*r,d*r,d*r) for z,d in profile], n_seg=32, mat=mat)
    parts = [
        disc("CapBand", [(-.065,.87),(-.048,.961),(.006,.985),(.175,.99),(.19,.91)], P['ink']),
        disc("Braid", [(.01 if sailor else .071,.98),(.028 if sailor else .084,1.012),
                       (.15,1.015),(.183,.985)], ribbon),
        disc("Crown", [(.153,.93),(.181,1.09),(.30,1.21),(.47,1.23),(.65,1.13),
                       (.82,.85),(.955,.46),(.99,.14)],top),
    ]
    peak = make_ellipsoid("Peak", (0,-.878*r,.006), (.955*r,.53*r,.020), segs=28,rings=10,mat=P['navy'])
    for v in peak.data.vertices:
        p = v.co
        p.z += .18*(p.y+.83*r)-.033*(p.x/r)**2
    peak.data.update()
    parts.append(peak)
    if sailor:
        parts.append(roundel("Coin", (0,-1.194*r,.48*r),.042,P['gold']))
        parts.append(make_rounded_box('Anchor',(0,-1.194*r-.021,.48*r),(.007,.006,.052),
                                      bevel=.002,segs=2,mat=P['brass']))
        for dz,w in [(.011,.029),(-.016,.040)]:
            parts.append(make_rounded_box('Bar',(0,-1.194*r-.021,.48*r+dz),(w,.006,.006),
                                          bevel=.002,segs=2,mat=P['brass']))
    else:
        parts.append(make_rounded_box("Diamond", (0,-1.205*r,.434*r), (.058,.031,.058),
                                      rot=(0,.785,0), bevel=.012, mat=P['gold']))
    return place(parts,loc,(-.293, .045 if sailor else -.045,0))


def patrol_helmet(P, loc):
    parts = [build_loft_z('Helmet', [(z,0,r,r,r) for z,r in [
        (-.012,.166),(.012,.179),(.072,.166),(.118,.145),(.156,.105),(.182,.059),(.19,.018)]],
        n_seg=32, mat=P['cobalt']),
        make_torus("Roll",(0,0,.008),.170,.027,major_seg=32,minor_seg=10,mat=P['cobalt']),
        build_loft_z('Band',[(z,0,r,r,r) for z,r in [(.019,.173),(.026,.181),(.066,.177),
                     (.086,.169),(.089,.155)]],n_seg=32,mat=P['sky_blue']),
        roundel('Coin',(0,-.16,.092),.045,P['gold'],(-.34,0,0))]
    for angle in (0, math.pi/2):
        parts.append(make_ellipsoid('Spark',(0,-.182,.099),(.008,.005,.029),
                                    rot=(-.34,angle,0), segs=10,rings=6,mat=P['honey']))
    return place(parts,loc,(-.24,0,0))


def crown(P, loc, imperial):
    r, h = (.119,.131) if imperial else (.075,.091)
    count = 5 if imperial else 3
    def point(a,t,d=0):
        high = (.55+.45*(1-abs(math.sin(a*count*.5)))**2)
        rr = r*(.91+.16*t)+d
        return rr*math.sin(a), -rr*math.cos(a), t*h*high
    # Model inside and outside, so a high camera sees the hollow crown.
    sections = [(0,-.008),(.05,0),(.35,.002),(.92,.002),(1,0),
                (1,-.011),(.92,-.015),(.35,-.015),(.04,-.015)]
    parts = [patch('Crown',[[point(math.tau*i/(count*10),t,d) for i in range(count*10)]
                           for t,d in sections],P['gold'],True)]
    for i in range(count):
        tip = .023 if imperial else .016
        parts.append(make_ellipsoid('Finial',point(math.tau*i/count,1.01,-.005),
                                    (tip,tip,tip),segs=12,rings=8,mat=P['honey']))
    gem = P['gem_red' if imperial else 'gem_cyan']
    if imperial:
        parts.extend([make_torus('Band',(0,0,.008),r*.94,.010,major_seg=32,minor_seg=8,mat=P['honey']),
                      roundel("Bezel",(0,-r,h*.52),.037,P['honey'])])
    parts.append(roundel("Jewel",(0,-r-.009,h*.52),r*.244,gem))
    return place(parts,loc,(-.18 if imperial else -.10,0 if imperial else .21,0))


def royal_cape(P, form):
    def fold(a,t):
        # Widen the opening towards the feet. Flutes flatten as they reach
        # the shoulders. The central back pleat clears the moving tail.
        phi = a + (.16+.72*(1-t)**.5)*math.cos(a/2)
        s,c = math.sin(phi),math.cos(phi)
        low = .071+.012*math.cos(10*phi)
        z = low+(.471-.042*c-low)*t
        radius = .326-.130*t**2-.049*t**6+.015*math.cos(10*phi)*(1-t)
        train = max(0,-c)**3*(.092+.041*math.sin(math.pi*t))*(1-t**4)
        return radius*s, -.027*t-radius*c+train, z
    cols = 48
    levels = [0,.024,.093,.23,.41,.6,.75,.86,.93,.98,1]
    rows = [[fold(math.tau*i/cols,t) for i in range(cols+1)] for t in levels]
    robe = patch('Velvet',rows,P['crimson'])
    lining = robe.modifiers.new("Lining", 'SOLIDIFY')
    lining.thickness = .009
    apply_all_modifiers(robe)
    parts = [robe, build_tube_along_points('Train', rows[0], .012,n_seg=8,mat=P['gold'])]
    for i in (0,-1):
        parts.append(build_tube_along_points("Border",[row[i] for row in rows],
                                             .010,n_seg=8,mat=P['gold']))
    for i in range(12):
        a = i*math.pi/6
        x,y,z = fold(a,1)
        parts.append(make_ellipsoid("Ruff", (x,y,z), (.072,.063,.052),
                                    rot=(.24,0,a),segs=12,rings=8,mat=P['white']))
        if i:
            parts.append(make_ellipsoid("Ermine", (x+.056*math.sin(a),y-.056*math.cos(a),z+.016),
                                        (.008,.009,.013),rot=(.56,0,a),segs=8,rings=6,mat=P['mane_brown']))
    y = surface(form,0,.416)[0]
    parts.extend([roundel("Buckle",(0,y-.036,.424),.045,P['gold']),
                  roundel("Ruby",(0,y-.050,.424),.032,P['gem_red'])])
    return parts


def festive_coat(P, form):
    gold = P['honey']
    parts = [wrap(form,'Brocade',P['scarlet'],lambda s,c:(.263+.028*max(0,-c)**5,.473),trim=gold),
             wrap(form,'StandCollar',P['red'],lambda s,c:(.459,.508),-.04,.019,trim=gold)]
    for s in (-1,1):
        parts.append(piping(form,'Placket',gold,[(s*.038,z,-.028) for z in
                            (.268,.30,.34,.39,.425,.47,.50)],.005))
    for z in (.358,.423):
        y = surface(form,0,z)[0]-.025
        parts.append(make_rounded_box("Frog",(0,y,z),(.094,.015,.016),bevel=.006,segs=2,mat=gold))
        for x in (-.043,0,.043):
            parts.append(roundel("Toggle",(x,y-.005,z),.015,gold))
    parts.append(wrap(form,'SilkCord',P['crimson'],lambda s,c:(.33-.118*s,.345-.118*s),ease=.024))
    parts.extend(pouch(P,form,.51,.232,P['scarlet'],gold,.132,envelope=True))
    return parts


def lion_hood(P, form, cy, z):
    # Open the hood around the actual cheek contour. A closed ellipsoid
    # intersecting the face leaves a jagged edge across the chin.
    rings = [[] for _ in range(7)]
    for i in range(40):
        a = i*math.tau/40
        s,c = math.sin(a),math.cos(a)
        x, h = .135*s, .106*c-.008
        y = surface(form,x,z+h)[0]
        for row,(r,depth) in zip(rings,[(.94,y+.022),(.985,y-.004),(1.03,y-.014),
                                       (1.13,y-.017),(1.23,y-.009),(1.29,y+.027),(1.31,cy+.040)]):
            row.append((x*r,depth,z+h*r))
    parts = [patch('Hood',rings,P['tan'],True),
             make_ellipsoid('BackMane',(0,cy+.089,z),(.191,.116,.192),segs=20,rings=12,mat=P['chestnut'])]
    for i in range(7):
        a = math.tau*i/7
        parts.append(make_ellipsoid('Curl',(.109*math.sin(a),cy+.155,z+.105*math.cos(a)),
                                    (.088,.064,.099),segs=12,rings=8,mat=P['chestnut']))
    for i in range(12):
        a = math.tau*i/12
        x, dz = math.sin(a), math.cos(a)
        parts.append(make_ellipsoid('Mane',(.176*x,cy+.052,z+.169*dz),
                                    (.068,.109,.071),rot=(0,a,0),segs=12,rings=9,mat=P['chestnut']))
    for s in (-1,1):
        parts.extend([roundel('Ear',(s*.131,cy-.055,z+.151),.061,P['tan']),
                      roundel('InnerEar',(s*.131,cy-.080,z+.150),.033,P['buff'])])
    for i in (-1,0,1):
        parts.append(make_ellipsoid("Plume", (i*.025,cy-.022,z+.238-.018*abs(i)),
                     (.022,.035,.075),rot=(-.49,i*.39,0),segs=12,rings=8,mat=P['scarlet']))
    parts.extend(goggles(None,cy,z+.159,.045,None,P['brass'],P['ice'],True))
    return parts


def varsity(P,form,cy,z):
    body = [wrap(form,'Jersey',P['cobalt'],lambda s,c:(.144+.117*max(0,-c)**4,.449-.029*c),
                 trim=P['white'])]
    for s in (-1,1):
        for a in (1.01,1.21):
            body.append(piping(form,'SideStripe',P['white'],[(a*s,v,0) for v in
                               (.158,.193,.236,.280,.323,.352,.387,.416)],.009,.014))
    path = [(i*math.pi/20,.466-.033*math.cos(i*math.pi/20),-.04) for i in range(-20,21)]
    body.append(piping(form,'Chain',P['gold'],path,.012,.016))
    for a,h,y in path[1::2]:
        body.append(roundel('Link',fit(form,a,h,.017,y),.016,P['honey'],(0,0,a)))
    y = surface(form,0,.394)[0]-.031
    body.append(roundel('Medal',(0,y,.394),.042,P['gold'],(-.48,0,0)))
    head = [headband(form,P['cobalt'],z+.033,cy,.044,.058)]
    # Swept tapered locks with the tips falling to one side and down the nape.
    for i in range(3):
        points = [(0,-.072,.089),(.003,-.036,.175),(.031,.047,.213),
                  (.078,.129,.224),(.139,.202,.190),(.169,.230,.141)]
        head.append(build_tube_along_points("Comb",
            [(x-.012*i,cy+y+.045*i,z+h-.066*i) for x,y,h in points],
            [.065,.084,.079,.062,.036,.007],n_seg=14,mat=P['red' if i else 'poppy']))
    return body,head

def pack_character(part_map, pivots, scale=1.0, bake_ao=True):
    """Extract bone parts into DKV2 dict with full cross-part 48-ray BVH AO baking + ground occlusion!"""
    out = {}
    merged_map = dict(part_map)
    if merged_map.get("eyeDots") and merged_map.get("head"):
        merged_map["head"] = list(merged_map["head"]) + merged_map["eyeDots"]
        del merged_map["eyeDots"]
    # Build unified BVH across ALL visible character parts (body + helmet + bill + wings + jaw + accessories)
    # so helmet brim casts real soft AO onto forehead, bill casts AO onto cheeks, wings onto belly, feet onto ground!
    all_occ_objs = []
    for pname, objs in merged_map.items():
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
            ao_bvh=ao_bvh,
            ao_ground_z=0.0 if pname in ("belly", "wings", "wingL", "wingR") else None,
            ao_dist=0.22,
        )
        if data is not None:
            out[pname] = data
    return out


def chick(P, form):
    body = belt(P,form,.192)
    body.extend(pouch(P,form,.72,.181,P['leather'],P['brass'],.107))
    body.append(make_ellipsoid("Bib",(0,-.151,.268),(.116,.051,.089),
                               rot=(-.48,0,0),segs=22,rings=12,mat=P['butter']))
    head = goggles(form,-.026,.619,.073,P['leather'],P['gold'],P['sky_blue'])
    head.append(build_tube_along_points("Curl",[
        (-.026,-.019,.669),(.005,-.015,.693),(.032,-.004,.715),
        (.037,.006,.743),(.022,.009,.768),(-.002,.004,.772)],
        [.044,.041,.031,.021,.014,.005],n_seg=14,mat=P['yellow']))
    return body, head


def officer(P,form):
    body = [wrap(form,'Peacoat',P['ink'],lambda s,c:(.129,.368-.043*max(0,c)**4)),
            wrap(form,'GoldHem',P['gold'],lambda s,c:(.126,.145),ease=.018),
            wrap(form,'Lapels',P['navy'],lambda s,c:(.34-.062*max(0,c)**4,.386-.053*max(0,c)**6),
                 ease=.022)]
    for s in (-1,1):
        for z in (.194,.267):
            x = s*.073
            y = surface(form,x,z)[0]-.023
            body.append(roundel("BrassButton",(x,y,z),.021,P['gold'],(0,0,s*.26)))
    return body,peaked_cap(P,(0,-.022,.537),.193,False)


def neckerchief(P, form, sailor):
    if sailor:
        parts = [wrap(form, "SailorCollar", P['marine'],
                     lambda s,c:(.394-.047*abs(c)**4,.478-.094*max(0,c)**3),
                     -.035,.023,stripe=P['white'])]
        knot = (0,surface(form,0,.376)[0]-.027,.376)
    else:
        parts = [wrap(form,"Bandana",P['honey'],lambda s,c:(.427-.092*max(0,c)**4,.496-.030*c),
                      -.04,.019)]
        knot = fit(form,math.pi,.474,.016,-.04)
    parts.append(roundel("TieKnot",knot,.029,P['honey']))
    for s in (-1,1):
        parts.append(make_ellipsoid("TieEnd",(s*.045,knot[1]+(-.032 if sailor else .043),knot[2]-.054),
                                    (.025,.020,.079),rot=(-.49 if sailor else .56,-s*.64,0),
                                    segs=14,rings=8,mat=P['honey']))
    return parts


def zip_bag(P,form):
    z = .243
    y = surface(form,0,z)[0]-.025
    return [wrap(form,"Webbing",P['ink'],lambda s,c:(.236-.025*c,.274-.025*c)),
            make_rounded_box("WaistPack",(0,y,z),(.241,.099,.117),bevel=.047,segs=4,mat=P['cobalt']),
            make_rounded_box("Zip",(0,y-.049,z+.015),(.188,.013,.014),bevel=.006,segs=2,mat=P['ice']),
            make_rounded_box("Pull",(.083,y-.058,z),(.010,.009,.036),bevel=.004,segs=2,mat=P['ice']),
            roundel("Tab",(.083,y-.060,z-.027),.022,P['orange'])]


def down(P,cy,z,mat):
    return [make_ellipsoid("Tuft",(s*.021,cy+.026,z+.176),(.019,.024,.062),
                           rot=(-.48,s*.40,0),segs=12,rings=8,mat=mat) for s in (-1,1)]


def slate_mane(P, cy, z):
    slate = P['slate']
    head = [make_ellipsoid('Undercoat',(0,cy+.119,z-.025),(.212,.156,.206),
                           segs=20,rings=12,mat=slate)]
    for i in range(7):
        a = math.tau*i/7
        head.append(make_ellipsoid('Nape',(.115*math.sin(a),cy+.231,z-.024+.122*math.cos(a)),
                                   (.085,.046,.123),rot=(.40,.47*math.sin(a),0),segs=12,rings=8,mat=slate))
    # Shingled feathers sweep away from the face. Keep the central chin clear.
    for layer in range(3):
        for i in range(-5,6):
            a = .51*i + .05*(layer-1)
            s,c = math.sin(a),math.cos(a)
            x = (.175+.023*layer)*s
            dz = (.178+.021*layer)*c-.043
            head.append(make_ellipsoid("RuffFeather",(x,cy-.006+.075*layer,z+dz),
                                        (.068,.061,.102),rot=(-.34,a+.18*s,0),
                                        segs=10,rings=7,mat=slate))
    for s in (-1,1):
        head.append(make_ellipsoid("EarTip",(s*.084,cy-.059,z+.154),(.037,.043,.081),
                                    rot=(-.60,s*.92,0),segs=12,rings=8,mat=P['arctic']))
    head.append(roundel("Sun",(0,cy-.096,z+.126),.041,P['orange_low'],(-.47,0,0)))
    return head


def nemes(P, cy, z):
    # Ring edges define the inlaid blue and gold stripes from nape to brow.
    def striped(name, rows):
        piece = build_loft_z(name,rows,n_seg=24,mat=P['gold'])
        piece.data.materials.append(P['marine'])
        for face in piece.data.polygons:
            band = sum(h < face.center.z for h,*_ in rows)
            face.material_index = int(band in (1,3,5,7,9))
        return piece

    back = striped('Nemes', [
        (-.225,.12,.016,.012,.022),(-.176,.116,.061,.043,.066),
        (-.126,.103,.122,.077,.118),(-.076,.090,.170,.092,.15),
        (-.026,.073,.193,.100,.174),(.024,.055,.193,.108,.182),
        (.074,.031,.182,.132,.168),(.124,.022,.155,.150,.148),
        (.170,.014,.114,.112,.118),(.197,.010,.047,.043,.058)])
    parts = [back]
    for s in (-1,1):
        flap = striped('Lappet', [
            (-.216,.009,.014,.015,.016),(-.168,.013,.068,.043,.064),
            (-.118,.012,.081,.052,.079),(-.068,.019,.081,.056,.098),
            (-.018,.022,.080,.066,.108),(.032,.028,.074,.081,.102),
            (.082,.030,.071,.087,.094),(.132,.030,.057,.074,.084),
            (.161,.026,.015,.033,.046)])
        for v in flap.data.vertices:
            p = v.co
            p.x += s*(.17-.55*max(0,p.z)-.61*max(0,-p.z-.109))
        flap.data.update()
        parts.append(flap)
    parts.extend([roundel("Sun",(0,-.135,.116),.050,P['gold'],(-.69,0,0)),
                  roundel("Turquoise",(0,-.148,.131),.038,P['gem_cyan'],(-.69,0,0))])
    return place(parts,(0,cy,z))


def faience(P,form):
    collar = wrap(form,'Faience',P['gold'],lambda s,c:(.418-.029*c,.513-.018*c),-.04,.022)
    collar.data.materials.append(P['marine'])
    for face in collar.data.polygons:
        row, col = divmod(face.index,40)
        if 3 <= row <= 7 and (col//2)%2:
            face.material_index = 1
    return collar


def plumage_pattern(skin, cid, cy, z, P):
    # Paint across the unified voxel surface. Interpolated feather colours
    # retain a single connected rig from the forehead to the tip of the tail.
    def fade(x):
        t = min(1,max(0,.5+x/.038))
        return t*t*(3-2*t)

    def marking(x,y,h):
        if cid == 'duck_mallard':
            return max(fade(h-.386),fade(y-.251))
        if cid == 'goose_lion_king':
            return max(fade(h-z+.123),fade(h-.455)*fade(-.065-y)*fade(.043-abs(x)))
        if cid == 'goose_enemy_2':
            return max(fade(h-.47)*fade(z+.087-h),fade(-.038-y))
        if cid == 'goose_boss_slate':
            return max(fade(cy-.050-y)*fade(z-.015-h)*fade(h-z+.126),
                       fade(.422-h)*fade(-.082-y))
        if cid == 'goose_boss_pharaoh':
            return fade(.427-h)*fade(-.036-y)
        limit = -.083+(cy+.021)*fade(h-z+.116)
        return fade(limit-y)*fade(z+.078-h)

    second = {'goose_enemy_2':'white','duck_mallard':'mallard_grn','goose_boss_pharaoh':'butter'}
    color = P[second.get(cid,'cream')]
    mat = skin.data.materials[0].copy()
    skin.data.materials[0] = mat
    nodes = mat.node_tree.nodes
    paint = nodes.new('ShaderNodeVertexColor')
    paint.layer_name = "PlumageTint"
    mat.node_tree.links.new(paint.outputs["Color"],nodes.get("Principled BSDF").inputs["Base Color"])
    attr = skin.data.color_attributes.new(name="PlumageTint",type='BYTE_COLOR',domain='POINT')
    shades = [(mat[k]/255,color[k]/255) for k in ('dkv_r','dkv_g','dkv_b')]
    for v in skin.data.vertices:
        t = marking(*v.co)
        attr.data[v.index].color_srgb = (*(a+t*(b-a) for a,b in shades),1)


def build_character_by_id(char_id):
    P = get_palette()
    goose = char_id.startswith("goose_")
    if char_id not in ALL_CHARACTER_IDS:
        raise ValueError(char_id)
    if goose:
        profile, bs, radius, lead, z = goose_shape(char_id)
        style, color, width, pitch = {
            'goose_white_boss': ('chief','white',.075,.054),
            'goose_lion_king': ('lion','buff',.075,.14),
            'goose_enemy_0': ('stern','white',.077,.016),
            'goose_enemy_1': ('schemer','fog',.077,.155),
            'goose_enemy_2': ('bully','arctic',.076,-.044),
            'goose_enemy_3': ('stern','white',.069,.018),
            'goose_boss_red': ('schemer','white',.070,.193),
            'goose_boss_emperor': ('royal','white',.065,.0),
            'goose_boss_slate': ('chief','ash',.080,-.032),
            'goose_boss_pharaoh': ('stern','yellow',.075,.044),
        }[char_id]
        spacing, eye_r, gape = radius*.636, .0125, .001
        cy = -lead
        head_piv = (0,cy,z)
    else:
        profile = duck_shape(char_id)
        color, style, bs, z, spacing, eye_r, width, pitch, gape = {
            "duck_snowball": ("white","skipper",1,.525,.107,.011,.080,.112,.001),
            "duck_squeaky": ("yellow","joy",1,.493,.110,.013,.065,-.025,.011),
            "duck_mallard": ("duck_brown","rush",1.09,.539,.112,.013,.083,.124,.001),
            "duck_chonker": ("cream","smug",1.42,.466,.122,.013,.095,-.008,.001),
        }[char_id]
        cy = -.029
        head_piv = (0,cy,.506 if style == "skipper" else z-.016)
    plumage = P[color]
    body, form = build_skin(profile, plumage, goose)
    if style == 'royal':
        # Fold the feathers down under the cape, retaining the tail rig.
        for v in body.data.vertices:
            t = max(0,v.co.y-.25)
            v.co.z -= .82*t
            v.co.y -= .28*t
        body.data.update()
    if color in ('fog','arctic','buff','ash','duck_brown') or char_id == 'goose_boss_pharaoh':
        plumage_pattern(body,char_id,cy,z,P)
    bpy.context.view_layer.update()
    feet = build_webbed_feet(P["orange"], x_span=.099*bs, leg_h=.099 if goose else .091,
                             foot_scale=1.15, y_off=-.010)
    eyes = build_expression(P, body, z, spacing, eye_r, style)
    head_objs, jaw_objs, hinge = build_button_bill(P,body,z,width,pitch,gape,goose)
    belly_objs = [body, *feet]
    band_tails = []
    tail_piv = None
    if style == 'skipper':
        wings, hinges = paddle_wings(plumage)
        clothes, hat = scout_scarf(P,form), backwards_cap(P)
    elif style == 'joy':
        wings, hinges = build_wings(plumage,(.121,.333),(.212,.181),.157,.059)
        clothes, hat = chick(P,form)
    elif style == 'rush':
        wings, hinges = build_wings(P['tan'],(.143,.378),(.235,.189),.174,.079,P['mallard_grn'])
        clothes = [wrap(form,'NeckRing',P['cream'],lambda s,c:(.368,.409),cy,.010),
                   wrap(form,'Sling',P['leather'],lambda s,c:(.253-.110*s,.289-.110*s)),
                   *pouch(P,form,.622,.167,P['purse'],P['cream'],.142,square=True)]
        knot,band_tails,tail_piv = ribbons(form,P['poppy'],.604,cy)
        hat = [headband(form,P['poppy'],.628,cy,.024,.069),knot]
    elif style == 'smug':
        wings, hinges = build_wings(plumage,(.207,.344),(.293,.205),.139,.059)
        clothes, hat = officer(P,form)
    else:
        span = .264*bs
        if style == 'royal':
            span += .026
        wings, hinges = build_wings(plumage,(.126*bs,.446),(span,.237),.204,.067)
        if char_id == 'goose_white_boss':
            clothes, hat = varsity(P,form,cy,z)
        elif char_id == 'goose_lion_king':
            clothes = [wrap(form,'Singlet',P['charcoal'],lambda s,c:(.263+.044*max(0,-c)**4,.462-.033*c),
                            -.025,trim=P['gold'])]
            hat = lion_hood(P,form,cy,z)
        elif char_id == 'goose_boss_red':
            clothes = festive_coat(P,form)
            hat = crown(P,(.024,cy+.016,z+.129),False)
        elif char_id == 'goose_boss_emperor':
            clothes = royal_cape(P,form)
            hat = crown(P,(0,cy+.015,z+.075),True)
        elif char_id == 'goose_boss_slate':
            clothes = [wrap(form,"Capelet",P['purse'],lambda s,c:(.383-.026*abs(c)**4,.496-.051*c),
                            -.04,.022),
                       roundel("Fastener",(0,surface(form,0,.427)[0]-.035,.427),.041,P['gold'],(-.51,0,0))]
            hat = slate_mane(P,cy,z)
        elif char_id == 'goose_boss_pharaoh':
            clothes = [faience(P,form)]
            hat = [headband(form,P['gold'],z+.063,cy,.024,.044),*nemes(P,cy,z)]
        elif char_id == 'goose_enemy_0':
            clothes = belt(P,form,.262,True)
            clothes.extend(pouch(P,form,.701,.252,P['cobalt'],P['sky_blue'],.122))
            hat = patrol_helmet(P,(0,cy+.008,z+.052))
        elif char_id == 'goose_enemy_1':
            clothes = neckerchief(P,form,False)
            hat = goggles(form,cy,z+.109,.068,P['leather'],P['iron'],P['lens_amber'])
            hat.extend(down(P,cy,z,plumage))
        elif char_id == 'goose_enemy_2':
            clothes = zip_bag(P,form)
            knot,band_tails,tail_piv = ribbons(form,P['cobalt'],z+.063,cy,True)
            hat = [headband(form,P['cobalt'],z+.073,cy,.027,.076,P['ice']),
                   knot,*down(P,cy,z,P['white'])]
        else:
            clothes = neckerchief(P,form,True)
            hat = peaked_cap(P,(0,cy+.010,z+.054),.144,True)
        if char_id in ('goose_enemy_0','goose_enemy_2'):
            y = surface(form,0,z+.044)[0]
            hat.append(make_ellipsoid("Knob",(0,y-.006,z+.044),(.033,.015,.019),
                                      rot=(-.37,0,0),segs=14,rings=8,mat=P["coral"]))
    belly_objs.extend(clothes)
    head_objs.extend(hat)
    bpy.data.objects.remove(form, do_unlink=True)
    parts = {
        "belly": belly_objs, "wingL": [wings[0]], "wingR": [wings[1]],
        "head": head_objs, "jaw": jaw_objs, "eyeDots": eyes,
    }
    pivots = {
        "belly": (0, 0, .14 if goose else .12), "wingL": hinges[0], "wingR": hinges[1],
        "head": head_piv, "jaw": hinge, "eyeDots": (0, head_piv[1], z),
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
    "goose_boss_slate",
    "goose_boss_pharaoh",
]
