/**
 * classes.js — data-driven CLASS roster (Dark Souls style). Add a class by appending an entry to CLASSES;
 * nothing else in the code needs to change (see docs/ARCHITECTURE.md "Adding a class").
 *
 * Every `stats` field is a multiplier on (or absolute override of) the base numbers in config.js:
 *   maxHp        absolute HP                         dmgTaken     x damage taken (lower = tougher)
 *   knockResist  0..1 knockback resistance (poise)   iframes      absolute seconds of post-hit invulnerability
 *   saberDmg     x saber/fist damage                 saberSpeed   x swing speed (animation + hit windows)
 *   reach        x saber/fist reach                  deflectPad   extra px around the saber that deflects shots
 *   deflectWindow  extra seconds before/after the active frames in which deflect still works
 *   blasterDmg   x blaster damage                    chargeTime   x time to charge (lower = faster)
 *   runSpeed     x run speed                         jumpVel      x jump impulse
 *   dashSpeed    x dash speed                        dashTime     x dash duration (distance = speed x time)
 *   dashCooldown seconds between dashes              airDashes    air dashes per jump
 *   stamina / staminaRegen / staminaCost(x)          luck 0-10    crit, drops, dodge, last stand (config.js LUCK)
 *   comboMax     melee chain length (default 3). With 2 the last hit is the heavy finisher (SWORD.combo[2]).
 * growth: per-level gains from data-shard XP (js/leveling.js): hp (+max HP), dmg (+x saber & blaster), stamina, luck.
 * Visual: heroPx (raw sprite height, for the preview), sprite (atlas id in assets/sprites/<id>/), muzzle {x, y} (px forward of centre / px above feet), fists (draw punches).
 */
export const CLASSES = [
  {
    id: 'vagabond', name: 'VAGABOND', title: 'AGILE DUELIST', color: '#19f0ff', sprite: 'vagabond', heroPx: 21, blasterName: 'WRIST EMITTER',
    lore: 'A hooded blade-runner who never stands still. Fast saber, a wide parry window and two air-dashes make him a dancer; the borrowed wrist-blaster barely stings.',
    perks: ['Fast saber chain', 'Air-dash x2', 'Wide parry window', 'Weak blaster'],
    muzzle: { x: 26, y: 14 },
    stats: { maxHp: 28, dmgTaken: 1.0, knockResist: 0, iframes: 1.1, saberDmg: 1.0, saberSpeed: 1.3, reach: 1.0, deflectPad: 14, deflectWindow: 0.10,
      blasterDmg: 0.7, chargeTime: 1.15, runSpeed: 1.08, jumpVel: 1.03, dashSpeed: 1.1, dashTime: 1.0, dashCooldown: 0.10, airDashes: 2,
      stamina: 100, staminaRegen: 60, staminaCost: 0.9, luck: 3 },
    growth: { hp: 2, dmg: 0.05, stamina: 4, luck: 0.3 },
  },
  {
    id: 'striker', name: 'STRIKER', title: 'GUNSLINGER BRUISER', color: '#ff7a3a', sprite: 'striker', heroPx: 33, blasterName: 'STRIKER GUN',
    lore: 'A scarlet-caped enforcer with a sword in one hand and a cannon in the other. Hits hard from range, charges fast and soaks damage - but his dash is a heavy lunge, not a dodge.',
    perks: ['Strong blaster', 'Fast charge', 'Extra HP + poise', 'Slow, short dash'],
    muzzle: { x: 18, y: 27 },
    stats: { maxHp: 40, dmgTaken: 0.9, knockResist: 0.35, iframes: 1.3, saberDmg: 0.85, saberSpeed: 0.9, reach: 1.05, deflectPad: 4, deflectWindow: 0,
      blasterDmg: 1.4, chargeTime: 0.7, runSpeed: 0.95, jumpVel: 1.0, dashSpeed: 0.9, dashTime: 0.9, dashCooldown: 0.40, airDashes: 1,
      stamina: 90, staminaRegen: 45, staminaCost: 1.0, luck: 3 },
    growth: { hp: 3, dmg: 0.05, stamina: 3, luck: 0.2 },
  },
  {
    id: 'naked', name: 'NAKED', title: 'THE DEPRIVED', color: '#ff2bd6', sprite: 'naked', heroPx: 21, blasterName: 'FINGER FLICK', fists: true,
    lore: 'No armor. No blade. Just fists and fortune. Lowest health, softest hits and every wound hurts more - but luck bends around him: crits, rare drops, lucky dodges and a chance to survive a killing blow.',
    perks: ['Fists only', 'LUCK 10', 'Crit / rare drops', 'Last-stand chance'],
    muzzle: { x: 26, y: 14 },
    stats: { maxHp: 18, dmgTaken: 1.4, knockResist: -0.2, iframes: 1.0, saberDmg: 0.45, saberSpeed: 1.15, reach: 0.65, deflectPad: 0, deflectWindow: 0,
      blasterDmg: 0.3, chargeTime: 1.0, runSpeed: 1.0, jumpVel: 1.0, dashSpeed: 1.0, dashTime: 1.0, dashCooldown: 0.20, airDashes: 1,
      stamina: 70, staminaRegen: 50, staminaCost: 0.7, luck: 10 },
    growth: { hp: 2, dmg: 0.09, stamina: 4, luck: 0.5 },   // fists scale fastest so Naked stays viable
  },
  {
    id: 'halberd', name: 'HALBERDIER', title: 'SLOW HEAVY', color: '#ff9a3c', sprite: 'halberd', heroPx: 46, blasterName: 'HALBERD BORE',
    lore: 'A siege-armoured warden who never hurries. The halberd reaches half a screen, he shrugs off hits that stagger everyone else - but every swing is a commitment and his dash is a heavy lunge.',
    perks: ['Huge reach', 'High HP + poise', 'Slow, heavy swings', 'Short, slow dash'],
    muzzle: { x: 34, y: 25 },
    stats: { maxHp: 46, dmgTaken: 0.85, knockResist: 0.65, iframes: 1.2, saberDmg: 1.3, saberSpeed: 0.72, reach: 1.45, deflectPad: 8, deflectWindow: 0,
      blasterDmg: 1.0, chargeTime: 1.3, runSpeed: 0.88, jumpVel: 0.97, dashSpeed: 0.85, dashTime: 0.9, dashCooldown: 0.50, airDashes: 1,
      stamina: 100, staminaRegen: 40, staminaCost: 1.2, luck: 2 },
    growth: { hp: 3, dmg: 0.06, stamina: 3, luck: 0.2 },
  },
  {
    id: 'samurai', name: 'SAMURAI', title: 'PARRY DUELIST', color: '#ffd24a', sprite: 'samurai', heroPx: 54, blasterName: 'KUNAI FLICK',
    lore: 'A patient katana master. His blade deflects bullets over a long, forgiving window - time a cut into a shot and it flies back at the enemy. Light on health, quick on his feet, unhurried with the blaster.',
    perks: ['Wide parry window', 'Sharp, long katana', 'Clean dash', 'Light blaster'],
    muzzle: { x: 40, y: 22 },
    stats: { maxHp: 30, dmgTaken: 1.0, knockResist: 0.1, iframes: 1.1, saberDmg: 1.2, saberSpeed: 1.0, reach: 1.15, deflectPad: 22, deflectWindow: 0.18,
      blasterDmg: 0.8, chargeTime: 1.0, runSpeed: 1.05, jumpVel: 1.02, dashSpeed: 1.1, dashTime: 1.0, dashCooldown: 0.15, airDashes: 1,
      stamina: 95, staminaRegen: 55, staminaCost: 0.9, luck: 4 },
    growth: { hp: 2, dmg: 0.06, stamina: 4, luck: 0.3 },
  },
  {
    id: 'knight', name: 'KNIGHT', title: 'IRON BULWARK', color: '#6fe3c1', sprite: 'knight', heroPx: 45, blasterName: 'AEGIS BOLT',
    lore: 'Plate, poise and a heavy blade. Only two swings in his chain, but the second is a crushing finisher; he has the most stamina to spend and takes the least damage of anyone. Slower on the dodge.',
    perks: ['2-hit crushing chain', 'Lowest damage taken', 'Most stamina', 'Slower dash'],
    muzzle: { x: 32, y: 26 },
    stats: { maxHp: 44, dmgTaken: 0.8, knockResist: 0.45, iframes: 1.3, saberDmg: 1.35, saberSpeed: 0.95, reach: 1.0, comboMax: 2, deflectPad: 12, deflectWindow: 0.04,
      blasterDmg: 0.9, chargeTime: 1.1, runSpeed: 0.93, jumpVel: 1.0, dashSpeed: 0.9, dashTime: 0.9, dashCooldown: 0.35, airDashes: 1,
      stamina: 110, staminaRegen: 48, staminaCost: 1.0, luck: 2 },
    growth: { hp: 3, dmg: 0.06, stamina: 4, luck: 0.2 },
  },
];

/** Locked teaser slots shown after the playable classes (all three filled in v0.5.0). */
export const LOCKED_SLOTS = 0;

export const classById = (id) => CLASSES.find((c) => c.id === id) || CLASSES[0];

/** Normalised 0..1 bar values for the class-select screen, derived from the real gameplay stats. */
export function statBars(c) {
  const s = c.stats, clamp = (v) => Math.max(0.04, Math.min(1, v));
  return [
    ['HEALTH', clamp(s.maxHp / 44), `${s.maxHp}`],
    ['DEFENSE', clamp((1 / s.dmgTaken - 0.6) / 0.8 + s.knockResist * 0.15), `x${(1 / s.dmgTaken).toFixed(2)}`],
    ['SABER', clamp(s.saberDmg * s.saberSpeed * s.reach / 1.4), `x${(s.saberDmg * s.saberSpeed).toFixed(2)}`],
    ['BLASTER', clamp(s.blasterDmg / s.chargeTime / 2.1), `x${(s.blasterDmg / s.chargeTime).toFixed(2)}`],
    ['SPEED', clamp((s.runSpeed - 0.7) / 0.5), `x${s.runSpeed.toFixed(2)}`],
    ['DASH', clamp((s.dashSpeed * s.dashTime * 0.9 + s.airDashes * 0.25 - s.dashCooldown) / 1.6), `${s.airDashes}x air`],
    ['STAMINA', clamp(s.stamina / 110), `${s.stamina}`],
    ['LUCK', clamp(s.luck / 10), `${s.luck}`],
  ];
}
