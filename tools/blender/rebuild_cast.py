"""Rebuild only character records, staging all outputs outside the checkout.

blender -b --factory-startup --python-exit-code 1 -P tools/blender/rebuild_cast.py -- \
    --out <empty-temp-dir> [--portraits] [--blend]
For a quick mesh check use --characters duck_snowball goose_white_boss --preview.
"""

import argparse
import io
from pathlib import Path
import struct
import sys
from tempfile import TemporaryDirectory

import bpy

sys.dont_write_bytecode = True
HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
sys.path.insert(0, str(HERE))

import duckov_common as common
from build_all import HERO_PORTRAIT_MAP, render_portrait
from build_characters import ALL_CHARACTER_IDS, build_character_by_id, pack_character

PACK = ROOT / "src/assets/models/duckov_pack.bin"
CAST = ROOT / "docs/blender_assets/quackboom_duckov_cast.blend"


def records(data):
    """Keep raw record slices in file order, including the original quantized arrays."""
    buf = io.BytesIO(data)

    def read(n):
        chunk = buf.read(n)
        if len(chunk) != n:
            raise ValueError("Truncated DKV2 record")
        return chunk

    def name():
        return read(read(1)[0]).decode("utf-8")

    if read(4) != b"DKV2":
        raise ValueError("Expected a DKV2 pack")
    result = {}
    for _ in range(struct.unpack("<H", read(2))[0]):
        start = buf.tell()
        key = name()
        if key in result:
            raise ValueError(f"Duplicate DKV2 model: {key}")
        for _ in range(read(1)[0]):
            name()
            read(36)  # pivot, min and max (three float32 vectors)
            vertices, triangles = struct.unpack("<II", read(8))
            # 6 position + 3 normal + 3 color + 2 PBR + 1 AO, then uint16 indices.
            read(15 * vertices + 6 * triangles)
        result[key] = data[start:buf.tell()]
    if buf.tell() != len(data):
        raise ValueError("Unexpected trailing DKV2 bytes")
    return result


def save_cast(objects, scratch, output):
    """Append only the new mesh objects under the original showcase parents."""
    library = scratch / "cast_meshes.blend"
    for obj in objects:
        obj.hide_render = False
    bpy.data.libraries.write(str(library), set(objects))
    # Opening another file invalidates Blender object references. Keep plain names.
    names = {obj.name: cid for obj, cid in objects.items()}
    objects.clear()
    bpy.ops.wm.open_mainfile(filepath=str(CAST), load_ui=False, use_scripts=False)
    parents = {cid: bpy.data.objects["Showcase_" + cid] for cid in ALL_CHARACTER_IDS}
    for parent in parents.values():
        if parent.type != "EMPTY" or not parent.children:
            raise ValueError(f"Unexpected showcase hierarchy: {parent.name}")
        for child in list(parent.children):
            if child.type != "MESH" or child.children:
                raise ValueError(f"Unexpected showcase child: {child.name}")
            bpy.data.objects.remove(child, do_unlink=True)

    with bpy.data.libraries.load(str(library), link=False) as (_, target):
        target.objects = list(names)
    for obj, cid in zip(target.objects, names.values(), strict=True):
        parent = parents[cid]
        for collection in parent.users_collection:
            collection.objects.link(obj)
        obj.parent = parent
    bpy.context.view_layer.update()
    bpy.context.preferences.filepaths.save_version = 0
    bpy.ops.wm.save_as_mainfile(filepath=str(output), copy=True, compress=True)


def main(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--out", type=Path, required=True, help="Empty directory outside this checkout")
    parser.add_argument("--characters", nargs="+", choices=ALL_CHARACTER_IDS, default=ALL_CHARACTER_IDS)
    parser.add_argument("--preview", action="store_true", help="Skip ambient occlusion for a preview pack only")
    parser.add_argument("--portraits", action="store_true", help="Render selected hero portraits to portraits_raw/")
    parser.add_argument("--blend", action="store_true", help="Update the showcase copy for a full release build")
    args = parser.parse_args(argv)
    out = args.out.resolve()
    if out.is_relative_to(ROOT) or (out.exists() and (not out.is_dir() or any(out.iterdir()))):
        parser.error("--out must be a new or empty directory outside the checkout")
    if args.blend and (args.preview or set(args.characters) != set(ALL_CHARACTER_IDS)):
        parser.error("--blend requires the full cast and baked AO")
    source = PACK.read_bytes()
    original = records(source)
    selected = {"char:" + cid for cid in args.characters}
    if not selected <= original.keys():
        parser.error(f"Missing characters in original pack: {selected - original.keys()}")
    out.mkdir(parents=True, exist_ok=True)
    if args.portraits:
        (out / "portraits_raw").mkdir()

    common.reset_scene()
    models = {}
    cast_objects = {}
    for cid in ALL_CHARACTER_IDS:
        key = "char:" + cid
        if key not in selected:
            continue
        _, parts, pivots = build_character_by_id(cid)
        models[key] = pack_character(parts, pivots, bake_ao=not args.preview)
        if args.portraits and cid in HERO_PORTRAIT_MAP:
            common.setup_studio_lights(target=(0, 0, 0.56 if cid.startswith("goose_") else 0.41))
            render_portrait(cid, out / "portraits_raw")
            for light in [o for o in bpy.context.scene.objects if o.type == "LIGHT"]:
                bpy.data.objects.remove(light, do_unlink=True)
        if args.blend:
            for group in parts.values():
                for obj in group:
                    obj.hide_render = True  # isolate the next portrait
                    cast_objects[obj] = cid
        else:
            common.reset_scene()
        print(f"[Cast] {cid} ({len(models)}/{len(selected)})", flush=True)

    with TemporaryDirectory(dir=out) as tmp:
        chunk = Path(tmp) / "characters.bin"
        common.write_dkv1_pack(models, str(chunk))
        replacements = records(chunk.read_bytes())
        if replacements.keys() != selected:
            raise ValueError("Unexpected set of replacement records")
        merged = source[:6] + b"".join(replacements.get(k, v) for k, v in original.items())
        if records(merged) != original | replacements:
            raise ValueError("DKV2 record verification failed")
        if args.blend:
            save_cast(cast_objects, Path(tmp), out / CAST.name)
        target = out / ("duckov_pack.preview.bin" if args.preview else PACK.name)
        target.write_bytes(merged)
        print(f"[Cast] {target} ({len(merged)} bytes), {len(original) - len(selected)} unchanged records")


if __name__ == "__main__":
    main(sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else [])
