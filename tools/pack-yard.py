#!/usr/bin/env python3
"""Pack ansimuz Industrial Night (CC0) parallax layers into assets/bg/yard/.

Usage: python tools/pack-yard.py [LAYERS_DIR]
"""
import sys, json, os
from pathlib import Path
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
SRC = Path(sys.argv[1] if len(sys.argv) > 1 else
           '/workspace/sprite-candidates/stage2/raw/06-industrial-parallax/layers')
OUT = ROOT / 'assets/bg/yard'
OUT.mkdir(parents=True, exist_ok=True)

# official files
LAYERS = [
    ('bg',   'skill-desc_0003_bg.png', 2),
    ('far',  'skill-desc_0002_far-buildings.png', 2),
    ('mid',  'skill-desc_0001_buildings.png', 2),
    ('fg',   'skill-desc_0000_foreground.png', 2),
]

entries = []
for name, fn, scale in LAYERS:
    im = Image.open(SRC / fn).convert('RGBA')
    im = im.resize((im.width * scale, im.height * scale), Image.NEAREST)
    entries.append((name, im))

# shelf-pack vertically (each layer is a full strip)
w = max(im.width for _, im in entries)
h = sum(im.height + 1 for _, im in entries)
atlas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
meta = {}
y = 0
for name, im in entries:
    atlas.paste(im, (0, y), im)
    meta[name] = dict(fps=0, loop=False, w=im.width, h=im.height, ax=0, ay=0, frames=[[0, y]])
    y += im.height + 1

atlas.save(OUT / 'yard.png', optimize=True)
json.dump({'image': 'yard.png', 'anims': meta}, open(OUT / 'yard.json', 'w'), separators=(',', ':'))
print('yard', atlas.size, (OUT / 'yard.png').stat().st_size, {k: (v['w'], v['h']) for k, v in meta.items()})
