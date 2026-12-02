#!/usr/bin/env python3
"""
Packs the frames Neon Overdrive X uses from the FREE "Striker" character in OcO's Cyberpunk Character Pack
(https://oco.itch.io/cyberpunk-character-pack, Striker.rar is the $0 file) into one trimmed PNG atlas + JSON
at assets/sprites/striker/. The raw pack is NOT stored in this repo.
Usage: python3 tools/pack-striker.py <extracted>/Striker      (needs Pillow)
Animation names are the same abstract set as the Vagabond atlas (see js/sprites.js pickFrame), re-mapped onto Striker's
strips:  Dash strip = "pirouette";  Slash strip (16f) = thrust (0-5) + arc (6-9) + gun finisher (10-15).
"""
import json, sys, os
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else 'Striker'
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sprites', 'striker')
os.makedirs(OUT, exist_ok=True)
OUTLINE = (25, 225, 245, 235)

def strip(name, w):
    im = Image.open(os.path.join(SRC, name)).convert('RGBA')
    return [im.crop((i * w, 0, (i + 1) * w, im.height)) for i in range(im.width // w)]

IDLE = strip('spr_StrikerIdle_strip.png', 96); RUN = strip('spr_StrikerRun_strip.png', 96)
JUMP = strip('spr_StrikerJump_strip.png', 96); PIR = strip('spr_StrikerDash_strip.png', 96)
HIT = strip('spr_StrikerGetHit_strip.png', 96); DEATH = strip('spr_StrikerDeath_strip.png', 96)
SLASH = strip('spr_StrikerSlash_stripWithEffect.png', 128); SLASH_BODY = strip('spr_StrikerSlash_stripNoEffect.png', 128)

# the outline hugs the body only (not the slash / bullet effects): body mask = the "NoEffect" frame
def body(frames, fr): return fr
def pick(src, idx, mask_src=None):
    return [(src[i], (mask_src or src)[i]) for i in idx]

A = {}
def add(name, frames, fps, loop=False):
    A[name] = dict(frames=frames, fps=fps, loop=loop, ax=48, ay=68)

add('idle', pick(IDLE, range(8)), 8, True)
add('run', pick(RUN, range(8)), 14, True)
add('runend', pick(RUN, [6]) + pick(IDLE, [0]), 20)
add('jump', pick(JUMP, [2, 4, 8]), 10)                     # rising / apex / falling
add('jumpflip', pick(PIR, range(3, 8)), 16)               # pirouette spin: wall-jump + dash-jump
add('land', pick(JUMP, [10]), 10)
add('dash', pick(PIR, [2, 8, 9, 11]), 12)
add('airdash', pick(PIR, [3, 7, 9, 11]), 12)
add('slash1', pick(SLASH, [1, 2, 3, 4, 5], SLASH_BODY), 22)
add('slash2', pick(SLASH, [5, 6, 7, 8, 9], SLASH_BODY), 22)
add('slash3', pick(SLASH, [10, 11, 12, 13, 14], SLASH_BODY), 16)   # sword+gun finisher
add('air1', pick(SLASH, [1, 2, 3, 4, 5], SLASH_BODY), 22)
add('air2', pick(SLASH, [6, 7, 8, 9], SLASH_BODY), 18)
add('air3', pick(PIR, range(3, 8)), 18)                              # pirouette
add('charge', pick(SLASH, [8, 9, 10, 8, 9, 10, 10, 10], SLASH_BODY), 12)
add('heavy', pick(SLASH, [11, 12, 13, 14, 15], SLASH_BODY), 16)     # max-charge gun blast
add('block', pick(SLASH, [5, 5], SLASH_BODY), 10, True)
add('hurt', pick(HIT, range(4)), 12)
add('death', pick(DEATH, range(16)), 15)
add('wall', pick(JUMP, [3]), 10)
add('shoot', pick(SLASH, [10], SLASH_BODY), 10)
add('shootmax', pick(SLASH, [12], SLASH_BODY), 10)

def outline(img, mask):
    w, h = img.size
    big = Image.new('RGBA', (w + 2, h + 2), (0, 0, 0, 0)); big.paste(img, (1, 1))
    m = Image.new('RGBA', (w + 2, h + 2), (0, 0, 0, 0)); m.paste(mask, (1, 1))
    s = big.load(); mk = m.load(); out = big.copy(); o = out.load()
    for y in range(big.height):
        for x in range(big.width):
            if s[x, y][3]: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < big.width and 0 <= ny < big.height and mk[nx, ny][3]:
                    o[x, y] = OUTLINE; break
    return out

packed = []
for name, a in A.items():
    for i, (f, m) in enumerate(a['frames']):
        f = outline(f, m); bb = f.getbbox()
        packed.append((name, i, f.crop(bb), bb[0] - 1, bb[1] - 1))
ATLAS_W = 768; x = y = rowh = 0; pos = {}
for name, i, im, ox, oy in packed:
    if x + im.width + 1 > ATLAS_W: x = 0; y += rowh + 1; rowh = 0
    pos[(name, i)] = (x, y); x += im.width + 1; rowh = max(rowh, im.height)
atlas = Image.new('RGBA', (ATLAS_W, y + rowh), (0, 0, 0, 0))
meta = {'image': 'striker.png', 'scale': 1.25, 'anims': {}}
for name, a in A.items(): meta['anims'][name] = dict(fps=a['fps'], loop=a['loop'], ax=a['ax'], ay=a['ay'], frames=[])
for name, i, im, ox, oy in packed:
    px_, py_ = pos[(name, i)]; atlas.paste(im, (px_, py_))
    meta['anims'][name]['frames'].append(dict(x=px_, y=py_, w=im.width, h=im.height, ox=ox, oy=oy))
atlas.save(os.path.join(OUT, 'striker.png'), optimize=True)
json.dump(meta, open(os.path.join(OUT, 'striker.json'), 'w'), separators=(',', ':'))
print('atlas', atlas.size, 'frames', len(packed))
