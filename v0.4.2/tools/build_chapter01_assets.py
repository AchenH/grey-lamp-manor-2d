#!/usr/bin/env python3
"""Build runtime art for Chapter 01 from the delivered story, map and character packs.

Run from the game root:
    python tools/build_chapter01_assets.py

Sources stay untouched. Outputs live under assets/chapter01/.
Character strips are keyframe assets from the delivered character pack; the
current runtime normalises them into fixed 512x768 placeholder cells and marks
the source in manifest.json so a later formal B/C/D frame pass can replace them.
"""
from __future__ import annotations

import json
import shutil
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageOps

GAME_ROOT = Path(__file__).resolve().parent.parent
CONTENT_ROOT = GAME_ROOT.parent
STORY_ROOT = CONTENT_ROOT / "游戏剧情"
NEW_ART = CONTENT_ROOT.parent / "灰灯山庄_新增美术资料汇总_20261218"
FURNITURE_V2 = NEW_ART / "12_地图精绘_家具扩充包_剧情障碍"
CHAR_SOURCE = GAME_ROOT / "art_source" / "characters_2d" / "characters"
OUT_ROOT = GAME_ROOT / "assets" / "chapter01"
REVIEW_ROOT = GAME_ROOT / "_ch1_review"

CUTSCENE_SOURCE = STORY_ROOT / "第一章美术资源" / "触发动画" / "无字关键帧"
POSTER_SOURCE = STORY_ROOT / "第一章美术资源" / "海报" / "无字底图" / "chapter01_generated_deduction_keyart_v1.png"
CHAPTER_AUDIO = STORY_ROOT / "第一章美术资源" / "音频"

AUDIO_SOURCES = {
    "calm": CHAPTER_AUDIO / "bgm" / "chapter01_bgm_calm_deduction_v1.m4a",
    "chase": CHAPTER_AUDIO / "bgm" / "chapter01_bgm_chase_pressure_v1.m4a",
    "roar": CHAPTER_AUDIO / "sfx" / "chapter01_sfx_wushen_roar_v1.wav",
}
AUDIO_TARGETS = {
    "calm": OUT_ROOT / "audio" / "bgm" / "bgm_calm_deduction.m4a",
    "chase": OUT_ROOT / "audio" / "bgm" / "bgm_chase_pressure.m4a",
    "roar": OUT_ROOT / "audio" / "sfx" / "wushen_roar.wav",
}

FLOOR_SOURCES = {
    "stone_inlay": NEW_ART / "11_现代翻新地面v2" / "modern-gothic-dark-stone-inlay.png",
    "diamond": NEW_ART / "11_现代翻新地面v2" / "modern-gothic-diamond-tile.png",
    "herringbone": NEW_ART / "11_现代翻新地面v2" / "modern-gothic-herringbone-tile.png",
    "slab": NEW_ART / "11_现代翻新地面v2" / "modern-gothic-sparse-slab-tile.png",
    "runner": NEW_ART / "11_现代翻新地面v2" / "luxury-burgundy-gothic-runner.png",
}

PROP_SOURCES = {
    "bookshelf": NEW_ART / "04_地图精绘_家具与障碍物" / "04_家具障碍_哥特高书架.png",
    "table": NEW_ART / "04_地图精绘_家具与障碍物" / "03_家具障碍_雕花实木长桌.png",
    "wardrobe": NEW_ART / "04_地图精绘_家具与障碍物" / "01_家具障碍_哥特藏身衣柜.png",
    "crate": NEW_ART / "04_地图精绘_家具与障碍物" / "02_家具障碍_金属包角旧木箱.png",
    "plant": NEW_ART / "03_地图精绘_墙面与植物" / "01_墙面植物_旧陶盆盆景.png",
    "painting": NEW_ART / "03_地图精绘_墙面与植物" / "02_墙面装饰_哥特山庄油画.png",
    "terminal": NEW_ART / "05_地图精绘_剧情装置" / "01_剧情装置_未破译密码终端.png",
    "terminal_active": NEW_ART / "05_地图精绘_剧情装置" / "02_剧情装置_破译中密码终端.png",
    "scanner": NEW_ART / "05_地图精绘_剧情装置" / "03_剧情装置_档案校验扫描系统.png",
    "typewriter": NEW_ART / "05_地图精绘_剧情装置" / "04_剧情装置_豪华定稿打字机.png",
    "supply": NEW_ART / "08_消耗道具与物资箱" / "03_物资箱_可搜索关闭状态.png",
    # v2 家具扩充包（20261218）：推荐 ID 与 v2_ 机位修正版
    "statue_mourning": FURNITURE_V2 / "v2_05_家具障碍_哀悼女神雕像_张扬高俯视.png",
    "dining_table_long": FURNITURE_V2 / "v2_06_家具障碍_超长待客餐桌_高俯视.png",
    "crate_metal_riveted": FURNITURE_V2 / "07_物资箱_铆钉铁皮箱.png",
    "crate_wood_rope": FURNITURE_V2 / "08_物资箱_麻绳普通木箱.png",
    "desk_luxury_clue": FURNITURE_V2 / "09_家具障碍_豪华书桌.png",
    "bonsai_tall_cypress": FURNITURE_V2 / "10_长廊盆景_高瘦层柏.png",
    "bonsai_welcome_pine": FURNITURE_V2 / "11_长廊盆景_迎宾宽松.png",
    "bonsai_corrupted_half_dead": FURNITURE_V2 / "12_异常盆景_半枯鎏金盆.png",
    "painting_scratched_family": FURNITURE_V2 / "13_墙面装饰_刮脸家族肖像.png",
    "painting_manor_panorama": FURNITURE_V2 / "14_墙面装饰_山庄横幅油画.png",
    "tapestry_gothic_torn": FURNITURE_V2 / "15_墙面装饰_哥特挂毯.png",
    "bookshelf_double_archive": FURNITURE_V2 / "16_家具障碍_双拱豪华书柜.png",
    "wardrobe_mirror_hiding": FURNITURE_V2 / "17_家具障碍_镜面豪华衣橱.png",
}

CUTSCENES = {
    "c01": ("C01_雨夜抵达.png", "雨夜抵达"),
    "c02": ("C02_门厅集合.png", "门厅集合"),
    "c03": ("C03_INK播报.png", "INK 播报"),
    "c04": ("C04_截稿追逐.png", "截稿追逐"),
    "c05": ("C05_预置路线.png", "预置路线"),
    "c06": ("C06_伤口回滚.png", "伤口回滚"),
    "c07": ("C07_时间戳异常.png", "时间戳异常"),
    "c08": ("C08_缺失铭牌.png", "缺失铭牌"),
    "c09": ("C09_推演中断.png", "推演中断"),
    "c10": ("C10_检查点回滚.png", "检查点回滚"),
    "c11": ("C11_第一组档案.png", "第一组档案"),
    "c12": ("C12_门未打开.png", "门未打开"),
}

WALK_STRIPS = {
    "fengyi": NEW_ART / "10_角色状态与技能" / "侦探1_风衣侦探" / "04_AI补帧8帧" / "侦探1_健康行走_8帧补帧条.png",
    "lu": NEW_ART / "10_角色状态与技能" / "侦探2_档案员陆" / "04_AI补帧8帧" / "侦探2_健康行走_8帧补帧条.png",
    "su": NEW_ART / "10_角色状态与技能" / "侦探3_技术侦探苏" / "04_AI补帧8帧" / "侦探3_健康行走_8帧补帧条.png",
    "laoji": NEW_ART / "10_角色状态与技能" / "侦探4_老侦探季" / "04_AI补帧8帧" / "侦探4_健康行走_8帧补帧条.png",
}

WUSHEN_CHASE = NEW_ART / "10_角色状态与技能" / "恶灵_污身" / "03_动作8帧" / "切帧_追击疾行_8帧"

MODEL_IDS = ["fengyi", "lu", "su", "laoji", "wushen"]
MODEL_NAMES = {
    "fengyi": "风衣侦探",
    "lu": "陆",
    "su": "苏",
    "laoji": "老季",
    "wushen": "污身",
}

FRAME_W, FRAME_H = 896, 768
TARGET_CHAR_H = 698
TARGET_CHAR_W = 850
FEET_Y = 754


def ensure_dir(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def save_webp(image: Image.Image, path: Path, quality: int = 86) -> None:
    ensure_dir(path.parent)
    image.save(path, "WEBP", quality=quality, method=6)


def rgb_webp(source: Path, target: Path, width: int = 1920, quality: int = 86) -> tuple[int, int]:
    image = Image.open(source).convert("RGB")
    if image.width > width:
        height = round(image.height * width / image.width)
        image = image.resize((width, height), Image.Resampling.LANCZOS)
    save_webp(image, target, quality=quality)
    return image.size


def alpha_trim(image: Image.Image, threshold: int = 10, margin: int = 8) -> Image.Image:
    image = image.convert("RGBA")
    arr = np.array(image)
    alpha = arr[..., 3]
    mask = alpha > threshold
    if not mask.any():
        return image
    ys, xs = np.where(mask)
    left = max(0, int(xs.min()) - margin)
    top = max(0, int(ys.min()) - margin)
    right = min(image.width, int(xs.max()) + 1 + margin)
    bottom = min(image.height, int(ys.max()) + 1 + margin)
    return image.crop((left, top, right, bottom))


def remove_opaque_background(image: Image.Image, tolerance: int = 38) -> Image.Image:
    """Flood-fill a flat/opaque backdrop to alpha; transparent inputs pass through."""
    rgba = image.convert("RGBA")
    arr = np.array(rgba)
    alpha = arr[..., 3]
    corners = [int(alpha[0, 0]), int(alpha[0, -1]), int(alpha[-1, 0]), int(alpha[-1, -1])]
    border_alpha = np.concatenate([alpha[0, :], alpha[-1, :], alpha[:, 0], alpha[:, -1]])
    if float((border_alpha < 100).mean()) > 0.25:
        return rgba

    # Opaque backdrop: sample the border's dominant colour and strip the connected region.
    rgb = arr[..., :3].astype(np.int16)
    border_rgb = np.concatenate([rgb[0, :], rgb[-1, :], rgb[:, 0], rgb[:, -1]], axis=0)
    bg = np.median(border_rgb, axis=0)
    diff = np.sqrt(((rgb - bg) ** 2).sum(axis=2))
    close = diff <= tolerance
    h, w = close.shape
    seen = np.zeros((h, w), dtype=bool)
    q = deque()
    for x in range(w):
        for y in (0, h - 1):
            if close[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    for y in range(h):
        for x in (0, w - 1):
            if close[y, x] and not seen[y, x]:
                seen[y, x] = True
                q.append((y, x))
    while q:
        y, x = q.popleft()
        for ny, nx in ((y - 1, x), (y + 1, x), (y, x - 1), (y, x + 1)):
            if 0 <= ny < h and 0 <= nx < w and not seen[ny, nx] and close[ny, nx]:
                seen[ny, nx] = True
                q.append((ny, nx))
    out = arr.copy()
    out[..., 3] = np.where(seen, 0, 255)
    # Some generated backgrounds leave a light fringe; feather only background-adjacent pixels.
    return Image.fromarray(out, "RGBA")


def normalize_cycle(cells: list[Image.Image], label: str) -> list[Image.Image]:
    """Normalise one action cycle onto a common 512x768 cell and footer anchor."""
    alpha_boxes = []
    for cell in cells:
        arr = np.array(cell.convert("RGBA"))
        mask = arr[..., 3] > 20
        if not mask.any():
            alpha_boxes.append(None)
            continue
        ys, xs = np.where(mask)
        alpha_boxes.append((int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1))
    valid_boxes = [box for box in alpha_boxes if box]
    if not valid_boxes:
        raise RuntimeError(f"no foreground found in {label}")
    median_h = float(np.median([b[3] - b[1] for b in valid_boxes]))
    max_w = max(b[2] - b[0] for b in valid_boxes)
    scale = min(TARGET_CHAR_H / median_h, TARGET_CHAR_W / max_w)
    out = []
    for cell, box in zip(cells, alpha_boxes):
        canvas = Image.new("RGBA", (FRAME_W, FRAME_H), (0, 0, 0, 0))
        if not box:
            out.append(canvas)
            continue
        left, top, right, bottom = box
        crop = cell.crop((left, top, right, bottom))
        new_w = max(1, round(crop.width * scale))
        new_h = max(1, round(crop.height * scale))
        if new_w > FRAME_W - 16 or new_h > FRAME_H - 16:
            shrink = min((FRAME_W - 16) / new_w, (FRAME_H - 16) / new_h)
            new_w = max(1, round(new_w * shrink))
            new_h = max(1, round(new_h * shrink))
        crop = crop.resize((new_w, new_h), Image.Resampling.LANCZOS)
        x = (FRAME_W - new_w) // 2
        y = FEET_Y - new_h
        canvas.alpha_composite(crop, (x, y))
        out.append(canvas)
    return out


def build_character_model(character_id: str) -> dict:
    source = CHAR_SOURCE / character_id / "model" / "model_master.png"
    image = Image.open(source).convert("RGBA")
    image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
    model_path = OUT_ROOT / "characters" / character_id / "model.webp"
    save_webp(image, model_path, quality=88)

    # Square head-and-shoulders crop for compact dialogue bars.
    arr = np.array(image)
    alpha = arr[..., 3]
    mask = alpha > 20
    ys, xs = np.where(mask)
    bbox = (int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1)
    bw, bh = bbox[2] - bbox[0], bbox[3] - bbox[1]
    side = int(max(min(bw * 0.96, bh * 0.50), 240))
    cx = (bbox[0] + bbox[2]) // 2
    top = max(0, bbox[1] - 10)
    avatar = image.crop((max(0, cx - side // 2), top, min(image.width, cx + side // 2), min(image.height, top + side)))
    avatar = ImageOps.fit(avatar, (320, 320), Image.Resampling.LANCZOS, centering=(0.5, 0.25))
    avatar_path = OUT_ROOT / "characters" / character_id / "avatar.webp"
    save_webp(avatar, avatar_path, quality=90)

    idle = normalize_cycle([Image.open(source).convert("RGBA")], f"{character_id} idle")[0]
    idle_path = OUT_ROOT / "characters" / character_id / "idle.webp"
    save_webp(idle, idle_path, quality=88)

    return {
        "id": character_id,
        "name": MODEL_NAMES[character_id],
        "source": str(source).replace("\\", "/"),
        "model": str(model_path.relative_to(GAME_ROOT)).replace("\\", "/"),
        "avatar": str(avatar_path.relative_to(GAME_ROOT)).replace("\\", "/"),
        "idle": str(idle_path.relative_to(GAME_ROOT)).replace("\\", "/"),
        "modelSize": image.size,
    }


def build_walk(character_id: str) -> dict:
    source = WALK_STRIPS[character_id]
    strip = remove_opaque_background(Image.open(source).convert("RGBA"))
    cell_w = strip.width // 8
    cells = [strip.crop((i * cell_w, 0, (i + 1) * cell_w, strip.height)) for i in range(8)]
    cells = normalize_cycle(cells, f"{character_id} walk")
    files = []
    for index, cell in enumerate(cells):
        target = OUT_ROOT / "characters" / character_id / "walk" / f"walk_{index}.webp"
        save_webp(cell, target, quality=88)
        files.append(str(target.relative_to(GAME_ROOT)).replace("\\", "/"))
    return {
        "id": character_id,
        "type": "walk",
        "frames": files,
        "source": str(source).replace("\\", "/"),
        "frameSize": [FRAME_W, FRAME_H],
        "note": "Runtime placeholder derived from delivered 8-frame walk strip; replace with formal B-level art before final action pass.",
    }


def build_wushen_chase() -> dict:
    source_files = sorted(WUSHEN_CHASE.glob("killer_chase_run_8f_*.png"), key=lambda p: int(p.stem.rsplit("_", 1)[-1]))
    cells = [remove_opaque_background(Image.open(path).convert("RGBA")) for path in source_files]
    cells = normalize_cycle(cells, "wushen chase")
    files = []
    for index, cell in enumerate(cells):
        target = OUT_ROOT / "characters" / "wushen" / "chase" / f"chase_{index}.webp"
        save_webp(cell, target, quality=88)
        files.append(str(target.relative_to(GAME_ROOT)).replace("\\", "/"))
    return {
        "id": "wushen",
        "type": "chase",
        "frames": files,
        "source": str(WUSHEN_CHASE).replace("\\", "/"),
        "frameSize": [FRAME_W, FRAME_H],
        "note": "Runtime placeholder derived from delivered 8-frame chase strip.",
    }


def build_system_icons() -> dict:
    def icon_from_image(image: Image.Image, target: Path, zoom: float = 1.0, center=(0.5, 0.48)) -> None:
        rgba = alpha_trim(image, threshold=8, margin=20)
        if zoom != 1.0:
            rgba = rgba.resize((max(1, round(rgba.width * zoom)), max(1, round(rgba.height * zoom))), Image.Resampling.LANCZOS)
        base = Image.new("RGBA", (320, 320), (6, 10, 14, 255))
        draw = ImageDraw.Draw(base)
        for y in range(320):
            shade = int(8 + 14 * y / 319)
            draw.line((0, y, 320, y), fill=(4, shade, shade + 4, 255))
        fitted = ImageOps.contain(rgba, (270, 270), Image.Resampling.LANCZOS)
        base.alpha_composite(fitted, ((320 - fitted.width) // 2, (320 - fitted.height) // 2))
        save_webp(base, target, quality=90)

    build_manifest = {}
    typewriter = Image.open(PROP_SOURCES["typewriter"]).convert("RGBA")
    ink_avatar = OUT_ROOT / "ui" / "avatar_ink.webp"
    icon_from_image(typewriter, ink_avatar, zoom=1.25)
    scanner = Image.open(PROP_SOURCES["scanner"]).convert("RGBA")
    observer_avatar = OUT_ROOT / "ui" / "avatar_observer.webp"
    icon_from_image(scanner, observer_avatar, zoom=1.15)
    build_manifest["ink_avatar"] = str(ink_avatar.relative_to(GAME_ROOT)).replace("\\", "/")
    build_manifest["observer_avatar"] = str(observer_avatar.relative_to(GAME_ROOT)).replace("\\", "/")
    return build_manifest


def copy_chapter_audio() -> dict:
    manifest = {}
    for key, source in AUDIO_SOURCES.items():
        target = AUDIO_TARGETS[key]
        if not source.exists():
            raise FileNotFoundError(f"missing chapter audio source: {source}")
        ensure_dir(target.parent)
        shutil.copyfile(source, target)
        manifest[key] = {
            "file": str(target.relative_to(GAME_ROOT)).replace("\\", "/"),
            "source": str(source).replace("\\", "/"),
            "bytes": target.stat().st_size,
        }
    return manifest


def build() -> dict:
    ensure_dir(OUT_ROOT)
    ensure_dir(REVIEW_ROOT)
    manifest = {"version": 1, "cutscenes": {}, "floors": {}, "props": {}, "characters": {}, "ui": {}}

    # Trigger animation keyframes and the spoiler-safe key art.
    for key, (filename, label) in CUTSCENES.items():
        source = CUTSCENE_SOURCE / filename
        target = OUT_ROOT / "cutscenes" / f"{key}.webp"
        size = rgb_webp(source, target, width=1920, quality=85)
        manifest["cutscenes"][key] = {
            "file": str(target.relative_to(GAME_ROOT)).replace("\\", "/"),
            "source": str(source).replace("\\", "/"),
            "label": label,
            "size": size,
        }
    keyart_target = OUT_ROOT / "keyart.webp"
    keyart_size = rgb_webp(POSTER_SOURCE, keyart_target, width=1920, quality=86)
    manifest["keyart"] = {
        "file": str(keyart_target.relative_to(GAME_ROOT)).replace("\\", "/"),
        "source": str(POSTER_SOURCE).replace("\\", "/"),
        "size": keyart_size,
    }

    for key, source in FLOOR_SOURCES.items():
        image = Image.open(source).convert("RGB")
        if key == "runner":
            image.thumbnail((768, 1536), Image.Resampling.LANCZOS)
            quality = 85
        else:
            image.thumbnail((1024, 1024), Image.Resampling.LANCZOS)
            quality = 83
        target = OUT_ROOT / "map" / "floors" / f"{key}.webp"
        save_webp(image, target, quality=quality)
        manifest["floors"][key] = {
            "file": str(target.relative_to(GAME_ROOT)).replace("\\", "/"),
            "source": str(source).replace("\\", "/"),
            "size": image.size,
        }

    for key, source in PROP_SOURCES.items():
        image = Image.open(source).convert("RGBA")
        image = alpha_trim(image, threshold=8, margin=10)
        image.thumbnail((900, 900), Image.Resampling.LANCZOS)
        target = OUT_ROOT / "map" / "props" / f"{key}.webp"
        save_webp(image, target, quality=88)
        manifest["props"][key] = {
            "file": str(target.relative_to(GAME_ROOT)).replace("\\", "/"),
            "source": str(source).replace("\\", "/"),
            "size": image.size,
        }

    for character_id in MODEL_IDS:
        manifest["characters"][character_id] = build_character_model(character_id)
    for character_id in WALK_STRIPS:
        walk = build_walk(character_id)
        manifest["characters"][character_id]["walk"] = walk
    manifest["characters"]["wushen"]["chase"] = build_wushen_chase()
    manifest["ui"] = build_system_icons()
    manifest["audio"] = copy_chapter_audio()

    manifest_path = OUT_ROOT / "manifest.json"
    ensure_dir(manifest_path.parent)
    manifest_path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2), encoding="utf-8")

    # Review sheet for quick visual QA (not shipped to the runtime).
    review = Image.new("RGB", (4 * 256, 2 * 384 + 48), (9, 11, 14))
    d = ImageDraw.Draw(review)
    for n, cid in enumerate(MODEL_IDS):
        src = OUT_ROOT / "characters" / "wushen" / "chase" / "chase_0.webp" if cid == "wushen" else OUT_ROOT / "characters" / cid / "walk" / "walk_0.webp"
        im = Image.open(src).convert("RGBA").resize((256, 384), Image.Resampling.LANCZOS)
        review.paste(im, (n * 256, 0), im)
        d.text((n * 256 + 12, 392), cid, fill=(230, 222, 205))
    review.save(REVIEW_ROOT / "chapter01-character-frames.jpg", quality=88)
    return manifest


if __name__ == "__main__":
    result = build()
    print(json.dumps({
        "output": str(OUT_ROOT),
        "cutscenes": len(result["cutscenes"]),
        "floors": len(result["floors"]),
        "props": len(result["props"]),
        "characters": list(result["characters"].keys()),
        "audio": list(result.get("audio", {}).keys()),
    }, ensure_ascii=False, indent=2))
