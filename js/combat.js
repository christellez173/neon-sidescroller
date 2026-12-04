/**
 * combat.js — projectiles, damage resolution, lock-on targeting, sword hit checks.
 * Everything that can be hit implements the Hittable shape:
 *   { kind, x, y, w, h, alive, takeHit(info, game) -> 'hit' | 'blocked' | 'immune' }
 * where info = { dmg, element, dir, source, burn, stun, isSword, isBeam }.
 */
import { BLASTER, PAL } from './config.js';
import { EL, multiplier } from './elements.js';
import { drawGlow } from './fx.js';
import { drawMidShot, drawMaxShot, spawnImpact } from './beamvfx.js';
import { drawSprite, frameIdx, atlasReady } from './esprites.js';

export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const center = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });

/** Final damage after the elemental matrix. Returns 0 for immunity. */
export function resolveDamage(kind, base, element) { return Math.round(base * multiplier(kind, element)); }

/** Jagged lightning polyline through `pts` (deterministic per-frame jitter from time). */
export function drawLightning(ctx, pts, t, alpha = 1) {
  if (!pts || pts.length < 2) return;
  const out = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const dx = b.x - a.x, dy = b.y - a.y, len = Math.hypot(dx, dy) || 1, nx = -dy / len, ny = dx / len;
    const n = Math.max(2, Math.min(8, Math.round(len / 14)));
    for (let k = 1; k < n; k++) {
      const f = k / n, j = Math.sin(t * 70 + i * 3.1 + k * 7.7) * 5 + Math.sin(t * 113 + k * 2.3) * 2.5;
      out.push({ x: a.x + dx * f + nx * j, y: a.y + dy * f + ny * j });
    }
    out.push(b);
  }
  ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, alpha)); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.globalCompositeOperation = 'lighter';
  for (const [w, col] of [[7, 'rgba(255,190,40,0.35)'], [3.5, '#ffe14a'], [1.5, '#ffffff']]) {
    ctx.strokeStyle = col; ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(out[0].x, out[0].y);
    for (let i = 1; i < out.length; i++) ctx.lineTo(out[i].x, out[i].y);
    ctx.stroke();
  }
  ctx.restore();
}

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
    if (this.trail) {
      this._trailT = (this._trailT || 0) + dt;
      if (this._trailT > 0.018) {
        this._trailT = 0;
        this.trail.push({ x: this.x, y: this.y, a: Math.atan2(this.vy, this.vx) });
        if (this.trail.length > (this.kind === 'max' ? 6 : 4)) this.trail.shift();
      }
    }
    if (this.kind === 'max') {
      this.sparkT = (this.sparkT || 0) + dt;
      if (this.sparkT > 0.045) {
        this.sparkT = 0;
        const a0 = Math.atan2(this.vy, this.vx), a = a0 + (Math.random() - 0.5) * 1.1;
        game.fx.spawn(this.x - Math.cos(a0) * 18, this.y - Math.sin(a0) * 18, Math.cos(a) * 50, Math.sin(a) * 70 - 20, 0.22, Math.random() < 0.5 ? PAL.magenta : PAL.white, 2, 70, true);
      }
    }
    const lvl = game.level;
    if (this.melts) {
      const melted = lvl.meltBarriers(this.x - this.r - 8, this.y - this.r - 14, this.r * 2 + 16, this.r * 2 + 28);
      for (const m of melted) { game.fx.burst(m.x, m.y, PAL.hot, 14, 140, 0.6, 3, 200); game.fx.text(m.x, m.y - 10, 'MELTED', PAL.fire, 9); }
      if (melted.length) { game.fx.shake(0.2); }
    }
    if (this.kind === 'wave' && lvl.solidAtPx(this.x + Math.sign(this.vx) * 12, this.y - 10)) { this.alive = false; return; }
    if (this.kind !== 'wave' && this.kind !== 'debris' && this.kind !== 'zap' && !this.isBeam && lvl.solidAtPx(this.x, this.y)) {
      this.alive = false;
      if (this.kind === 'mid' || this.kind === 'max') spawnImpact(game.fx, this.x, this.y, this.kind === 'max' ? 2 : 1, this.flick);
      else game.fx.burst(this.x, this.y, this.color, 5, 80, 0.2, 2);
    } else if (this.isBeam && lvl.solidAtPx(this.x, this.y)) {
      const tile = (this.x / 24 | 0) + ',' + (this.y / 24 | 0);
      if (this._wallTile !== tile) { this._wallTile = tile; spawnImpact(game.fx, this.x, this.y, 2, this.flick); }
    }
    if (this.y > lvl.pxH + 40) this.alive = false;
  }
  draw(ctx, t) {
    const a = Math.atan2(this.vy, this.vx);
    if (this.kind === 'max') {
      drawMaxShot(ctx, this, t);
    } else if (this.kind === 'mid') {
      drawMidShot(ctx, this, t);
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
    } else if (this.kind === 'tshot') {
      // turret plasma round (Warped City "shot" frames)
      drawGlow(ctx, this.x, this.y, 10, this.deflected ? PAL.ok : PAL.fire, 0.7);
      if (!(atlasReady('enemies') && drawSprite(ctx, 'enemies', 'shot', frameIdx('enemies', 'shot', t), this.x, this.y, { rot: a, tint: this.deflected ? PAL.ok : null }))) {
        ctx.fillStyle = PAL.fire; ctx.fillRect(this.x - 4, this.y - 2, 8, 4);
      }
    } else if (this.kind === 'shell') {
      drawGlow(ctx, this.x, this.y, 14, PAL.danger, 0.85);
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
      ctx.fillStyle = '#3a1520'; ctx.fillRect(-8, -4, 14, 8); ctx.fillStyle = PAL.danger; ctx.fillRect(2, -3, 6, 6); ctx.fillStyle = PAL.white; ctx.fillRect(5, -1, 3, 2);
      ctx.restore();
    } else if (this.kind === 'shock') {
      const h = 14 + Math.sin(t * 40) * 3;
      drawGlow(ctx, this.x, this.y, 18, PAL.fire, 0.8);
      ctx.fillStyle = PAL.fire; ctx.beginPath(); ctx.moveTo(this.x - 9, this.y + 8); ctx.lineTo(this.x, this.y + 8 - h); ctx.lineTo(this.x + 9, this.y + 8); ctx.fill();
      ctx.fillStyle = PAL.white; ctx.fillRect(this.x - 2, this.y + 2, 4, 6);
    } else if (this.kind === 'crescent') {
      // flaming crescent slash (visual radius = hit radius r)
      const dir = Math.sign(this.vx) || 1;
      drawGlow(ctx, this.x, this.y, this.r * 2.2, PAL.hot, 0.55);
      ctx.save(); ctx.translate(this.x, this.y); ctx.scale(dir, 1);
      ctx.lineCap = 'butt';
      ctx.strokeStyle = PAL.fire; ctx.lineWidth = 7; ctx.beginPath(); ctx.arc(-this.r * 0.5, 0, this.r * 1.05, -1.15, 1.15); ctx.stroke();
      ctx.strokeStyle = '#ffe9a8'; ctx.lineWidth = 3; ctx.beginPath(); ctx.arc(-this.r * 0.5, 0, this.r * 1.05, -1.05, 1.05); ctx.stroke();
      ctx.restore();
    } else if (this.kind === 'rain' || this.kind === 'slag') {
      drawGlow(ctx, this.x, this.y, 12, PAL.hot, 0.8);
      ctx.fillStyle = this.kind === 'slag' ? '#ff6a2b' : PAL.fire; ctx.fillRect(this.x - 3, this.y - 10, 6, 14);
      if (this.kind === 'slag') { ctx.fillStyle = '#ffe14a'; ctx.fillRect(this.x - 1, this.y - 6, 2, 6); }
    } else if (this.kind === 'car') {
      drawGlow(ctx, this.x, this.y, 22, PAL.hot, 0.35);
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(a);
      ctx.fillStyle = '#2a3038'; ctx.fillRect(-14, -7, 28, 14);
      ctx.fillStyle = '#1a1e24'; ctx.fillRect(-12, 4, 6, 5); ctx.fillRect(6, 4, 6, 5);
      ctx.fillStyle = PAL.fire; ctx.fillRect(8, -4, 5, 3);
      ctx.restore();
    } else if (this.kind === 'debris') {
      // rolling scrap chunk dragged by the magnet (floor level)
      drawGlow(ctx, this.x, this.y, 16, '#ff8a2b', 0.35);
      ctx.save(); ctx.translate(this.x, this.y); ctx.rotate(t * 6 * (Math.sign(this.vx) || 1));
      ctx.fillStyle = '#3a3230'; ctx.fillRect(-7, -6, 14, 12);
      ctx.strokeStyle = '#8a7a6a'; ctx.lineWidth = 1.5; ctx.strokeRect(-7, -6, 14, 12);
      ctx.fillStyle = '#ff8a2b'; ctx.fillRect(-2, -2, 4, 4);
      ctx.restore();
    } else if (this.kind === 'zap') {
      // visual-only lightning segment (player arc whip trail / chain arcs)
      drawLightning(ctx, this.pts, t, this.life / (this.maxLife || 0.25));
    } else if (this.kind === 'arc') {
      // Arc-Lightning Whip head: crackling bolt with a jagged tail
      const dir = Math.sign(this.vx) || 1;
      drawLightning(ctx, [{ x: this.x - dir * 46, y: this.y }, { x: this.x - dir * 30, y: this.y + Math.sin(t * 60) * 6 }, { x: this.x - dir * 15, y: this.y - Math.sin(t * 50) * 5 }, { x: this.x, y: this.y }], t, 1);
      drawGlow(ctx, this.x, this.y, 20, '#ffe14a', 0.9);
      ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.arc(this.x, this.y, 3.5, 0, Math.PI * 2); ctx.fill();
    } else if (this.kind === 'flame') {
      drawGlow(ctx, this.x, this.y, this.r * 1.6, PAL.hot, 0.85);
      ctx.fillStyle = PAL.fire; ctx.beginPath(); ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe9a8'; ctx.beginPath(); ctx.arc(this.x, this.y, this.r * 0.45, 0, Math.PI * 2); ctx.fill();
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
