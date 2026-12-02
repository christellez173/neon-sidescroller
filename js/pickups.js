/**
 * pickups.js — in-level Blaster upgrade modules + health.
 *   upgrade:<id>  cyber-module (rapid | pierce | spread | overcharge) — applies instantly for the run
 *   capsule       big health refill (hidden behind an armored barrier — Plasma Launcher melts it)
 *   pellet        small health drop from enemies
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
  }
  update(dt, game) {
    this.t += dt; this.life -= dt; if (this.life <= 0) { this.alive = false; return; }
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
    } else {
      const big = this.type === 'capsule'; const s = big ? 7 : 4;
      drawGlow(ctx, cx, cy, big ? 18 : 10, PAL.ok, 0.6);
      ctx.fillStyle = PAL.chrome; ctx.fillRect(cx - s, cy - s, s * 2, s * 2);
      ctx.fillStyle = PAL.ok; ctx.fillRect(cx - s + 2, cy - s + 2, s * 2 - 4, s * 2 - 4);
      ctx.fillStyle = PAL.white; ctx.fillRect(cx - 1, cy - s + 3, 2, s * 2 - 6); ctx.fillRect(cx - s + 3, cy - 1, s * 2 - 6, 2);
    }
  }
}
