/**
 * soulsboss.js — Souls-like boss framework + the two bosses built on it.
 *
 *  IGNIS (stage 1 boss)     Bruno Farias scythe-reaper sprites (3x), fire accents.
 *  JUGGERNAUT (mini-boss)   Kronovi Mecha-Stone Golem sprites. Lives inside the combat zone.
 *  SCRAP COLOSSUS (stage 2) Original junk-golem sprite. Slam, chain-sweep, magnet grab, car-throw, tread charge;
 *                           phase 2 opens the furnace core as a weak point (flame breath, slag rain, double slam).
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
import { drawSprite, frameIdx, animDur, anim, atlasReady, atlasImg, atlasMeta } from './esprites.js';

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
    if (this.coreBonus) {
      const k = this.coreBonus(info, game);
      if (k > 1) { dmg = Math.round(dmg * k); game.fx.text(c.x, this.y - 10, 'CORE!', PAL.hot, 11, 0.9); game.fx.ring(c.x, c.y - 10, PAL.hot, 22); }
    }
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
        const lvx = this.vx;
        this.y = this.floorY - this.h; this.vy = 0; this.vx = 0; this.onGround = true;
        // Furnace Hall: never touch down in the slag pit — finish the jump onto the lip in the direction of travel
        if (game.arenaFx) this.x = game.arenaFx.safeLandX(this.x + this.w / 2, this.w, Math.sign(lvx)) - this.w / 2;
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
    if (h.grab && p.hp < hp0) {
      if (h.seize) { this.seized = true; p.vx = 0; p.vy = 0; game.fx.burst(center(p).x, center(p).y, '#ffd24a', 12, 180, 0.4, 2); sfx.clank && sfx.clank(); }
      else if (h.pull) { p.vx = -f * 300; p.vy = -90; p.x += -f * 36; game.fx.shake(0.5); game.fx.burst(center(p).x, center(p).y, '#ffd24a', 14, 200, 0.45, 2); sfx.boom(); }
      else { p.vx = f * 260; p.vy = -230; game.fx.shake(0.5); game.fx.burst(center(p).x, center(p).y, PAL.white, 12, 200, 0.4, 2); sfx.boom(); }
    }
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
    } else this._footwork(dt, game);
    // body contact (light) so standing inside the boss isn't free
    if (this.state === 'fight' && p.alive && this.stagger <= 0 && this.contact > 0 && overlap(this, p)) p.hurt(this.contact, Math.sign(pc.x - c.x) || 1, game);
    for (const m of this.markers) m.t -= dt;
    this.markers = this.markers.filter((m) => m.t > -1);
  }
  _footwork(dt, game) {
    const p = game.player, pc = center(p), c = center(this), sp = this.speed;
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
// Bruno Farias scythe reaper (80x80 cells, drawn 3x nearest-neighbour). The pack has ONE attack animation (atk 0-7):
//   0-2 scythe drawn back (wind-up) | 3 white crescent flash | 4-5 spin + horizontal sweep (the damaging frames) | 6-7 recover
// Every move is built from timing/holding/speeding that strip plus VFX (crescent slash projectile, fire, ground waves).
const IG = { walk: 52, run: 130 };
export class Ignis extends SoulsBoss {
  constructor(arena, floorY) {
    super({ kind: 'ignis', name: 'IGNIS, THE THERMAL REAPER', title: 'THERMAL REAPER', pre: 'ig_', w: 40, h: 112, scale: 3, hp: 640, poise: 90,
      bounds: { x0: arena.x0, x1: arena.x1 }, floorY, x: arena.x1 - 150 });
    this.phase2Name = 'IGNIS UNBOUND'; this.phase2Sub = 'Hellfire ignites the scythe. Faster. New moves.';
    this.walkSpeed = IG.walk; this.runSpeed = IG.run; this.hotTint = '#ff5a10'; this.hotAlpha = 0.3; this.deathTime = 5.4; this.fadeAt = 9; this.deathPulse = 1.5;
    this.arena = arena; this.idleFps = 8;
  }
  auraColor() { return PAL.fire; }
  staggerAnim() { return 'hit'; }
  staggerFrame(k) { return k < 0.12 ? 0 : 1; }
  transAnim() { return 'atk'; } transFrame(t) { return Math.min(2, t * 1.6); }
  deathAnim() { return 'death'; } deathFrame(t) { return Math.min(11, t * 7); }
  finish(game) { game.fx.explosion(center(this).x, center(this).y, 3); game.fx.screenFlash('#ffffff', 0.8); game.onBossDefeated(this); }

  _intro(dt, game) {
    const t = this.t, c = center(this);
    if (t < 1.6) { this.anim = 'appear'; this.frame = Math.min(11, t / 1.6 * 11); this.facing = -1; if (Math.random() < 0.7) game.fx.spawn(this.x + Math.random() * this.w, this.floorY - Math.random() * 80, (Math.random() - 0.5) * 40, -50, 0.7, Math.random() < 0.5 ? PAL.fire : '#ffd24a', 2, 0, true); }
    else if (t < 3.1) { this.anim = 'atk'; this.frame = Math.min(2, (t - 1.6) * 3); if (t > 2.0 && !this.roared) { this.roared = true; game.fx.shake(0.7); game.fx.ring(c.x, c.y, PAL.hot, 70); game.fx.burst(c.x, c.y, PAL.fire, 24, 260, 0.6, 3, 0, true); sfx.warn(); } }
    else { this.anim = 'idle'; this.frame = (t * 8) | 0; }
  }
  update(dt, game) {
    super.update(dt, game);
    if (!this.alive || this.state === 'dying') return;
    // flame accents licking off the scythe blade (up-left of the body in the sprite, mirrored with facing)
    if (Math.random() < (this.phase === 2 ? 0.7 : 0.25)) {
      const c = center(this), f = this.facing;
      game.fx.spawn(c.x - f * 38 + (Math.random() - 0.5) * 14, this.y + 6 + Math.random() * 30, (Math.random() - 0.5) * 20, -40 - Math.random() * 40, 0.5, Math.random() < 0.5 ? PAL.fire : '#ffd24a', 2, 0, true);
    }
  }
  pool() {
    const m = [
      { name: 'slash', w: 3, r: [20, 90] }, { name: 'combo', w: 3, r: [30, 100] }, { name: 'reap', w: 2, r: [20, 70] },
      { name: 'dash', w: 2.5, r: [110, 320] }, { name: 'crescent', w: 2, r: [140, 420] },
    ];
    if (this.phase === 2) m.push({ name: 'string', w: 3, r: [20, 100] }, { name: 'rain', w: 1.5, r: [0, 420] }, { name: 'twin', w: 2, r: [120, 420] }, { name: 'hellwave', w: 1.5, r: [0, 420] });
    return m;
  }
  moves() {
    const shock = (b, game, dir, dmg = 4, spd = 230) => { const c = center(b); game.projectiles.push(new Projectile({ team: 'enemy', x: c.x + dir * 24, y: b.floorY, vx: dir * spd, r: 12, dmg, kind: 'wave', weak: false, life: 3 })); };
    const crescent = (b, g, dy = 0, spd = 270) => { const c = center(b); g.projectiles.push(new Projectile({ team: 'enemy', x: c.x + b.facing * 50, y: b.floorY - 26 + dy, vx: b.facing * spd, r: 14, dmg: 4, kind: 'crescent', weak: false, life: 2.6 })); sfx.beam && sfx.beam(); };
    const WIND = (d, extra = {}) => ({ d, anim: 'atk', f0: 0, f1: 2, tele: 'red', track: true, lockAt: d * 0.6, pulse: true, ...extra });
    // the sweep strike (frames 3-5): hitbox follows the crescent / sweep visuals (behind -60 px to 110 px ahead, up to 100 px high)
    const STRIKE = (dmg = 4, extra = {}) => ({ d: 0.24, anim: 'atk', f0: 3, f1: 5.9, vx: 120, hit: { x0: -60, x1: 112, y0: 0, y1: 104, dmg, shake: 0.3 }, on: (b) => { b.tele = null; sfx.dash && sfx.dash(); }, ...extra });
    const recov = (d) => ({ d: d * 0.85, anim: 'atk', f0: 6, f1: 7.9, rec: true });
    const slash = (wind, hold, dmg) => [WIND(wind), ...(hold ? [{ d: hold, anim: 'atk', f0: 1.6, f1: 1.9, tele: null, track: false }, { d: 0.18, anim: 'atk', f0: 2, f1: 2.4, tele: 'red', pulse: true }] : []), STRIKE(dmg)];
    return {
      slash: () => [...slash(0.7, 0), recov(0.9)],
      // slash, then a FEINT: scythe is held back for 0.5 s with no tell, then a 0.18 s flash and the swing; then a heavy finisher
      combo: () => [...slash(0.65, 0), { d: 0.1, anim: 'atk', f0: 6, f1: 6.5, rec: true }, ...slash(0.5, 0.5), { d: 0.12, anim: 'atk', f0: 6, f1: 6.5, rec: true },
        WIND(0.65), STRIKE(6, { on: (b, g) => { b.tele = null; shock(b, g, b.facing, 4, 230); } }), recov(1.15)],
      // seize: gold tell, short lunge, hooks you with the scythe (can't be blocked, only dodged)
      reap: () => [
        { d: 0.95, anim: 'atk', f0: 0, f1: 2, tele: 'gold', track: true, lockAt: 0.55, pulse: true },
        { d: 0.3, anim: 'atk', f0: 3, f1: 5.9, vx: 400, hit: { x0: -6, x1: 70, y0: 0, y1: 80, dmg: 7, grab: true }, on: (b) => { b.tele = null; } },
        recov(1.05)],
      // dash-slash: crouches 0.6 s, then dashes across the floor with the sweep out in front, leaving a crescent behind
      dash: () => [
        WIND(0.65),
        { d: 0.34, anim: 'atk', f0: 3, f1: 5.9, vx: 560, hit: { x0: -10, x1: 112, y0: 0, y1: 100, dmg: 5, multi: true, shake: 0.4 }, on: (b, g) => { b.tele = null; sfx.dash && sfx.dash(); },
          tick: (b, g) => { const c = center(b); g.fx.spawn(c.x - b.facing * 20, b.floorY - 10 - Math.random() * 40, 0, -20, 0.35, PAL.fire, 3, 0, true); } },
        recov(1.0)],
      crescent: () => [
        WIND(0.7),
        { d: 0.22, anim: 'atk', f0: 3, f1: 4.5, on: (b, g) => { b.tele = null; crescent(b, g, 0, 270); if (b.phase === 2) crescent(b, g, -52, 270); } },
        recov(0.95)],
      twin: () => [
        WIND(0.65),
        { d: 0.22, anim: 'atk', f0: 3, f1: 4.5, on: (b, g) => { b.tele = null; crescent(b, g, 0, 290); } },
        { d: 0.1, anim: 'atk', f0: 6, f1: 6.5, rec: true },
        WIND(0.65),
        { d: 0.22, anim: 'atk', f0: 3, f1: 4.5, on: (b, g) => { b.tele = null; crescent(b, g, -52, 290); crescent(b, g, 0, 200); } },
        recov(1.0)],
      string: () => [...slash(0.65, 0), { d: 0.08, anim: 'atk', f0: 6, f1: 6.5, rec: true }, ...slash(0.65, 0), { d: 0.1, anim: 'atk', f0: 6, f1: 6.5, rec: true }, ...slash(0.5, 0.45),
        { d: 0.12, anim: 'atk', f0: 6, f1: 6.5, rec: true }, WIND(0.65),
        { d: 0.34, anim: 'atk', f0: 3, f1: 5.9, vx: 520, hit: { x0: -10, x1: 112, y0: 0, y1: 100, dmg: 5, multi: true }, on: (b) => { b.tele = null; } }, recov(1.0)],
      hellwave: () => [
        { d: 0.85, anim: 'atk', f0: 0, f1: 2, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        { d: 0.3, anim: 'atk', f0: 3, f1: 5, on: (b, g) => { b.tele = null; g.fx.shake(0.5); sfx.boom(); shock(b, g, -1, 4, 215); shock(b, g, 1, 4, 215); setTimeout(() => { if (b.alive && b.state === 'fight') { shock(b, g, -1, 4, 215); shock(b, g, 1, 4, 215); } }, 650); } },
        recov(1.0)],
      rain: () => [
        { d: 1.05, anim: 'atk', f0: 0, f1: 2, tele: 'red', on: (b, g) => { const A = b.bounds, n = 6, gap = Math.floor(Math.random() * n); b.markers = []; for (let i = 0; i < n; i++) if (i !== gap) b.markers.push({ x: A.x0 + 40 + (A.x1 - A.x0 - 80) * (i + 0.5) / n, t: 1 }); sfx.warn(); } },
        { d: 0.4, anim: 'atk', f0: 3, f1: 4, on: (b, g) => { b.tele = null; for (const m of b.markers) g.projectiles.push(new Projectile({ team: 'enemy', x: m.x, y: b.floorY - 330, vy: 560, r: 7, dmg: 5, kind: 'rain', weak: false, life: 1.2 })); sfx.beam && sfx.beam(); } },
        { d: 0.2, on: (b) => { b.markers = []; } }, recov(1.0)],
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


// ====================================================================================== SCRAP COLOSSUS
// Original pixel golem (concept art, part-rigged). Atlas 'colossus', prefixes sc_ / sc2_ (open core).
/**
 * v0.6.6 PURSUIT — the Colossus hunts (Furnace Hall). Index 0/1/2 = phase 1/2/3. Speeds are base px/s x tempo (1.10/1.30/1.50):
 *   walk 56 -> 62 / 73 / 84 px/s, run 118 -> 130 / 153 / 177 px/s (v0.6.5: walk 38, run 88 and it stood still between attacks).
 *   Player: run 155, dash 330. So from phase 2 it out-runs a jog; you escape with dashes, jumps and the tiers.
 *  - STALK between attacks (no more standing idle): close to `stalk` px of where the player WILL be (velocity x lead s).
 *  - APPROACH a chosen move: run if far, then fire it (gives up after `giveUp` s and uses it anyway).
 *  - AIM: leap lands on the predicted spot (never in the pit), cars are lobbed ballistically at the predicted spot, slam/sweep/
 *    grab/whip/double/gthrow wind-ups creep after a retreating player, the tread charge runs until it is past you (max chargeMax s).
 *  - ANTI-CAMP: a player standing on a raised tier / belt / the ladle for `camp` s gets the VAULT (red tell + DING, rises to the
 *    tier and swipes at the apex, then drops with shockwaves). Melee is down-weighted and ranged moves up-weighted while you're up high.
 *  - PIT: after the MELTDOWN collapse its grounded bounds are its floor segment (js/furnace.js); if you're across the pit it LEAPS.
 */
export const COLOSSUS_PURSUIT = {
  walk: 56, run: 118,
  stalk: [150, 130, 110], runAt: 220,
  lead: [0.25, 0.32, 0.4],
  giveUp: [1.3, 1.1, 0.9],
  camp: [1.4, 1.1, 0.8], campH: 40, vaultCd: [3.5, 3.0, 2.5], vaultReach: 300,
  chargeMax: 0.62, leapVx: 380, carSpeed: 320,
  creep: { slam: 70, double: 70, sweep: 95, grab: 60, gthrow: 60, whip: 115 },
};
const SC = { walk: COLOSSUS_PURSUIT.walk, run: COLOSSUS_PURSUIT.run };
const clampv = (v, a, b) => Math.max(a, Math.min(b, v));

/**
 * SCRAP COLOSSUS v0.6.4 tuning ("terrifying, high damage resistance, perfect timing"). Index 0/1/2 = phase 1/2/3.
 *  ARMORED (default)  damage taken x (1 - resist): 88 / 90 / 92 % blocked. Hits show RESIST sparks, chip is fractional.
 *  OPEN               recovery of a WHIFFED heavy move: only openResist (45 %) blocked, for the length of that recovery.
 *  VENT               a PERFECT DODGE (dash begun <= perfectWin s before a strike lands, or <= perfectLate s after it starts)
 *                     negates the hit AND vents the boss: full damage x ventMult for ventLen s (shorter each phase).
 *  CORE               while OPEN/VENT (phase 2+) a hit on the chest core takes another x coreMult.
 */
export const COLOSSUS_TUNING = {
  resist: [0.88, 0.90, 0.92],
  openResist: 0.45,
  ventMult: 1.5,
  coreMult: 1.5,
  ventLen: [1.6, 1.35, 1.15],        // seconds the armour stays vented after a perfect dodge
  ventCd: [1.2, 1.5, 1.8],          // seconds after a vent ends before another perfect dodge can vent it again (it re-hardens)
  perfectWin: [0.16, 0.14, 0.12],   // dash may START this many seconds BEFORE the strike frame (+0.03 on touch)
  perfectLate: 0.06,                // ...or this long after it
  cueLead: 0.14,                    // the white "DING" flash + tick fires (perfectWin + cueLead) before the strike
  nearX: 56, nearY: 24,             // danger zone = strike box grown by this much; you must be in it when the strike starts
  dmg: [1.35, 1.55, 1.8],           // boss damage multiplier (all melee, shockwaves, slag, flames, contact)
  tempo: [1.10, 1.30, 1.50],        // global speed (wind-ups, strikes, walk)
  recLight: [0.65, 0.55, 0.45],     // recovery length x for light moves (fast recoveries)
  recHeavy: [1.0, 0.9, 0.8],        // recovery length x for heavy moves (the punish window if they whiff)
  hitCut: 0.4,                      // a heavy that LANDS skips the rest of its recovery after this many s (no free punish for being hit)
  combo: [0.20, 0.38, 0.55],        // chance a light move chains straight into another (no idle gap, 22 % shorter wind-up)
  chainMax: [1, 1, 2],
  delay: [0.25, 0.40, 0.50],        // chance a wind-up is HELD (delayed strike) ...
  hold: [[0.20, 0.35], [0.20, 0.45], [0.15, 0.50]],   // ... for this many seconds
  feint: [0.0, 0.15, 0.28],         // chance a feintable move is faked: same wind-up, NO ding, then a real move follows at once
  equalizeRef: 0.9, equalizeMax: 1.5,   // punish-window damage x min(1.5, sqrt(0.9 / class saberDmg)) for sword/fist hits
  contact: 2,                       // body-contact damage before the multiplier
};
const HEAVY = new Set(['slam', 'double', 'leap', 'burst', 'charge', 'grab', 'gthrow', 'grind', 'breath', 'vault']);
const LIGHT_CHAIN = ['sweep', 'whip', 'pound', 'throw', 'slam', 'charge'];
const FEINTABLE = new Set(['slam', 'sweep', 'charge', 'whip', 'double', 'grind']);
const DELAYABLE = new Set(['slam', 'sweep', 'grab', 'charge', 'whip', 'double', 'grind', 'leap', 'gthrow']);

export class ScrapColossus extends SoulsBoss {
  constructor(arena, floorY) {
    super({ kind: 'colossus', name: 'SCRAP COLOSSUS', title: 'SLAG TITAN', pre: 'sc_', pre2: 'sc2_', w: 86, h: 148, scale: 1.7, hp: 2400, poise: 1,
      bounds: { x0: arena.x0, x1: arena.x1 }, floorY, x: arena.x1 - 280, xp: 80 });
    this.phase2Name = 'FURNACE UNSEALED'; this.phase2Sub = 'Harder, faster, delayed strikes and feints. Dash into the DING.';
    this.walkSpeed = SC.walk; this.runSpeed = SC.run; this.hotTint = '#ff6a2b'; this.hotAlpha = 0.28;
    this.deathTime = 4.2; this.fadeAt = 2.6; this.deathPulse = 1.2; this.arena = arena; this.idleFps = 6;
    this.AT = 'colossus';
    // v0.6.5 pre-rendered 3D art (ATLAS-09 base): its own draw scale, plus per-frame eye/core anchors from the atlas
    const M = atlasMeta('colossus'); this.scale = (M && M.drawScale) || 0.58;
    this.pools = []; this.magnetFx = 0; this.burstFx = 0;
    this.ventCd = 0; this.resistT = 0; this.critT = 0; this.cueT = 0; this.stepT = 0.4; this.chainN = 0; this.chaining = false; this.taught = false; this.openShown = false;
    this.stats = { perfect: 0, vents: 0, opens: 0, resisted: 0, resistedDmg: 0, punishDmg: 0, openDmg: 0, feints: 0, chains: 0, holds: 0 };
    this.poiseMax = 1; this.poise = 1;
    this.campT = 0; this.vaultCd = 0;
  }
  get speed() { return COLOSSUS_TUNING.tempo[Math.min(2, this.phase - 1)]; }
  get tun() { return COLOSSUS_TUNING; }
  get ph() { return Math.min(2, this.phase - 1); }
  get pr() { return this.phase >= 3 ? 'sc3_' : this.phase === 2 ? this.pre2 : this.pre; }
  transAnim() { return this.phase >= 3 ? 'meltdown' : 'transform'; }
  // draw uses atlas 'bosses' by default — override to use the colossus atlas
  auraColor() { return PAL.hot; }
  staggerAnim() { return 'hurt'; }
  staggerFrame(k) { return k < 0.4 ? 0 : (k < 0.75 ? 1 : 2); }
  transFrame(t) { return Math.min(7, t * 5); }
  deathAnim() { return 'death'; } deathFrame(t) { return Math.min(9, t * 5); }
  finish(game) { game.fx.explosion(center(this).x, center(this).y, 3.2); game.fx.screenFlash('#ff6a2b', 0.7); game.onBossDefeated(this); }

  /** art anchor ('eye' | 'core') of the current frame in world px, mirrored with the facing; null if the atlas has none */
  artPt(kind, name, f) {
    const A = anim('colossus', name || 'sc_idle'); const arr = A && A[kind]; if (!arr) return null;
    const p = arr[Math.max(0, Math.min(arr.length - 1, (f == null ? 0 : f) | 0))], s = this.scale, flip = this.facing > 0;
    return { x: this.x + this.w / 2 + (flip ? -p[0] : p[0]) * s, y: this.y + this.h + p[1] * s };
  }
  coreBox() {
    // the furnace core on the chest of the idle pose (fixed box, so the weak point doesn't jitter with the animation)
    const p = this.artPt('core', 'sc_idle', 0);
    if (p) return { x: p.x - 18, y: p.y - 17, w: 36, h: 34 };
    return { x: this.x + this.w / 2 - 18, y: this.y + this.h - 128, w: 36, h: 34 };
  }
  coreHit(info) {
    if (this.phase < 2) return false;
    const src = info.source; if (!src) return false;
    const hb = (src.w != null) ? src : { x: src.x - 6, y: src.y - 6, w: 12, h: 12 };
    const cb = this.coreBox();
    return overlap({ x: hb.x - 4, y: hb.y - 4, w: hb.w + 8, h: hb.h + 8 }, { x: cb.x - 8, y: cb.y - 8, w: cb.w + 16, h: cb.h + 16 });
  }

  // ------------------------------------------------------------------ armour / punish rules (v0.6.4)
  /** 'vent' (perfect-dodge stagger) | 'open' (whiffed heavy recovering) | 'armor' */
  exposure() {
    if (this.state !== 'fight') return 'armor';
    if (this.stagger > 0) return 'vent';
    const a = this.act;
    if (a && a.recovering && a.heavy && !a.landed && !a.perfected && !a.feint) return 'open';
    return 'armor';
  }
  takeHit(info, game) {
    if (!this.alive || this.state === 'intro' || this.state === 'transform' || this.state === 'dying') return 'immune';
    const T = this.tun, ph = this.ph, c = center(this);
    const dmg0 = resolveDamage(this.kind, info.dmg, info.element);
    if (dmg0 <= 0) { game.fx.text(c.x, this.y - 6, 'ABSORBED', PAL.hot, 9); this.hp = Math.min(this.maxHp, this.hp + 2); return 'immune'; }
    const ex = this.exposure(), core = this.coreHit(info);
    const sc = info.source ? { x: info.source.x + (info.source.w || 0) / 2, y: info.source.y + (info.source.h || 0) / 2 } : c;
    const hx = Math.max(this.x, Math.min(this.x + this.w, sc.x)), hy = Math.max(this.y + 10, Math.min(this.y + this.h - 10, sc.y));
    const dirTo = info.dir || 1;
    let mult;
    if (ex === 'armor') mult = 1 - T.resist[ph];
    else if (ex === 'open') mult = (1 - T.openResist) * (core ? T.coreMult : 1);
    else mult = T.ventMult * (core ? T.coreMult : 1);
    // class equaliser: light-hitting sword/fist classes get up to x1.5 inside punish windows (saberDmg 0.45 -> x1.41), so every class needs a similar number of punishes
    if (ex !== 'armor' && info.isSword && info.source && info.source.st && info.source.st.saberDmg) mult *= Math.min(T.equalizeMax, Math.max(1, Math.sqrt(T.equalizeRef / info.source.st.saberDmg)));
    const dmg = dmg0 * mult;
    this.hp -= dmg; this.flash = ex === 'armor' ? 0.03 : 0.1; this.noHitT = 0;
    if (dmg0 > info.dmg) { game.fx.text(c.x, this.y - 8, 'WEAKNESS!', PAL.ice, 10); }
    if (ex === 'armor') {
      this.stats.resisted++; this.stats.resistedDmg += dmg;
      game.fx.sparks(hx, hy, -dirTo, '#cfd8e6', 4); game.fx.spawn(hx, hy, -dirTo * 60, -40, 0.18, '#ffffff', 2, 0, true);
      if (this.resistT <= 0) { this.resistT = 0.28; game.fx.text(hx, hy - 12, 'RESIST', '#8fa3bf', 8, 0.5); sfx.resist(); }
    } else if (ex === 'open') {
      this.stats.openDmg += dmg;
      game.fx.sparks(hx, hy, -dirTo, '#ffb84a', 8); sfx.hit();
      if (this.critT <= 0) { this.critT = 0.3; game.fx.text(hx, hy - 14, core ? 'WEAK POINT!' : 'OPENING', '#ffb84a', 9, 0.7); }
      game.fx.shake(0.12);
    } else {
      this.stats.punishDmg += dmg;
      game.fx.sparks(hx, hy, -dirTo, '#fff2b0', 12); sfx.hit();
      if (this.critT <= 0) {
        this.critT = 0.16;
        game.fx.screenFlash('#fff2b0', 0.2); game.fx.ring(hx, hy, '#fff2b0', 34); game.fx.ring(hx, hy, '#ffffff', 20);
        game.fx.text(hx, hy - 16, (core ? 'WEAK POINT! ' : 'CRIT! ') + Math.round(dmg), '#fff2b0', core ? 12 : 11, 0.8); game.fx.stop(0.055); game.fx.shake(0.3); sfx.crit();
      }
    }
    if (info.isBeam) game.fx.shake(0.15);
    if (this.hp <= 0) { this.hp = 0; this._startDying(game); return 'hit'; }
    if (this.phase === 1 && this.hp <= this.maxHp * 0.5) this._transform(game);
    return ex === 'armor' ? 'immune' : 'hit';
  }
  _vent(game, why) {
    const T = this.tun, ph = this.ph, c = center(this);
    const len = T.ventLen[ph];
    this.stagger = len; this.staggerT0 = len; this.act = null; this.tele = null; this.markers = []; this.seized = false; this.vx = 0; this.nextMove = null; this.chaining = false;
    this.wasVent = true; this.stats.vents++;
    game.fx.stop(0.1); game.fx.shake(0.55); game.fx.screenFlash('#fff2b0', 0.4); game.fx.ring(c.x, c.y, '#ffd24a', 52); game.fx.ring(c.x, c.y, '#ffffff', 34);
    game.fx.burst(c.x, c.y, '#ffd24a', 18, 240, 0.5, 2, 0, true);
    game.fx.text(c.x, this.y - 24, 'OVERHEAT!', '#ffd24a', 13, 1.2); sfx.vent();
  }
  _perfect(game, p, why) {
    const pc = center(p), T = this.tun;
    this.stats.perfect++;
    p.iframes = Math.max(p.iframes, 0.35 + 0.25); p.stamina = Math.min(p.st.stamina, p.stamina + 25);
    game.fx.slow(0.35, 0.3); game.fx.screenFlash('#19f0ff', 0.3); game.fx.ring(pc.x, pc.y, '#19f0ff', 34); game.fx.ring(pc.x, pc.y, '#ffffff', 22);
    game.fx.text(pc.x, p.y - 14, 'PERFECT!', '#19f0ff', 12, 1.1); sfx.charge(); game.fx.haptic(15);
    if (this.ventCd > 0) { game.fx.text(center(this).x, this.y - 8, 'HARDENED', '#8fa3bf', 8, 0.8); return; }
    this._vent(game, why);
  }
  _strike(h, game) {
    const p = game.player, c = center(this), f = this.facing, a = this.act, T = this.tun, ph = this.ph;
    const x0 = f > 0 ? c.x + h.x0 : c.x - h.x1, x1 = f > 0 ? c.x + h.x1 : c.x - h.x0;
    const box = { x: x0, y: this.y + this.h - h.y1, w: x1 - x0, h: h.y1 - h.y0 };
    this.hitBox = box; this.hitBoxT = 0.08;
    if (!p.alive) return;
    const near = { x: box.x - T.nearX, y: box.y - T.nearY, w: box.w + 2 * T.nearX, h: box.h + 2 * T.nearY };
    if (a.zone0 === undefined) a.zone0 = overlap(near, p);          // were you in the danger zone when the strike began?
    const dashing = p.state === 'DASH' || p.state === 'AIR_DASH';
    if (a.zone0 && dashing && a.pStep !== a.i) {
      const win = T.perfectWin[ph] + (p.touch ? 0.03 : 0), stepStart = this.t - a.t, dashStart = this.t - p.stateTime;
      if (dashStart >= stepStart - win && dashStart <= stepStart + T.perfectLate) { a.perfected = true; a.pStep = a.i; a.hitDone = true; this._perfect(game, p, 'dodge'); return; }
    }
    if (!overlap(box, p)) return;
    const hp0 = p.hp;
    a.hitDone = true;
    p.hurt(h.dmg * T.dmg[ph], f, game, { noPerfect: true });
    if (p.hp < hp0) a.landed = true;
    if (h.grab && p.hp < hp0) {
      if (h.seize) { this.seized = true; p.vx = 0; p.vy = 0; game.fx.burst(center(p).x, center(p).y, '#ffd24a', 12, 180, 0.4, 2); sfx.clank && sfx.clank(); }
      else if (h.pull) { p.vx = -f * 300; p.vy = -90; p.x += -f * 36; game.fx.shake(0.5); game.fx.burst(center(p).x, center(p).y, '#ffd24a', 14, 200, 0.45, 2); sfx.boom(); }
      else { p.vx = f * 260; p.vy = -230; game.fx.shake(0.5); game.fx.burst(center(p).x, center(p).y, PAL.white, 12, 200, 0.4, 2); sfx.boom(); }
    }
    else if (p.hp < hp0 && h.shake) game.fx.shake(h.shake);
  }

  // ------------------------------------------------------------------ move tuning: delays, feints, chains
  _start(name, game, chain = false) {
    this.chaining = chain; if (chain) { this.chainN++; this.stats.chains++; } else this.chainN = 0;
    let steps = this._tune(name, this.moves()[name](this, game), chain);
    const heavy = HEAVY.has(name);
    this.act = { name, steps: steps.steps, i: -1, t: 0, recovering: false, heavy, feint: steps.feint, landed: false, perfected: false };
    this.lastMove = name; this.history.push(name); if (this.history.length > 4) this.history.shift();
    this._nextStep(game);
  }
  _tune(name, src, chain) {
    const T = this.tun, ph = this.ph, heavy = HEAVY.has(name), sp = this.speed;
    let steps = src.map((s) => {
      const o = { ...s };
      if (o.rec && typeof o.d === 'number') o.d *= heavy ? T.recHeavy[ph] : T.recLight[ph];
      if (o.hit) o.hit = { ...o.hit };
      if (chain && o.tele && o.track && typeof o.d === 'number') o.d = Math.max(o.d * 0.78, 0.4 * sp);
      return o;
    });
    // FEINT: same wind-up, no ding, no strike; a real move follows at once
    let feint = false;
    if (!chain && FEINTABLE.has(name) && Math.random() < T.feint[ph]) {
      const k = steps.findIndex((s) => s.hit || s.air);
      if (k > 0 && steps[k - 1].tele) {
        const w = steps[k - 1];
        steps = steps.slice(0, k);
        steps.push({ d: 0.34, anim: w.anim, f0: w.f1, f1: w.f1, rec: true, feintEnd: true, on: (b, g) => { b.tele = null; const c = center(b); g.fx.burst(c.x + b.facing * 30, c.y, '#aab4c8', 8, 90, 0.4, 2, 0, false); sfx.reseal(); } });
        feint = true; this.stats.feints++;
      }
    }
    // DELAY: hold the wind-up pose (tell keeps flickering) before the strike
    if (!feint && DELAYABLE.has(name) && Math.random() < T.delay[ph]) {
      const cand = [];
      steps.forEach((s, i) => { const nx = steps[i + 1]; if (s.tele && nx && (nx.hit || nx.air)) cand.push(i); });
      if (cand.length) {
        const i = cand[Math.floor(Math.random() * cand.length)], s = steps[i], [h0, h1] = T.hold[ph];
        steps.splice(i + 1, 0, { d: h0 + Math.random() * (h1 - h0), anim: s.anim, f0: s.f1, f1: s.f1, tele: s.tele, pulse: true, hold: true });
        this.stats.holds++;
      }
    }
    return { steps, feint };
  }
  _nextStep(game) {
    const had = this.act;
    if (!had) return;      // a perfect dodge can vent the boss (act = null) in the middle of _runAct
    super._nextStep(game);
    if (this.act) {
      const a = this.act, s = a.s; a.zone0 = undefined; a.cued = false;
      if (s.tele && s.track && !s.hold) { sfx.windup(); if (this.phase >= 3 && HEAVY.has(a.name) && Math.random() < 0.35) sfx.growl(); }
      return;
    }
    if (had && this.state === 'fight') this._afterMove(had, game);
  }
  _afterMove(had, game) {
    const T = this.tun, ph = this.ph;
    if (had.perfected) return;
    const pc = center(game.player), c = center(this), dist = Math.abs(pc.x - c.x);
    const fits = (m) => dist >= m.r[0] - 30 && dist <= m.r[1] + 40;
    let cand = null;
    if (had.feint) cand = this.pool().filter((m) => m.name !== had.name && fits(m) && !['rain', 'magnet', 'summon'].includes(m.name));
    else if (!had.heavy && this.chainN < T.chainMax[ph] && Math.random() < T.combo[ph]) cand = this.pool().filter((m) => LIGHT_CHAIN.includes(m.name) && m.name !== had.name && fits(m));
    if (!cand || !cand.length) return;
    const tot = cand.reduce((q, m) => q + m.w, 0); let r = Math.random() * tot, pick = cand[0];
    for (const m of cand) { r -= m.w; if (r <= 0) { pick = m; break; } }
    this.facing = sgn(pc.x - c.x);
    this._start(pick.name, game, true);
  }
  _runAct(dt, game) {
    { // PURSUIT: melee wind-ups creep after a retreating player until the tell locks
      const a = this.act, s = a && a.s, want = a && COLOSSUS_PURSUIT.creep[a.name];
      if (want && !COLOSSUS_PURSUIT.off && s.tele && s.track && !s.hold && a.t < (s.lockAt || s.d) / this.speed) {
        const dx = center(game.player).x - center(this).x;
        if (Math.abs(dx) > want) this.x += sgn(dx) * this.walkSpeed * 0.75 * this.speed * dt;
      }
    }
    super._runAct(dt, game);
    const a = this.act; if (!a || !a.s) return;
    // a heavy that LANDED recovers quickly: being hit never hands out a free punish
    if (a.s.rec && a.heavy && a.landed && a.t > this.tun.hitCut / this.speed) this._nextStep(game);
  }
  /** seconds until the next strike frame, or null. Drives the DING cue. */
  _timeToStrike() {
    const a = this.act; if (!a || !a.s) return null;
    const s = a.s, nx = a.steps[a.i + 1];
    if (s.air && this.vy > 0) {
      if (!(nx && nx.hit)) return null;
      const hgt = this.floorY - (this.y + this.h); return (-this.vy + Math.sqrt(this.vy * this.vy + 2 * 1250 * Math.max(0, hgt))) / 1250;
    }
    if (nx && (nx.hit) && !s.rec && typeof s.d === 'number') return s.d / this.speed - a.t;
    return null;
  }
  _intro(dt, game) {
    const t = this.t, c = center(this);
    this.facing = sgn(center(game.player).x - c.x) || -1;
    // heavier entrance: four earth-shaking footfalls out of the fog, then the roar when the silhouette is revealed
    const stomps = [0.6, 1.25, 1.9, 2.55];
    this._ist = this._ist || 0;
    if (this._ist < stomps.length && t > stomps[this._ist]) {
      const k = this._ist++;
      game.fx.shake(0.28 + k * 0.1); sfx.stomp(0.8 + k * 0.12);
      game.fx.burst(this.x + this.w / 2 + (k % 2 ? 24 : -24), this.floorY - 2, '#8a7a6a', 10, 120, 0.5, 2, 0, false);
    }
    if (t < 3.4) { this.anim = 'idle'; this.frame = (t * 6) | 0; if (Math.random() < 0.5) game.fx.spawn(this.x + Math.random() * this.w, this.floorY - Math.random() * 40, (Math.random() - 0.5) * 20, -30, 0.5, PAL.hot, 2, 0, true); }
    else if (t < 4.9) {
      this.anim = 'slam'; this.frame = Math.min(3, (t - 3.4) * 2.4);
      if (t > 4.1 && !this.roared) { this.roared = true; game.fx.shake(1); game.fx.screenFlash('#ff3a10', 0.35); game.fx.ring(c.x, c.y, PAL.hot, 90); game.fx.ring(c.x, c.y, '#ffffff', 60); game.fx.burst(c.x, c.y, PAL.fire, 34, 300, 0.8, 3, 0, true); sfx.roar(); }
    } else { this.anim = 'idle'; this.frame = (t * 6) | 0; }
  }
  update(dt, game) {
    // knocked out of a vault / leap mid-air (vent, phase change): fall back down onto solid floor
    if (this.state !== 'intro' && !(this.act && this.act.s && (this.act.s.air || this.act.s.vault)) && this.y + this.h < this.floorY - 0.5) {
      this.vy = (this.vy || 0) + 1250 * dt; this.y += this.vy * dt; this.onGround = false;
      if (this.y + this.h >= this.floorY) {
        this.y = this.floorY - this.h; this.vy = 0; this.vx = 0; this.onGround = true;
        if (game.arenaFx) this.x = game.arenaFx.safeLandX(this.x + this.w / 2, this.w) - this.w / 2;
        game.fx.shake(0.4); sfx.stomp && sfx.stomp(0.7);
      }
    } else if (!this.act && this.y + this.h >= this.floorY - 0.5) this.onGround = true;
    { // anti-camp clock: time the player has stood on something raised (held while airborne, drains on the floor)
      const p = game.player, feetH = this.floorY - (p.y + p.h), P = COLOSSUS_PURSUIT;
      if (p.onGround) this.campT = feetH > P.campH ? this.campT + dt : Math.max(0, this.campT - dt * 2);
      this.vaultCd = Math.max(0, this.vaultCd - dt);
    }
    // body-contact damage is evaluated inside super.update, so prepare it first (grace after a vent ends: no cheap shot for greedy punishes)
    if (this.stagger > 0 && this.stagger - dt <= 0) this.contactGrace = 0.7;
    this.contactGrace = Math.max(0, (this.contactGrace || 0) - dt);
    this.contact = this.contactGrace > 0 ? 0 : this.tun.contact * this.tun.dmg[this.ph];
    super.update(dt, game);
    if (!this.alive || this.state === 'dying') return;
    const T = this.tun, ph = this.ph, c = center(this);
    this.resistT = Math.max(0, this.resistT - dt); this.critT = Math.max(0, this.critT - dt); this.cueT = Math.max(0, this.cueT - dt); this.ventCd = Math.max(0, this.ventCd - dt);
    for (const pr of game.projectiles) if (pr.team === 'enemy' && !pr._sc && ['wave', 'car', 'slag', 'flame', 'debris'].includes(pr.kind)) { pr._sc = true; pr.dmg *= T.dmg[ph]; }
    if (this.state === 'fight') {
      if (!this.taught) { this.taught = true; game.banner('ARMORED PLATING', 'Hits barely scratch it. Dash INTO each strike on the white DING to vent it open.', '#9fb0c8', 3.6); }
      if (this.wasVent && this.stagger <= 0) { this.wasVent = false; this.ventCd = T.ventCd[ph]; game.fx.text(c.x, this.y - 10, 'ARMOR RESEALED', '#8fa3bf', 8, 0.9); sfx.reseal(); }
      const ex = this.exposure();
      if (ex === 'open' && !this.openShown) { this.openShown = true; this.stats.opens++; game.fx.text(c.x, this.y - 22, 'OPENING', '#ffb84a', 10, 0.8); game.fx.ring(c.x, c.y, '#ffb84a', 30); }
      if (ex !== 'open') this.openShown = false;
      // DING cue: white flash + tick a fixed beat before every real strike (feints never ding)
      const a = this.act;
      if (a && !a.cued && !a.feint && !a.s.rec) {
        const tts = this._timeToStrike();
        if (tts !== null && tts <= T.perfectWin[ph] + T.cueLead) { a.cued = true; this.cueT = 0.2; sfx.snap(); game.fx.ring(c.x + this.facing * 24, c.y - 20, '#ffffff', 18); }
      }
      // footfalls + MELTDOWN rumble
      if (this.anim === 'walk' || this.anim === 'run') {
        this.stepT -= dt;
        if (this.stepT <= 0) { this.stepT = this.anim === 'run' ? 0.26 : 0.4; game.fx.shake(this.phase >= 3 ? 0.14 : 0.08); sfx.stomp(this.phase >= 3 ? 0.55 : 0.35); }
      }
      if (this.phase >= 3 && Math.random() < 0.012) game.fx.shake(0.12);
      // armour gauge for the HUD sliver: 1 sealed, ~0.45 open, 0 vented
      const g = ex === 'vent' ? 0 : ex === 'open' ? 0.45 : 1;
      this.poise += (g - this.poise) * Math.min(1, dt * 14);
    }
    // PHASE 3 at 25%: MELTDOWN (own transform beat). Checked here so a hit that crosses both thresholds still plays phase 2 first.
    if (this.phase === 2 && this.state === 'fight' && this.hp > 0 && this.hp <= this.maxHp * 0.25) this._meltdown(game);
    this._updatePools(dt, game);
    this._magnetTick(dt, game);
    if (Math.random() < (this.phase >= 3 ? 0.9 : this.phase === 2 ? 0.65 : 0.22)) {
      game.fx.spawn(c.x + (Math.random() - 0.5) * 20, this.y + this.h * 0.42, (Math.random() - 0.5) * 16, -30 - Math.random() * 30, 0.45, Math.random() < 0.5 ? PAL.hot : PAL.fire, 2, 0, true);
    }
    if (this.stagger > 0 && Math.random() < 0.7) game.fx.spawn(c.x + (Math.random() - 0.5) * 50, this.y + this.h * 0.3, (Math.random() - 0.5) * 30, -70 - Math.random() * 50, 0.7, Math.random() < 0.5 ? '#e8edf5' : '#aab4c8', 3, 0, false);
  }
  draw(ctx, time) { this._drawColossus(ctx, time); }
  _drawColossus(ctx, time) {
    const ATL = 'colossus';
    const c = center(this), feet = this.y + this.h;
    for (const m of this.markers) {
      ctx.strokeStyle = PAL.danger; ctx.globalAlpha = Math.floor(time * 16) % 2 ? 1 : 0.4; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(m.x, this.floorY - 2, 16, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.14; ctx.fillStyle = PAL.danger; ctx.fillRect(m.x - 8, this.floorY - 330, 16, 330); ctx.globalAlpha = 1;
    }
    // molten pools left by the leaping body-slam
    for (const pool of this.pools) {
      const k = Math.min(1, pool.life / 0.8), fl = this.floorY;
      ctx.globalAlpha = 0.85 * k;
      drawGlow(ctx, pool.x, fl - 4, 40, PAL.hot, 0.55 * k);
      ctx.fillStyle = '#c93a08'; ctx.beginPath(); ctx.ellipse(pool.x, fl - 2, 30, 6, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff8a1a'; ctx.beginPath(); ctx.ellipse(pool.x, fl - 3, 22, 4, 0, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.ellipse(pool.x + Math.sin(time * 5) * 4, fl - 3, 9, 2, 0, 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 1;
    }
    if (!this.alive) return;
    ctx.fillStyle = 'rgba(0,0,0,0.4)'; ctx.beginPath(); ctx.ellipse(c.x, this.floorY - 1, this.w * 0.75 * (this.onGround ? 1 : 0.7), 6, 0, 0, Math.PI * 2); ctx.fill();
    const hot = this.phase >= 2, melt = this.phase >= 3, dying = this.state === 'dying';
    if (!dying) drawGlow(ctx, c.x, c.y, 70 + Math.sin(time * 6) * 8, this.auraColor(), hot ? 0.55 : 0.2);
    if (this.stagger > 0) drawGlow(ctx, c.x, c.y, 58, '#ffd24a', 0.35 + 0.2 * Math.sin(time * 24));
    if (this.tele) drawGlow(ctx, c.x, c.y, 50, this.tele === 'gold' ? '#ffd24a' : PAL.danger, 0.28 + 0.2 * Math.sin(time * 30));
    let name = this.pr + this.anim; if (!anim(ATL, name)) name = this.pr + 'idle';
    // The concept-derived sprite natively faces LEFT, so mirror it when the boss faces right.
    const flip = this.facing > 0;
    { const A = anim(ATL, name); if (A && A.loop) this.frame = ((this.frame | 0) % A.frames.length + A.frames.length) % A.frames.length; }
    const alpha = dying ? Math.max(0, 1 - Math.max(0, this.dyingT - this.fadeAt) / 1.4) : 1;
    const opts = { flip, scale: this.scale, alpha };
    const ok = drawSprite(ctx, ATL, name, this.frame | 0, c.x, feet, opts);
    if (!ok) { ctx.fillStyle = this.flash > 0 ? '#fff' : '#543'; ctx.fillRect(this.x, this.y, this.w, this.h); return; }
    if (this.flash > 0) { ctx.globalAlpha = 0.4; drawSprite(ctx, ATL, name, this.frame | 0, c.x, feet, { ...opts, tint: '#ffffff' }); ctx.globalAlpha = 1; }
    const holding = !!(this.act && this.act.s && this.act.s.hold);
    if (this.tele) { ctx.globalCompositeOperation = 'lighter'; drawSprite(ctx, ATL, name, this.frame | 0, c.x, feet, { ...opts, tint: this.tele === 'gold' ? '#8a6a10' : '#7a1010', alpha: 0.34 + 0.26 * Math.sin(time * (holding ? 64 : 28)) }); ctx.globalCompositeOperation = 'source-over'; }
    else if (hot) { ctx.globalCompositeOperation = 'lighter'; drawSprite(ctx, ATL, name, this.frame | 0, c.x, feet, { ...opts, tint: melt ? '#ff3a10' : this.hotTint, alpha: (melt ? 0.2 : 0.12) + 0.06 * Math.sin(time * (melt ? 14 : 8)) }); ctx.globalCompositeOperation = 'source-over'; }
    // furnace core on the real chest: dim when sealed, orange when ARMOR OPEN, white-hot when VENTED; hotter every phase
    if (!dying) {
      const cp = this.artPt('core', name, this.frame), ex = this.exposure(), heat = ((anim(ATL, name) || {}).heat || [])[this.frame | 0] || 1;
      if (cp) {
        const fl = 0.85 + 0.15 * Math.sin(time * (melt ? 21 : 9)), base = (melt ? 0.5 : hot ? 0.32 : 0.14) + Math.min(0.35, (heat - 1) * 0.06);
        drawGlow(ctx, cp.x, cp.y, (melt ? 30 : hot ? 24 : 16) + heat * 2, melt ? '#ff5a18' : '#ff8a2b', base * fl);
        if (ex === 'open') { drawGlow(ctx, cp.x, cp.y, 34, '#ffb84a', 0.7 * fl); drawGlow(ctx, cp.x, cp.y, 12, '#fff1c0', 0.8); }
        else if (ex === 'vent') { drawGlow(ctx, cp.x, cp.y, 48, '#fff2b0', 0.75 + 0.2 * Math.sin(time * 30)); drawGlow(ctx, cp.x, cp.y, 18, '#ffffff', 0.95); }
        // heat haze / embers off the chest and shoulders in phase 2-3
        if (hot && Math.random() < (melt ? 0.5 : 0.25)) { const hx = cp.x + (Math.random() - 0.5) * 60, hy = cp.y - 20 - Math.random() * 50; drawGlow(ctx, hx, hy, 10 + Math.random() * 14, melt ? '#ff6a2b' : '#ffb06a', 0.08 + Math.random() * 0.08); }
      }
    }
    // the DING: bright white flash a fixed beat before a real strike (dash into it)
    if (this.cueT > 0 && !dying) { ctx.globalCompositeOperation = 'lighter'; drawSprite(ctx, ATL, name, this.frame | 0, c.x, feet, { ...opts, tint: '#ffffff', alpha: Math.min(0.85, this.cueT / 0.2 * 0.9) }); ctx.globalCompositeOperation = 'source-over'; drawGlow(ctx, c.x, c.y, 60, '#ffffff', 0.5 * this.cueT / 0.2); }
    // the furnace eye, anchored to the real head: amber normally, red in phase 2, blazing red in MELTDOWN
    if (!dying) {
      const ep = this.artPt('eye', name, this.frame), pul = 0.75 + 0.25 * Math.sin(time * (melt ? 18 : 7));
      if (ep) {
        const col = hot ? '#ff1a14' : '#ff9a2a';
        drawGlow(ctx, ep.x, ep.y, melt ? 20 : hot ? 12 : 8, col, (melt ? 0.95 : hot ? 0.7 : 0.45) * pul);
        ctx.fillStyle = melt ? '#ffd0c0' : hot ? '#ff5040' : '#ffd08a'; ctx.fillRect(ep.x - 4, ep.y - 1, 8, 2);
        if (melt) drawGlow(ctx, ep.x, ep.y, 40, '#ff2010', 0.3 * pul);
      }
    }
    // magnet pull: field lines streaming from the magnet arm toward the boss
    if (this.magnetFx > 0 && !dying) {
      const ax = c.x + this.facing * 70, ay = c.y - 10;
      ctx.save(); ctx.strokeStyle = '#ffd24a'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 5; i++) {
        const ph = ((time * 1.6 + i / 5) % 1), yy = ay - 40 + i * 20;
        const x1 = ax + this.facing * (60 + ph * 260), x0 = x1 + this.facing * 26;
        ctx.globalAlpha = 0.7 * (1 - ph) * Math.min(1, this.magnetFx * 2);
        ctx.beginPath(); ctx.moveTo(x0, yy); ctx.lineTo(x1, yy + 4); ctx.stroke();
      }
      ctx.restore();
    }
    // core burst charge-up glow
    if (this.burstFx > 0 && !dying) {
      const k = 1 - this.burstFx / 1.2;
      drawGlow(ctx, c.x, c.y + 6, 30 + k * 90, '#fff1c0', 0.25 + 0.5 * k);
    }
    if (hot && !dying) {
      const b = this.coreBox(), ex = this.exposure();
      if (ex === 'armor') { ctx.strokeStyle = '#8fa3bf'; ctx.globalAlpha = 0.16; ctx.lineWidth = 1; ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.globalAlpha = 1; }   // sealed core
      else {   // exposed weak point
        drawGlow(ctx, b.x + b.w / 2, b.y + b.h / 2, 34, ex === 'vent' ? '#fff2b0' : '#ffb84a', 0.55 + 0.25 * Math.sin(time * 20));
        ctx.strokeStyle = ex === 'vent' ? '#ffffff' : '#ffb84a'; ctx.globalAlpha = 0.9; ctx.lineWidth = 2; ctx.strokeRect(b.x, b.y, b.w, b.h); ctx.globalAlpha = 1;
      }
    }
    if (this.tele && this.act) { ctx.fillStyle = this.tele === 'gold' ? '#ffd24a' : PAL.danger; ctx.font = 'bold 16px monospace'; ctx.textAlign = 'center'; if (Math.floor(time * 14) % 2) ctx.fillText(this.tele === 'gold' ? '!!' : '!', c.x, this.y - 8); }
  }

  _meltdown(game) {
    this.phase = 3; this.state = 'transform'; this.transT = 0; this.act = null; this.tele = null; this.stagger = 0; this.markers = [];
    this.untargetable = true; this.poise = this.poiseMax; this.seized = false;
    for (const p of game.projectiles) if (p.team === 'enemy') p.alive = false;
    game.fx.stop(0.2); game.fx.shake(0.9); game.fx.screenFlash('#ff3a10', 0.6); sfx.warn();
    game.banner('MELTDOWN', 'The frame splits open. It is faster and calls in scrap drones.', '#ff3a10', 2.4);
  }

  _updatePools(dt, game) {
    const p = game.player;
    for (const pool of this.pools) {
      pool.life -= dt; pool.tick -= dt;
      if (Math.random() < 0.35) game.fx.spawn(pool.x + (Math.random() - 0.5) * 44, this.floorY - 4, (Math.random() - 0.5) * 10, -40 - Math.random() * 40, 0.5, Math.random() < 0.5 ? PAL.hot : '#ffe14a', 2, 0, true);
      const box = { x: pool.x - 26, y: this.floorY - 16, w: 52, h: 16 };
      if (p.alive && p.onGround && overlap(box, p) && pool.tick <= 0) { pool.tick = 0.6; p.hurt(3, Math.sign(center(p).x - pool.x) || 1, game); }
    }
    this.pools = this.pools.filter((q) => q.life > 0);
  }
  /** predicted player x (centre) `lead` s ahead, clamped to the arena */
  _aimX(game, lead) {
    const p = game.player, A = this.arena;
    return clampv(p.x + p.w / 2 + clampv(p.vx || 0, -330, 330) * lead, A.x0 + 20, A.x1 - 20);
  }
  /** is the player on the other side of the open slag pit (from a grounded boss)? */
  _acrossPit(game) {
    const F = game.arenaFx; if (!F || !F.pitOpen) return false;
    const pc = center(game.player), c = center(this), mid = (F.pitX0 + F.pitX1) / 2;
    return (pc.x < mid) !== (c.x < mid) || (pc.x > F.pitX0 - 10 && pc.x < F.pitX1 + 10);
  }
  /** PURSUIT footwork: stalk between attacks, run down the chosen move's range, always facing the player */
  _footwork(dt, game) {
    if (COLOSSUS_PURSUIT.off) { const w = this.walkSpeed, r = this.runSpeed; this.walkSpeed = 38; this.runSpeed = 88; super._footwork(dt, game); this.walkSpeed = w; this.runSpeed = r; return; }   // sim A/B only
    const P = COLOSSUS_PURSUIT, ph = this.ph, sp = this.speed, p = game.player, pc = center(p), c = center(this);
    const tx = this._aimX(game, P.lead[ph]);
    this.facing = sgn(pc.x - c.x);
    const dist = Math.abs(pc.x - c.x), gap = Math.abs(tx - c.x), toward = sgn(tx - c.x);
    this.idleT -= dt;
    let want = 0, run = false;
    if (this.idleT <= 0) {
      if (!this.nextMove) { this.nextMove = this._choose(game); this.approachT = 0; }
      const m = this.nextMove, [r0, r1] = m.r;
      this.approachT += dt;
      if ((dist >= r0 && dist <= r1) || this.approachT > P.giveUp[ph]) { this.nextMove = null; this._start(m.name, game); return; }
      want = dist > r1 ? 1 : -0.6; run = dist > r1 + 80;
    } else {
      const S = P.stalk[ph];
      if (gap > S + 20) { want = 1; run = gap > P.runAt; } else if (gap < S - 70) want = -0.5;
    }
    if (want) {
      const x0 = this.x;
      this.x += (run ? this.runSpeed : this.walkSpeed) * sp * want * toward * dt;
      this.x = Math.max(this.bounds.x0, Math.min(this.bounds.x1 - this.w, this.x));
      if (Math.abs(this.x - x0) > 0.01) { this.anim = run && want > 0 ? 'run' : 'walk'; this.frame = (this.t * (run ? 18 : 12)) | 0; this.walkAnimLoop = true; return; }
    }
    this.anim = 'idle'; this.frame = (this.t * (this.idleFps || 10)) | 0;
    this.x = Math.max(this.bounds.x0, Math.min(this.bounds.x1 - this.w, this.x));
  }
  // vary move selection: never use a move that appeared in the last 3 picks (falls back to "not the last one")
  // PURSUIT: a camper on a raised tier gets the VAULT; across the slag pit it LEAPS; up high, melee is down-weighted
  _choose(game) {
    const P = COLOSSUS_PURSUIT, ph = this.ph, p = game.player, feetH = this.floorY - (p.y + p.h);
    const vault = { name: 'vault', w: 0, r: [0, P.vaultReach] };
    if (this.campT > P.camp[ph] && this.vaultCd <= 0 && feetH > P.campH) return vault;
    if (this._acrossPit(game)) {
      if (feetH > P.campH && this.vaultCd <= 0) return vault;
      // hunt across the pit: leap (never twice in a row); at most two ranged volleys before it comes for you
      this.acrossN = (this.acrossN || 0) + 1;
      if (this.lastMove !== 'leap' && (Math.random() < 0.6 || this.acrossN > 2)) { this.acrossN = 0; return { name: 'leap', w: 1, r: [0, 2000] }; }
      const rng = this.pool().filter((m) => ['throw', 'pound', 'rain', 'breath'].includes(m.name));
      return rng[Math.floor(Math.random() * rng.length)] || { name: 'leap', w: 1, r: [0, 2000] };
    }
    this.acrossN = 0;
    const raised = feetH > 60, all = this.pool().map((m) => {
      if (!raised) return m;
      const ranged = ['throw', 'pound', 'rain', 'magnet', 'leap', 'summon'].includes(m.name);
      return { ...m, w: m.w * (ranged ? 2 : 0.3) };
    });
    let pool = all.filter((m) => !this.history.slice(-3).includes(m.name));
    if (!pool.length) pool = all.filter((m) => m.name !== this.lastMove);
    if (!pool.length) pool = all;
    const pc = center(game.player), c = center(this), dist = Math.abs(pc.x - c.x);
    let tot = 0; const w = pool.map((m) => { const near = dist >= m.r[0] - 30 && dist <= m.r[1] + 40; const v = m.w * (near ? 2.2 : 1); tot += v; return v; });
    let r = Math.random() * tot; for (let i = 0; i < pool.length; i++) { r -= w[i]; if (r <= 0) return pool[i]; }
    return pool[0];
  }
  idleGap() { return (this.phase === 1 ? 0.55 : this.phase === 2 ? 0.38 : 0.26) + Math.random() * 0.25; }

  _magnetTick(dt, game) {
    if (this.magnetFx > 0) this.magnetFx -= dt;
    if (this.burstFx > 0) this.burstFx -= dt;
  }

  pool() {
    const m = [
      { name: 'slam', w: 3, r: [20, 110] }, { name: 'sweep', w: 2.5, r: [30, 140] },
      { name: 'grab', w: 2, r: [20, 90] }, { name: 'throw', w: 2, r: [140, 420] },
      { name: 'charge', w: 2, r: [130, 400] },
    ];
    m.push({ name: 'pound', w: 2, r: [60, 420] }, { name: 'whip', w: 2.2, r: [30, 170] });
    if (this.phase >= 2) m.push({ name: 'breath', w: 2.2, r: [40, 280] }, { name: 'rain', w: 1.4, r: [0, 420] }, { name: 'double', w: 2.4, r: [20, 120] },
      { name: 'leap', w: 2.4, r: [80, 380] }, { name: 'magnet', w: 1.8, r: [120, 460] }, { name: 'grind', w: 2, r: [120, 460] });
    if (this.phase >= 3) m.push({ name: 'burst', w: 2.4, r: [0, 160] }, { name: 'summon', w: 1.6, r: [0, 460] }, { name: 'gthrow', w: 2.2, r: [20, 110] });
    return m;
  }
  moves() {
    const shock = (b, g, dir, dmg = 4, spd = 220) => { const c = center(b); g.projectiles.push(new Projectile({ team: 'enemy', x: c.x + dir * 28, y: b.floorY, vx: dir * spd, r: 13, dmg, kind: 'wave', weak: false, life: 2.8 })); };
    const car = (b, g) => {
      // PURSUIT: a ballistic lob at where the player will be when it arrives (height included), not a flat throw
      const c = center(b), p = g.player, pc = center(p), sx = c.x + b.facing * 40, sy = b.y + 20, G = 520;
      let T = clampv(Math.abs(pc.x - sx) / COLOSSUS_PURSUIT.carSpeed, 0.45, 1.1);
      const tx = pc.x + clampv(p.vx, -330, 330) * T * 0.8; T = clampv(Math.abs(tx - sx) / COLOSSUS_PURSUIT.carSpeed, 0.45, 1.1);
      let vx = clampv((tx - sx) / T, -440, 440); if (Math.sign(vx) !== b.facing) vx = b.facing * 120;
      const vy = clampv((pc.y - sy - 0.5 * G * T * T) / T, -560, 160);
      g.projectiles.push(new Projectile({ team: 'enemy', x: sx, y: sy, vx, vy, grav: G, r: 16, dmg: 5, kind: 'car', weak: false, life: 2.4 })); sfx.beam && sfx.beam();
    };
    const slag = (b, g, x) => { g.projectiles.push(new Projectile({ team: 'enemy', x, y: b.y - 40, vx: 0, vy: 220, grav: 280, r: 8, dmg: 4, kind: 'slag', weak: false, life: 2.2 })); };
    const rec = (anim, d, f0, f1) => ({ d, anim, f0, f1, rec: true });
    return {
      slam: () => [
        { d: 0.75, anim: 'slam', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        { d: 0.28, anim: 'slam', f0: 4, f1: 5.5, hit: { x0: -20, x1: 90, y0: 0, y1: 90, dmg: 5, shake: 0.55 }, on: (b, g) => { b.tele = null; g.fx.shake(0.5); sfx.boom(); shock(b, g, b.facing, 4, 240); shock(b, g, -b.facing, 3, 200); } },
        rec('slam', 0.95, 6, 7.9),
      ],
      sweep: () => [
        { d: 0.7, anim: 'sweep', f0: 0, f1: 2, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 0.36, anim: 'sweep', f0: 3, f1: 5.9, vx: 80, hit: { x0: -30, x1: 130, y0: 0, y1: 80, dmg: 5, multi: true, shake: 0.3 }, on: (b) => { b.tele = null; sfx.dash && sfx.dash(); } },
        rec('sweep', 0.9, 6, 7.9),
      ],
      grab: () => [
        { d: 0.85, anim: 'grab', f0: 0, f1: 2, tele: 'gold', track: true, lockAt: 0.55, pulse: true },
        { d: 0.4, anim: 'grab', f0: 3, f1: 5.5, vx: 140, hit: { x0: -8, x1: 110, y0: 0, y1: 90, dmg: 6, grab: true, pull: true }, on: (b) => { b.tele = null; } },
        rec('grab', 1.05, 6, 7.9),
      ],
      throw: () => [
        { d: 0.7, anim: 'throw', f0: 0, f1: 2.5, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 0.3, anim: 'throw', f0: 3, f1: 5, on: (b, g) => { b.tele = null; car(b, g); sfx.dash && sfx.dash(); } },
        rec('throw', 0.95, 6, 7.9),
      ],
      charge: () => [
        { d: 0.7, anim: 'charge', f0: 0, f1: 1.2, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 0.42, anim: 'charge', f0: 2, f1: 4.8, vx: 420, hit: { x0: -10, x1: 80, y0: 0, y1: 100, dmg: 6, multi: true, shake: 0.4 }, on: (b, g) => {
          b.tele = null; g.fx.shake(0.35); sfx.dash && sfx.dash();
          // PURSUIT: run THROUGH the predicted spot (+60 px), 0.42-0.62 s of tread (v0.6.5: always 0.42 s)
          const need = Math.abs(b._aimX(g, 0.3) - center(b).x) + 60;
          b.act.s.d = clampv(need / 420, 0.42, COLOSSUS_PURSUIT.chargeMax);
        }, tick: (b, g) => {   // ...but it can't turn: once you're well behind it, it digs in and stops
          const dx = center(g.player).x - center(b).x;
          if (b.act && b.act.t > 0.12 && dx * b.facing < -70) b.act.t = Math.max(b.act.t, b.act.s.d / b.speed);
        } },
        rec('charge', 1.05, 4, 5.9),
      ],
      breath: () => [
        { d: 0.8, anim: 'breath', f0: 0, f1: 2, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        { d: 0.7, anim: 'breath', f0: 2, f1: 4.8, hit: { x0: 10, x1: 200, y0: 20, y1: 110, dmg: 4 }, on: (b, g) => { b.tele = null; b._bt = 0; g.fx.shake(0.4); sfx.beam && sfx.beam(); },
          tick: (b, g, dt) => { b._bt = (b._bt || 0) + dt; if (b._bt < 0.09) return; b._bt = 0; const c = center(b); g.projectiles.push(new Projectile({ team: 'enemy', x: c.x + b.facing * 36, y: c.y + (Math.random() - 0.4) * 24, vx: b.facing * (300 + Math.random() * 60), vy: (Math.random() - 0.5) * 36, r: 8, dmg: 2, kind: 'flame', weak: false, life: 0.65 })); } },
        rec('breath', 1.05, 5, 7.9),
      ],
      rain: () => [
        { d: 0.75, anim: 'rain', f0: 0, f1: 2, tele: 'red', pulse: true, on: (b, g) => {
          b.markers = [];
          const A = b.arena;
          b.markers.push({ x: b._aimX(g, COLOSSUS_PURSUIT.lead[b.ph] + 0.4), t: 0 });   // one lands where you're heading
          for (let i = 0; i < 5; i++) b.markers.push({ x: A.x0 + 30 + Math.random() * (A.x1 - A.x0 - 60), t: 0 });
        } },
        { d: 0.85, anim: 'rain', f0: 2, f1: 4, on: (b, g) => { b.tele = null; for (const m of b.markers) slag(b, g, m.x); b.markers = []; sfx.boom(); } },
        rec('rain', 0.95, 4, 5.9),
      ],
      double: () => [
        { d: 0.6, anim: 'slam', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.4, pulse: true },
        { d: 0.24, anim: 'slam', f0: 4, f1: 5.5, hit: { x0: -16, x1: 86, y0: 0, y1: 90, dmg: 5, shake: 0.4 }, on: (b, g) => { b.tele = null; shock(b, g, b.facing, 4, 250); } },
        { d: 0.55, anim: 'slam', f0: 0, f1: 3, tele: 'red', pulse: true },
        { d: 0.28, anim: 'slam', f0: 4, f1: 5.5, hit: { x0: -24, x1: 100, y0: 0, y1: 100, dmg: 6, shake: 0.6 }, on: (b, g) => { b.tele = null; g.fx.shake(0.55); sfx.boom(); shock(b, g, -1, 4, 260); shock(b, g, 1, 4, 260); } },
        rec('slam', 1.1, 6, 7.9),
      ],

      // ---- v0.6.1 new moves ----------------------------------------------------------------
      // Ground pound: both fists overhead, scrap rains from the ceiling onto marked spots (platforms don't protect you).
      pound: () => [
        { d: 0.8, anim: 'pound', f0: 0, f1: 3, tele: 'red', pulse: true, on: (b, g) => {
          b.markers = []; const A = b.arena;
          b.markers.push({ x: b._aimX(g, COLOSSUS_PURSUIT.lead[b.ph] + 0.3), t: 0 });
          for (let i = 0; i < 4; i++) b.markers.push({ x: A.x0 + 40 + Math.random() * (A.x1 - A.x0 - 80), t: 0 });
        } },
        { d: 0.3, anim: 'pound', f0: 4, f1: 5.5, hit: { x0: -30, x1: 80, y0: 0, y1: 50, dmg: 5, shake: 0.5 }, on: (b, g) => {
          b.tele = null; g.fx.shake(0.6); sfx.boom();
          for (const m of b.markers) g.projectiles.push(new Projectile({ team: 'enemy', x: m.x, y: b.floorY - 340, vx: 0, vy: 120, grav: 520, r: 9, dmg: 4, kind: 'slag', weak: false, life: 2.4 }));
          b.markers = [];
        } },
        rec('pound', 1.0, 6, 7.9),
      ],
      // Chain-whip combo: whip, recoil, delayed re-wind (red tell again), big delayed final whip.
      whip: () => [
        { d: 0.6, anim: 'whip', f0: 0, f1: 1.5, tele: 'red', track: true, lockAt: 0.4, pulse: true },
        { d: 0.26, anim: 'whip', f0: 2, f1: 3.9, hit: { x0: -20, x1: 150, y0: 0, y1: 90, dmg: 4, shake: 0.3 }, on: (b) => { b.tele = null; sfx.dash && sfx.dash(); } },
        { d: 0.3, anim: 'whip', f0: 4, f1: 4.9 },
        { d: 0.75, anim: 'whip', f0: 5, f1: 6.9, tele: 'red', track: true, lockAt: 0.35, pulse: true },
        { d: 0.3, anim: 'whip', f0: 7, f1: 8.9, hit: { x0: -30, x1: 175, y0: 0, y1: 110, dmg: 6, shake: 0.45 }, on: (b, g) => { b.tele = null; g.fx.shake(0.4); sfx.slash && sfx.slash(); } },
        rec('whip', 1.0, 9, 9.9),
      ],
      // Leaping body-slam: crouch, leap toward the player, land with shockwaves + molten pools on both sides.
      leap: () => [
        { d: 0.75, anim: 'leap', f0: 0, f1: 2, tele: 'red', track: true, lockAt: 0.5, pulse: true },
        { air: { vy: -620, vx: 0 }, anim: 'leap', f0: 3, f1: 5, on: (b, g) => {
          b.tele = null;
          const pc = center(g.player), c = center(b);
          const flight = 2 * 620 / 1250;   // time to rise and fall back to the floor
          // PURSUIT: land where the player is going (lead), never in the slag pit (snap to the lip on the player's side)
          let tx = b._aimX(g, 0.25);
          if (g.arenaFx) { const F = g.arenaFx; tx = F.safeLandX(tx, b.w, F.pitOpen ? (pc.x < (F.pitX0 + F.pitX1) / 2 ? -1 : 1) : 0); }
          b.facing = sgn(tx - c.x) || sgn(pc.x - c.x);
          // long leaps (e.g. over the pit) arc higher instead of falling short: flight stretched up to 1.3 s at <= leapVx
          const fl = clampv(Math.abs(tx - c.x) / COLOSSUS_PURSUIT.leapVx, flight, 1.3);
          b.act.s.air.vx = clampv((tx - c.x) / fl, -COLOSSUS_PURSUIT.leapVx, COLOSSUS_PURSUIT.leapVx);
          b.act.s.air.vy = -1250 * fl / 2;
        } },
        { d: 0.45, anim: 'leap', f0: 6, f1: 6.9, hit: { x0: -110, x1: 110, y0: 0, y1: 40, dmg: 6, shake: 0.7 }, on: (b, g) => {
          g.fx.shake(0.8); sfx.boom();
          shock(b, g, 1, 4, 250); shock(b, g, -1, 4, 250);
          const c = center(b);
          for (const dx of [-120, 120]) b.pools.push({ x: c.x + dx, life: 4.0, max: 4.0, tick: 0 });
        } },
        rec('leap', 1.0, 7, 7.9),
      ],
      // Magnet pull: magnet arm points at the player and drags them (and scrap debris) toward the boss.
      magnet: () => [
        { d: 0.9, anim: 'magnet', f0: 0, f1: 3, tele: 'red', track: true, lockAt: 0.6, pulse: true },
        { d: 1.3, anim: 'magnet', f0: 3, f1: 5.5, on: (b, g) => {
          b.tele = null; b.magnetFx = 1.3; b._debT = 0.45; sfx.charge && sfx.charge();
        }, tick: (b, g, dt) => {
          const p = g.player, pc = center(p), c = center(b);
          if (p.alive) { const dir = Math.sign(c.x - pc.x) || 1; p.vx += dir * 520 * dt; }
          b._debT -= dt;
          if (b._debT <= 0) {
            b._debT = 0.55;
            // debris starts beyond the player (away from the boss) and rolls toward the boss, through the player
            const dir = Math.sign(c.x - pc.x) || 1;
            const sx = pc.x - dir * (120 + Math.random() * 80);
            g.projectiles.push(new Projectile({ team: 'enemy', x: sx, y: b.floorY - 10, vx: dir * 210, r: 8, dmg: 3, kind: 'debris', weak: false, life: 3.0 }));
          }
        } },
        rec('magnet', 1.0, 6, 7.9),
      ],
      // Conveyor-tread grind: hunches low and grinds forward, sparking; jump over it or onto a platform.
      grind: () => [
        { d: 0.7, anim: 'grind', f0: 0, f1: 1.5, tele: 'red', track: true, lockAt: 0.45, pulse: true },
        { d: 1.1, anim: 'grind', f0: 2, f1: 7.9, vx: 230, hit: { x0: -20, x1: 70, y0: 0, y1: 60, dmg: 5, multi: true, shake: 0.3 }, on: (b, g) => { b.tele = null; sfx.dash && sfx.dash(); },
          tick: (b, g) => { const c = center(b); if (Math.random() < 0.6) g.fx.spawn(c.x + b.facing * 30, b.floorY - 4, -b.facing * 80 + (Math.random() - 0.5) * 60, -80 - Math.random() * 80, 0.35, Math.random() < 0.5 ? '#ffd24a' : PAL.hot, 2, 300, true); } },
        rec('grind', 1.0, 6, 7.9),
      ],
      // Overheated core burst: long tell, chest goes white-hot, then a radial blast around the boss (both sides, low + mid).
      burst: () => [
        { d: 1.2, anim: 'burst', f0: 0, f1: 3, tele: 'red', pulse: true, on: (b) => { b.burstFx = 1.2; } },
        { d: 0.5, anim: 'burst', f0: 4, f1: 5.5, hit: { x0: -150, x1: 150, y0: 0, y1: 170, dmg: 7, shake: 0.8 }, on: (b, g) => {
          b.tele = null; b.burstFx = 0; const c = center(b);
          g.fx.shake(0.9); g.fx.screenFlash(PAL.hot, 0.45); sfx.boom();
          g.fx.ring(c.x, c.y + 10, PAL.hot, 150); g.fx.ring(c.x, c.y + 10, '#ffe9a8', 100);
          g.fx.burst(c.x, c.y, PAL.fire, 40, 380, 0.7, 3, 0, true);
        } },
        rec('burst', 1.3, 6, 7.9),
      ],
      // Summon scrap drones (phase 3): arms to the sky, up to 2 drones peel off.
      summon: () => [
        { d: 0.9, anim: 'summon', f0: 0, f1: 3, tele: 'red', pulse: true },
        { d: 0.4, anim: 'summon', f0: 3, f1: 5, on: (b, g) => {
          b.tele = null;
          const alive = g.enemies.filter((e) => e.alive && e.scrapDrone).length;
          const n = Math.max(0, Math.min(2, 3 - alive));
          const c = center(b);
          for (let i = 0; i < n; i++) {
            const d = g.spawnScrapDrone ? g.spawnScrapDrone(c.x + (i ? 50 : -50), b.y - 20 - i * 20) : null;
            if (d) { g.fx.ring(center(d).x, center(d).y, PAL.hot, 26); }
          }
          sfx.warn();
        } },
        rec('summon', 0.9, 6, 7.9),
      ],
      // Grab-and-throw (gold tell): magnet arm snatches the player, lifts and hurls them across the arena.
      gthrow: () => [
        { d: 0.85, anim: 'gthrow', f0: 0, f1: 2, tele: 'gold', track: true, lockAt: 0.55, pulse: true },
        { d: 0.35, anim: 'gthrow', f0: 2, f1: 3.9, hit: { x0: -10, x1: 105, y0: 0, y1: 120, dmg: 4, grab: true, seize: true }, on: (b) => { b.tele = null; } },
        { d: 0.45, anim: 'gthrow', f0: 4, f1: 5.9, on: (b, g) => {   // lift
          const p = g.player;
          if (b.seized && p.alive) { p.x = center(b).x + b.facing * 30 - p.w / 2; p.y = b.y - 10; p.vx = 0; p.vy = 0; }
        }, tick: (b, g) => {
          const p = g.player;
          if (b.seized && p.alive) { p.x = center(b).x + b.facing * 30 - p.w / 2; p.y = b.y - 10; p.vx = 0; p.vy = 0; }
        } },
        { d: 0.3, anim: 'gthrow', f0: 6, f1: 7.5, on: (b, g) => {   // hurl
          const p = g.player;
          if (b.seized && p.alive) { p.vx = b.facing * 460; p.vy = -260; p.iframes = Math.max(p.iframes, 0.6); g.fx.shake(0.5); sfx.boom(); }
          b.seized = false;
        } },
        rec('gthrow', 1.0, 7, 7.9),
      ],
      // v0.6.6 ANTI-CAMP VAULT (red tell + DING): rises to the player's tier, swipes at the apex, drops back with shockwaves.
      vault: () => [
        { d: 0.8, anim: 'leap', f0: 0, f1: 2, tele: 'red', track: true, lockAt: 0.6, pulse: true, on: (b) => { b.campT = 0; b.vaultCd = COLOSSUS_PURSUIT.vaultCd[b.ph]; } },
        { d: 0.5, anim: 'leap', f0: 3, f1: 5, vault: true, on: (b, g) => {
          b.tele = null; const p = g.player, pc = center(p), c = center(b), A = b.arena, P = COLOSSUS_PURSUIT;
          const feetH = b.floorY - (p.y + p.h), H = clampv(feetH - 95, 0, 170);
          b.facing = sgn(pc.x - c.x) || b.facing;
          // apex: just short of the player so the forward swipe covers them; lunge capped at vaultReach
          const ax = clampv(pc.x - b.facing * 46, c.x - P.vaultReach, c.x + P.vaultReach);
          b._v = { x0: b.x, y0: b.y, xa: clampv(ax - b.w / 2, A.x0, A.x1 - b.w), ya: b.floorY - b.h - H, H };
          b.onGround = false; b.act.s.d = (0.3 + H / 520) * b.speed;
          g.fx.shake(0.3); sfx.stomp && sfx.stomp(0.9); g.fx.burst(c.x, b.floorY - 2, '#8a7a6a', 10, 140, 0.5, 2, 0, false);
        }, tick: (b, g, dt, k) => { const v = b._v, e = 1 - (1 - k) * (1 - k); b.x = lerp(v.x0, v.xa, k); b.y = lerp(v.y0, v.ya, e); } },
        { d: 0.24, anim: 'leap', f0: 5, f1: 5.9, vault: true, hit: { x0: -40, x1: 120, y0: 40, y1: 215, dmg: 5, shake: 0.5 }, on: (b, g) => { sfx.slash && sfx.slash(); const c = center(b); g.fx.burst(c.x + b.facing * 60, c.y - 40, PAL.hot, 10, 200, 0.3, 2, 0, true); } },
        { air: { vy: 0, vx: 0 }, anim: 'leap', f0: 6, f1: 6.5, on: (b, g) => {
          const c = center(b), H = Math.max(1, b.floorY - (b.y + b.h));
          let lx = c.x + b.facing * 30; if (g.arenaFx) lx = g.arenaFx.safeLandX(lx, b.w, 0); else lx = clampv(lx, b.arena.x0 + b.w / 2, b.arena.x1 - b.w / 2);
          const fall = Math.sqrt(2 * H / 1250) || 0.1;
          b.act.s.air.vy = 0; b.act.s.air.vx = clampv((lx - c.x) / fall, -420, 420);
        }, land: (b, g) => { g.fx.shake(0.7); sfx.boom(); shock(b, g, 1, 4, 240); shock(b, g, -1, 4, 240); } },
        rec('leap', 0.9, 7, 7.9),
      ],
    };
  }
}
