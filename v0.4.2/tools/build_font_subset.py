"""Subset NotoSerifSC-VF.ttf into the lightweight WOFF2 used by the launcher.

The subset contains every character currently used by the launcher, the
3,755 most common simplified Chinese characters (GB2312 level 1), basic
Latin, and common punctuation/arrow ranges. Re-run this script after adding
substantial new copy, or rely on the browser's serif fallback for rare glyphs.

Build-time dependencies: fonttools, brotli  (pip install fonttools brotli)
The generated WOFF2 is committed into assets/launcher/fonts and needs no
build-time dependency at runtime.
"""
from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME_ROOT = HERE.parent
CONTENT_ROOT = GAME_ROOT.parent

# Allow the local build-only dependency directory used during development.
LOCAL_DEPS = CONTENT_ROOT / ".work" / "pydeps"
if LOCAL_DEPS.exists():
    sys.path.insert(0, str(LOCAL_DEPS))

try:
    from fontTools import subset
    from fontTools.ttLib import TTFont
except Exception as exc:  # pragma: no cover
    print("缺少 fonttools / brotli。请先执行：")
    print("  python -m pip install fonttools brotli")
    print("原始错误：", exc)
    raise SystemExit(1)

SRC = CONTENT_ROOT / "启动游戏界面" / "07_字体" / "NotoSerifSC-VF.ttf"
OUT = GAME_ROOT / "assets" / "launcher" / "fonts" / "NotoSerifSC-GreyLamp.woff2"

TEXT_SUFFIXES = {".html", ".js", ".css", ".md"}


def collect_project_text() -> str:
    chunks = []
    text_files = [GAME_ROOT / "index.html"]
    for folder in (GAME_ROOT / "js", GAME_ROOT / "docs"):
        if folder.exists():
            text_files.extend(p for p in folder.rglob("*") if p.suffix.lower() in TEXT_SUFFIXES)
    for path in text_files:
        if path.exists():
            chunks.append(path.read_text(encoding="utf-8", errors="ignore"))
    return "\n".join(chunks)


def gb2312_level1() -> set[int]:
    found = set()
    for high in range(0xB0, 0xD8):
        for low in range(0xA1, 0xFF):
            try:
                char = bytes((high, low)).decode("gb2312")
            except UnicodeDecodeError:
                continue
            found.add(ord(char))
    return found


def build_codepoint_set() -> set[int]:
    text = collect_project_text()
    points = {ord(ch) for ch in text if not ch.isspace()}
    # Basic Latin + common punctuation blocks.
    points.update(range(0x0020, 0x007F))
    points.update(range(0x00A0, 0x0100))
    points.update(range(0x2010, 0x206F))
    points.update(range(0x2190, 0x21FF))
    points.update(range(0x25A0, 0x25FF))
    points.update(range(0x3000, 0x3040))
    # Most common simplified Chinese characters.
    points.update(gb2312_level1())
    return {p for p in points if p >= 0x20}


def main() -> int:
    if not SRC.exists():
        print(f"未找到源字体：{SRC}")
        return 1
    OUT.parent.mkdir(parents=True, exist_ok=True)
    points = build_codepoint_set()
    print(f"源字体：{SRC.name}")
    print(f"累计字符：{len(points)}（含 GB2312 一级常用字）")

    options = subset.Options()
    options.flavor = "woff2"
    options.layout_features = ["*"]
    options.name_IDs = ["*"]
    options.name_languages = ["*"]
    options.notdef_outline = True
    options.recommended_glyphs = True
    options.drop_tables += ["DSIG"]
    options.retain_gids = False

    font = subset.load_font(str(SRC), options)
    subsetter = subset.Subsetter(options=options)
    subsetter.populate(unicodes=sorted(points))
    subsetter.subset(font)
    subset.save_font(font, str(OUT), options)

    # Verify the produced asset is readable and still variable.
    check = TTFont(str(OUT))
    axes = [(a.axisTag, a.minValue, a.maxValue) for a in check["fvar"].axes] if "fvar" in check else []
    glyphs = check["maxp"].numGlyphs
    print(f"输出：{OUT}")
    print(f"大小：{OUT.stat().st_size / 1024:.1f} KB，字形数：{glyphs}，可变轴：{axes}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
