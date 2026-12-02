#!/usr/bin/env python3
"""pack-city.py - build the v0.3 enemy + city atlases from the downloaded free packs (raw packs are NOT committed).

Sources (see CREDITS.md):
  WARPED  = ansimuz "Warped City" assets (CC0)            -> drone, turret, explosion, shots, vehicles, skyline, props, enforcer body
  SPIDER  = Vivicat "Spider Drone" (free, no redistribution of raw files) -> cyber-spider
  MECH    = Aralepixel "Mecha Sci-fi Robotic Pixel Art" Mech4 (free)      -> heavy mech trooper / juggernaut
Usage: python tools/pack-city.py WARPED_ASSETS_DIR SPIDER_PNG MECH_RED_PNG MECH_GREEN_PNG
Outputs: assets/sprites/enemies/enemies.{png,json}, assets/bg/city/city.{png,json}
Atlas JSON: anims[name] = {fps, loop, w, h, ax, ay, frames:[[x,y],...]}; (ax, ay) = anchor (feet-centre or centre) inside the w*h cell.
"""
import sys, os, glob, json, colorsys
from PIL import Image

W, SPIDER, MECH_R, MECH_G = sys.argv[1:5]
ROOT = os.path.join(os.path.dirname(__file__), '..')

def frames_dir(d): return [Image.open(f).convert('RGBA') for f in sorted(glob.glob(os.path.join(W, d, '*.png')), key=lambda p: int(''.join(c for c in os.path.basename(p) if c.isdigit()) or 0))]
def grid(path, cw, ch, row, n, col0=0):
    im = Image.open(path).convert('RGBA'); return [im.crop(((col0 + i) * cw, row * ch, (col0 + i + 1) * cw, (row + 1) * ch)) for i in range(n)]

def recolor_enforcer(im):
    """Warped City hero -> riot cop: yellow jacket -> navy armour, purple hair -> steel helmet, skin kept."""
    px = im.load(); out = im.copy(); po = out.load()
    for y in range(im.height):
        for x in range(im.width):
            r, g, b, a = px[x, y]
            if a == 0: continue
            h, s, v = colorsys.rgb_to_hsv(r / 255, g / 255, b / 255)
            if 0.07 < h < 0.18 and s > 0.35:            # yellow / orange jacket
                nr, ng, nb = colorsys.hsv_to_rgb(0.62, 0.5, 0.3 + v * 0.5)
            elif 0.70 < h < 0.95 and s > 0.25:          # purple hair / boots
                nr, ng, nb = colorsys.hsv_to_rgb(0.6, 0.15, 0.4 + v * 0.5)
            else: continue
            po[x, y] = (int(nr * 255), int(ng * 255), int(nb * 255), a)
    return out

def crop_union(frames):
    bbs = [f.getbbox() for f in frames if f.getbbox()]
    x0 = min(b[0] for b in bbs); y0 = min(b[1] for b in bbs); x1 = max(b[2] for b in bbs); y1 = max(b[3] for b in bbs)
    return [f.crop((x0, y0, x1, y1)) for f in frames], (x0, y0)

def pack(entries, out_png, out_json, maxw=1024):
    """entries: name -> (frames, fps, loop, anchor_mode['feet'|'center'|(ax,ay) in raw cell])."""
    cells = []; meta = {}
    for name, (frames, fps, loop, anchor) in entries.items():
        cf, (ox, oy) = crop_union(frames); w, h = cf[0].size
        if anchor == 'feet': ax, ay = w / 2, h
        elif anchor == 'center': ax, ay = w / 2, h / 2
        else: ax, ay = anchor[0] - ox, anchor[1] - oy
        meta[name] = {'fps': fps, 'loop': loop, 'w': w, 'h': h, 'ax': round(ax, 1), 'ay': round(ay, 1), 'frames': []}
        for f in cf: cells.append((name, f))
    cells.sort(key=lambda c: -c[1].height)
    x = y = rowh = 0; pos = []
    for name, f in cells:
        if x + f.width > maxw: x = 0; y += rowh + 1; rowh = 0
        pos.append((name, f, x, y)); x += f.width + 1; rowh = max(rowh, f.height)
    H = y + rowh; atlas = Image.new('RGBA', (maxw, H))
    order = {n: [] for n in meta}
    for name, f, x, y in pos: atlas.paste(f, (x, y)); order[name].append((x, y))
    # keep frame order as given (sorting by height is stable per anim since frames share a size)
    for n in meta: meta[n]['frames'] = [list(p) for p in order[n]]
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    atlas.save(out_png, optimize=True)
    json.dump({'image': os.path.basename(out_png), 'anims': meta}, open(out_json, 'w'), separators=(',', ':'))
    print(out_png, atlas.size, len(cells), 'frames')

S = 'SPRITES/'
enf = {k: [recolor_enforcer(f) for f in frames_dir(S + 'player/' + k)] for k in ['idle', 'walk', 'run', 'hurt', 'shoot']}
mr = grid(MECH_R, 70, 70, 0, 7)
mg = grid(MECH_G, 70, 70, 0, 8) + grid(MECH_G, 70, 70, 1, 1)
enemies = {
    'drone': (frames_dir(S + 'misc/drone'), 10, True, 'center'),
    'turret': (frames_dir(S + 'misc/turret'), 12, True, 'feet'),
    'boom': (frames_dir(S + 'misc/enemy-explosion'), 16, False, 'center'),
    'shot': (frames_dir(S + 'misc/shot'), 14, True, 'center'),
    'shothit': (frames_dir(S + 'misc/shot-hit'), 18, False, 'center'),
    'spider_attack': (grid(SPIDER, 96, 96, 0, 11), 16, False, (36, 95)),
    'spider_death': (grid(SPIDER, 96, 96, 1, 9), 14, False, (36, 95)),
    'spider_hurt': (grid(SPIDER, 96, 96, 2, 8), 20, False, (36, 95)),
    'spider_walk': (grid(SPIDER, 96, 96, 3, 10), 14, True, (36, 95)),
    'spider_idle': (grid(SPIDER, 96, 96, 4, 4), 6, True, (36, 95)),
    'mech_walk': (mr, 9, True, (35, 67)),
    'mechg_walk': (mg, 9, True, (35, 67)),
    'enf_idle': (enf['idle'], 6, True, (35, 67)),
    'enf_walk': (enf['walk'], 16, True, (35, 67)),
    'enf_run': (enf['run'], 16, True, (35, 67)),
    'enf_hurt': (enf['hurt'], 1, False, (35, 67)),
    'enf_shoot': (enf['shoot'], 1, False, (35, 67)),
}
pack(enemies, f'{ROOT}/assets/sprites/enemies/enemies.png', f'{ROOT}/assets/sprites/enemies/enemies.json')

E = 'ENVIRONMENT/'
one = lambda p: [Image.open(os.path.join(W, p)).convert('RGBA')]
city = {
    'skyline': (one(E + 'background/skyline-a.png'), 0, False, (0, 0)),
    'far': (one(E + 'background/buildings-bg.png'), 0, False, (0, 0)),
    'near': (one(E + 'background/near-buildings-bg.png'), 0, False, (0, 0)),
    'v_police': (one(S + 'vehicles/v-police.png'), 0, False, 'center'),
    'v_red': (one(S + 'vehicles/v-red.png'), 0, False, 'center'),
    'v_truck': (one(S + 'vehicles/v-truck.png'), 0, False, 'center'),
    'v_yellow': (one(S + 'vehicles/v-yellow.png'), 0, False, 'center'),
    'b_neon': (frames_dir(E + 'props/banner-neon'), 8, True, (0, 0)),
    'b_big': (frames_dir(E + 'props/banner-big'), 6, True, (0, 0)),
    'b_side': (frames_dir(E + 'props/banner-side'), 7, True, (0, 0)),
    'b_scroll': (frames_dir(E + 'props/banner-scroll'), 8, True, (0, 0)),
    'b_coke': (frames_dir(E + 'props/banner-coke'), 6, True, (0, 0)),
    'b_sushi': (frames_dir(E + 'props/banner-sushi'), 5, True, (0, 0)),
    'monitor': (frames_dir(E + 'props/monitorface'), 5, True, (0, 0)),
    'hotel': (one(E + 'props/hotel-sign.png'), 0, False, (0, 0)),
    'antenna': (one(E + 'props/antenna.png'), 0, False, (0, 0)),
}
pack(city, f'{ROOT}/assets/bg/city/city.png', f'{ROOT}/assets/bg/city/city.json', maxw=1024)
