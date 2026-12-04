/**
 * elements.js — elemental damage matrix + weapon catalogue.
 * Single source of truth for docs/ARCHITECTURE.md's multiplier table.
 *
 * damage = baseDamage * MULT[targetKind][element]   (0 = immune / blocked)
 * Boss loop (rock-paper-scissors):
 *   Ignis Vulture (THERMAL) <- weak to CRYO   (Zero-G Warden's drop)
 *   Volt Mantis   (EMP)     <- weak to THERMAL (Ignis Vulture's drop)
 *   Zero-G Warden (CRYO)    <- weak to EMP     (Volt Mantis's drop)
 */
export const EL = { NEUTRAL: 'neutral', SLASH: 'slash', THERMAL: 'thermal', EMP: 'emp', CRYO: 'cryo' };

export const MULT = {
  //              blaster  sword  thermal  emp   cryo
  enforcer: { neutral: 1.0, slash: 1.5, thermal: 1.25, emp: 1.5, cryo: 1.0 },  // front shield blocks projectiles; sword breaks it
  drone:    { neutral: 1.5, slash: 1.0, thermal: 1.0,  emp: 2.0, cryo: 1.25 }, // fragile to lock-on fire, EMP drops it
  spider:   { neutral: 1.0, slash: 1.25, thermal: 2.0, emp: 0.75, cryo: 1.5 }, // burn strips its wall-grip
  mech:     { neutral: 0.5, slash: 1.0, thermal: 1.5,  emp: 2.0, cryo: 1.25 }, // armor halves blaster; EMP stuns
  ignis:    { neutral: 1.0, slash: 1.0, thermal: 0.0,  emp: 0.75, cryo: 2.5 }, // absorbs heat
  colossus: { neutral: 1.0, slash: 1.0, thermal: 2.5,  emp: 1.25, cryo: 0.8 }, // slag golem, weak to Plasma
  volt:     { neutral: 1.0, slash: 1.0, thermal: 2.5,  emp: 0.0,  cryo: 0.75 },
  warden:   { neutral: 1.0, slash: 1.0, thermal: 0.75, emp: 2.5,  cryo: 0.0 },
};

export function multiplier(kind, element) {
  const row = MULT[kind];
  if (!row) return 1;
  const m = row[element];
  return m === undefined ? 1 : m;
}

/** Shoot-button weapons on the HUD wheel. Sword is its own button and always available. */
export const WEAPONS = [
  { id: 'blaster', name: 'ARM BLASTER', element: EL.NEUTRAL, color: '#19f0ff', energy: Infinity,
    desc: 'Rapid plasma + 3-tier charge' },
  { id: 'plasma', name: 'PLASMA LAUNCHER', element: EL.THERMAL, color: '#ff6a2b', energy: 28, cost: 2,
    from: 'ignis', desc: 'Burn damage-over-time. Melts armored barriers.' },
  { id: 'arc', name: 'ARC-LIGHTNING WHIP', element: EL.EMP, color: '#ffe14a', energy: 28, cost: 2,
    from: 'colossus', desc: 'Mid-range lightning bolt (EMP). Chains to up to 3 nearby foes.' },
  { id: 'cryo', name: 'CRYO-SINGULARITY', element: EL.CRYO, color: '#9fe8ff', energy: 28, cost: 3,
    from: 'warden', desc: 'Freezes targets mid-air into temporary ice platforms.' },
];

export const UPGRADES = {
  rapid:     { name: 'RAPID CAPACITOR', short: 'RPD', color: '#19f0ff', desc: 'Fire rate up, 5 shots on screen' },
  pierce:    { name: 'PIERCING RAIL-SHOT', short: 'PRC', color: '#c9d3e6', desc: 'Shots pierce through enemies' },
  spread:    { name: 'WIDE SPREAD', short: 'SPR', color: '#ff2bd6', desc: 'Uncharged shots fire 3-way' },
  overcharge:{ name: 'OVERCHARGE CORE', short: 'OVC', color: '#ffb02b', desc: 'Faster charge, +50% Max Beam' },
};
