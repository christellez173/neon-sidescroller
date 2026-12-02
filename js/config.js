/**
 * config.js — every tuning number lives here so feel can be iterated
 * without touching gameplay code. Units: pixels (virtual), seconds.
 * Virtual resolution is 360px tall; width stretches to the device aspect
 * (a Galaxy S25 Ultra in landscape gives ~780px of world width).
 */
export const VIEW_H = 360;
export const TILE = 24;
export const STEP = 1 / 60;          // fixed simulation step (60 Hz)
export const MAX_STEPS = 5;          // spiral-of-death guard

export const PHYS = {
  gravity: 1500,
  maxFall: 540,
  runSpeed: 155,
  accelGround: 2200,
  accelAir: 2400,
  friction: 2600,
  jumpVel: 480,
  jumpCutMul: 0.42,      // variable height: vy *= this when jump released while rising
  dashSpeed: 330,
  dashTime: 0.24,
  dashJumpSpeed: 300,    // horizontal speed kept when jumping out of a dash (X-style dash-jump)
  airDashes: 1,
  wallSlideSpeed: 95,
  wallJumpVx: 175,
  wallJumpVy: 450,
  wallJumpLock: 0.10,    // seconds horizontal input is ignored after a wall kick
  coyote: 0.10,          // seconds you can still jump after leaving a ledge
  wallCoyote: 0.08,
  jumpBuffer: 0.13,      // seconds a jump press is remembered before landing
  dashBuffer: 0.10,
  swordBuffer: 0.18,
};

export const PLAYER = {
  w: 16, h: 30,
  maxHp: 32,
  hurtTime: 0.32,
  iframes: 1.2,
  knockX: 140, knockY: 220,
  spikeDamage: 6,
};

export const BLASTER = {
  cooldown: 0.14,
  maxShots: 3,
  shotSpeed: 420,
  chargeStart: 0.30,     // hold time before charge visibly begins
  midCharge: 0.70,
  maxCharge: 1.45,
  dmg: { small: 6, mid: 14, max: 28 },
  lockRange: 340,
  lockConeDeg: 38,       // half-angle of the auto-lock cone
};

export const SWORD = {
  combo: [
    { time: 0.22, active: [0.03, 0.13], dmg: 12, reach: 50, h: 32, lunge: 60 },
    { time: 0.22, active: [0.03, 0.13], dmg: 12, reach: 52, h: 36, lunge: 60 },
    { time: 0.34, active: [0.05, 0.18], dmg: 22, reach: 64, h: 44, lunge: 110 },
  ],
  air: { time: 0.30, active: [0.02, 0.22], dmg: 14, radius: 42 },
  comboWindow: 0.16,     // grace after a slash ends to chain the next
};

export const FEEL = {
  hitstop: { swordHit: 0.05, finisher: 0.08, beamHit: 0.06, beamFire: 0.05, playerHurt: 0.09, deflect: 0.04, bossPhase: 0.18, bossDeath: 0.30 },
  shake: { swordHit: 0.18, finisher: 0.32, beamFire: 0.22, playerHurt: 0.45, bossSlam: 0.55, explosion: 0.40, bossDeath: 0.9 },
  shakeMaxPx: 9,         // offset = maxPx * trauma^2
  shakeDecay: 1.8,       // trauma per second
  kick: { beamFire: 14, decay: 16 },  // camera kick (px) + decay rate, visual only
};

export const TOUCH = {
  stickRadius: 56,       // CSS px knob travel
  deadzone: 0.22,
  wheelHold: 0.28,       // hold swap this long to open the radial wheel
};

export const PAL = {
  bg0: '#07070f', bg1: '#0e1022', slate: '#1b2033', slate2: '#2a3149', slate3: '#3a4363',
  chrome: '#c9d3e6', chromeDark: '#7d879c', white: '#f4f7ff',
  cyan: '#19f0ff', cyanDim: '#0a7f8c', magenta: '#ff2bd6', magentaDim: '#8c1676',
  hot: '#ff6a2b', fire: '#ffb02b', danger: '#ff3355', volt: '#ffe14a', ice: '#9fe8ff', ok: '#5dff9a',
};

/** Stamina (Dark Souls style): ONLY dashes/dodges and melee (saber / fists) spend it. Shooting is free. Class values scale these. */
export const STAMINA = {
  max: 100,              // class.stamina overrides
  regen: 55,             // per second (class.staminaRegen)
  regenDelay: 0.45,      // seconds after spending before regen starts
  dash: 20,              // ground or air dash
  attack: 12,            // each saber / fist swing (ground combo hit or air slash)
  exhaustedUntil: 0.25,  // after hitting 0 you can't dash/swing again until this fraction is refilled
};

/** Perfect dodge: a dash started just before a hit lands negates it (chance rises with LUCK). */
export const DODGE = {
  window: 0.10,          // seconds after dash start in which an incoming hit counts as "perfect"
  touchBonus: 0.03,      // extra forgiveness on touchscreens (input latency)
  baseChance: 0.55,      // chance a perfectly-timed dodge fully negates damage
  luckChance: 0.04,      // + per LUCK point (cap 0.95)
  slowMo: 0.35, slowTime: 0.45, // time scale / real seconds of the "PERFECT" slow-motion beat
  staminaRefund: 25,
  iframes: 0.35,
};

/** LUCK (0-10 per class): every effect below scales with it. */
export const LUCK = {
  critChance: 0.02,      // per point  (luck 10 => 20%)
  critBase: 1.5, critPerPoint: 0.05,   // crit damage multiplier = base + luck*perPoint
  dodgeChance: 0.012,    // per point: chance to simply negate any hit ("LUCKY DODGE")
  lastStand: 0.03,       // per point: chance a lethal hit leaves you at 1 HP (once per life)
  pelletBase: 0.30, pelletPerPoint: 0.025,   // enemy health-pellet drop chance
  capsulePerPoint: 0.006,                    // rare big-heal drop
  upgradePerPoint: 0.004,                    // very rare blaster-module drop
};
