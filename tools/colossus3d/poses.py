"""Per-frame poses for every Scrap Colossus atlas animation (v0.6.5).
Each anim returns exactly as many frames as the game's move scripts index (frame roles match js/soulsboss.js:
e.g. slam 0-3 wind-up, 4-5 strike, 6-7 recovery), so DING cues / hit frames keep lining up.
Bone-local Euler offsets in degrees, applied on top of a baked ATLAS-09 clip ('src') or the rest pose.
ATLAS-09 FK axes: arm/leg -X = swing forward, +X = back; L arm -Z / R arm +Z = out to the side;
chest/head +X = bend forward/nod, +Y twist = near (L) shoulder back / far (R) shoulder forward; shin +X = knee bend;
forearm -X = elbow bend.  '@root' = (0, up, forward) metres (model is ~18 m tall)."""
import math
HUNCH = {'chest': (11, 0, 0), 'head': (-7, 0, 0), 'upper_arm.L': (0, 0, -7), 'upper_arm.R': (0, 0, 7),
         'thigh.L': (-7, 0, -5), 'thigh.R': (-7, 0, 5), 'shin.L': (13, 0, 0), 'shin.R': (13, 0, 0), 'foot.L': (-6, 0, 0), 'foot.R': (-6, 0, 0),
         '@root': (0, -0.45, 0)}
def _add(a, b, k=1.0):
    out = dict(a)
    for n, v in b.items():
        cur = out.get(n, (0, 0, 0)); out[n] = tuple(cur[i] + v[i] * k for i in range(3))
    return out
def offsets(spec):
    o = dict(HUNCH) if spec.get('hunch', True) else {}
    for p, k in spec.get('mix', []): o = _add(o, p, k)
    return o
def F(*mix, src=None, E=1.0, **kw):
    """F((poseA, wA), (poseB, wB), ...)"""
    d = {'src': src, 'mix': [m for m in mix if m], 'E': E}; d.update(kw); return d
def L(p, q, t): return [(p, 1 - t), (q, t)]
def FL(p, q, t, **kw): return F(*L(p, q, t), **kw)
N = {}
def sym(ua=None, fa=None, hand=None, th=None, sh=None, ft=None, **extra):
    """symmetric limb helper: ua=(x, out) -> L z=-out, R z=+out"""
    d = {}
    if ua:
        o = -ua[1] if ua[0] < -95 else ua[1]   # the 'out' axis flips once the arm is raised past horizontal
        d['upper_arm.L'] = (ua[0], 0, -o); d['upper_arm.R'] = (ua[0], 0, o)
    if fa is not None: d['forearm.L'] = (fa, 0, 0); d['forearm.R'] = (fa, 0, 0)
    if hand is not None: d['hand.L'] = (hand, 0, 0); d['hand.R'] = (hand, 0, 0)
    if th: d['thigh.L'] = (th[0], 0, -th[1]); d['thigh.R'] = (th[0], 0, th[1])
    if sh is not None: d['shin.L'] = (sh, 0, 0); d['shin.R'] = (sh, 0, 0)
    if ft is not None: d['foot.L'] = (ft, 0, 0); d['foot.R'] = (ft, 0, 0)
    for k, v in extra.items(): d[k.replace('_', '.') if k not in ('chest', 'head', 'pelvis') else k] = v
    return d
def M(*ds):
    o = {}
    for d in ds: o = _add(o, d)
    return o
CROUCH = sym(th=(-30, 3), sh=48, ft=-18, **{'@root': (0, -1.6, 0.3)})
DEEP = sym(th=(-55, 6), sh=90, ft=-35, **{'@root': (0, -3.3, 0.4)})

# ---------------------------------------------------------------- key poses
UP = M(sym(ua=(-136, 30), fa=-38), {'chest': (-14, 0, 0), 'head': (-14, 0, 0), '@root': (0, 0.25, 0)})
SLAM = M(sym(ua=(-38, -4), fa=-8, hand=-10), {'chest': (36, 0, 0), 'head': (-22, 0, 0)}, CROUCH)
POUND_UP = M(sym(ua=(-148, 10), fa=-62), {'chest': (-18, 0, 0), 'head': (-10, 0, 0)})
POUND = M(sym(ua=(-30, -8), fa=-12, hand=-12), {'chest': (44, 0, 0), 'head': (-28, 0, 0),
          'thigh.L': (-80, 0, -6), 'shin.L': (88, 0, 0), 'foot.L': (-10, 0, 0), 'thigh.R': (12, 0, 6), 'shin.R': (100, 0, 0), 'foot.R': (-30, 0, 0), '@root': (0, -3.6, 0.6)})
SW_WIND = M({'chest': (4, 34, 0), 'upper_arm.L': (25, 0, -72), 'forearm.L': (-35, 0, 0), 'upper_arm.R': (-25, 0, 10), 'head': (0, -14, 0)}, CROUCH)
SW_HIT = M({'chest': (14, -42, 0), 'upper_arm.L': (-88, 0, -12), 'forearm.L': (-6, 0, 0), 'upper_arm.R': (20, 0, 18), 'head': (0, 16, 0)},
           sym(th=(-20, 4), sh=30, **{'@root': (0, -1.0, 0.8)}))
GR_WIND = M(sym(ua=(28, 18), fa=-48), {'chest': (-4, 0, 0)}, CROUCH)
GR_REACH = M(sym(ua=(-86, -6), fa=-4, hand=8), {'chest': (26, 0, 0), 'head': (-16, 0, 0), 'thigh.L': (-38, 0, -4), 'shin.L': (26, 0, 0),
             'thigh.R': (18, 0, 5), 'shin.R': (22, 0, 0), '@root': (0, -0.9, 1.6)})
GR_CLOSE = M(GR_REACH, sym(fa=-26, hand=-30))
TH_LIFT = M(sym(ua=(-144, 22), fa=-72), {'chest': (-20, 0, 0), 'head': (-16, 0, 0)}, sym(th=(-6, 3), sh=10))
TH_REL = M(sym(ua=(-108, 2), fa=-18), {'chest': (8, 0, 0), 'head': (-8, 0, 0)})
TH_FOL = M(sym(ua=(-42, -6), fa=-6), {'chest': (34, 0, 0), 'head': (-20, 0, 0)}, CROUCH)
RUN_LEAN = {'chest': (12, 0, 0), 'head': (-8, 0, 0), '@root': (0, -0.3, 0.4)}
CH_SET = M({'chest': (30, -22, 0), 'upper_arm.R': (-30, 0, 8), 'upper_arm.L': (36, 0, -10), 'forearm.L': (-40, 0, 0), 'head': (-24, 0, 0)}, CROUCH)
CH_RUN = M({'chest': (28, -26, 0), 'upper_arm.R': (-40, 0, 6), 'upper_arm.L': (40, 0, -12), 'forearm.L': (-50, 0, 0), 'head': (-24, 0, 0)})
BR_BACK = M(sym(ua=(18, 40), fa=-30), {'chest': (-24, 0, 0), 'head': (-30, 0, 0), '@root': (0, 0.1, -0.4)})
BR_FIRE = M(sym(ua=(30, 30), fa=-25), {'chest': (30, 0, 0), 'head': (-4, 0, 0)}, CROUCH)
RA_AIM = M({'upper_arm.R': (-150, 0, -30), 'forearm.R': (-6, 0, 0), 'upper_arm.L': (-30, 0, -24), 'chest': (-22, 12, 0), 'head': (-26, 0, 0)}, sym(th=(-10, 6), sh=18))
RA_FIRE = M(RA_AIM, {'upper_arm.R': (12, 0, 0), 'chest': (6, 0, 0), '@root': (0, -0.4, -0.3)})
LP_TAKE = M(sym(ua=(-134, 26), fa=-20, th=(6, 2), sh=8, ft=10), {'chest': (-8, 0, 0), '@root': (0, 0.6, 0)})
LP_TUCK = M(sym(ua=(-112, 30), fa=-50, th=(-78, 8), sh=104, ft=-20), {'chest': (18, 0, 0), '@root': (0, 1.2, 0)})
LP_LAND = M(DEEP, sym(ua=(-40, 6), fa=-10), {'chest': (40, 0, 0), 'head': (-26, 0, 0)})
MG_AIM = M({'upper_arm.L': (-96, 0, -4), 'forearm.L': (4, 0, 0), 'hand.L': (-22, 0, 0), 'chest': (10, -24, 0), 'upper_arm.R': (24, 0, 16), 'head': (0, 12, 0)},
           sym(th=(-18, 8), sh=24, **{'@root': (0, -0.6, -0.2)}))
GRIND = M(DEEP, sym(ua=(-58, -6), fa=-34, hand=-20), {'chest': (48, 0, 0), 'head': (-30, 0, 0)}, {'@root': (0, 0.9, 0.8)})
BU_CURL = M({'upper_arm.L': (-72, 0, 38), 'upper_arm.R': (-72, 0, -38), 'forearm.L': (-78, 0, 0), 'forearm.R': (-78, 0, 0), 'chest': (32, 0, 0), 'head': (8, 0, 0)}, CROUCH)
BU_BLAST = M(sym(ua=(-36, 96), fa=-6), {'chest': (-26, 0, 0), 'head': (-28, 0, 0), '@root': (0, 0.3, -0.3)}, sym(th=(-4, 9), sh=8))
SU_UP = M(sym(ua=(-138, 52), fa=-12), {'chest': (-22, 0, 0), 'head': (-32, 0, 0)})
GT_LIFT = M({'upper_arm.L': (-148, 0, 26), 'forearm.L': (-34, 0, 0), 'hand.L': (-30, 0, 0), 'upper_arm.R': (-20, 0, 22), 'chest': (-16, 10, 0), 'head': (-20, 0, 0)})
GT_HURL = M({'upper_arm.L': (-52, 0, -10), 'forearm.L': (-4, 0, 0), 'hand.L': (6, 0, 0), 'upper_arm.R': (30, 0, 22), 'chest': (32, -34, 0), 'head': (-16, 14, 0)}, CROUCH)
WH_WIND = M({'upper_arm.L': (-138, 0, 40), 'forearm.L': (-64, 0, 0), 'chest': (-8, 30, 0), 'upper_arm.R': (-30, 0, 18), 'head': (0, -10, 0)}, sym(th=(-14, 6), sh=20))
WH_LASH = M({'upper_arm.L': (-72, 0, -10), 'forearm.L': (-2, 0, 0), 'hand.L': (14, 0, 0), 'chest': (20, -34, 0), 'upper_arm.R': (12, 0, 18), 'head': (-10, 16, 0)}, CROUCH)
WH_FOL = M(WH_LASH, {'upper_arm.L': (36, 0, 20), 'chest': (6, -10, 0)})
WH_WIND2 = M({'upper_arm.L': (-152, 0, 50), 'forearm.L': (-74, 0, 0), 'chest': (-18, 40, 0), 'upper_arm.R': (-50, 0, 22), 'head': (-10, -14, 0)}, sym(th=(-18, 8), sh=26))
WH_LASH2 = M({'upper_arm.L': (-64, 0, -6), 'forearm.L': (0, 0, 0), 'hand.L': (18, 0, 0), 'chest': (34, -46, 0), 'upper_arm.R': (24, 0, 18), 'head': (-16, 20, 0)}, DEEP)
HUNCHED = M({'chest': (38, 0, 0), 'head': (12, 0, 0)}, sym(ua=(-30, -20), fa=-50), CROUCH)
ROAR = M(sym(ua=(-105, 72), fa=-34), {'chest': (-30, 0, 0), 'head': (-36, 0, 0), '@root': (0, 0.3, 0)})
def jit(i, a=2.5):
    s = math.sin(i * 2.7) * a; c = math.cos(i * 1.9) * a
    return {'chest': (s, c, s * 0.6), 'head': (c, s, 0), '@root': (0, 0, 0.05 * s)}

def seq_slam(): return [FL(N, UP, .3, E=1.0), FL(N, UP, .6, E=1.1), FL(N, UP, .88, E=1.25), F((UP, 1), (jit(3, 1.5), 1), E=1.45),
                        F((SLAM, 1), E=2.2), F((SLAM, 1.06), E=1.8), FL(SLAM, N, .45, E=1.3), FL(SLAM, N, .8, E=1.1)]
def seq_pound(): return [FL(N, POUND_UP, .3), FL(N, POUND_UP, .62, E=1.1), FL(N, POUND_UP, .9, E=1.3), F((POUND_UP, 1), (jit(5, 2), 1), E=1.5),
                         F((POUND, 1), E=2.4), F((POUND, 1.04), E=1.9), FL(POUND, N, .45, E=1.3), FL(POUND, N, .8)]
def seq_sweep(): return [FL(N, SW_WIND, .45), FL(N, SW_WIND, .8, E=1.1), F((SW_WIND, 1), E=1.3), FL(SW_WIND, SW_HIT, .5, E=1.5),
                         F((SW_HIT, 1), E=1.6), F((SW_HIT, 1.12), E=1.4), FL(SW_HIT, N, .45, E=1.2), FL(SW_HIT, N, .8)]
def seq_grab(): return [FL(N, GR_WIND, .5), FL(N, GR_WIND, .85, E=1.1), F((GR_WIND, 1), E=1.3), FL(GR_WIND, GR_REACH, .6, E=1.4),
                        F((GR_REACH, 1), E=1.5), F((GR_CLOSE, 1), E=1.4), FL(GR_CLOSE, N, .45, E=1.2), FL(GR_CLOSE, N, .8)]
def seq_throw(): return [FL(N, TH_LIFT, .4), FL(N, TH_LIFT, .78, E=1.1), F((TH_LIFT, 1), E=1.3), F((TH_REL, 1), E=1.5),
                         F((TH_FOL, 1), E=1.5), F((TH_FOL, 1.06), E=1.3), FL(TH_FOL, N, .45, E=1.15), FL(TH_FOL, N, .8)]
def seq_charge():
    return [FL(N, CH_SET, .6, E=1.1), F((CH_SET, 1), E=1.3),
            F((CH_RUN, 1), (RUN_LEAN, 1), src=('Walk', 4), E=1.5), F((CH_RUN, 1), (RUN_LEAN, 1), src=('Walk', 14), E=1.5), F((CH_RUN, 1), (RUN_LEAN, 1), src=('Walk', 24), E=1.4),
            FL(CH_SET, N, .6, E=1.1)]
def seq_breath(): return [FL(N, BR_BACK, .5, E=1.4), F((BR_BACK, 1), E=2.0), FL(BR_BACK, BR_FIRE, .6, E=3.2), F((BR_FIRE, 1), E=4.0),
                          F((BR_FIRE, 1), (jit(7, 2), 1), E=4.0), FL(BR_FIRE, N, .35, E=2.6), FL(BR_FIRE, N, .65, E=1.7), FL(BR_FIRE, N, .9, E=1.2)]
def seq_rain(): return [FL(N, RA_AIM, .55, E=1.1), F((RA_AIM, 1), E=1.4), F((RA_FIRE, 1), E=2.2), F((RA_AIM, 1), (jit(4, 2), 1), E=1.8),
                        FL(RA_AIM, N, .5, E=1.3), FL(RA_AIM, N, .85)]
def seq_leap(): return [FL(N, DEEP, .5), F((DEEP, 1), (sym(ua=(35, 10)), 1), E=1.2), F((DEEP, 1.05), (sym(ua=(45, 12)), 1), E=1.4),
                        F((LP_TAKE, 1), E=1.6), F((LP_TUCK, 1), E=1.6), F((LP_TUCK, 0.85), (LP_TAKE, 0.15), E=1.5),
                        F((LP_LAND, 1), E=2.4), FL(LP_LAND, N, .55, E=1.3)]
def seq_magnet():
    r = [FL(N, MG_AIM, .3), FL(N, MG_AIM, .6, E=1.1), FL(N, MG_AIM, .9, E=1.3), F((MG_AIM, 1), E=1.6),
         F((MG_AIM, 1), (jit(2, 1.2), 1), E=1.9), F((MG_AIM, 1), (jit(5, 1.2), 1), E=1.9), FL(MG_AIM, N, .5, E=1.3), FL(MG_AIM, N, .85)]
    return r
def seq_grind():
    out = [FL(N, GRIND, .5, E=1.2), F((GRIND, 1), E=1.5)]
    for i in range(6): out.append(F((GRIND, 1), (jit(i * 3 + 1, 3), 1), ({'@root': (0, 0.18 * (1 if i % 2 else -1), 0)}, 1), E=1.6 + 0.2 * (i % 2)))
    return out
def seq_burst(): return [FL(N, BU_CURL, .4, E=1.5), FL(N, BU_CURL, .75, E=2.2), F((BU_CURL, 1), E=3.0), F((BU_CURL, 1.04), (jit(6, 2), 1), E=4.0),
                         F((BU_BLAST, 1), E=7.0), F((BU_BLAST, 1.05), E=5.0), FL(BU_BLAST, N, .5, E=2.4), FL(BU_BLAST, N, .85, E=1.4)]
def seq_summon(): return [FL(N, SU_UP, .3, E=1.2), FL(N, SU_UP, .6, E=1.5), FL(N, SU_UP, .9, E=1.9), F((SU_UP, 1), E=2.4),
                          F((SU_UP, 1), (jit(2, 2), 1), E=3.0), F((SU_UP, 1), (jit(8, 2), 1), E=2.6), FL(SU_UP, N, .5, E=1.6), FL(SU_UP, N, .85, E=1.2)]
def seq_gthrow(): return [FL(N, GR_REACH, .45, E=1.1), FL(N, GR_REACH, .85, E=1.3), F((GR_REACH, 1), E=1.4), F((GR_CLOSE, 1), E=1.5),
                          FL(GR_CLOSE, GT_LIFT, .6, E=1.6), F((GT_LIFT, 1), E=1.8), F((GT_HURL, 1), E=1.8), FL(GT_HURL, N, .55, E=1.2)]
def seq_whip(): return [FL(N, WH_WIND, .55), F((WH_WIND, 1), E=1.2), F((WH_LASH, 1), E=1.5), F((WH_FOL, 1), E=1.4), FL(WH_FOL, N, .5, E=1.2),
                        FL(N, WH_WIND2, .6, E=1.4), F((WH_WIND2, 1), E=1.7), F((WH_LASH2, 1), E=2.0), F((WH_LASH2, 1.06), (WH_FOL, 0), E=1.8), FL(WH_LASH2, N, .6, E=1.3)]
def seq_hurt():   # VENT / OVERHEAT stagger: chest plates blown open, furnace white-hot
    return [F(({'chest': (-18, 6, 0), 'head': (-24, 0, 0)}, 1), (sym(ua=(30, 30), fa=-20), 1), src=('HitChest', 8), E=6.0),
            F(({'chest': (-10, -4, 0), 'head': (-16, 0, 0)}, 1), (sym(ua=(24, 26), fa=-24), 1), src=('HitChest', 16), E=5.5),
            F(({'chest': (6, 2, 0)}, 1), (sym(ua=(10, 18), fa=-30), 1), (CROUCH, 0.6), src=('HitChest', 26), E=5.0)]
def seq_transform():
    return [F((HUNCHED, 0.5), E=1.2), F((HUNCHED, 1), (jit(1, 3), 1), E=1.6), F((HUNCHED, 1), (jit(4, 4), 1), E=2.2), F((HUNCHED, 1.05), (jit(7, 4), 1), E=3.0),
            FL(HUNCHED, ROAR, .5, E=3.8), F((ROAR, 1), E=4.6), F((ROAR, 1), (jit(2, 2), 1), E=4.2), FL(ROAR, N, .55, E=3.0)]
def seq_meltdown():
    return [F((HUNCHED, 0.7), (jit(1, 5), 1), E=3.0), F((HUNCHED, 1.1), (jit(3, 7), 1), E=3.8), F((ROAR, 0.6), (jit(5, 7), 1), E=4.6),
            F((HUNCHED, 1.15), (jit(8, 8), 1), E=5.2), F((ROAR, 1.1), (jit(2, 4), 1), E=6.5), F((ROAR, 1.15), (jit(6, 5), 1), E=7.0),
            F((ROAR, 1.0), (jit(9, 3), 1), E=6.0), FL(ROAR, N, .5, E=4.5)]
def sample(clip, n, f0, f1, loop=True, **kw):
    span = (f1 - f0) / (n if loop else n - 1)
    return [F(src=(clip, f0 + i * span), **kw) for i in range(n)]
def seq_death():
    fr = [0, 8, 16, 24, 32, 42, 52, 62, 72, 86]
    return [F(src=('Collapse', f), E=max(0.0, 3.0 - i * 0.33), hunch=i < 5) for i, f in enumerate(fr)]

ANIMS = {
    'test': lambda: [F(src=('Sentinel', 0)), F((UP, 1), E=1.4), F((SLAM, 1), E=2.2), F((SU_UP, 1), E=2.5), F((BU_BLAST, 1), E=7), seq_hurt()[0]],
    'idle': lambda: sample('Sentinel', 8, 0, 144),
    'walk': lambda: sample('Walk', 8, 0, 38),
    # ATLAS-09's baked 'Run' is a horizontal boost-dash, wrong for a stomping colossus: use a leaning, longer Walk stride instead
    'run': lambda: [dict(f, mix=[(RUN_LEAN, 1)]) for f in sample('Walk', 8, 0, 38, E=1.2)],
    'slam': seq_slam, 'pound': seq_pound, 'sweep': seq_sweep, 'grab': seq_grab, 'throw': seq_throw, 'charge': seq_charge,
    'breath': seq_breath, 'rain': seq_rain, 'leap': seq_leap, 'magnet': seq_magnet, 'grind': seq_grind, 'burst': seq_burst,
    'summon': seq_summon, 'gthrow': seq_gthrow, 'whip': seq_whip, 'hurt': seq_hurt, 'transform': seq_transform,
    'meltdown': seq_meltdown, 'death': seq_death,
}
COUNTS = {'idle': 8, 'walk': 8, 'run': 8, 'slam': 8, 'pound': 8, 'sweep': 8, 'grab': 8, 'throw': 8, 'charge': 6, 'breath': 8, 'rain': 6,
          'leap': 8, 'magnet': 8, 'grind': 8, 'burst': 8, 'summon': 8, 'gthrow': 8, 'whip': 10, 'hurt': 3, 'transform': 8, 'meltdown': 8, 'death': 10}
if __name__ == '__main__':
    for k, f in ANIMS.items():
        if k in COUNTS: n = len(f()); assert n == COUNTS[k], (k, n)
    print('counts ok', sum(COUNTS.values()))
