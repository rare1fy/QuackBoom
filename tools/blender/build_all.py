"""
Master Blender 5.2 build pipeline for QuackBoom Escape-from-Duckov 3D asset overhaul:
  1. Builds the full character roster and scene assets in Blender 5.2
  2. Exports quantized binary pack `src/assets/models/duckov_pack.bin` (DKV2 format)
  3. Saves combined inspection scene `docs/blender_assets/quackboom_duckov_cast.blend`
  4. Renders studio contact sheets (`sheet_characters.png`, `sheet_weapons.png`)
     and transparent cast portraits for the lobby and battle HUD.
"""

import math
import os
import sys
import bpy
from mathutils import Vector, Matrix, Euler

SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
if SCRIPT_DIR not in sys.path:
    sys.path.insert(0, SCRIPT_DIR)

ROOT_DIR = os.path.abspath(os.path.join(SCRIPT_DIR, "..", ".."))
ASSETS_OUT = os.path.join(ROOT_DIR, "docs", "blender_assets")
PORTRAITS_RAW = os.path.join(ASSETS_OUT, "portraits_raw")
PACK_OUT = os.path.join(ROOT_DIR, "src", "assets", "models", "duckov_pack.bin")

from duckov_common import (
    reset_scene,
    write_dkv1_pack,
    setup_studio_lights,
    stitch_grid_images,
)
from build_characters import (
    ALL_CHARACTER_IDS,
    build_character_by_id,
    pack_character,
)
from build_weapons import (
    ALL_WEAPON_IDS,
    build_weapon_by_id,
    pack_weapon,
)
from build_plaza_props import (
    ALL_PROP_IDS,
    build_prop_by_id,
    pack_prop,
)
from build_scene_props import (
    ALL_SCENE_PROP_IDS,
    build_scene_prop_by_id,
    pack_scene_prop,
)

PORTRAIT_MAP = {
    "duck_snowball":    ("snowball",   0.46, 1.17),
    "duck_squeaky":     ("squeaky",    0.47, 1.26),
    "duck_mallard":     ("mallard",    0.47, 1.26),
    "duck_chonker":     ("chonker",    0.48, 1.32),
    "goose_white_boss": ("white_boss", 0.72, 1.48),
    "goose_lion_king":  ("lion_king",  0.74, 1.50),
    "goose_enemy_0":       ("goose_enemy_0",       .767, 1.10),
    "goose_enemy_1":       ("goose_enemy_1",       .777, 1.15),
    "goose_enemy_2":       ("goose_enemy_2",       .748, 1.16),
    "goose_enemy_3":       ("goose_enemy_3",       .764, 1.12),
    "goose_boss_red":      ("goose_boss_red",      .740, 1.10),
    "goose_boss_slate":    ("goose_boss_slate",    .816, 1.28),
    "goose_boss_pharaoh":  ("goose_boss_pharaoh",  .801, 1.15),
    "goose_boss_emperor":  ("goose_boss_emperor",  .832, 1.12),
}


def render_single_view(cam_loc, target, out_path, res_x=420, res_y=460, lens=55.0, transparent=False):
    scene = bpy.context.scene
    scene.render.resolution_x = res_x
    scene.render.resolution_y = res_y
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = transparent
    scene.render.image_settings.file_format = 'PNG'
    scene.render.image_settings.color_mode = 'RGBA' if transparent else 'RGB'
    if hasattr(scene.eevee, "taa_render_samples"):
        scene.eevee.taa_render_samples = 24

    cam_data = bpy.data.cameras.new("RenderCam")
    cam_data.type = 'PERSP'
    cam_data.lens = lens
    cam = bpy.data.objects.new("RenderCam", cam_data)
    bpy.context.collection.objects.link(cam)
    scene.camera = cam

    cam.location = Vector(cam_loc)
    direction = Vector(target) - Vector(cam_loc)
    cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

    scene.render.filepath = out_path
    bpy.ops.render.render(write_still=True)

    bpy.data.objects.remove(cam, do_unlink=True)
    bpy.data.cameras.remove(cam_data, do_unlink=True)


def render_portrait(cid, raw_dir):
    """Render the current, studio-lit hero with the same framing in both pipelines."""
    hero_key, bust_z, pdist = PORTRAIT_MAP[cid]
    port_p = os.path.join(raw_dir, f"{hero_key}.png")
    # Keep the two widely spaced dot eyes clear of the bill in a small portrait.
    render_single_view(
        (-0.09 * pdist, -1.05 * pdist, bust_z + 0.055),
        (0.0, -0.04, bust_z),
        port_p,
        res_x=320,
        res_y=320,
        lens=64.0,
        transparent=True,
    )
    print(f"[Portrait] Rendered {hero_key} -> {port_p}")


def add_showcase_character(cid):
    """Keep the original six-column layout, extending into the next row behind the geese."""
    row, col = divmod(ALL_CHARACTER_IDS.index(cid), 6)
    root = bpy.data.objects.new(f"Showcase_{cid}", None)
    root.empty_display_size = 0.08
    root.location = ((col - 2.5) * 0.92, row * 1.15, 0.0)
    bpy.context.scene.collection.objects.link(root)
    return root


def main():
    os.makedirs(PORTRAITS_RAW, exist_ok=True)
    pack_only = os.environ.get("DKV_PACK_ONLY", "0") == "1"
    models_pack = {}
    char_panels = []
    weap_panels = []

    # ---------------------------------------------------------------- 1. Build & Pack All Characters
    for cid in ALL_CHARACTER_IDS:
        reset_scene()
        _, part_map, pivots = build_character_by_id(cid)
        models_pack[f"char:{cid}"] = pack_character(part_map, pivots, scale=1.0)
        if pack_only:
            continue

        # Render 3/4 hero studio card for visual inspection
        is_goose = cid.startswith("goose_")
        target_z = 0.56 if is_goose else 0.41
        cam_dist = 2.05 if is_goose else 1.55
        setup_studio_lights(target=(0.0, 0.0, target_z), dist_scale=1.0)
        panel_p = os.path.join(ASSETS_OUT, f"_c_{cid}.png")
        render_single_view(
            (0.62 * cam_dist, -0.92 * cam_dist, target_z + 0.14 * cam_dist),
            (0.0, 0.0, target_z),
            panel_p,
            res_x=420,
            res_y=460,
            lens=56.0,
            transparent=False,
        )
        char_panels.append(panel_p)

        if cid in PORTRAIT_MAP:
            render_portrait(cid, PORTRAITS_RAW)

    # ---------------------------------------------------------------- 2. Build & Pack All 14 Weapons + 5 Unique Projectiles
    # (`proj:dynamite` & `proj:sheep` alias to `weap:dynamite` & `weap:sheep` in duckovModels.ts, saving 71 KB!)
    for wid in ALL_WEAPON_IDS:
        if wid in ("proj:dynamite", "proj:sheep"):
            continue
        reset_scene()
        objs = build_weapon_by_id(wid)
        models_pack[wid] = pack_weapon(objs)
        if pack_only:
            continue

        # Compute bounding box center & span so every weapon frames crisply in inspection sheet
        xs, ys, zs = [], [], []
        for o in objs:
            if o.type == 'MESH':
                for v in o.data.vertices:
                    wco = o.matrix_world @ v.co
                    xs.append(wco.x); ys.append(wco.y); zs.append(wco.z)
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        cz = 0.5 * (min(zs) + max(zs))
        span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.25)

        if wid.startswith("weap:") or wid in ("proj:rocket", "proj:missile", "proj:goldEgg"):
            setup_studio_lights(target=(cx, cy, cz), dist_scale=0.6)
            safe_name = wid.replace(":", "_")
            panel_p = os.path.join(ASSETS_OUT, f"_w_{safe_name}.png")
            d = span * 2.15
            render_single_view(
                (cx + 0.35 * d, cy - 0.95 * d, cz + 0.38 * d),
                (cx, cy, cz),
                panel_p,
                res_x=360,
                res_y=320,
                lens=55.0,
                transparent=False,
            )
            weap_panels.append(panel_p)

    # ---------------------------------------------------------------- 2.5 Build & Pack All 9 Soft-Clay Diorama Props
    prop_panels = []
    for pid in ALL_PROP_IDS:
        reset_scene()
        objs, gz, ao_d = build_prop_by_id(pid)
        models_pack[pid] = pack_prop(objs, ground_z=gz, ao_dist=ao_d)
        if pack_only:
            continue

        xs, ys, zs = [], [], []
        for o in objs:
            if o.type == 'MESH':
                for v in o.data.vertices:
                    wco = o.matrix_world @ v.co
                    xs.append(wco.x); ys.append(wco.y); zs.append(wco.z)
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        cz = 0.5 * (min(zs) + max(zs))
        span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.5)
        setup_studio_lights(target=(cx, cy, cz), dist_scale=max(0.8, span * 0.7))
        safe_name = pid.replace(":", "_")
        panel_p = os.path.join(ASSETS_OUT, f"_p_{safe_name}.png")
        d = span * 1.95
        render_single_view(
            (cx + 0.55 * d, cy - 0.92 * d, cz + 0.42 * d),
            (cx, cy, cz),
            panel_p,
            res_x=380,
            res_y=360,
            lens=52.0,
            transparent=False,
        )
        prop_panels.append(panel_p)

    # ---------------------------------------------------------------- 2.6 Build & Pack All 18 Soft-Clay Scene Props & Landmarks
    scene_prop_panels = []
    render_scene_sheet = os.environ.get("DKV_SCENE_SHEET", "0") == "1" or not pack_only
    for spid in ALL_SCENE_PROP_IDS:
        reset_scene()
        objs, gz, ao_d = build_scene_prop_by_id(spid)
        models_pack[spid] = pack_scene_prop(objs, ground_z=gz, ao_dist=ao_d)
        if not render_scene_sheet:
            continue

        xs, ys, zs = [], [], []
        for o in objs:
            if o.type == 'MESH':
                for v in o.data.vertices:
                    wco = o.matrix_world @ v.co
                    xs.append(wco.x); ys.append(wco.y); zs.append(wco.z)
        cx = 0.5 * (min(xs) + max(xs))
        cy = 0.5 * (min(ys) + max(ys))
        cz = 0.5 * (min(zs) + max(zs))
        span = max(max(xs) - min(xs), max(ys) - min(ys), max(zs) - min(zs), 0.5)
        setup_studio_lights(target=(cx, cy, cz), dist_scale=max(0.8, span * 0.72))
        safe_name = spid.replace(":", "_")
        panel_p = os.path.join(ASSETS_OUT, f"_sp_{safe_name}.png")
        d = span * 1.92
        render_single_view(
            (cx + 0.52 * d, cy - 0.94 * d, cz + 0.36 * d),
            (cx, cy, cz),
            panel_p,
            res_x=360,
            res_y=340,
            lens=52.0,
            transparent=False,
        )
        scene_prop_panels.append(panel_p)

    # ---------------------------------------------------------------- 3. Write Quantized DKV2 Binary Pack (with BVH AO!)
    write_dkv1_pack(models_pack, PACK_OUT)

    if render_scene_sheet and scene_prop_panels:
        reset_scene()
        sp_sheet = os.path.join(ASSETS_OUT, "sheet_scene_props.png")
        stitch_grid_images(scene_prop_panels, cols=6, out_path=sp_sheet)
        print(f"[Sheet] Saved scene props contact sheet -> {sp_sheet}")

    if not pack_only:
        # ---------------------------------------------------------------- 4. Stitch Visual Inspection Contact Sheets
        reset_scene()
        char_sheet = os.path.join(ASSETS_OUT, "sheet_characters.png")
        stitch_grid_images(char_panels, cols=4, out_path=char_sheet)
        print(f"[Sheet] Saved character contact sheet -> {char_sheet}")

        weap_sheet = os.path.join(ASSETS_OUT, "sheet_weapons.png")
        stitch_grid_images(weap_panels, cols=6, out_path=weap_sheet)
        print(f"[Sheet] Saved weapon contact sheet -> {weap_sheet}")

        prop_sheet = os.path.join(ASSETS_OUT, "sheet_props.png")
        stitch_grid_images(prop_panels, cols=3, out_path=prop_sheet)
        print(f"[Sheet] Saved diorama props contact sheet -> {prop_sheet}")

    # ---------------------------------------------------------------- 5. Save Combined Showcase .blend File for User!
    reset_scene()
    for cid in ALL_CHARACTER_IDS:
        _, part_map, _ = build_character_by_id(cid)
        root_e = add_showcase_character(cid)
        bpy.context.view_layer.update()
        for objs in part_map.values():
            for o in objs:
                o.parent = root_e

    for idx, wid in enumerate(ALL_WEAPON_IDS[:14]):
        objs = build_weapon_by_id(wid)
        col = idx % 7
        row = idx // 7
        off = Vector(((col - 3.0) * 0.95, -1.25 - row * 0.85, 0.32))
        root_e = bpy.data.objects.new(f"Showcase_{wid.replace(':', '_')}", None)
        root_e.empty_display_size = 0.06
        root_e.location = off
        bpy.context.collection.objects.link(root_e)
        bpy.context.view_layer.update()
        for o in objs:
            o.parent = root_e

    setup_studio_lights(target=(0.0, 0.0, 0.5), dist_scale=2.2)
    blend_path = os.path.join(ASSETS_OUT, "quackboom_duckov_cast.blend")
    bpy.ops.wm.save_as_mainfile(filepath=blend_path)
    print(f"[BLEND] Saved full cast showcase -> {blend_path}")


if __name__ == "__main__":
    main()
