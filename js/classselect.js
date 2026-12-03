/**
 * classselect.js — Dark-Souls style CLASS SELECT: roster list (left), big animated sprite preview (centre),
 * stat bars + perks + lore (right), CONFIRM / BACK buttons. Touch-first: tap a row to preview, tap CONFIRM
 * (or the selected row again) to commit. Choice is saved (save.classId -> localStorage). Locked "???" slots tease more classes.
 * Data comes entirely from classes.js.
 */
import { PAL, SWORD } from './config.js';
import { CLASSES, LOCKED_SLOTS, statBars } from './classes.js';
import { spriteReady, pickFrame, drawFrame, atlases } from './sprites.js';
import { drawGlow } from './fx.js';
import { writeSave } from './save.js';
import { sfx } from './audio.js';

const ROW_H = 40, ROW_GAP = 3, LIST_X = 14, LIST_Y = 64, LIST_W = 206;

export class ClassSelectScene {
  /** @param {boolean} canBack true when opened from stage select (shows BACK) */
  constructor(app, canBack = false) {
    this.app = app; this.input = app.input; this.canBack = canBack; this.t = 0; this.pt = 0; this.toast = null;
    const cur = CLASSES.findIndex((c) => c.id === app.save.classId); this.sel = cur >= 0 ? cur : 0;
  }
  enter() { this.input.mode = 'menu'; this.input.releaseAll(); this.input.takeTaps(); this.input.takeKeyEdges(); }
  get slots() { return CLASSES.length + LOCKED_SLOTS; }
  rowRect(i) { return { x: LIST_X, y: LIST_Y + i * (ROW_H + ROW_GAP), w: LIST_W, h: ROW_H }; }
  buttons(W) { return { confirm: { x: 14 + LIST_W / 2 + 18, y: 330, w: 0, h: 0 }, ok: { x: LIST_X, y: 332, w: 104, h: 22 }, back: { x: LIST_X + 112, y: 332, w: 94, h: 22 } }; }
  select(i) { if (i !== this.sel) { this.sel = i; this.pt = 0; sfx.clank(); } }
  confirm() {
    const c = CLASSES[this.sel]; if (!c) return;
    this.app.save.classId = c.id; writeSave(this.app.save); sfx.pickup();
    this.app.toStageSelect();
  }
  update(dt) {
    this.t += dt; this.pt += dt;
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    this.input.update(dt);
    const W = this.app.viewW, B = this.buttons(W), hit = (r, v) => v.x > r.x && v.x < r.x + r.w && v.y > r.y && v.y < r.y + r.h;
    for (const tap of this.input.takeTaps()) {
      const v = this.app.toVirtual(tap);
      if (hit(B.ok, v)) { this.confirm(); continue; }
      if (this.canBack && hit(B.back, v)) { this.app.toStageSelect(); continue; }
      for (let i = 0; i < this.slots; i++) if (hit(this.rowRect(i), v)) {
        if (i >= CLASSES.length) { this.toast = { text: '??? — MORE CLASSES COMING SOON', t: 1.6 }; sfx.clank(); this.select(i); }
        else if (i === this.sel) this.confirm(); else this.select(i);
      }
    }
    for (const k of this.input.takeKeyEdges()) {
      if (k === 'up') this.select((this.sel + this.slots - 1) % this.slots);
      if (k === 'down') this.select((this.sel + 1) % this.slots);
      if (k === 'confirm' || k === 'jump') { if (this.sel < CLASSES.length) this.confirm(); else this.toast = { text: '??? — MORE CLASSES COMING SOON', t: 1.6 }; }
      if (k === 'pause' && this.canBack) this.app.toStageSelect();
    }
  }
  render(ctx, W) {
    const t = this.t, c = CLASSES[this.sel], accent = c ? c.color : PAL.chromeDark;
    const g = ctx.createLinearGradient(0, 0, 0, 360); g.addColorStop(0, '#05040c'); g.addColorStop(1, '#16092a');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
    ctx.strokeStyle = 'rgba(25,240,255,0.06)'; ctx.lineWidth = 1;
    for (let x = (t * 14) % 32; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 360); ctx.stroke(); }
    // title
    ctx.textAlign = 'center'; ctx.font = 'bold 22px monospace'; ctx.fillStyle = PAL.magenta; ctx.fillText('SELECT YOUR CLASS', W / 2 + 2, 36);
    ctx.fillStyle = PAL.white; ctx.fillText('SELECT YOUR CLASS', W / 2, 34);
    ctx.font = '8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText('NEON OVERDRIVE X', W / 2, 50);
    // ---- roster list
    for (let i = 0; i < this.slots; i++) {
      const r = this.rowRect(i), cl = CLASSES[i], on = i === this.sel, cur = cl && cl.id === this.app.save.classId;
      ctx.fillStyle = on ? 'rgba(30,24,52,0.97)' : 'rgba(12,13,28,0.9)'; ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.strokeStyle = on ? (cl ? cl.color : PAL.slate3) : '#2a3149'; ctx.lineWidth = on ? 2 : 1; ctx.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
      if (cl) {
        ctx.fillStyle = cl.color; ctx.fillRect(r.x, r.y, 4, r.h);
        this.portrait(ctx, cl, r.x + 24, r.y + r.h - 5, 0.8);
        ctx.textAlign = 'left'; ctx.font = 'bold 11px monospace'; ctx.fillStyle = on ? PAL.white : PAL.chrome; ctx.fillText(cl.name, r.x + 46, r.y + 17);
        ctx.font = '7px monospace'; ctx.fillStyle = cl.color; ctx.fillText(cl.title, r.x + 46, r.y + 29);
        if (cur) { ctx.fillStyle = PAL.ok; ctx.font = 'bold 7px monospace'; ctx.textAlign = 'right'; ctx.fillText('EQUIPPED', r.x + r.w - 6, r.y + 12); }
      } else {
        ctx.globalAlpha = on ? 0.9 : 0.55; ctx.textAlign = 'left';
        ctx.fillStyle = '#2a3149'; ctx.fillRect(r.x + 10, r.y + 12, 22, 20);                       // padlock body
        ctx.strokeStyle = '#4a5578'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(r.x + 21, r.y + 12, 6, Math.PI, 0); ctx.stroke();
        ctx.fillStyle = '#0a0b16'; ctx.fillRect(r.x + 19, r.y + 18, 4, 8);
        ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#6a7596'; ctx.fillText('??? ???', r.x + 46, r.y + 17);
        ctx.font = '7px monospace'; ctx.fillText('LOCKED', r.x + 46, r.y + 29); ctx.globalAlpha = 1;
      }
    }
    // ---- preview stage (centre)
    const px0 = LIST_X + LIST_W + 12, px1 = W - 322, pcx = (px0 + px1) / 2;
    if (c) {
      drawGlow(ctx, pcx, 230, 120, accent, 0.28 + 0.06 * Math.sin(t * 3));
      ctx.fillStyle = 'rgba(8,8,18,0.8)'; ctx.beginPath(); ctx.ellipse(pcx, 262, 70, 11, 0, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = accent; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.ellipse(pcx, 262, 70, 11, 0, 0, Math.PI * 2); ctx.stroke();
      this.preview(ctx, c, pcx, 262);
      ctx.textAlign = 'center'; ctx.font = 'bold 18px monospace'; ctx.fillStyle = accent; ctx.fillText(c.name, pcx, 96);
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = PAL.chrome; ctx.fillText(c.title, pcx, 110);
    } else {
      ctx.textAlign = 'center'; ctx.font = 'bold 60px monospace'; ctx.fillStyle = 'rgba(80,90,130,0.5)'; ctx.fillText('?', pcx, 230);
      ctx.font = 'bold 11px monospace'; ctx.fillStyle = '#6a7596'; ctx.fillText('CLASS LOCKED', pcx, 258);
    }
    // ---- right panel: stats / perks / lore
    const rx = W - 312, rw = 298;
    ctx.fillStyle = 'rgba(10,11,24,0.88)'; ctx.fillRect(rx, 62, rw, 292); ctx.strokeStyle = c ? c.color : '#2a3149'; ctx.lineWidth = 1; ctx.strokeRect(rx + 0.5, 62.5, rw - 1, 291);
    ctx.textAlign = 'left';
    if (c) {
      ctx.font = 'bold 8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText('ATTRIBUTES', rx + 10, 76);
      statBars(c).forEach(([label, v, txt], i) => {
        const y = 82 + i * 14, bw = 150, lucky = label === 'LUCK';
        ctx.font = 'bold 8px monospace'; ctx.fillStyle = lucky ? PAL.volt : PAL.chrome; ctx.fillText(label, rx + 10, y + 8);
        ctx.fillStyle = '#1b2033'; ctx.fillRect(rx + 72, y, bw, 9);
        const fw = Math.round(bw * v), col = lucky ? PAL.volt : c.color;
        ctx.fillStyle = col; ctx.fillRect(rx + 72, y, fw, 9); ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.fillRect(rx + 72, y, fw, 2);
        ctx.fillStyle = '#0a0b16'; for (let k = 1; k < 10; k++) ctx.fillRect(rx + 72 + k * bw / 10 - 0.5, y, 1, 9);   // tick marks
        ctx.strokeStyle = '#3a4363'; ctx.strokeRect(rx + 72.5, y + 0.5, bw - 1, 8);
        ctx.font = '8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText(txt, rx + 72 + bw + 8, y + 8);
      });
      ctx.font = 'bold 8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText('PLAYSTYLE', rx + 10, 207);
      c.perks.forEach((p, i) => { const x = rx + 10 + (i % 2) * 142, y = 212 + Math.floor(i / 2) * 15; ctx.fillStyle = 'rgba(30,34,60,0.9)'; ctx.fillRect(x, y, 136, 12); ctx.fillStyle = c.color; ctx.fillRect(x, y, 2, 12); ctx.font = '7px monospace'; ctx.fillStyle = PAL.white; ctx.fillText(p, x + 6, y + 9); });
      ctx.font = '8px monospace'; ctx.fillStyle = PAL.chrome;
      wrap(ctx, c.lore, rw - 20, 58).forEach((ln, i) => ctx.fillText(ln, rx + 10, 262 + i * 11));
    } else {
      ctx.textAlign = 'center'; ctx.font = 'bold 12px monospace'; ctx.fillStyle = '#6a7596'; ctx.fillText('??? ???', rx + rw / 2, 150);
      ctx.font = '8px monospace'; ctx.fillText('A new class is coming soon.', rx + rw / 2, 170);
      ctx.fillText('Check back after the next update.', rx + rw / 2, 182);
    }
    // ---- buttons
    const B = this.buttons(W);
    const ok = this.sel < CLASSES.length;
    ctx.textAlign = 'center';
    ctx.fillStyle = ok ? accent : '#2a3149'; ctx.fillRect(B.ok.x, B.ok.y, B.ok.w, B.ok.h);
    ctx.fillStyle = ok ? '#05040c' : '#6a7596'; ctx.font = 'bold 11px monospace'; ctx.fillText(ok ? 'CONFIRM' : 'LOCKED', B.ok.x + B.ok.w / 2, B.ok.y + 15);
    if (this.canBack) { ctx.strokeStyle = PAL.chromeDark; ctx.lineWidth = 1; ctx.strokeRect(B.back.x + 0.5, B.back.y + 0.5, B.back.w, B.back.h); ctx.fillStyle = PAL.chrome; ctx.font = 'bold 10px monospace'; ctx.fillText('BACK', B.back.x + B.back.w / 2, B.back.y + 15); }
    ctx.textAlign = 'left'; ctx.font = '7px monospace'; ctx.fillStyle = PAL.chromeDark;
    ctx.fillText(this.input.touchVisible ? 'TAP A CLASS TO PREVIEW  -  TAP AGAIN OR CONFIRM TO CHOOSE' : '\u2191/\u2193 SELECT   ENTER CONFIRM' + (this.canBack ? '   ESC BACK' : ''), px0, 352);
    if (this.toast) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(7,7,15,0.92)'; ctx.fillRect(W / 2 - 150, 300, 300, 22); ctx.fillStyle = PAL.fire; ctx.font = 'bold 9px monospace'; ctx.fillText(this.toast.text, W / 2, 315); }
  }
  /** Small static idle portrait for list rows (falls back to a coloured disc if the atlas isn't ready). */
  portrait(ctx, cl, x, y, k) {
    if (!spriteReady(cl.sprite)) { ctx.fillStyle = cl.color; ctx.beginPath(); ctx.arc(x, y - 14, 8, 0, 7); ctx.fill(); return; }
    ctx.save(); ctx.beginPath(); ctx.rect(LIST_X + 5, y - ROW_H + 3, LIST_W - 7, ROW_H - 2); ctx.clip();   // keep wide capes inside the row
    ctx.translate(x + 4, y); ctx.scale(k, k); ctx.imageSmoothingEnabled = false;
    const f = pickFrame({ sprite: cl.sprite, state: 'IDLE', t: this.t }); drawFrame(ctx, cl.sprite, f.anim, f.f); ctx.restore();
  }
  /** Big looping showcase: idle -> run -> 3-hit combo -> dash -> shot, driven through the real pickFrame(). */
  preview(ctx, cl, x, y) {
    if (!spriteReady(cl.sprite)) return;
    const tt = this.pt % 8.2, base = { sprite: cl.sprite, facing: 1, t: this.pt };
    let p;
    if (tt < 1.8) p = { ...base, state: 'IDLE' };
    else if (tt < 3.2) p = { ...base, state: 'RUN' };
    else if (tt < 5.2) { const cm = cl.stats.comboMax || 3, k = Math.floor((tt - 3.2) / 0.5) % cm, d = SWORD.combo[(k + 1 >= cm ? 3 : k + 1) - 1], local = ((tt - 3.2) % 0.5); p = { ...base, state: 'IDLE', action: 'SLASH_' + (k + 1), slashT: Math.min(local, d.time), slashDur: d.time }; if (local > d.time) p = { ...base, state: 'IDLE' }; }
    else if (tt < 5.8) p = { ...base, state: 'DASH', stateT: tt - 5.2 };
    else if (tt < 6.4) p = { ...base, state: 'IDLE', shoot: true };
    else p = { ...base, state: 'IDLE' };
    const sc = 120 / (cl.heroPx * atlases[cl.sprite].meta.scale);   // normalise: every class ~120px tall on screen
    ctx.save(); ctx.translate(Math.round(x), y); ctx.scale(sc, sc);
    const f = pickFrame(p); drawFrame(ctx, cl.sprite, f.anim, f.f); ctx.restore();
  }
}

function wrap(ctx, text, maxW, maxChars) {
  const words = text.split(' '), lines = []; let cur = '';
  for (const w of words) { if ((cur + ' ' + w).trim().length > maxChars) { lines.push(cur); cur = w; } else cur = (cur + ' ' + w).trim(); }
  if (cur) lines.push(cur); return lines.slice(0, 7);
}
