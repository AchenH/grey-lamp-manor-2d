import json
import shutil
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "_raw_generated"
TARGET_H = {
    "fengyi": 1176,
    "lu": 1098,
    "su": 1128,
    "laoji": 1080,
    "wushen": 1320,
}
IDS = ["fengyi", "lu", "su", "laoji", "wushen"]
PROP_FILES = {
    "fengyi": [("fengyi_flashlight", "fengyi_prop_flashlight.png")],
    "lu": [("lu_folder", "lu_prop_folder.png"), ("lu_keys", "lu_prop_keys.png")],
    "su": [("su_handheld", "su_prop_handheld.png")],
    "laoji": [("laoji_cane", "laoji_prop_cane.png"), ("laoji_folder", "laoji_prop_folder.png")],
    "wushen": [],
}

report = {"characters": {}, "props": {}}


def cutout(src: Path):
    """Return RGBA image. Uses native alpha when corner is transparent; otherwise flood-fill border bg."""
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    corner = im.getpixel((0, 0))
    method = "native-alpha"

    if corner[3] == 0:
        alpha = im.getchannel("A")
        # Remove nearly invisible noise while preserving soft anti-aliased edges.
        arr_a = np.array(alpha)
        arr_a[arr_a < 4] = 0
        im.putalpha(Image.fromarray(arr_a, "L"))
    else:
        method = "border-flood"
        rgb = im.convert("RGB")
        work = rgb.copy()
        # Uniform pale generated backgrounds; multiple seeds tolerate subtle gradients.
        for x in range(0, w, 96):
            for y in (0, h - 1):
                ImageDraw.floodfill(work, (x, y), (255, 0, 255), thresh=72)
        for y in range(0, h, 96):
            for x in (0, w - 1):
                ImageDraw.floodfill(work, (x, y), (255, 0, 255), thresh=72)

        filled = np.array(work)
        bg = (filled[:, :, 0] == 255) & (filled[:, :, 1] == 0) & (filled[:, :, 2] == 255)
        alpha = Image.fromarray(np.where(bg, 0, 255).astype("uint8"), "L")
        # One-pixel erosion removes most light background fringe; slight blur restores edge softness.
        alpha = alpha.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.55))
        im.putalpha(alpha)

    bbox = im.getbbox()
    if bbox is None:
        raise RuntimeError(f"empty alpha bbox: {src}")
    return im, bbox, method


def place_master(im: Image.Image, bbox, target_h: int, scale=None, offset=None):
    if scale is None:
        scale = target_h / (bbox[3] - bbox[1])
    new_size = (max(1, round(im.width * scale)), max(1, round(im.height * scale)))
    scaled = im.resize(new_size, Image.Resampling.LANCZOS)

    if offset is None:
        center_x = (bbox[0] + bbox[2]) * 0.5 * scale
        bottom_y = bbox[3] * scale
        px = round(768 - center_x)
        py = round(1392 - bottom_y)
    else:
        px, py = offset

    canvas = Image.new("RGBA", (1536, 1536), (0, 0, 0, 0))
    canvas.alpha_composite(scaled, (px, py))
    final_bbox = canvas.getbbox()
    return canvas, scale, (px, py), final_bbox


def save_anchor_guide(master: Image.Image, out: Path):
    small = master.resize((512, 512), Image.Resampling.LANCZOS)
    bg = Image.new("RGBA", (512, 512), (30, 33, 38, 255))
    bg.alpha_composite(small)
    draw = ImageDraw.Draw(bg)
    green = (72, 255, 132, 210)
    draw.line([(0, 464), (511, 464)], fill=green, width=1)
    draw.line([(256, 0), (256, 511)], fill=green, width=1)
    draw.rectangle([0, 0, 511, 511], outline=(72, 255, 132, 150), width=1)
    draw.rectangle([16, 16, 495, 495], outline=(72, 255, 132, 90), width=1)
    bg.convert("RGB").save(out, "PNG")


def process_character(cid: str):
    char_dir = ROOT / "characters" / cid
    for sub in ("model", "reference", "preview", "props", "sprites"):
        (char_dir / sub).mkdir(parents=True, exist_ok=True)

    master_im, master_bbox, master_method = cutout(RAW / "masters" / f"{cid}.png")
    master, scale, offset, final_bbox = place_master(master_im, master_bbox, TARGET_H[cid])
    measured_h = final_bbox[3] - final_bbox[1]
    if abs(measured_h - TARGET_H[cid]) > 1:
        # Compensate for resampling/alpha-feather bbox expansion in a second deterministic pass.
        scale *= TARGET_H[cid] / measured_h
        master, scale, offset, final_bbox = place_master(master_im, master_bbox, TARGET_H[cid], scale=scale)
    master_path = char_dir / "model" / "model_master.png"
    master.save(master_path, "PNG")

    if cid == "wushen":
        no_props = master
        np_bbox = final_bbox
        np_method = "same-as-master-no-removable-props"
    else:
        np_im, np_raw_bbox, np_method = cutout(RAW / "noProps" / f"{cid}.png")
        no_props, _, _, np_bbox = place_master(np_im, np_raw_bbox, TARGET_H[cid], scale=scale, offset=offset)
    no_props_path = char_dir / "model" / "model_no_props.png"
    no_props.save(no_props_path, "PNG")

    sheet_src = RAW / "sheets" / f"{cid}.png"
    sheet = Image.open(sheet_src).convert("RGB").resize((2048, 1536), Image.Resampling.LANCZOS)
    sheet_path = char_dir / "reference" / "model_sheet.png"
    sheet.save(sheet_path, "PNG")

    guide_path = char_dir / "preview" / f"{cid}_anchor_guide.png"
    save_anchor_guide(master, guide_path)

    props_report = []
    for raw_name, out_name in PROP_FILES[cid]:
        pim, pbbox, pmethod = cutout(RAW / "props" / f"{raw_name}.png")
        bw, bh = pbbox[2] - pbbox[0], pbbox[3] - pbbox[1]
        ps = min(384 / bw, 384 / bh)
        pscaled = pim.resize((round(pim.width * ps), round(pim.height * ps)), Image.Resampling.LANCZOS)
        pcanvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        cx = (pbbox[0] + pbbox[2]) * 0.5 * ps
        bottom = pbbox[3] * ps
        px = round(256 - cx)
        py = round(464 - bottom)
        pcanvas.alpha_composite(pscaled, (px, py))
        pout = char_dir / "props" / out_name
        pcanvas.save(pout, "PNG")
        props_report.append({"file": str(pout.relative_to(ROOT)).replace("\\", "/"), "method": pmethod, "bbox": pcanvas.getbbox()})

    corners = [master.getpixel((0, 0))[3], master.getpixel((1535, 0))[3], master.getpixel((0, 1535))[3], master.getpixel((1535, 1535))[3]]
    report["characters"][cid] = {
        "targetHeight": TARGET_H[cid],
        "rawBBox": master_bbox,
        "finalBBox": final_bbox,
        "finalVisibleHeight": final_bbox[3] - final_bbox[1],
        "scale": scale,
        "pasteOffset": offset,
        "cutoutMethod": master_method,
        "noPropsMethod": np_method,
        "cornerAlpha": corners,
        "files": {
            "master": str(master_path.relative_to(ROOT)).replace("\\", "/"),
            "noProps": str(no_props_path.relative_to(ROOT)).replace("\\", "/"),
            "sheet": str(sheet_path.relative_to(ROOT)).replace("\\", "/"),
            "anchorGuide": str(guide_path.relative_to(ROOT)).replace("\\", "/"),
        },
        "props": props_report,
    }


def build_roster():
    canvas = Image.new("RGBA", (2048, 1152), (21, 24, 29, 255))
    ground_y = 1060
    centers = [round((i + 0.5) * 2048 / 5) for i in range(5)]
    for cid, cx in zip(IDS, centers):
        master = Image.open(ROOT / "characters" / cid / "model" / "model_master.png").convert("RGBA")
        scale = 0.58
        scaled = master.resize((round(1536 * scale), round(1536 * scale)), Image.Resampling.LANCZOS)
        # Master anchor is (768,1392); preserve it on the shared roster ground line.
        px = round(cx - 768 * scale)
        py = round(ground_y - 1392 * scale)
        canvas.alpha_composite(scaled, (px, py))
    out = ROOT / "00_preview" / "roster_5char.png"
    canvas.convert("RGB").save(out, "PNG")
    report["roster"] = str(out.relative_to(ROOT)).replace("\\", "/")


for cid in IDS:
    process_character(cid)
    print("processed", cid, report["characters"][cid]["finalVisibleHeight"])
build_roster()
(ROOT / "tools" / "a_process_report.json").write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
print("roster done")
