/**
 * sprites.js — class sprite atlases (Vagabond/pixramen, Striker/OcO, Naked = recoloured Vagabond; see CREDITS.md): loader, animation picker, pixel-crisp draw.
 * The atlas is trimmed; every anim has an anchor (ax, ay) in the original 64px cell = the hero's feet-centre,
 * which is pinned to the bottom-centre of the (independent, 16x30) collision box.
 * If a PNG/JSON fails to load, that atlas stays not-ready and player.js falls back to procedural drawing.
 */
/** One atlas per class sprite set: id -> { ready, failed, img, meta, tints }. Scale comes from each atlas JSON. */
export const atlases = {};
export const sel = { id: 'vagabond' };     // sprite set used when a pose doesn't name one (HUD preview etc.)
export const spriteReady = (id) => !!(atlases[id] && atlases[id].ready);
const atlasOf = (id) => atlases[id || sel.id];

export function loadSprite(id, base = 'assets/sprites/') {
  const at = atlases[id] = { ready: false, failed: false, img: null, meta: null, tints: new Map() };
  return fetch(`${base}${id}/${id}.json`).then((r) => { if (!r.ok) throw new Error('atlas json ' + r.status); return r.json(); })
    .then((meta) => new Promise((res, rej) => {
      const img = new Image();
      img.onload = () => { at.img = img; at.meta = meta; at.ready = true; res(); };
      img.onerror = () => rej(new Error('atlas png'));
      img.src = `${base}${id}/${meta.image}`;
    }))
    .catch((e) => { at.failed = true; console.warn(`[sprites] "${id}" atlas unavailable, using procedural hero:`, e.message); });
}

/** Silhouette copy of an atlas in one flat colour (afterimages / hurt flash). Cached per colour. */
function tinted(at, color) {
  let c = at.tints.get(color); if (c) return c;
  const img = at.img;
  c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0);
  g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
  at.tints.set(color, c); return c;
}

/** Frame index for an anim at time t (seconds since the anim started). */
export function frameAt(name, t, id) {
  const a = atlasOf(id).meta.anims[name], n = a.frames.length, i = Math.floor(t * a.fps);
  return a.loop ? i % n : Math.min(n - 1, i);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * Pick {anim, f} for a pose snapshot (see Player.pose). Pure function of the snapshot so afterimages,
 * the HUD preview and the live player all share it. Missing fields default to a neutral idle.
 */
export function pickFrame(p) {
  const id = p.sprite || sel.id, at = atlasOf(id), A = at.meta.anims, fa = (n, t) => frameAt(n, t, id);
  const st = p.state || 'IDLE', t = p.t || 0, sT = p.stateT || 0;
  const frac = (a, k) => clamp(Math.floor(k * A[a].frames.length), 0, A[a].frames.length - 1);
  // --- one-shot overlays, highest priority
  if (st === 'DEAD') return { anim: 'death', f: fa('death', p.deadT || 0) };
  if (st === 'HURT') return { anim: 'hurt', f: fa('hurt', sT) };
  if (p.blockT > 0) return { anim: 'block', f: Math.floor(t * 12) % 2 };
  if (p.heavyT > 0) return { anim: 'heavy', f: fa('heavy', 0.3 - p.heavyT) };
  const action = p.action || 'NONE';
  if (action === 'SLASH_1' || action === 'SLASH_2' || action === 'SLASH_3') {
    const n = +action[6]; return { anim: 'slash' + n, f: frac('slash' + n, (p.slashT || 0) / (p.slashDur || 0.22)) };
  }
  if (action === 'AIR_SLASH') { const n = (p.airSeg || 0) + 1; return { anim: 'air' + n, f: frac('air' + n, (p.slashT || 0) / (p.slashDur || 0.3)) }; }
  // --- blaster poses (forward hand + muzzle flash drawn by the caller)
  const air = st === 'JUMP' || st === 'FALL' || st === 'WALL_JUMP';
  if (st !== 'DASH' && st !== 'AIR_DASH') {
    if (action === 'CHARGING' && st === 'IDLE') {
      const tier = p.chargeTier || 0;
      return { anim: 'charge', f: tier === 2 ? 6 + (Math.floor(t * 14) % 2) : tier === 1 ? 3 + (Math.floor(t * 10) % 2) : Math.floor(t * 10) % 3 };
    }
    if (p.shoot) return { anim: p.shootMax ? 'shootmax' : 'shoot', f: 0 };
  }
  // --- movement
  switch (st) {
    case 'DASH': return { anim: 'dash', f: sT < 0.04 ? 0 : sT < 0.17 ? 1 : sT < 0.21 ? 2 : 3 };
    case 'AIR_DASH': return { anim: 'airdash', f: sT < 0.05 ? 0 : sT < 0.17 ? 1 : sT < 0.2 ? 2 : 3 };
    case 'WALL_SLIDE': return { anim: 'wall', f: 0 };                 // wall-slide: held single frame from the class's own sheet
    case 'WALL_JUMP': return sT < 0.3 ? { anim: 'jumpflip', f: fa('jumpflip', sT) } : { anim: 'jump', f: (p.vy || 0) < -160 ? 0 : 1 };
    case 'JUMP': return p.flip && sT < 0.3 ? { anim: 'jumpflip', f: fa('jumpflip', sT) } : { anim: 'jump', f: (p.vy || 0) < -160 ? 0 : 1 };
    case 'FALL': return { anim: 'jump', f: 2 };
    case 'RUN': return { anim: 'run', f: Math.floor(t * A.run.fps) % A.run.frames.length };
    default:
      if (p.landT > 0) return { anim: 'land', f: 0 };
      if (p.runEndT > 0) return { anim: 'runend', f: fa('runend', 0.2 - p.runEndT) };
      return { anim: 'idle', f: Math.floor(t * A.idle.fps) % (at.meta.fullIdle ? A.idle.frames.length : 2) };   // fullIdle: atlases whose idle is a real loop
  }
}

/**
 * Draw one atlas frame with the anchor at (0,0) of the current transform (caller translates to the
 * hitbox bottom-centre and applies facing flip). `tint` = flat silhouette colour or null.
 */
export function drawFrame(ctx, id, anim, f, tint = null) {
  const at = atlasOf(id), a = at.meta.anims[anim], fr = a.frames[f];
  const src = tint ? tinted(at, tint) : at.img, S = at.meta.scale;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(src, fr.x, fr.y, fr.w, fr.h, Math.round((fr.ox - a.ax) * S), Math.round((fr.oy - a.ay) * S), Math.round(fr.w * S), Math.round(fr.h * S));
}
