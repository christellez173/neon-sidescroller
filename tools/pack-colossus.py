#!/usr/bin/env python3
"""Build the Scrap Colossus boss atlas from the original concept art.

The concept is pixelised to a 130x120 master, then rigged as layered parts
(head, torso, core, arms, legs, car, chain) and posed per animation so every
frame stays on-model. Output: assets/sprites/bosses/colossus.{png,json}

Usage: python tools/pack-colossus.py [CONCEPT_JPG]
"""
import sys, json, math, os
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageChops, ImageFilter

ROOT = Path(__file__).resolve().parents[1]
CONCEPT = Path(sys.argv[1] if len(sys.argv) > 1 else
               '/workspace/sprite-candidates/stage2/custom/scrap-colossus-concept.jpg')
OUT_DIR = ROOT / 'assets/sprites/bosses'
OUT_DIR.mkdir(parents=True, exist_ok=True)

MASTER_H = 120
# Part boxes on the 130x120 master (x0,y0,x1,y1) and pivot (px,py) in master space
PARTS = {
    'larm':  dict(box=(0, 28, 42, 102),  piv=(30, 44)),
    'rarm':  dict(box=(88, 22, 130, 88), piv=(96, 42)),
    'chain': dict(box=(108, 70, 130, 120), piv=(118, 74)),
    'head':  dict(box=(20, 6, 56, 46),   piv=(38, 40)),
    'car':   dict(box=(52, 0, 104, 28),  piv=(78, 24)),
    'lleg':  dict(box=(18, 70, 64, 120), piv=(42, 74)),
    'rleg':  dict(box=(60, 70, 104, 120),piv=(80, 74)),
    'torso': dict(box=(24, 18, 100, 82), piv=(62, 58)),  # includes core
}


_PAL = None
def palettize(im, colors=56):
    global _PAL
    a = im.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    rgb = im.convert('RGB')
    if _PAL is None:
        _PAL = rgb.quantize(colors=colors, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
        out = _PAL.convert('RGBA')
    else:
        out = rgb.quantize(palette=_PAL, dither=Image.Dither.NONE).convert('RGBA')
    out.putalpha(a)
    return out

def key_black(im, thr=20):
    im = im.convert('RGBA')
    px = im.load()
    w, h = im.size
    for y in range(h):
        for x in range(w):
            r, g, b, a = px[x, y]
            if r < thr and g < thr * 0.8 and b < thr * 1.1:
                px[x, y] = (0, 0, 0, 0)
    return im

def make_master(path):
    im = key_black(Image.open(path), 18)
    bb = im.getchannel('A').getbbox()
    crop = im.crop(bb)
    s = MASTER_H / crop.height
    sm = crop.resize((max(1, round(crop.width * s)), MASTER_H), Image.LANCZOS)
    sm = ImageEnhance.Contrast(sm).enhance(1.32)
    sm = ImageEnhance.Color(sm).enhance(1.18)
    sm = ImageEnhance.Sharpness(sm).enhance(1.8)
    # harden alpha
    a = sm.getchannel('A').point(lambda v: 255 if v > 48 else 0)
    sm.putalpha(a)
    # boost the furnace core (paint a soft orange glow into the chest)
    core = Image.new('RGBA', sm.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(core)
    cx, cy = 66, 54
    for r, col in ((16, (255, 90, 16, 40)), (11, (255, 140, 20, 70)), (7, (255, 200, 60, 110)), (4, (255, 240, 180, 160))):
        overlay = Image.new('RGBA', sm.size, (0, 0, 0, 0))
        ImageDraw.Draw(overlay).ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)
        core = Image.alpha_composite(core, overlay)
    # only apply glow on existing opaque pixels of the chest-ish region
    mask = Image.new('L', sm.size, 0)
    ImageDraw.Draw(mask).ellipse((cx - 18, cy - 16, cx + 18, cy + 18), fill=255)
    glow = Image.composite(core, Image.new('RGBA', sm.size, (0, 0, 0, 0)), mask)
    sm = Image.alpha_composite(sm, glow)
    # tiny eye glints
    d = ImageDraw.Draw(sm)
    d.point((36, 28), fill=(255, 180, 40, 255))
    d.point((37, 28), fill=(255, 220, 80, 255))
    d.point((42, 29), fill=(255, 160, 30, 255))
    return palettize(sm, 56)

def extract(master, name):
    info = PARTS[name]
    x0, y0, x1, y1 = info['box']
    part = master.crop((x0, y0, x1, y1))
    # punch a slightly soft mask so seams aren't a hard rectangle: keep only
    # pixels that were already opaque in the master (crop already does this).
    return part, (x0, y0), info['piv']

def rotate_about(im, origin_xy_in_im, angle_deg):
    """Rotate image around a point; return (rotated, new origin in rotated)."""
    px, py = origin_xy_in_im
    # expand canvas so rotation doesn't clip
    rad = math.hypot(max(px, im.width - px), max(py, im.height - py))
    pad = int(math.ceil(rad * 0.15) + 4)
    canv = Image.new('RGBA', (im.width + pad * 2, im.height + pad * 2), (0, 0, 0, 0))
    canv.paste(im, (pad, pad), im)
    px, py = px + pad, py + pad
    rot = canv.rotate(-angle_deg, resample=Image.BICUBIC, center=(px, py), expand=True)
    # find where the pivot went after expand
    # PIL expand grows equally; compute offset
    # Actually with expand=True, the center in the new image is not trivial.
    # Work around: mark the pivot, rotate, find the mark.
    mark = Image.new('L', canv.size, 0)
    ImageDraw.Draw(mark).point((int(px), int(py)), fill=255)
    # dilate mark 1px so it survives interpolation
    ImageDraw.Draw(mark).rectangle((int(px) - 1, int(py) - 1, int(px) + 1, int(py) + 1), fill=255)
    rmark = mark.rotate(-angle_deg, resample=Image.NEAREST, center=(px, py), expand=True)
    bb = rmark.getbbox()
    if not bb:
        return rot, (rot.width / 2, rot.height / 2)
    mx, my = (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2
    return rot, (mx, my)

def blit_part(dst, part, master_piv, dest_piv, angle=0, dy=0, dx=0, scale=1.0):
    """Place a part so its pivot lands on dest_piv, after optional rotate/offset."""
    if scale != 1.0:
        nw, nh = max(1, int(part.width * scale)), max(1, int(part.height * scale))
        # scale around pivot
        info_px = master_piv  # in part-local? we'll pass part-local pivot
    # part-local pivot
    # We pass master coords; caller should pass part-local pivot.
    im = part
    piv = list(master_piv)
    if scale != 1.0:
        nw, nh = max(1, int(round(part.width * scale))), max(1, int(round(part.height * scale)))
        # use bilinear for small scales; nearest for integer
        resample = Image.NEAREST if abs(scale - round(scale)) < 1e-6 else Image.BICUBIC
        im = part.resize((nw, nh), resample)
        piv = [master_piv[0] * scale, master_piv[1] * scale]
    if angle:
        im, piv = rotate_about(im, piv, angle)
        # rotate_about returns pivot in rotated image
    x = int(round(dest_piv[0] + dx - piv[0]))
    y = int(round(dest_piv[1] + dy - piv[1]))
    dst.alpha_composite(im, (x, y))

def outline(im, color=(18, 14, 16, 255)):
    a = im.getchannel('A')
    # ring = dilate minus original
    dil = a.filter(ImageFilter.MaxFilter(3))
    ring = ImageChops.subtract(dil, a)
    out = Image.new('RGBA', im.size, (0, 0, 0, 0))
    out.paste(color, mask=ring)
    out.alpha_composite(im)
    return out

def core_glow(dst, cx, cy, open_=False, pulse=0.0):
    """Add a furnace glow at (cx,cy). open_=True makes the phase-2 weak point obvious."""
    g = Image.new('RGBA', dst.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(g)
    k = 1.0 + 0.15 * pulse
    radii = [(22, (255, 70, 10, 28)), (14, (255, 120, 20, 60)), (8, (255, 200, 50, 120)), (4, (255, 245, 200, 200))]
    if open_:
        radii = [(28, (255, 50, 0, 40)), (20, (255, 90, 10, 70)), (13, (255, 150, 20, 110)), (8, (255, 210, 60, 170)), (4, (255, 250, 210, 230))]
    for r0, col in radii:
        r = int(r0 * k)
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=col)
    dst.alpha_composite(g)

def build_pose(master, pose):
    """pose keys: larm, rarm, head, car, lleg, rleg angles; body (dx,dy,lean); core_open; core_pulse; hide_car; car_off (dx,dy,ang); squash; scatter (death)."""
    W, H = master.size
    # extra margin for rotations
    pad = 24
    dst = Image.new('RGBA', (W + pad * 2, H + pad * 2), (0, 0, 0, 0))
    ox, oy = pad, pad
    lean = pose.get('lean', 0)
    bob = pose.get('bob', 0)
    squash = pose.get('squash', 1.0)  # vertical scale of whole body
    # helper to get part + local pivot
    cache = {}
    def part(name):
        if name not in cache:
            im, (x0, y0), piv = extract(master, name)
            cache[name] = (im, (piv[0] - x0, piv[1] - y0), (piv[0], piv[1]))
        return cache[name]
    # destination pivots in dst space = master pivot + (ox,oy) + body offset
    bdx, bdy = pose.get('body', (0, 0))
    bdy += bob

    def dest(name, extra=(0, 0)):
        _, _, mp = part(name)
        return (ox + mp[0] + bdx + extra[0], oy + mp[1] + bdy + extra[1])

    # draw order: legs, torso, core glow, head, car, arms, chain
    # legs
    li, lp, _ = part('lleg')
    ri, rp, _ = part('rleg')
    blit_part(dst, li, lp, dest('lleg'), angle=pose.get('lleg', 0) + lean * 0.3, dy=pose.get('llegy', 0), dx=pose.get('llegx', 0))
    blit_part(dst, ri, rp, dest('rleg'), angle=pose.get('rleg', 0) + lean * 0.3, dy=pose.get('rlegy', 0), dx=pose.get('rlegx', 0))
    # torso
    ti, tp, _ = part('torso')
    blit_part(dst, ti, tp, dest('torso'), angle=lean)
    # core
    cx, cy = dest('torso')
    # torso pivot is lower chest; core is a bit up-left of it in master (66,54) vs piv (62,58)
    core = (cx + 4, cy - 4)
    if pose.get('core', True):
        core_glow(dst, core[0], core[1], open_=pose.get('open', False), pulse=pose.get('pulse', 0))
    # head
    hi, hp, _ = part('head')
    blit_part(dst, hi, hp, dest('head', pose.get('headoff', (0, 0))), angle=pose.get('head', 0) + lean * 0.5)
    # car (on the shoulder, unless thrown)
    if not pose.get('hide_car'):
        ci, cp, _ = part('car')
        coff = pose.get('car_off', (0, 0))
        blit_part(dst, ci, cp, dest('car', coff), angle=pose.get('car', 0) + lean * 0.4)
    # left arm
    lai, lap, _ = part('larm')
    blit_part(dst, lai, lap, dest('larm'), angle=pose.get('larm', 0) + lean * 0.4, dx=pose.get('larmx', 0), dy=pose.get('larmy', 0))
    # right arm
    rai, rap, _ = part('rarm')
    blit_part(dst, rai, rap, dest('rarm'), angle=pose.get('rarm', 0) + lean * 0.4, dx=pose.get('rarmx', 0), dy=pose.get('rarmy', 0))
    # chain (hangs from right wrist; swings extra)
    chi, chp, _ = part('chain')
    blit_part(dst, chi, chp, dest('chain', pose.get('chainoff', (0, 0))), angle=pose.get('chain', 0) + pose.get('rarm', 0) * 0.6)
    # optional thrown car blit elsewhere
    if pose.get('throw_car'):
        ci, cp, _ = part('car')
        tx, ty, ta = pose['throw_car']
        blit_part(dst, ci, cp, (ox + 78 + tx, oy + 24 + ty), angle=ta)
    # death scatter: a few scrap rects
    if pose.get('scrap'):
        d = ImageDraw.Draw(dst)
        for sx, sy, sw, sh, col in pose['scrap']:
            d.rectangle((ox + sx, oy + sy, ox + sx + sw, oy + sy + sh), fill=col)
    if squash != 1.0:
        nw, nh = dst.width, max(1, int(dst.height * squash))
        scaled = dst.resize((nw, nh), Image.BICUBIC)
        canv = Image.new('RGBA', dst.size, (0, 0, 0, 0))
        canv.paste(scaled, (0, dst.height - nh), scaled)
        dst = canv
    dst = outline(dst)
    # harden alpha so padded canvas trims cleanly
    a = dst.getchannel('A').point(lambda v: 255 if v > 40 else 0)
    dst.putalpha(a)
    return palettize(dst, 64)

# -------------------- animation recipes --------------------

def leap_poses(open_=False):
    # crouch (wind-up) -> launch -> airborne spread -> tuck -> land squash -> recover
    keys = [
        dict(lean=-2, bob=0),
        dict(lean=4, bob=3, squash=0.9, larm=14, rarm=-14, lleg=8, rleg=-8, head=4),
        dict(lean=8, bob=5, squash=0.82, larm=22, rarm=-22, lleg=12, rleg=-12, head=6),   # deep crouch
        dict(lean=-6, bob=-4, larm=-30, rarm=30, lleg=-6, rleg=6, head=-6),               # launch
        dict(lean=-10, bob=-6, larm=-48, rarm=48, lleg=-14, rleg=10, head=-8),            # airborne, arms spread
        dict(lean=6, bob=-2, larm=-20, rarm=20, lleg=10, rleg=-6, head=4),                # tuck, falling
        dict(lean=14, bob=6, squash=0.84, larm=30, rarm=-26, head=10),                    # land
        dict(lean=4, bob=1, squash=0.95, larm=8, rarm=-6),
    ]
    for k in keys:
        k['open'] = open_; k['pulse'] = 0.6 if not open_ else 1.1
    return keys

def pound_poses(open_=False):
    # both arms rise overhead, hold, double-fist ground pound, head looks up (calls scrap from above)
    keys = [
        dict(larm=-10, rarm=10),
        dict(larm=-40, rarm=42, lean=-6, bob=-2, head=-8),
        dict(larm=-70, rarm=72, lean=-10, bob=-4, head=-14),
        dict(larm=-80, rarm=82, lean=-12, bob=-4, head=-16),   # hold overhead
        dict(larm=20, rarm=-18, lean=12, bob=5, squash=0.9, head=6),  # pound
        dict(larm=26, rarm=-22, lean=14, bob=6, squash=0.88, head=8),
        dict(larm=10, rarm=-8, lean=5, bob=2),
        dict(larm=0, rarm=0, lean=0),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def whip_poses(open_=False):
    # chain-whip combo: wind back, whip 1, recoil, long delayed re-wind (feint-ish pause), whip 2 big, recover
    keys = [
        dict(rarm=-14, chain=-16, lean=-2),
        dict(rarm=-36, chain=-40, lean=-6, head=-4),
        dict(rarm=30, chain=40, lean=6),                      # whip 1
        dict(rarm=46, chain=60, lean=8, larm=-6),
        dict(rarm=10, chain=20, lean=2),                      # recoil
        dict(rarm=-44, chain=-56, lean=-8, head=-6),           # delayed re-wind
        dict(rarm=-56, chain=-70, lean=-10, head=-8),          # hold (delay)
        dict(rarm=40, chain=60, lean=8),                      # whip 2
        dict(rarm=70, chain=95, lean=12, larm=-10, head=6),
        dict(rarm=20, chain=24, lean=3),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def magnet_poses(open_=False):
    # magnet arm (left/claw side) raises and points forward, pulsing; body leans back as it pulls
    keys = [
        dict(larm=-6),
        dict(larm=-30, larmx=-6, lean=-4, head=-2),
        dict(larm=-60, larmx=-12, lean=-8, head=-4, pulse=0.8),
        dict(larm=-80, larmx=-18, lean=-10, head=-6, pulse=1.2),   # arm level, pointing at player
        dict(larm=-78, larmx=-20, lean=-12, pulse=1.5),
        dict(larm=-76, larmx=-18, lean=-10, pulse=1.2),
        dict(larm=-40, larmx=-8, lean=-4, pulse=0.6),
        dict(larm=0, lean=0),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def grind_poses(open_=False):
    # conveyor-tread grind: hunched low, leaning hard forward, legs churning
    out = []
    for i in range(8):
        t = i / 8 * math.tau
        s = math.sin(t)
        k = 0 if i < 2 else 1   # first frames: hunch down
        out.append(dict(open=open_, lean=6 + 12 * (i / 7), bob=3 + abs(s) * 1.5, squash=0.94,
                        lleg=s * 16, rleg=-s * 16, llegy=max(0, -s) * 3, rlegy=max(0, s) * 3,
                        larm=18 + s * 6, rarm=-16 - s * 6, head=8, pulse=0.7))
    return out

def burst_poses(open_=True):
    # overheated core burst: arms spread wide, chest thrust out, core overcharges, then blast
    keys = [
        dict(larm=-10, rarm=10, lean=-2, pulse=0.6),
        dict(larm=-30, rarm=30, lean=-6, bob=-2, pulse=1.0),
        dict(larm=-50, rarm=50, lean=-10, bob=-3, head=-8, pulse=1.5),
        dict(larm=-60, rarm=60, lean=-12, bob=-4, head=-10, pulse=2.0),  # hold, core white-hot
        dict(larm=-66, rarm=66, lean=4, bob=2, squash=1.04, pulse=2.6),  # blast
        dict(larm=-40, rarm=40, lean=2, pulse=1.6),
        dict(larm=-16, rarm=16, pulse=0.8),
        dict(larm=0, rarm=0, pulse=0.5),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def summon_poses(open_=True):
    # arms raised to the sky, head back, core flares; scrap drones peel off
    keys = [
        dict(larm=-10, rarm=10),
        dict(larm=-40, rarm=40, lean=-4, head=-6),
        dict(larm=-75, rarm=75, lean=-8, bob=-2, head=-12, pulse=1.0),
        dict(larm=-90, rarm=90, lean=-10, bob=-3, head=-14, pulse=1.4),
        dict(larm=-88, rarm=88, lean=-10, bob=-3, head=-14, pulse=1.6),
        dict(larm=-60, rarm=60, lean=-6, head=-8, pulse=1.0),
        dict(larm=-20, rarm=20, lean=-2),
        dict(),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def gthrow_poses(open_=True):
    # grab-and-throw: magnet arm reaches (gold tell), clenches, lifts overhead, hurls forward
    keys = [
        dict(larm=-4),
        dict(larm=-20, larmx=-8, lean=-4),
        dict(larm=-10, larmx=-22, lean=2, head=2),               # reach forward
        dict(larm=0, larmx=-26, lean=4),                          # clench
        dict(larm=-60, larmx=-10, lean=-8, bob=-3, head=-8),      # lift
        dict(larm=-90, larmx=-4, lean=-12, bob=-4, head=-10),     # overhead
        dict(larm=-20, larmx=-20, lean=12, bob=2, head=8),        # hurl
        dict(larm=10, larmx=-10, lean=6),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def meltdown_poses():
    # phase-3 transformation: shudder, rear up roaring, core goes white-hot
    out = []
    for i in range(8):
        t = i / 7
        out.append(dict(open=True, pulse=1.0 + t * 2.2, lean=-10 * t + math.sin(i * 3.1) * 3, bob=-3 * t + math.sin(i * 2.7) * 2,
                        head=-14 * t, larm=-40 * t, rarm=40 * t, car=-10 * t))
    return out

def lerp(a, b, t):
    return a + (b - a) * t

def idle_poses(n=8, open_=False):
    out = []
    for i in range(n):
        t = i / n * math.tau
        out.append(dict(open=open_, pulse=math.sin(t), bob=math.sin(t) * 1.2,
                        rarm=math.sin(t) * 4, larm=math.sin(t + 0.6) * 3,
                        chain=math.sin(t * 1.3) * 8, head=math.sin(t * 0.5) * 2,
                        car=math.sin(t) * 1.5))
    return out

def walk_poses(n=8, open_=False):
    out = []
    for i in range(n):
        t = i / n * math.tau
        s = math.sin(t)
        c = math.cos(t)
        out.append(dict(open=open_, pulse=0.3, bob=abs(s) * 2, lean=s * 3,
                        lleg=s * 10, rleg=-s * 10,
                        llegy=max(0, -c) * 3, rlegy=max(0, c) * 3,
                        larm=-s * 12, rarm=s * 12, chain=s * 14, head=s * 2))
    return out

def slam_poses(open_=False):
    # 0-2 wind-up (arms up, lean back), 3 hold, 4-5 strike, 6-7 recover
    keys = [
        dict(larm=-8, rarm=8, lean=-2, bob=0),
        dict(larm=-28, rarm=30, lean=-8, bob=-2, head=-6),
        dict(larm=-50, rarm=52, lean=-12, bob=-3, head=-8, car=-8),
        dict(larm=-58, rarm=60, lean=-14, bob=-3, head=-8),          # hold
        dict(larm=28, rarm=-22, lean=14, bob=6, squash=0.92, head=8),  # slam
        dict(larm=18, rarm=-14, lean=8, bob=4, squash=0.96, head=4),
        dict(larm=6, rarm=-4, lean=3, bob=1),
        dict(larm=0, rarm=0, lean=0, bob=0),
    ]
    for k in keys:
        k['open'] = open_; k['pulse'] = 0.5 if not open_ else 1.0
    return keys

def sweep_poses(open_=False):
    # wind-up pull back, wide chain arc, recover
    keys = [
        dict(rarm=-10, chain=-8, lean=-2, larm=4),
        dict(rarm=-28, chain=-20, lean=-6, larm=8, head=-4),
        dict(rarm=-40, chain=-30, lean=-8, larm=10),
        dict(rarm=10, chain=20, lean=4, larm=-6),
        dict(rarm=50, chain=55, lean=10, larm=-12, head=4),
        dict(rarm=62, chain=70, lean=8, larm=-10),
        dict(rarm=30, chain=28, lean=3, larm=-4),
        dict(rarm=8, chain=6, lean=0),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def grab_poses(open_=False):
    # magnet arm reaches forward (positive rarm swings the claw toward the player if facing left...
    # sprite faces slightly left-of-front; we treat "forward" as left, which is a negative-x reach.
    # We'll rotate the right (magnet) arm down-forward.)
    keys = [
        dict(rarm=-6, rarmx=0, lean=-2),
        dict(rarm=-16, rarmx=4, lean=-4, head=-3),
        dict(rarm=-8, rarmx=8, lean=-2),
        dict(rarm=6, rarmx=14, lean=4, larm=-8),   # arm extends
        dict(rarm=10, rarmx=20, lean=6, larm=-10, head=2),
        dict(rarm=8, rarmx=16, lean=4, larm=-6),
        dict(rarm=4, rarmx=8, lean=2),
        dict(rarm=0, rarmx=0, lean=0),
    ]
    for k in keys:
        k['open'] = open_; k['pulse'] = 0.8
    return keys

def throw_poses(open_=False):
    keys = [
        dict(car=-6, car_off=(0, -2), rarm=-8, lean=-2),
        dict(car=-20, car_off=(2, -10), rarm=-20, lean=-6, head=-4),
        dict(car=-40, car_off=(0, -20), rarm=-28, lean=-8),          # held high
        dict(car=10, car_off=(-8, -16), rarm=8, lean=4),
        dict(hide_car=True, throw_car=(-30, -8, 40), rarm=24, lean=8, larm=-8),
        dict(hide_car=True, throw_car=(-55, 10, 80), rarm=18, lean=4),
        dict(hide_car=True, throw_car=(-80, 40, 120), rarm=8, lean=2),
        dict(hide_car=True, rarm=0, lean=0),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def charge_poses(open_=False):
    keys = [
        dict(lean=-8, bob=-1, larm=-6, rarm=6),
        dict(lean=6, bob=1, larm=8, rarm=-8, lleg=6, rleg=-6),
        dict(lean=14, bob=2, larm=12, rarm=-12, lleg=-8, rleg=8, head=4),
        dict(lean=16, bob=2, larm=10, rarm=-10, lleg=8, rleg=-8),
        dict(lean=12, bob=1, larm=6, rarm=-6, lleg=-6, rleg=6),
        dict(lean=4, bob=0, larm=2, rarm=-2),
    ]
    for k in keys:
        k['open'] = open_; k['pulse'] = 0.6
    return keys

def hurt_poses(open_=False):
    keys = [
        dict(lean=-10, bob=-2, head=-8, larm=-12, rarm=12, pulse=0),
        dict(lean=-6, bob=-1, head=-4, larm=-6, rarm=6),
        dict(lean=-2, bob=0),
    ]
    for k in keys:
        k['open'] = open_
    return keys

def transform_poses():
    # chest opens over 8 frames, lean back, shake
    out = []
    for i in range(8):
        t = i / 7
        out.append(dict(open=t > 0.35, pulse=t * 2, lean=-6 * t, bob=math.sin(i * 2.2) * 2,
                        head=-8 * t, larm=-10 * t, rarm=10 * t, car=-6 * t))
    return out

def breath_poses():
    # lean in, core flare, hold, recover
    keys = [
        dict(open=True, pulse=0.6, lean=-4, bob=-1),
        dict(open=True, pulse=1.0, lean=-8, bob=-2, head=-4),
        dict(open=True, pulse=1.4, lean=8, bob=2, head=4, larm=-8, rarm=8),
        dict(open=True, pulse=1.6, lean=12, bob=3, head=6, larm=-12, rarm=12),
        dict(open=True, pulse=1.4, lean=10, bob=2),
        dict(open=True, pulse=0.8, lean=4, bob=1),
        dict(open=True, pulse=0.5, lean=1),
        dict(open=True, pulse=0.4, lean=0),
    ]
    return keys

def rain_poses():
    keys = [
        dict(open=True, larm=-20, rarm=20, lean=-4, pulse=0.6),
        dict(open=True, larm=-40, rarm=42, lean=-8, pulse=0.9, head=-4),
        dict(open=True, larm=-50, rarm=52, lean=-10, pulse=1.2),
        dict(open=True, larm=-48, rarm=50, lean=-8, pulse=1.0),
        dict(open=True, larm=-20, rarm=20, lean=-2, pulse=0.6),
        dict(open=True, larm=0, rarm=0, lean=0, pulse=0.4),
    ]
    return keys

def death_poses():
    scraps_base = [
        (30, 90, 10, 6, (60, 48, 40, 255)), (70, 95, 8, 5, (80, 60, 45, 255)),
        (50, 100, 12, 5, (40, 36, 32, 255)), (90, 88, 7, 7, (70, 50, 30, 255)),
        (20, 100, 9, 4, (55, 44, 36, 255)),
    ]
    out = []
    for i in range(10):
        t = i / 9
        scraps = []
        for (x, y, w, h, col) in scraps_base:
            scraps.append((x + (i % 3 - 1) * t * 4, y + t * (20 + (x % 7)), w, h, col))
        out.append(dict(
            open=True, pulse=max(0, 1 - t * 1.4), lean=8 * t, bob=4 * t,
            squash=1 - 0.45 * t, head=12 * t, larm=20 * t, rarm=-18 * t,
            hide_car=(t > 0.3), scrap=scraps if t > 0.2 else None,
            car_off=(-10 * t, 30 * t) if t > 0.3 else (0, 0),
        ))
    return out

def pack(entries, maxw=2048):
    """entries: name -> (frames, fps, loop, ax, ay) where ax,ay are feet-centre in the untrimmed frame."""
    cells, meta = [], {}
    for name, (frames, fps, loop) in entries.items():
        # union bbox
        bbs = [f.getchannel('A').getbbox() for f in frames]
        bbs = [b for b in bbs if b]
        x0 = min(b[0] for b in bbs); y0 = min(b[1] for b in bbs)
        x1 = max(b[2] for b in bbs); y1 = max(b[3] for b in bbs)
        cf = [f.crop((x0, y0, x1, y1)) for f in frames]
        w, h = cf[0].size
        # feet centre: the master's feet are at y=MASTER_H, x=W/2 in the padded canvas
        # We'll stamp a consistent feet anchor: pad was 36, master 130x120, feet at (36+65, 36+120)
        # After crop, ax = feet_x - x0, ay = feet_y - y0
        feet_x, feet_y = 24 + 65, 24 + 120
        ax, ay = feet_x - x0, feet_y - y0
        meta[name] = dict(fps=fps, loop=loop, w=w, h=h, ax=round(ax, 1), ay=round(ay, 1), frames=[])
        for f in cf:
            cells.append((name, f))
    # shelf pack
    x = y = rowh = 0
    pos = {n: [] for n in meta}
    place = []
    for name, f in cells:
        if x + f.width + 1 > maxw:
            x = 0; y += rowh + 1; rowh = 0
        place.append((f, x, y)); pos[name].append((x, y))
        x += f.width + 1; rowh = max(rowh, f.height)
    atlas = Image.new('RGBA', (maxw, y + rowh), (0, 0, 0, 0))
    for f, px, py in place:
        atlas.paste(f, (px, py), f)
    for n in meta:
        meta[n]['frames'] = [list(p) for p in pos[n]]
    return atlas, meta

def render_set(master, poses):
    return [build_pose(master, p) for p in poses]

def main():
    print('concept', CONCEPT)
    master = make_master(CONCEPT)
    master.save('/tmp/colo-master.png')
    print('master', master.size)

    entries = {}
    def add(name, poses, fps, loop):
        frames = render_set(master, poses)
        entries[name] = (frames, fps, loop)
        print(name, len(frames), frames[0].size)

    add('sc_idle', idle_poses(8, False), 6, True)
    add('sc_walk', walk_poses(8, False), 8, True)
    add('sc_slam', slam_poses(False), 10, False)
    add('sc_sweep', sweep_poses(False), 10, False)
    add('sc_grab', grab_poses(False), 10, False)
    add('sc_throw', throw_poses(False), 10, False)
    add('sc_charge', charge_poses(False), 10, False)
    add('sc_hurt', hurt_poses(False), 8, False)
    add('sc_transform', transform_poses(), 10, False)
    add('sc_death', death_poses(), 8, False)
    # phase 2 (open core)
    add('sc2_idle', idle_poses(8, True), 7, True)
    add('sc2_walk', walk_poses(8, True), 9, True)
    add('sc2_slam', slam_poses(True), 11, False)
    add('sc2_sweep', sweep_poses(True), 11, False)
    add('sc2_grab', grab_poses(True), 11, False)
    add('sc2_throw', throw_poses(True), 11, False)
    add('sc2_charge', charge_poses(True), 11, False)
    add('sc2_hurt', hurt_poses(True), 8, False)
    add('sc2_breath', breath_poses(), 10, False)
    add('sc2_rain', rain_poses(), 8, False)
    add('sc2_death', death_poses(), 8, False)
    # new moves (v0.6.1): closed core (phase 1) + open core (phase 2/3)
    for pre, op in (('sc_', False), ('sc2_', True)):
        add(pre + 'leap', leap_poses(op), 10, False)
        add(pre + 'pound', pound_poses(op), 10, False)
        add(pre + 'whip', whip_poses(op), 11, False)
        add(pre + 'magnet', magnet_poses(op), 10, False)
        add(pre + 'grind', grind_poses(op), 12, True)
        add(pre + 'burst', burst_poses(op), 10, False)
        add(pre + 'summon', summon_poses(op), 9, False)
        add(pre + 'gthrow', gthrow_poses(op), 10, False)
    add('sc2_meltdown', meltdown_poses(), 8, False)

    atlas, meta = pack(entries)
    # lossless palette PNG (56 colours + 1 transparent index): ~4x smaller than RGBA
    rgba = atlas.convert('RGBA')
    q = rgba.convert('RGB').quantize(colors=64, method=Image.Quantize.MEDIANCUT, dither=Image.Dither.NONE)
    pal = q.getpalette()[:64 * 3]
    ncol = max(q.tobytes()) + 1
    data = bytearray(q.tobytes())
    for i, al in enumerate(rgba.getchannel('A').tobytes()):
        if al == 0:
            data[i] = ncol
    qp = Image.frombytes('P', rgba.size, bytes(data)); qp.putpalette(pal + [0, 0, 0])
    qp.save(OUT_DIR / 'colossus.png', optimize=True, transparency=ncol)
    meta['sc_run'] = meta['sc_walk']
    for pre in ('sc2_', 'sc3_'):
        meta[pre + 'run'] = meta['sc2_walk']
        meta[pre + 'transform'] = meta['sc_transform']
    for k in list(meta):   # phase 3 (MELTDOWN) reuses the open-core phase-2 frames
        if k.startswith('sc2_'):
            meta['sc3_' + k[4:]] = meta[k]
    json.dump({'image': 'colossus.png', 'anims': meta, 'scale': 1.7},
              open(OUT_DIR / 'colossus.json', 'w'), separators=(',', ':'))
    print('atlas', atlas.size, 'anims', len(meta), 'bytes', (OUT_DIR / 'colossus.png').stat().st_size)
    # contact of first frame of each
    names = list(entries)
    cols = 7
    rows = (len(names) + cols - 1) // cols
    cell = 160
    sheet = Image.new('RGBA', (cols * cell, rows * cell), (16, 14, 22, 255))
    d = ImageDraw.Draw(sheet)
    for i, n in enumerate(names):
        fr = entries[n][0][min(2, len(entries[n][0]) - 1) if 'idle' not in n else 0]
        bb = fr.getchannel('A').getbbox()
        if bb:
            fr = fr.crop(bb)
        s = min((cell - 16) / fr.width, (cell - 24) / fr.height)
        r = fr.resize((int(fr.width * s), int(fr.height * s)), Image.NEAREST)
        x = (i % cols) * cell + (cell - r.width) // 2
        y = (i // cols) * cell + (cell - r.height) // 2 + 8
        sheet.alpha_composite(r, (x, y))
        d.text(((i % cols) * cell + 4, (i // cols) * cell + 2), n, fill=(255, 210, 90, 255))
    sheet.save('/tmp/colo-anims.png')
    print('contact /tmp/colo-anims.png')

if __name__ == '__main__':
    main()
