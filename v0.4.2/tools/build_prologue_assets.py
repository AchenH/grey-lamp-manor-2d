"""Build the runtime assets and data module for the prologue cinematic.

Source of truth:
  新版2D游戏内容/游戏剧情/前置总章/

Runtime outputs:
  游戏搭建区/assets/prologue/shots/s01.webp ... s10.webp
  游戏搭建区/assets/prologue/audio/narration_timeline.mp3
  游戏搭建区/assets/prologue/audio/bgm_suspense.m4a
  游戏搭建区/js/data/prologue.js

Build-time dependencies: Pillow, lameenc.
  python -m pip install pillow lameenc
The generated files are committed to the project; runtime needs neither dependency.
"""
from __future__ import annotations

import json
import re
import shutil
import sys
import wave
from pathlib import Path

HERE = Path(__file__).resolve().parent
GAME_ROOT = HERE.parent
CONTENT_ROOT = GAME_ROOT.parent
SOURCE = CONTENT_ROOT / "游戏剧情" / "前置总章"

# Allow the local build-only dependency directories used during development.
for local in (CONTENT_ROOT / ".work" / "pydeps", Path(__file__).resolve().parent / ".deps"):
    if local.exists():
        sys.path.insert(0, str(local))

try:
    from PIL import Image, ImageOps
except Exception as exc:  # pragma: no cover
    print("缺少 Pillow，请先安装 Pillow。")
    print("原始错误：", exc)
    raise SystemExit(1)

try:
    import lameenc
except Exception as exc:  # pragma: no cover
    print("缺少 lameenc，请先执行：python -m pip install lameenc")
    print("原始错误：", exc)
    raise SystemExit(1)

SHOT_MOTION = [
    "zoom-in",
    "pull-out",
    "pan-left",
    "pan-right",
    "zoom-in",
    "drift-up",
    "zoom-in",
    "pan-left",
    "reset",
    "zoom-in",
]

def parse_srt(text: str) -> list[dict]:
    cues = []
    blocks = re.split(r"\n\s*\n", text.replace("\r\n", "\n").strip())
    pattern = re.compile(
        r"(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*(\d{2}):(\d{2}):(\d{2}),(\d{3})"
    )
    for block in blocks:
        lines = [line.strip() for line in block.splitlines() if line.strip()]
        if not lines:
            continue
        match = None
        body_start = 0
        for i, line in enumerate(lines):
            match = pattern.search(line)
            if match:
                body_start = i + 1
                break
        if not match:
            continue
        h1, m1, s1, ms1, h2, m2, s2, ms2 = map(int, match.groups())
        start = h1 * 3600 + m1 * 60 + s1 + ms1 / 1000
        end = h2 * 3600 + m2 * 60 + s2 + ms2 / 1000
        body = " ".join(lines[body_start:]).strip()
        if body:
            cues.append({"start": round(start, 3), "end": round(end, 3), "text": body})
    return cues


def encode_mp3(wav_path: Path, mp3_path: Path, bitrate: int = 128) -> None:
    with wave.open(str(wav_path), "rb") as wav:
        channels = wav.getnchannels()
        sample_rate = wav.getframerate()
        width = wav.getsampwidth()
        if width != 2:
            raise ValueError(f"只支持 16-bit PCM WAV：{wav_path}")
        frames = wav.readframes(wav.getnframes())
    encoder = lameenc.Encoder()
    encoder.set_bit_rate(bitrate)
    encoder.set_in_sample_rate(sample_rate)
    encoder.set_channels(channels)
    encoder.set_quality(2)
    mp3_path.parent.mkdir(parents=True, exist_ok=True)
    mp3_path.write_bytes(encoder.encode(frames) + encoder.flush())


def build() -> int:
    manifest_path = SOURCE / "audio" / "audio_manifest_v1.json"
    subtitles_path = SOURCE / "audio" / "prologue_subtitles_v1.srt"
    manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    cues = parse_srt(subtitles_path.read_text(encoding="utf-8"))

    shots_dir = GAME_ROOT / "assets" / "prologue" / "shots"
    audio_dir = GAME_ROOT / "assets" / "prologue" / "audio"
    shots_dir.mkdir(parents=True, exist_ok=True)
    audio_dir.mkdir(parents=True, exist_ok=True)

    source_shots = manifest["shots"]
    if len(source_shots) != 10:
        raise RuntimeError(f"预期 10 个镜头，实际 {len(source_shots)}")

    # 1) Convert clean keyframes to 1920x1080 WebP.
    for index, shot in enumerate(source_shots):
        source_image = SOURCE / shot["image"]
        image = Image.open(source_image).convert("RGB")
        image = ImageOps.fit(image, (1920, 1080), method=Image.Resampling.LANCZOS)
        out_name = f"s{index + 1:02d}.webp"
        image.save(shots_dir / out_name, "WEBP", quality=82, method=6)

    # 2) Copy BGM and encode the narration timeline.
    bgm_out = audio_dir / "bgm_suspense.m4a"
    shutil.copy2(SOURCE / manifest["bgm"]["file"], bgm_out)
    narration_out = audio_dir / "narration_timeline.mp3"
    encode_mp3(SOURCE / manifest["narrationTimeline"], narration_out, 128)

    # 3) Build scene data.
    last_narration_end = max(shot["timelineEndSec"] for shot in source_shots)
    title_card_at = round(last_narration_end + 0.05, 3)
    film_end_sec = round(last_narration_end + 4.0, 3)

    scenes = []
    for index, shot in enumerate(source_shots):
        shot_id = shot["shot"]
        visual_start = 0.0 if index == 0 else round(max(0.0, shot["timelineStartSec"] - 0.7), 3)
        if index > 0:
            previous = scenes[-1]
            previous["visualEnd"] = visual_start
        lines = [
            cue for cue in cues
            if shot["timelineStartSec"] - 0.05 <= cue["start"] < shot["timelineEndSec"] + 0.05
        ]
        scenes.append({
            "id": shot_id,
            "index": index + 1,
            "title": shot["title"],
            "image": f"assets/prologue/shots/s{index + 1:02d}.webp",
            "narrationStart": round(shot["timelineStartSec"], 3),
            "narrationEnd": round(shot["timelineEndSec"], 3),
            "visualStart": visual_start,
            "visualEnd": None,
            "motion": SHOT_MOTION[index],
            "lines": lines,
        })
    scenes[-1]["visualEnd"] = film_end_sec

    for scene in scenes:
        if not scene["lines"]:
            raise RuntimeError(f"{scene['id']} 没有字幕行")
        if scene["visualEnd"] <= scene["visualStart"]:
            raise RuntimeError(f"{scene['id']} 的可见区间无效")
    total_cues = sum(len(scene["lines"]) for scene in scenes)
    if total_cues != len(cues):
        raise RuntimeError(f"字幕归属异常：SRT {len(cues)} 条，镜头分配 {total_cues} 条")

    data = {
        "id": "prologue",
        "version": "v1.0",
        "brand": "灰灯山庄",
        "label": "前置总章",
        "title": "前置总章 · 未完成之夜",
        "titleCard": {
            "main": "灰灯山庄",
            "sub": "前置总章 · 未完成之夜",
        },
        "audio": {
            "narration": "assets/prologue/audio/narration_timeline.mp3",
            "bgm": "assets/prologue/audio/bgm_suspense.m4a",
            "narrationSec": round(manifest["timelineTotalSec"], 3),
            "bgmSec": round(manifest["bgm"]["durationSec"], 3),
        },
        "cueCount": total_cues,
        "shotCount": len(scenes),
        "titleCardAt": title_card_at,
        "filmEndSec": film_end_sec,
        "scenes": scenes,
    }

    js = "(function (GL) {\n  'use strict';\n\n" \
         "  // Generated by tools/build_prologue_assets.py from 游戏剧情/前置总章.\n" \
         "  GL.content = GL.content || {};\n" \
         "  GL.content.prologue = " + json.dumps(data, ensure_ascii=False, indent=2) + ";\n" \
         "})(window.GreyLamp = window.GreyLamp || {});\n"

    out_js = GAME_ROOT / "js" / "data" / "prologue.js"
    out_js.parent.mkdir(parents=True, exist_ok=True)
    out_js.write_text(js, encoding="utf-8")

    print(f"images: {len(scenes)} -> {shots_dir}")
    print(f"narration: {narration_out.stat().st_size / 1024 / 1024:.2f} MB MP3")
    print(f"bgm: {bgm_out.stat().st_size / 1024 / 1024:.2f} MB M4A")
    print(f"cues: {total_cues}, titleCardAt: {title_card_at}, filmEndSec: {film_end_sec}")
    print(f"data: {out_js}")
    return 0


if __name__ == "__main__":
    raise SystemExit(build())
