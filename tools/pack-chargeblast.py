#!/usr/bin/env python3
"""Pack used frames from Mr.GoldVN's Pixel Beam VFX Pack (Energy Cannon)
into a trimmed atlas. The raw pack is NOT redistributed.

Usage:
  python tools/pack-chargeblast.py /path/to/pixel-beam-vfx/png
"""
import json, math, os, sys
from pathlib import Path
from PIL import Image, ImageChops, ImageFilter, ImageDraw

CELL = 96
COLS_IN = 6
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else "/tmp/vfx/beam/png")

def cells(name, n):
    im = Image.open(SRC / name).convert("RGBA")
    out = []
    for i in range(n):
        r, c = divmod(i, COLS_IN)
        fr = im.crop((c * CELL, r * CELL, (c + 1) * CELL, (r + 1) * CELL))
        if fr.split()[-1].getbbox():
            out.append(fr)
    return out

def bounds(im, pad=1):
    b = im.split()[-1].getbbox()
    if not b:
        return None
    x0, y0, x1, y1 = b
    return (max(0, x0 - pad), max(0, y0 - pad), min(im.width, x1 + pad), min(im.height, y1 + pad))

def trim(im, origin, pad=1):
    b = bounds(im, pad)
    if not b:
        return None
    x0, y0, x1, y1 = b
    return {"im": im.crop((x0, y0, x1, y1)), "ox": origin[0] - x0, "oy": origin[1] - y0}

def crescent(src, ox=16, oy=47):
    """Warp the horizontal beam into a right-facing shockwave crescent (Naked flick)."""
    w = h = 96
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    sp, dp = src.load(), out.load()
    sw, sh = src.size
    for y in range(h):
        for x in range(w):
            dx, dy = x - 14, y - 48
            r = math.hypot(dx, dy)
            ang = math.atan2(dy, dx)
            if r < 5 or r > 80 or abs(ang) > 1.25:
                continue
            # thicken the crescent: denser near the leading arc
            sx = int(8 + r * (82 / 80.0))
            sy = int(47 + (ang / 1.25) * 16)
            if 0 <= sx < sw and 0 <= sy < sh:
                p = sp[sx, sy]
                if p[3] > 20:
                    # slightly fade the inner radius so it reads as a wave
                    fade = 1.0 if r > 22 else 0.45 + 0.55 * (r / 22)
                    dp[x, y] = (p[0], p[1], p[2], int(p[3] * fade))
    return out

def pack(anims, path_png, path_json):
    # shelf pack
    items = []
    for name, meta in anims.items():
        for i, fr in enumerate(meta["frames"]):
            items.append((name, i, fr))
    # sort by height desc
    items.sort(key=lambda t: -t[2]["im"].height)
    width = 512
    x = y = row_h = 0
    placed = []
    for name, i, fr in items:
        w, h = fr["im"].size
        if x + w + 1 > width:
            y += row_h + 1
            x = 0
            row_h = 0
        fr["x"], fr["y"] = x, y
        placed.append((name, i, fr))
        x += w + 1
        row_h = max(row_h, h)
    height = y + row_h
    atlas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    out_anims = {}
    for name, meta in anims.items():
        frames = []
        for i, fr in enumerate(meta["frames"]):
            atlas.paste(fr["im"], (fr["x"], fr["y"]))
            frames.append({"x": fr["x"], "y": fr["y"], "w": fr["im"].width, "h": fr["im"].height, "ox": fr["ox"], "oy": fr["oy"]})
        out_anims[name] = {"fps": meta["fps"], "loop": meta["loop"], "frames": frames}
    path_png.parent.mkdir(parents=True, exist_ok=True)
    atlas.save(path_png, optimize=True)
    meta = {
        "image": path_png.name,
        "source": "Pixel Beam VFX Pack — Energy Cannon, by Mr.GoldVN (https://mrgoldvn.itch.io/pixel-beam-vfx-pack)",
        "anims": out_anims,
    }
    path_json.write_text(json.dumps(meta, indent=2))
    print(f"wrote {path_png} {atlas.size} ({path_png.stat().st_size} bytes), anims={list(out_anims)}")

def main():
    start = cells("energy_cannon_start_96x96.png", 12)
    loop = cells("energy_cannon_loop_96x96.png", 32)
    end = cells("energy_cannon_end_96x96.png", 12)
    print(f"start {len(start)} loop {len(loop)} end {len(end)}")
    CHARGE_ORIGIN = (22, 47)   # orb centre (hand)
    MUZZLE_ORIGIN = (10, 47)   # emitter on the left
    TIP_ORIGIN = (88, 47)      # impact bulb / projectile tip

    def take(frames, idxs, origin, fps, loop_flag):
        out = []
        for i in idxs:
            t = trim(frames[i], origin)
            if t:
                out.append(t)
        return {"fps": fps, "loop": loop_flag, "frames": out}

    # charge-up (gathering sparks + growing orb), then a looping orb for the hold
    charge = take(start, range(0, 8), CHARGE_ORIGIN, 16, False)
    orb = take(start, [5, 6, 7], CHARGE_ORIGIN, 12, True)
    muzzle = take(start, [8], MUZZLE_ORIGIN, 24, False)
    # 8 evenly spaced loop frames for the traveling max beam (tip-anchored)
    beam_idx = [0, 4, 8, 12, 16, 20, 24, 28][:len(loop)]
    beam = take(loop, [i for i in beam_idx if i < len(loop)], TIP_ORIGIN, 16, True)
    # mid comet: short emerging bolt (start 8-9) plus a cropped beam head
    def tip_of(im, y=47):
        b = im.split()[-1].getbbox()
        return ((b[2] - 1) if b else im.width - 1, y)
    mid_frames = []
    for i in (8, 9):
        t = trim(start[i], tip_of(start[i]))
        if t: mid_frames.append(t)
    for i in (0, 8, 16, 24):
        if i >= len(loop):
            continue
        head = loop[i].crop((40, 16, 96, 80))
        t = trim(head, tip_of(head, 47 - 16))
        if t: mid_frames.append(t)
    mid = {"fps": 16, "loop": True, "frames": mid_frames}
    end_anim = take(end, range(len(end)), TIP_ORIGIN, 18, False)
    # impact: the fading tip + a couple of muzzle-burst frames recentered
    impact_frames = []
    for fr, origin in [(end[i], TIP_ORIGIN) for i in range(len(end))] + [(start[8], (32, 47)), (start[7], CHARGE_ORIGIN)]:
        t = trim(fr, origin)
        if t: impact_frames.append(t)
    impact = {"fps": 18, "loop": False, "frames": impact_frames}

    flick, flick_imp = [], []
    for i in beam_idx:
        if i < len(loop):
            cr = crescent(loop[i]); t = trim(cr, tip_of(cr, 48))
            if t: flick.append(t)
    for fr in end:
        cr = crescent(fr); t = trim(cr, tip_of(cr, 48))
        if t: flick_imp.append(t)
    # if warp produced almost-empty frames, fall back to the orb rings
    if len(flick) < 3:
        for i in (5, 6, 7, 8):
            t = trim(start[i], CHARGE_ORIGIN)
            if t: flick.append(t)

    anims = {
        "charge": charge,
        "orb": orb,
        "muzzle": muzzle,
        "beam": beam,
        "mid": mid,
        "end": end_anim,
        "impact": impact,
        "flick": {"fps": 16, "loop": True, "frames": flick},
        "flickimpact": {"fps": 16, "loop": False, "frames": flick_imp or impact_frames},
    }
    root = Path(__file__).resolve().parents[1] / "assets" / "sprites" / "chargeblast"
    pack(anims, root / "chargeblast.png", root / "chargeblast.json")

if __name__ == "__main__":
    main()
