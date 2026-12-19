"""Build the web-ready launcher asset set from 启动游戏界面 source artwork.

Source artwork stays untouched in 新版2D游戏内容/启动游戏界面.
Runtime output goes to 新版2D游戏内容/游戏搭建区/assets/launcher.
Requires Pillow (bundled with the project runtime).
"""
from __future__ import annotations

import shutil
import sys
from pathlib import Path

from PIL import Image, ImageOps

HERE = Path(__file__).resolve().parent
GAME_ROOT = HERE.parent
CONTENT_ROOT = GAME_ROOT.parent
SRC = CONTENT_ROOT / "启动游戏界面"
OUT = GAME_ROOT / "assets" / "launcher"

FILES = {
    "kv": ["kv_rivalry_gate_v1.png", "kv_manuscript_board_v1.png"],
    "panels": ["panel_mode_select.png", "frame_character.png"],
    "cards": ["card_story.png", "card_free_match.png"],
    "icons": ["icon_start.png", "icon_intro.png", "icon_character.png", "icon_settings.png", "icon_exit.png"],
    "cursors": ["cursor_magnifier.png", "cursor_magnifier_pressed.png"],
    "fx": ["fx_fog.png", "fx_dust_ink.png", "bg_manuscript_paper.png", "tex_dark_metal.png"],
    "title": ["title_cn_brass.png", "ornament_title_lamp.png"],
}
KEYARTS = {
    "fengyi": "keyart_fengyi_v1.png",
    "lu": "keyart_lu_v1.png",
    "su": "keyart_su_v1.png",
    "laoji": "keyart_laoji_v1.png",
    "wushen": "keyart_wushen_v1.png",
}
AUDIO = [
    ("10_音频/bgm_main_menu_suspense_v1.m4a", "audio/bgm_main_menu.m4a"),
    ("10_音频/sfx/sfx_menu_hover_v1.wav", "audio/sfx_hover.wav"),
    ("10_音频/sfx/sfx_menu_confirm_v1.wav", "audio/sfx_confirm.wav"),
    ("10_音频/sfx/sfx_menu_back_v1.wav", "audio/sfx_back.wav"),
]
MENU_FILES = [
    ("03_菜单与面板/极简菜单组件_v2/menu_ink_normal@2x.png", "menu/menu_normal@2x.png"),
    ("03_菜单与面板/极简菜单组件_v2/menu_ink_hover@2x.png", "menu/menu_hover@2x.png"),
    ("03_菜单与面板/极简菜单组件_v2/menu_ink_active@2x.png", "menu/menu_active@2x.png"),
]


def ensure(path: Path) -> None:
    path.mkdir(parents=True, exist_ok=True)


def load(name: str) -> Image.Image:
    img = Image.open(SRC / name)
    return ImageOps.exif_transpose(img)


def save_webp(img: Image.Image, rel: str, *, alpha: bool, quality: int = 88) -> Path:
    dest = OUT / rel
    ensure(dest.parent)
    if alpha:
        img = img.convert("RGBA")
    else:
        img = img.convert("RGB")
    img.save(dest, "WEBP", quality=quality, method=6)
    return dest


def resize_max(img: Image.Image, max_w: int, max_h: int | None = None) -> Image.Image:
    img = img.copy()
    if max_h is not None:
        img.thumbnail((max_w, max_h), Image.Resampling.LANCZOS)
    else:
        if img.width > max_w:
            ratio = max_w / img.width
            img = img.resize((max_w, round(img.height * ratio)), Image.Resampling.LANCZOS)
    return img


def build_images() -> list[tuple[str, int]]:
    built: list[tuple[str, int]] = []

    def register(rel: str) -> None:
        built.append((rel, (OUT / rel).stat().st_size))

    # 16:9 key visuals, cropped to the 1920x1080 design canvas.
    for key, name in zip(("rivalry_gate", "manuscript_board"), FILES["kv"]):
        img = ImageOps.fit(load(f"01_主视觉海报/{name}"), (1920, 1080), method=Image.Resampling.LANCZOS)
        register(str(save_webp(img, f"bg/kv_{key}.webp", alpha=False, quality=89).relative_to(OUT)))

    # Large alpha plates used as backgrounds for panels and frames.
    img = resize_max(load("03_菜单与面板/panel_mode_select.png").convert("RGBA"), 1560)
    register(str(save_webp(img, "panels/panel_ornate.webp", alpha=True, quality=91).relative_to(OUT)))

    img = resize_max(load("03_菜单与面板/frame_character.png").convert("RGBA"), 1080)
    register(str(save_webp(img, "panels/frame_character.webp", alpha=True, quality=89).relative_to(OUT)))

    # Mode cards: 2:3 portrait art with DOM copy layered on top.
    for key, name in zip(("story", "free_match"), FILES["cards"]):
        img = resize_max(load(f"04_模式卡片/{name}"), 820, 1025)
        register(str(save_webp(img, f"cards/card_{key}.webp", alpha=False, quality=88).relative_to(OUT)))

    # Menu round icons are used sparingly on dossier pages and the boot/exit states.
    for name in FILES["icons"]:
        img = resize_max(load(f"05_图标与光标/{name}").convert("RGBA"), 256, 256)
        register(str(save_webp(img, f"icons/{name.replace('.png', '.webp')}", alpha=True, quality=88).relative_to(OUT)))

    # Browser cursor images render at their intrinsic pixel size (CSS width/height
    # cannot resize them), so ship them at the final 32x32 cursor size as PNG.
    for name, out_name in (("cursor_magnifier.png", "cursor_magnifier.png"), ("cursor_magnifier_pressed.png", "cursor_magnifier_pressed.png")):
        img = ImageOps.fit(load(f"05_图标与光标/{name}").convert("RGBA"), (32, 32), method=Image.Resampling.LANCZOS)
        dest = OUT / "cursors" / out_name
        ensure(dest.parent)
        img.save(dest, "PNG", optimize=True)
        register(str(dest.relative_to(OUT)))

    # Atmosphere layers and textures.
    fx_specs = [
        ("06_背景纹理与氛围/fx_fog.png", "fx/fx_fog.webp", 1600, 92, True),
        ("06_背景纹理与氛围/fx_dust_ink.png", "fx/fx_dust_ink.webp", 1100, 86, True),
        ("06_背景纹理与氛围/bg_manuscript_paper.png", "fx/tex_manuscript_paper.webp", 1200, 82, False),
        ("06_背景纹理与氛围/tex_dark_metal.png", "fx/tex_dark_metal.webp", 900, 80, False),
    ]
    for src, dest, width, quality, alpha in fx_specs:
        img = resize_max(load(src), width)
        if not alpha:
            img = img.convert("RGB")
        register(str(save_webp(img, dest, alpha=alpha, quality=quality).relative_to(OUT)))

    # Title lockup + lamp divider.
    for src, dest, width, alpha, q in (
        ("02_标题Logo/title_cn_brass.png", "title/title_cn_brass.webp", 1100, True, 92),
        ("02_标题Logo/ornament_title_lamp.png", "title/ornament_title_lamp.webp", 1800, True, 90),
    ):
        img = resize_max(load(src).convert("RGBA" if alpha else "RGB"), width)
        register(str(save_webp(img, dest, alpha=alpha, quality=q).relative_to(OUT)))

    # Character key art + small cropped roster thumbnails.
    for key, name in KEYARTS.items():
        img = load(f"11_角色介绍海报/无字底图/{name}")
        large = resize_max(img.convert("RGB"), 960, 1440)
        register(str(save_webp(large, f"characters/keyart_{key}.webp", alpha=False, quality=87).relative_to(OUT)))
        thumb = ImageOps.fit(img.convert("RGB"), (200, 272), method=Image.Resampling.LANCZOS, centering=(0.5, 0.28))
        register(str(save_webp(thumb, f"characters/thumbs/thumb_{key}.webp", alpha=False, quality=85).relative_to(OUT)))

    # Menu sprites are already lightweight; copy the crisp @2x versions.
    for src, dest in MENU_FILES:
        target = OUT / dest
        ensure(target.parent)
        shutil.copy2(SRC / src, target)
        register(dest)

    return built


def build_audio() -> None:
    for src, dest in AUDIO:
        target = OUT / dest
        ensure(target.parent)
        shutil.copy2(SRC / src, target)


def build_favicon() -> None:
    img = ImageOps.fit(load("05_图标与光标/icon_start.png").convert("RGBA"), (128, 128), method=Image.Resampling.LANCZOS)
    favicon = OUT / "favicon.png"
    img.save(favicon, "PNG", optimize=True)


def main() -> int:
    if not SRC.exists():
        print(f"Source art folder not found: {SRC}", file=sys.stderr)
        return 1
    ensure(OUT)
    build_audio()
    build_favicon()
    built = build_images()
    total = sum(size for _, size in built)
    for rel, size in built:
        print(f"{size / 1024:8.1f} KB  {rel}")
    print(f"TOTAL runtime images: {total / 1024 / 1024:.2f} MB ({len(built)} files)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
