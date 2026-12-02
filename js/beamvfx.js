/**
 * beamvfx.js — charged-blast sprite VFX (Pixel Beam VFX Pack / Energy Cannon by Mr.GoldVN).
 * Loads a trimmed atlas of used frames and draws charge orbs, muzzle bursts, mid comets,
 * max beams, Naked flick waves and impacts. Procedural glow, trails and sparks layer on top.
 * Gameplay numbers (damage, speed, hitbox, charge times) stay in player.js / config.js.
 */
import { PAL } from './config.js';
import { drawGlow } from './fx.js';

export const beamVfx = { ready: false, failed: false, img: null, meta: null, tints: new Map() };

export function loadBeamVfx(base = 'assets/sprites/chargeblast/') {
  return fetch(base + 'chargeblast.json').then((r) => { if (!r.ok) throw new Error('vfx json ' + r.status); return r.json(); })
    .then((meta) => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => { beamVfx.img = img; beamVfx.meta = meta; beamVfx.ready = true; res(); };
      img.onerror = () => rej(new Error('vfx png'));
      img.src = base + meta.image;
    }))
    .catch((e) => { beamVfx.failed = true; console.warn('[beamvfx] atlas unavailable, procedural fallback:', e.message); });
}

export const vfxReady = () => beamVfx.ready;

/** Recolour cache: 'cyan' = original, 'magenta' / 'white' = channel-swapped tints. */
function tinted(kind) {
  if (kind === 'cyan' || !kind) return beamVfx.img;
  let c = beamVfx.tints.get(kind); if (c) return c;
  const img = beamVfx.img;
  c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  const id = g.getImageData(0, 0, c.width, c.height), d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i + 3] < 8) continue;
    const r = d[i], gb = d[i + 1], b = d[i + 2];
    if (kind === 'magenta') { d[i] = Math.min(255, b); d[i + 1] = Math.round(gb * 0.28); d[i + 2] = Math.min(255, r * 0.35 + b); }
    else { /* white-hot: lift toward white, keep a cyan/magenta hint in the rim */
      const l = Math.max(r, gb, b);
      d[i] = Math.min(255, 40 + l + r * 0.2);
      d[i + 1] = Math.min(255, 40 + l);
      d[i + 2] = Math.min(255, 40 + l + b * 0.15);
    }
  }
  g.putImageData(id, 0, 0);
  beamVfx.tints.set(kind, c); return c;
}

export function tierTint(tier) { return tier >= 2 ? 'white' : 'cyan'; }
export function tierColor(tier) { return tier >= 2 ? PAL.white : tier === 1 ? PAL.cyan : PAL.cyanDim; }
export function tierGlow(tier) { return tier >= 2 ? PAL.magenta : PAL.cyan; }

export function vfxFrame(anim, t) {
  const a = beamVfx.meta.anims[anim]; if (!a) return 0;
  const n = a.frames.length, i = Math.floor(Math.max(0, t) * a.fps);
  return a.loop ? i % n : Math.min(n - 1, i);
}

/**
 * Draw one VFX frame with its origin at (x, y), rotated by `angle` (radians, 0 = right),
 * flipped/scaled. `tint` is 'cyan' | 'magenta' | 'white'.
 */
export function drawVfx(ctx, anim, f, x, y, angle = 0, scale = 1, tint = 'cyan', alpha = 1, additive = true) {
  if (!beamVfx.ready) return;
  const a = beamVfx.meta.anims[anim]; if (!a) return;
  const fr = a.frames[f] || a.frames[0], src = tinted(tint);
  ctx.save();
  ctx.translate(Math.round(x), Math.round(y));
  ctx.rotate(angle);
  ctx.scale(scale, scale);
  ctx.globalAlpha = alpha;
  if (additive) ctx.globalCompositeOperation = 'lighter';
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, fr.x, fr.y, fr.w, fr.h, Math.round(-fr.ox), Math.round(-fr.oy), fr.w, fr.h);
  ctx.restore();
}

/** Charging: sprite orb + inward spiral (particles are spawned by the player). */
export function drawCharge(ctx, x, y, charge, tier, time, fists = false) {
  const col = tierGlow(tier), tint = tier >= 2 ? 'white' : tier === 1 ? 'magenta' : 'cyan';
  const pulse = 1 + Math.sin(time * (10 + tier * 4)) * (0.06 + tier * 0.03);
  const scale = (0.7 + tier * 0.28 + Math.min(1, charge) * 0.15) * pulse * (fists ? 0.95 : 1);
  drawGlow(ctx, x, y, 10 + tier * 8 + pulse * 4, col, 0.55 + tier * 0.15);
  if (tier >= 2) drawGlow(ctx, x, y, 8 + pulse * 3, PAL.white, 0.85);
  if (!beamVfx.ready) {
    ctx.save(); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = tier >= 2 ? PAL.white : col;
    ctx.beginPath(); ctx.arc(x, y, 3 + tier * 2.5 * pulse, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    return;
  }
  const ct = beamVfx.meta.anims.charge, midT = beamVfx.meta.anims.charge.frames.length / ct.fps;
  if (charge < midT && tier < 2) drawVfx(ctx, 'charge', vfxFrame('charge', charge), x, y, 0, scale, tint, 0.95, true);
  else drawVfx(ctx, 'orb', vfxFrame('orb', time), x, y, 0, scale, tint, 0.95, true);
  if (tier >= 2) { // cyan/magenta rim around the white-hot core
    drawVfx(ctx, 'orb', vfxFrame('orb', time + 0.08), x, y, 0, scale * 1.12, 'magenta', 0.45, true);
    drawVfx(ctx, 'orb', vfxFrame('orb', time), x, y, 0, scale * 0.72, 'white', 0.9, true);
  }
}

export function drawMuzzle(ctx, x, y, angle, k, tier, fists = false) {
  const tint = tier >= 2 ? 'magenta' : 'cyan';
  const scale = (tier >= 2 ? 1.05 : 0.85) * (0.65 + k * 0.5);
  drawGlow(ctx, x, y, (tier >= 2 ? 22 : 14) * k, tierGlow(tier), 0.8);
  drawGlow(ctx, x, y, 6 * k, PAL.white, 0.85);
  if (beamVfx.ready) {
    const a = beamVfx.meta.anims.muzzle;
    const f = Math.min(a.frames.length - 1, Math.floor((1 - k) * a.frames.length));
    drawVfx(ctx, 'muzzle', f, x, y, angle, scale * (fists ? 0.8 : 1), tint, Math.min(1, 0.35 + k), true);
  }
}

/** Mid comet (or Naked flick wave) with a short afterimage trail. */
export function drawMidShot(ctx, p, t) {
  const fists = p.flick, ang = Math.atan2(p.vy, p.vx);
  const scale = fists ? 0.55 : 0.8;
  const anim = fists ? 'flick' : 'mid';
  const dx = Math.cos(ang) * (fists ? 6 : 16), dy = Math.sin(ang) * (fists ? 6 : 16);
  p = { ...p, x: p.x + dx, y: p.y + dy };
  if (p.trail) {
    for (let i = 0; i < p.trail.length; i++) {
      const q = p.trail[i], a = (i + 1) / (p.trail.length + 1);
      if (beamVfx.ready) drawVfx(ctx, anim, vfxFrame(anim, t + i * 0.04), q.x, q.y, q.a ?? ang, scale * (0.6 + a * 0.3), 'cyan', 0.18 + a * 0.25, true);
      else drawGlow(ctx, q.x, q.y, 8 * a, PAL.cyan, 0.4 * a);
    }
  }
  drawGlow(ctx, p.x, p.y, p.r * 2.4, PAL.cyan, 0.65);
  if (beamVfx.ready) drawVfx(ctx, anim, vfxFrame(anim, t), p.x, p.y, ang, scale, 'cyan', 0.95, true);
  else { ctx.fillStyle = PAL.white; ctx.beginPath(); ctx.arc(p.x, p.y, p.r * 0.7, 0, Math.PI * 2); ctx.fill(); }
}

/** Max beam (or Naked max flick): thick core, additive outer glow, wobbling edges, spark shed by caller. */
export function drawMaxShot(ctx, p, t) {
  const fists = p.flick, ang = Math.atan2(p.vy, p.vx);
  const scale = (p.r > 12 ? 1.05 : 0.92) * (fists ? 0.62 : 1);
  const wobble = 1 + Math.sin(t * 28 + (p._w0 || 0)) * 0.05;
  const anim = fists ? 'flick' : 'beam';
  const dx = Math.cos(ang) * (fists ? 10 : 22), dy = Math.sin(ang) * (fists ? 10 : 22);
  p = { ...p, x: p.x + dx, y: p.y + dy };
  if (p.trail) {
    for (let i = 0; i < p.trail.length; i++) {
      const q = p.trail[i], a = (i + 1) / (p.trail.length + 1);
      if (beamVfx.ready) drawVfx(ctx, anim, vfxFrame(anim, t + i * 0.03), q.x, q.y, q.a ?? ang, scale * (0.7 + a * 0.2) * wobble, 'magenta', 0.12 + a * 0.22, true);
    }
  }
  drawGlow(ctx, p.x, p.y, p.r * 2.8, PAL.magenta, 0.7);
  drawGlow(ctx, p.x, p.y, p.r * 1.2, PAL.white, 0.55);
  if (beamVfx.ready) {
    drawVfx(ctx, anim, vfxFrame(anim, t), p.x, p.y, ang, scale * 1.06 * wobble, 'magenta', 0.4, true);
    drawVfx(ctx, anim, vfxFrame(anim, t), p.x, p.y, ang, scale * wobble, fists ? 'magenta' : 'cyan', 0.95, true);
    // tight white-hot core
    drawVfx(ctx, anim, vfxFrame(anim, t), p.x, p.y, ang, scale * 0.55 * wobble, 'white', 0.7, true);
  } else {
    ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(ang); ctx.globalCompositeOperation = 'lighter';
    ctx.fillStyle = PAL.magenta; ctx.globalAlpha = 0.7; ctx.fillRect(-p.r * 3.5, -p.r, p.r * 4.5, p.r * 2);
    ctx.globalAlpha = 1; ctx.fillStyle = PAL.white; ctx.fillRect(-p.r * 2.2, -p.r * 0.55, p.r * 3.2, p.r * 1.1);
    ctx.restore();
  }
}

/** One-shot impact animation stored on FX (`fx.anims`). */
export function spawnImpact(fx, x, y, tier, flick = false) {
  const col = tierGlow(tier);
  fx.ring(x, y, col, tier >= 2 ? 36 : 24);
  fx.ring(x, y, PAL.white, tier >= 2 ? 18 : 12);
  fx.burst(x, y, col, tier >= 2 ? 14 : 8, 160, 0.4, 3, 80, true);
  fx.burst(x, y, PAL.white, 6, 90, 0.25, 2, 40, true);
  if (beamVfx.ready) {
    const anim = flick ? 'flickimpact' : 'impact';
    fx.anims.push({ anim, t: 0, x, y, angle: 0, scale: tier >= 2 ? 1.15 : 0.9, tint: tier >= 2 ? 'white' : 'cyan', life: (beamVfx.meta.anims[anim].frames.length / beamVfx.meta.anims[anim].fps) + 0.02 });
  }
}

export function drawVfxAnims(ctx, fx) {
  if (!beamVfx.ready) return;
  for (const a of fx.anims) {
    const k = Math.max(0, a.life);
    drawVfx(ctx, a.anim, vfxFrame(a.anim, a.t), a.x, a.y, a.angle || 0, a.scale || 1, a.tint || 'cyan', Math.min(1, k * 8), true);
  }
}
