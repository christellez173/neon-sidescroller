/**
 * esprites.js — generic atlas loader/drawer for enemy sprites (assets/sprites/enemies) and the city backdrop
 * (assets/bg/city). Built by tools/pack-city.py from free packs (see CREDITS.md).
 * Atlas JSON: anims[name] = { fps, loop, w, h, ax, ay, frames: [[x, y], ...] } — (ax, ay) is the anchor inside the cell.
 * If an atlas fails to load, `ready()` stays false and callers fall back to procedural drawing.
 */
const atl = {};
export function loadAtlas(id, url) {
  const at = atl[id] = { ready: false, img: null, meta: null, tints: new Map() };
  const base = url.slice(0, url.lastIndexOf('/') + 1);
  return fetch(url).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then((meta) => new Promise((res, rej) => { const img = new Image(); img.onload = () => { at.img = img; at.meta = meta; at.ready = true; res(at); }; img.onerror = rej; img.src = base + meta.image; }))
    .catch((e) => { console.warn(`[esprites] atlas "${id}" unavailable, procedural fallback:`, e && e.message); });
}
export const atlasReady = (id) => !!(atl[id] && atl[id].ready);
export const anim = (id, name) => atl[id] && atl[id].meta && atl[id].meta.anims[name];
export const atlasImg = (id) => atl[id] && atl[id].img;

/** Frame index for `name` after `t` seconds (loops or clamps per the atlas). */
export function frameIdx(id, name, t) {
  const a = anim(id, name); if (!a) return 0;
  const n = a.frames.length, i = Math.floor(t * (a.fps || 1));
  return a.loop ? ((i % n) + n) % n : Math.min(n - 1, i);
}
export function animDur(id, name) { const a = anim(id, name); return a ? a.frames.length / (a.fps || 1) : 0; }

function tinted(at, color) {
  let c = at.tints.get(color); if (c) return c;
  c = document.createElement('canvas'); c.width = at.img.width; c.height = at.img.height;
  const g = c.getContext('2d'); g.drawImage(at.img, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  at.tints.set(color, c); return c;
}

/**
 * Draw frame f of anim `name` with its anchor at (x, y). flip mirrors horizontally, flipY vertically,
 * rot rotates (radians) around the anchor, tint draws a flat-colour silhouette (hit flash).
 */
export function drawSprite(ctx, id, name, f, x, y, { flip = false, flipY = false, scale = 1, rot = 0, tint = null, alpha = 1 } = {}) {
  const at = atl[id]; if (!at || !at.ready) return false;
  const a = at.meta.anims[name]; if (!a) return false;
  const [sx, sy] = a.frames[Math.max(0, Math.min(a.frames.length - 1, f | 0))];
  ctx.save(); ctx.translate(Math.round(x), Math.round(y)); if (rot) ctx.rotate(rot);
  ctx.scale((flip ? -1 : 1) * scale, (flipY ? -1 : 1) * scale);
  if (alpha !== 1) ctx.globalAlpha = alpha;
  ctx.drawImage(tint ? tinted(at, tint) : at.img, sx, sy, a.w, a.h, -a.ax, -a.ay, a.w, a.h);
  ctx.restore(); return true;
}
