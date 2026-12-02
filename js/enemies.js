/**
 * enemies.js — standard enemy archetypes shipped in the slice:
 *   RiotShieldEnforcer — patrols, raises a frontal riot shield that blocks ALL projectiles.
 *                        Only the Laser Sword can break the shield (2 hits). Telegraphed shield-bash.
 *   HoverDroneSniper   — sine-hover patrol; on sight paints a red laser (telegraph) then fires a
 *                        sniper bolt that is a *weak* projectile (sword can deflect it back).
 * (Cyber-Spider and Heavy Mech are specced in ARCHITECTURE.md; the Enemy base makes them drop-in.)
 */
import { PAL, TILE, LUCK } from './config.js';
import { EL, UPGRADES } from './elements.js';
import { Projectile, center, overlap, resolveDamage } from './combat.js';
import { drawGlow } from './fx.js';
import { sfx } from './audio.js';
import { Pickup } from './pickups.js';

export class Enemy {
  constructor(kind, x, y, w, h, hp) {
    Object.assign(this, { kind, x, y, w, h, hp, maxHp: hp, vx: 0, vy: 0, alive: true, facing: -1, flash: 0, burnT: 0, burnTick: 0, burnDmg: 0, stun: 0, t: 0, contact: 3 });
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
    game.fx.explosion(c.x, c.y, 1); game.fx.shake(0.25); sfx.boom();
    // drops scale with the player's LUCK (config.js LUCK): health pellet, rare big capsule, very rare blaster module
    const L = game.player.luck, pl = game.player;
    if (Math.random() < LUCK.pelletBase + L * LUCK.pelletPerPoint) game.pickups.push(new Pickup('pellet', c.x, c.y - 6));
    if (Math.random() < L * LUCK.capsulePerPoint) { game.pickups.push(new Pickup('capsule', c.x + 8, c.y - 6)); game.fx.text(c.x, c.y - 18, 'LUCKY DROP', PAL.volt, 8); }
    const left = Object.keys(UPGRADES).filter((id) => !pl.upgrades.has(id));
    if (left.length && Math.random() < L * LUCK.upgradePerPoint) {
      const id = left[Math.floor(Math.random() * left.length)], k = new Pickup('upgrade', c.x, c.y - 10, { id }); k.key = 'drop-' + id; game.pickups.push(k); game.fx.text(c.x, c.y - 18, 'RARE DROP!', PAL.magenta, 9);
    }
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
    const x = Math.round(this.x), y = Math.round(this.y), f = this.facing, cx = x + this.w / 2;
    const fl = this.flash > 0;
    ctx.save(); ctx.translate(cx, y); ctx.scale(f, 1);
    // body
    ctx.fillStyle = fl ? '#fff' : '#2c3550'; ctx.fillRect(-10, 8, 18, 16);
    ctx.fillStyle = fl ? '#fff' : PAL.slate3; ctx.fillRect(-9, 24, 6, 8); ctx.fillRect(1, 24, 6, 8);
    ctx.fillStyle = fl ? '#fff' : '#1d2338'; ctx.fillRect(-8, -1, 14, 10);
    ctx.fillStyle = PAL.danger; ctx.fillRect(-1, 3, 7, 2); // visor
    ctx.fillStyle = PAL.chromeDark; ctx.fillRect(-10, 8, 18, 2);
    // baton (telegraph glow during windup)
    const wind = this.state === 'windup';
    ctx.save(); ctx.translate(-6, 12); ctx.rotate(wind ? -2.2 : this.state === 'bash' ? 0.6 : -0.4);
    ctx.fillStyle = wind && Math.floor(time * 20) % 2 ? PAL.danger : PAL.volt; ctx.fillRect(0, -2, 16, 3); ctx.restore();
    if (wind) drawGlow(ctx, -10, 0, 14, PAL.danger, 0.8);
    // shield
    if (this.shieldHp > 0) {
      const up = !this.shieldDown;
      ctx.save(); ctx.translate(up ? 11 : 6, up ? 2 : 14); ctx.rotate(up ? 0 : 0.9);
      ctx.fillStyle = 'rgba(25,240,255,0.25)'; ctx.fillRect(-2, -4, 7, 32);
      ctx.strokeStyle = this.shieldHp === 1 ? PAL.danger : PAL.cyan; ctx.lineWidth = 2; ctx.strokeRect(-2, -4, 7, 32);
      ctx.fillStyle = PAL.chrome; ctx.fillRect(0, 6, 3, 10);
      if (this.shieldHp === 1) { ctx.strokeStyle = PAL.white; ctx.beginPath(); ctx.moveTo(-2, 4); ctx.lineTo(3, 12); ctx.lineTo(0, 18); ctx.stroke(); }
      ctx.restore();
    }
    ctx.restore();
    if (wind) { ctx.fillStyle = PAL.danger; ctx.font = 'bold 12px monospace'; ctx.textAlign = 'center'; ctx.fillText('!', cx, y - 6); }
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
    // rotors
    ctx.fillStyle = PAL.chromeDark; const rw = 6 + Math.abs(Math.sin(time * 50)) * 6;
    ctx.fillRect(cx - 10 - rw / 2, y - 2, rw, 2); ctx.fillRect(cx + 10 - rw / 2, y - 2, rw, 2);
    ctx.fillStyle = fl ? '#fff' : '#2a3149'; ctx.fillRect(x, y + 1, this.w, this.h - 4);
    ctx.fillStyle = fl ? '#fff' : PAL.chrome; ctx.fillRect(x + 2, y, this.w - 4, 2);
    ctx.fillStyle = PAL.magenta; ctx.fillRect(x + 3, y + this.h - 4, this.w - 6, 2);
    ctx.fillStyle = this.state === 'aim' ? PAL.danger : PAL.cyan;
    ctx.beginPath(); ctx.arc(cx + this.facing * 4, cy, 3, 0, Math.PI * 2); ctx.fill();
    drawGlow(ctx, cx, y + this.h, 8, PAL.magenta, 0.4);
  }
}
