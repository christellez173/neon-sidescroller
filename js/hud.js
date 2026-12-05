/**
 * hud.js — HUD (health / weapon energy / weapon chip / upgrades / boss bar), lock-on reticle,
 * radial weapon wheel, banners, boss intro card and Weapon Acquired card. Virtual-pixel space.
 */
import { PAL } from './config.js';
import { WEAPONS, UPGRADES } from './elements.js';
import { center } from './combat.js';
import { drawGlow } from './fx.js';
import { drawPlayerPose } from './player.js';
import { LEVEL } from './leveling.js';

function vbar(ctx, x, y, value, max, color, ticks = 32, label = '') {
  const th = 3, gap = 1, h = ticks * (th + gap) + 4;
  ctx.fillStyle = 'rgba(7,7,15,0.8)'; ctx.fillRect(x - 2, y - 2, 14, h + 4);
  ctx.strokeStyle = PAL.chrome; ctx.lineWidth = 1; ctx.strokeRect(x - 1.5, y - 1.5, 13, h + 3);
  const n = Math.ceil(ticks * Math.max(0, value) / max);
  for (let i = 0; i < ticks; i++) {
    const yy = y + h - 2 - (i + 1) * (th + gap);
    ctx.fillStyle = i < n ? color : '#1b2033'; ctx.fillRect(x + 1, yy, 8, th);
    if (i < n) { ctx.fillStyle = 'rgba(255,255,255,0.5)'; ctx.fillRect(x + 1, yy, 8, 1); }
  }
  if (label) { ctx.fillStyle = PAL.bg0; ctx.fillRect(x - 3, y + h + 2, 16, 11); ctx.fillStyle = color; ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center'; ctx.fillText(label, x + 5, y + h + 10); }
}

/** Dark-Souls style bar: dark frame, pale trail behind the live fill. `trail` and `value` are 0..max. */
function soulsBar(ctx, x, y, w, h, value, trail, max, fill, fillHi, trailCol = '#e8d9b0') {
  ctx.fillStyle = 'rgba(4,4,10,0.85)'; ctx.fillRect(x - 2, y - 2, w + 4, h + 4);
  ctx.fillStyle = '#17121a'; ctx.fillRect(x, y, w, h);
  const tw = Math.max(0, Math.min(1, trail / max)) * w, vw = Math.max(0, Math.min(1, value / max)) * w;
  if (tw > vw) { ctx.fillStyle = trailCol; ctx.fillRect(x + vw, y, tw - vw, h); }
  ctx.fillStyle = fill; ctx.fillRect(x, y, vw, h);
  ctx.fillStyle = fillHi; ctx.fillRect(x, y, vw, Math.max(1, Math.floor(h * 0.35)));
  ctx.strokeStyle = '#8a8f9c'; ctx.lineWidth = 1; ctx.strokeRect(x - 1.5, y - 1.5, w + 3, h + 3);
  ctx.strokeStyle = 'rgba(0,0,0,0.9)'; ctx.strokeRect(x - 2.5, y - 2.5, w + 5, h + 5);
}

export function drawHUD(ctx, g, W) {
  const p = g.player, cx = 14;
  // --- Dark Souls style vitals: long red HP bar (length grows with max HP) + green stamina bar underneath
  const hpW = Math.round(60 + p.maxHp * 3.4), stW = Math.round(50 + p.st.stamina * 1.1);
  const low = p.hp <= p.maxHp * 0.25 && Math.floor(g.time * 5) % 2;
  soulsBar(ctx, cx, 12, hpW, 10, p.hp, p.hpTrail, p.maxHp, low ? '#ff3a3a' : '#b01822', low ? '#ff9a9a' : '#e0414c');
  const ex = p.exhausted && Math.floor(g.time * 8) % 2;
  soulsBar(ctx, cx, 28, stW, 6, p.stamina, p.stamina, p.st.stamina, ex ? '#a33' : '#3a9a3e', ex ? '#e77' : '#74e07a', '#000');
  ctx.font = 'bold 7px monospace'; ctx.textAlign = 'left'; ctx.fillStyle = 'rgba(244,247,255,0.55)';
  ctx.fillText(p.cls.name, cx + hpW + 8, 20);
  // level + XP: a small chip right of the stamina bar with a 2px data-shard bar under it (unobtrusive)
  const lx = cx + stW + 8, max = p.level >= LEVEL.max, xk = max ? 1 : Math.min(1, p.prog.xp / LEVEL.need(p.level));
  ctx.fillStyle = 'rgba(25,240,255,0.8)'; ctx.font = 'bold 7px monospace'; ctx.fillText(max ? 'LV MAX' : 'LV ' + p.level, lx, 34);
  ctx.fillStyle = 'rgba(7,7,15,0.75)'; ctx.fillRect(lx + 30, 30, 40, 3); ctx.fillStyle = PAL.cyan; ctx.fillRect(lx + 30, 30, 40 * xk, 3);
  const w = p.weapon, cy = 44;
  // weapon chip
  ctx.fillStyle = 'rgba(7,7,15,0.75)'; ctx.fillRect(cx, cy, 128, 18);
  ctx.strokeStyle = w.color; ctx.lineWidth = 1; ctx.strokeRect(cx + 0.5, cy + 0.5, 127, 17);
  ctx.fillStyle = w.color; ctx.beginPath(); ctx.arc(cx + 9, cy + 9, 5, 0, Math.PI * 2); ctx.fill();
  ctx.font = 'bold 9px monospace'; ctx.textAlign = 'left'; ctx.fillText(w.id === 'blaster' ? p.cls.blasterName : w.name, cx + 18, cy + 12);
  if (w.id !== 'blaster') {   // special-weapon energy
    ctx.fillStyle = '#1b2033'; ctx.fillRect(cx, cy + 20, 128, 4); ctx.fillStyle = w.color; ctx.fillRect(cx, cy + 20, 128 * Math.max(0, p.energy[w.id]) / w.energy, 4);
  }
  // charge meter
  if (p.charging && w.id === 'blaster') {
    const ct = p.chargeTimes(), k = Math.min(1, p.charge / ct.max), tier = p.chargeTier();
    ctx.fillStyle = '#1b2033'; ctx.fillRect(cx, cy + 20, 128, 4);
    ctx.fillStyle = tier === 2 ? PAL.magenta : tier === 1 ? PAL.cyan : PAL.cyanDim; ctx.fillRect(cx, cy + 20, 128 * k, 4);
    ctx.fillStyle = PAL.white; ctx.fillRect(cx + 128 * ct.mid / ct.max, cy + 19, 1, 6);
  }
  // upgrades
  let ux = cx; const uy = cy + 28;
  for (const id of Object.keys(UPGRADES)) {
    const u = UPGRADES[id], has = p.upgrades.has(id);
    ctx.globalAlpha = has ? 1 : 0.25; ctx.fillStyle = 'rgba(7,7,15,0.8)'; ctx.fillRect(ux, uy, 28, 11);
    ctx.strokeStyle = u.color; ctx.strokeRect(ux + 0.5, uy + 0.5, 27, 10);
    ctx.fillStyle = u.color; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center'; ctx.fillText(u.short, ux + 14, uy + 8);
    ux += 31;
  }
  ctx.globalAlpha = 1;
  // --- boss bar: wide Souls-style bar along the bottom, name above, poise sliver below
  const b = g.boss, mb = g.miniBoss;
  const sb = b && (g.bossShown || g.sub === 'bossIntro') ? b : (mb && mb.alive && !b && mb.maxHp ? mb : null);
  if (sb && !(sb === b && b.state === 'intro' && g.sub !== 'bossIntro' && false)) {
    const main = sb === b, bw = Math.min(main ? 480 : 360, W - 150), bx = (W - bw) / 2, lift = main && sb.kind === 'colossus', by = main ? (lift ? 341 : 326) : 330, fill = main ? g.bossBarFill : sb.hp / sb.maxHp;
    const trail = main ? (g.bossTrail ?? fill) : fill;
    if (g.sub !== 'bossIntro') { ctx.textAlign = 'left'; ctx.font = (main ? 'bold 12px' : 'bold 10px') + ' monospace'; ctx.fillStyle = 'rgba(0,0,0,0.85)'; ctx.fillText(sb.name || 'BOSS', bx + 1, by - 6);
    ctx.fillStyle = '#e9e2cf'; ctx.fillText(sb.name || 'BOSS', bx, by - 7); }
    if (sb.phase >= 2) { ctx.textAlign = 'right'; ctx.fillStyle = sb.phase >= 3 ? '#ff3a1a' : '#ff6a2b'; ctx.font = 'bold 9px monospace'; ctx.fillText(sb.phase >= 3 ? 'PHASE III' : 'PHASE II', bx + bw, by - 7); ctx.textAlign = 'left'; }
    soulsBar(ctx, bx, by, bw, main ? 11 : 8, fill * sb.maxHp, trail * sb.maxHp, sb.maxHp, '#a0301c', '#ee6a45');
    if (sb.poiseMax) {   // poise sliver: drains toward a stagger, flashes gold while staggered
      const pf = sb.stagger > 0 ? 0 : Math.max(0, sb.poise / sb.poiseMax), py = by + (lift ? 13 : main ? 14 : 11);
      ctx.fillStyle = 'rgba(0,0,0,0.7)'; ctx.fillRect(bx, py, bw * 0.45, 3);
      ctx.fillStyle = sb.stagger > 0 ? (Math.floor(g.runTime * 14) % 2 ? '#fff2b0' : '#ffd24a') : '#c9a23a'; ctx.fillRect(bx, py, bw * 0.45 * (sb.stagger > 0 ? 1 : pf), 3);
      if (sb.kind === 'colossus' && sb.exposure) {   // armour read-out: SEALED / OPEN / VENTED
        const ex = sb.exposure();
        ctx.textAlign = 'left'; ctx.font = 'bold 8px monospace'; ctx.fillStyle = ex === 'vent' ? '#fff2b0' : ex === 'open' ? '#ffb84a' : '#8fa3bf';
        ctx.fillText(ex === 'vent' ? 'VENTED - PUNISH!' : ex === 'open' ? 'ARMOR OPEN' : 'ARMORED', bx + bw * 0.45 + 6, py + 5);
      }
    }
  }
  if (g.boss && g.boss.state === 'dying') drawVanquished(ctx, g.boss, W);
  if (g.wheelOpen) drawWheel(ctx, g, W);
}

/** LEVEL UP popup: centred card with the stat gains (shown ~2.6 s, sim keeps running). */
export function drawLevelUp(ctx, g, W) {
  const L = g.levelUp, age = L.max - L.t, k = Math.min(1, age * 5, L.t * 3);
  const w = 200, h = 58, x = (W - w) / 2, y = 150 - (1 - Math.min(1, age * 4)) * 12;
  ctx.globalAlpha = k;
  drawGlow(ctx, W / 2, y + h / 2, 120, PAL.cyan, 0.25);
  ctx.fillStyle = 'rgba(7,7,15,0.88)'; ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = PAL.cyan; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);
  ctx.fillStyle = PAL.magenta; ctx.fillRect(x, y, w, 2);
  ctx.textAlign = 'center'; ctx.font = 'bold 15px monospace'; ctx.fillStyle = Math.floor(age * 10) % 2 && age < 0.6 ? PAL.white : PAL.cyan;
  ctx.fillText('LEVEL UP', W / 2, y + 18);
  ctx.font = 'bold 9px monospace'; ctx.fillStyle = PAL.white; ctx.fillText(g.player.cls.name + '  LV ' + L.lv, W / 2, y + 31);
  ctx.font = 'bold 8px monospace'; ctx.fillStyle = PAL.ok; ctx.fillText(L.lines.join('   '), W / 2, y + 47);
  ctx.globalAlpha = 1;
}

export function drawReticle(ctx, p, time) {
  const t = p.lockTarget; if (!t || !t.alive) return;
  const c = center(t); const active = p.charging || p.shootPose > 0;
  const r = Math.max(t.w, t.h) * 0.75 + (active ? 2 : 6) + Math.sin(time * 8) * 1.5;
  const col = p.chargeTier() === 2 ? PAL.magenta : PAL.cyan;
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(time * (active ? 4 : 1.5));
  ctx.strokeStyle = col; ctx.globalAlpha = active ? 1 : 0.6; ctx.lineWidth = 1.5;
  for (let i = 0; i < 4; i++) {
    ctx.rotate(Math.PI / 2);
    ctx.beginPath(); ctx.moveTo(r, -5); ctx.lineTo(r, -r * 0.0 - 0.01); ctx.lineTo(r - 5, 0); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(r - 2, 4); ctx.lineTo(r + 3, 4); ctx.stroke();
  }
  ctx.restore();
  ctx.globalAlpha = active ? 1 : 0.6; ctx.fillStyle = col; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center';
  ctx.fillText('LOCK', c.x, c.y - r - 4); ctx.globalAlpha = 1;
}

export const WHEEL_SLOTS = ['blaster', 'plasma', 'arc', 'cryo']; // up, right, down, left
export function drawWheel(ctx, g, W) {
  const cx = W / 2, cy = 180, R = 70;
  ctx.fillStyle = 'rgba(7,7,15,0.6)'; ctx.fillRect(0, 0, W, 360);
  ctx.strokeStyle = PAL.chromeDark; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(cx, cy, R + 28, 0, Math.PI * 2); ctx.stroke();
  WHEEL_SLOTS.forEach((id, i) => {
    const w = WEAPONS.find((x) => x.id === id), a = -Math.PI / 2 + i * Math.PI / 2;
    const x = cx + Math.cos(a) * R, y = cy + Math.sin(a) * R;
    const unlocked = g.player.unlocked.includes(id), sel = g.wheelSel === id, cur = g.player.weapon.id === id;
    if (sel) drawGlow(ctx, x, y, 40, w.color, 0.8);
    ctx.fillStyle = unlocked ? (sel ? w.color : 'rgba(27,32,51,0.95)') : 'rgba(20,20,26,0.9)';
    ctx.beginPath(); ctx.arc(x, y, 24, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = unlocked ? w.color : '#444'; ctx.lineWidth = cur ? 3 : 1.5; ctx.stroke();
    ctx.fillStyle = unlocked ? (sel ? PAL.bg0 : w.color) : '#555'; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'center';
    const words = unlocked ? w.name.split(/[ -]/).slice(0, 2) : ['LOCKED'];
    words.forEach((s, k) => ctx.fillText(s, x, y - 2 + k * 9 - (words.length - 1) * 3));
  });
  ctx.fillStyle = PAL.chrome; ctx.font = 'bold 9px monospace'; ctx.textAlign = 'center';
  ctx.fillText('AIM STICK • RELEASE SWAP', cx, cy + 4);
}

export function drawBanner(ctx, g, W) {
  const b = g.bannerData; if (!b) return;
  const k = Math.min(1, (b.max - b.t) * 6, b.t * 4);
  const h = 34, y = 100;  // below the Souls HUD + upgrade chips
  ctx.globalAlpha = k;
  ctx.fillStyle = 'rgba(7,7,15,0.85)'; ctx.fillRect(0, y, W, h);
  ctx.fillStyle = b.color; ctx.fillRect(0, y, W, 2); ctx.fillRect(0, y + h - 2, W, 2);
  ctx.font = 'bold 14px monospace'; ctx.textAlign = 'center'; ctx.fillStyle = b.color;
  ctx.fillText(b.title, W / 2 + (1 - k) * 80, y + 16);
  ctx.font = '9px monospace'; ctx.fillStyle = PAL.chrome; ctx.fillText(b.sub, W / 2 - (1 - k) * 80, y + 28);
  ctx.globalAlpha = 1;
}

/** Souls-style boss intro: dark letterbox, the boss rises and roars, then its NAME is carved across the lower third. */
export function drawBossIntro(ctx, g, W, t) {
  const boss = g.boss;
  const foggy = g.spec && g.spec.bossKind === 'colossus';   // Colossus intro is longer (fog rolls in first)
  const bs = foggy ? 5.7 : 3.9, ns = foggy ? 3.6 : 2.0;
  const bars = Math.min(1, t / 0.6) * (t > bs ? Math.max(0, 1 - (t - bs) / 0.4) : 1);
  ctx.fillStyle = 'rgba(0,0,0,0.9)'; ctx.fillRect(0, 0, W, 34 * bars); ctx.fillRect(0, 360 - 34 * bars, W, 34 * bars);
  ctx.fillStyle = `rgba(10,0,0,${0.35 * bars})`; ctx.fillRect(0, 0, W, 360);
  const k = Math.max(0, Math.min(1, (t - ns) / 0.9)), out = t > bs ? Math.max(0, 1 - (t - bs) / 0.4) : 1;
  if (k > 0) {
    ctx.save(); ctx.globalAlpha = k * out; ctx.textAlign = 'center';
    const name = boss.name, size = 22;
    ctx.font = `bold ${size}px Georgia, "Times New Roman", serif`;
    const sp = (1 - k) * 10 + 2, text = name.split('').join(String.fromCharCode(8202).repeat(Math.round(sp / 3)));
    ctx.shadowColor = '#ff5a10'; ctx.shadowBlur = 16 * k; ctx.fillStyle = '#f2e3c2'; ctx.fillText(text, W / 2, 292);
    ctx.shadowBlur = 0; ctx.fillStyle = 'rgba(200,150,80,0.8)'; ctx.fillRect(W / 2 - 150 * k, 300, 300 * k, 1);
    ctx.font = 'italic 11px Georgia, serif'; ctx.fillStyle = 'rgba(230,205,160,0.85)'; const st = g.spec || {}; const si = ['foundry','yard','vault'].indexOf(g.stageId); const n = String((si>=0?si:0)+1).padStart(2,'0'); ctx.fillText(`~ Stage ${n} // ${st.name||'Neon Foundry'} ~`, W / 2, 316);
    ctx.restore();
  }
}

/** "GREAT FOE VANQUISHED" death banner (drawn over the HUD while the boss collapses). */
export function drawVanquished(ctx, boss, W) {
  const t = boss.dyingT - 1.5; if (t <= 0) return;
  const k = Math.min(1, t / 1.2), out = boss.dyingT > 4.6 ? Math.max(0, 1 - (boss.dyingT - 4.6) / 0.7) : 1;
  ctx.save(); ctx.globalAlpha = k * out;
  const band = ctx.createLinearGradient(0, 150, 0, 230); band.addColorStop(0, 'rgba(0,0,0,0)'); band.addColorStop(0.5, 'rgba(0,0,0,0.78)'); band.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = band; ctx.fillRect(0, 140, W, 100);
  ctx.textAlign = 'center'; ctx.font = 'bold 30px Georgia, "Times New Roman", serif';
  const s = 'GREAT FOE VANQUISHED', sp = String.fromCharCode(8202).repeat(Math.round((1 - k) * 6) + 1);
  ctx.shadowColor = '#d8a53a'; ctx.shadowBlur = 20 * k; ctx.fillStyle = '#e8c872'; ctx.fillText(s.split('').join(sp), W / 2, 200);
  ctx.restore();
}

/** "WEAPON ACQUIRED" sequence (X-series get-weapon screen). */
export function drawWeaponGet(ctx, g, W, t, weapon) {
  ctx.fillStyle = PAL.bg0; ctx.fillRect(0, 0, W, 360);
  // rays
  ctx.save(); ctx.translate(W * 0.3, 190); ctx.rotate(t * 0.3);
  for (let i = 0; i < 16; i++) { ctx.rotate(Math.PI / 8); ctx.fillStyle = i % 2 ? 'rgba(255,106,43,0.10)' : 'rgba(255,43,214,0.06)'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(600, -60); ctx.lineTo(600, 60); ctx.fill(); }
  ctx.restore();
  // grid floor
  ctx.strokeStyle = 'rgba(25,240,255,0.2)'; ctx.lineWidth = 1;
  for (let i = 0; i < 12; i++) { const y = 260 + i * i * 1.5; ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
  // hero absorbs weapon: color cycles from cyan to weapon color
  const absorb = Math.min(1, t / 1.4);
  const flashCol = t < 1.4 ? (Math.floor(t * 14) % 2 ? weapon.color : PAL.cyan) : null;
  drawGlow(ctx, W * 0.3, 200, 60 + Math.sin(t * 8) * 8, weapon.color, 0.5 + absorb * 0.4);
  if (t < 1.4) for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2 + t * 3, r = 120 * (1 - absorb); drawGlow(ctx, W * 0.3 + Math.cos(a) * r, 200 + Math.sin(a) * r, 8, weapon.color, 0.9); }
  ctx.save(); ctx.translate(W * 0.3, 240); ctx.scale(2.6, 2.6);
  drawPlayerPose(ctx, { x: 0, y: 0, facing: 1, state: 'IDLE', t, shoot: t > 1.4, action: 'NONE', tint: flashCol }, t);
  ctx.restore();
  if (t > 1.4) {
    const k = Math.min(1, (t - 1.4) / 0.3);
    ctx.globalAlpha = k; ctx.textAlign = 'left';
    ctx.fillStyle = PAL.cyan; ctx.font = 'bold 14px monospace'; ctx.fillText('WEAPON ACQUIRED', W * 0.5, 120);
    ctx.fillStyle = weapon.color; ctx.font = 'bold 26px monospace'; ctx.fillText(weapon.name, W * 0.5, 152);
    ctx.fillStyle = PAL.chrome; ctx.font = '10px monospace';
    ctx.fillText(weapon.desc, W * 0.5, 176);
    const slot = ({ plasma: 'RIGHT', arc: 'DOWN', cryo: 'LEFT' })[weapon.id] || 'RIGHT';
    ctx.fillText(`Added to HUD wheel (${slot} slot). Tap SWAP to cycle, hold SWAP for the wheel.`, W * 0.5, 194);
    ctx.fillStyle = PAL.volt; ctx.fillText(weapon.id === 'arc' ? 'EMP bolt: chains to up to 3 nearby foes' : 'Effective vs: VOLT MANTIS (x2.5)', W * 0.5, 212);
    ctx.fillStyle = PAL.ok; ctx.fillText('Progress saved.', W * 0.5, 230);
    if (t > 2.6 && Math.floor(t * 2) % 2 === 0) { ctx.fillStyle = PAL.white; ctx.font = 'bold 11px monospace'; ctx.fillText('TAP / JUMP TO CONTINUE', W * 0.5, 270); }
    ctx.globalAlpha = 1;
  }
}
