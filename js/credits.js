/** credits.js — in-game credits, including the required Kevin MacLeod CC BY 4.0 lines. */
import { PAL } from './config.js';

const LINES = [
  { kind: 'title', text: 'NEON OVERDRIVE X' },
  { kind: 'dim', text: 'A personal game by Chris Tellez' },
  { kind: 'gap' },
  { kind: 'h', text: 'MUSIC' },
  { kind: 'dim', text: 'Adaptive string orchestra  ·  Option A' },
  { kind: 'gap' },
  { kind: 'body', text: '"Distant Tension" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'body', text: '"Constancy Part Two" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'body', text: '"Dark Fog" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'body', text: '"The Escalation" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'body', text: '"Ghost Processional" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'body', text: '"Final Battle of the Dark Wizards" Kevin MacLeod (incompetech.com)' },
  { kind: 'dim', text: 'Licensed under Creative Commons: By Attribution 4.0 License' },
  { kind: 'dim', text: 'http://creativecommons.org/licenses/by/4.0/' },
  { kind: 'gap' },
  { kind: 'h', text: 'WHERE EACH TRACK PLAYS' },
  { kind: 'body', text: 'Stage 1 start — Distant Tension' },
  { kind: 'body', text: 'Stage 1 mid — Constancy Part Two' },
  { kind: 'body', text: 'Stage 2 start — Dark Fog' },
  { kind: 'body', text: 'Stage 2 mid — The Escalation' },
  { kind: 'body', text: 'Boss approach (both) — Ghost Processional' },
  { kind: 'body', text: 'Boss battle & victory sting — Final Battle of the Dark Wizards' },
  { kind: 'gap' },
  { kind: 'h', text: 'ART & CODE' },
  { kind: 'dim', text: 'Character, enemy, city and VFX credits live in CREDITS.md' },
  { kind: 'body', text: 'Vagabond — pixramen   ·   Striker — OcO' },
  { kind: 'body', text: 'Halberdier — Engvee   ·   Samurai Ossan — Banuar' },
  { kind: 'body', text: 'Hero Knight — LuizMelo' },
  { kind: 'body', text: 'Ignis — Bruno Farias   ·   Warped City / Industrial Night — ansimuz' },
  { kind: 'body', text: 'Scrap Colossus — original for this game' },
  { kind: 'gap' },
  { kind: 'dim', text: 'TAP BACK  ·  ENTER / ESC' },
];

export class CreditsScene {
  constructor(app) { this.app = app; this.input = app.input; this.scroll = 0; this.t = 0; }
  enter() { this.input.mode = 'menu'; this.input.releaseAll(); this.input.takeTaps(); this.input.takeKeyEdges(); this.scroll = 0; }
  update(dt) {
    this.t += dt; this.input.update(dt);
    const W = this.app.viewW;
    this.back = { x: 12, y: 10, w: 70, h: 22 };
    for (const tap of this.input.takeTaps()) {
      const v = this.app.toVirtual(tap);
      const b = this.back;
      if (v.x > b.x && v.x < b.x + b.w && v.y > b.y && v.y < b.y + b.h) { this.app.toStageSelect(); continue; }
      // tap lower half to scroll down, upper (below back) to scroll up
      if (v.y > 200) this.scroll = Math.min(this._maxScroll(), this.scroll + 80);
      else if (v.y > 40) this.scroll = Math.max(0, this.scroll - 80);
    }
    for (const k of this.input.takeKeyEdges()) {
      if (k === 'confirm' || k === 'pause' || k === 'dash') this.app.toStageSelect();
      if (k === 'down') this.scroll = Math.min(this._maxScroll(), this.scroll + 40);
      if (k === 'up') this.scroll = Math.max(0, this.scroll - 40);
    }
  }
  _maxScroll() { return Math.max(0, LINES.length * 16 + 80 - 360); }
  render(ctx, W) {
    const g = ctx.createLinearGradient(0, 0, 0, 360); g.addColorStop(0, '#05040c'); g.addColorStop(1, '#1a0b2e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, 360);
    const b = this.back || { x: 12, y: 10, w: 70, h: 22 };
    ctx.fillStyle = 'rgba(14,16,34,0.92)'; ctx.fillRect(b.x, b.y, b.w, b.h);
    ctx.strokeStyle = PAL.cyan; ctx.strokeRect(b.x + 0.5, b.y + 0.5, b.w - 1, b.h - 1);
    ctx.textAlign = 'center'; ctx.font = 'bold 10px monospace'; ctx.fillStyle = PAL.cyan; ctx.fillText('BACK', b.x + b.w / 2, b.y + 15);

    ctx.save();
    ctx.beginPath(); ctx.rect(0, 40, W, 320); ctx.clip();
    let y = 48 - this.scroll;
    for (const line of LINES) {
      if (line.kind === 'gap') { y += 10; continue; }
      if (line.kind === 'title') { ctx.font = 'bold 20px monospace'; ctx.fillStyle = PAL.white; ctx.fillText(line.text, W / 2, y); y += 22; continue; }
      if (line.kind === 'h') { ctx.font = 'bold 11px monospace'; ctx.fillStyle = PAL.magenta; ctx.fillText(line.text, W / 2, y); y += 16; continue; }
      if (line.kind === 'dim') { ctx.font = '8px monospace'; ctx.fillStyle = PAL.chromeDark; ctx.fillText(line.text, W / 2, y); y += 12; continue; }
      ctx.font = '10px monospace'; ctx.fillStyle = PAL.chrome; ctx.fillText(line.text, W / 2, y); y += 14;
    }
    ctx.restore();
  }
}
