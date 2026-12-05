/**
 * stages.js — stage catalogue + the playable stage builder.
 * Stage 1 NEON FOUNDRY (Ignis) and Stage 2 SLAG YARD (Scrap Colossus) are playable.
 * Stage 3 CRYO VAULT is still a teaser on the stage-select screen.
 */
import { Level, TILE_SOLID, TILE_SPIKE, TILE_BARRIER, TILE_GATE, TILE_LOCK, TILE_CRUMBLE } from './level.js';
import { TILE as T } from './config.js';

export const STAGES = [
  { id: 'foundry', name: 'NEON FOUNDRY', boss: 'IGNIS, THE THERMAL REAPER', bossKind: 'ignis', element: 'THERMAL', weakTo: 'CRYO', reward: 'plasma', color: '#ff6a2b', playable: true, theme: 'foundry', blurb: 'Find 4 cyber-modules. Defeat Ignis.' },
  { id: 'yard', name: 'SLAG YARD', boss: 'SCRAP COLOSSUS', bossKind: 'colossus', element: 'SLAG', weakTo: 'THERMAL', reward: 'arc', color: '#ff8a2b', playable: true, unlock: 'foundry', theme: 'yard', blurb: 'Cross the moonlit factory. The Colossus waits.' },
  { id: 'vault', name: 'CRYO VAULT', boss: 'ZERO-G WARDEN', bossKind: 'warden', element: 'CRYO', weakTo: 'EMP', reward: 'cryo', color: '#9fe8ff', playable: false },
];

export const FOUNDRY_W = 458, FOUNDRY_H = 23, G = 21;   // G = street-level floor row

/**
 * Neon Foundry: 458 x 23 tiles (10992 x 552 px), ~3x the v0.2 slice, structured like Mega Man X's intro highway:
 *   A  0-100   ELEVATED NEON HIGHWAY, no enemies: hop wrecked cars, small gap, collapsing road chunks,
 *              dash gap (Rapid Capacitor over it), wall-kick up a collapsed overpass (secret cache on the pillar),
 *              more crumbling road. Barrier alcove at the start holds a capsule (needs THERMAL).   [checkpoint 1 @104]
 *   B  100-150 first enemies: hover drones only (shoot / charge, then perfect-dodge their bolts)
 *   C  150-205 riot-shield enforcers (saber), last pair backed by a drone; Wide Spread on the upper route
 *   D  205-275 vertical tower climb: sentry turrets, then cyber-spiders, then both under drone fire;
 *              secret ledge; Piercing Rail-Shot wall-kick pit                                     [checkpoint 2 @262]
 *   E  275-356 heavy mech intro, then mixes (wall/ceiling spiders, enforcer + drone + turret);
 *              optional HARD BRANCH on the rooftops: dash-jumps over spikes, ceiling turret, Overcharge Core + cache
 *   F  357-400 COMBAT ZONE: walls lock, 3 waves ending in the JUGGERNAUT mech mini-boss   [checkpoint 3 @354]
 *   G  400-420 pre-boss corridor (capsule)                                                 [checkpoint 4 = boss]
 *   H  421-457 boss gate + Ignis Vulture arena
 */
export function buildFoundry() {
  const L = new Level(FOUNDRY_W, FOUNDRY_H);
  const r = (x0, y0, x1, y1, v = TILE_SOLID) => L.rect(x0, y0, x1, y1, v);
  const fl = (x0, x1) => r(x0, G, x1, G + 1);                 // street floor
  const t = (n) => n * T;
  r(0, 0, 1, G + 1);                                          // left boundary wall

  // ---- A: THE HIGHWAY (no enemies) — learn run / jump / dash / wall-kick from the terrain alone ----------
  fl(0, 22);
  r(2, 17, 10, 17); r(10, 18, 10, 20, TILE_BARRIER);        // barrier alcove under an overpass (capsule, needs THERMAL)
  r(14, 20, 15, 20);                                         // wrecked car: hop it
  // 23-25: first small gap in the highway
  fl(26, 40);
  r(30, 20, 31, 20); r(33, 19, 37, 20);                      // wrecked car + jack-knifed truck (step up, hop off)
  r(41, G, 50, G, TILE_CRUMBLE);                             // collapsing road chunks: keep moving!
  fl(51, 60);
  // 61-67: dash gap (dash + jump), Rapid Capacitor hangs over it
  fl(68, 90);
  r(74, 9, 75, 18);                                          // hanging overpass pillar
  r(78, 12, 82, G - 1);                                      // collapsed overpass: kick up the 2-wide chimney
  r(83, 12, 88, 12);                                         // ...and run off its broken deck
  r(91, G, 95, G, TILE_CRUMBLE);                             // last crumbling stretch before the city
  // ---- B: first enemies — hover drones (shoot / charge / perfect dodge) ----------------------
  fl(96, 150);
  r(112, 17, 118, 17);                                        // overhead sign gantry (platform)
  r(126, 19, 127, 20);                                        // cover crate
  r(140, 16, 146, 16);                                        // high ledge
  // ---- C: saber vs riot shields + Wide Spread upper route -------------------------------
  fl(150, 205);
  r(176, 19, 177, 20);                                       // crate step up
  r(180, 17, 185, 17);
  r(188, 14, 192, 14); r(188, 13, 189, 13, TILE_SPIKE);     // spread ledge guarded by spikes
  // ---- D: vertical tower climb (turrets, spiders, drones) -------------------------------------------------------
  fl(205, 275);
  r(210, 18, 214, 18); r(217, 15, 221, 15); r(224, 12, 228, 12); r(231, 9, 236, 9);
  r(238, 6, 255, 6);                                          // rooftop walkway
  r(226, 3, 229, 3);                                          // secret ledge above the climb
  r(258, 7, 259, G - 1);                                      // tower wall: must go over the top
  r(254, 7, 255, 18);                                         // service shaft: kick up the 2-wide chimney (256-257) instead of the stairs
  r(246, 7, 247, 10);                                         // vent stack on the walkway (cover from drones)
  // Piercing Rail-Shot wall-kick pit
  r(264, 14, 265, G - 1); r(270, 14, 271, G - 1); r(266, G - 1, 269, G - 1, TILE_SPIKE);
  // ---- E: street brawl (heavy mech, mixes) + hard rooftop branch ---------------------------------------------
  fl(275, 356);
  r(280, 5, 281, 17);                                         // hanging wall: wall-kick its left face into the hard branch (street passes under)
  r(282, 5, 292, 5); r(297, 5, 306, 5); r(312, 5, 321, 5); r(327, 5, 340, 5);   // rooftop catwalk with dash gaps
  r(293, 5, 296, 5, TILE_SPIKE); r(307, 5, 311, 5, TILE_SPIKE); r(322, 5, 326, 5, TILE_SPIKE);
  r(336, 1, 340, 1);                                          // branch ceiling (turret mount)
  r(318, 6, 319, 17);                                         // hanging column under the catwalk: spider crawls it
  r(330, 13, 334, 13);                                        // low platform (ceiling spider beneath)
  r(344, 19, 346, 20);                                        // barricade
  // ---- F: COMBAT ZONE (mini-boss) ---------------------------------------------------------------------
  fl(356, 420);
  r(361, 0, 361, G - 1, TILE_LOCK); r(399, 0, 399, G - 1, TILE_LOCK);
  r(368, 18, 371, 18); r(389, 18, 392, 18);                   // arena ledges
  // ---- I/J: corridor + boss gate + arena ------------------------------------------------
  r(421, 0, 421, G - 1, TILE_GATE);
  fl(421, 455);
  r(456, 0, 457, G + 1);

  L.spawn = { x: t(13), y: t(G) - 38 };
  const cp = (x, trig, extra = {}) => ({ x: t(x), y: t(G) - 38, trigger: t(trig), ...extra });
  L.checkpoints = [{ x: t(13), y: t(G) - 38 }, cp(104, 102), cp(262, 261), cp(354, 352), cp(417, 415, { boss: true })];
  L.arena = { x0: t(422), x1: t(456), trigger: t(424), floorY: t(G) };
  const en = (x, x0, x1) => ({ type: 'enforcer', x: t(x), y: t(G), patrol: [t(x0), t(x1)] });
  const dr = (x, y, x0, x1) => ({ type: 'drone', x: t(x), y: t(y), patrol: [t(x0), t(x1)] });
  const tu = (x, y, o = {}) => ({ type: 'turret', x: t(x), y: t(y), ...o });
  const sp = (x, y, o = {}) => ({ type: 'spider', x: t(x), y: t(y), ...o, patrol: o.patrol && o.patrol.map(t), range: o.range && o.range.map(t) });
  const me = (x, x0, x1, o = {}) => ({ type: 'mech', x: t(x), y: t(G), patrol: [t(x0), t(x1)], ...o });
  // Enemies arrive one type at a time, weakest first (drone -> enforcer -> turret -> spider -> mech), then in mixes.
  L.spawns = [
    // B: drones only (shoot / charge, then perfect-dodge their bolts)
    dr(112, 15, 106, 120), dr(130, 13, 124, 140), dr(140, 9, 134, 148),
    // C: riot-shield enforcers (saber), the last pair backed by a drone
    en(160, 152, 172), en(186, 178, 198), en(198, 190, 204), dr(183, 12, 176, 196),
    // D: tower climb — turrets, then spiders, then everything under drone fire
    tu(212, 18), sp(230, G, { patrol: [222, 250] }), tu(234, 9),
    dr(240, 2.5, 234, 256), dr(252, 3, 244, 257), sp(258, 13, { surface: 'wall', side: 1, range: [8, 20] }),
    // E: heavy mech intro, then mixes
    me(298, 290, 312), sp(318, 12, { surface: 'wall', side: 1, range: [7, 17] }), sp(320, 12, { surface: 'wall', side: -1, range: [9, 17] }),
    en(312, 307, 326), sp(332, 14, { surface: 'ceil', patrol: [330, 334] }), dr(338, 13, 326, 352), tu(350, G),
    // E: optional hard branch
    tu(301, 5), sp(314, 5, { patrol: [312, 321] }), dr(316, 1.5, 308, 330), tu(338, 2, { ceil: true }), en(332, 328, 340),
  ];
  // F: combat-zone waves (spawned when the zone locks; next wave starts when the previous is wiped out)
  L.locks = [{
    x0: t(362), x1: t(399), trigger: t(364),
    waves: [
      [sp(372, G, { patrol: [363, 397] }), sp(388, G, { patrol: [363, 397] }), dr(380, 16, 366, 395)],
      [en(370, 363, 397), en(392, 363, 397), tu(369.5, 18), tu(390.5, 18)],
      [me(390, 363, 397, { boss: true })],
    ],
  }];
  L.items = [
    { key: 'rapid', type: 'upgrade', id: 'rapid', x: t(64), y: t(18.2) },
    { key: 'spread', type: 'upgrade', id: 'spread', x: t(191), y: t(12.5) },
    { key: 'pierce', type: 'upgrade', id: 'pierce', x: t(268), y: t(12) },
    { key: 'overcharge', type: 'upgrade', id: 'overcharge', x: t(339), y: t(3.6) },
    { key: 'capsule', type: 'capsule', x: t(6), y: t(20.4) },
    { key: 'capsule2', type: 'capsule', x: t(330), y: t(4.4) },
    { key: 'capsule3', type: 'capsule', x: t(410), y: t(20.4) },
    { key: 'cache1', type: 'cache', x: t(74.5), y: t(8.2) },
    { key: 'cache2', type: 'cache', x: t(228.4), y: t(2.2) },
    { key: 'chargepart', type: 'chargepart', x: t(226.6), y: t(2.2) },
    { key: 'nrg1', type: 'energy', x: t(114), y: t(16.2) },
    { key: 'nrg2', type: 'energy', x: t(250), y: t(5.2) },
    { key: 'nrg3', type: 'energy', x: t(408), y: t(20.4) },
    { key: 'cache3', type: 'cache', x: t(334), y: t(3.6) },
  ];
  L.signs = [
    { x: t(14), y: t(14), text: 'RUN  //  JUMP (HOLD = HIGHER)' },
    { x: t(6), y: t(16.4), text: 'ARMORED // THERMAL ONLY', color: '#ff6a2b' },
    { x: t(45), y: t(16), text: 'ROAD UNSTABLE - KEEP MOVING', color: '#ffb02b' },
    { x: t(58), y: t(16), text: 'DASH + JUMP = LONG JUMP' },
    { x: t(72), y: t(16), text: 'WALL-KICK: PUSH INTO WALL + JUMP' },
    { x: t(106), y: t(13), text: 'TAP SHOOT  //  HOLD TO CHARGE' },
    { x: t(127), y: t(18), text: 'DASH THROUGH A SHOT = PERFECT DODGE' },
    { x: t(155), y: t(15), text: 'SHIELDS BLOCK SHOTS: BREAK WITH SABER' },
    { x: t(277), y: t(15), text: 'HARD ROUTE  ^  (WALL-KICK UP)', color: '#ffb02b' },
    { x: t(358), y: t(15), text: '!! COMBAT ZONE !!', color: '#ff3355' },
    { x: t(414), y: t(15), text: '!! BOSS SIGNAL !!', color: '#ff3355' },
  ];
  L.highway = [0, t(100)];                                    // asphalt + guard-rail tile art for the intro highway
  // wrecked vehicles (city atlas sprites, darkened) sitting on the solid blocks above
  L.props = [
    { n: 'v_red', x: t(15), y: t(G) + 2, sc: 0.46, rot: 0.06 }, { n: 'v_yellow', x: t(31), y: t(G) + 2, sc: 0.45, rot: -0.08 },
    { n: 'v_truck', x: t(35.5), y: t(G) + 2, sc: 0.47, rot: 0.02, flip: true },
  ];
  L.buildArt();
  return L;
}


export const YARD_W = 458, YARD_H = 23, YG = 21;

/**
 * Slag Yard: same length as the Foundry (458 x 23), a moonlit factory yard.
 *   A  0-95    quiet yard — crates, pipe gap, crumbling catwalk, dash pit, silo wall-kick. No enemies.
 *   B  95-150  hover drones
 *   C  150-210 riot-shield enforcers, then a pair with a drone
 *   D  210-280 silo climb: turrets, then spiders, then drones
 *   E  280-355 heavy mech + mixes; optional hard catwalk
 *   F  355-400 combat zone (waves, Juggernaut mini-boss)
 *   G  400-420 pre-boss corridor
 *   H  421-457 Scrap Colossus arena — FURNACE HALL (js/furnace.js)
 */
export function buildYard() {
  const L = new Level(YARD_W, YARD_H, 'yard');
  const r = (x0, y0, x1, y1, v = TILE_SOLID) => L.rect(x0, y0, x1, y1, v);
  const fl = (x0, x1) => r(x0, YG, x1, YG + 1);
  const t = (n) => n * T;
  const G = YG;
  r(0, 0, 1, G + 1);

  // A: quiet factory yard
  fl(0, 24);
  r(4, 18, 8, 18); r(4, 19, 5, 20, TILE_BARRIER);          // thermal alcove under a gantry
  r(16, 20, 18, 20);                                       // crate hop
  // 25-28 pipe gap
  fl(29, 42);
  r(32, 19, 36, 20);                                       // stacked crates / loader
  r(43, G, 52, G, TILE_CRUMBLE);                           // crumbling catwalk
  fl(53, 64);
  // 65-71 dash pit, Rapid Capacitor over it
  fl(72, 95);
  r(78, 10, 79, 18);                                       // silo pipe
  r(82, 13, 86, G - 1);                                    // silo chimney (wall-kick)
  r(87, 13, 92, 13);                                       // broken silo deck
  r(93, G, 95, G, TILE_CRUMBLE);

  // B: drones
  fl(96, 150);
  r(112, 17, 118, 17);
  r(126, 19, 128, 20);
  r(140, 16, 146, 16);

  // C: enforcers
  fl(150, 210);
  r(176, 19, 177, 20);
  r(180, 17, 185, 17);
  r(188, 14, 192, 14); r(188, 13, 189, 13, TILE_SPIKE);

  // D: silo climb
  fl(210, 280);
  r(214, 18, 218, 18); r(221, 15, 225, 15); r(228, 12, 232, 12); r(235, 9, 240, 9);
  r(242, 6, 259, 6);
  r(230, 3, 233, 3);                                       // secret ledge
  r(262, 7, 263, G - 1);
  r(258, 7, 259, 18);
  r(250, 7, 251, 10);
  r(268, 14, 269, G - 1); r(274, 14, 275, G - 1); r(270, G - 1, 273, G - 1, TILE_SPIKE);

  // E: street + hard catwalk
  fl(280, 355);
  r(284, 5, 285, 17);
  r(286, 5, 296, 5); r(301, 5, 310, 5); r(316, 5, 325, 5); r(331, 5, 344, 5);
  r(297, 5, 300, 5, TILE_SPIKE); r(311, 5, 315, 5, TILE_SPIKE); r(326, 5, 330, 5, TILE_SPIKE);
  r(340, 1, 344, 1);
  r(322, 6, 323, 17);
  r(334, 13, 338, 13);
  r(348, 19, 350, 20);

  // F: combat zone
  fl(355, 420);
  r(361, 0, 361, G - 1, TILE_LOCK); r(399, 0, 399, G - 1, TILE_LOCK);
  r(368, 18, 371, 18); r(389, 18, 392, 18);

  // gate + FURNACE HALL arena (v0.6.6, js/furnace.js). Three tiers, ~72 px steps = one jump:
  //   72 px conveyor belts by the walls, 144 px pipe brackets + the moving crane LADLE (a mover, not tiles), 216 px gantries.
  r(421, 0, 421, G - 1, TILE_GATE);
  fl(421, 455);
  r(456, 0, 457, G + 1);
  r(423, 18, 427, 18); r(450, 18, 454, 18);                  // conveyors (72)
  r(429, 15, 430, 15); r(447, 15, 448, 15);                  // pipe brackets (144)
  r(424, 12, 428, 12); r(449, 12, 453, 12);                  // gantries (216)
  L.artSkip = [422, 455];                                    // arena platforms/floor are drawn by FurnaceArena, not the tile painter
  L.furnace = {
    conveyors: [{ c0: 423, c1: 427, row: 18, dir: 1 }, { c0: 450, c1: 454, row: 18, dir: -1 }],   // phase 1: push toward the centre
    brackets: [{ c0: 429, c1: 430, row: 15 }, { c0: 447, c1: 448, row: 15 }],
    gantries: [{ c0: 424, c1: 428, row: 12 }, { c0: 449, c1: 453, row: 12 }],
    vents: [431.5, 445.5],                                   // floor slag vents (x = col * 24)
    pit: [435, 442],                                         // MELTDOWN collapse columns (row G), 192 px
    geysers: [436.5, 439, 441.5],
    ladle: { row: 15, w: 96, x0: t(433) + 8, x1: t(445) - 8 },  // crane ladle sweep (centre x range)
  };

  L.spawn = { x: t(12), y: t(G) - 38 };
  const cp = (x, trig, extra = {}) => ({ x: t(x), y: t(G) - 38, trigger: t(trig), ...extra });
  L.checkpoints = [{ x: t(12), y: t(G) - 38 }, cp(104, 102), cp(266, 265), cp(354, 352), cp(417, 415, { boss: true })];
  L.arena = { x0: t(422), x1: t(456), trigger: t(424), floorY: t(G) };
  const en = (x, x0, x1) => ({ type: 'enforcer', x: t(x), y: t(G), patrol: [t(x0), t(x1)] });
  const dr = (x, y, x0, x1) => ({ type: 'drone', x: t(x), y: t(y), patrol: [t(x0), t(x1)] });
  const tu = (x, y, o = {}) => ({ type: 'turret', x: t(x), y: t(y), ...o });
  const sp = (x, y, o = {}) => ({ type: 'spider', x: t(x), y: t(y), ...o, patrol: o.patrol && o.patrol.map(t), range: o.range && o.range.map(t) });
  const me = (x, x0, x1, o = {}) => ({ type: 'mech', x: t(x), y: t(G), patrol: [t(x0), t(x1)], ...o });
  L.spawns = [
    dr(112, 15, 106, 120), dr(130, 13, 124, 140), dr(140, 9, 134, 148),
    en(160, 152, 172), en(186, 178, 198), en(198, 190, 204), dr(183, 12, 176, 196),
    tu(216, 18), sp(234, G, { patrol: [226, 254] }), tu(238, 9),
    dr(244, 2.5, 238, 260), dr(256, 3, 248, 261), sp(262, 13, { surface: 'wall', side: 1, range: [8, 20] }),
    me(302, 294, 316), sp(322, 12, { surface: 'wall', side: 1, range: [7, 17] }), sp(324, 12, { surface: 'wall', side: -1, range: [9, 17] }),
    en(316, 311, 330), sp(336, 14, { surface: 'ceil', patrol: [334, 338] }), dr(342, 13, 330, 354), tu(350, G),
    tu(305, 5), sp(318, 5, { patrol: [316, 325] }), dr(320, 1.5, 312, 334), tu(342, 2, { ceil: true }), en(336, 332, 344),
  ];
  L.locks = [{
    x0: t(362), x1: t(399), trigger: t(364),
    waves: [
      [sp(372, G, { patrol: [363, 397] }), sp(388, G, { patrol: [363, 397] }), dr(380, 16, 366, 395)],
      [en(370, 363, 397), en(392, 363, 397), tu(369.5, 18), tu(390.5, 18)],
      [me(390, 363, 397, { boss: true })],
    ],
  }];
  L.items = [
    { key: 'y-rapid', type: 'upgrade', id: 'rapid', x: t(68), y: t(18.2) },
    { key: 'y-spread', type: 'upgrade', id: 'spread', x: t(191), y: t(12.5) },
    { key: 'y-pierce', type: 'upgrade', id: 'pierce', x: t(272), y: t(12) },
    { key: 'y-overcharge', type: 'upgrade', id: 'overcharge', x: t(343), y: t(3.6) },
    { key: 'y-capsule', type: 'capsule', x: t(6), y: t(20.4) },
    { key: 'y-capsule2', type: 'capsule', x: t(334), y: t(4.4) },
    { key: 'y-capsule3', type: 'capsule', x: t(410), y: t(20.4) },
    { key: 'y-cache1', type: 'cache', x: t(78.5), y: t(9.2) },
    { key: 'y-cache2', type: 'cache', x: t(231.5), y: t(2.2) },
    { key: 'y-nrg1', type: 'energy', x: t(116), y: t(16.2) },
    { key: 'y-nrg2', type: 'energy', x: t(222), y: t(14) },
    { key: 'y-nrg3', type: 'energy', x: t(300), y: t(20.4) },
    { key: 'y-nrg4', type: 'energy', x: t(352), y: t(20.4) },
    { key: 'y-nrg5', type: 'energy', x: t(409), y: t(20.4) },
    { key: 'y-cache3', type: 'cache', x: t(338), y: t(3.6) },
  ];
  L.signs = [
    { x: t(14), y: t(14), text: 'SLAG YARD  //  KEEP TO THE WALKWAYS', color: '#7ec8bc' },
    { x: t(6), y: t(16.4), text: 'FURNACE CORE  //  WEAK TO THERMAL', color: '#ff8a2b' },
    { x: t(46), y: t(16), text: 'CATWALK UNSTABLE - KEEP MOVING', color: '#ffb02b' },
    { x: t(60), y: t(16), text: 'DASH + JUMP = LONG JUMP' },
    { x: t(76), y: t(16), text: 'WALL-KICK THE SILO' },
    { x: t(106), y: t(13), text: 'TAP SHOOT  //  HOLD TO CHARGE' },
    { x: t(155), y: t(15), text: 'SHIELDS BLOCK SHOTS: BREAK WITH SABER' },
    { x: t(281), y: t(15), text: 'HARD ROUTE  ^  (WALL-KICK UP)', color: '#ffb02b' },
    { x: t(358), y: t(15), text: '!! COMBAT ZONE !!', color: '#ff3355' },
    { x: t(414), y: t(15), text: '!! COLOSSUS SIGNAL !!', color: '#ff3355' },
  ];
  L.buildArt();
  return L;
}

STAGES[0].build = buildFoundry;
STAGES[1].build = buildYard;
