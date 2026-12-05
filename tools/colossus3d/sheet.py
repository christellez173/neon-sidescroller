import sys, json, glob, os
from PIL import Image, ImageDraw
d, pct, out = sys.argv[1], float(sys.argv[2]), sys.argv[3]
an = json.load(open(os.path.join(d, 'anchors.json'))); fs = sorted(glob.glob(os.path.join(d, '[0-9]*.png')))
tiles = []
for i, f in enumerate(fs):
    im = Image.open(f).convert('RGBA'); bg = Image.new('RGBA', im.size, (40, 46, 54, 255)); bg.alpha_composite(im); dr = ImageDraw.Draw(bg)
    for k, c in (('feet', (0, 255, 0)), ('eye', (255, 0, 255)), ('core', (0, 200, 255))):
        x, y = an[i][k]; x *= pct; y *= pct; dr.ellipse((x - 4, y - 4, x + 4, y + 4), outline=c, width=2)
    fx, fy = an[i]['feet'][0] * pct, an[i]['feet'][1] * pct
    tiles.append(bg.crop((int(fx - 560 * pct), int(fy - 1010 * pct), int(fx + 560 * pct), int(fy + 40 * pct))).convert('RGB'))
s = Image.new('RGB', (sum(t.width for t in tiles), tiles[0].height), (40, 46, 54)); x = 0
for i, t in enumerate(tiles):
    s.paste(t, (x, 0)); ImageDraw.Draw(s).text((x + 4, 4), str(i), fill=(255, 255, 0)); x += t.width
s.save(out); print(out, s.size)
