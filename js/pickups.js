/**
 * pickups.js — in-level Blaster upgrade modules + health.
 *   upgrade:<id>  cyber-module (rapid | pierce | spread | overcharge) — applies instantly for the run
 *   capsule       big health refill (hidden behind an armored barrier — Plasma Launcher melts it)
 *   pellet        small health drop from enemies
 *   shard         XP data shard dropped by enemies (bursts out, then homes to the player)
 *   cache         hidden data cache (secret): +30 XP, collected once per run
 */
import { PAL } from './config.js';
import { UPGRADES } from './elements.js';
import { overlap } from './combat.js';
import { drawGlow } from './fx.js';
import { sfx } from './audio.js';

export class Pickup {
  constructor(type, x, y, opts = {}) {
    this.type = type; this.x = x - 8; this.y = y - 8; this.w = 16; this.h = 16; this.alive = true; this.t = Math.random() * 6;
    this.id = opts.id || null; this.vx = 0; this.vy = type === 'pellet' ? -120 : 0; this.life = type === 'pellet' ? 8 : Infinity; this.label = opts.label || '';
    this.value = opts.value || 0;
    if (type === 'shard') { const a = -Math.PI / 2 + (Math.random() - 0.5) * 2.2, sp = 90 + Math.random() * 90; this.vx = Math.cos(a) * sp; this.vy = Math.sin(a) * sp; this.w = this.h = 10; this.x = x - 5; this.y = y - 5; this.life = 12; }
  }
  update(dt, game) {
    this.t += dt; this.life -= dt; if (this.life <= 0) { this.alive = false; return; }
    if (this.type === 'shard') {
      const p = game.player;
      if (this.t > 0.35 && p.alive) {   // home in on the player
        const dx = p.x + p.w / 2 - (this.x + 5), dy = p.y + p.h / 2 - (this.y + 5), d = Math.hypot(dx, dy) || 1, sp = 260 + this.t * 300;
        this.vx += (dx / d * sp - this.vx) * Math.min(1, dt * 8); this.vy += (dy / d * sp - this.vy) * Math.min(1, dt * 8);
      } else { this.vx *= 0.96; this.vy *= 0.96; }
      this.x += this.vx * dt; this.y += this.vy * dt;
      if (p.alive && overlap(this, p)) { this.alive = false; game.addXp(this.value); sfx.shard && sfx.shard(); game.fx.burst(this.x + 5, this.y + 5, PAL.cyan, 3, 60, 0.2, 2); }
      return;
    }
    if (this.type === 'pellet') { this.vy = Math.min(this.vy + 900 * dt, 400); this.vx = 0; game.level.moveBody(this, dt); }
    const p = game.player;
    if (p.alive && overlap(this, p)) this.collect(game);
  }
  collect(game) {
    this.alive = false; const p = game.player; const cx = this.x + 8, cy = this.y + 8;
    if (this.type === 'upgrade') {
      const u = UPGRADES[this.id]; p.upgrades.add(this.id);
      game.banner(u.name + ' ACQUIRED', u.desc, u.color);
      game.fx.burst(cx, cy, u.color, 20, 180, 0.6, 3); game.fx.ring(cx, cy, u.color, 40); game.fx.stop(0.08); game.fx.haptic(20);
      game.collected.add(this.key);
      sfx.pickup();
    } else if (this.type === 'cache') {
      game.collected.add(this.key); game.addXp(30);
      game.banner('DATA CACHE FOUND', 'Secret: +30 XP', PAL.cyan, 1.8);
      game.fx.burst(cx, cy, PAL.cyan, 24, 200, 0.6, 3); game.fx.ring(cx, cy, PAL.magenta, 36); sfx.pickup();
    } else {
      const heal = this.type === 'capsule' ? 16 : 4;
      p.hp = Math.min(p.maxHp, p.hp + heal); game.fx.text(cx, cy - 8, '+' + heal, PAL.ok, 10); game.fx.burst(cx, cy, PAL.ok, 10, 100, 0.4, 2); sfx.pickup();
    }
  }
  draw(ctx, time) {
    const cx = this.x + 8, cy = this.y + 8 + Math.sin(this.t * 3) * 3;
    if (this.type === 'upgrade') {
      const u = UPGRADES[this.id];
      drawGlow(ctx, cx, cy, 22 + Math.sin(this.t * 6) * 3, u.color, 0.7);
      ctx.save(); ctx.translate(cx, cy); ctx.rotate(this.t * 1.5);
      ctx.strokeStyle = u.color; ctx.lineWidth = 2; ctx.beginPath();
      for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; ctx[i ? 'lineTo' : 'moveTo'](Math.cos(a) * 9, Math.sin(a) * 9); }
      ctx.closePath(); ctx.stroke(); ctx.restore();
      ctx.fillStyle = PAL.bg0; ctx.fillRect(cx - 7, cy - 4, 14, 8);
      ctx.fillStyle = u.color; ctx.font = 'bold 6px monospace'; ctx.textAlign = 'center'; ctx.fillText(u.short, cx, cy + 2);
    } else if (this.type === 'shard' || this.type === 'cache') {
      const big = this.type === 'cache', s = big ? 9 : 3 + Math.min(2, this.value / 4), x = big ? cx : this.x + 5, y = big ? cy : this.y + 5;
      drawGlow(ctx, x, y, big ? 24 : 8, PAL.cyan, big ? 0.8 : 0.6);
      ctx.save(); ctx.translate(x, y); ctx.rotate(this.t * (big ? 1.2 : 6));
      ctx.fillStyle = big ? PAL.magenta : PAL.cyan; ctx.beginPath(); ctx.moveTo(0, -s); ctx.lineTo(s * 0.7, 0); ctx.lineTo(0, s); ctx.lineTo(-s * 0.7, 0); ctx.closePath(); ctx.fill();
      ctx.fillStyle = PAL.white; ctx.fillRect(-1, -s * 0.5, 2, s * 0.6); ctx.restore();
      if (big) { ctx.fillStyle = PAL.cyan; ctx.font = 'bold 6px monospace'; ctx.textAlign = 'center'; ctx.fillText('DATA', cx, cy - 13); }
    } else {
      const big = this.type === 'capsule'; const s = big ? 7 : 4;
      drawGlow(ctx, cx, cy, big ? 18 : 10, PAL.ok, 0.6);
      ctx.fillStyle = PAL.chrome; ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
      ctx.fillStyle = PAL.ok; ctx.fillRect(cx - s + 2, cy - s + 2, s * 2 - 4, s * 2 - 4);
      ctx.fillStyle = PAL.white; ctx.fillRect(cx - 1, cy - s + 3, 2, s * 2 - 6); ctx.fillRect(cx - s + 3, cy - 1, s * 2 - 6, 2);
    }
  }
}
