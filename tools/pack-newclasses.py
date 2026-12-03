#!/usr/bin/env python3
"""
Packs the HALBERDIER, SAMURAI and KNIGHT class atlases (assets/sprites/{halberd,samurai,knight}/) from locally downloaded free packs.
The raw packs are NOT stored in this repo.
  halberd : "FREE 2D Sideview Halberd Warrior" by Engvee      https://engvee.itch.io/free-sideview   (x256p_Spritesheets.zip, Platformer_*_Body.png)
  samurai : "Samurai Ossan" by Banuar (CC0)                    https://banuar.itch.io/samurai-ossan   (Samurai Ossan.png)
  knight  : "Hero Knight" by LuizMelo (CC0)                    https://luizmelo.itch.io/hero-knight   (Sprites/*.png)
Usage: python3 tools/pack-newclasses.py <dir containing the unpacked packs>   (needs Pillow)
  default dir: /workspace/sprite-candidates/classes/unpacked

None of these packs ships a dash/roll, so 'dash'/'airdash' = run frames with a forward lean + stretch (the game adds cyan/magenta afterimages).
Pipeline per frame: downscale (HD / large cells) -> binary alpha -> shared-palette quantise -> 1px neon outline -> chunky nearest upscale -> trim.
Atlas scale is 1 (frames are stored at on-screen size). Animation names = the same abstract set as the other class atlases (js/sprites.js pickFrame).
"""
import json, os, sys
from PIL import Image

SRC = sys.argv[1] if len(sys.argv) > 1 else '/workspace/sprite-candidates/classes/unpacked'
OUTROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'assets', 'sprites')
OUTLINE = (25, 225, 245, 235)

# ----------------------------------------------------------------------------- sources
class Sheet:
    """Frames addressed by index: a grid sheet (cols x rows of fw x fh) or a strip."""
    def __init__(self, path, fw, fh, cols=None):
        self.im = Image.open(path).convert('RGBA'); self.fw, self.fh = fw, fh
        self.cols = cols or self.im.width // fw
    def __getitem__(self, i):
        c, r = i % self.cols, i // self.cols
        return self.im.crop((c * self.fw, r * self.fh, (c + 1) * self.fw, (r + 1) * self.fh))

def halberd_src():
    d = os.path.join(SRC, 'halberd-warrior/x256p_Spritesheets/x256p_Spritesheets')
    S = lambda n: Sheet(os.path.join(d, f'Platformer_{n}_Body.png'), 256, 192)
    return {k: S(k) for k in ('Idle', 'Run', 'Jump', 'Attack1', 'Attack2', 'Attack3', 'Hit', 'Death')}

def knight_src():
    d = os.path.join(SRC, 'hero-knight/Hero Knight/Hero Knight/Sprites')
    S = lambda n: Sheet(os.path.join(d, n + '.png'), 180, 180)
    return {k: S(k) for k in ('Idle', 'Run', 'Jump', 'Fall', 'Attack1', 'Attack2', 'Take Hit', 'Death')}

def samurai_src():
    sh = Sheet(os.path.join(SRC, 'samurai-ossan/Samurai Ossan/Samurai Ossan.png'), 105, 64, cols=12)
    return sh

# ----------------------------------------------------------------------------- class specs
# every anim: list of source cells (callables returning a cell image) + fps/loop. 'lean' = forward-lean fraction per frame (dash poses).
def spec_halberd():
    s = halberd_src(); P = lambda n, idx: [s[n][i] for i in idx]
    run = [s['Run'][i] for i in (0, 3, 6, 9, 12, 15, 18, 21)]
    return dict(pre=0.30, up=1.5, colors=40, bodyH=None, anims={
        'idle': (P('Idle', range(0, 24, 3)), 8, True),
        'run': (run, 14, True),
        'runend': (P('Run', [4]) + P('Idle', [0]), 20, False),
        'jump': (P('Jump', [1, 8, 16]), 10, False),
        'jumpflip': (P('Jump', [4, 6, 8, 10, 12]), 16, False),
        'land': (P('Jump', [19]), 10, False),
        'dash': (('lean', run, [0, 3, 5, 7], [0.10, 0.30, 0.22, 0.08]), 12, False),
        'airdash': (('lean', run, [1, 3, 5, 7], [0.14, 0.38, 0.28, 0.10]), 12, False),
        'slash1': (P('Attack3', [1, 3, 4, 6, 7]), 22, False),          # long thrust
        'slash2': (P('Attack2', [2, 5, 7, 9, 10]), 22, False),         # overhead sweep + slam
        'slash3': (P('Attack1', [0, 2, 3, 4, 6, 8]), 16, False),       # wide low swing
        'air1': (P('Attack3', [3, 4, 5, 6]), 22, False),
        'air2': (P('Attack1', [3, 4, 5, 6]), 18, False),
        'air3': (P('Attack2', [5, 7, 9, 10]), 18, False),
        'charge': (P('Attack2', [2, 3, 4, 4, 5, 5, 6, 6]), 12, False),
        'heavy': (P('Attack2', [6, 7, 8, 9, 10]), 16, False),
        'block': (P('Attack1', [3, 3]), 10, True),
        'hurt': (P('Hit', [0, 2, 4, 6]), 12, False),
        'death': (P('Death', [0, 3, 6, 9, 12, 16, 20, 23]), 10, False),
        'wall': (P('Jump', [12]), 10, False),
        'shoot': (P('Attack3', [6]), 10, False),                         # halberd levelled like a rifle
        'shootmax': (P('Attack3', [7]), 10, False),
    })

def spec_knight():
    s = knight_src(); P = lambda n, idx: [s[n][i] for i in idx]
    run = [s['Run'][i] for i in range(8)]
    return dict(pre=0.60, up=1.5, colors=40, anims={
        'idle': (P('Idle', range(0, 11, 1)), 9, True),
        'run': (run, 14, True),
        'runend': (P('Run', [7]) + P('Idle', [0]), 20, False),
        'jump': (P('Jump', [0]) + P('Jump', [2]) + P('Fall', [1]), 10, False),
        'jumpflip': (P('Fall', [0, 1, 2]) + P('Jump', [0, 1]), 16, False),
        'land': (P('Idle', [3]), 10, False),
        'dash': (('lean', run, [0, 2, 4, 6], [0.10, 0.28, 0.20, 0.08]), 12, False),
        'airdash': (('lean', run, [1, 3, 5, 7], [0.14, 0.36, 0.26, 0.10]), 12, False),
        'slash1': (P('Attack1', [1, 2, 3, 4, 5]), 22, False),
        'slash2': (P('Attack2', [0, 1, 2, 3, 4, 5]), 22, False),
        'slash3': (P('Attack2', [2, 3, 4, 5, 6]), 16, False),
        'air1': (P('Attack1', [1, 2, 3, 4, 5]), 22, False),
        'air2': (P('Attack2', [1, 2, 3, 4]), 18, False),
        'air3': (P('Attack2', [3, 4, 5]), 18, False),
        'charge': (P('Attack1', [0, 1, 2, 1, 2, 1, 2, 2]), 12, False),
        'heavy': (P('Attack2', [2, 3, 4, 5, 6]), 16, False),
        'block': (P('Attack1', [0, 0]), 10, True),
        'hurt': (P('Take Hit', [0, 1, 2, 3]), 12, False),
        'death': (P('Death', range(0, 11)), 11, False),
        'wall': (P('Jump', [1]), 10, False),
        'shoot': (P('Attack2', [1]), 10, False),
        'shootmax': (P('Attack2', [2]), 10, False),
    })

def spec_samurai():
    sh = samurai_src(); g = lambda r, c: sh[r * 12 + c]; P = lambda lst: [g(r, c) for r, c in lst]
    run = P([(1, c) for c in range(8)])
    return dict(pre=1.0, up=1.5, colors=0, anims={
        'idle': (P([(0, c) for c in range(12)]), 8, True),
        'run': (run, 14, True),
        'runend': (P([(1, 7), (0, 0)]), 20, False),
        'jump': (P([(2, 0), (2, 2), (3, 1)]), 10, False),
        'jumpflip': (P([(2, c) for c in range(5)]), 16, False),
        'land': (P([(4, 0)]), 10, False),
        'dash': (('lean', run, [0, 2, 4, 6], [0.10, 0.28, 0.20, 0.08]), 12, False),
        'airdash': (('lean', run, [1, 3, 5, 7], [0.14, 0.36, 0.26, 0.10]), 12, False),
        'slash1': (P([(5, 2), (5, 3), (5, 4), (5, 5), (5, 6), (5, 8)]), 22, False),     # iai overhead cut -> held horizontal slash
        'slash2': (P([(6, 1), (6, 2), (6, 3), (6, 4), (6, 5), (6, 6)]), 22, False),     # backhand
        'slash3': (P([(7, 0), (7, 2), (7, 4), (7, 6), (7, 7)]), 16, False),             # thrust -> rising cut
        'air1': (P([(5, 3), (5, 4), (5, 5), (5, 6)]), 22, False),
        'air2': (P([(6, 2), (6, 3), (6, 4), (6, 5)]), 18, False),
        'air3': (P([(7, 2), (7, 4), (7, 6), (7, 7)]), 18, False),
        'charge': (P([(6, 0), (6, 1), (6, 0), (6, 1), (6, 0), (6, 1), (8, 0), (8, 1)]), 12, False),
        'heavy': (P([(5, 3), (5, 4), (5, 5), (5, 7), (5, 8)]), 16, False),
        'block': (P([(8, 0), (8, 1)]), 10, True),                                         # parry thrust
        'hurt': (P([(9, 1), (9, 0), (9, 0), (9, 0)]), 12, False),
        'death': (P([(10, c) for c in range(8)]), 10, False),
        'wall': (P([(3, 0)]), 10, False),
        'shoot': (P([(8, 1)]), 10, False),
        'shootmax': (P([(8, 3)]), 10, False),
    })

# ----------------------------------------------------------------------------- image ops
def lean(cell, k, ay):
    """Forward lean (+x at the top) and a little horizontal stretch around the feet; NEAREST so pixels stay crisp."""
    w, h = cell.size; st = 1.10
    # output (x,y) <- input (cx + (x-cx)/st + k*(y - ay)... lean grows with height above the feet
    cx = w / 2
    return cell.transform((w, h), Image.AFFINE, (1 / st, k, cx - cx / st - k * ay, 0, 1, 0), resample=Image.NEAREST)

def prep(cell, pre):
    if pre != 1.0:
        cell = cell.resize((max(1, round(cell.width * pre)), max(1, round(cell.height * pre))), Image.LANCZOS)
    a = cell.getchannel('A').point(lambda v: 255 if v >= 128 else 0)
    cell.putalpha(a)
    return cell

def quantise(cells, colors):
    if not colors: return cells
    # shared palette from every opaque pixel of every frame
    px = []
    for c in cells:
        d = list(c.get_flattened_data()) if hasattr(c, 'get_flattened_data') else list(c.getdata()); px += [p[:3] for p in d if p[3]]
    n = len(px); side = int(n ** 0.5) + 1
    m = Image.new('RGB', (side, side)); m.putdata(px + [(0, 0, 0)] * (side * side - n))
    pal = m.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    out = []
    for c in cells:
        q = c.convert('RGB').quantize(palette=pal, dither=Image.Dither.NONE).convert('RGB').convert('RGBA'); q.putalpha(c.getchannel('A')); out.append(q)
    return out

def outline(img):
    w, h = img.size
    big = Image.new('RGBA', (w + 2, h + 2), (0, 0, 0, 0)); big.paste(img, (1, 1))
    s = big.load(); out = big.copy(); o = out.load()
    for y in range(big.height):
        for x in range(big.width):
            if s[x, y][3]: continue
            for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (-1, 1), (1, -1), (-1, -1)):
                nx, ny = x + dx, y + dy
                if 0 <= nx < big.width and 0 <= ny < big.height and s[nx, ny][3]:
                    o[x, y] = OUTLINE; break
    return out

def build(cid, spec):
    pre, up = spec['pre'], spec['up']
    # 1) expand lean specs, prep every source cell once
    anims = {}
    for name, (frames, fps, loop) in spec['anims'].items():
        anims[name] = [frames, fps, loop]
    prepped = {}
    def pc(cell):
        k = id(cell)
        if k not in prepped: prepped[k] = prep(cell, pre)
        return prepped[k]
    # anchor from idle frame 0 (feet-centre in base-pixel cell coords)
    idle0 = pc(anims['idle'][0][0]); bb = idle0.getbbox(); ax_b = (bb[0] + bb[2]) // 2; ay_b = bb[3]
    flat = []   # (anim, index, cell) in base res
    for name, (frames, fps, loop) in anims.items():
        if isinstance(frames, tuple):
            _, srcs, picks, leans = frames
            cells = [lean(pc(srcs[i]), kk, ay_b) for i, kk in zip(picks, leans)]
        else:
            cells = [pc(c) for c in frames]
        for i, c in enumerate(cells): flat.append((name, i, c))
    cells = quantise([c for _, _, c in flat], spec['colors'])
    packed = []
    for (name, i, _), c in zip(flat, cells):
        o = outline(c)                                   # outline pads the cell by 1px -> anchor shifts by +1
        o = o.resize((round(o.width * up), round(o.height * up)), Image.NEAREST)
        bb = o.getbbox()
        packed.append((name, i, o.crop(bb), bb[0], bb[1]))
    ax = round((ax_b + 1) * up); ay = round((ay_b + 1) * up)
    ATLAS_W = 768; x = y = rowh = 0; pos = {}
    for name, i, im, ox, oy in packed:
        if x + im.width + 1 > ATLAS_W: x = 0; y += rowh + 1; rowh = 0
        pos[(name, i)] = (x, y); x += im.width + 1; rowh = max(rowh, im.height)
    atlas = Image.new('RGBA', (ATLAS_W, y + rowh), (0, 0, 0, 0))
    meta = {'image': f'{cid}.png', 'scale': 1, 'fullIdle': True, 'heroH': round((idle0.getbbox()[3] - idle0.getbbox()[1]) * up), 'anims': {}}
    for name, (frames, fps, loop) in anims.items():
        meta['anims'][name] = dict(fps=fps, loop=loop, ax=ax, ay=ay, frames=[])
    for name, i, im, ox, oy in packed:
        px_, py_ = pos[(name, i)]; atlas.paste(im, (px_, py_))
        meta['anims'][name]['frames'].append(dict(x=px_, y=py_, w=im.width, h=im.height, ox=ox, oy=oy))
    out = os.path.join(OUTROOT, cid); os.makedirs(out, exist_ok=True)
    atlas.save(os.path.join(out, cid + '.png'), optimize=True)
    json.dump(meta, open(os.path.join(out, cid + '.json'), 'w'), separators=(',', ':'))
    print(cid, 'atlas', atlas.size, 'frames', len(packed), 'heroH', meta['heroH'], 'anchor', ax, ay)

if __name__ == '__main__':
    for cid, fn in (('halberd', spec_halberd), ('knight', spec_knight), ('samurai', spec_samurai)):
        build(cid, fn())
