import json
from datetime import datetime
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
IDS = ["fengyi", "lu", "su", "laoji", "wushen"]
META = {
    "fengyi": {"displayName": "风衣侦探", "heightPx": 392, "accent": "#E2C47A", "skill": "终章遁走"},
    "lu": {"displayName": "陆", "heightPx": 366, "accent": "#63C7B2", "skill": "紧急处理"},
    "su": {"displayName": "苏", "heightPx": 376, "accent": "#A78BFA", "skill": "墨雾诱饵"},
    "laoji": {"displayName": "老季", "heightPx": 360, "accent": "#B08D57", "skill": "淡墨隐身"},
    "wushen": {"displayName": "污身", "heightPx": 440, "accent": "#C64038", "skill": "踹机干扰 / 污身突进"},
}
PROPS = {
    "fengyi": [{"id": "flashlight", "file": "characters/fengyi/props/fengyi_prop_flashlight.png", "grip": [0.52, 0.58]}],
    "lu": [
        {"id": "folder", "file": "characters/lu/props/lu_prop_folder.png", "grip": [0.50, 0.56]},
        {"id": "keys", "file": "characters/lu/props/lu_prop_keys.png", "grip": [0.52, 0.30]},
    ],
    "su": [{"id": "handheld", "file": "characters/su/props/su_prop_handheld.png", "grip": [0.50, 0.52]}],
    "laoji": [
        {"id": "cane", "file": "characters/laoji/props/laoji_prop_cane.png", "grip": [0.34, 0.20]},
        {"id": "folder", "file": "characters/laoji/props/laoji_prop_folder.png", "grip": [0.54, 0.56]},
    ],
    "wushen": [],
}
SKILL_DIR = {
    "fengyi": "skill_cast_teleport",
    "lu": "skill_cast_heal",
    "su": "skill_cast_smoke",
    "laoji": "skill_cast_veil",
}

missing_all = []
validation = {"passed": [], "failed": []}


def rel(p: Path):
    return str(p.relative_to(ROOT)).replace("\\", "/")


def check_image(path: Path, size=None, require_alpha_corners=False):
    if not path.exists():
        validation["failed"].append({"file": rel(path), "reason": "missing"})
        return None
    with Image.open(path) as im:
        info = {"file": rel(path), "width": im.width, "height": im.height, "mode": im.mode}
        if size and im.size != size:
            validation["failed"].append({**info, "expectedSize": list(size), "reason": "size-mismatch"})
        if require_alpha_corners:
            rgba = im.convert("RGBA")
            corners = [rgba.getpixel((0, 0))[3], rgba.getpixel((im.width - 1, 0))[3],
                       rgba.getpixel((0, im.height - 1))[3], rgba.getpixel((im.width - 1, im.height - 1))[3]]
            info["cornerAlpha"] = corners
            if any(a != 0 for a in corners):
                validation["failed"].append({**info, "reason": "nonzero-corner-alpha"})
        if not any(f["file"] == info["file"] for f in validation["failed"]):
            validation["passed"].append(info)
        return info


def frame_files(cid, action, count):
    return [f"characters/{cid}/sprites/{action}/{cid}_{action}_{i:03d}.png" for i in range(count)]


def make_action(cid, action, frames, fps, loop, batch, note=None, events=None):
    files = frame_files(cid, action, frames)
    missing_all.extend(files)
    obj = {
        "id": action,
        "batch": batch,
        "frames": frames,
        "fps": fps,
        "loop": loop,
        "status": "missing",
        "files": files,
        "missingFrames": files,
    }
    if note:
        obj["note"] = note
    if events:
        obj["events"] = events
    return obj


def detective_actions(cid):
    actions = [
        make_action(cid, "walk_healthy", 8, 10, True, "B"),
        make_action(cid, "walk_injured", 8, 8, True, "B"),
        make_action(cid, "work_channel", 4, 6, True, "B"),
        make_action(cid, SKILL_DIR[cid], 8, 10, False, "B",
                    "fengyi starts from downed_pose; lu injured-to-healthy; su and laoji return to healthy pose."),
        make_action(cid, "hit_react", 4, 12, False, "C", "ends at stand_injured"),
        make_action(cid, "downed_react", 8, 12, False, "C", "ends at downed_pose"),
        make_action(cid, "getup", 8, 10, False, "C", "starts at downed_pose and ends at stand_healthy"),
        make_action(cid, "vault", 8, 12, False, "C"),
        make_action(cid, "idle_healthy", 4, 5, True, "D"),
        make_action(cid, "idle_injured", 4, 5, True, "D"),
        make_action(cid, "downed_crawl", 8, 8, True, "D", "expansion only; crawl rules are not confirmed"),
        make_action(cid, "hide_enter", 4, 10, False, "D", "fps default assigned because order did not specify fps"),
        make_action(cid, "hidden_idle", 4, 5, True, "D", "fps default assigned because order did not specify fps"),
    ]
    return actions


def wushen_actions():
    cid = "wushen"
    return [
        make_action(cid, "patrol_float", 8, 8, True, "B"),
        make_action(cid, "chase_run", 8, 12, True, "B"),
        make_action(cid, "attack", 8, 14, False, "B", events={"hitFrame": 3, "activeFrames": [3, 4]}),
        make_action(cid, "pallet_stun", 4, 8, True, "B"),
        make_action(cid, "kick_cipher", 8, 12, False, "B", events={"hitFrame": 3}),
        make_action(cid, "rewrite_channel", 4, 6, True, "B"),
        make_action(cid, "destroy_channel", 4, 6, True, "B"),
        make_action(cid, "haste_cast", 4, 12, False, "B"),
        make_action(cid, "vault", 8, 12, False, "C"),
        make_action(cid, "break_pallet", 8, 12, False, "C", events={"hitFrame": 3}),
        make_action(cid, "locker_search", 4, 6, True, "C"),
        make_action(cid, "locker_pull", 4, 10, False, "C"),
    ]


characters = {}
for cid in IDS:
    char_dir = ROOT / "characters" / cid
    master = char_dir / "model" / "model_master.png"
    no_props = char_dir / "model" / "model_no_props.png"
    sheet = char_dir / "reference" / "model_sheet.png"
    guide = char_dir / "preview" / f"{cid}_anchor_guide.png"

    for p, size, alpha in [
        (master, (1536, 1536), True),
        (no_props, (1536, 1536), True),
        (sheet, (2048, 1536), False),
        (guide, (512, 512), False),
    ]:
        check_image(p, size, alpha)
    for prop in PROPS[cid]:
        check_image(ROOT / prop["file"], (512, 512), True)

    static_poses = []
    if cid != "wushen":
        for pose in ["stand_healthy", "stand_injured", "downed_pose"]:
            file = f"characters/{cid}/sprites/{pose}.png"
            missing_all.append(file)
            static_poses.append({"id": pose, "file": file, "status": "missing", "missingFile": file})

    actions = wushen_actions() if cid == "wushen" else detective_actions(cid)
    characters[cid] = {
        "displayName": META[cid]["displayName"],
        "heightPx": META[cid]["heightPx"],
        "masterHeightPx1536": {
            "fengyi": 1176, "lu": 1098, "su": 1128, "laoji": 1080, "wushen": 1320
        }[cid],
        "accent": META[cid]["accent"],
        "skill": META[cid]["skill"],
        "model": {
            "master": rel(master),
            "noProps": rel(no_props),
            "sheet": rel(sheet),
        },
        "anchorGuide": rel(guide),
        "props": PROPS[cid],
        "staticPoses": static_poses,
        "actions": actions,
    }

roster = ROOT / "00_preview" / "roster_5char.png"
check_image(roster, (2048, 1152), False)

manifest = {
    "assetSet": "grey-lamp-characters-2d-v1",
    "version": "1.0-delivery-a",
    "generatedAt": datetime.now().strftime("%Y-%m-%d"),
    "cell": {"width": 512, "height": 512, "pivotX": 256, "pivotY": 464},
    "masterCanvas": {"width": 1536, "height": 1536, "pivotX": 768, "pivotY": 1392},
    "roster": rel(roster),
    "characters": characters,
    "deliveryCounts": {
        "A": {"expected": 27, "delivered": 27},
        "B": {"expected": 172, "delivered": 0, "missingEnumerated": 172},
        "C": {
            "claimedBySection8_3": 144,
            "listedActionFrames": 136,
            "delivered": 0,
            "missingEnumerated": 136,
            "undefinedFrameGap": 8,
            "note": "Section 8.1 lists wushen vault8 + break_pallet8 + locker_search4 + locker_pull4 = 24; 4 detectives contribute 112, so enumerated C is 136. Section 8.3 claims 144; the missing 8 frames have no named action."
        },
        "D": {"expected": 96, "delivered": 0, "missingEnumerated": 96},
        "missingEnumeratedTotal": len(missing_all),
    },
    "knownIssues": [
        "B/C/D frames are not generated in this delivery; all enumerated expected frame paths are listed in missingFrames.",
        "model_no_props was generated as a separate reference edit and normalized to the same canvas/scale, but pixel-perfect overlap with model_master requires manual mask/inpaint QA.",
        "Generated RGB backgrounds were removed by border flood fill; laoji cane used product matting. Edge halos and fine paper fragments still require manual alpha QA.",
        "Ground pivot was estimated from visible alpha bbox bottom; coat hems, cane tips, ink drips and feet may need per-action pivot adjustment during engine import.",
        "model_sheet source images were generated at 1773x1330 and resized to the required 2048x1536 canvas.",
        "C-level count in the source order is internally inconsistent by 8 wushen frames; no unnamed fifth action was invented."
    ],
    "missingFrames": missing_all,
    "validation": validation,
}

out = ROOT / "manifest.json"
out.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")
print("manifest", out)
print("missing", len(missing_all))
print("validation failed", len(validation["failed"]))
for f in validation["failed"]:
    print(f)
