import argparse
import json
import statistics
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
TARGET_H = {"fengyi": 392, "lu": 366, "su": 376, "laoji": 360, "wushen": 440}
MAGENTA = (255, 0, 255)


def cell_layout(frames: int):
    if frames == 1:
        return 1, 1
    if frames == 4:
        return 2, 2
    if frames == 8:
        return 4, 2
    raise ValueError(f"Unsupported frame count {frames}")


def remove_background(cell: Image.Image, mask_top_fraction: float = 0.0) -> Image.Image:
    rgba = cell.convert("RGBA")
    arr = np.array(rgba)
    if arr[:, :, 3].min() < 250 and (arr[:, :, 3] < 10).mean() > 0.01:
        alpha = Image.fromarray(arr[:, :, 3], "L")
    else:
        rgb = cell.convert("RGB")
        work = rgb.copy()
        w, h = work.size
        seeds = []
        step = max(12, w // 24)
        for x in range(0, w, step):
            seeds.extend([(x, 0), (x, h - 1)])
        for y in range(0, h, step):
            seeds.extend([(0, y), (w - 1, y)])
        for seed in seeds:
            try:
                ImageDraw.floodfill(work, seed, MAGENTA, thresh=58)
            except Exception:
                pass
        warr = np.array(work)
        bg = (np.abs(warr[:, :, 0].astype(int) - 255) < 4) & \
             (np.abs(warr[:, :, 1].astype(int) - 0) < 4) & \
             (np.abs(warr[:, :, 2].astype(int) - 255) < 4)
        alpha = Image.fromarray(np.where(bg, 0, 255).astype("uint8"), "L")
        alpha = alpha.filter(ImageFilter.MinFilter(3))
        alpha = alpha.filter(ImageFilter.GaussianBlur(0.55))
    if mask_top_fraction > 0:
        a = np.array(alpha)
        cutoff = int(a.shape[0] * mask_top_fraction)
        a[:cutoff, :] = 0
        alpha = Image.fromarray(a, "L")
    rgba.putalpha(alpha)
    return rgba


def extract_cells(sheet: Image.Image, frames: int, mask_top_fraction: float = 0.0):
    cols, rows = cell_layout(frames)
    expected_w = 512 * cols
    expected_h = 512 * rows
    if sheet.size != (expected_w, expected_h):
        sheet = sheet.convert("RGBA").resize((expected_w, expected_h), Image.Resampling.LANCZOS)
    cw, ch = 512, 512
    cells = []
    for i in range(frames):
        r, c = divmod(i, cols)
        cells.append(sheet.crop((c * cw, r * ch, (c + 1) * cw, (r + 1) * ch)))
    return cells


def process(input_path: Path, cid: str, frames: int, mode: str, out_paths, mask_top_fraction=0.0):
    sheet = Image.open(input_path)
    cells = extract_cells(sheet, frames)
    cut = []
    for cell in cells:
        im = remove_background(cell, mask_top_fraction)
        bbox = im.getbbox()
        if bbox is None:
            bbox = (64, 64, 448, 464)
        crop = im.crop(bbox)
        cut.append({"image": crop, "w": crop.width, "h": crop.height, "bbox": bbox})

    if mode == "horizontal":
        metric = statistics.median([x["w"] for x in cut])
        target_metric = 452
        max_w, max_h = 480, 270
    else:
        metric = statistics.median([x["h"] for x in cut])
        target_metric = TARGET_H[cid]
        max_w, max_h = 480, 432

    base_scale = target_metric / max(metric, 1)
    report = []
    for item, out in zip(cut, out_paths):
        scale = base_scale
        if item["w"] * scale > max_w or item["h"] * scale > max_h:
            scale = min(max_w / item["w"], max_h / item["h"])
        nw = max(1, round(item["w"] * scale))
        nh = max(1, round(item["h"] * scale))
        scaled = item["image"].resize((nw, nh), Image.Resampling.LANCZOS)
        canvas = Image.new("RGBA", (512, 512), (0, 0, 0, 0))
        x = 256 - nw // 2
        y = 464 - nh
        # Keep the 16px safety frame.
        x = max(16, min(496 - nw, x))
        y = max(16, min(464 - nh, y))
        canvas.alpha_composite(scaled, (x, y))
        out.parent.mkdir(parents=True, exist_ok=True)
        canvas.save(out)
        report.append({"file": str(out.relative_to(ROOT)).replace("\\", "/"), "sourceBBox": item["bbox"], "scale": round(scale, 4), "xy": [x, y], "size": [nw, nh]})
    return report


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--input", required=True)
    ap.add_argument("--cid", required=True)
    ap.add_argument("--frames", type=int, required=True)
    ap.add_argument("--mode", choices=["stand", "horizontal"], default="stand")
    ap.add_argument("--mask-top", type=float, default=0.0)
    ap.add_argument("--out", nargs="+", required=True)
    args = ap.parse_args()
    if len(args.out) != args.frames:
        raise SystemExit(f"expected {args.frames} outputs, got {len(args.out)}")
    paths = [ROOT / p for p in args.out]
    report = process(Path(args.input), args.cid, args.frames, args.mode, paths, args.mask_top)
    print(json.dumps(report, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
