#!/usr/bin/env python3
"""Generate the Furnace Hall (Scrap Colossus arena, v0.6.6) back wall: assets/bg/furnace/furnace.webp + furnace.json.

Original procedural pixel art (no third-party assets; CC0 like the rest of the generated art). The image is 1100x360 game px,
drawn in screen space behind the arena by js/furnace.js with its blast furnace (image x 520) centred over the slag pit.
Usage: python3 tools/gen-furnace.py
"""
import json, math, random
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / 'assets/bg/furnace'
W, H, FLOOR, CX = 1100, 360, 312, 520

def rgb(h):
    h = h.lstrip('#'); return tuple(int(h[i:i + 2], 16) for i in (0, 2, 4))
_B4 = np.array([[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]], np.float32) / 16 - 0.5
def vgrad(w, h, stops, levels=20):
    ys = np.linspace(0, 1, h); cols = np.array([rgb(c) for _, c in stops], np.float32); pos = np.array([p for p, _ in stops])
    ch = np.stack([np.interp(ys, pos, cols[:, i]) for i in range(3)], -1); arr = np.repeat(ch[:, None, :], w, 1)
    bay = np.tile(_B4, (h // 4 + 1, w // 4 + 1))[:h, :w][..., None]; step = 255 / levels
    arr = np.clip(np.floor(arr / step + 0.5 + bay) * step, 0, 255)
    return Image.fromarray(np.dstack([arr, np.full((h, w), 255)]).astype(np.uint8), 'RGBA')
def glow(img, cx, cy, r, color, k=1.0, steps=7, rx=None):
    rx = rx or r; a = np.array(img).astype(np.float32)
    x0, x1, y0, y1 = int(max(0, cx - rx)), int(min(img.width, cx + rx + 1)), int(max(0, cy - r)), int(min(img.height, cy + r + 1))
    if x1 <= x0 or y1 <= y0: return
    yy, xx = np.mgrid[y0:y1, x0:x1]; d = np.sqrt(((xx - cx) / rx) ** 2 + ((yy - cy) / r) ** 2)
    f = np.floor(np.clip(1 - d, 0, 1) * steps) / steps; f = f ** 1.6 * k; c = np.array(rgb(color), np.float32)
    for i in range(3): a[y0:y1, x0:x1, i] = np.clip(a[y0:y1, x0:x1, i] + c[i] * f, 0, 255)
    img.paste(Image.fromarray(a.astype(np.uint8), 'RGBA'))
def grain(img, seed=1, amt=5):
    rs = np.random.RandomState(seed); a = np.array(img).astype(np.int16)
    a[..., :3] = np.clip(a[..., :3] + rs.randint(-amt, amt + 1, (img.height, img.width, 1)), 0, 255)
    return Image.fromarray(a.astype(np.uint8), 'RGBA')
def rect(d, x0, y0, x1, y1, c):
    if x1 >= x0 and y1 >= y0: d.rectangle((round(x0), round(y0), round(x1), round(y1)), fill=c)

img = vgrad(W, H, [(0, '#07040a'), (.35, '#150a0e'), (.7, '#33130c'), (1, '#6e2a0c')]); d = ImageDraw.Draw(img)
# ceiling trusses
for y in (0, 18): rect(d, 0, y, W, y + 6, (14, 9, 12, 255))
for x in range(0, W, 34):
    d.line((x, 6, x + 17, 24), fill=(20, 12, 14, 255)); d.line((x + 17, 24, x + 34, 6), fill=(20, 12, 14, 255))
rect(d, 0, 24, W, 25, (46, 22, 16, 255))
# arched back-wall windows (skip behind the blast furnace)
for i in range(-1, 12):
    cx = CX - 338 + i * 96
    if abs(cx - CX) < 90 or cx < 10 or cx > W - 10: continue
    glow(img, cx, 215, 80, '#ff6a1c', 0.20, 6, rx=40)
    d.rounded_rectangle((cx - 22, 96, cx + 22, 262), 22, fill=(8, 5, 9, 255))
    d.rounded_rectangle((cx - 17, 104, cx + 17, 262), 17, fill=(150, 62, 22, 255))
    d.rounded_rectangle((cx - 11, 112, cx + 11, 262), 11, fill=(232, 120, 40, 255))
    rect(d, cx - 1, 96, cx, 262, (8, 5, 9, 255))
    for y in range(122, 262, 26): rect(d, cx - 22, y, cx + 22, y + 2, (8, 5, 9, 255))
# smokestacks with warning beacons
for x0 in (CX - 360, CX + 316):
    rect(d, x0, 0, x0 + 44, FLOOR, (12, 8, 11, 255)); rect(d, x0 + 30, 0, x0 + 44, FLOOR, (20, 12, 14, 255)); rect(d, x0, 0, x0 + 2, FLOOR, (60, 28, 20, 255))
    for y in (60, 130, 210): rect(d, x0, y, x0 + 44, y + 5, (66, 30, 20, 255))
    d.ellipse((x0 + 18, 30, x0 + 26, 38), fill=(255, 50, 40, 255)); glow(img, x0 + 22, 34, 14, '#ff2a20', .5, 4)
# central blast furnace (sits right behind the slag pit)
o = CX - 408
d.polygon([(318 + o, FLOOR), (338 + o, 70), (478 + o, 70), (498 + o, FLOOR)], fill=(16, 10, 13, 255))
d.polygon([(338 + o, 70), (478 + o, 70), (466 + o, 52), (350 + o, 52)], fill=(24, 14, 16, 255))
rect(d, 346 + o, 40, 470 + o, 52, (30, 16, 16, 255))
for y in range(90, FLOOR, 36): rect(d, 322 + o + (y - 90) // 30, y, 494 + o - (y - 90) // 30, y + 3, (44, 22, 18, 255))
glow(img, CX, 250, 130, '#ff5a14', 0.55, 8, rx=150)
d.rounded_rectangle((366 + o, 196, 450 + o, 296), 40, fill=(10, 5, 8, 255))
d.rounded_rectangle((372 + o, 203, 444 + o, 296), 36, fill=(190, 70, 20, 255))
d.rounded_rectangle((381 + o, 214, 435 + o, 296), 27, fill=(255, 150, 52, 255))
d.rounded_rectangle((392 + o, 232, 424 + o, 296), 16, fill=(255, 226, 150, 255))
# big pipes
for y, c in ((118, (22, 14, 16, 255)), (146, (18, 11, 14, 255))):
    rect(d, 0, y, W, y + 10, c); rect(d, 0, y, W, y + 1, (74, 36, 24, 255)); rect(d, 0, y + 9, W, y + 9, (6, 4, 6, 255))
    for x in range(20, W, 90): rect(d, x, y - 2, x + 5, y + 12, (40, 20, 18, 255))
# idle ladle stands at the far ends
for lx in (CX - 334, CX + 334):
    d.polygon([(lx - 34, 230), (lx + 34, 230), (lx + 24, 296), (lx - 24, 296)], fill=(10, 6, 9, 255))
    rect(d, lx - 38, 226, lx + 38, 232, (80, 36, 22, 255)); glow(img, lx, 228, 22, '#ff7a22', .45, 5, rx=40)
    rect(d, lx - 30, 296, lx + 30, FLOOR, (20, 12, 14, 255)); rect(d, lx - 3, 190, lx + 3, 230, (30, 16, 16, 255))
# slag channel behind the floor
rect(d, 0, 292, W, FLOOR, (12, 7, 9, 255))
for x in range(0, W, 3):
    y = 297 + int(2 * math.sin(x * 0.07)); rect(d, x, y, x + 2, 308, (96 + int(50 * abs(math.sin(x * 0.05))), 36, 12, 255))
rect(d, 0, 296, W, 296, (200, 110, 50, 255)); glow(img, CX, 300, 40, '#ff6a1c', .3, 5, rx=460)
# crane rail (the moving carriage is drawn live by js/furnace.js)
rect(d, 0, 36, W, 44, (28, 16, 18, 255)); rect(d, 0, 36, W, 37, (110, 56, 36, 255)); rect(d, 0, 43, W, 44, (8, 5, 8, 255))
for x in range(0, W, 12): d.point((x + 4, 40), fill=(80, 40, 28, 255))
rs2 = np.random.RandomState(5)
for _ in range(160):
    x, y = rs2.randint(0, W), rs2.randint(40, 300); d.point((x, y), fill=(255, 140 + rs2.randint(0, 80), 50, 255))
img = grain(img, 2, 5)
# fade the outer 40 px to the hall's dark so very wide screens never show a hard edge
a = np.array(img).astype(np.float32)
for x in range(40):
    k = x / 40
    a[:, x, :3] *= k; a[:, W - 1 - x, :3] *= k
img = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8), 'RGBA')
OUT.mkdir(parents=True, exist_ok=True)
img.convert('RGB').save(OUT / 'furnace.webp', quality=88, method=6)
json.dump({'image': 'furnace.webp', 'anims': {'hall': {'fps': 0, 'loop': False, 'w': W, 'h': H, 'ax': 0, 'ay': 0, 'frames': [[0, 0]], 'cx': CX}}}, open(OUT / 'furnace.json', 'w'))
print('wrote', OUT / 'furnace.webp', img.size)
