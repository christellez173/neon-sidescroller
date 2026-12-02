#!/usr/bin/env python3
"""
Packs the frames Neon Overdrive X actually uses from the free "2D Action Platformer
Sci-Fi Character - Vagabond" pack by pixramen (https://pixramen.itch.io/2d-action-platformer-sci-fi-vagabond)
into ONE trimmed PNG atlas + JSON (assets/sprites/vagabond/). The raw pack is NOT stored in this repo.

Usage:  python3 tools/pack-vagabond.py <path-to-extracted-pack>/vagabond/assets/gif/1x [--naked]
--naked builds the NAKED class variant (assets/sprites/naked/): same frames with the cloak recoloured plain grey and
every weapon / slash-VFX pixel removed, so combo frames read as unarmed strikes. Magenta rim instead of cyan.
Needs Pillow.  Adds a 1px neon-cyan outline around the dark cloak so the hero reads on dark stages.
"""
import json, sys, os
from PIL import Image, ImageSequence

NAKED = '--naked' in sys.argv
args = [a for a in sys.argv[1:] if not a.startswith('--')]
SRC = args[0] if args else 'vagabond/assets/gif/1x'
NAME = 'naked' if NAKED else 'vagabond'
OUT = os.path.join(os.path.dirname(__file__), '..', 'assets', 'sprites', NAME)
os.makedirs(OUT, exist_ok=True)

BODY = {(102, 57, 49), (0, 0, 0), (69, 40, 60), (255, 255, 255), (150, 152, 164), (96, 98, 112)}   # cloak / suit colours that get the outline
OUTLINE = (255, 60, 214, 235) if NAKED else (25, 225, 245, 235)     # neon rim: cyan (magenta for NAKED)
WEAPON = {(95, 205, 228), (207, 73, 73), (172, 50, 50), (89, 86, 82), (132, 126, 135)}   # blade, red VFX, hilt
GREY = {(102, 57, 49): (150, 152, 164), (69, 40, 60): (96, 98, 112)}                       # cloak -> plain grey

def naked_look(img):
    img = img.copy(); px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if not a: continue
            if (r, g, b) in WEAPON: px[x, y] = (0, 0, 0, 0)
            elif (r, g, b) in GREY: px[x, y] = GREY[(r, g, b)] + (a,)
    return img

def frames(name):
    p = os.path.join(SRC, f'vagabond-{name}.gif')
    if not os.path.exists(p):
        return [Image.open(os.path.join(SRC, f'vagabond-{name}.png')).convert('RGBA')]
    return [f.convert('RGBA') for f in ImageSequence.Iterator(Image.open(p))]

def crop_x(img, maxx):
    img = img.copy(); px = img.load()
    for y in range(img.height):
        for x in range(maxx + 1, img.width): px[x, y] = (0, 0, 0, 0)
    return img

def recolor(img, mp):
    img = img.copy(); px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a and (r, g, b) in mp: px[x, y] = mp[(r, g, b)] + (a,)
    return img

RED2CYAN = {(207, 73, 73): (95, 205, 228), (172, 50, 50): (40, 140, 170)}

# anim name -> (list of source frames, fps, loop, anchor-y in the 64px cell)
# anchor x is always 32 (hero's centre); anchor-y is where the hero's FEET sit, mapped to the hitbox bottom.
A = {}
def add(name, src, idx, fps, loop=True, ay=64, post=None):
    fr = frames(src)
    out = [fr[i] for i in idx]
    if post: out = [post(f) for f in out]
    if NAKED: out = [naked_look(f) for f in out]
    A[name] = dict(frames=out, fps=fps, loop=loop, ax=32, ay=ay)

add('idle', 'idle', [0, 1], 2.5)
add('run', 'run', range(8), 14)
add('runend', 'run-end', range(4), 20, False)
add('jump', 'jump', range(3), 10, False, 44)
add('jumpflip', 'jump-flip', range(3), 12, False, 44)
add('wall', 'jump', [0], 10, False, 44)                    # no wall anim in the pack: held stretched jump frame
add('land', 'landing-prep-jump', [0], 10, False)
add('dash', 'dash', range(4), 12, False)
add('airdash', 'air-dash', range(4), 12, False, 42)
add('slash1', 'attack', range(0, 5), 20, False)
add('slash2', 'attack', range(5, 10), 20, False)
add('slash3', 'attack', range(10, 15), 15, False)
add('air1', 'jump-attack', range(0, 7), 24, False, 45)
add('air2', 'jump-attack', range(7, 12), 20, False, 45)
add('air3', 'jump-attack', range(12, 16), 16, False, 45)
add('charge', 'heavy-attack', range(0, 8), 12, False)           # wind-up: cyan blade -> red = charge tier colour
add('heavy', 'heavy-attack', range(8, 13), 16, False)           # max-charge release (big red crescent)
add('block', 'block', range(2), 10)
add('hurt', 'knockback', range(4), 12, False)
add('death', 'death', range(7), 12, False)
# Blaster: no gun in the pack -> forward-hand pose (heavy f12) cropped to the hilt, blade stub recoloured cyan; max = red.
add('shoot', 'heavy-attack', [12], 10, False, post=lambda f: recolor(crop_x(f, 44), RED2CYAN))
add('shootmax', 'heavy-attack', [12], 10, False, post=lambda f: crop_x(f, 44))

def outline(img):
    w, h = img.size
    big = Image.new('RGBA', (w + 2, h + 2), (0, 0, 0, 0)); big.paste(img, (1, 1))
    src = big.load(); out = big.copy(); o = out.load()
    for y in range(big.height):
        for x in range(big.width):
            if src[x, y][3]: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < big.width and 0 <= ny < big.height and src[nx, ny][3] and src[nx, ny][:3] in BODY:
                    o[x, y] = OUTLINE; break
    return out

# trim + pack (simple shelf packer)
packed = []   # (anim, i, img, ox, oy)
for name, a in A.items():
    for i, f in enumerate(a['frames']):
        f = outline(f)                       # outline first (pad 1px), then trim
        bb = f.getbbox()
        packed.append((name, i, f.crop(bb), bb[0] - 1, bb[1] - 1))   # -1: padding offset => coords relative to the original cell
ATLAS_W = 512
x = y = rowh = 0; pos = {}
for name, i, im, ox, oy in packed:
    if x + im.width + 1 > ATLAS_W: x = 0; y += rowh + 1; rowh = 0
    pos[(name, i)] = (x, y); x += im.width + 1; rowh = max(rowh, im.height)
H = y + rowh
atlas = Image.new('RGBA', (ATLAS_W, H), (0, 0, 0, 0))
meta = {'image': NAME + '.png', 'scale': 2, 'anims': {}}
for name, a in A.items():
    meta['anims'][name] = dict(fps=a['fps'], loop=a['loop'], ax=a['ax'], ay=a['ay'], frames=[])
for name, i, im, ox, oy in packed:
    px_, py_ = pos[(name, i)]
    atlas.paste(im, (px_, py_))
    meta['anims'][name]['frames'].append(dict(x=px_, y=py_, w=im.width, h=im.height, ox=ox, oy=oy))
atlas.save(os.path.join(OUT, NAME + '.png'), optimize=True)
json.dump(meta, open(os.path.join(OUT, NAME + '.json'), 'w'), separators=(',', ':'))
print('atlas', atlas.size, 'frames', len(packed))
