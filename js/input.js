/**
 * input.js — unified action input: multi-touch virtual controls + keyboard fallback.
 *
 * Raw device events are queued, then latched once per fixed step in update():
 *   held[a]     true while the action is down (a sub-frame tap still counts for 1 step)
 *   pressed[a]  rising edge this step       released[a] falling edge this step
 *   age[a]      seconds since last press -> powers input buffering via buffered(a, window)
 * Actions: jump, dash, shoot, sword, swap, pause
 * Axes:    moveX, moveY in [-1, 1] (floating thumbstick or keys)
 */
import { TOUCH } from './config.js';

const ACTIONS = ['jump', 'dash', 'shoot', 'sword', 'swap', 'pause'];
const KEYMAP = {
  ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right',
  ArrowUp: 'up', KeyW: 'up', ArrowDown: 'down', KeyS: 'down',
  Space: 'jump', KeyK: 'jump', KeyZ: 'jump',
  KeyJ: 'shoot', KeyX: 'shoot',
  KeyL: 'dash', KeyC: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
  KeyI: 'sword', KeyV: 'sword', KeyU: 'sword',
  KeyQ: 'swap', KeyE: 'swap',
  Escape: 'pause', KeyP: 'pause',
  Enter: 'confirm',
};

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.mode = 'menu';            // 'menu' => pointer taps go to UI; 'game' => virtual pad
    this.touchVisible = matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
    this.held = {}; this.pressed = {}; this.released = {}; this.age = {};
    this._down = {}; this._pq = {}; this._rq = {};
    for (const a of ACTIONS) { this.held[a] = this.pressed[a] = this.released[a] = false; this.age[a] = Infinity; this._down[a] = false; }
    this.keys = {}; this.keyEdges = [];
    this.moveX = 0; this.moveY = 0;
    this.taps = [];                 // UI taps {x,y} in CSS px
    this.pointers = new Map();      // pointerId -> {kind:'stick'|'btn'|'ui', btn, ox, oy, x, y}
    this.stick = null;              // {ox, oy, x, y} for drawing
    this.cssW = 1; this.cssH = 1; this.buttons = [];
    this._bind();
  }

  layout(cssW, cssH) {
    this.cssW = cssW; this.cssH = cssH;
    const s = Math.min(1.25, Math.max(0.8, cssH / 400));   // scale pads for small/large phones
    const R = (r) => r * s;
    const W = cssW, H = cssH;
    this.buttons = [
      { id: 'jump',  label: 'JUMP',  x: W - R(68),  y: H - R(70),  r: R(40), color: '#19f0ff', slide: true },
      { id: 'shoot', label: 'BLAST', x: W - R(160), y: H - R(56),  r: R(38), color: '#ff2bd6', slide: false },
      { id: 'dash',  label: 'DASH',  x: W - R(58),  y: H - R(166), r: R(32), color: '#c9d3e6', slide: true },
      { id: 'sword', label: 'SABER', x: W - R(146), y: H - R(146), r: R(34), color: '#5dff9a', slide: true },
      { id: 'swap',  label: 'SWAP',  x: W - R(240), y: H - R(44),  r: R(26), color: '#ffb02b', slide: false },
    ];
    this.pauseBtn = { x: W - 30, y: 26, r: 20 };
  }

  _bind() {
    const c = this.canvas;
    const pos = (e) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { c.setPointerCapture(e.pointerId); } catch (_) {}
      if (e.pointerType === 'touch') this.touchVisible = true;
      const p = pos(e);
      if (this.mode !== 'game') { this.taps.push(p); this.pointers.set(e.pointerId, { kind: 'ui' }); return; }
      if (Math.hypot(p.x - this.pauseBtn.x, p.y - this.pauseBtn.y) < this.pauseBtn.r + 8) {
        this._press('pause'); this.pointers.set(e.pointerId, { kind: 'btn', btn: 'pause' }); return;
      }
      const b = this._hitButton(p.x, p.y);
      if (b) { this._press(b.id); this.pointers.set(e.pointerId, { kind: 'btn', btn: b.id, slide: b.slide }); return; }
      if (p.x < this.cssW * 0.5) {
        const st = { kind: 'stick', ox: p.x, oy: p.y, x: p.x, y: p.y };
        this.pointers.set(e.pointerId, st); this.stick = st; return;
      }
      this.pointers.set(e.pointerId, { kind: 'none' });
    }, { passive: false });
    c.addEventListener('pointermove', (e) => {
      const ptr = this.pointers.get(e.pointerId); if (!ptr) return;
      const p = pos(e);
      if (ptr.kind === 'stick') {
        ptr.x = p.x; ptr.y = p.y;
        // Floating stick follows the thumb if it drags past the rim (keeps direction changes instant)
        const dx = p.x - ptr.ox, dy = p.y - ptr.oy, d = Math.hypot(dx, dy), R = TOUCH.stickRadius * 1.4;
        if (d > R) { ptr.ox = p.x - dx / d * R; ptr.oy = p.y - dy / d * R; }
      } else if (ptr.kind === 'btn' && ptr.slide) {
        // Thumb-roll: sliding from DASH onto JUMP presses JUMP without lifting.
        const b = this._hitButton(p.x, p.y);
        if (b && b.id !== ptr.btn && b.slide) { this._release(ptr.btn); this._press(b.id); ptr.btn = b.id; }
      }
    });
    const end = (e) => {
      if (e.type === 'pointerup') this.onAnyGesture && this.onAnyGesture();   // user activation lands on pointerup
      const ptr = this.pointers.get(e.pointerId); if (!ptr) return;
      if (ptr.kind === 'btn') this._release(ptr.btn);
      if (ptr.kind === 'stick' && this.stick === ptr) this.stick = null;
      this.pointers.delete(e.pointerId);
    };
    c.addEventListener('pointerup', end); c.addEventListener('pointercancel', end);
    c.addEventListener('contextmenu', (e) => e.preventDefault());

    window.addEventListener('keydown', (e) => {
      const k = KEYMAP[e.code]; if (!k) return;
      e.preventDefault();
      this.touchVisible = false;
      this.onAnyGesture && this.onAnyGesture();
      if (e.repeat) return;
      this.keys[k] = true; this.keyEdges.push(k);
      if (ACTIONS.includes(k)) this._press(k);
    });
    window.addEventListener('keyup', (e) => {
      const k = KEYMAP[e.code]; if (!k) return;
      this.keys[k] = false;
      if (ACTIONS.includes(k)) this._release(k);
    });
    window.addEventListener('blur', () => this.releaseAll());
  }

  _hitButton(x, y) {
    let best = null, bd = Infinity;
    for (const b of this.buttons) {
      const d = Math.hypot(x - b.x, y - b.y);
      if (d < b.r * 1.3 && d < bd) { best = b; bd = d; }   // 30% forgiveness ring
    }
    return best;
  }
  _press(a) { if (!this._down[a]) { this._down[a] = true; this._pq[a] = true; } }
  _release(a) { if (this._down[a]) { this._down[a] = false; this._rq[a] = true; } }
  releaseAll() {
    for (const a of ACTIONS) this._release(a);
    this.keys = {}; this.pointers.clear(); this.stick = null;
  }

  /** Latch queued events. Call exactly once per fixed simulation step. */
  update(dt) {
    for (const a of ACTIONS) {
      this.pressed[a] = !!this._pq[a]; this.released[a] = !!this._rq[a];
      this.held[a] = this._down[a] || this.pressed[a];
      this._pq[a] = this._rq[a] = false;
      this.age[a] = this.pressed[a] ? 0 : this.age[a] + dt;
    }
    let mx = (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0);
    let my = (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0);
    if (this.stick) {
      const dx = (this.stick.x - this.stick.ox) / TOUCH.stickRadius, dy = (this.stick.y - this.stick.oy) / TOUCH.stickRadius;
      const m = Math.hypot(dx, dy);
      if (m > TOUCH.deadzone) {
        const k = Math.min(1, m);
        // Snap horizontal to full speed past 55% deflection: digital-feeling platforming on glass.
        const nx = dx / m * k, ny = dy / m * k;
        mx = Math.abs(nx) > 0.55 ? Math.sign(nx) : nx / 0.55 * 0.6;
        my = Math.abs(ny) > 0.55 ? Math.sign(ny) : 0;
      }
    }
    this.moveX = Math.max(-1, Math.min(1, mx)); this.moveY = my;
  }
  /** Raw stick vector for the weapon wheel (-1..1), or keys. */
  aimVector() {
    if (this.stick) return { x: (this.stick.x - this.stick.ox) / TOUCH.stickRadius, y: (this.stick.y - this.stick.oy) / TOUCH.stickRadius };
    return { x: (this.keys.right ? 1 : 0) - (this.keys.left ? 1 : 0), y: (this.keys.down ? 1 : 0) - (this.keys.up ? 1 : 0) };
  }
  buffered(a, win) { return this.age[a] <= win; }
  consume(a) { this.age[a] = Infinity; this.pressed[a] = false; }
  takeTaps() { const t = this.taps; this.taps = []; return t; }
  takeKeyEdges() { const k = this.keyEdges; this.keyEdges = []; return k; }

  /** Draw the virtual pad in CSS-pixel space (caller sets transform). */
  drawTouch(ctx) {
    if (!this.touchVisible || this.mode !== 'game') return;
    ctx.save();
    ctx.lineWidth = 2;
    // pause
    const pb = this.pauseBtn;
    ctx.globalAlpha = 0.55; ctx.strokeStyle = '#c9d3e6';
    ctx.beginPath(); ctx.arc(pb.x, pb.y, pb.r, 0, Math.PI * 2); ctx.stroke();
    ctx.fillStyle = '#c9d3e6'; ctx.fillRect(pb.x - 6, pb.y - 7, 4, 14); ctx.fillRect(pb.x + 2, pb.y - 7, 4, 14);
    // stick
    if (this.stick) {
      const s = this.stick, R = TOUCH.stickRadius;
      ctx.globalAlpha = 0.35; ctx.strokeStyle = '#19f0ff'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(s.ox, s.oy, R, 0, Math.PI * 2); ctx.stroke();
      let dx = s.x - s.ox, dy = s.y - s.oy; const d = Math.hypot(dx, dy); if (d > R) { dx = dx / d * R; dy = dy / d * R; }
      ctx.globalAlpha = 0.6; ctx.fillStyle = '#19f0ff';
      ctx.beginPath(); ctx.arc(s.ox + dx, s.oy + dy, R * 0.45, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.globalAlpha = 0.12; ctx.strokeStyle = '#19f0ff'; ctx.setLineDash([6, 6]);
      ctx.beginPath(); ctx.arc(110, this.cssH - 100, TOUCH.stickRadius, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.globalAlpha = 0.22; ctx.fillStyle = '#c9d3e6'; ctx.font = '11px monospace'; ctx.textAlign = 'center';
      ctx.fillText('MOVE', 110, this.cssH - 96);
    }
    // buttons
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const b of this.buttons) {
      const on = this._down[b.id];
      ctx.globalAlpha = on ? 0.75 : 0.38;
      ctx.fillStyle = on ? b.color : 'rgba(20,24,40,0.8)';
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = b.color; ctx.lineWidth = on ? 4 : 2.5; ctx.stroke();
      ctx.globalAlpha = on ? 1 : 0.8; ctx.fillStyle = on ? '#07070f' : b.color;
      ctx.font = `bold ${Math.round(b.r * 0.36)}px monospace`;
      ctx.fillText(b.label, b.x, b.y);
    }
    ctx.restore();
  }
}
