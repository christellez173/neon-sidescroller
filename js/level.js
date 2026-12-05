/**
 * level.js — tile map, AABB-vs-grid physics, and procedural level art.
 * Tiles: 0 empty, 1 solid, 2 spikes (hazard), 3 armored barrier (solid, melts to THERMAL),
 *        4 boss gate (solid only while the arena is locked), 5 lock wall (solid only while a combat-zone wave is running),
 *        6 crumbling road (solid; collapses ~0.45 s after you stand on it, restored on retry)
 *        7 molten slag (hazard like spikes, not solid; the Furnace Hall MELTDOWN pit)
 * Movers: `level.movers` = moving one-way platforms {x,y,w,h,dx,dy} (Furnace Hall ladle). Bodies with `rideMovers` land on them
 *         from above (moveBody) and are carried by the owner (see FurnaceArena.carry).
 * Static tiles are pre-rendered once into 1024px-wide offscreen chunks (mobile canvas-size safe; 1-2 drawImage per frame).
 * Backdrop: cached multi-layer parallax city (ansimuz Warped City, CC0) with flying traffic, flickering neon, rain + fog.
 */
import { TILE as T, PAL } from './config.js';
import { atlasReady, anim, atlasImg } from './esprites.js';

export const TILE_EMPTY = 0, TILE_SOLID = 1, TILE_SPIKE = 2, TILE_BARRIER = 3, TILE_GATE = 4, TILE_LOCK = 5, TILE_CRUMBLE = 6, TILE_SLAG = 7;
const HAZARD_TILE = (t) => t === TILE_SPIKE || t === TILE_SLAG;

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

export class Level {
  constructor(w, h, theme = 'foundry') {
    this.w = w; this.h = h; this.theme = theme;
    this.data = new Uint8Array(w * h);
    this.spawns = []; this.pickups = []; this.checkpoints = [];
    this.gateLocked = false; this.lockActive = false;
    this.arena = null; // {x0, x1} in px
    this.art = null; this.chunks = []; this.crumbleT = new Map(); this.crumbles = []; this.highway = null; this.props = []; this.movers = [];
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
    if (ty < 0 && t !== TILE_SOLID && t !== TILE_LOCK && t !== TILE_GATE) return false;   // lock walls / gate reach to the sky
    return t === TILE_SOLID || t === TILE_BARRIER || (t === TILE_GATE && this.gateLocked) || t === TILE_CRUMBLE || (t === TILE_LOCK && this.lockActive);
  }
  solidAtPx(px, py) { return this.solid(Math.floor(px / T), Math.floor(py / T)); }
  get pxW() { return this.w * T; }
  get pxH() { return this.h * T; }

  /** Move an AABB body {x,y,w,h,vx,vy} through the grid, axis-separated. Sets onGround/hitWall/hitCeil. */
  moveBody(e, dt) {
    e.hitWall = 0; e.hitCeil = false;
    if (e.y < -40) { e.y = -40; if (e.vy < 0) e.vy = 0; }   // sky ceiling: no climbing out over lock walls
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
      // moving one-way platforms: land only when the feet were above the top last step (so you can jump up through them)
      e.rider = null;
      if (e.rideMovers && !e.onGround) for (const m of this.movers) {
        const bot = e.y + e.h, prev = bot - e.vy * dt - 0.5;
        if (e.x + e.w > m.x + 2 && e.x < m.x + m.w - 2 && prev <= m.y + 1 && bot >= m.y) { e.y = m.y - e.h; e.vy = 0; e.onGround = true; e.rider = m; break; }
      }
    } else {
      e.rider = null;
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
      if (HAZARD_TILE(this.get(tx, ty)) && y + h > ty * T + T * 0.4) return true;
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

  /** Crumbling road: start the fuse on tiles under a grounded body, collapse expired ones (spawns debris). */
  stepCrumbles(dt, body, fx) {
    if (body && body.onGround) {
      const ty = Math.floor((body.y + body.h + 1) / T), l = Math.floor(body.x / T), r = Math.floor((body.x + body.w - 0.01) / T);
      for (let tx = l; tx <= r; tx++) {
        const i = this.idx(tx, ty);
        if (this.get(tx, ty) === TILE_CRUMBLE && !this.crumbleT.has(i)) {
          this.crumbleT.set(i, 0.45);
          for (const d of [-1, 1]) { const j = this.idx(tx + d, ty); if (this.get(tx + d, ty) === TILE_CRUMBLE && !this.crumbleT.has(j)) this.crumbleT.set(j, 0.65); }   // cracks spread
        }
      }
    }
    for (const [i, t] of this.crumbleT) {
      if (t - dt > 0) { this.crumbleT.set(i, t - dt); continue; }
      this.crumbleT.delete(i); this.data[i] = TILE_EMPTY;
      const x = (i % this.w) * T + T / 2, y = Math.floor(i / this.w) * T + T / 2;
      if (fx) { for (let k = 0; k < 4; k++) fx.spawn(x + (Math.random() - 0.5) * 18, y, (Math.random() - 0.5) * 60, -40 - Math.random() * 60, 0.9, k % 2 ? '#2b2f3f' : '#545a70', 5, 900); }
    }
  }
  resetCrumbles() { for (const i of this.crumbles) this.data[i] = TILE_CRUMBLE; this.crumbleT.clear(); }

  // ---------------------------------------------------------------- art
  buildArt() {
    this.crumbles = []; for (let i = 0; i < this.data.length; i++) if (this.data[i] === TILE_CRUMBLE) this.crumbles.push(i);
    const CW = 1024, R = rng(1337); this.chunks = [];
    for (let cx0 = 0; cx0 < this.pxW; cx0 += CW) {
      const c = document.createElement('canvas'); c.width = Math.min(CW, this.pxW - cx0); c.height = this.pxH;
      const g = c.getContext('2d'); g.translate(-cx0, 0);
      this._paintTiles(g, R, Math.floor(cx0 / T), Math.min(this.w - 1, Math.ceil((cx0 + c.width) / T)));
      this.chunks.push({ x: cx0, w: c.width, c });
    }
    this.art = this.chunks[0].c;
  }
  _paintRoad(g, x, y, tx) {
    g.fillStyle = '#2a2d3a'; g.fillRect(x, y, T, T);
    g.fillStyle = '#353949'; g.fillRect(x, y, T, 3);
    g.fillStyle = '#1e2130'; for (let i = 0; i < 3; i++) g.fillRect(x + ((tx * 7 + i * 9) % 22), y + 6 + i * 5, 2, 1);
    if (tx % 3 !== 2) { g.fillStyle = '#d9b54a'; g.fillRect(x + 4, y + 12, 16, 2); }         // lane dashes
    g.fillStyle = PAL.cyan; g.globalAlpha = 0.35; g.fillRect(x, y + 3, T, 1); g.globalAlpha = 1;
    // guard rail behind the lane
    g.fillStyle = '#5a6178'; g.fillRect(x, y - 9, T, 2); g.fillStyle = '#3a4058'; g.fillRect(x + 2, y - 9, 2, 9); g.fillRect(x + 14, y - 9, 2, 9);
    g.fillStyle = PAL.danger; if (tx % 6 === 0) g.fillRect(x + 2, y - 11, 2, 2);
  }
  /** Blit the visible part of the pre-rendered tile chunks (ctx already translated to world space). */
  drawStatic(ctx, cam, W) {
    const x0 = Math.max(0, Math.floor(cam.x)), x1 = Math.min(this.pxW, Math.ceil(cam.x + W) + 2);
    const y0 = Math.max(0, Math.floor(cam.y)), h = Math.min(this.pxH - y0, 362);
    for (const ch of this.chunks) {
      const a = Math.max(x0, ch.x), b = Math.min(x1, ch.x + ch.w);
      if (b > a) ctx.drawImage(ch.c, a - ch.x, y0, b - a, h, a, y0, b - a, h);
    }
  }
  _paintTiles(g, R, tx0, tx1) {
    for (let ty = 0; ty < this.h; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      if (this.artSkip && tx >= this.artSkip[0] && tx <= this.artSkip[1]) continue;
      const t = this.data[this.idx(tx, ty)], x = tx * T, y = ty * T;
      const hw = this.highway && x >= this.highway[0] && x < this.highway[1];
      if (t === TILE_SOLID && hw && this.get(tx, ty - 1) !== TILE_SOLID && ty === this.h - 2) {
        this._paintRoad(g, x, y, tx);
      } else if (t === TILE_SOLID && hw && ty >= this.h - 2 && this.get(tx, ty - 1) === TILE_SOLID && this.get(tx, ty - 2) !== TILE_SOLID) {
        g.fillStyle = '#202436'; g.fillRect(x, y, T, T); g.fillStyle = '#2c3148'; g.fillRect(x, y, T, 3);
        g.fillStyle = '#151827'; g.fillRect(x + (tx % 4 === 0 ? 6 : 30), y + 3, 4, T - 3);   // deck girders
        if (tx % 4 === 0) { g.fillStyle = PAL.magentaDim; g.fillRect(x + 2, y + 10, 2, 2); }
      } else if (t === TILE_SOLID) {
        const open = (dx, dy) => { const n = this.get(tx + dx, ty + dy); return !(n === TILE_SOLID); };
        const yard = this.theme === 'yard';
        g.fillStyle = yard ? ((tx + ty) % 2 ? '#143038' : '#0e2228') : ((tx + ty) % 2 ? PAL.slate : '#181c2d'); g.fillRect(x, y, T, T);
        g.fillStyle = yard ? '#1c4a52' : PAL.slate2; g.fillRect(x + 2, y + 2, T - 4, 1); g.fillRect(x + 2, y + 2, 1, T - 4);
        g.fillStyle = yard ? '#0a181c' : '#10131f'; g.fillRect(x + 2, y + T - 3, T - 4, 1); g.fillRect(x + T - 3, y + 2, 1, T - 4);
        if (R() < 0.25) { g.fillStyle = yard ? '#6aa8a0' : PAL.chromeDark; g.fillRect(x + 4, y + 4, 2, 2); g.fillRect(x + T - 6, y + 4, 2, 2); g.fillRect(x + 4, y + T - 6, 2, 2); g.fillRect(x + T - 6, y + T - 6, 2, 2); }
        if (R() < 0.06) { for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#111' : (yard ? '#c87820' : '#d9a400'); g.fillRect(x + 4 + i * 4, y + 10, 4, 4); } }
        if (R() < 0.05) { g.fillStyle = yard ? '#2a6a62' : PAL.magentaDim; g.fillRect(x + 6, y + 6, T - 12, 2); }
        if (open(0, -1)) {
          if (yard) { g.fillStyle = '#1a3c42'; g.fillRect(x, y, T, T); g.fillStyle = '#70c0b0'; g.fillRect(x, y, T, 3); g.fillStyle = '#46a090'; g.fillRect(x, y + 3, T, 1); g.fillStyle = '#0c2428'; for (let i = 8; i < T; i += 8) g.fillRect(x + i, y + 8, 2, 2); }
          else { g.fillStyle = PAL.chrome; g.fillRect(x, y, T, 2); g.fillStyle = PAL.cyan; g.fillRect(x, y + 2, T, 1); g.fillStyle = 'rgba(25,240,255,0.25)'; g.fillRect(x, y + 3, T, 2); }
        }
        if (open(-1, 0)) { g.fillStyle = yard ? '#0a2428' : PAL.chromeDark; g.fillRect(x, y, 1, T); }
        if (open(1, 0)) { g.fillStyle = yard ? '#0a2428' : PAL.chromeDark; g.fillRect(x + T - 1, y, 1, T); }
        if (open(0, 1)) { g.fillStyle = yard ? '#1a6060' : PAL.magentaDim; g.fillRect(x, y + T - 1, T, 1); }
      } else if (t === TILE_SPIKE) {
        // v0.6.1: spikes are deadly — blood-red blades with a glowing red base so they read as danger
        g.fillStyle = 'rgba(255,32,64,0.22)'; g.fillRect(x, y + 6, T, T - 6);
        g.fillStyle = '#5a0a14'; g.fillRect(x, y + T - 3, T, 3);
        for (let i = 0; i < 3; i++) {
          const sx = x + i * 8;
          g.fillStyle = '#7a0c1c'; g.beginPath(); g.moveTo(sx, y + T); g.lineTo(sx + 4, y + 5); g.lineTo(sx + 8, y + T); g.fill();
          g.fillStyle = '#ff2a45'; g.beginPath(); g.moveTo(sx + 1.5, y + T); g.lineTo(sx + 4, y + 5); g.lineTo(sx + 5.5, y + T); g.fill();
          g.fillStyle = '#ffd0d6'; g.beginPath(); g.moveTo(sx + 3.2, y + 12); g.lineTo(sx + 4, y + 5); g.lineTo(sx + 4.8, y + 12); g.fill();
        }
      }
    }
  }
  /** Wrecked vehicles etc. (city atlas, darkened silhouette-ish). */
  drawProps(ctx, cam, W) {
    if (!atlasReady('city')) return;
    const img = atlasImg('city');
    for (const p of this.props) {
      const a = anim('city', p.n); if (!a) continue;
      const w = a.w * p.sc, h = a.h * p.sc; if (p.x + w < cam.x || p.x - w > cam.x + W) continue;
      ctx.save(); ctx.translate(Math.round(p.x), Math.round(p.y)); ctx.rotate(p.rot || 0); if (p.flip) ctx.scale(-1, 1);
      ctx.drawImage(img, a.frames[0][0], a.frames[0][1], a.w, a.h, -w / 2, -h, w, h);
      ctx.restore();
      if (Math.floor(performance.now() / 120 + p.x) % 7 === 0) { ctx.fillStyle = PAL.fire; ctx.fillRect(p.x - w * 0.3 + (p.x % 9), p.y - h * 0.6, 2, 2); }   // sparks from the wreck
    }
  }
  /** Dynamic tiles (barriers, gates) drawn every frame. */
  drawDynamic(ctx, cam, time) {
    const x0 = Math.max(0, Math.floor(cam.x / T)), x1 = Math.min(this.w - 1, Math.floor((cam.x + cam.w) / T) + 1);
    const y0 = Math.max(0, Math.floor(cam.y / T)), y1 = Math.min(this.h - 1, Math.floor((cam.y + 360) / T) + 1);
    for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) {
      const t = this.data[this.idx(tx, ty)], x = tx * T, y = ty * T;
      if (t === TILE_CRUMBLE) {
        const ft = this.crumbleT.get(this.idx(tx, ty)), sh = ft !== undefined ? Math.round(Math.sin(time * 70 + tx) * 1.5) : 0, yy = y + (ft !== undefined ? 1 : 0);
        ctx.fillStyle = '#2a2d3a'; ctx.fillRect(x + sh, yy, T, T - 6);
        ctx.fillStyle = '#353949'; ctx.fillRect(x + sh, yy, T, 3);
        if (tx % 3 !== 2) { ctx.fillStyle = '#d9b54a'; ctx.fillRect(x + 4 + sh, yy + 12, 16, 2); }
        ctx.strokeStyle = ft !== undefined ? PAL.fire : '#151827'; ctx.lineWidth = 1; ctx.beginPath();
        ctx.moveTo(x + 3 + sh, yy + 2); ctx.lineTo(x + 9 + sh, yy + 9); ctx.lineTo(x + 6 + sh, yy + 15); ctx.moveTo(x + 18 + sh, yy + 1); ctx.lineTo(x + 15 + sh, yy + 10); ctx.stroke();
        ctx.fillStyle = '#151827'; ctx.fillRect(x + sh, yy + T - 6, T, 2);
        ctx.fillStyle = '#5a6178'; ctx.fillRect(x + sh, yy - 9, T, 2); ctx.fillStyle = '#3a4058'; ctx.fillRect(x + 2 + sh, yy - 9, 2, 9);
      } else if (t === TILE_BARRIER) {
        ctx.fillStyle = '#3b2a22'; ctx.fillRect(x, y, T, T);
        ctx.fillStyle = '#6b4b3a'; ctx.fillRect(x + 1, y + 1, T - 2, 3);
        ctx.strokeStyle = PAL.hot; ctx.globalAlpha = 0.5 + 0.3 * Math.sin(time * 4 + tx); ctx.lineWidth = 1;
        ctx.strokeRect(x + 3.5, y + 3.5, T - 7, T - 7); ctx.globalAlpha = 1;
        ctx.fillStyle = PAL.fire; ctx.font = '8px monospace'; ctx.textAlign = 'center'; ctx.fillText('ARM', x + T / 2, y + T / 2 + 3);
      } else if (t === TILE_GATE || t === TILE_LOCK) {
        if (t === TILE_GATE ? this.gateLocked : this.lockActive) {
          ctx.fillStyle = PAL.slate2; ctx.fillRect(x, y, T, T);
          ctx.fillStyle = PAL.danger; ctx.globalAlpha = 0.6 + 0.4 * Math.sin(time * 8); ctx.fillRect(x + T / 2 - 2, y, 4, T); ctx.globalAlpha = 1;
        } else if (t === TILE_GATE) {
          ctx.fillStyle = 'rgba(255,51,85,0.12)'; ctx.fillRect(x, y, T, T);
        }
      }
    }
  }
}

// ------------------------------------------------------------------ background
const CITY = 'city';
/** Repeat an atlas frame (scaled) horizontally into one cached canvas at least minW wide. */
function strip(name, scale, minW, shade = null) {
  const a = anim(CITY, name), img = atlasImg(CITY), [sx, sy] = a.frames[0];
  const tw = Math.round(a.w * scale), th = Math.round(a.h * scale), n = Math.max(1, Math.ceil(minW / tw));
  const c = document.createElement('canvas'); c.width = tw * n; c.height = th;
  const g = c.getContext('2d'); g.imageSmoothingEnabled = false;
  for (let i = 0; i < n; i++) g.drawImage(img, sx, sy, a.w, a.h, i * tw, 0, tw, th);
  if (shade) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = shade; g.fillRect(0, 0, c.width, c.height); }
  return { c, tw, th };
}
/** Pre-rendered soft fog band (tileable). */
function fogBand(w, h, seed) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); const R = rng(seed);
  for (let i = 0; i < 26; i++) {
    const x = R() * w, y = h * (0.35 + R() * 0.3), r = 30 + R() * 60;
    for (const ox of [-w, 0, w]) { const grd = g.createRadialGradient(x + ox, y, 0, x + ox, y, r); grd.addColorStop(0, 'rgba(150,120,210,0.16)'); grd.addColorStop(1, 'rgba(150,120,210,0)'); g.fillStyle = grd; g.fillRect(x + ox - r, y - r, r * 2, r * 2); }
  }
  return c;
}
const VEHICLES = ['v_police', 'v_red', 'v_yellow', 'v_truck'];

/**
 * Parallax city: skyline (sky + distant city), far towers, near towers with animated neon banners, three
 * lanes of flying traffic at different depths/speeds/directions, rain and drifting fog.
 * Every static layer is cached into one wide canvas (<= 2 drawImage per layer per frame).
 * Falls back to the procedural skyline when the city atlas is missing.
 */
export class Backdrop {
  constructor(theme = 'foundry') {
    this.theme = theme; this.city = null;
    this.far = this._layer(1024, 360, 7, 0.55, 90, 220);
    this.mid = this._layer(1024, 360, 21, 0.85, 150, 300, true);
    this.rain = Array.from({ length: 80 }, () => ({ x: Math.random(), y: Math.random(), s: 0.6 + Math.random() * 0.8 }));
    const R = rng(99);
    // traffic: depth 0 = far (small, slow, hazy) .. 2 = near (big, fast)
    this.cars = [];
    const lanes = [{ d: 0, n: 5, y: [70, 150], sc: 0.26, sp: [26, 44] }, { d: 1, n: 4, y: [120, 200], sc: 0.42, sp: [55, 85] }, { d: 2, n: 3, y: [60, 150], sc: 0.62, sp: [110, 160] }];
    for (const L of lanes) for (let i = 0; i < L.n; i++) {
      const dir = (i + L.d) % 2 ? 1 : -1;
      this.cars.push({ d: L.d, spr: VEHICLES[Math.floor(R() * (L.d === 2 ? 3 : 4))], x: R() * 1600, y: L.y[0] + R() * (L.y[1] - L.y[0]), sc: L.sc * (0.85 + R() * 0.3), sp: (L.sp[0] + R() * (L.sp[1] - L.sp[0])) * dir, bob: R() * 6 });
    }
  }
  _buildCity() {
    if (this.city || !atlasReady(CITY)) return this.city;
    this.city = {
      sky: strip('skyline', 1.5, 1100),
      far: strip('far', 1.6, 1100, 'rgba(40,16,70,0.38)'),
      near: strip('near', 1.15, 1150),
      fog: fogBand(640, 120, 5),
      props: [ // banner props pinned onto the near-tower strip (x within one near tile, y from strip top)
        { n: 'b_neon', x: 0.30, y: 40 }, { n: 'b_big', x: 0.505, y: 70 }, { n: 'b_side', x: 0.66, y: 38 },
        { n: 'monitor', x: 0.12, y: 120 }, { n: 'b_coke', x: 0.88, y: 70 }, { n: 'b_scroll', x: 0.41, y: 150 }, { n: 'b_sushi', x: 0.77, y: 200 },
      ],
    };
    return this.city;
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
  /** Draw a cached strip with horizontal parallax f; top at y. */
  _strip(ctx, L, f, y, cam, viewW) {
    const w = L.c.width, period = L.tw * Math.floor(w / L.tw);
    const off = -(((cam.x * f) % L.tw) + L.tw) % L.tw;
    for (let x = off; x < viewW; x += period) ctx.drawImage(L.c, Math.floor(x), Math.round(y));
    return off;
  }
  _car(ctx, c, time, x, y) {
    const a = anim(CITY, c.spr), img = atlasImg(CITY), [sx, sy] = a.frames[0];
    const w = a.w * c.sc, h = a.h * c.sc, flip = c.sp > 0;   // sprites face left natively
    const hx = flip ? x + w * 0.48 : x - w * 0.48;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = c.d === 0 ? 0.35 : 0.55; ctx.drawImage(glowFor(c.spr === 'v_police' ? PAL.cyan : PAL.fire), (flip ? x - w * 0.62 : x + w * 0.38) - 10 * c.sc * 3, y - 8 * c.sc * 3, 20 * c.sc * 3, 16 * c.sc * 3);   // engine wash
    ctx.globalAlpha = c.d === 0 ? 0.3 : 0.5; ctx.drawImage(glowFor('#fff4c8'), hx - 22 * c.sc * 2, y - 10 * c.sc * 2, 44 * c.sc * 2, 20 * c.sc * 2);  // headlights
    if (c.spr === 'v_police') { const on = Math.floor(time * 6) % 2; ctx.globalAlpha = 0.9; ctx.drawImage(glowFor(on ? PAL.danger : '#3a6bff'), x - 12, y - h / 2 - 10, 24, 20); }
    ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.save(); ctx.translate(Math.round(x), Math.round(y)); if (flip) ctx.scale(-1, 1);
    ctx.drawImage(img, sx, sy, a.w, a.h, -w / 2, -h / 2, w, h); ctx.restore();
  }
  _traffic(ctx, cam, time, viewW, depth, f, dy) {
    const span = viewW + 600;
    for (const c of this.cars) {
      if (c.d !== depth) continue;
      const x = ((((c.x + c.sp * time - cam.x * f) % span) + span) % span) - 300;
      this._car(ctx, c, time, x, c.y + dy + Math.sin(time * 1.5 + c.bob) * 2);
    }
  }
  /** camYMax = level.pxH - 360: the camera's resting height; vertical parallax is measured from it. */
  _drawYard(ctx, cam, time, viewW, up) {
    const Y = 'yard';
    if (!atlasReady(Y)) {
      const g = ctx.createLinearGradient(0, 0, 0, 360);
      g.addColorStop(0, '#071018'); g.addColorStop(0.55, '#0c2028'); g.addColorStop(1, '#16343c');
      ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, 360);
      this._rain(ctx, time, viewW);
      return;
    }
    const layer = (name, f, yAlign) => {
      const a = anim(Y, name), img = atlasImg(Y), [sx, sy] = a.frames[0];
      const tw = a.w, th = a.h;
      const y = yAlign === 'bottom' ? 360 - th + 8 + up * f * 0.6 : Math.min(0, yAlign + up * f * 0.2);
      const off = -(((cam.x * f) % tw) + tw) % tw;
      for (let x = off; x < viewW; x += tw) ctx.drawImage(img, sx, sy, tw, th, Math.floor(x), Math.round(y), tw, th);
    };
    ctx.fillStyle = '#071014'; ctx.fillRect(0, 0, viewW, 360);
    layer('bg', 0.04, -20);
    layer('far', 0.12, 'bottom');
    ctx.fillStyle = 'rgba(8, 24, 28, 0.22)'; ctx.fillRect(0, 0, viewW, 360);
    layer('mid', 0.28, 'bottom');
    layer('fg', 0.5, 'bottom');
    // drifting industrial haze + sparse sparks instead of city traffic
    ctx.fillStyle = 'rgba(20, 50, 55, 0.12)';
    const fw = 640, fo = -((((cam.x * 0.4 + time * 10) % fw) + fw) % fw);
    for (let x = fo; x < viewW; x += fw) ctx.fillRect(Math.floor(x), 220 + up * 0.3, fw, 80);
    this._rain(ctx, time, viewW);
    if (Math.floor(time * 8) % 7 === 0) {
      ctx.fillStyle = '#ffb02b';
      ctx.fillRect(((time * 40) % viewW), 80 + (time * 13 % 40), 2, 2);
    }
  }
  draw(ctx, cam, time, viewW, camYMax = 0) {
    const up = Math.max(0, camYMax - cam.y);   // px the camera has climbed above street level
    if (this.theme === 'yard') return this._drawYard(ctx, cam, time, viewW, up);
    const C = this._buildCity();
    if (!C) return this._drawProcedural(ctx, cam, time, viewW, up);
    // sky + distant skyline (slowest)
    ctx.fillStyle = '#0d0a26'; ctx.fillRect(0, 0, viewW, 360);
    this._strip(ctx, C.sky, 0.03, Math.min(0, -20 + up * 0.08), cam, viewW);
    this._traffic(ctx, cam, time, viewW, 0, 0.08, up * 0.15);
    this._strip(ctx, C.far, 0.12, 360 - C.far.th + 20 + up * 0.2, cam, viewW);
    ctx.fillStyle = 'rgba(26,11,46,0.28)'; ctx.fillRect(0, 0, viewW, 360);
    this._traffic(ctx, cam, time, viewW, 1, 0.2, up * 0.25);
    // near towers + animated, flickering neon props
    const nearY = 360 - C.near.th + 34 + up * 0.35;
    const off = this._strip(ctx, C.near, 0.32, nearY, cam, viewW);
    const img = atlasImg(CITY), tw = C.near.tw;
    for (let base = off; base < viewW; base += tw) {
      C.props.forEach((p, i) => {
        const a = anim(CITY, p.n), x = Math.round(base + p.x * tw), y = Math.round(nearY + p.y * 1.0);
        if (x + a.w < 0 || x > viewW) return;
        const fr = a.frames[Math.floor(time * a.fps + i) % a.frames.length];
        const k = Math.floor(time * 20 + i * 7);
        const flick = (Math.sin(k * 12.9898 + i * 78.233) * 43758.5453) % 1;
        ctx.globalAlpha = Math.abs(flick) > 0.94 ? 0.25 : 1;      // occasional neon stutter
        ctx.drawImage(img, fr[0], fr[1], a.w, a.h, x, y, a.w, a.h);
      });
      ctx.globalAlpha = 1;
    }
    this._traffic(ctx, cam, time, viewW, 2, 0.45, up * 0.4);
    // drifting fog band at street level + rain
    const fy = 230 + up * 0.4, fw = C.fog.width, fo = -((((cam.x * 0.5 + time * 12) % fw) + fw) % fw);
    for (let x = fo; x < viewW; x += fw) ctx.drawImage(C.fog, Math.floor(x), fy);
    this._rain(ctx, time, viewW);
  }
  _rain(ctx, time, viewW) {
    ctx.strokeStyle = 'rgba(160,200,255,0.2)'; ctx.lineWidth = 1; ctx.beginPath();
    for (const r of this.rain) {
      const x = ((r.x * viewW - time * 60 * r.s) % viewW + viewW) % viewW, y = ((r.y + time * 0.9 * r.s) % 1) * 360;
      ctx.moveTo(x, y); ctx.lineTo(x - 3, y + 12);
    }
    ctx.stroke();
  }
  _drawProcedural(ctx, cam, time, viewW, up) {
    const g = ctx.createLinearGradient(0, 0, 0, 360);
    g.addColorStop(0, '#05040c'); g.addColorStop(0.55, '#1a0b2e'); g.addColorStop(1, this.theme === 'foundry' ? '#3a1222' : '#0b2333');
    ctx.fillStyle = g; ctx.fillRect(0, 0, viewW, 360);
    const layer = (img, f, yOff) => {
      const off = -((cam.x * f) % img.width + img.width) % img.width;
      for (let x = off; x < viewW; x += img.width) ctx.drawImage(img, Math.floor(x), yOff + up * f);
    };
    layer(this.far, 0.12, -10); ctx.fillStyle = 'rgba(26,11,46,0.35)'; ctx.fillRect(0, 0, viewW, 360);
    layer(this.mid, 0.35, 30);
    this._rain(ctx, time, viewW);
  }
}
const _glows = new Map();
function glowFor(color) {
  let c = _glows.get(color); if (c) return c;
  c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d');
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16); grd.addColorStop(0, color); grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 32, 32); _glows.set(color, c); return c;
}
