#!/usr/bin/env python3
"""Pack the rendered Scrap Colossus frames (tools/colossus3d/render.py) into the game atlas.
Option 3 'smooth high-res' look: LANCZOS downscale of the 2x render + bloom, trimmed per frame,
shelf-packed into <=2048x2048 lossy-WebP sheets. Writes assets/sprites/bosses/colossus.json + colossus-N.webp.
Per-frame record: [x, y, w, h, ax, ay, sheet]; per-anim 'eye' / 'core' = per-frame offsets from the feet anchor (sprite px).
Frame roles/counts match js/soulsboss.js move scripts; names sc_/sc2_/sc3_ keep the old atlas's keys."""
import json, os, sys, glob
from PIL import Image, ImageFilter, ImageChops, ImageEnhance
SRC = sys.argv[1] if len(sys.argv) > 1 else '/workspace/sprite-candidates/colossus3d/atlas-build/frames'
DST = sys.argv[2] if len(sys.argv) > 2 else os.path.join(os.path.dirname(__file__), '../../assets/sprites/bosses')
RENDER_PCT = 0.8          # frames were rendered at 80 % of the 1400x1300 anchor space
DS = 0.5                  # then LANCZOS-downscaled by half
SHEET = 2048
QUALITY = int(os.environ.get('Q', 80))
TARGET_H = 214            # on-screen height of the idle pose in world px (matches the old 126 px x 1.7)
FPS = {'idle': (6, True), 'walk': (8, True), 'run': (8, True), 'slam': (10, False), 'sweep': (10, False), 'grab': (10, False), 'throw': (10, False),
       'charge': (10, False), 'hurt': (8, False), 'transform': (10, False), 'death': (8, False), 'breath': (10, False), 'rain': (8, False),
       'leap': (10, False), 'pound': (10, False), 'whip': (11, False), 'magnet': (10, False), 'grind': (12, True), 'burst': (10, False),
       'summon': (9, False), 'gthrow': (10, False), 'meltdown': (8, False)}

def bloom(im, radius=7, amount=0.42):
    rgb = im.convert('RGB')
    mask = ImageEnhance.Brightness(rgb).enhance(1.35).convert('L').point(lambda p: 255 if p > 175 else 0)
    glow = rgb.filter(ImageFilter.GaussianBlur(radius))
    glow = Image.composite(glow, Image.new('RGB', im.size), mask.filter(ImageFilter.GaussianBlur(radius)))
    glow = ImageEnhance.Brightness(glow).enhance(amount)
    out = glow.convert('RGBA'); out.putalpha(glow.convert('L').point(lambda p: min(255, int(p * 1.3)))); return out

def process(path):
    im = Image.open(path).convert('RGBA')
    pad = 24
    big = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2)); big.paste(im, (pad, pad))
    w, h = round(big.width * DS), round(big.height * DS)
    sm = big.resize((w, h), Image.Resampling.LANCZOS)
    sm = ImageChops.add(sm, bloom(sm))
    sm = ImageEnhance.Contrast(sm).enhance(1.05)
    a = sm.split()[-1].point(lambda v: 0 if v < 6 else v); sm.putalpha(a)
    bb = a.getbbox()
    return sm, bb, pad * DS

frames = {}
for d in sorted(glob.glob(os.path.join(SRC, '*', 'anchors.json'))):
    name = os.path.basename(os.path.dirname(d))
    if name not in FPS: continue
    an = json.load(open(d)); recs = []
    for i, a in enumerate(an):
        sm, bb, off = process(os.path.join(os.path.dirname(d), f'{i:02d}.png'))
        k = RENDER_PCT * DS
        fx, fy = a['feet'][0] * k + off, a['feet'][1] * k + off
        ex, ey = a['eye'][0] * k + off, a['eye'][1] * k + off
        cx, cy = a['core'][0] * k + off, a['core'][1] * k + off
        crop = sm.crop(bb)
        recs.append({'img': crop, 'ax': fx - bb[0], 'ay': fy - bb[1], 'eye': (ex - fx, ey - fy), 'core': (cx - fx, cy - fy), 'E': a.get('E', 1)})
    frames[name] = recs
    print(name, len(recs), 'max', max(r['img'].width for r in recs), 'x', max(r['img'].height for r in recs))

idle_h = max(r['ay'] for r in frames['idle'])   # feet-to-top of idle
draw_scale = round(TARGET_H / idle_h, 4)
# ---- shelf packing
allf = [(n, i, r) for n, rs in frames.items() for i, r in enumerate(rs)]
allf.sort(key=lambda t: -t[2]['img'].height)
sheets = []; cur = None
def new_sheet(): return {'img': Image.new('RGBA', (SHEET, SHEET)), 'x': 0, 'y': 0, 'row': 0, 'used_h': 0}
cur = new_sheet(); sheets.append(cur)
place = {}
for n, i, r in allf:
    w, h = r['img'].size
    if cur['x'] + w > SHEET: cur['x'] = 0; cur['y'] += cur['row'] + 1; cur['row'] = 0
    if cur['y'] + h > SHEET: cur = new_sheet(); sheets.append(cur)
    cur['img'].alpha_composite(r['img'], (cur['x'], cur['y'])); place[(n, i)] = (cur['x'], cur['y'], w, h, len(sheets) - 1)
    cur['x'] += w + 1; cur['row'] = max(cur['row'], h); cur['used_h'] = max(cur['used_h'], cur['y'] + h)
os.makedirs(DST, exist_ok=True)
_oj = os.path.join(DST, 'colossus.json'); OLD = json.load(open(_oj))['anims'] if os.path.exists(_oj) else None
for old in glob.glob(os.path.join(DST, 'colossus*.webp')) + glob.glob(os.path.join(DST, 'colossus.png')): os.remove(old)
names = []; total = 0
for si, s in enumerate(sheets):
    hh = s['used_h'] + 1; hh = (hh + 3) // 4 * 4
    img = s['img'].crop((0, 0, SHEET, hh)); fn = f'colossus-{si}.webp'
    img.save(os.path.join(DST, fn), 'WEBP', quality=QUALITY, method=6, alpha_quality=90)
    sz = os.path.getsize(os.path.join(DST, fn)); total += sz; names.append(fn)
    print('sheet', fn, img.size, sz // 1024, 'KB')
def anim_rec(base):
    rs = frames[base]; fps, loop = FPS[base]
    return {'fps': fps, 'loop': loop,
            'frames': [[*place[(base, i)][:4], round(r['ax'], 1), round(r['ay'], 1), place[(base, i)][4]] for i, r in enumerate(rs)],
            'eye': [[round(r['eye'][0], 1), round(r['eye'][1], 1)] for r in rs],
            'core': [[round(r['core'][0], 1), round(r['core'][1], 1)] for r in rs],
            'heat': [r['E'] for r in rs]}
# keep exactly the key set and fps/loop of the atlas being replaced (gameplay falls back to idle for keys a phase lacks)
anims = {}
for base in frames:
    for pre in ('sc_', 'sc2_', 'sc3_'):
        k = pre + base
        if OLD and k not in OLD: continue
        r = anim_rec(base)
        if OLD: r['fps'], r['loop'] = OLD[k]['fps'], OLD[k]['loop']; assert len(OLD[k]['frames']) == len(r['frames']), k
        anims[k] = r
if OLD: assert set(OLD) == set(anims), set(OLD) ^ set(anims)
meta = {'image': names[0], 'images': names, 'smooth': True, 'drawScale': draw_scale, 'scale': draw_scale,
        'source': 'ATLAS-09 by Ramon Linares (CC0 1.0), retinted/kitbashed + posed by tools/colossus3d', 'anims': anims}
json.dump(meta, open(os.path.join(DST, 'colossus.json'), 'w'), separators=(',', ':'))
px = sum(SHEET * ((s['used_h'] + 4) // 4 * 4) for s in sheets)
print(f'frames {len(allf)} sheets {len(sheets)} total {total // 1024} KB, decoded ~{px * 4 / 1e6:.1f} MB, drawScale {draw_scale}, idle_h {idle_h:.0f}')
