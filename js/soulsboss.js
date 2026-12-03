/**
 * soulsboss.js — Souls-like boss framework + the two bosses built on it.
 *
 *  IGNIS (stage 1 boss)     Engvee "Boss Creature" sprites, ember-tinted. Ground fighter with telegraphed, delayed and feinted
 *                           claws, a grab, a leap, a quake roar; at 50% HP it TRANSFORMS (new moves, +25% tempo, fire aura).
 *  JUGGERNAUT (mini-boss)   Kronovi Mecha-Stone Golem sprites. Piston punches, delayed smash, cannon arm, a grab and (phase 2)
 *                           an overcharge beam. Same poise / phase rules, lives inside the combat zone.
 *
 * Shared rules
 *  - A move is a list of timed STEPS (wind-up -> strike -> recovery). Wind-ups carry a red tell (gold = grab, can't be
 *    blocked, only dodged). Recovery steps are the punish window.
 *  - POISE: hits chip it (half while the boss is mid-attack). At 0 the boss is STAGGERED for ~2.3 s: it drops its attack and
 *    takes x1.5 damage (riposte window). Poise then regenerates and the boss resists stagger for a few seconds.
 *  - PHASE 2 at 50% HP: transformation cutscene beat (invulnerable roar), tempo x1.25, extra moves.
 *  - Death: slow-motion, collapse animation, "GREAT FOE VANQUISHED" banner, then the reward.
 */
import { PAL } from './config.js';
import { Projectile, center, overlap, resolveDamage } from './combat.js';
import { drawGlow } from './fx.js';
import { sfx } from './audio.js';
import { drawSprite, frameIdx, animDur, anim, atlasReady, atlasImg } from './esprites.js';

const AT = 'bosses';
const sgn = (v) => (v < 0 ? -1 : 1);
const lerp = (a, b, t) => a + (b - a) * t;

export class SoulsBoss {
  constructor(o) {
    this.kind = o.kind; this.name = o.name; this.title = o.title; this.w = o.w; this.h = o.h;
    this.pre = o.pre; this.pre2 = o.pre2 || o.pre; this.scale = o.scale;
    this.maxHp = o.hp; this.hp = o.hp; this.poiseMax = o.poise; this.poise = o.poise;
    this.bounds = o.bounds; this.floorY = o.floorY; this.x = o.x; this.y = o.floorY - o.h;
    this.alive = true; this.boss = true; this.phase = 1; this.state = 'intro'; this.facing = -1; this.t = 0; this.flash = 0;
    this.act = null; this.idleT = 0.6; this.approachT = 0; this.nextMove = null; this.lastMove = null; this.history = [];
    this.stagger = 0; this.staggerCd = 0; this.noHitT = 0; this.untargetable = true; this.vx = 0; this.vy = 0;
    this.anim = 'idle'; this.frame = 0; this.tele = null; this.dyingT = 0; this.transT = 0; this.vanq = 0;
    this.markers = []; this.contact = 2; this.idleFps = 5; this.xp = o.xp || 0; this.boomScale = 2.2; this.onGround = true;
  }
  get speed() { return this.phase === 1 ? 1 : 1.25; }
  get pr() { return this.phase === 2 ? this.pre2 : this.pre; }
  begin() { this.state = 'fight'; this.untargetable = false; this.idleT = 0.7; this.act = null; }

  // ------------------------------------------------------------------ damage / poise
  takeHit(info, game) {
    if (!this.alive || this.state === 'intro' || this.state === 'transform' || this.state === 'dying') return 'immune';
    const dmg0 = resolveDamage(this.kind, info.dmg, info.element);
    const c = center(this);
    if (dmg0 <= 0) { game.fx.text(c.x, this.y - 6, 'ABSORBED', PAL.hot, 9); this.hp = Math.min(this.maxHp, this.hp + 2); return 'immune'; }
    let dmg = dmg0;
    const staggered = this.stagger > 0;
    if (staggered) {
      dmg = Math.round(dmg * 1.5);
      if (!this.ripostedT || this.ripostedT <= 0) { this.ripostedT = 0.5; game.fx.text(c.x, this.y - 18, 'RIPOSTE!', '#ffd24a', 11, 1); game.fx.stop(0.07); game.fx.ring(c.x, c.y, '#ffd24a', 26); }
    }
    this.hp -= dmg; this.flash = 0.08; this.noHitT = 0;
    if (dmg0 > info.dmg) { game.fx.text(c.x, this.y - 8, 'WEAKNESS!', PAL.ice, 10); game.fx.stop(0.05); }
    if (info.isBeam) { game.fx.stop(0.08); game.fx.shake(0.2); }
    sfx.hit();
    // poise: chip it; mid-attack the boss has "hyper armour" (half)
    if (!staggered && this.staggerCd <= 0) {
      this.poise -= dmg0 * (this.act && !this.act.recovering ? 0.5 : 1) * (info.isSword ? 1.2 : 1);
      if (this.poise <= 0) this._stagger(game);
    }
    if (this.hp <= 0) { this.hp = 0; this._startDying(game); return 'hit'; }
    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) this._transform(game);
    return 'hit';
  }
  _stagger(game) {
    this.poise = 0; this.stagger = 2.3; this.staggerT0 = 2.3; this.act = null; this.tele = null; this.ripostedT = 0; this.markers = [];
    const c = center(this); this.vx = 0;
    game.fx.stop(0.12); game.fx.shake(0.35); game.fx.ring(c.x, c.y, '#ffd24a', 40); game.fx.ring(c.x, c.y, PAL.white, 26);
    game.fx.burst(c.x, c.y, '#ffd24a', 14, 220, 0.5, 2);
    game.fx.text(c.x, this.y - 22, 'STAGGERED', '#ffd24a', 12, 1.4); sfx.charge && sfx.charge();
  }
  _transform(game) {
    this.phase = 2; this.state = 'transform'; this.transT = 0; this.act = null; this.tele = null; this.stagger = 0; this.markers = [];
    this.untargetable = true; this.poise = this.poiseMax;
    for (const p of game.projectiles) if (p.team === 'enemy') p.alive = false;
    game.fx.stop(0.18); game.fx.shake(0.6); game.fx.screenFlash(PAL.hot, 0.5); sfx.warn();
    game.banner(this.phase2Name || 'PHASE 2', this.phase2Sub || '', PAL.hot, 2.2);
  }
  _startDying(game) {
    this.state = 'dying'; this.dyingT = 0; this.untargetable = true; this.act = null; this.tele = null; this.stagger = 0; this.markers = [];
    for (const p of game.projectiles) if (p.team === 'enemy') p.alive = false;
    game.fx.stop(0.25); game.fx.shake(0.7); game.fx.screenFlash('#ffffff', 0.7); game.fx.haptic && game.fx.haptic(60); game.fx.slow(0.3, 1.3);
    sfx.boom();
  }

  // ------------------------------------------------------------------ step runner
  _start(name, game) {
    const steps = this.moves()[name](this, game);
    this.act = { name, steps, i: -1, t: 0, recovering: false }; this.lastMove = name; this.history.push(name); if (this.history.length > 4) this.history.shift();
    this._nextStep(game);
  }
  _nextStep(game) {
    const a = this.act; a.i++;
    if (a.i >= a.steps.length) { this.act = null; this.tele = null; this.idleT = this.idleGap(); return; }
    const s = a.steps[a.i]; a.t = 0; a.hitDone = false; a.s = s; a.recovering = !!s.rec;
    this.tele = s.tele || null; this.anim = s.anim || this.anim;
    if (s.on) s.on(this, game);
    if (s.air) { this.vy = s.air.vy; this.vx = s.air.vx; this.onGround = false; }
  }
  _runAct(dt, game) {
    const a = this.act, s = a.s, p = game.player, pc = center(p), c = center(this);
    a.t += dt;
    const d = s.d / this.speed, k = Math.min(1, a.t / d);
    if (s.track && (!s.lockAt || a.t < s.lockAt / this.speed)) this.facing = sgn(pc.x - c.x);
    if (s.anim) this.frame = s.f0 + (s.f1 - s.f0) * k;
    if (s.vx) this.x += s.vx * this.facing * this.speed * dt * (s.ease ? (1 - k) : 1);
    if (s.air) {
      this.vy += 1250 * dt; this.y += this.vy * dt; this.x += this.vx * dt;
      if (s.anim) this.frame = lerp(s.f0, s.f1, Math.min(1, a.t / 0.75));
      if (this.vy > 0 && this.y >= this.floorY - this.h) {
        this.y = this.floorY - this.h; this.vy = 0; this.vx = 0; this.onGround = true;
        if (s.land) s.land(this, game);
        this._nextStep(game); return;
      }
    }
    this.x = Math.max(this.bounds.x0, Math.min(this.bounds.x1 - this.w, this.x));
    if (s.hit && k >= (s.hit.from || 0) && k <= (s.hit.to || 1) && (!a.hitDone || s.hit.multi)) this._strike(s.hit, game);
    if (s.tick) s.tick(this, game, dt, k);
    if (s.tele && s.pulse && Math.random() < 0.5) game.fx.spawn(c.x + this.facing * 20, this.y + this.h * 0.35, 0, -30, 0.3, s.tele === 'gold' ? '#ffd24a' : PAL.danger, 2, 0, true);
    if (!s.air && a.t >= d) this._nextStep(game);
  }
  _strike(h, game) {
    const p = game.player, c = center(this), f = this.facing;
    const x0 = f > 0 ? c.x + h.x0 : c.x - h.x1, x1 = f > 0 ? c.x + h.x1 : c.x - h.x0;
    const box = { x: x0, y: this.y + this.h - h.y1, w: x1 - x0, h: h.y1 - h.y0 };
    this.hitBox = box; this.hitBoxT = 0.08;
    if (!p.alive || !overlap(box, p)) return;
    const hp0 = p.hp, iframes0 = p.iframes;
    this.act.hitDone = true;
    p.hurt(h.dmg, f, game);
    if (h.grab && p.hp < hp0) { p.vx = f * 260; p.vy = -230; game.fx.shake(0.5); game.fx.burst(center(p).x, center(p).y, PAL.white, 12, 200, 0.4, 2); sfx.boom(); }
    else if (p.hp < hp0 && h.shake) game.fx.shake(h.shake);
    if (iframes0 <= 0 && p.hp >= hp0 && h.dmg > 0) { /* negated by dodge: nothing to add */ }
  }

  // ------------------------------------------------------------------ brain
  idleGap() { return (this.phase === 1 ? 0.5 : 0.3) + Math.random() * 0.3; }
  _choose(game) {
    const pool = this.pool().filter((m) => m.name !== this.lastMove && !(this.history.length >= 2 && this.history.slice(-2).every((h) => h === m.name)));
    const pc = center(game.player), c = center(this), dist = Math.abs(pc.x - c.x);
    let tot = 0; const w = pool.map((m) => { const near = dist >= m.r[0] - 30 && dist <= m.r[1] + 40; const v = m.w * (near ? 2.2 : 1); tot += v; return v; });
    let r = Math.random() * tot; for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[0];
  }

  update(dt, game) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt); this.noHitT += dt; this.staggerCd = Math.max(0, this.staggerCd - dt);
    this.ripostedT = Math.max(0, (this.ripostedT || 0) - dt); this.hitBoxT = Math.max(0, (this.hitBoxT || 0) - dt);
    const p = game.player, pc = center(p), c = center(this);
    const sp = this.speed;
    if (this.state === 'intro') { this._intro(dt, game); return; }
    if (this.state === 'transform') { this._transUpdate(dt, game); return; }
    if (this.state === 'dying') { this._dying(dt, game); return; }
    // poise regenerates after a quiet moment
    if (this.stagger <= 0 && this.noHitT > 3 && this.poise < this.poiseMax) this.poise = Math.min(this.poiseMax, this.poise + 14 * dt);
    if (this.stagger > 0) {
      this.stagger -= dt; this.anim = this.staggerAnim(); this.frame = this.staggerFrame(1 - this.stagger / this.staggerT0);
      this.x += (Math.sin(this.t * 50) * 0.4);
      if (this.stagger <= 0) { this.poise = this.poiseMax; this.staggerCd = 5; this.idleT = 0.5; game.fx.text(c.x, this.y - 10, 'RECOVERED', PAL.chromeDark, 8, 0.8); }
    } else if (this.act) {
      this._runAct(dt, game);
    } else {
      // footwork: pick a move, walk until in its range (or give up and use it anyway)
      this.facing = sgn(pc.x - c.x);
      const dx = pc.x - c.x, dist = Math.abs(dx);
      this.idleT -= dt;
      if (this.idleT <= 0) {
        if (!this.nextMove) { this.nextMove = this._choose(game); this.approachT = 0; }
        const m = this.nextMove, [r0, r1] = m.r;
        this.approachT += dt;
        if ((dist >= r0 && dist <= r1) || this.approachT > 1.6) { this.nextMove = null; this._start(m.name, game); }
        else {
          const dir = dist > r1 ? 1 : -0.6, run = dist > r1 + 120;
          const v = (run ? this.runSpeed : this.walkSpeed) * sp * dir;
          this.x += v * this.facing * dt; this.anim = run && dir > 0 ? 'run' : 'walk'; this.frame = (this.t * (run ? 18 : 12)) | 0;
          this.walkAnimLoop = true;
        }
      } else { this.anim = 'idle'; this.frame = (this.t * (this.idleFps || 10)) | 0; }
      this.x = Math.max(this.bounds.x0, Math.min(this.bounds.x1 - this.w, this.x));
    }
    // body contact (light) so standing inside the boss isn't free
    if (this.state === 'fight' && p.alive && this.stagger <= 0 && overlap(this, p)) p.hurt(this.contact, Math.sign(pc.x - c.x) || 1, game);
    for (const m of this.markers) m.t -= dt;
    this.markers = this.markers.filter((m) => m.t > -1);
  }
  _transUpdate(dt, game) {
    this.transT += dt; this.anim = this.transAnim(); this.frame = this.transFrame(this.transT);
    const c = center(this);
    if (Math.random() < 0.8) game.fx.spawn(c.x + (Math.random() - 0.5) * this.w * 1.4, this.y + this.h, (Math.random() - 0.5) * 40, -90 - Math.random() * 80, 0.8, Math.random() < 0.5 ? PAL.hot : PAL.fire, 3, 0, true);
    if (this.transT > 0.8 && !this.transBurst) { this.transBurst = true; game.fx.shake(0.6); game.fx.ring(c.x, c.y, PAL.hot, 60); game.fx.ring(c.x, c.y, PAL.white, 40); game.fx.screenFlash(PAL.hot, 0.4); sfx.boom(); game.fx.burst(c.x, c.y, PAL.fire, 30, 320, 0.7, 3, 0, true); }
    if (this.transT > 2.0) { this.state = 'fight'; this.untargetable = false; this.idleT = 0.4; this.transBurst = false; }
  }
  _dying(dt, game) {
    this.dyingT += dt; const c = center(this);
    this.anim = this.deathAnim(); this.frame = this.deathFrame(this.dyingT);
    if (Math.random() < 0.5) game.fx.spawn(c.x + (Math.random() - 0.5) * this.w * 1.2, this.y + this.h * Math.random(), (Math.random() - 0.5) * 30, -60 - Math.random() * 60, 1.0, Math.random() < 0.6 ? PAL.fire : '#ffd24a', 2 + Math.random() * 2, 0, true);
    if (this.deathPulse && this.dyingT > this.deathPulse && !this._pulsed) { this._pulsed = true; game.fx.shake(0.5); game.fx.explosion(c.x, c.y, 2.2); sfx.boom(); }
    if (this.dyingT > this.deathTime) { this.alive = false; this.untargetable = true; this.finish(game); }
  }

  // ------------------------------------------------------------------ render
  draw(ctx, time) {
    const c = center(this), feet = this.y + this.h;
    // ground telegraph markers (ember rain etc.)
    for (const m of this.markers) {
      ctx.strokeStyle = PAL.danger; ctx.globalAlpha = Math.floor(time * 16) % 2 ? 1 : 0.4; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(m.x, this.floorY - 2, 16, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.14; ctx.fillStyle = PAL.danger; ctx.fillRect(m.x - 8, this.floorY - 330, 16, 330); ctx.globalAlpha = 1;
    }
    if (this.tele === 'beamline') { ctx.fillStyle = PAL.danger; ctx.globalAlpha = 0.2 + 0.2 * Math.sin(time * 40); ctx.fillRect(this.facing > 0 ? c.x : this.bounds.x0, feet - 34, this.facing > 0 ? this.bounds.x1 - c.x : c.x - this.bounds.x0, 10); ctx.globalAlpha = 1; }
    if (!this.alive) return;
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)'; ctx.beginPath(); ctx.ellipse(c.x, this.floorY - 1, this.w * 0.7 * (this.onGround ? 1 : 0.7), 5, 0, 0, Math.PI * 2); ctx.fill();
    const hot = this.phase === 2;
    const dying = this.state === 'dying';
    const aura = this.auraColor(); if (!dying) drawGlow(ctx, c.x, c.y, 62 + Math.sin(time * 6) * 6, aura, hot ? 0.5 : (this.kind === 'mech' ? 0.22 : 0.16));
    if (this.stagger > 0) drawGlow(ctx, c.x, c.y, 54, '#ffd24a', 0.35 + 0.2 * Math.sin(time * 24));
    if (this.tele) drawGlow(ctx, c.x, c.y, 46, this.tele === 'gold' ? '#ffd24a' : PAL.danger, 0.25 + 0.2 * Math.sin(time * 30));
    let name = this.pr + this.anim; if (!anim(AT, name)) name = this.pr + 'idle';
    const flip = this.facing < 0;
    { const A = anim(AT, name); if (A && A.loop) this.frame = ((this.frame | 0) % A.frames.length + A.frames.length) % A.frames.length; }
    const alpha = dying ? Math.max(0, 1 - Math.max(0, this.dyingT - this.fadeAt) / 1.6) : 1;
    const opts = { flip, scale: this.scale, alpha };
    const ok = drawSprite(ctx, AT, name, this.frame | 0, c.x, feet, opts);
    if (!ok) { ctx.fillStyle = this.flash > 0 ? '#fff' : '#442'; ctx.fillRect(this.x, this.y, this.w, this.h); return; }
    if (this.flash > 0) { ctx.globalAlpha = 0.4; drawSprite(ctx, AT, name, this.frame | 0, c.x, feet, { ...opts, tint: '#ffffff' }); ctx.globalAlpha = 1; }
    if (this.tele) { ctx.globalCompositeOperation = 'lighter'; drawSprite(ctx, AT, name, this.frame | 0, c.x, feet, { ...opts, tint: this.tele === 'gold' ? '#8a6a10' : '#7a1010', alpha: 0.45 + 0.35 * Math.sin(time * 28) }); ctx.globalCompositeOperation = 'source-over'; }
    else if (hot) { ctx.globalCompositeOperation = 'lighter'; drawSprite(ctx, AT, name, this.frame | 0, c.x, feet, { ...opts, tint: this.hotTint, alpha: (this.hotAlpha || 0.25) + 0.12 * Math.sin(time * 8) }); ctx.globalCompositeOperation = 'source-over'; }
    // "!" tell above the head
    if (this.tele && this.act) { ctx.fillStyle = this.tele === 'gold' ? '#ffd24a' : PAL.danger; ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center'; if (Math.floor(time * 14) % 2) ctx.fillText(this.tele === 'gold' ? '!!' : '!', c.x, this.y - 8); }
    this.extraDraw && this.extraDraw(ctx, time, c);
  }
}

// ====================================================================================== IGNIS
const IG = { walk: 52, run: 130 };
export class Ignis extends SoulsBoss {
  constructor(arena, floorY) {
    super({ kind: 'ignis', name: 'IGNIS, THE THERMAL REAPER', title: 'THERMAL REAPER', pre: 'ig_', w: 44, h: 76, scale: 1.12, hp: 520, poise: 90,
      bounds: { x0: arena.x0, x1: arena.x1 }, floorY, x: arena.x1 - 150 });
    this.phase2Name = 'IGNIS UNBOUND'; this.phase2Sub = 'Ember cracks open. Faster. New moves.';
    this.walkSpeed = IG.walk; this.runSpeed = IG.run; this.hotTint = '#ff5a10'; this.hotAlpha = 0.28; this.deathTime = 5.4; this.fadeAt = 2.6; this.deathPulse = 1.6;
    this.arena = arena;
  }
  auraColor() { return PAL.fire; }
  staggerAnim() { return 'hit'; }
  staggerFrame(k) { return Math.min(15, k * 3 * 16 * 0.5) ; }
  transAnim() { return 'shout'; } transFrame(t) { return Math.min(14, t * 9); }
  deathAnim() { return 'death'; } deathFrame(t) { return Math.min(29, t * 15); }
  finish(game) { game.fx.explosion(center(this).x, center(this).y, 3); game.fx.screenFlash('#ffffff', 0.8); game.onBossDefeated(this); }

  _intro(dt, game) {
    const t = this.t;
    if (t < 1.5) { this.anim = 'appear'; this.frame = Math.min(22, t / 1.5 * 22); this.facing = -1; if (Math.random() < 0.6) game.fx.spawn(this.x + Math.random() * this.w, this.floorY, (Math.random() - 0.5) * 60, -60, 0.6, PAL.fire, 3, 0, true); }
    else if (t > 3.1) { this.anim = 'idle'; this.frame = (t * 5) | 0; }
    else { this.anim = 'shout'; this.frame = Math.min(14, (t - 1.5) * 9); if (t > 1.7 && !this.roared) { this.roared = true; game.fx.shake(0.7); game.fx.ring(center(this).x, center(this).y, PAL.hot, 70); sfx.warn(); } }
    if (this.roared && t > 2.4 && t < 3.0) game.fx.shake(0.1);
  }
  pool() {
    const m = [
      { name: 'swipe', w: 3, r: [20, 70] }, { name: 'combo', w: 3, r: [30, 80] }, { name: 'grab', w: 2, r: [20, 60] },
      { name: 'leap', w: 2, r: [110, 280] }, { name: 'quake', w: 1, r: [0, 400] },
    ];
    if (this.phase === 2) m.push({ name: 'breath', w: 2.5, r: [90, 200] }, { name: 'string', w: 3, r: [20, 80] }, { name: 'rain', w: 1.5, r: [0, 400] }, { name: 'doubleleap', w: 1.5, r: [100, 300] });
    return m;
  }
  moves() {
    const claw = (windup, hold, dmg = 4, reach = 66) => ([
      { d: windup, anim: 'a1', f0: 0, f1: 5, tele: 'red', track: true, lockAt: windup * 0.6, pulse: true, on: () => sfx.warn && 0 },
      ...(hold ? [{ d: hold, anim: 'a1', f0: 5, f1: 5.4, tele: null, track: false }] : []),
      { d: 0.2, anim: 'a1', f0: 6, f1: 11, vx: 240, hit: { x0: -14, x1: reach, y0: 0, y1: 64, dmg, shake: 0.3 }, on: (b) => { b.tele = null; sfx.dash && sfx.dash(); } },
    ]);
    const recov = (d, f0 = 12, f1 = 23, anim = 'a1') => ({ d: d * 0.85, anim, f0, f1, rec: true });
    const slam2 = (windup) => ([
      { d: windup, anim: 'a2', f0: 0, f1: 4, tele: 'red', track: true, lockAt: windup * 0.5, pulse: true },
      { d: 0.22, anim: 'a2', f0: 5, f1: 10, vx: 220, hit: { x0: -14, x1: 68, y0: 0, y1: 70, dmg: 6, shake: 0.5 }, on: (b) => { b.tele = null; },
        tick: null },
    ]);
    const shock = (b, game, dir, dmg = 4, spd = 230) => { const c = center(b); game.projectiles.push(new Projectile({ team: 'enemy', x: c.x + dir * 24, y: b.floorY, vx: dir * spd, r: 12, dmg, kind: 'wave', weak: false, life: 3 })); };
    return {
      swipe: () => [...claw(0.7, 0), recov(0.9)],
      // 3-hit string: quick claw, DELAYED claw (feint hold), then a heavy overhead — each separated by a short opening
      combo: () => [...claw(0.62, 0), recov(0.12, 12, 14), ...claw(0.55, 0.45), recov(0.2, 12, 14), ...slam2(0.62), recov(1.15, 12, 23, 'a2')],
      grab: () => [
        { d: 0.95, anim: 'a2', f0: 0, f1: 4, tele: 'gold', track: true, lockAt: 0.55, pulse: true },
        { d: 0.28, anim: 'a2', f0: 5, f1: 10, vx: 420, hit: { x0: -6, x1: 60, y0: 0, y1: 60, dmg: 7, grab: true }, on: (b) => { b.tele = null; } },
        recov(1.05, 11, 23, 'a2')],
      leap: () => [
        { d: 0.65, anim: 'jump', f0: 0, f1: 5, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 1, anim: 'jump', f0: 6, f1: 13, air: true, on: (b, g) => { const dx = center(g.player).x - center(b).x, T = 2 * 430 / 1250; b.tele = null; sfx.dash && sfx.dash(); b.act.s.air = { vy: -430, vx: Math.max(-330, Math.min(330, dx / T)) }; },
          land: (b, g) => { const c = center(b); g.fx.shake(0.55); g.fx.burst(c.x, b.floorY, PAL.fire, 18, 220, 0.5, 3, 300); sfx.boom(); const p = g.player; if (p.alive && Math.abs(center(p).x - c.x) < 54 && p.y + p.h > b.floorY - 30) p.hurt(5, sgn(center(p).x - c.x), g); if (b.phase === 2) { shock(b, g, -1, 4, 200); shock(b, g, 1, 4, 200); } } },
        recov(1.0, 14, 23, 'jump')],
      doubleleap: () => [
        { d: 0.5, anim: 'jump', f0: 0, f1: 5, tele: 'red', track: true, lockAt: 0.3, pulse: true },
        { d: 1, anim: 'jump', f0: 6, f1: 13, air: true, on: (b, g) => { const dx = center(g.player).x - center(b).x, T = 2 * 430 / 1250; b.tele = null; b.act.s.air = { vy: -430, vx: Math.max(-330, Math.min(330, dx / T)) }; },
          land: (b, g) => { g.fx.shake(0.45); sfx.boom(); const p = g.player, c = center(b); if (p.alive && Math.abs(center(p).x - c.x) < 54 && p.y + p.h > b.floorY - 30) p.hurt(5, sgn(center(p).x - c.x), g); shock(b, g, -1, 4, 210); shock(b, g, 1, 4, 210); } },
        { d: 0.45, anim: 'jump', f0: 14, f1: 17, rec: true },
        { d: 0.45, anim: 'jump', f0: 0, f1: 5, tele: 'red', track: true, lockAt: 0.3, pulse: true },
        { d: 1, anim: 'jump', f0: 6, f1: 13, air: true, on: (b, g) => { const dx = center(g.player).x - center(b).x, T = 2 * 430 / 1250; b.tele = null; b.act.s.air = { vy: -430, vx: Math.max(-330, Math.min(330, dx / T)) }; },
          land: (b, g) => { g.fx.shake(0.6); sfx.boom(); const p = g.player, c = center(b); if (p.alive && Math.abs(center(p).x - c.x) < 54 && p.y + p.h > b.floorY - 30) p.hurt(5, sgn(center(p).x - c.x), g); shock(b, g, -1, 4, 230); shock(b, g, 1, 4, 230); } },
        recov(1.1, 14, 23, 'jump')],
      quake: () => [
        { d: 0.85, anim: 'shout', f0: 0, f1: 6, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        { d: 0.35, anim: 'shout', f0: 7, f1: 11, on: (b, g) => { b.tele = null; g.fx.shake(0.5); sfx.boom(); shock(b, g, -1, 4, 215); shock(b, g, 1, 4, 215); if (b.phase === 2) setTimeout(() => { if (b.alive && b.state === 'fight') { shock(b, g, -1, 4, 215); shock(b, g, 1, 4, 215); } }, 650); } },
        recov(1.0, 12, 14, 'shout')],
      breath: () => [
        { d: 0.85, anim: 'a3', f0: 0, f1: 8, tele: 'red', track: true, lockAt: 0.55, pulse: true },
        { d: 1.15, anim: 'a3', f0: 9, f1: 22, hit: { x0: 18, x1: 150, y0: 4, y1: 52, dmg: 3, multi: true, from: 0.08 }, on: (b) => { b.tele = null; sfx.beam && sfx.beam(); },
          tick: (b, g, dt) => { const c = center(b); for (let i = 0; i < 3; i++) g.fx.spawn(c.x + b.facing * (26 + Math.random() * 20), b.y + b.h - 34 + (Math.random() - 0.5) * 12, b.facing * (160 + Math.random() * 120), (Math.random() - 0.5) * 70, 0.45, Math.random() < 0.5 ? PAL.fire : '#ffd24a', 3 + Math.random() * 2, 0, true); } },
        recov(0.95, 23, 29, 'a3')],
      string: () => [...claw(0.5, 0, 4), recov(0.1, 12, 14), ...claw(0.38, 0, 4), recov(0.1, 12, 14), ...claw(0.5, 0.5, 4), recov(0.2, 12, 14), ...slam2(0.55), recov(1.0, 12, 23, 'a2')],
      rain: () => [
        { d: 1.05, anim: 'shout', f0: 0, f1: 8, tele: 'red', on: (b, g) => { const A = b.bounds, n = 6, gap = Math.floor(Math.random() * n); b.markers = []; for (let i = 0; i < n; i++) if (i !== gap) b.markers.push({ x: A.x0 + 40 + (A.x1 - A.x0 - 80) * (i + 0.5) / n, t: 1 }); sfx.warn(); } },
        { d: 0.4, anim: 'shout', f0: 9, f1: 12, on: (b, g) => { b.tele = null; for (const m of b.markers) g.projectiles.push(new Projectile({ team: 'enemy', x: m.x, y: b.floorY - 330, vy: 560, r: 7, dmg: 5, kind: 'rain', weak: false, life: 1.2 })); sfx.beam && sfx.beam(); } },
        { d: 0.2, on: (b) => { b.markers = []; } }, recov(1.0, 13, 14, 'shout')],
    };
  }
}

// ====================================================================================== JUGGERNAUT (mini-boss)
export class Juggernaut extends SoulsBoss {
  constructor(x, floorY, opts = {}) {
    const [x0, x1] = opts.patrol || [x - 300, x + 300];
    super({ kind: 'mech', name: 'JUGGERNAUT MK-II', title: 'SIEGE GOLEM', pre: 'gm_', pre2: 'gr_', w: 54, h: 92, scale: 1.95, hp: 150, poise: 55,
      bounds: { x0, x1 }, floorY, x: x - 27, xp: 70 });
    this.phase2Name = 'JUGGERNAUT OVERCHARGED'; this.phase2Sub = 'Reactor red-lined.';
    this.walkSpeed = 34; this.runSpeed = 60; this.idleFps = 6; this.hotTint = '#ff2a10'; this.hotAlpha = 0.22; this.deathTime = 2.0; this.fadeAt = 9; this.deathPulse = 0.4;
    this.contact = 3; this.facing = -1; this.bounds = { x0, x1 };
  }
  auraColor() { return this.phase === 2 ? PAL.danger : PAL.cyan; }
  staggerAnim() { return 'block'; }
  staggerFrame(k) { return Math.min(7, 3 + k * 2); }
  transAnim() { return 'buff'; } transFrame(t) { return Math.min(10, t * 6); }
  deathAnim() { return 'dead'; } deathFrame(t) { return Math.min(12, t * 7); }
  finish(game) { this.alive = false; Juggernaut.finishHook(this, game); game.banner('FOE FELLED', this.name, '#ffd24a', 1.6); }
  _intro(dt, game) { this.anim = 'buff'; this.frame = Math.min(10, this.t * 5); if (this.t > 1.6) this.begin(); }
  pool() {
    const m = [{ name: 'punch', w: 3, r: [10, 70] }, { name: 'smash', w: 3, r: [10, 80] }, { name: 'cannon', w: 2.5, r: [130, 360] }, { name: 'grab', w: 1.5, r: [10, 55] }];
    if (this.phase === 2) m.push({ name: 'beam', w: 2.5, r: [100, 320] }, { name: 'barrage', w: 2, r: [100, 340] });
    return m;
  }
  idleGap() { return (this.phase === 1 ? 0.95 : 0.65) + Math.random() * 0.35; }
  moves() {
    const shock = (b, game, dir, dmg = 4, spd = 200) => { const c = center(b); game.projectiles.push(new Projectile({ team: 'enemy', x: c.x + dir * 30, y: b.floorY, vx: dir * spd, r: 10, dmg, kind: 'shock', weak: false, life: 1.8 })); };
    const punch = (windup, hold) => ([
      { d: windup, anim: 'melee', f0: 0, f1: 3, tele: 'red', track: true, lockAt: windup * 0.6, pulse: true },
      ...(hold ? [{ d: hold, anim: 'melee', f0: 3, f1: 3.3, tele: null }] : []),
      { d: 0.2, anim: 'melee', f0: 4, f1: 6, vx: 120, hit: { x0: -10, x1: 78, y0: 0, y1: 70, dmg: 5, shake: 0.4 }, on: (b) => { b.tele = null; sfx.dash && sfx.dash(); } },
    ]);
    const shell = (b, g, ang) => { const c = center(b); g.projectiles.push(new Projectile({ team: 'enemy', x: c.x + b.facing * 44, y: b.y + b.h * 0.38, vx: Math.cos(ang) * b.facing * 235, vy: Math.sin(ang) * 235, r: 5, dmg: 4, kind: 'shell', weak: false, life: 2.4 })); sfx.mid && sfx.mid(); };
    const aimAng = (b, g) => { const c = center(b), pc = center(g.player); const dx = Math.abs(pc.x - c.x) || 1; return Math.max(-0.35, Math.min(0.2, Math.atan2(pc.y - (b.y + b.h * 0.38), dx))); };
    return {
      punch: () => [...punch(0.75, 0), { d: 1.0, anim: 'melee', f0: 6, f1: 6.9, rec: true }],
      smash: () => [...punch(0.7, 0), { d: 0.2, anim: 'melee', f0: 6, f1: 6.9, rec: true }, ...punch(0.6, 0.5).slice(0, 3),
        { d: 0.7, anim: 'block', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.3 },
        { d: 0.18, anim: 'melee', f0: 4, f1: 6, vx: 60, hit: { x0: -14, x1: 70, y0: 0, y1: 90, dmg: 6, shake: 0.6 }, on: (b, g) => { b.tele = null; g.fx.shake(0.5); sfx.boom(); shock(b, g, -1); shock(b, g, 1); } },
        { d: 1.25, anim: 'melee', f0: 6, f1: 6.9, rec: true }],
      cannon: () => [
        { d: 0.75, anim: 'ranged', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 0.35, anim: 'ranged', f0: 4, f1: 6, on: (b, g) => { b.tele = null; shell(b, g, aimAng(b, g)); } },
        { d: 0.5, anim: 'ranged', f0: 6, f1: 6.5, on: (b, g) => { if (b.phase === 2) shell(b, g, aimAng(b, g) - 0.12); } },
        { d: 0.5, anim: 'ranged', f0: 6.5, f1: 7, on: (b, g) => { shell(b, g, aimAng(b, g)); } },
        { d: 1.0, anim: 'ranged', f0: 7, f1: 8.9, rec: true }],
      barrage: () => [
        { d: 0.8, anim: 'ranged', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        ...[0, 1, 2, 3].map((i) => ({ d: 0.3, anim: 'ranged', f0: 4, f1: 7, on: (b, g) => { b.tele = null; shell(b, g, aimAng(b, g) + (i % 2 ? 0.1 : -0.1)); } })),
        { d: 1.0, anim: 'ranged', f0: 7, f1: 8.9, rec: true }],
      grab: () => [
        { d: 0.95, anim: 'melee', f0: 0, f1: 2, tele: 'gold', track: true, lockAt: 0.6, pulse: true },
        { d: 0.45, anim: 'melee', f0: 3, f1: 6, vx: 190, hit: { x0: -4, x1: 70, y0: 0, y1: 72, dmg: 7, grab: true }, on: (b) => { b.tele = null; } },
        { d: 1.1, anim: 'melee', f0: 6, f1: 6.9, rec: true }],
      beam: () => [
        { d: 1.1, anim: 'laser', f0: 0, f1: 4, tele: 'beamline', track: true, lockAt: 0.8, pulse: true },
        { d: 0.75, anim: 'laser', f0: 5, f1: 6.9, hit: { x0: 20, x1: 520, y0: 8, y1: 30, dmg: 5, multi: true }, on: (b, g) => { b.tele = null; g.fx.shake(0.4); sfx.beam && sfx.beam(); },
          tick: (b, g) => { const c = center(b); for (let i = 0; i < 4; i++) g.fx.spawn(c.x + b.facing * (40 + Math.random() * 420), b.floorY - 20 + (Math.random() - 0.5) * 10, 0, -40, 0.3, i % 2 ? PAL.cyan : PAL.danger, 3, 0, true); } },
        { d: 1.15, anim: 'laser', f0: 6, f1: 6.9, rec: true }],
    };
  }
  extraDraw(ctx, time, c) {
    const st = this.act && this.act.s;
    if (st && st.anim === 'laser' && st.hit && this.act.t / (st.d / this.speed) > 0.05) {
      const feet = this.y + this.h, x0 = this.facing > 0 ? c.x + 20 : c.x - 520, w = 500;
      ctx.fillStyle = PAL.danger; ctx.globalAlpha = 0.85; ctx.fillRect(x0, feet - 30, w, 22); ctx.fillStyle = '#fff'; ctx.globalAlpha = 0.9; ctx.fillRect(x0, feet - 24, w, 10); ctx.globalAlpha = 1;
    }
  }
}
Juggernaut.finishHook = () => {};
