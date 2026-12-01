/**
 * boss.js — IGNIS VULTURE, the Thermal Reaper (Stage 1 boss). Weak to CRYO, immune to THERMAL.
 *
 * Phase 1 (100–60%)  Talon Dive, Ember Fan (3)
 * Phase 2 (60–25%)   + Flame Wall Sweep, Ember Fan (5), dives spit floor embers. 1.2x speed
 * Phase 3 (<25%)     "INFERNO OVERDRIVE": Double Dive, Ember Rain columns, all of the above. 1.4x speed
 * Every attack has a readable telegraph (red trajectory line / wing flare / floor glow / floor markers)
 * and a punish window afterwards (grounded after a dive, landed after a sweep).
 */
import { PAL, FEEL } from './config.js';
import { EL } from './elements.js';
import { Projectile, center, overlap, resolveDamage } from './combat.js';
import { drawGlow } from './fx.js';
import { sfx } from './audio.js';

const POOLS = { 1: ['dive', 'ember'], 2: ['dive', 'ember', 'wave'], 3: ['dive2', 'rain', 'wave', 'ember'] };
const PHASE_NAMES = { 2: 'PHASE 2 // OVERHEAT', 3: 'PHASE 3 // INFERNO OVERDRIVE' };

export class IgnisVulture {
  constructor(arena, floorY) {
    this.kind = 'ignis'; this.name = 'IGNIS VULTURE'; this.title = 'THERMAL REAPER';
    this.w = 46; this.h = 38; this.arena = arena; this.floorY = floorY;
    this.maxHp = 280; this.hp = this.maxHp; this.alive = true; this.phase = 1;
    this.x = arena.x1 + 60; this.y = floorY - 260; this.vx = 0; this.vy = 0;
    this.state = 'intro'; this.st = 0; this.t = 0; this.facing = -1; this.flash = 0; this.iframe = 0;
    this.last = null; this.queue = []; this.target = null; this.hoverY = floorY - 125; this.untargetable = true;
    this.markers = []; this.dyingT = 0; this.burnT = 0;
  }
  get speed() { return this.phase === 1 ? 1 : this.phase === 2 ? 1.2 : 1.4; }
  begin() { this.state = 'idle'; this.st = 0.6; this.untargetable = false; }

  takeHit(info, game) {
    if (this.state === 'intro' || this.state === 'phase' || this.state === 'dying' || !this.alive) return 'immune';
    if (this.iframe > 0 && !info.isBeam) return 'immune';
    const dmg = resolveDamage('ignis', info.dmg, info.element);
    const c = center(this);
    if (dmg <= 0) {
      game.fx.text(c.x, this.y - 6, 'ABSORBED', PAL.hot, 9); this.hp = Math.min(this.maxHp, this.hp + 2);
      return 'immune';
    }
    this.hp -= dmg; this.flash = 0.1; this.iframe = info.isSword ? 0.05 : 0.09;
    if (dmg > info.dmg) { game.fx.text(c.x, this.y - 8, 'WEAKNESS!', PAL.ice, 10); game.fx.stop(FEEL.hitstop.beamHit); }
    if (info.isBeam) { game.fx.stop(FEEL.hitstop.beamHit); game.fx.shake(0.2); }
    sfx.hit();
    if (this.hp <= 0) { this.hp = 0; this.startDying(game); return 'hit'; }
    const ratio = this.hp / this.maxHp;
    const want = ratio <= 0.25 ? 3 : ratio <= 0.6 ? 2 : 1;
    if (want > this.phase) {
      this.phase = want; this.state = 'phase'; this.st = 1.3; this.markers = [];
      game.fx.stop(FEEL.hitstop.bossPhase); game.fx.shake(0.6); game.fx.screenFlash(PAL.hot, 0.5); sfx.warn();
      game.banner(PHASE_NAMES[want], want === 3 ? 'Ember rain incoming' : 'Flame walls unlocked', PAL.hot);
      // clear remaining enemy projectiles to keep the transition fair
      for (const p of game.projectiles) if (p.team === 'enemy') p.alive = false;
    }
    return 'hit';
  }
  startDying(game) {
    this.state = 'dying'; this.dyingT = 0; this.untargetable = true; this.vx = this.vy = 0;
    for (const p of game.projectiles) if (p.team === 'enemy') p.alive = false;
    game.fx.stop(FEEL.hitstop.bossDeath); game.fx.shake(FEEL.shake.bossDeath); game.fx.screenFlash('#ffffff', 0.9); game.fx.haptic(60);
  }

  _hover(dt, tx, ty, k = 3) { this.x += (tx - this.x) * Math.min(1, k * dt); this.y += (ty - this.y) * Math.min(1, k * dt); }
  _pick() {
    if (this.queue.length) return this.queue.shift();
    const pool = POOLS[this.phase].filter((a) => a !== this.last || POOLS[this.phase].length === 1);
    const a = pool[Math.floor(Math.random() * pool.length)]; this.last = a; return a;
  }

  update(dt, game) {
    this.t += dt; this.st -= dt; this.flash = Math.max(0, this.flash - dt); this.iframe = Math.max(0, this.iframe - dt);
    const p = game.player, pc = center(p), c = center(this), A = this.arena, sp = this.speed;
    if (this.state !== 'dive' && this.state !== 'dying') this.facing = Math.sign(pc.x - c.x) || this.facing;

    switch (this.state) {
      case 'intro': this._hover(dt, A.x1 - 120, this.hoverY, 2); break;
      case 'phase': this._hover(dt, (A.x0 + A.x1) / 2 - this.w / 2, this.hoverY - 30, 3);
        if (Math.random() < 0.6) game.fx.spawn(c.x + (Math.random() - 0.5) * 60, c.y + (Math.random() - 0.5) * 40, 0, -80, 0.5, PAL.hot, 3, 0, true);
        if (this.st <= 0) { this.state = 'idle'; this.st = 0.3; }
        break;
      case 'idle': {
        const side = pc.x > (A.x0 + A.x1) / 2 ? A.x0 + 60 : A.x1 - 60 - this.w;
        this._hover(dt, side, this.hoverY + Math.sin(this.t * 2) * 12, 2.2);
        if (this.st <= 0) this._startAttack(this._pick(), game);
        break;
      }
      // ------------------------------------------------ TALON DIVE
      case 'diveTele':
        this.x += (Math.random() - 0.5) * 2; // shudder
        if (this.st > 0.2 / sp) this.target = { x: pc.x - this.w / 2, y: this.floorY - this.h };
        if (this.st <= 0) { this.state = 'dive'; const dx = this.target.x - this.x, dy = this.target.y - this.y, d = Math.hypot(dx, dy) || 1; this.vx = dx / d * 560 * sp; this.vy = dy / d * 560 * sp; sfx.dash(); }
        break;
      case 'dive':
        this.x += this.vx * dt; this.y += this.vy * dt;
        this.trailT = (this.trailT || 0) - dt;
        if (this.trailT <= 0) this.trailT = 0.05, game.fx.afterimage({ boss: true, x: this.x, y: this.y, facing: this.facing, tint: PAL.hot, t: this.t });
        if (this.y >= this.floorY - this.h) {
          this.y = this.floorY - this.h; this.state = 'grounded'; this.st = 0.75 / Math.min(sp, 1.2);
          game.fx.shake(FEEL.shake.bossSlam); game.fx.burst(c.x, this.floorY, PAL.fire, 18, 200, 0.5, 3, 300); sfx.boom();
          if (this.phase >= 2) for (const d of [-1, 1]) game.projectiles.push(new Projectile({ team: 'enemy', x: c.x, y: this.floorY - 6, vx: d * 170, vy: -220, grav: 600, r: 5, dmg: 3, kind: 'ember', weak: true, life: 1.5 }));
        }
        this.x = Math.max(A.x0, Math.min(A.x1 - this.w, this.x));
        break;
      case 'grounded':
        if (this.st <= 0) { if (this.queue[0] === 'diveAgain') { this.queue.shift(); this._startAttack('dive', game); } else { this.state = 'rise'; this.st = 0.6; } }
        break;
      case 'rise': this._hover(dt, this.x, this.hoverY, 4); if (this.st <= 0) { this.state = 'idle'; this.st = 0.5 / sp; } break;
      // ------------------------------------------------ EMBER FAN
      case 'emberTele': this._hover(dt, this.x, this.hoverY, 3);
        if (this.st <= 0) { this._fireFan(game, this.phase === 1 ? 3 : 5); this.volleys--; if (this.volleys > 0) this.st = 0.45; else { this.state = 'idle'; this.st = 0.8 / sp; } }
        break;
      // ------------------------------------------------ FLAME WALL SWEEP
      case 'waveFly': this._hover(dt, this.waveSide < 0 ? A.x0 + 10 : A.x1 - 10 - this.w, this.floorY - this.h, 5);
        if (this.st <= 0) { this.y = this.floorY - this.h; this.state = 'waveTele'; this.st = 0.7 / sp; game.fx.shake(0.25); sfx.warn(); }
        break;
      case 'waveTele':
        if (this.st <= 0) {
          const dir = -this.waveSide;
          game.projectiles.push(new Projectile({ team: 'enemy', x: c.x + dir * 20, y: this.floorY, vx: dir * 230 * sp, r: 12, dmg: 5, kind: 'wave', weak: false, life: 4 }));
          sfx.beam(); this.state = 'waveRecover'; this.st = this.phase === 3 ? 0.9 : 1.1;
        }
        break;
      case 'waveRecover': if (this.st <= 0) { this.state = 'rise'; this.st = 0.6; } break;
      // ------------------------------------------------ EMBER RAIN (phase 3)
      case 'rainTele': this._hover(dt, (A.x0 + A.x1) / 2 - this.w / 2, this.floorY - 260, 3);
        if (this.st <= 0) {
          for (const m of this.markers) game.projectiles.push(new Projectile({ team: 'enemy', x: m, y: this.floorY - 330, vy: 560, r: 7, dmg: 5, kind: 'rain', weak: false, life: 1.2 }));
          this.markers = []; this.state = 'rainCool'; this.st = 0.9; sfx.beam();
        }
        break;
      case 'rainCool': if (this.st <= 0) { this.state = 'idle'; this.st = 0.4; } break;
      // ------------------------------------------------ DEATH
      case 'dying':
        this.dyingT += dt; this.y += 10 * dt;
        if (Math.random() < 0.25) { game.fx.explosion(this.x + Math.random() * this.w, this.y + Math.random() * this.h, 0.8); sfx.boom(); game.fx.shake(0.2); }
        if (this.dyingT > 2.4) { this.alive = false; game.fx.explosion(c.x, c.y, 3); game.fx.screenFlash('#ffffff', 1); game.onBossDefeated(this); }
        break;
    }
    // contact damage (heavier while diving)
    if (this.state !== 'intro' && this.state !== 'dying' && p.alive && overlap(this, p)) p.hurt(this.state === 'dive' ? 6 : 4, Math.sign(pc.x - c.x) || 1, game);
  }

  _startAttack(a, game) {
    const sp = this.speed;
    if (a === 'dive2') { a = 'dive'; this.queue.unshift('diveAgain'); }
    if (a === 'dive') { this.state = 'diveTele'; this.st = 0.75 / sp; sfx.warn(); }
    else if (a === 'ember') { this.state = 'emberTele'; this.st = 0.6 / sp; this.volleys = this.phase === 3 ? 2 : 1; }
    else if (a === 'wave') { this.state = 'waveFly'; this.st = 0.7; this.waveSide = Math.random() < 0.5 ? -1 : 1; }
    else if (a === 'rain') {
      this.state = 'rainTele'; this.st = 1.0;
      const A = this.arena, n = 6, gap = Math.floor(Math.random() * n);
      this.markers = []; for (let i = 0; i < n; i++) if (i !== gap) this.markers.push(A.x0 + 40 + (A.x1 - A.x0 - 80) * (i + 0.5) / n);
      sfx.warn();
    } else { this.state = 'idle'; this.st = 0.3; }
  }
  _fireFan(game, n) {
    const c = center(this), pc = center(game.player);
    const base = Math.atan2(pc.y - c.y, pc.x - c.x), spread = 0.24;
    for (let i = 0; i < n; i++) {
      const a = base + (i - (n - 1) / 2) * spread;
      game.projectiles.push(new Projectile({ team: 'enemy', x: c.x, y: c.y + 6, vx: Math.cos(a) * 190, vy: Math.sin(a) * 190, r: 5, dmg: 3, kind: 'ember', weak: true, life: 3 }));
    }
    sfx.mid();
  }

  // ---------------------------------------------------------------- render
  draw(ctx, time) {
    const c = center(this);
    // telegraphs (drawn under the boss)
    if (this.state === 'diveTele' && this.target) {
      const blink = Math.floor(time * 24) % 2;
      ctx.strokeStyle = PAL.danger; ctx.globalAlpha = blink ? 0.9 : 0.4; ctx.lineWidth = 2; ctx.setLineDash([8, 6]);
      ctx.beginPath(); ctx.moveTo(c.x, c.y); ctx.lineTo(this.target.x + this.w / 2, this.target.y + this.h); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.arc(this.target.x + this.w / 2, this.floorY - 2, 14, 0, Math.PI * 2); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (this.state === 'waveTele') {
      ctx.fillStyle = PAL.hot; ctx.globalAlpha = 0.25 + 0.25 * Math.sin(time * 30);
      ctx.fillRect(this.arena.x0, this.floorY - 6, this.arena.x1 - this.arena.x0, 6); ctx.globalAlpha = 1;
    }
    for (const m of this.markers) {
      ctx.strokeStyle = PAL.danger; ctx.globalAlpha = Math.floor(time * 16) % 2 ? 1 : 0.4; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.ellipse(m, this.floorY - 2, 16, 5, 0, 0, Math.PI * 2); ctx.stroke();
      ctx.globalAlpha = 0.15; ctx.fillStyle = PAL.danger; ctx.fillRect(m - 8, this.floorY - 330, 16, 330); ctx.globalAlpha = 1;
    }
    if (!this.alive) return;
    const hot = this.phase === 3 ? PAL.danger : PAL.hot;
    drawGlow(ctx, c.x, c.y, 50 + Math.sin(time * 6) * 5, hot, this.phase === 3 ? 0.8 : 0.45);
    if (this.state === 'emberTele' || this.state === 'phase') drawGlow(ctx, c.x, c.y, 70, PAL.fire, 0.6 + 0.3 * Math.sin(time * 40));
    drawVulture(ctx, this.x, this.y, this.facing, this.t, this.flash > 0 ? '#ffffff' : null, this.state, this.phase);
  }
}

export function drawVulture(ctx, x, y, facing, t, tint, state = 'idle', phase = 1, scale = 1) {
  ctx.save(); ctx.translate(Math.round(x + 23 * scale), Math.round(y + 19 * scale)); ctx.scale(facing * scale, scale);
  const col = (c) => tint || c;
  const baseA = ctx.globalAlpha;
  const flapSpd = state === 'dive' ? 0 : state === 'grounded' ? 3 : 10;
  const flap = state === 'dive' ? -0.9 : Math.sin(t * flapSpd) * 0.6;
  const flare = state === 'emberTele' || state === 'phase';
  // wings (plasma membranes)
  for (const side of [-1, 1]) {
    ctx.save(); ctx.translate(-4, -4); ctx.rotate(side * 0.25 + flap * side - (flare ? 0.5 : 0));
    ctx.fillStyle = col(flare ? PAL.fire : '#a12a1f'); ctx.globalAlpha = baseA * (tint ? 1 : 0.85);
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, -26 * side * 0.3 - 18); ctx.lineTo(-44, -6); ctx.lineTo(-30, 2); ctx.lineTo(-18, 8); ctx.closePath(); ctx.fill();
    ctx.globalAlpha = baseA; ctx.strokeStyle = col(PAL.chrome); ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-30, -26 * side * 0.3 - 18); ctx.lineTo(-44, -6); ctx.stroke();
    ctx.restore();
  }
  // body
  ctx.fillStyle = col(PAL.slate2); ctx.beginPath(); ctx.ellipse(0, 2, 18, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = col(PAL.chrome); ctx.fillRect(-14, -6, 22, 4); ctx.fillRect(-10, 10, 14, 3);
  ctx.fillStyle = col(phase === 3 ? PAL.danger : PAL.hot); ctx.fillRect(-6, -1, 10, 7); // furnace core
  if (!tint) { ctx.fillStyle = PAL.white; ctx.fillRect(-3, 1, 4, 3); }
  // neck/head
  ctx.fillStyle = col(PAL.chromeDark); ctx.fillRect(10, -12, 6, 10);
  ctx.fillStyle = col(PAL.slate3); ctx.fillRect(10, -20, 14, 10);
  ctx.fillStyle = col(PAL.chrome); ctx.beginPath(); ctx.moveTo(24, -18); ctx.lineTo(34, -12); ctx.lineTo(24, -11); ctx.fill(); // beak
  ctx.fillStyle = col(state === 'diveTele' ? PAL.danger : PAL.fire); ctx.fillRect(18, -17, 4, 3); // eye
  // crest flames
  ctx.fillStyle = col(PAL.fire); for (let i = 0; i < 3; i++) { const h = 6 + Math.sin(t * 20 + i) * 2; ctx.fillRect(10 + i * 4, -20 - h, 3, h); }
  // talons
  ctx.fillStyle = col(PAL.chrome);
  if (state === 'dive') { ctx.fillRect(4, 12, 4, 10); ctx.fillRect(10, 12, 4, 10); } else { ctx.fillRect(-4, 13, 3, 7); ctx.fillRect(4, 13, 3, 7); }
  ctx.restore();
}
