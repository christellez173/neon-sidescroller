/**
 * level.js — tile map, AABB-vs-grid physics, and procedural level art.
 * Tiles: 0 empty, 1 solid, 2 spikes (hazard), 3 armored barrier (solid, melts to THERMAL),
 *        4 boss gate (solid only while the arena is locked)
 * Static tiles are pre-rendered once into an offscreen canvas (one drawImage per frame).
 */
import { TILE as T, PAL } from './config.js';

export const TILE_EMPTY = 0, TILE_SOLID = 1, TILE_SPIKE = 2, TILE_BARRIER = 3, TILE_GATE = 4;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class Level {
  constructor(w, h) {
    this.w = w; this.h = h;
    this.data = new Uint8Array(w * h);
    this.spawns = []; this.pickups = []; this.checkpoints = [];
    this.gateLocked = false;
    this.arena = null; // {x0, x1} in px
    this.art = null;
  }
  idx(tx, ty) { return ty * this.w + tx; }
  get(tx, ty) {
    if (tx < 0 || tx >= this.w) return TILE_SOLID;
    if (ty >= this.h) return TILE_EMPTY;
    if (ty < 0) ty = 0; // walls extend upward so you can't leave the map over the top
    return this.data[this.idx(tx, ty)];
  }
  set(tx, ty, v) { if (tx >= 0 && tx < this.w && ty >= 0 && ty < this.h) this.data[this.idx(tx, ty)] = v; }
  rect(x0, y0, x1, y1, v = TILE_SOLID) { for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) this.set(x, y, v); }
  solid(tx, ty) {
    const t = this.get(tx, ty);
    if (ty < 0 && t !== TILE_SOLID) return false;
    return t === TILE_SOLID || t === TILE_BARRIER || (t === TILE_GATE && this.gateLocked);
  }
  solidAtPx(px, py) { return this.solid(Math.floor(px / T), Math.floor(py / T)); }
  get pxW() { return this.w * T; }
  get pxH() { return this.h * T; }

  /** Move an AABB body {x,y,w,h,vx,vy} through the grid, axis-separated. Sets onGround/hitWall/hitCeil. */
  moveBody(e, dt) {
    e.hitWall = 0; e.hitCeil = false;
    e.x += e.vx * dt;
    const top = Math.floor(e.y / T), bot = Math.floor((e.y + e.h - 0.01) / T);
    if (e.vx > 0) {
      const tx = Math.floor((e.x + e.w) / T);
      for (let ty = top; ty <= bot; ty++) if (this.solid(tx, ty)) { e.x = tx * T - e.w; e.vx = 0; e.hitWall = 1; break; }
    } else if (e.vx < 0) {
      const tx = Math.floor(e.x / T);
      for (let ty = top; ty <= bot; ty++) if (this.solid(tx, ty)) { e.x = (tx + 1) * T; e.vx = 0; e.hitWall = -1; break; }
    }
    e.y += e.vy * dt;
    e.onGround = false;
    const l = Math.floor(e.x / T), r = Math.floor((e.x + e.w - 0.01) / T);
    if (e.vy >= 0) {
      const ty = Math.floor((e.y + e.h) / T);
      for (let tx = l; tx <= r; tx++) if (this.solid(tx, ty)) { e.y = ty * T - e.h; e.vy = 0; e.onGround = true; break; }
    } else {
      const ty = Math.floor(e.y / T);
      for (let tx = l; tx <= r; tx++) if (this.solid(tx, ty)) { e.y = (ty + 1) * T; e.vy = 0; e.hitCeil = true; break; }
    }
  }
  /** Is there a wall flush against the body on side dir (-1/1)? Checks the body's middle band only. */
  wallContact(e, dir) {
    const px = dir > 0 ? e.x + e.w + 1 : e.x - 1;
    const tx = Math.floor(px / T);
    const y0 = Math.floor((e.y + 6) / T), y1 = Math.floor((e.y + e.h - 6) / T);
    for (let ty = y0; ty <= y1; ty++) if (this.solid(tx, ty)) return true;
    return false;
  }
  /** Does the rect overlap spikes? (spikes occupy the lower 60% of their tile) */
  touchesSpike(x, y, w, h) {
    const l = Math.floor(x / T), r = Math.floor((x + w - 0.01) / T), t = Math.floor(y / T), b = Math.floor((y + h - 0.01) / T);
    for (let ty = t; ty <= b; ty++) for (let tx = l; tx <= r; tx++) {
      if (this.get(tx, ty) === TILE_SPIKE && y + h > ty * T + T * 0.4) return true;
    }
    return false;
  }
  /** Melt armored barrier tiles overlapping a rect. Returns list of melted tile centers. */
  meltBarriers(x, y, w, h) {
    const out = [];
    const l = Math.floor(x / T), r = Math.floor((x + w) / T), t = Math.floor(y / T), b = Math.floor((y + h) / T);
    const stack = [];
    for (let ty = t; ty <= b; ty++) for (let tx = l; tx <= r; tx++) if (this.get(tx, ty) === TILE_BARRIER) stack.push([tx, ty]);
    // heat spreads: the whole connected armored barrier melts
    while (stack.length) {
      const [tx, ty] = stack.pop();
      if (ty < 0 || ty >= this.h || this.get(tx, ty) !== TILE_BARRIER) continue;
      this.set(tx, ty, TILE_EMPTY); out.push({ x: tx * T + T / 2, y: ty * T + T / 2 });
      stack.push([tx + 1, ty], [tx - 1, ty], [tx, ty + 1], [tx, ty - 1]);
    }
    return out;
  }

  // ---------------------------------------------------------------- art
  buildArt() {
    const c = document.createElement('canvas'); c.width = this.pxW; c.height = this.pxH;
    const g = c.getContext('2d'); const R = rng(1337);
    for (let ty = 0; ty < this.h; ty++) for (let tx = 0; tx < this.w; tx++) {
      const t = this.data[this.idx(tx, ty)], x = tx * T, y = ty * T;
      if (t === TILE_SOLID) {
        const open = (dx, dy) => { const n = this.get(tx + dx, ty + dy); return !(n === TILE_SOLID); };
        g.fillStyle = (tx + ty) % 2 ? PAL.slate : '#181c2d'; g.fillRect(x, y, T, T);
        g.fillStyle = PAL.slate2; g.fillRect(x + 2, y + 2, T - 4, 1); g.fillRect(x + 2, y + 2, 1, T - 4);
        g.fillStyle = '#10131f'; g.fillRect(x + 2, y + T - 3, T - 4, 1); g.fillRect(x + T - 3, y + 2, 1, T - 4);
        if (R() < 0.25) { g.fillStyle = PAL.chromeDark; g.fillRect(x + 4, y + 4, 2, 2); g.fillRect(x + T - 6, y + 4, 2, 2); g.fillRect(x + 4, y + T - 6, 2, 2); g.fillRect(x + T - 6, y + T - 6, 2, 2); }
        if (R() < 0.06) { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#111' : '#d9a400'; g.fillRect(x + 4 + i * 4, y + 10, 4, 4); } }
        if (R() < 0.05) { g.fillStyle = PAL.magentaDim; g.fillRect(x + 6, y + 6, T - 12, 2); }
        if (open(0, -1)) { g.fillStyle = PAL.chrome; g.fillRect(x, y, T, 2); g.fillStyle = PAL.cyan; g.fillRect(x, y + 2, T, 1); g.fillStyle = 'rgba(25,240,255,0.25)'; g.fillRect(x, y + 3, T, 2); }
        if (open(-1, 0)) { g.fillStyle = PAL.chromeDark; g.fillRect(x, y, 1, T); }
        if (open(1, 0)) { g.fillStyle = PAL.chromeDark; g.fillRect(x + T - 1, y, 1, T); }
        if (open(0, 1)) { g.fillStyle = PAL.magentaDim; g.fillRect(x, y + T - 1, T, 1); }
      } else if (t === TILE_SPIKE) {
        for (let i = 0; i < 3; i++) {
          const sx = x + i * 8;
          g.fillStyle = PAL.chromeDark; g.beginPath(); g.moveTo(sx, y + T); g.lineTo(sx + 4, y + 9); g.lineTo(sx + 8, y + T); g.fill();
          g.fillStyle = PAL.chrome; g.beginPath(); g.moveTo(sx + 2, y + T); g.lineTo(sx + 4, y + 9); g.lineTo(sx + 5, y + T); g.fill();
          g.fillStyle = PAL.magenta; g.fillRect(sx + 3, y + 9, 2, 2);
        }
      }
    }
    this.art = c;
  }
  /** Dynamic tiles (barriers, gates) drawn every frame. */
  drawDynamic(ctx, cam, time) {
    const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(this.w - 1, Math.floor((cam.x + cam.w) / T) + 1);
    for (let ty = 0; ty < this.h; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = this.data[this.idx(tx, ty)], x = tx * T, y = ty * T;
      if (t === TILE_BARRIER) {
        ctx.fillStyle = '#3b2a22'; ctx.fillRect(x, y, T, T);
        ctx.fillStyle = '#6b4b3a'; ctx.fillRect(x + 1, y + 1, T - 2, 3);
        ctx.strokeStyle = PAL.hot; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 4 + tx); ctx.lineWidth = 1;
        ctx.strokeRect(x + 3.5, y + 3.5, T - 7, T - 7); ctx.globalAlpha = 1;
        ctx.fillStyle = PAL.fire; ctx.font = '8px monospace'; ctx.textAlign = 'center'; ctx.fillText('ARM', x + T / 2, y + T / 2 + 3);
      } else if (t === TILE_GATE) {
        if (this.gateLocked) {
          ctx.fillStyle = PAL.slate2; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = PAL.danger; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 8); ctx.fillRect(x + T / 2 - 2, y, 4, T); ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle = 'rgba(255,51,85,0.12)'; ctx.fillRect(x, y, T, T);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ background
/** Parallax city: two pre-rendered tileable layers + neon sign flicker + rain. */
export class Backdrop {
  constructor(theme = 'foundry') {
    this.theme = theme;
    this.far = this._layer(1024, 360, 7, 0.55, 90, 220);
    this.mid = this._layer(1024, 360, 21, 0.85, 150, 300, true);
    this.rain = Array.from({ length: 70 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8 }));
  }
  _layer(w, h, seed, shade, minH, maxH, signs = false) {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const R = rng(seed);
    let x = 0;
    while (x < w) {
      const bw = 30 + R() * 70, bh = minH + R() * (maxH - minH);
      const top = h - bh;
      const v = Math.floor(18 + 18 * shade * R());
      g.fillStyle = `rgb(${v},${v + 4},${v + 18})`; g.fillRect(x, top, bw, bh);
      if (R() < 0.4) { g.fillRect(x + bw * 0.4, top - 20 - R() * 30, 2, 50); } // antenna
      // windows
      for (let wy = top + 8; wy < h - 6; wy += 9) for (let wx = x + 4; wx < x + bw - 4; wx += 7) {
        if (R() < 0.22) { g.fillStyle = R() < 0.5 ? 'rgba(25,240,255,0.55)' : (R() < 0.5 ? 'rgba(255,43,214,0.5)' : 'rgba(255,176,43,0.45)'); g.fillRect(wx, wy, 3, 4); }
      }
      if (signs && R() < 0.35) {
        const col = R() < 0.5 ? PAL.magenta : PAL.cyan;
        const sy = top + 20 + R() * 60;
        g.fillStyle = col; g.globalAlpha = 0.25; g.fillRect(x + 4 - 4, sy - 4, 12, 52); g.globalAlpha = 1;
        g.fillRect(x + 4, sy, 4, 44);
      }
      x += bw + 2 + R() * 10;
    }
    return c;
  }
  draw(ctx, cam, time, viewW) {
    const g = ctx.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#05040c'); g.addColorStop(0.55, '#1a0b2e'); g.addColorStop(1, this.theme === 'foundry' ? '#3a1222' : '#0b2333');
    ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, 360);
    // haze moon/sun
    ctx.globalAlpha = 0.18; ctx.fillStyle = PAL.magenta; ctx.beginPath(); ctx.arc(viewW * 0.75 - cam.x * 0.02, 90, 60, 0, Math.PI * 2); ctx.fill(); ctx.globalAlpha = 1;
    const layer = (img, f, yOff) => {
      const off = -((cam.x * f) % img.width + img.width) % img.width;
      for (let x = off; x < viewW; x += img.width) ctx.drawImage(img, Math.floor(x), yOff - cam.y * f * 0.3);
    };
    layer(this.far, 0.12, -10); ctx.fillStyle = 'rgba(26,11,46,0.35)'; ctx.fillRect(0, 0, viewW, 360);
    layer(this.mid, 0.35, 30);
    // rain
    ctx.strokeStyle = 'rgba(160,200,255,0.18)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const r of this.rain) {
      const x = ((r.x * viewW - time * 60 * r.s) % viewW + viewW) % viewW, y = ((r.y + time * 0.9 * r.s) % 1) * 360;
      ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12);
    }
    ctx.stroke();
  }
}
