/**
 * enemies.js — standard enemy archetypes (sprites: tools/pack-city.py, credits in CREDITS.md):
 *   RiotShieldEnforcer — patrols, raises a frontal riot shield that blocks ALL projectiles.
 *                        Only the Laser Sword can break the shield (2 hits). Telegraphed shield-bash.
 *   HoverDroneSniper   — sine-hover patrol; on sight paints a red laser (telegraph) then fires a
 *                        sniper bolt that is a *weak* projectile (sword can deflect it back).
 *   SentryTurret       — bolted to a floor or ceiling; blinks, then fires a 3-round burst of slow plasma
 *                        rounds (weak: deflectable, jumpable). Teaches shooting / charge shots.
 *   CyberSpider        — crawls on floors, walls or ceilings; drops on the player from walls/ceilings,
 *                        lunges on the ground. THERMAL burns its grip.
 *   HeavyMech          — armoured walker (blaster x0.5): telegraphed cannon shell + floor shockwave stomp.
 *                        `boss: true` makes the JUGGERNAUT mini-boss (bigger, more HP, 3-way shells, enrage).
 * Every enemy drops XP "data shards" (game.dropShards) plus luck-scaled health/module drops.
 * Drawing uses the enemies atlas when loaded, else falls back to the original procedural art.
 */
import { PAL, TILE, LUCK } from './config.js';
import { EL, UPGRADES } from './elements.js';
import { Projectile, center, overlap, resolveDamage } from './combat.js';
import { drawGlow } from './fx.js';
import { sfx } from './audio.js';
import { Pickup } from './pickups.js';
import { atlasReady, drawSprite, frameIdx, animDur } from './esprites.js';
import { Juggernaut } from './soulsboss.js';

const EA = 'enemies';
const FLASH = '#ffffff';
export const XP = { enforcer: 12, drone: 6, turret: 6, spider: 8, mech: 25, juggernaut: 70 };

export class Enemy {
  constructor(kind, x, y, w, h, hp) {
    Object.assign(this, { kind, x, y, w, h, hp, maxHp: hp, vx: 0, vy: 0, alive: true, facing: -1, flash: 0, burnT: 0, burnTick: 0, burnDmg: 0, stun: 0, t: 0, contact: 3, xp: XP[kind] || 5 });
  }
  takeHit(info, game) {
    const dmg = resolveDamage(this.kind, info.dmg, info.element);
    const c = center(this);
    if (dmg <= 0) { game.fx.text(c.x, this.y - 4, 'IMMUNE', PAL.chromeDark, 8); return 'immune'; }
    this.hp -= dmg; this.flash = 0.1;
    if (info.burn) { this.burnT = 1.5; this.burnDmg = info.burn; }
    if (info.element !== EL.NEUTRAL && info.element !== EL.SLASH && dmg > info.dmg) game.fx.text(c.x, this.y - 10, 'WEAK!', PAL.fire, 9);
    sfx.hit();
    if (this.hp <= 0) this.die(game);
    return 'hit';
  }
  die(game) {
    this.alive = false; const c = center(this);
    game.fx.explosion(c.x, c.y, this.boomScale || 1); game.fx.shake(this.boss ? 0.6 : 0.25); sfx.boom();
    game.fx.sprite(EA, 'boom', c.x, c.y, (this.boomScale || 1) * 0.8, { dur: animDur(EA, 'boom') });
    if (game.dropShards) game.dropShards(c.x, c.y, this.xp);
    // drops scale with the player's LUCK (config.js LUCK): health pellet, rare big capsule, very rare blaster module
    const L = game.player.luck, pl = game.player;
    if (Math.random() < LUCK.pelletBase + L * LUCK.pelletPerPoint) game.pickups.push(new Pickup('pellet', c.x, c.y - 6));
    if (!this.noDrop && Math.random() < 0.14 + L * 0.01) game.pickups.push(new Pickup('energy', c.x - 8, c.y - 6));   // occasional secondary-weapon refill
    if (Math.random() < L * LUCK.capsulePerPoint) { game.pickups.push(new Pickup('capsule', c.x + 8, c.y - 6)); game.fx.text(c.x, c.y - 18, 'LUCKY DROP', PAL.volt, 8); }
    const left = Object.keys(UPGRADES).filter((id) => !pl.upgrades.has(id));
    if (left.length && Math.random() < L * LUCK.upgradePerPoint) {
      const id = left[Math.floor(Math.random() * left.length)], k = new Pickup('upgrade', c.x, c.y - 10, { id }); k.key = 'drop-' + id; game.pickups.push(k); game.fx.text(c.x, c.y - 18, 'RARE DROP!', PAL.magenta, 9);
    }
    if (this.onDeath) this.onDeath(game);
  }
  commonUpdate(dt, game) {
    this.t += dt; this.flash = Math.max(0, this.flash - dt);
    if (this.burnT > 0) {
      this.burnT -= dt; this.burnTick -= dt;
      if (Math.random() < 0.5) game.fx.spawn(this.x + Math.random() * this.w, this.y + this.h * Math.random(), 0, -60, 0.4, PAL.hot, 3, 0, true);
      if (this.burnTick <= 0) { this.burnTick = 0.5; this.hp -= this.burnDmg; this.flash = 0.06; game.fx.text(center(this).x, this.y - 2, '' + this.burnDmg, PAL.hot, 8, 0.5); if (this.hp <= 0 && this.alive) this.die(game); }
    }
    // contact damage
    const p = game.player;
    if (this.alive && p.alive && overlap(this, p)) p.hurt(this.contact, Math.sign(center(p).x - center(this).x) || 1, game);
  }
  /** Simple LOS: sample the segment against solid tiles. */
  canSee(game, tx, ty, range) {
    const c = center(this); const dx = tx - c.x, dy = ty - c.y; const d = Math.hypot(dx, dy);
    if (d > range) return false;
    const steps = Math.ceil(d / (TILE / 2));
    for (let i = 1; i < steps; i++) if (game.level.solidAtPx(c.x + dx * i / steps, c.y + dy * i / steps)) return false;
    return true;
  }
  get spr() { return atlasReady(EA); }
  get tint() { return this.flash > 0 ? FLASH : null; }
}

// ======================================================================= Riot Shield Enforcer
export class RiotShieldEnforcer extends Enemy {
  constructor(x, y, patrol) {
    super('enforcer', x, y - 32, 22, 32, 36);
    this.patrol = patrol; this.state = 'patrol'; this.st = 0; this.shieldHp = 2; this.shieldDown = false; this.contact = 3;
  }
  get shielded() { return this.shieldHp > 0 && !this.shieldDown; }
  takeHit(info, game) {
    const c = center(this);
    const fromX = info.source ? center(info.source).x : c.x - info.dir * 10;
    const front = (fromX - c.x) * this.facing > 0;
    if (this.shielded && front) {
      if (info.isSword) {
        this.shieldHp--; this.flash = 0.08;
        game.fx.sparks(c.x + this.facing * 12, c.y, this.facing, PAL.chrome, 10); sfx.clank();
        if (this.shieldHp <= 0) {
          game.fx.text(c.x, this.y - 8, 'SHIELD BROKEN', PAL.ok, 9); game.fx.burst(c.x + this.facing * 12, c.y, PAL.cyan, 16, 160, 0.5, 3, 300);
          this.state = 'stagger'; this.st = 0.7; this.vx = -this.facing * 60;
        } else game.fx.text(c.x, this.y - 8, 'CRACK', PAL.chrome, 8);
        return 'hit';
      }
      // Projectiles (any element, even Max Beam) just ricochet off the riot shield.
      game.fx.sparks(c.x + this.facing * 12, c.y - 4, this.facing, PAL.white, 5); sfx.clank();
      if (!game._blockHintShown) { game._blockHintShown = true; game.fx.text(c.x, this.y - 12, 'BLOCKED - USE SABER', PAL.chrome, 8, 1.6); }
      return 'blocked';
    }
    return super.takeHit(info, game);
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p);
    this.st -= dt;
    const dx = pc.x - c.x, adx = Math.abs(dx), seen = p.alive && adx < 180 && Math.abs(pc.y - c.y) < 70;
    switch (this.state) {
      case 'patrol': {
        this.shieldDown = false;
        this.vx = this.facing * 38;
        const aheadX = this.facing > 0 ? this.x + this.w + 2 : this.x - 2;
        const groundAhead = game.level.solidAtPx(aheadX, this.y + this.h + 4);
        if (this.x < this.patrol[0] || this.x > this.patrol[1] || !groundAhead || this.hitWall) { this.facing *= -1; this.x += this.facing * 2; }
        if (seen) this.state = 'alert';
        break;
      }
      case 'alert':
        this.shieldDown = false; this.facing = Math.sign(dx) || this.facing; this.vx = this.facing * 26;
        { const aheadX = this.facing > 0 ? this.x + this.w + 2 : this.x - 2; if (!game.level.solidAtPx(aheadX, this.y + this.h + 4)) this.vx = 0; }
        if (adx < 64) { this.state = 'windup'; this.st = 0.5; this.vx = 0; sfx.warn(); }
        else if (!seen) this.state = 'patrol';
        break;
      case 'windup': this.vx = 0; if (this.st <= 0) { this.state = 'bash'; this.st = 0.24; this.contact = 5; } break;
      case 'bash': this.vx = this.facing * 230; if (this.st <= 0) { this.state = 'recover'; this.st = 0.6; this.contact = 3; this.shieldDown = true; } break;
      case 'recover': this.vx *= 0.8; if (this.st <= 0) { this.state = 'alert'; this.shieldDown = false; } break;
      case 'stagger': this.vx *= 0.9; if (this.st <= 0) this.state = 'alert'; break;
    }
    this.vy = Math.min(this.vy + 1500 * dt, 500);
    game.level.moveBody(this, dt);
    this.commonUpdate(dt, game);
  }
  draw(ctx, time) {
    if (!this.spr) return this.drawProcedural(ctx, time);
    const f = this.facing, cx = Math.round(this.x + this.w / 2), feet = Math.round(this.y + this.h);
    const s = this.state, wind = s === 'windup';
    const name = s === 'windup' ? 'enf_shoot' : s === 'bash' ? 'enf_run' : s === 'stagger' ? 'enf_hurt' : s === 'recover' ? 'enf_idle' : 'enf_walk';
    const fr = frameIdx(EA, name, this.t * (s === 'alert' ? 0.7 : 1));
    drawSprite(ctx, EA, name, fr, cx - f * 3, feet, { flip: f < 0, scale: 0.86, tint: this.tint });
    // red visor slit (reads as a riot helmet at this size)
    ctx.fillStyle = PAL.danger; ctx.fillRect(cx + (f > 0 ? 0 : -5), feet - 38, 5, 2);
    if (wind) drawGlow(ctx, cx + f * 8, feet - 22, 16, PAL.danger, 0.8);
    this.drawShield(ctx, cx - f * 3, feet - 34, f);
    if (wind) { ctx.fillStyle = PAL.danger; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('!', cx, feet - 48); }
  }
  drawShield(ctx, cx, y, f) {
    if (this.shieldHp <= 0) return;
    const up = !this.shieldDown;
    ctx.save(); ctx.translate(cx, y); ctx.scale(f, 1);
    ctx.translate(up ? 6 : 3, up ? 2 : 14); ctx.rotate(up ? 0 : 0.9);
    ctx.fillStyle = 'rgba(25,240,255,0.28)'; ctx.fillRect(-2, -4, 8, 33);
    ctx.fillStyle = 'rgba(10,20,40,0.55)'; ctx.fillRect(0, -2, 4, 29);
    ctx.strokeStyle = this.shieldHp === 1 ? PAL.danger : PAL.cyan; ctx.lineWidth = 2; ctx.strokeRect(-2, -4, 8, 33);
    ctx.fillStyle = PAL.chrome; ctx.fillRect(1, 6, 2, 10);
    ctx.fillStyle = PAL.white; ctx.font = 'bold 5px monospace'; ctx.textAlign = 'center';
    if (this.shieldHp === 1) { ctx.strokeStyle = PAL.white; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(3, 12); ctx.lineTo(0, 18); ctx.stroke(); }
    ctx.restore();
  }
  drawProcedural(ctx, time) {
    const x = Math.round(this.x), y = Math.round(this.y), f = this.facing, cx = x + this.w / 2;
    const fl = this.flash > 0;
    ctx.save(); ctx.translate(cx, y); ctx.scale(f, 1);
    ctx.fillStyle = fl ? '#fff' : '#2c3550'; ctx.fillRect(-10, 8, 18, 16);
    ctx.fillStyle = fl ? '#fff' : PAL.slate3; ctx.fillRect(-9, 24, 6, 8); ctx.fillRect(1, 24, 6, 8);
    ctx.fillStyle = fl ? '#fff' : '#1d2338'; ctx.fillRect(-8, -1, 14, 10);
    ctx.fillStyle = PAL.danger; ctx.fillRect(-1, 3, 7, 2);
    ctx.restore();
    this.drawShield(ctx, cx, y, f);
    if (this.state === 'windup') { ctx.fillStyle = PAL.danger; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('!', cx, y - 6); }
  }
}

// ======================================================================= Hover-Drone Sniper
export class HoverDroneSniper extends Enemy {
  constructor(x, y, patrol) {
    super('drone', x, y, 20, 14, 12);
    this.patrol = patrol; this.baseY = y; this.state = 'patrol'; this.st = 1 + Math.random(); this.aim = null; this.contact = 2; this.dir = 1;
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p);
    this.st -= dt;
    if (this.state === 'patrol') {
      this.x += this.dir * 45 * dt;
      if (this.x < this.patrol[0]) this.dir = 1; if (this.x > this.patrol[1]) this.dir = -1;
      this.facing = this.dir;
      if (this.st <= 0 && p.alive && this.canSee(game, pc.x, pc.y, 270)) { this.state = 'aim'; this.st = 0.8; }
    } else if (this.state === 'aim') {
      this.facing = Math.sign(pc.x - c.x) || 1;
      // track for the first 70% of the telegraph, then the line freezes (dodge window)
      if (this.st > 0.25) this.aim = { x: pc.x, y: pc.y };
      if (this.st <= 0) {
        const dx = this.aim.x - c.x, dy = this.aim.y - c.y, d = Math.hypot(dx, dy) || 1;
        game.projectiles.push(new Projectile({ team: 'enemy', x: c.x, y: c.y + 3, vx: dx / d * 270, vy: dy / d * 270, r: 3, dmg: 3, kind: 'sniper', weak: true, life: 2.2 }));
        sfx.shot(); this.state = 'cool'; this.st = 1.7; this.aim = null;
      }
    } else if (this.state === 'cool') { if (this.st <= 0) { this.state = 'patrol'; this.st = 0.4; } }
    this.y = this.baseY + Math.sin(this.t * 3) * 6;
    this.commonUpdate(dt, game);
  }
  draw(ctx, time) {
    const x = Math.round(this.x), y = Math.round(this.y), cx = x + this.w / 2, cy = y + this.h / 2, fl = this.flash > 0;
    if (this.state === 'aim' && this.aim) {
      const blink = this.st < 0.25 ? (Math.floor(time * 30) % 2 ? 1 : 0.3) : 0.55;
      ctx.strokeStyle = PAL.danger; ctx.globalAlpha = blink; ctx.lineWidth = this.st < 0.25 ? 2 : 1;
      ctx.beginPath(); ctx.moveTo(cx, cy + 3); ctx.lineTo(this.aim.x, this.aim.y); ctx.stroke(); ctx.globalAlpha = 1;
      drawGlow(ctx, cx, cy + 3, 10, PAL.danger, 0.9);
    }
    if (this.spr) {
      drawGlow(ctx, cx, cy, 14, this.state === 'aim' ? PAL.danger : PAL.cyan, 0.35);
      drawSprite(ctx, EA, 'drone', frameIdx(EA, 'drone', this.t), cx, cy - 2, { flip: this.facing > 0, scale: 0.62, tint: this.tint });
      return;
    }
    ctx.fillStyle = PAL.chromeDark; const rw = 6 + Math.abs(Math.sin(time * 50)) * 6;
    ctx.fillRect(cx - 10 - rw / 2, y - 2, rw, 2); ctx.fillRect(cx + 10 - rw / 2, y - 2, rw, 2);
    ctx.fillStyle = fl ? '#fff' : '#2a3149'; ctx.fillRect(x, y + 1, this.w, this.h - 4);
    ctx.fillStyle = fl ? '#fff' : PAL.chrome; ctx.fillRect(x + 2, y, this.w - 4, 2);
    ctx.fillStyle = PAL.magenta; ctx.fillRect(x + 3, y + this.h - 4, this.w - 6, 2);
    ctx.fillStyle = this.state === 'aim' ? PAL.danger : PAL.cyan;
    ctx.beginPath(); ctx.arc(cx + this.facing * 4, cy, 3, 0, Math.PI * 2); ctx.fill();
  }
}

// ======================================================================= Sentry Turret
export class SentryTurret extends Enemy {
  /** y = the surface it is bolted to (floor top, or ceiling bottom when ceil). */
  constructor(x, y, opts = {}) {
    const ceil = !!opts.ceil;
    super('turret', x - 9, ceil ? y : y - 20, 18, 20, 16);
    this.ceil = ceil; this.state = 'idle'; this.st = 0.8 + Math.random(); this.shots = 0; this.range = opts.range || 260; this.contact = 2;
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p);
    this.st -= dt;
    this.facing = Math.sign(pc.x - c.x) || this.facing;
    if (this.state === 'idle') {
      if (this.st <= 0 && p.alive && this.canSee(game, pc.x, pc.y, this.range)) { this.state = 'tele'; this.st = 0.5; sfx.warn(); }
    } else if (this.state === 'tele') {
      if (this.st <= 0) { this.state = 'burst'; this.shots = 3; this.st = 0; }
    } else if (this.state === 'burst') {
      if (this.st <= 0) {
        const mx = c.x + this.facing * 8, my = this.ceil ? this.y + this.h - 6 : this.y + 5;
        const dx = pc.x - mx, dy = pc.y - my, d = Math.hypot(dx, dy) || 1;
        game.projectiles.push(new Projectile({ team: 'enemy', x: mx, y: my, vx: dx / d * 190, vy: dy / d * 190, r: 4, dmg: 3, kind: 'tshot', weak: true, life: 2.4 }));
        sfx.shot(); this.shots--; this.st = 0.16; this.recoil = 0.08;
        if (this.shots <= 0) { this.state = 'idle'; this.st = 1.8; }
      }
    }
    this.recoil = Math.max(0, (this.recoil || 0) - dt);
    this.commonUpdate(dt, game);
  }
  draw(ctx, time) {
    const cx = Math.round(this.x + this.w / 2), tele = this.state === 'tele';
    const base = this.ceil ? this.y : this.y + this.h;
    if (tele) drawGlow(ctx, cx, this.ceil ? base + 14 : base - 14, 16, PAL.danger, Math.floor(time * 20) % 2 ? 0.9 : 0.4);
    if (this.spr) {
      drawSprite(ctx, EA, 'turret', frameIdx(EA, 'turret', this.state === 'burst' || tele ? this.t * 2 : this.t * 0.5), cx - this.facing * (this.recoil > 0 ? 2 : 0), base,
        { flip: this.facing < 0, flipY: this.ceil, scale: 0.9, tint: tele && Math.floor(time * 20) % 2 ? PAL.danger : this.tint });
    } else {
      ctx.fillStyle = this.flash > 0 ? '#fff' : '#d9a400'; ctx.fillRect(this.x, this.y, this.w, this.h);
    }
    if (tele) { ctx.fillStyle = PAL.danger; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.fillText('!', cx, this.ceil ? base + 34 : base - 26); }
  }
}

// ======================================================================= Cyber-Spider
export class CyberSpider extends Enemy {
  /**
   * opts.surface: 'floor' (default) | 'wall' | 'ceil'.
   *   floor: x, y = floor top, patrol [x0, x1]
   *   wall:  x = wall face px, side = +1 wall on the spider's right / -1 on its left, range [y0, y1] crawl span
   *   ceil:  y = ceiling bottom px, patrol [x0, x1]
   */
  constructor(x, y, opts = {}) {
    super('spider', x, y - 20, 30, 20, 18);
    this.surface = opts.surface || 'floor'; this.contact = 3; this.state = 'crawl'; this.st = 0; this.dir = 1;
    this.patrol = opts.patrol || [x - 80, x + 80]; this.range = opts.range; this.side = opts.side || 1;
    if (this.surface === 'wall') { this.w = 20; this.h = 30; this.wx = x; this.x = this.side > 0 ? x - 20 : x; this.y = y; }
    if (this.surface === 'ceil') { this.y = y; }
  }
  takeHit(info, game) {
    const r = super.takeHit(info, game);
    if (r === 'hit' && this.alive && info.element === EL.THERMAL && this.surface !== 'floor') { this.fall(game, 0); game.fx.text(center(this).x, this.y - 8, 'GRIP BURNT', PAL.hot, 8); }
    if (r === 'hit' && this.alive) this.hurtT = 0.25;
    return r;
  }
  fall(game, vx) {
    const c = center(this);
    this.surface = 'floor'; this.w = 30; this.h = 20; this.x = c.x - 15; this.y = c.y - 10; this.vx = vx; this.vy = 40; this.state = 'drop'; this.st = 0;
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p), dx = pc.x - c.x, adx = Math.abs(dx);
    this.st -= dt; this.hurtT = Math.max(0, (this.hurtT || 0) - dt);
    if (this.surface === 'wall') {
      this.y += this.dir * 42 * dt;
      if (this.y < this.range[0]) this.dir = 1; if (this.y + this.h > this.range[1]) this.dir = -1;
      if (p.alive && adx < 110 && pc.y > c.y - 10 && this.canSee(game, pc.x, pc.y, 200)) { this.fall(game, Math.sign(dx) * 120); sfx.warn(); }
    } else if (this.surface === 'ceil') {
      this.x += this.dir * 50 * dt; this.facing = this.dir;
      if (this.x < this.patrol[0]) this.dir = 1; if (this.x > this.patrol[1]) this.dir = -1;
      if (p.alive && adx < 26 + Math.abs(pc.y - c.y) * 0.25 && pc.y > c.y && this.canSee(game, pc.x, pc.y, 220)) { this.fall(game, Math.sign(dx) * 40); sfx.warn(); }
    } else {
      switch (this.state) {
        case 'drop': if (this.onGround) { this.state = 'crawl'; this.vx = 0; game.fx.burst(c.x, this.y + this.h, PAL.chromeDark, 6, 60, 0.3, 2); } break;
        case 'crawl': {
          this.vx = this.dir * 52; this.facing = this.dir;
          const aheadX = this.dir > 0 ? this.x + this.w + 2 : this.x - 2;
          if (this.x < this.patrol[0] || this.x > this.patrol[1] || !game.level.solidAtPx(aheadX, this.y + this.h + 4) || this.hitWall) { this.dir *= -1; this.x += this.dir * 2; }
          if (p.alive && adx < 120 && Math.abs(pc.y - c.y) < 50 && this.st <= 0) { this.dir = Math.sign(dx) || 1; this.facing = this.dir; this.state = 'windup'; this.st = 0.4; this.vx = 0; this.atkT = 0; }
          break;
        }
        case 'windup': this.vx = 0; if (this.st <= 0) { this.state = 'lunge'; this.vx = this.facing * 230; this.vy = -300; this.onGround = false; this.contact = 4; } break;
        case 'lunge': if (this.onGround && this.vy >= 0) { this.state = 'crawl'; this.st = 1.1; this.vx = 0; this.contact = 3; } break;
      }
      this.atkT = (this.atkT || 0) + dt;
      if (this.state !== 'lunge') this.vx *= this.state === 'drop' ? 0.99 : 1;
      this.vy = Math.min(this.vy + 1500 * dt, 520);
      game.level.moveBody(this, dt);
    }
    this.commonUpdate(dt, game);
  }
  draw(ctx, time) {
    const c = center(this);
    if (!this.spr) { ctx.fillStyle = this.flash > 0 ? '#fff' : '#3a3550'; ctx.fillRect(this.x, this.y, this.w, this.h); return; }
    const name = this.hurtT > 0 ? 'spider_hurt' : this.state === 'windup' || this.state === 'lunge' ? 'spider_attack' : this.surface === 'floor' && this.state === 'crawl' ? 'spider_walk' : this.surface !== 'floor' ? 'spider_walk' : 'spider_idle';
    const f = name === 'spider_attack' ? Math.min(10, Math.floor((this.atkT || 0) * 18)) : frameIdx(EA, name, this.t);
    const o = { scale: 0.55, tint: this.tint };
    if (this.surface === 'wall') drawSprite(ctx, EA, name, f, this.wx, c.y, { ...o, rot: this.side > 0 ? -Math.PI / 2 : Math.PI / 2, flip: this.dir * this.side < 0 });
    else if (this.surface === 'ceil') drawSprite(ctx, EA, name, f, c.x, this.y, { ...o, flipY: true, flip: this.facing < 0 });
    else drawSprite(ctx, EA, name, f, c.x, this.y + this.h, { ...o, flip: this.facing < 0 });
    if (this.state === 'windup') { ctx.fillStyle = PAL.danger; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center'; ctx.fillText('!', c.x, this.y - 6); }
  }
}

// ======================================================================= Heavy Mech Trooper / JUGGERNAUT
export class HeavyMech extends Enemy {
  constructor(x, y, opts = {}) {
    const boss = !!opts.boss, k = boss ? 1.35 : 0.85;
    super('mech', x, y, boss ? 60 : 38, boss ? 79 : 50, boss ? 150 : 56);
    this.boss = boss; this.k = k; this.xp = boss ? XP.juggernaut : XP.mech; this.name = boss ? 'JUGGERNAUT MK-II' : 'HEAVY MECH';
    this.y = y - this.h; this.patrol = opts.patrol || [x - 120, x + 120]; this.state = 'walk'; this.st = 1.2; this.contact = boss ? 5 : 4; this.cycle = 0;
    this.boomScale = boss ? 2.2 : 1.4; this.atlasName = opts.green ? 'mechg_walk' : 'mech_walk';
  }
  takeHit(info, game) {
    const r = super.takeHit(info, game);
    if (r === 'hit' && info.element === EL.NEUTRAL && !info.isSword && !this._armorHint) { this._armorHint = true; game.fx.text(center(this).x, this.y - 10, 'ARMORED - CHARGE / SABER', PAL.chrome, 8, 1.4); }
    return r;
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p), dx = pc.x - c.x, adx = Math.abs(dx);
    this.st -= dt;
    const seen = p.alive && adx < (this.boss ? 420 : 300) && Math.abs(pc.y - c.y) < 120;
    const enraged = this.boss && this.hp < this.maxHp * 0.5, sp = enraged ? 1.35 : 1;
    switch (this.state) {
      case 'walk': {
        if (seen) this.facing = Math.sign(dx) || this.facing;
        const want = seen ? (adx > 90 ? this.facing : 0) : this.facing;
        this.vx = want * (this.boss ? 34 : 26) * sp;
        const aheadX = this.facing > 0 ? this.x + this.w + 2 : this.x - 2;
        if (!game.level.solidAtPx(aheadX, this.y + this.h + 4) || this.hitWall || (!seen && (this.x < this.patrol[0] || this.x > this.patrol[1]))) { if (!seen) { this.facing *= -1; this.x += this.facing * 2; } else this.vx = 0; }
        if (seen && this.st <= 0) {
          this.cycle++;
          if (adx < 80 || this.cycle % 3 === 0) { this.state = 'stompTele'; this.st = 0.6 / sp; this.vx = 0; sfx.warn(); }
          else { this.state = 'aim'; this.st = 0.7 / sp; this.vx = 0; sfx.warn(); }
        }
        break;
      }
      case 'aim': this.vx = 0; if (this.st <= 0) {
        const mx = c.x + this.facing * this.w * 0.6, my = this.y + this.h * 0.32;
        const angs = this.boss ? (enraged ? [-0.22, -0.08, 0.06] : [-0.15, 0]) : [0];
        for (const a of angs) game.projectiles.push(new Projectile({ team: 'enemy', x: mx, y: my, vx: Math.cos(a) * this.facing * 230, vy: Math.sin(a) * 230, r: 5, dmg: this.boss ? 5 : 4, kind: 'shell', weak: false, life: 2.2 }));
        game.fx.shake(0.15); sfx.boom(); this.state = 'recover'; this.st = 0.9 / sp; this.recoil = 0.15;
      } break;
      case 'stompTele': this.vx = 0; if (this.st <= 0) {
        const fy = this.y + this.h;
        for (const d of [-1, 1]) game.projectiles.push(new Projectile({ team: 'enemy', x: c.x + d * this.w * 0.5, y: fy - 8, vx: d * (this.boss ? 220 : 190), r: 8, dmg: 4, kind: 'shock', weak: false, life: this.boss ? 1.6 : 1.1 }));
        game.fx.shake(this.boss ? 0.5 : 0.3); game.fx.burst(c.x, fy, PAL.fire, 14, 180, 0.4, 3, 300); sfx.boom(); this.state = 'recover'; this.st = 0.8 / sp;
      } break;
      case 'recover': this.vx = 0; if (this.st <= 0) { this.state = 'walk'; this.st = (this.boss ? 1.0 : 1.6) / sp; } break;
    }
    this.recoil = Math.max(0, (this.recoil || 0) - dt);
    this.vy = Math.min(this.vy + 1500 * dt, 520);
    game.level.moveBody(this, dt);
    this.commonUpdate(dt, game);
  }
  draw(ctx, time) {
    const cx = Math.round(this.x + this.w / 2), feet = Math.round(this.y + this.h), f = this.facing;
    const tele = this.state === 'aim' || this.state === 'stompTele';
    if (this.boss) drawGlow(ctx, cx, feet - this.h / 2, this.w, this.hp < this.maxHp * 0.5 ? PAL.danger : PAL.hot, 0.25);
    if (this.spr) {
      const walking = Math.abs(this.vx) > 1;
      const fr = walking ? frameIdx(EA, this.atlasName, this.t) : 0;
      drawSprite(ctx, EA, this.atlasName, fr, cx - f * (this.recoil > 0 ? 3 : 0), feet + (this.state === 'stompTele' ? Math.round(Math.sin(this.st * 40)) : 0), { flip: f < 0, scale: this.k, tint: tele && Math.floor(time * 16) % 2 ? PAL.danger : this.tint });
    } else { ctx.fillStyle = this.flash > 0 ? '#fff' : '#7a2030'; ctx.fillRect(this.x, this.y, this.w, this.h); }
    if (this.state === 'aim') {
      const my = this.y + this.h * 0.32; ctx.strokeStyle = PAL.danger; ctx.globalAlpha = 0.5; ctx.lineWidth = 1;
      ctx.beginPath(); ctx.moveTo(cx + f * this.w * 0.6, my); ctx.lineTo(cx + f * 300, my); ctx.stroke(); ctx.globalAlpha = 1;
    }
    if (tele) { ctx.fillStyle = PAL.danger; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText(this.state === 'stompTele' ? '!! JUMP' : '!', cx, this.y - 6); }
  }
}

// ======================================================================= Scrap Drone (summoned by Scrap Colossus, phase 3)
export class ScrapDrone extends Enemy {
  constructor(x, y) {
    super('drone', x, y, 18, 14, 9);
    this.contact = 3; this.xp = 4; this.vx = 0; this.vy = 0; this.spawnT = 0.5; this.noDrop = true;
  }
  update(dt, game) {
    const p = game.player, c = center(this), pc = center(p);
    this.spawnT -= dt;
    const dx = pc.x - c.x, dy = (pc.y - 26) - c.y, d = Math.hypot(dx, dy) || 1;
    const spd = 78;
    this.vx += ((dx / d) * spd - this.vx) * Math.min(1, dt * 2.2);
    this.vy += ((dy / d) * spd - this.vy) * Math.min(1, dt * 2.2);
    this.x += this.vx * dt; this.y += this.vy * dt + Math.sin(this.t * 7) * 0.4;
    this.facing = Math.sign(dx) || 1;
    // keep inside the arena floor
    const fl = game.level.arena ? game.level.arena.floorY : Infinity;
    if (this.y + this.h > fl - 6) this.y = fl - 6 - this.h;
    this.commonUpdate(dt, game);
  }
  die(game) {
    if (this.noDrop) { this.xp = 0; }
    super.die(game);
  }
  draw(ctx, time) {
    const cx = this.x + this.w / 2, cy = this.y + this.h / 2;
    const k = this.spawnT > 0 ? 1 - this.spawnT / 0.5 : 1;
    drawGlow(ctx, cx, cy, 16, '#ff6a2b', 0.5 * k);
    ctx.save(); ctx.translate(cx, cy); ctx.scale(k, k); ctx.rotate(Math.sin(time * 3) * 0.15);
    ctx.fillStyle = this.flash > 0 ? '#fff' : '#3b3330'; ctx.fillRect(-9, -6, 18, 12);
    ctx.strokeStyle = '#8a7a6a'; ctx.lineWidth = 1; ctx.strokeRect(-9, -6, 18, 12);
    ctx.fillStyle = '#1c1716'; ctx.fillRect(-6, -3, 12, 6);
    ctx.fillStyle = '#ffb347'; ctx.fillRect(this.facing * 3 - 2, -2, 4, 4);
    // little rotor / chain bits
    ctx.strokeStyle = '#6a5a4a'; ctx.beginPath(); ctx.moveTo(-11, -7); ctx.lineTo(11, -7 + Math.sin(time * 30) * 1.5); ctx.stroke();
    ctx.restore();
  }
}

/** Build an enemy from a level spawn record. */
export function makeEnemy(s) {
  switch (s.type) {
    case 'enforcer': return new RiotShieldEnforcer(s.x, s.y, s.patrol);
    case 'drone': return new HoverDroneSniper(s.x, s.y, s.patrol);
    case 'turret': return new SentryTurret(s.x, s.y, s);
    case 'spider': return new CyberSpider(s.x, s.y, s);
    case 'mech': return s.boss ? new Juggernaut(s.x, s.y, s) : new HeavyMech(s.x, s.y, s);
  }
  throw new Error('unknown enemy ' + s.type);
}

// the souls-like Juggernaut mini-boss (soulsboss.js) drops XP / luck loot through the shared Enemy.die
Juggernaut.finishHook = (b, game) => Enemy.prototype.die.call(b, game);
