#!/usr/bin/env python3
"""Edit approved local UI frames into silent inserts and clean live footage."""
import argparse
import json
import math
import re
import subprocess
import zipfile
from functools import lru_cache
from pathlib import Path
from urllib.parse import urlsplit

from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

FPS = 30
WIDE, TALL = (1920, 1080), (1080, 1920)


def require(condition, message):
    if not condition:
        raise ValueError(message)


def validate(plan, root):
    require(plan["clips"], "The shot list is empty")
    for index, clip in enumerate(plan["clips"], 1):
        require(re.fullmatch(r"[a-z0-9][a-z0-9-]{0,69}", clip["name"]), "Use a short lowercase slug")
        require(clip["origin"] in ("live", "reference"), "Specify live or reference")
        require(clip["shots"] and clip["cue"].strip(), "Supply a cue and at least 1 shot")
        clip["stem"] = f'{index:02d}-{clip["name"]}'
        if clip["origin"] == "reference":
            url = urlsplit(clip["url"])
            require(url.scheme in ("http", "https") and url.hostname and not url.username,
                    "Provide a public source link")
            require(clip["label"].strip(), "Credit the reference")
        for shot in clip["shots"]:
            pattern = shot["frames"]
            require(re.fullmatch(r"[a-zA-Z0-9_-]+[a-zA-Z0-9_*-]*\.(png|jpg|jpeg|webp)", pattern),
                    f"Use a specific file or prefix under captures/ for {pattern}")
            files = sorted(root.glob(pattern))
            require(files and all(f.is_file() and not f.is_symlink() for f in files),
                    f"Missing or linked frames for {pattern}")
            seconds = shot["seconds"]
            require(isinstance(seconds, (int, float)) and math.isfinite(seconds) and seconds > 0,
                    f"Invalid duration for {pattern}")
            shot["count"] = max(1, round(seconds * FPS))
            require(shot["count"] > 1 or len(files) == 1, "Allow time for both ends of the action")
            shot["files"] = files
            with Image.open(files[0]) as im:
                w, h = im.size
            shot["size"] = (w, h)
            shot.setdefault("crop", [0, 0, w, h])
            shot.setdefault("end_crop", shot["crop"])
            for left, top, right, bottom in (shot["crop"], shot["end_crop"]):
                require(0 <= left < right <= w and 0 <= top < bottom <= h,
                        f"Crop outside {pattern} ({w} by {h})")
                if "click" in shot:
                    x, y = shot["click"]
                    require(clip["origin"] == "live" and left <= x < right and top <= y < bottom,
                            "Click must be visible in both live crops")


@lru_cache(maxsize=3)
def frame(path):
    with Image.open(path) as im:
        require(not getattr(im, "is_animated", False), "Extract animated files to frames first")
        return ImageOps.exif_transpose(im).convert("RGB")


@lru_cache(maxsize=2)
def backdrop(size):
    grad = Image.new("RGB", (90, 90))
    for y in range(90):
        for x in range(90):
            warmth = math.exp(-((x-9)**2 + (y-9)**2)/2600) + .55*math.exp(-((x-85)**2 + (y-85)**2)/1800)
            grad.putpixel((x, y), (245, round(243-44*warmth), round(238-65*warmth)))
    return grad.resize(size, Image.Resampling.BILINEAR)


@lru_cache(maxsize=6)
def card(size, w, h):
    bg = backdrop(size).copy()
    left, top = (size[0]-w)//2, (size[1]-h)//2 - 20
    mask = Image.new("L", (w, h))
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w-1, h-1), min(28, w//8, h//8), fill=255)
    shadow = Image.new("L", size)
    shadow.paste(mask, (left, top+18))
    shadow = shadow.filter(ImageFilter.GaussianBlur(28)).point(lambda a: a*.15)
    bg.paste((80, 45, 20), (0, 0, *size), shadow)
    return bg, mask, left, top


def compose(im, shot, size, progress, clean, label, font):
    first = shot["crop"]
    t = progress*progress*(3-2*progress) if not clean else 0
    x, y, right, bottom = [a+(b-a)*t for a, b in zip(first, shot["end_crop"])]
    aspect = (first[2]-first[0]) / (first[3]-first[1])
    max_w, max_h = (1920, 1080) if clean else ((966, 1240) if size == TALL else (1730, 866))
    w = max(1, min(max_w, round(max_h*aspect)))
    h = max(1, min(max_h, round(w/aspect)))
    # Preserve every selected pixel, including controls near an edge during a zoom.
    scale = min(w/(right-x), h/(bottom-y))
    rw, rh = max(1, round((right-x)*scale)), max(1, round((bottom-y)*scale))
    region = im.resize((rw, rh), Image.Resampling.BICUBIC, box=(x, y, right, bottom))
    if clean:
        canvas = Image.new("RGB", size, region.getpixel((0, 0)))
        canvas.paste(region, ((size[0]-rw)//2, (size[1]-rh)//2))
        return canvas
    base, mask, left, top = card(size, w, h)
    canvas = base.copy()
    surface = Image.new("RGB", (w, h), region.getpixel((0, 0)))
    dx, dy = (w-rw)//2, (h-rh)//2
    surface.paste(region, (dx, dy))
    canvas.paste(surface, (left, top), mask)
    draw = ImageDraw.Draw(canvas, "RGBA")
    if label:
        require(draw.textlength(label, font=font) < size[0]-90, "Shorten the source label")
        draw.text((size[0]//2, top+h+32), label, font=font, anchor="mt", fill="#624f45")
    if "click" in shot and progress > .66:
        cx, cy = shot["click"]
        cx = left+dx+(cx-x)*scale
        cy = top+dy+(cy-y)*scale
        phase = (progress-.66)/.34
        radius = 10+35*phase
        draw.ellipse((cx-radius, cy-radius, cx+radius, cy+radius),
                     outline=(220, 86, 36, round(255*(1-phase**3))), width=5)
    return canvas


def check(path, size, total):
    result = subprocess.check_output(["ffprobe", "-v", "error", "-show_entries",
                                     "stream=codec_name,width,height,avg_frame_rate,nb_frames",
                                     "-of", "json", str(path)])
    streams = json.loads(result)["streams"]
    video = streams[0]
    require(len(streams) == 1 and video["codec_name"] == "h264" and
            (video["width"], video["height"]) == size and video["avg_frame_rate"] == f"{FPS}/1"
            and int(video["nb_frames"]) == total, f"Unexpected stream or duration in {path}")
    subprocess.run(["ffmpeg", "-v", "error", "-xerror", "-i", str(path), "-f", "null", "-"], check=True)


def render(path, clips, size, font, samples=None, clean=False):
    cmd = ["ffmpeg", "-v", "error", "-n", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s",
           f"{size[0]}x{size[1]}", "-framerate", str(FPS), "-i", "-", "-an", "-c:v", "libx264",
           "-preset", "veryfast", "-crf", "14", "-pix_fmt", "yuv420p", "-movflags", "+faststart", str(path)]
    count = 0
    with subprocess.Popen(cmd, stdin=subprocess.PIPE) as proc:
        for clip in clips:
            label = clip["label"] if clip["origin"] == "reference" else ""
            for shot in clip["shots"]:
                last = None
                for i in range(shot["count"]):
                    u = i/max(1, shot["count"]-1)
                    source = shot["files"][round(u*(len(shot["files"])-1))]
                    moving = shot["crop"] != shot["end_crop"] or ("click" in shot and u > .66)
                    key = (source, u if moving and not clean else 0)
                    if key != last:
                        im = frame(source)
                        require(im.size == shot["size"], f"Split this take at the size change in {source}")
                        image = compose(im, shot, size, u, clean, label, font)
                        raw, last = image.tobytes(), key
                    proc.stdin.write(raw)
                    if samples is not None and i in (0, round(.86*(shot["count"]-1)), shot["count"]-1):
                        samples.append(image.resize((180, 320), Image.Resampling.LANCZOS))
                    count += 1
    require(proc.returncode == 0, f"Failed to encode {path}")
    check(path, size, count)
    return count


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("plan", type=Path)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--font")
    args = parser.parse_args()
    plan = json.loads(args.plan.read_text(encoding="utf-8"))
    validate(plan, args.plan.parent / "captures")
    font = ImageFont.truetype(args.font, 29) if args.font else ImageFont.load_default(size=29)
    args.out.mkdir(parents=True, exist_ok=False)
    root = args.out / "B-roll"
    vertical, wide = root/"Vertical", root/"Widescreen"
    vertical.mkdir(parents=True)
    wide.mkdir()
    notes = ["Edited screen captures • silent • 30 fps", plan.get("notes", ""), ""]
    clips, samples, total = plan["clips"], [], 0
    files = []
    for clip in clips:
        name = clip["stem"]+".mp4"
        cue = f'{total/FPS:.2f}s  {clip["stem"]}  {clip["origin"]}  {clip["cue"]}'
        notes.append(cue)
        if clip["origin"] == "reference":
            notes.append(f'  {clip["label"]}  {clip["url"]}')
        print(cue, flush=True)
        total += render(vertical/name, [clip], TALL, font, samples)
        render(wide/name, [clip], WIDE, font)
        files.extend([vertical/name, wide/name])
    sequence = root/"Vertical-sequence.mp4"
    listing = "".join(f"file 'B-roll/Vertical/{clip['stem']}.mp4'\n" for clip in clips)
    # The concat input uses only the validated slugs above.
    manifest = args.out/"sequence.txt"
    manifest.write_text(listing, encoding="utf-8")
    subprocess.run(["ffmpeg", "-v", "error", "-n", "-f", "concat", "-safe", "1", "-i",
                    str(manifest), "-c", "copy", "-movflags", "+faststart", str(sequence)], check=True)
    check(sequence, TALL, total)
    files.append(sequence)
    live = [clip for clip in clips if clip["origin"] == "live"]
    if live:
        clean = root/"Live-clean.mp4"
        render(clean, live, WIDE, font, clean=True)
        files.append(clean)
    guide = root/"Editor notes.txt"
    guide.write_text("\n".join(notes)+"\n", encoding="utf-8")
    files.append(guide)
    sheet = Image.new("RGB", (6*184, math.ceil(len(samples)/6)*324), "#dddddd")
    for i, image in enumerate(samples):
        sheet.paste(image, (i%6*184, i//6*324))
    sheet.save(args.out/"Review.jpg", quality=93)
    with zipfile.ZipFile(args.out/"B-roll.zip", "x", compression=zipfile.ZIP_DEFLATED) as archive:
        for path in files:
            archive.write(path, path.relative_to(args.out))
    with zipfile.ZipFile(args.out/"B-roll.zip") as archive:
        require(archive.testzip() is None, "ZIP failed verification")
    print(f"Verified {len(files)} files. Inspect {args.out/'Review.jpg'} and the exports before delivery.")


if __name__ == "__main__":
    main()
