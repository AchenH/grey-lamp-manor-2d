import json
from datetime import datetime
from pathlib import Path

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
MANIFEST = ROOT / "manifest.json"

HIT_EVENTS = {
    ("wushen", "attack"): {"hitFrame": 3, "activeFrames": [3, 4]},
    ("wushen", "kick_cipher"): {"hitFrame": 3},
    ("wushen", "break_pallet"): {"hitFrame": 3},
}

A_ISSUES = [
    "model_no_props was generated as a separate reference edit and normalized to the same canvas/scale, but pixel-perfect overlap with model_master requires manual mask/inpaint QA.",
    "Generated RGB backgrounds were removed by border flood fill; laoji cane used product matting. Edge halos and fine paper fragments still require manual alpha QA.",
    "Ground pivot was estimated from visible alpha bbox bottom; coat hems, cane tips, ink drips and feet may need per-action pivot adjustment during engine import.",
    "model_sheet source images were generated at 1773x1330 and resized to the required 2048x1536 canvas.",
]


def is_valid_frame(rel_path: str):
    p = ROOT / rel_path
    if not p.exists():
        return False, "missing"
    try:
        with Image.open(p) as im:
            if im.size != (512, 512):
                return False, f"size {im.width}x{im.height}"
            rgba = im.convert("RGBA")
            w, h = rgba.size
            corners = [rgba.getpixel((0, 0))[3], rgba.getpixel((w - 1, 0))[3],
                       rgba.getpixel((0, h - 1))[3], rgba.getpixel((w - 1, h - 1))[3]]
            if any(a != 0 for a in corners):
                return False, "nonzero corner alpha"
    except Exception as exc:
        return False, f"unreadable: {exc}"
    return True, "ok"


def main():
    data = json.loads(MANIFEST.read_text(encoding="utf-8"))
    missing = []
    invalid = []
    counts = {
        "B": {"expected": 172, "delivered": 0, "missingEnumerated": 0},
        "C": {"expected": 136, "delivered": 0, "missingEnumerated": 0},
        "D": {"expected": 96, "delivered": 0, "missingEnumerated": 0},
    }

    for cid, char in data["characters"].items():
        for pose in char.get("staticPoses", []):
            path = pose["file"]
            ok, reason = is_valid_frame(path)
            if ok:
                pose["status"] = "delivered"
                pose.pop("missingFile", None)
                counts["B"]["delivered"] += 1
            else:
                pose["status"] = "missing"
                pose["missingFile"] = path
                counts["B"]["missingEnumerated"] += 1
                missing.append(path)
                if reason != "missing":
                    invalid.append({"file": path, "reason": reason})

        for action in char.get("actions", []):
            batch = action.get("batch")
            files = action.get("files", [])
            action_missing = []
            valid_count = 0
            for path in files:
                ok, reason = is_valid_frame(path)
                if ok:
                    valid_count += 1
                else:
                    action_missing.append(path)
                    missing.append(path)
                    if reason != "missing":
                        invalid.append({"file": path, "reason": reason})

            action["deliveredFrames"] = valid_count
            if action_missing:
                action["status"] = "missing" if valid_count == 0 else "partial"
                action["missingFrames"] = action_missing
            else:
                action["status"] = "delivered"
                action.pop("missingFrames", None)

            if batch in counts:
                counts[batch]["delivered"] += valid_count
                counts[batch]["missingEnumerated"] += len(action_missing)

            event_key = (cid, action["id"])
            if event_key in HIT_EVENTS:
                action["events"] = HIT_EVENTS[event_key]

            if action["id"] == "downed_crawl":
                action["note"] = "Expansion asset only; current competitive rules do not enable downed crawling."

    total_missing = len(missing)
    data["version"] = "1.0-final" if total_missing == 0 else "1.0-delivery-abcd-wip"
    data["generatedAt"] = datetime.now().strftime("%Y-%m-%d")
    data["deliveryCounts"] = {
        "A": {"expected": 27, "delivered": 27},
        **counts,
        "missingEnumeratedTotal": total_missing,
    }
    data["missingFrames"] = missing
    data["invalidFrames"] = invalid
    data["knownIssues"] = list(A_ISSUES)
    if total_missing:
        data["knownIssues"].append(
            f"WIP: {total_missing} enumerated action/static frame paths are absent or invalid; see missingFrames/invalidFrames."
        )

    MANIFEST.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({
        "B": counts["B"], "C": counts["C"], "D": counts["D"],
        "missingTotal": total_missing, "invalid": len(invalid)
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()
