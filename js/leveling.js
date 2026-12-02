/**
 * leveling.js — light RPG layer. Enemies drop XP "data shards"; levels give small per-class stat gains
 * (classes.js `growth`). Progress is persisted PER CLASS in the save (save.levels[classId] = {lv, xp}), so each
 * class keeps its levels across runs and deaths (nothing is lost on death — the stage is the challenge).
 */
export const LEVEL = {
  max: 10,
  need: (lv) => 40 + 25 * (lv - 1),   // XP from lv -> lv+1 (40, 65, 90, ...): ~level 4-5 after a first full run
};
/** Class stats with `lv` levels of growth applied (returns a fresh object; class data is never mutated). */
export function leveledStats(cls, lv) {
  const b = cls.stats, g = cls.growth || { hp: 2, dmg: 0.05, stamina: 4, luck: 0.3 }, n = Math.max(0, lv - 1);
  return { ...b, maxHp: b.maxHp + g.hp * n, saberDmg: b.saberDmg * (1 + g.dmg * n), blasterDmg: b.blasterDmg * (1 + g.dmg * n),
    stamina: b.stamina + g.stamina * n, staminaRegen: b.staminaRegen + 2 * n, luck: Math.min(15, b.luck + g.luck * n) };
}
export function levelOf(save, classId) {
  save.levels = save.levels || {};
  return save.levels[classId] || (save.levels[classId] = { lv: 1, xp: 0 });
}
