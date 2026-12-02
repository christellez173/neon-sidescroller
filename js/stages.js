/**
 * stages.js — stage catalogue + the playable stage builder.
 * Only NEON FOUNDRY (Ignis Vulture) is built; the other two entries drive the stage-select screen and are
 * specced in docs/ARCHITECTURE.md.
 */
import { Level, TILE_SOLID, TILE_SPIKE, TILE_BARRIER, TILE_GATE, TILE_LOCK, TILE_CRUMBLE } from './level.js';
import { TILE as T } from './config.js';

export const STAGES = [
  { id: 'foundry', name: 'NEON FOUNDRY', boss: 'IGNIS VULTURE', bossKind: 'ignis', element: 'THERMAL', weakTo: 'CRYO', reward: 'plasma', color: '#ff6a2b', playable: true },
  { id: 'spire', name: 'VOLT SPIRE', boss: 'VOLT MANTIS', bossKind: 'volt', element: 'EMP', weakTo: 'THERMAL', reward: 'arc', color: '#ffe14a', playable: false },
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
    { key: 'cache2', type: 'cache', x: t(227.5), y: t(2.2) },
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
