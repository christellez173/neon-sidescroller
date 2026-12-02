/**
 * fx.js — game-feel layer: hit-stop, trauma screen shake, pooled particles,
 * additive glow sprites, floating text, and dash afterimages.
 */
import { FEEL } from './config.js';

const glowCache = new Map();
/** Pre-rendered radial glow (cheap alternative to ctx.shadowBlur on mobile GPUs). */
export function glowSprite(color) {
  let c = glowCache.get(color); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d');
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, color); grd.addColorStop(0.35, color + '88'); grd.addColorStop(1, color + '00');
  g.fillStyle = grd; g.fillRect(0, 0, 64, 64); glowCache.set(color, c); return c;
}
export function drawGlow(ctx, x, y, r, color, alpha = 1) {
  const prev = ctx.globalCompositeOperation; ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = alpha;
  ctx.drawImage(glowSprite(color), x - r, y - r, r * 2, r * 2);
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = prev;
}

export class FX {
  constructor() {
    this.hitstop = 0; this.trauma = 0; this.shakeX = 0; this.shakeY = 0;
    this.particles = []; this.texts = []; this.afterimages = []; this.flash = 0; this.flashColor = '#fff';
    this.pool = []; this.slowK = 1; this.slowT = 0; this.kickX = 0; this.kickY = 0; this.anims = []; this.sprAnims = [];
  }
  /** Freeze simulation for `t` seconds (keeps the max, never stacks). */
  stop(t) { this.hitstop = Math.max(this.hitstop, t); }
  shake(amount) { this.trauma = Math.min(1, this.trauma + amount); }
  kick(dx, dy) { this.kickX += dx; this.kickY += dy; }
  /** Real-time slow-motion beat (perfect dodge). GameScene scales its dt by slowK while slowT > 0. */
  slow(k, t) { this.slowK = k; this.slowT = Math.max(this.slowT, t); }
  screenFlash(color = '#fff', a = 0.6) { this.flash = a; this.flashColor = color; }
  haptic(ms) { try { navigator.vibrate && navigator.vibrate(ms); } catch (e) {} }

  spawn(x, y, vx, vy, life, color, size = 2, grav = 0, glow = false) {
    const p = this.pool.pop() || {};
    p.x = x; p.y = y; p.vx = vx; p.vy = vy; p.life = p.max = life; p.color = color; p.size = size; p.grav = grav; p.glow = glow;
    this.particles.push(p);
  }
  burst(x, y, color, n = 10, speed = 160, life = 0.4, size = 2, grav = 0, glow = true) {
    for (let i = 0; i < n; i++) { const a = Math.random() * Math.PI * 2, s = speed * (0.3 + Math.random() * 0.7); this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s, life * (0.6 + Math.random() * 0.6), color, size, grav, glow); }
  }
  sparks(x, y, dir, color, n = 6) {
    for (let i = 0; i < n; i++) { const a = (dir > 0 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.6; const s = 120 + Math.random() * 180; this.spawn(x, y, Math.cos(a) * s, Math.sin(a) * s - 40, 0.25 + Math.random() * 0.2, color, 2, 500, true); }
  }
  explosion(x, y, scale = 1) {
    this.burst(x, y, '#ffb02b', 16 * scale, 220 * scale, 0.5, 3, 0, true);
    this.burst(x, y, '#ff2bd6', 8 * scale, 140 * scale, 0.6, 2, 0, true);
    this.ring(x, y, '#ffffff', 34 * scale);
  }
  /** One-shot atlas animation (esprites.js), e.g. enemy explosions. */
  sprite(atlas, name, x, y, scale = 1, opts = {}) { this.sprAnims.push({ atlas, name, x, y, scale, t: 0, ...opts }); }
  ring(x, y, color, r) { this.particles.push({ ring: true, x, y, r, life: 0.3, max: 0.3, color }); }
  text(x, y, str, color = '#fff', size = 10, life = 0.9) { this.texts.push({ x, y, str, color, size, life, max: life }); }
  afterimage(snapshot) { this.afterimages.push({ ...snapshot, life: 0.22, max: 0.22 }); }

  /** Real-time update (runs even during hit-stop so shake/particles stay alive). */
  update(dt, frozen) {
    this.trauma = Math.max(0, this.trauma - FEEL.shakeDecay * dt);
    const s = FEEL.shakeMaxPx * this.trauma * this.trauma;
    this.shakeX = (Math.random() * 2 - 1) * s; this.shakeY = (Math.random() * 2 - 1) * s;
    this.flash = Math.max(0, this.flash - dt * 2.5);
    const kd = Math.min(1, (FEEL.kick ? FEEL.kick.decay : 16) * dt);
    this.kickX += (0 - this.kickX) * kd; this.kickY += (0 - this.kickY) * kd;
    if (!frozen) {
      for (let i = this.anims.length - 1; i >= 0; i--) {
        const a = this.anims[i]; a.t += dt; a.life -= dt;
        if (a.life <= 0) this.anims.splice(i, 1);
      }
      for (let i = this.sprAnims.length - 1; i >= 0; i--) { const a = this.sprAnims[i]; a.t += dt; if (a.t > (a.dur || 0.5)) this.sprAnims.splice(i, 1); }
    }
    if (frozen) return;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i]; p.life -= dt;
      if (p.life <= 0) { this.particles[i] = this.particles[this.particles.length - 1]; this.particles.pop(); if (!p.ring) this.pool.push(p); continue; }
      if (!p.ring) { p.vy += p.grav * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
    }
    for (let i = this.texts.length - 1; i >= 0; i--) { const t = this.texts[i]; t.life -= dt; t.y -= 20 * dt; if (t.life <= 0) this.texts.splice(i, 1); }
    for (let i = this.afterimages.length - 1; i >= 0; i--) { const a = this.afterimages[i]; a.life -= dt; if (a.life <= 0) this.afterimages.splice(i, 1); }
  }
  drawParticles(ctx) {
    for (const p of this.particles) {
      const k = p.life / p.max;
      if (p.ring) {
        ctx.globalAlpha = k; ctx.strokeStyle = p.color; ctx.lineWidth = 3 * k + 0.5;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.r * (1 - k * 0.8), 0, Math.PI * 2); ctx.stroke(); continue;
      }
      if (p.glow) drawGlow(ctx, p.x, p.y, p.size * 3, p.color, k * 0.7);
      ctx.globalAlpha = k; ctx.fillStyle = p.color; ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }
  drawTexts(ctx) {
    ctx.textAlign = 'center';
    for (const t of this.texts) {
      ctx.globalAlpha = Math.min(1, t.life / t.max * 2); ctx.font = `bold ${t.size}px monospace`;
      ctx.fillStyle = '#000'; ctx.fillText(t.str, t.x + 1, t.y + 1); ctx.fillStyle = t.color; ctx.fillText(t.str, t.x, t.y);
    }
    ctx.globalAlpha = 1;
  }
}
