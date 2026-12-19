import json
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "_raw_generated"
RAW.mkdir(exist_ok=True)
data = json.loads((ROOT / "generation-sources.json").read_text(encoding="utf-8"))

groups = ["references", "masters", "noProps", "sheets", "props"]
for group in groups:
    sub = RAW / group
    sub.mkdir(parents=True, exist_ok=True)
    for name, url in data[group].items():
        out = sub / f"{name}.png"
        if out.exists() and out.stat().st_size > 10000:
            continue
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=120) as r, open(out, "wb") as f:
            f.write(r.read())
        print(group, name, out.stat().st_size)
print("done", RAW)
