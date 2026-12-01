/**
 * combat.js — projectiles, damage resolution, lock-on targeting, sword hit checks.
 * Everything that can be hit implements the Hittable shape:
 *   { kind, x, y, w, h, alive, takeHit(info, game) -> 'hit' | 'blocked' | 'immune' }
 * where info = { dmg, element, dir, source, burn, stun, isSword, isBeam }.
 */
import { BLASTER, PAL } from './config.js';
import { EL, multiplier } from './elements.js';
import { drawGlow } from './fx.js';

export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const center = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });

/** Final damage after the elemental matrix. Returns 0 for immunity. */
export function resolveDamage(kind, base, element) { return Math.round(base * multiplier(kind, element)); }

export class Projectile {
  constructor(o) {
    Object.assign(this, {
      x: 0, y: 0, vx: 0, vy: 0, r: 3, dmg: 1, element: EL.NEUTRAL, team: 'player', pierce: false, weak: true,
      life: 1.2, kind: 'small', color: PAL.cyan, grav: 0, burn: 0, melts: false, alive: true, hitSet: null, deflected: false, isBeam: false,
    }, o);
    if (this.pierce) this.hitSet = new Set();
  }
  get box() { return { x: this.x - this.r, y: this.y - this.r, w: this.r * 2, h: this.r * 2 }; }
  update(dt, game) {
    this.life -= dt; if (this.life <= 0) { this.alive = false; return; }
    this.vy += this.grav * dt; this.x += this.vx * dt; this.y += this.vy * dt;
    const lvl = game.level;
    if (this.melts) {
      const melted = lvl.meltBarriers(this.x - this.r - 8, this.y - this.r - 14, this.r * 2 + 16, this.r * 2 + 28);
      for (const m of melted) { game.fx.burst(m.x, m.y, PAL.hot, 14, 140, 0.6, 3, 200); game.fx.text(m.x, m.y - 10, 'MELTED', PAL.fire, 9); }
      if (melted.length) { game.fx.shake(0.2); }
    }
    if (this.kind === 'wave' && lvl.solidAtPx(this.x + Math.sign(this.vx) * 12, this.y - 10)) { this.alive = false; return; }
    if (this.kind !== 'wave' && !this.isBeam && lvl.solidAtPx(this.x, this.y)) {
      this.alive = false; game.fx.burst(this.x, this.y, this.color, 5, 80, 0.2, 2);
    }
    if (this.y > lvl.pxH + 40) this.alive = false;
  }
  draw(ctx, t) {
    const a = Math.atan2(this.vy, this.vx);
    if (this.kind === 'max') {
      drawGlow(ctx, this.x, this.y, this.r * 3.2, PAL.magenta, 0.9);
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
      ctx.fillStyle = PAL.white; ctx.fillRect(-this.r * 2.2, -this.r * 0.55, this.r * 3.2, this.r * 1.1);
      ctx.fillStyle = PAL.magenta; ctx.globalAlpha = 0.7; ctx.fillRect(-this.r * 3.5, -this.r, this.r * 4.5, this.r * 2); ctx.globalAlpha = 1;
      ctx.restore();
    } else if (this.kind === 'mid') {
      drawGlow(ctx, this.x, this.y, this.r * 3, PAL.cyan, 0.8);
      ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(this.x, this.y, this.r * 0.7, 0, Math.PI * 2); ctx.fill();
    } else if (this.kind === 'small') {
      drawGlow(ctx, this.x, this.y, 9, this.deflected ? PAL.ok : this.color, 0.7);
      ctx.fillStyle = PAL.white; ctx.fillRect(this.x - 3, this.y - 2, 6, 4);
    } else if (this.kind === 'plasma') {
      drawGlow(ctx, this.x, this.y, 14, PAL.hot, 0.9);
      ctx.fillStyle = PAL.fire; ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(this.x, this.y, this.r * 0.45, 0, Math.PI * 2); ctx.fill();
    } else if (this.kind === 'sniper') {
      drawGlow(ctx, this.x, this.y, 10, this.deflected ? PAL.ok : PAL.danger, 0.8);
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a); ctx.fillStyle = this.deflected ? PAL.ok : '#ffd0d8'; ctx.fillRect(-7, -1.5, 14, 3); ctx.restore();
    } else if (this.kind === 'ember') {
      drawGlow(ctx, this.x, this.y, 12, this.deflected ? PAL.ok : PAL.hot, 0.9);
      ctx.fillStyle = this.deflected ? PAL.ok : PAL.fire; ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2); ctx.fill();
    } else if (this.kind === 'wave') {
      // rolling floor fire wall
      const h = 34 + Math.sin(t * 30) * 4;
      drawGlow(ctx, this.x, this.y - h / 2, 30, PAL.hot, 0.9);
      ctx.fillStyle = PAL.fire; ctx.beginPath(); ctx.moveTo(this.x - 10, this.y); ctx.quadraticCurveTo(this.x, this.y - h * 1.2, this.x + 10, this.y); ctx.fill();
      ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.moveTo(this.x - 4, this.y); ctx.quadraticCurveTo(this.x, this.y - h * 0.6, this.x + 4, this.y); ctx.fill();
    } else if (this.kind === 'rain') {
      drawGlow(ctx, this.x, this.y, 12, PAL.hot, 0.8);
      ctx.fillStyle = PAL.fire; ctx.fillRect(this.x - 3, this.y - 10, 6, 14);
    }
  }
}

/** Pick the best target inside the lock-on cone in front of the player. */
export function findLockTarget(player, targets) {
  const c = center(player); const cos = Math.cos(BLASTER.lockConeDeg * Math.PI / 180);
  let best = null, bestScore = Infinity;
  for (const t of targets) {
    if (!t.alive || t.untargetable) continue;
    const tc = center(t); const dx = tc.x - c.x, dy = tc.y - c.y; const d = Math.hypot(dx, dy);
    if (d > BLASTER.lockRange || d < 1) continue;
    const dot = (dx * player.facing) / d;          // cos of angle to facing vector (facing,0)
    if (dot < cos) continue;
    const score = d * (2 - dot);                    // prefer close + centred
    if (score < bestScore) { bestScore = score; best = t; }
  }
  return best;
}

/** Apply a hit through the target's own handler, with shared feedback numbers. */
export function hitTarget(target, info, game) {
  const res = target.takeHit(info, game);
  return res;
}
