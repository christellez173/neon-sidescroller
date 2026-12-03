#!/usr/bin/env python3
"""Pack the boss atlases used by js/soulsboss.js -> assets/sprites/bosses/bosses.{png,json}.
Usage: pack-bosses.py ENGVEE_X192_DIR GOLEM_CHARACTER_SHEET_PNG
  Engvee "FREE 2D Sideview Boss Creature" (x192p_Spritesheets)  -> ig_* anims (IGNIS)
  Kronovi "Mecha-Stone Golem" Character_sheet.png                -> gm_* (cyan) and gr_* (red, phase 2) anims (JUGGERNAUT)
Raw packs are not redistributed (see CREDITS.md)."""
import sys, json, colorsys
from PIL import Image
S_ENG = {'idle': (5, 6, 2), 'walk': (4, 5, 1), 'run': (4, 4, 1), 'a1': (4, 6, 1), 'a2': (4, 6, 1), 'a3': (6, 5, 2),
         'jump': (4, 6, 1), 'shout': (5, 6, 2), 'hit': (4, 4, 1), 'death': (5, 6, 1), 'appear': (4, 6, 1)}
FILES = {'idle': 'Idle', 'walk': 'Walk', 'run': 'Run', 'a1': 'Attack_01', 'a2': 'Attack_02', 'a3': 'Attack_03', 'jump': 'Jump', 'shout': 'Shout', 'hit': 'Hit', 'death': 'Death', 'appear': 'Appear'}
FPS = {'idle': 10, 'walk': 12, 'run': 18, 'a1': 24, 'a2': 24, 'a3': 15, 'jump': 24, 'shout': 15, 'hit': 24, 'death': 15, 'appear': 18}
LOOP = {'idle', 'walk', 'run'}
SC = 0.75
eng, golem = sys.argv[1], sys.argv[2]
anims = {}; sheets = []   # (name, [frame images], meta)

for k, (c, r, step) in S_ENG.items():
    im = Image.open(f'{eng}/{FILES[k]}.png').convert('RGBA'); cw, ch = im.width // c, im.height // r
    fr = []
    for i in range(c * r):
        f = im.crop(((i % c) * cw, (i // c) * ch, (i % c + 1) * cw, (i // c + 1) * ch))
        if f.getchannel('A').getbbox(): fr.append(f)
    fr = fr[::step] if k not in ('a3',) else fr[::1]
    sheets.append(('ig_' + k, fr, dict(fps=FPS[k] / step if k != 'a3' else 15, loop=k in LOOP, ox=128, oy=182, scale=SC)))

def recolor(img):  # cyan crystal glow -> hot red/orange (phase 2)
    img = img.copy(); px = img.load()
    for y in range(img.height):
        for x in range(img.width):
            r, g, b, a = px[x, y]
            if a and b > r + 25 and g > r + 10:
                h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
                nr, ng, nb = colorsys.hsv_to_rgb(0.03 + 0.03 * (1 - v), min(1, s * 1.2), min(1, v * 1.1))
                px[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
    return img

g = Image.open(golem).convert('RGBA')
def row(r, a=0, b=None):
    out = []
    for c in range(10):
        f = g.crop((c * 100, r * 100, c * 100 + 100, r * 100 + 100))
        if f.getchannel('A').getbbox(): out.append(f)
    return out[a:b]
G = {'idle': row(0), 'glow': row(1), 'ranged': row(2), 'block': row(3), 'melee': row(4), 'laser': row(5),
     'buff': row(6) + row(7, 0, 1), 'dead': row(7, 1) + row(8)}
GF = {'idle': 8, 'glow': 12, 'ranged': 12, 'block': 12, 'melee': 14, 'laser': 10, 'buff': 12, 'dead': 10}
for k, fr in G.items():
    sheets.append(('gm_' + k, fr, dict(fps=GF[k], loop=k in ('idle', 'glow'), ox=50, oy=71, scale=1)))
    sheets.append(('gr_' + k, [recolor(f) for f in fr], dict(fps=GF[k], loop=k in ('idle', 'glow'), ox=50, oy=71, scale=1)))

# crop each anim to its union bbox, scale, shelf-pack
packed = []
for name, fr, m in sheets:
    bb = None
    for f in fr:
        b = f.getchannel('A').getbbox(); bb = b if bb is None else (min(bb[0], b[0]), min(bb[1], b[1]), max(bb[2], b[2]), max(bb[3], b[3]))
    s = m['scale']; cw, chh = bb[2] - bb[0], bb[3] - bb[1]
    nw, nh = max(1, round(cw * s)), max(1, round(chh * s))
    frames = [f.crop(bb).resize((nw, nh), Image.LANCZOS if s != 1 else Image.NEAREST) for f in fr]
    packed.append((name, frames, dict(fps=m['fps'], loop=m['loop'], w=nw, h=nh, ax=round((m['ox'] - bb[0]) * s), ay=round((m['oy'] - bb[1]) * s))))
W = 2048; x = y = rowh = 0; place = []
for name, frames, meta in packed:
    pos = []
    for f in frames:
        if x + f.width > W: x = 0; y += rowh + 1; rowh = 0
        pos.append((x, y)); place.append((f, x, y)); x += f.width + 1; rowh = max(rowh, f.height)
    anims[name] = dict(meta, frames=[list(p) for p in pos])
H = y + rowh
atlas = Image.new('RGBA', (W, H), (0, 0, 0, 0))
for f, px_, py_ in place: atlas.paste(f, (px_, py_))
out = 'assets/sprites/bosses/'
atlas.save(out + 'bosses.png', optimize=True)
json.dump({'image': 'bosses.png', 'anims': anims}, open(out + 'bosses.json', 'w'), separators=(',', ':'))
print(atlas.size, {k: (len(v['frames']), v['w'], v['h'], v['ax'], v['ay']) for k, v in anims.items() if not k.startswith('gr_')})
