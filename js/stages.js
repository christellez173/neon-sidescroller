/**
 * stages.js — stage catalogue + the playable test stage builder.
 * Only NEON FOUNDRY (Ignis Vulture) is built in the vertical slice; the other two entries drive
 * the stage-select screen and are fully specced in docs/ARCHITECTURE.md.
 */
import { Level, TILE_SOLID, TILE_SPIKE, TILE_BARRIER, TILE_GATE } from './level.js';
import { TILE as T } from './config.js';

export const STAGES = [
  { id: 'foundry', name: 'NEON FOUNDRY', boss: 'IGNIS VULTURE', bossKind: 'ignis', element: 'THERMAL', weakTo: 'CRYO', reward: 'plasma', color: '#ff6a2b', playable: true },
  { id: 'spire', name: 'VOLT SPIRE', boss: 'VOLT MANTIS', bossKind: 'volt', element: 'EMP', weakTo: 'THERMAL', reward: 'arc', color: '#ffe14a', playable: false },
  { id: 'vault', name: 'CRYO VAULT', boss: 'ZERO-G WARDEN', bossKind: 'warden', element: 'CRYO', weakTo: 'EMP', reward: 'cryo', color: '#9fe8ff', playable: false },
];

/** Neon Foundry test stage: 150 x 15 tiles (3600 x 360 px). */
export function buildFoundry() {
  const L = new Level(150, 15);
  const r = (x0, y0, x1, y1, v = TILE_SOLID) => L.rect(x0, y0, x1, y1, v);
  r(0, 0, 1, 14);                         // left boundary wall
  // --- section A: start + barrier alcove (capsule behind armored barrier: Plasma Launcher melts it)
  r(0, 13, 40, 14);
  r(2, 9, 10, 9);                          // alcove roof
  r(10, 10, 10, 12, TILE_BARRIER);         // armored barrier
  r(16, 10, 18, 12);                       // solid crate stack (no low ceiling to bonk under)
  r(22, 8, 24, 8);
  // --- pit with risk-reward Rapid Capacitor (dash-jump across, or use the mid platform)
  r(43, 11, 44, 11);
  r(47, 13, 80, 14);
  // --- wall-kick section: two pillars over a spike pit, Piercing Rail-Shot hangs above it
  r(52, 10, 53, 10);
  r(56, 6, 57, 12); r(62, 6, 63, 12);
  r(58, 12, 61, 12, TILE_SPIKE);
  // --- section C: enforcers + drones, upper route with Wide Spread guarded by spikes
  r(64, 13, 112, 14);
  r(80, 11, 81, 12);                       // crate step up to the upper route
  r(84, 9, 89, 9);
  r(92, 6, 96, 6); r(92, 5, 93, 5, TILE_SPIKE);
  // hidden Overcharge Core on a high ledge (wall-kick the column or jump from the upper route)
  r(100, 4, 101, 12); r(102, 4, 105, 4);
  // --- boss gate + arena
  r(113, 0, 113, 12, TILE_GATE);
  r(113, 13, 147, 14);
  r(148, 0, 149, 14);

  L.spawn = { x: 13 * T, y: 12 * T - 8 };
  L.checkpoints = [{ x: 13 * T, y: 12 * T - 8 }, { x: 109 * T, y: 12 * T - 8, trigger: 107 * T }];
  L.arena = { x0: 114 * T, x1: 148 * T, trigger: 116 * T, floorY: 13 * T };
  L.spawns = [
    { type: 'enforcer', x: 28 * T, y: 13 * T, patrol: [20 * T, 37 * T] },
    { type: 'drone', x: 32 * T, y: 5 * T, patrol: [24 * T, 39 * T] },
    { type: 'drone', x: 59 * T, y: 2 * T, patrol: [50 * T, 66 * T] },
    { type: 'enforcer', x: 74 * T, y: 13 * T, patrol: [66 * T, 83 * T] },
    { type: 'drone', x: 82 * T, y: 4 * T, patrol: [72 * T, 92 * T] },
    { type: 'enforcer', x: 96 * T, y: 13 * T, patrol: [88 * T, 106 * T] },
    { type: 'drone', x: 103 * T, y: 1.5 * T, patrol: [97 * T, 108 * T] },
  ];
  L.items = [
    { key: 'rapid', type: 'upgrade', id: 'rapid', x: 43.5 * T, y: 8 * T },
    { key: 'pierce', type: 'upgrade', id: 'pierce', x: 60 * T, y: 4 * T },
    { key: 'spread', type: 'upgrade', id: 'spread', x: 95 * T, y: 4.5 * T },
    { key: 'overcharge', type: 'upgrade', id: 'overcharge', x: 104 * T, y: 3.2 * T },
    { key: 'capsule', type: 'capsule', x: 6 * T, y: 12.4 * T },
  ];
  L.signs = [
    { x: 37 * T, y: 9 * T, text: 'DASH + JUMP = LONG JUMP' },
    { x: 6 * T, y: 8.4 * T, text: 'ARMORED // THERMAL ONLY', color: '#ff6a2b' },
    { x: 27 * T, y: 6 * T, text: 'SHIELDS BLOCK SHOTS: BREAK WITH SABER' },
    { x: 51 * T, y: 7.5 * T, text: 'WALL-KICK: PUSH INTO WALL + JUMP' },
    { x: 108 * T, y: 7 * T, text: '!! BOSS SIGNAL !!', color: '#ff3355' },
  ];
  L.buildArt();
  return L;
}
