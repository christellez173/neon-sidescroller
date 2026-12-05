/** stageselect.js — title + stage select: 3 stage cards, arsenal (HUD wheel) unlock state, save reset. */
import { PAL } from './config.js';
import { STAGES } from './stages.js';
import { WEAPONS } from './elements.js';
import { drawGlow } from './fx.js';
import { drawVulture } from './boss.js';
import { drawSprite, atlasMeta } from './esprites.js';
import { resetSave } from './save.js';
import { sfx } from './audio.js';
import { classById } from './classes.js';
import * as music from './music.js';

export class StageSelectScene {
  constructor(app) { this.app = app; this.input = app.input; this.sel = 0; this.t = 0; this.toast = null; this.cards = []; this.resetConfirm = 0; }
  enter() { this.layout(this.app.viewW); this.input.mode = 'menu'; this.input.releaseAll(); this.input.takeTaps(); this.input.takeKeyEdges(); }
  layout(W) {
    const cw = Math.min(210, (W - 60) / 3), gap = 12, total = cw * 3 + gap * 2, x0 = (W - total) / 2;
    this.cards = STAGES.map((s, i) => ({ s, x: x0 + i * (cw + gap), y: 92, w: cw, h: 168 }));
    this.resetBtn = { x: W - 100, y: 330, w: 88, h: 20 };
    this.creditsBtn = { x: W - 200, y: 330, w: 88, h: 20 };
    this.classBtn = { x: 12, y: 10, w: 150, h: 24 };
  }
  update(dt) {
    this.t += dt; this.resetConfirm = Math.max(0, this.resetConfirm - dt);
    if (this.toast) { this.toast.t -= dt; if (this.toast.t <= 0) this.toast = null; }
    this.input.update(dt);
    const W = this.app.viewW; this.layout(W);
    for (const tap of this.input.takeTaps()) {
      const v = this.app.toVirtual(tap);
      const cb = this.classBtn;
      if (v.x > cb.x && v.x < cb.x + cb.w && v.y > cb.y && v.y < cb.y + cb.h) { this.app.toClassSelect(true); continue; }
      const cr = this.creditsBtn;
      if (v.x > cr.x && v.x < cr.x + cr.w && v.y > cr.y && v.y < cr.y + cr.h) { this.app.toCredits(); continue; }
      const b = this.resetBtn;
      if (v.x > b.x && v.x < b.x + b.w && v.y > b.y && v.y < b.y + b.h) { this._reset(); continue; }
      this.cards.forEach((c, i) => { if (v.x > c.x && v.x < c.x + c.w && v.y > c.y && v.y < c.y + c.h) { this.sel = i; this._choose(); } });
    }
    for (const k of this.input.takeKeyEdges()) {
      if (k === 'left') this.sel = (this.sel + 2) % 3;
      if (k === 'right') this.sel = (this.sel + 1) % 3;
      if (k === 'confirm' || k === 'jump') this._choose();
      if (k === 'up' || k === 'pause') this.app.toClassSelect(true);
    }
  }
  _reset() {
    if (this.resetConfirm > 0) { this.app.save = resetSave(); music.applySettings(this.app.save); this.toast = { text: 'SAVE DATA RESET', t: 1.6 }; this.resetConfirm = 0; }
    else { this.resetConfirm = 2; this.toast = { text: 'TAP RESET AGAIN TO CONFIRM', t: 2 }; }
  }
  _choose() {
    const s = STAGES[this.sel];
    const unlocked = !s.unlock || this.app.save.cleared[s.unlock];
    if (!s.playable) { this.toast = { text: `${s.name}: designed, not built in this vertical slice`, t: 2 }; sfx.clank(); return; }
    if (!unlocked) { this.toast = { text: 'CLEAR NEON FOUNDRY TO UNLOCK', t: 2 }; sfx.clank(); return; }
    sfx.pickup(); this.app.startStage(s.id);
  }
  render(ctx, W) {
    this.layout(W);
    const t = this.t, save = this.app.save;
    const g = ctx.createLinearGradient(0, 0, 0, 360); g.addColorStop(0, '#05040c'); g.addColorStop(1, '#1a0b2e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
    ctx.strokeStyle = 'rgba(25,240,255,0.08)'; ctx.lineWidth = 1;
    for (let x = (t * 20) % 32; x < W; x += 32) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, 360); ctx.stroke(); }
    for (let y = 0; y < 360; y += 32) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(W, y); ctx.stroke(); }
    // title
    ctx.textAlign = 'center';
    ctx.font = 'bold 30px monospace'; ctx.fillStyle = PAL.magenta; ctx.fillText('NEON OVERDRIVE X', W / 2 + 2, 46);
    ctx.fillStyle = PAL.white; ctx.fillText('NEON OVERDRIVE X', W / 2, 44);
    ctx.font = 'bold 10px monospace'; ctx.fillStyle = PAL.cyan; ctx.fillText('STAGE SELECT  //  TWO STAGES LIVE', W / 2, 64);
    for (let i = 0; i < this.cards.length; i++) {
      const c = this.cards[i], s = c.s, sel = i === this.sel, cleared = !!save.cleared[s.id];
      if (sel) drawGlow(ctx, c.x + c.w / 2, c.y + c.h / 2, c.w * 0.8, s.color, 0.25 + 0.1 * Math.sin(t * 4));
      ctx.fillStyle = 'rgba(14,16,34,0.92)'; ctx.fillRect(c.x, c.y, c.w, c.h);
      ctx.strokeStyle = sel ? s.color : PAL.slate3; ctx.lineWidth = sel ? 2 : 1; ctx.strokeRect(c.x + 0.5, c.y + 0.5, c.w - 1, c.h - 1);
      ctx.fillStyle = s.color; ctx.fillRect(c.x, c.y, c.w, 3);
      ctx.font = 'bold 9px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText(`STAGE 0${i + 1}`, c.x + c.w / 2, c.y + 16);
      ctx.font = 'bold 13px monospace'; ctx.fillStyle = PAL.white; ctx.fillText(s.name, c.x + c.w / 2, c.y + 32);
      // portrait
      const px = c.x + c.w / 2, py = c.y + 80;
      if (s.bossKind === 'ignis') { if (!drawSprite(ctx, 'bosses', 'ig_idle', (t * 5) | 0, px, py + 30, { scale: 0.8, tint: cleared ? '#3a4363' : null })) drawVulture(ctx, px - 23, py - 19, 1, t, cleared ? '#3a4363' : null, 'idle', 1, 1); }
      else if (s.bossKind === 'colossus') { if (!drawSprite(ctx, 'colossus', 'sc_idle', (t * 6) | 0, px, py + 36, { scale: ((atlasMeta('colossus') || {}).drawScale || 0.58) * 0.55 / 1.7, tint: cleared ? '#3a4363' : null })) { drawGlow(ctx, px, py, 34, s.color, 0.35); } }
      else { drawGlow(ctx, px, py, 34, s.color, 0.35); ctx.fillStyle = PAL.slate2; ctx.beginPath(); ctx.arc(px, py, 22, 0, Math.PI * 2); ctx.fill(); ctx.fillStyle = s.color; ctx.font = 'bold 22px monospace'; ctx.fillText('?', px, py + 8); }
      ctx.font = 'bold 10px monospace'; ctx.fillStyle = s.color; ctx.fillText(s.boss, c.x + c.w / 2, c.y + 118);
      ctx.font = '8px monospace'; ctx.fillStyle = PAL.chrome; ctx.fillText(`${s.element}  //  WEAK: ${s.weakTo}`, c.x + c.w / 2, c.y + 132);
      const unlocked = !s.unlock || save.cleared[s.unlock];
      const status = cleared ? 'CLEARED ✓' : !s.playable ? 'NOT IN SLICE' : !unlocked ? 'LOCKED' : 'READY';
      ctx.fillStyle = cleared ? PAL.ok : (s.playable && unlocked) ? PAL.cyan : PAL.chromeDark; ctx.font = 'bold 9px monospace'; ctx.fillText(status, c.x + c.w / 2, c.y + 152);
      if (cleared && save.bestTime[s.id]) { ctx.font = '7px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText(`BEST ${save.bestTime[s.id]}s`, c.x + c.w / 2, c.y + 162); }
    }
    // arsenal
    ctx.font = 'bold 9px monospace'; ctx.fillStyle = PAL.chrome; ctx.fillText('ARSENAL  //  HUD WHEEL', W / 2, 280);
    const ax0 = W / 2 - 2 * 78 + 4;
    WEAPONS.forEach((w, i) => {
      const on = save.unlocked.includes(w.id), x = ax0 + i * 78;
      ctx.globalAlpha = on ? 1 : 0.35; ctx.fillStyle = 'rgba(14,16,34,0.95)'; ctx.fillRect(x, 288, 70, 26);
      ctx.strokeStyle = on ? w.color : '#555'; ctx.strokeRect(x + 0.5, 288.5, 69, 25);
      ctx.fillStyle = on ? w.color : '#777'; ctx.font = 'bold 7px monospace';
      const words = on ? w.name.split(' ') : ['LOCKED'];
      words.slice(0, 2).forEach((s, k) => ctx.fillText(s, x + 35, 299 + k * 9 - (words.length > 1 ? 0 : -4)));
      ctx.globalAlpha = 1;
    });
    const cl = classById(save.classId), cb = this.classBtn;
    ctx.fillStyle = 'rgba(14,16,34,0.92)'; ctx.fillRect(cb.x, cb.y, cb.w, cb.h); ctx.strokeStyle = cl.color; ctx.lineWidth = 1.5; ctx.strokeRect(cb.x + 0.5, cb.y + 0.5, cb.w - 1, cb.h - 1);
    ctx.textAlign = 'left'; ctx.font = 'bold 8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText('CLASS (TAP TO CHANGE)', cb.x + 6, cb.y + 9);
    ctx.font = 'bold 10px monospace'; ctx.fillStyle = cl.color; ctx.fillText(cl.name + ' \u25B8', cb.x + 6, cb.y + 20); ctx.textAlign = 'center';
    const cr = this.creditsBtn;
    ctx.strokeStyle = PAL.slate3; ctx.strokeRect(cr.x + 0.5, cr.y + 0.5, cr.w, cr.h);
    ctx.fillStyle = PAL.chrome; ctx.font = '8px monospace'; ctx.fillText('CREDITS', cr.x + cr.w / 2, cr.y + 13);
    const b = this.resetBtn;
    ctx.strokeStyle = this.resetConfirm > 0 ? PAL.danger : PAL.slate3; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w, b.h);
    ctx.fillStyle = this.resetConfirm > 0 ? PAL.danger : PAL.chromeDark; ctx.font = '8px monospace'; ctx.fillText('RESET SAVE', b.x + b.w / 2, b.y + 13);
    ctx.textAlign = 'left'; ctx.fillStyle = PAL.chromeDark; ctx.font = '8px monospace';
    ctx.fillText(this.input.touchVisible ? 'TAP A STAGE' : '←/→ + ENTER (↑ = CLASS)   |   MOVE: ←→/AD  JUMP: Z/K/SPACE  BLAST: X/J  DASH: C/L  SABER: V/I  SWAP: Q (hold=wheel)', 12, 344);
    if (this.toast) { ctx.textAlign = 'center'; ctx.fillStyle = 'rgba(7,7,15,0.9)'; ctx.fillRect(W / 2 - 180, 240, 360, 22); ctx.fillStyle = PAL.fire; ctx.font = 'bold 9px monospace'; ctx.fillText(this.toast.text, W / 2, 255); }
  }
}
