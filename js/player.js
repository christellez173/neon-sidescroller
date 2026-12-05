/**
 * player.js — protagonist "VANT-X": movement state machine + combat layer.
 *
 * Two parallel state machines (see docs/ARCHITECTURE.md):
 *  MOVE:   IDLE | RUN | JUMP | FALL | DASH | AIR_DASH | WALL_SLIDE | WALL_JUMP | HURT | DEAD
 *  ACTION: NONE | SHOOT | CHARGING | SLASH_1 | SLASH_2 | SLASH_3 | AIR_SLASH
 * Movement owns velocity; the action layer may scale it (ground slashes root you) but never
 * changes the move state, so you can dash-slash, wall-slide-shoot, charge while running, etc.
 */
import { PHYS, PLAYER, BLASTER, SWORD, FEEL, PAL, STAMINA, DODGE, LUCK } from './config.js';
import { classById } from './classes.js';
import { leveledStats, levelOf } from './leveling.js';
import { EL, WEAPONS } from './elements.js';
import { Projectile, center, overlap } from './combat.js';
import { drawGlow } from './fx.js';
import { drawCharge, drawMuzzle } from './beamvfx.js';
import { sfx } from './audio.js';
import { spriteReady, pickFrame, drawFrame, sel } from './sprites.js';

export const S = {
  IDLE: 'IDLE', RUN: 'RUN', JUMP: 'JUMP', FALL: 'FALL', DASH: 'DASH', AIR_DASH: 'AIR_DASH',
  WALL_SLIDE: 'WALL_SLIDE', WALL_JUMP: 'WALL_JUMP', HURT: 'HURT', DEAD: 'DEAD',
};
export const A = { NONE: 'NONE', SHOOT: 'SHOOT', CHARGING: 'CHARGING', SLASH_1: 'SLASH_1', SLASH_2: 'SLASH_2', SLASH_3: 'SLASH_3', AIR_SLASH: 'AIR_SLASH' };

export class Player {
  constructor(x, y, save) {
    this.kind = 'player';
    this.w = PLAYER.w; this.h = PLAYER.h;
    this.prog = levelOf(save, classById(save.classId).id);
    this.setClass(save.classId);
    this.unlocked = save.unlocked.slice();
    this.upgrades = new Set();
    this.energy = {}; for (const w of WEAPONS) this.energy[w.id] = w.energy;
    this.weaponIdx = 0;
    this.save = save;
    this.respawn(x, y);
  }
  /** Apply a class from the roster (js/classes.js). Called on construction; stats are read live from this.st. */
  setClass(id) { this.cls = classById(id); this.applyLevel(); sel.id = this.cls.sprite; }
  /** Recompute stats from the class + current level (js/leveling.js). Live code reads this.st. */
  applyLevel() { this.st = leveledStats(this.cls, this.prog ? this.prog.lv : 1); this.maxHp = this.st.maxHp; }
  get level() { return this.prog ? this.prog.lv : 1; }
  get luck() { return this.st.luck; }
  respawn(x, y) {
    this.x = x; this.y = y; this.vx = 0; this.vy = 0; this.facing = 1;
    this.state = S.FALL; this.stateTime = 0; this.action = A.NONE; this.actionTime = 0;
    this.onGround = false; this.coyote = 0; this.wallCoyote = 0; this.lastWallDir = 0;
    this.airDashes = this.st.airDashes; this.dashT = 0; this.dashDir = 1; this.dashCarry = false; this.jumpCut = false;
    this.wallDir = 0; this.wallLock = 0; this.hp = this.maxHp; this.hpTrail = this.hp; this.trailDelay = 0;
    this.stamina = this.st.stamina; this.staminaDelay = 0; this.exhausted = false; this.dashCd = 0; this.lastStandUsed = false; this.noStamT = 0; this.touch = false;
    this.iframes = 0; this.hurtT = 0;
    this.charge = 0; this.charging = false; this.cool = 0; this.shootPose = 0;
    this.combo = 0; this.slashT = 0; this.slashHit = new Set(); this.comboGrace = 0;
    this.lockTarget = null; this.alive = true; this.rideMovers = true; this.rider = null; this.deadT = 0; this.trailT = 0; this.animT = 0;
    // sprite-animation helpers (visual only)
    this.airT = 0; this.landT = 0; this.runEndT = 0; this.airSeg = 0; this.lastAirAt = -9; this.blockT = 0; this.heavyT = 0; this.flashT = 0; this.flashMax = false; this.dustT = 0;
    for (const w of WEAPONS) this.energy[w.id] = w.energy;
  }
  get weapon() { return WEAPONS.find((w) => w.id === this.unlocked[this.weaponIdx % this.unlocked.length]) || WEAPONS[0]; }
  setState(s) { if (this.state !== s) { this.state = s; this.stateTime = 0; } }
  cycleWeapon(d = 1) { this.weaponIdx = (this.weaponIdx + d + this.unlocked.length) % this.unlocked.length; this.charge = 0; this.charging = false; sfx.chargeHumStop(); }
  selectWeapon(id) { const i = this.unlocked.indexOf(id); if (i >= 0) { this.weaponIdx = i; this.charge = 0; this.charging = false; sfx.chargeHumStop(); } }
  chargeTimes() {
    const k = (this.upgrades.has('overcharge') ? 0.65 : 1) * this.st.chargeTime;
    return { start: BLASTER.chargeStart, mid: BLASTER.midCharge * k, max: BLASTER.maxCharge * k };
  }
  chargeTier() { const c = this.chargeTimes(); return this.charge >= c.max ? 2 : this.charge >= c.mid ? 1 : 0; }

  // =========================================================== update
  update(dt, input, game) {
    this.animT += dt;
    this.stateTime += dt;
    if (this.state === S.DEAD) { this.deadT += dt; return; }
    const lvl = game.level;
    const locked = game.inputLocked;
    const mx = locked ? 0 : input.moveX;
    this.iframes = Math.max(0, this.iframes - dt);
    this.cool = Math.max(0, this.cool - dt);
    this.shootPose = Math.max(0, this.shootPose - dt);
    this.wallLock = Math.max(0, this.wallLock - dt);
    this.landT = Math.max(0, this.landT - dt); this.runEndT = Math.max(0, this.runEndT - dt); this.blockT = Math.max(0, this.blockT - dt);
    this.heavyT = Math.max(0, this.heavyT - dt); this.flashT = Math.max(0, this.flashT - dt);
    const prevState = this.state;
    this.touch = !!input.touchVisible; this.dashCd = Math.max(0, this.dashCd - dt); this.noStamT = Math.max(0, this.noStamT - dt);
    // stamina regen (only melee + dashes spend it; shooting is free)
    this.staminaDelay = Math.max(0, this.staminaDelay - dt);
    if (this.staminaDelay <= 0) this.stamina = Math.min(this.st.stamina, this.stamina + this.st.staminaRegen * dt);
    if (this.exhausted && this.stamina >= this.st.stamina * STAMINA.exhaustedUntil) this.exhausted = false;
    // Dark-Souls style HP trail: the pale bar lingers, then drains down to the real value
    if (this.hpTrail > this.hp) { this.trailDelay -= dt; if (this.trailDelay <= 0) this.hpTrail = Math.max(this.hp, this.hpTrail - 14 * dt); } else this.hpTrail = this.hp;

    // ---------------------------------------------------------- HURT (no control)
    if (this.state === S.HURT) {
      this.hurtT -= dt;
      this.vy = Math.min(this.vy + PHYS.gravity * dt, PHYS.maxFall);
      this.vx *= 0.9;
      lvl.moveBody(this, dt);
      if (this.hurtT <= 0) this.setState(this.onGround ? S.IDLE : S.FALL);
      this._hazards(game);
      return;
    }

    const slashing = this.action.startsWith('SLASH');
    if (!locked && mx !== 0 && !slashing && this.wallLock <= 0 && this.state !== S.DASH && this.state !== S.AIR_DASH) this.facing = Math.sign(mx);

    // ---------------------------------------------------------- DASH start (buffered)
    if (!locked && this.dashCd <= 0 && input.buffered('dash', PHYS.dashBuffer) && this.state !== S.DASH && this.state !== S.AIR_DASH && this.canSpend(game)) {
      const dir = mx !== 0 ? Math.sign(mx) : this.facing;
      if (this.onGround) {
        input.consume('dash'); this.spend(STAMINA.dash); this.dashDir = dir; this.facing = dir; this.dashT = PHYS.dashTime * this.st.dashTime; this.setState(S.DASH); sfx.dash();
        game.fx.sparks(this.x + this.w / 2 - dir * 8, this.y + this.h, -dir, PAL.chrome, 4);
      } else if (this.airDashes > 0 && this.state !== S.WALL_SLIDE) {
        input.consume('dash'); this.spend(STAMINA.dash); this.airDashes--; this.dashDir = dir; this.facing = dir; this.dashT = PHYS.dashTime * this.st.dashTime * 0.9; this.vy = 0; this.setState(S.AIR_DASH); sfx.dash();
      }
    }

    // ---------------------------------------------------------- JUMP (buffer + coyote + wall)
    if (!locked && input.buffered('jump', PHYS.jumpBuffer)) {
      const wallSide = lvl.wallContact(this, 1) ? 1 : lvl.wallContact(this, -1) ? -1 : 0;
      if (this.onGround || this.coyote > 0) {
        input.consume('jump');
        const fromDash = this.state === S.DASH || input.held.dash;
        this.vy = -PHYS.jumpVel * this.st.jumpVel; this.coyote = 0; this.jumpCut = false; this.dashCarry = fromDash;
        if (this.state === S.DASH) this.dashT = 0;
        this.onGround = false; this.setState(S.JUMP); sfx.jump();
      } else if ((wallSide || this.wallCoyote > 0) && this.state !== S.AIR_DASH) {
        input.consume('jump');
        const wd = wallSide || this.lastWallDir;
        this.dashCarry = input.held.dash;                 // dash-wall-kick = longer kick (X7 style)
        this.vx = -wd * (this.dashCarry ? PHYS.dashJumpSpeed : PHYS.wallJumpVx);
        this.vy = -PHYS.wallJumpVy; this.wallLock = PHYS.wallJumpLock; this.facing = -wd; this.jumpCut = false; this.wallCoyote = 0;
        this.airDashes = this.st.airDashes;
        this.setState(S.WALL_JUMP); sfx.jump();
        game.fx.sparks(this.x + (wd > 0 ? this.w : 0), this.y + this.h / 2, -wd, PAL.cyan, 5);
      }
    }

    // ---------------------------------------------------------- variable jump height
    if ((this.state === S.JUMP || this.state === S.WALL_JUMP) && !input.held.jump && this.vy < 0 && !this.jumpCut) {
      this.vy *= PHYS.jumpCutMul; this.jumpCut = true;
    }

    // ---------------------------------------------------------- horizontal velocity
    if (this.state === S.DASH || this.state === S.AIR_DASH) {
      this.dashT -= dt;
      this.vx = this.dashDir * PHYS.dashSpeed * this.st.dashSpeed;
      if (this.state === S.AIR_DASH) this.vy = 0;
      // afterimage trail
      this.trailT -= dt;
      if (this.trailT <= 0) { this.trailT = 0.035; game.fx.afterimage(this.pose(this.stateTime * 7 % 2 < 1 ? PAL.cyan : PAL.magenta)); }
      if (this.dashT <= 0 || (this.state === S.DASH && !this.onGround)) {
        this.dashCd = this.st.dashCooldown;
        this.dashCarry = this.state === S.DASH && !this.onGround;   // ran off a ledge mid-dash keeps speed
        this.setState(this.onGround ? (mx ? S.RUN : S.IDLE) : S.FALL);
      }
    } else if (this.wallLock > 0) {
      // keep wall-kick velocity
    } else {
      const top = (this.dashCarry ? PHYS.dashJumpSpeed : PHYS.runSpeed) * this.st.runSpeed;
      const target = mx * top * (slashing && this.onGround ? 0.25 : 1);
      const acc = this.onGround ? (mx ? PHYS.accelGround : PHYS.friction) : PHYS.accelAir;
      if (this.vx < target) this.vx = Math.min(target, this.vx + acc * dt); else this.vx = Math.max(target, this.vx - acc * dt);
      if (this.dashCarry && this.onGround) this.dashCarry = false;
    }

    // ---------------------------------------------------------- gravity / wall slide
    if (this.state !== S.AIR_DASH) {
      this.vy += PHYS.gravity * dt;
      if (this.state === S.WALL_SLIDE) this.vy = Math.min(this.vy, PHYS.wallSlideSpeed);
      this.vy = Math.min(this.vy, PHYS.maxFall);
    }
    if (this.dashCarry && this.state !== S.DASH && this.state !== S.AIR_DASH && this.vy < 0 && this.trailT <= 0) {
      this.trailT = 0.06; game.fx.afterimage(this.pose(PAL.cyan));
    } else this.trailT -= dt;

    const wasGround = this.onGround;
    lvl.moveBody(this, dt);

    // ---------------------------------------------------------- post-move: ground / wall context
    if (this.onGround) {
      this.coyote = PHYS.coyote; this.airDashes = this.st.airDashes;
      if (!wasGround) { if (this.airT > 0.12) this.landT = 0.09; this.lastAirAt = -9; game.fx.burst(this.x + this.w / 2, this.y + this.h, PAL.chromeDark, 4, 60, 0.2, 2, 0, false); this.dashCarry = false; }
      this.airT = 0;
    } else { this.coyote = Math.max(0, this.coyote - dt); this.airT += dt; }

    const pushing = mx !== 0 ? Math.sign(mx) : 0;
    this.wallDir = pushing && lvl.wallContact(this, pushing) ? pushing : 0;
    if (this.wallDir) { this.lastWallDir = this.wallDir; this.wallCoyote = PHYS.wallCoyote; } else this.wallCoyote = Math.max(0, this.wallCoyote - dt);

    if (this.state !== S.DASH && this.state !== S.AIR_DASH) {
      if (this.onGround) this.setState(Math.abs(this.vx) > 8 ? S.RUN : S.IDLE);
      else if (this.wallDir && this.vy > 0 && this.wallLock <= 0) {
        if (this.state !== S.WALL_SLIDE) { this.dashCarry = false; this.airDashes = this.st.airDashes; }
        this.setState(S.WALL_SLIDE); this.facing = -this.wallDir;
        this.dustT -= dt;
        if (this.dustT <= 0) {   // wall-slide dust: grit kicked up along the wall + a spark now and then
          this.dustT = 0.03; const wx = this.x + (this.wallDir > 0 ? this.w : 0);
          game.fx.spawn(wx, this.y + 10 + Math.random() * 14, -this.wallDir * (10 + Math.random() * 25), -20 - Math.random() * 25, 0.35, Math.random() < 0.5 ? PAL.chrome : PAL.chromeDark, 3);
          if (Math.random() < 0.25) game.fx.spawn(wx, this.y + 14, -this.wallDir * 30, 10, 0.18, PAL.cyan, 2, 0, true);
        }
      } else if (this.vy < 0) { if (this.state !== S.WALL_JUMP) this.setState(S.JUMP); }
      else this.setState(S.FALL);
    }

    if (this.state === S.IDLE && (prevState === S.RUN || prevState === S.DASH) && this.onGround) this.runEndT = 0.2;
    if (this.state !== S.IDLE) this.runEndT = 0;

    // ---------------------------------------------------------- combat layer
    if (!locked) { this._sword(dt, input, game); this._shoot(dt, input, game); }
    this._hazards(game);
  }

  get canCharge() { return !!(this.save && this.save.chargeShot); }
  /** Spikes: heavy hit (~50% of base max HP), strong knockback up and away, ignores perfect-dodge / lucky-dodge, short i-frames. */
  spikeHit(game) {
    const lvl = game.level, ty = Math.floor((this.y + this.h - 1) / 24), tx = Math.floor((this.x + this.w / 2) / 24);
    const slag = lvl.get(tx, ty) === 7 || lvl.get(tx, ty + 1) === 7;
    // spikes 50 % of base max HP; the Furnace Hall slag pit 25 % (FURNACE.pit.dmg) — it is a ring-out risk next to boss knockback
    this.hazardHit(game, slag ? 0.25 : 0.5, slag ? 'SLAG!' : 'SPIKES!', 0, slag ? '#ff8a1a' : '#ff3050');
  }
  /**
   * Environmental hazard hit (spikes, slag pit, Furnace Hall vents / pour / geysers): frac x BASE max HP x dmgTaken
   * (so it scales like spikes), respects i-frames, ignores perfect/lucky dodge, knocks you clear. dir 0 = away from the hazard tiles.
   */
  hazardHit(game, frac, label, dir = 0, color = '#ff3050') {
    if (this.iframes > 0 || this.state === S.DEAD || !this.alive) return false;
    const c = center(this);
    const dmg = Math.max(1, Math.round(PLAYER.maxHp * frac * this.st.dmgTaken));
    this.hp -= dmg; this.iframes = 0.9; this.hurtT = PLAYER.hurtTime; this.trailDelay = 0.7;
    if (!dir) {
      // knock up and toward the nearest hazard-free side of the spike / slag patch (so you get thrown clear, not deeper in)
      const lvl = game.level, T = 24, pcx = this.x + this.w / 2, hz = (t) => t === 2 || t === 7;
      const ty = Math.floor((this.y + this.h - 1) / T), tcx = Math.floor(pcx / T);
      let l = tcx, r = tcx;
      if (hz(lvl.get(tcx, ty))) { while (hz(lvl.get(l - 1, ty))) l--; while (hz(lvl.get(r + 1, ty))) r++; }
      const dl = pcx - l * T, dr = (r + 1) * T - pcx;
      dir = Math.abs(dl - dr) < 2 ? -this.facing : (dl < dr ? -1 : 1);
    }
    this.vx = dir * 260; this.vy = -PHYS.jumpVel * (frac >= 0.5 || label === 'SLAG!' ? 0.95 : 0.7);
    this.action = A.NONE; this.charging = false; this.charge = 0; sfx.chargeHumStop();
    this.setState(S.HURT); this.dashCarry = false;
    game.fx.stop(0.1); game.fx.shake(frac >= 0.25 ? 0.6 : 0.4); game.fx.screenFlash(color, 0.35); game.fx.haptic(40);
    game.fx.text(c.x, this.y - 12, label + ' -' + dmg, color, 11, 0.9);
    game.fx.burst(c.x, this.y + this.h, color, 14, 200, 0.4, 2);
    sfx.spike(); sfx.hurt();
    if (this.hp <= 0) this.die(game, false);
    return true;
  }

  _hazards(game) {
    const lvl = game.level;
    if (this.y > lvl.pxH + 20) { this.die(game, true); return; }
    if (lvl.touchesSpike(this.x + 2, this.y, this.w - 4, this.h)) {
      if (this.iframes <= 0) this.spikeHit(game);
    }
  }

  // ---------------------------------------------------------- sword
  _sword(dt, input, game) {
    this.comboGrace = Math.max(0, this.comboGrace - dt);
    const slashing = this.action.startsWith('SLASH') || this.action === A.AIR_SLASH;
    if (slashing) {
      this.slashT += dt * this.st.saberSpeed;      // class swing speed scales animation + hit windows together
      const def = this.action === A.AIR_SLASH ? SWORD.air : this.comboDef(this.combo);
      const [a0, a1] = def.active;
      const dw = this.st.deflectWindow || 0;
      if (this.slashT >= a0 - dw && this.slashT <= a1 + dw) this._deflect(game);
      if (this.slashT >= a0 && this.slashT <= a1) this._swordHits(def, game);
      if (this.action !== A.AIR_SLASH && this.combo === this.comboMax && this.slashT < 0.1 && this.onGround) this.vx = this.facing * def.lunge;
      // chain: a press during the last 50% of a slash queues the next hit
      const canChain = this.action !== A.AIR_SLASH && this.combo < this.comboMax && this.slashT > def.time * 0.5;
      if (canChain && input.buffered('sword', PHYS.swordBuffer) && this.onGround && this.canSpend(game)) { input.consume('sword'); this._startSlash(this.combo + 1); return; }
      if (this.slashT >= def.time) {
        if (this.action === A.AIR_SLASH && !this.onGround && input.buffered('sword', PHYS.swordBuffer) && this.canSpend(game)) { input.consume('sword'); this._startAir(); return; }
        this.action = A.NONE; this.comboGrace = this.combo < this.comboMax ? SWORD.comboWindow : 0;
      }
      return;
    }
    if (input.buffered('sword', PHYS.swordBuffer) && this.canSpend(game)) {
      input.consume('sword'); this.charging = false; this.charge = 0;
      if (this.onGround) this._startSlash(this.comboGrace > 0 && this.combo < this.comboMax ? this.combo + 1 : 1);
      else this._startAir();
    }
  }
  get comboMax() { return this.st.comboMax || 3; }
  /** Hit data for chain step n; a shortened chain ends on the heavy finisher. */
  comboDef(n) { return SWORD.combo[(n >= this.comboMax ? 3 : n) - 1]; }
  _startSlash(n) { this.spend(STAMINA.attack); this.combo = n; this.action = A['SLASH_' + n]; this.slashT = 0; this.slashHit.clear(); sfx.slash(); }
  _startAir() { this.spend(STAMINA.attack); this.airSeg = this.animT - this.lastAirAt < 0.6 ? (this.airSeg + 1) % 3 : 0; this.lastAirAt = this.animT; this.combo = 0; this.action = A.AIR_SLASH; this.slashT = 0; this.slashHit.clear(); sfx.slash(); }
  swordBox() {
    if (this.action === A.AIR_SLASH) { const r = SWORD.air.radius * (0.7 + 0.3 * this.st.reach), c = center(this); return { x: c.x - r, y: c.y - r, w: r * 2, h: r * 2 }; }
    const d = this.comboDef(this.combo); const yc = this.y + this.h / 2, reach = d.reach * this.st.reach;
    return { x: this.facing > 0 ? this.x + this.w - 4 : this.x + 4 - reach, y: yc - d.h / 2 - 2, w: reach, h: d.h };
  }
  /** Deflect weak enemy projectiles with the (class-padded) saber box. Runs over a class-widened window. */
  _deflect(game) {
    const sb = this.swordBox(), pad = this.st.deflectPad || 0, box = { x: sb.x - pad, y: sb.y - pad, w: sb.w + pad * 2, h: sb.h + pad * 2 };
    for (const p of game.projectiles) {
      if (p.team !== 'enemy' || !p.weak || !p.alive || !overlap(box, p.box)) continue;
      const sp = Math.hypot(p.vx, p.vy) * 1.3;
      const tgt = game.boss && game.boss.alive ? center(game.boss) : null;
      let dx = this.facing, dy = -0.15;
      if (tgt) { dx = tgt.x - p.x; dy = tgt.y - p.y; const m = Math.hypot(dx, dy); dx /= m; dy /= m; if (Math.sign(dx) !== this.facing) { dx = this.facing; dy = -0.15; } }
      p.vx = dx * sp; p.vy = dy * sp; p.team = 'player'; p.deflected = true; p.dmg = Math.max(p.dmg, 8); p.element = EL.NEUTRAL; p.life = 1.2; p.grav = 0;
      game.fx.sparks(p.x, p.y, this.facing, PAL.ok, 8); game.fx.text(p.x, p.y - 8, 'DEFLECT', PAL.ok, 8);
      this.blockT = 0.2; game.fx.stop(FEEL.hitstop.deflect); sfx.clank();
    }
  }
  _swordHits(def, game) {
    const box = this.swordBox();
    for (const t of game.hittables()) {
      if (!t.alive || this.slashHit.has(t) || !overlap(box, t)) continue;
      this.slashHit.add(t);
      const fin = this.action === A.SLASH_3;
      const roll = this.rollDamage(def.dmg * this.st.saberDmg, game, center(t));
      const res = t.takeHit({ dmg: roll, element: EL.SLASH, dir: this.facing, source: this, isSword: true }, game);
      if (res !== 'immune') {
        game.fx.stop(fin ? FEEL.hitstop.finisher : FEEL.hitstop.swordHit);
        game.fx.shake(fin ? FEEL.shake.finisher : FEEL.shake.swordHit);
        const c = center(t); game.fx.sparks(c.x, c.y, this.facing, PAL.ok, 10);
      }
    }
  }

  // ---------------------------------------------------------- blaster & special weapons
  _shoot(dt, input, game) {
    if (this.action.startsWith('SLASH') || this.action === A.AIR_SLASH) return;
    const w = this.weapon;
    if (w.id !== 'blaster') {
      if (input.pressed.shoot && this.cool <= 0) {
        if (this.energy[w.id] >= w.cost) { this.energy[w.id] -= w.cost; this._fireSpecial(w, game); }
        else game.fx.text(this.x + this.w / 2, this.y - 6, 'NO ENERGY', PAL.danger, 8);
      }
      return;
    }
    if (input.pressed.shoot) { this._fireSmall(game); this.charging = true; this.charge = 0; }
    if (this.charging && input.held.shoot && this.canCharge) {
      const before = this.chargeTier();
      this.charge += dt;
      const after = this.chargeTier();
      if (after > before) { sfx.charge(); game.fx.ring(this.x + this.w / 2, this.y + this.h / 2, after === 2 ? PAL.magenta : PAL.cyan, 26); game.fx.screenFlash(after === 2 ? PAL.white : PAL.cyan, after === 2 ? 0.28 : 0.16); }
      this.action = this.charge > this.chargeTimes().start ? A.CHARGING : A.NONE;
      if (this.action === A.CHARGING) {
        const ct = this.chargeTimes();
        sfx.chargeHum(Math.min(1, this.charge / ct.max));
        this._spiral = (this._spiral || 0) + dt;
        if (this._spiral > 0.045) {
          this._spiral = 0;
          const m = this.muzzle(), a = this.charge * 16 + Math.random(), R = 18 + after * 8;
          const col = after >= 2 ? PAL.white : after === 1 ? PAL.magenta : PAL.cyan;
          game.fx.spawn(m.x + Math.cos(a) * R, m.y + Math.sin(a) * R, -Math.cos(a) * R * 3.2, -Math.sin(a) * R * 3.2, 0.28, col, 2, 0, true);
        }
      }
    }
    if (this.charging && input.released.shoot) {
      const tier = this.chargeTier();
      sfx.chargeHumStop();
      if (tier === 2) this._fireCharged(2, game); else if (tier === 1) this._fireCharged(1, game);
      this.charging = false; this.charge = 0; this.action = A.NONE;
    }
    if (!input.held.shoot && !input.released.shoot) {
      if (this.charging) sfx.chargeHumStop();
      this.charging = false; this.charge = 0; if (this.action === A.CHARGING) this.action = A.NONE;
    }
  }
  muzzle() { const mz = this.cls.muzzle; return spriteReady(this.cls.sprite) ? { x: this.x + this.w / 2 + this.facing * mz.x, y: this.y + this.h - mz.y } : { x: this.x + this.w / 2 + this.facing * 14, y: this.y + 13 }; }
  aimDir() {
    // Auto-lock: bend the shot toward the locked target (within the cone), else straight ahead.
    if (this.lockTarget && this.lockTarget.alive) {
      const m = this.muzzle(), c = center(this.lockTarget); const dx = c.x - m.x, dy = c.y - m.y; const d = Math.hypot(dx, dy);
      if (d > 1 && Math.sign(dx) === this.facing) return { x: dx / d, y: dy / d };
    }
    return { x: this.facing, y: 0 };
  }
  _fireSmall(game) {
    const rapid = this.upgrades.has('rapid');
    const max = rapid ? 5 : BLASTER.maxShots;
    const mine = game.projectiles.filter((p) => p.team === 'player' && p.kind === 'small' && !p.deflected).length;
    if (this.cool > 0 || mine >= max) return;
    this.cool = rapid ? 0.08 : BLASTER.cooldown; this.shootPose = 0.2;
    const m = this.muzzle(), d = this.aimDir(), pierce = this.upgrades.has('pierce');
    const angles = this.upgrades.has('spread') ? [-0.2, 0, 0.2] : [0];
    const base = Math.atan2(d.y, d.x);
    for (const da of angles) {
      const a = base + da;
      game.projectiles.push(new Projectile({ x: m.x, y: m.y, vx: Math.cos(a) * BLASTER.shotSpeed * (pierce ? 1.25 : 1), vy: Math.sin(a) * BLASTER.shotSpeed, r: 3, dmg: this.rollDamage(BLASTER.dmg.small * this.st.blasterDmg, game, m), kind: 'small', pierce, color: pierce ? PAL.chrome : PAL.cyan, life: 0.9 }));
    }
    this.flashT = 0.07; this.flashMax = false;
    game.fx.spawn(m.x, m.y, 0, 0, 0.06, PAL.white, 6); sfx.shot();
  }
  _fireCharged(tier, game) {
    const m = this.muzzle(), d = this.aimDir(); this.shootPose = 0.32;
    const flick = !!this.cls.fists;
    if (tier === 1) {
      const pr = new Projectile({ x: m.x, y: m.y, vx: d.x * 400, vy: d.y * 400, r: 7, dmg: this.rollDamage(BLASTER.dmg.mid * this.st.blasterDmg, game, m), kind: 'mid', pierce: this.upgrades.has('pierce'), life: 1.1 });
      pr.flick = flick; pr.trail = []; game.projectiles.push(pr);
      this.flashT = 0.12; this.flashMax = false; sfx.mid(); game.fx.shake(0.08);
    } else {
      const oc = this.upgrades.has('overcharge');
      const pr = new Projectile({ x: m.x, y: m.y, vx: d.x * 460, vy: d.y * 460, r: oc ? 14 : 11, dmg: this.rollDamage(BLASTER.dmg.max * (oc ? 1.5 : 1) * this.st.blasterDmg, game, m), kind: 'max', pierce: true, isBeam: true, life: 1.3 });
      pr.flick = flick; pr.trail = []; pr._w0 = Math.random() * 8; game.projectiles.push(pr);
      this.flashT = 0.18; this.flashMax = true;  // recoil is the shootmax pose, not the saber heavy slash
      sfx.beam();
      game.fx.stop(FEEL.hitstop.beamFire);
      game.fx.shake(FEEL.shake.beamFire);
      game.fx.kick(d.x * FEEL.kick.beamFire, d.y * FEEL.kick.beamFire);
      game.fx.haptic(22);
      this.vx -= this.facing * 60;
      game.fx.burst(m.x, m.y, PAL.magenta, 10, 120, 0.25, 3);
      game.fx.ring(m.x, m.y, PAL.white, 28); game.fx.ring(m.x, m.y, PAL.magenta, 18);
      game.fx.screenFlash(PAL.white, 0.16);
    }
  }
  _fireSpecial(w, game) {
    const m = this.muzzle(); this.shootPose = 0.25; this.cool = 0.3;
    if (w.id === 'plasma') {
      // Plasma Launcher: arcing thermal orb, applies burn DoT, melts armored barriers.
      const d = this.aimDir();
      game.projectiles.push(new Projectile({ x: m.x, y: m.y, vx: d.x * 300, vy: d.y * 300 - 90, grav: 380, r: 6, dmg: 10, element: EL.THERMAL, kind: 'plasma', burn: 3, melts: true, life: 1.6, color: PAL.hot }));
      sfx.mid();
    } else if (w.id === 'arc') {
      // Arc-Lightning Whip: mid-range crackling bolt (EMP) that chains to up to 3 nearby enemies on hit (see GameScene._arcChain).
      const d = this.aimDir();
      const pr = new Projectile({ x: m.x, y: m.y, vx: d.x * 430, vy: d.y * 430, r: 9, dmg: this.rollDamage(7 * this.st.blasterDmg, game, m), element: EL.EMP, kind: 'arc', life: 0.62, color: '#ffe14a' });
      game.projectiles.push(pr);
      this.flashT = 0.1;
      game.fx.burst(m.x, m.y, '#ffe14a', 6, 140, 0.2, 2);
      sfx.beam && sfx.beam();
    } else {
      game.fx.text(this.x, this.y - 8, 'LOCKED IN SLICE', PAL.chromeDark, 8);
    }
  }

  // ---------------------------------------------------------- stamina + luck helpers
  canSpend(game) {
    if (this.stamina > 0 && !this.exhausted) return true;
    if (this.noStamT <= 0) { this.noStamT = 0.6; game.fx.text(this.x + this.w / 2, this.y - 10, 'NO STAMINA', PAL.danger, 8); }
    return false;
  }
  spend(cost) {
    this.stamina = Math.max(0, this.stamina - cost * this.st.staminaCost); this.staminaDelay = STAMINA.regenDelay;
    if (this.stamina <= 0) this.exhausted = true;
  }
  /** LUCK: roll a crit on outgoing damage. Returns the final (integer) damage. */
  rollDamage(base, game, at) {
    let d = Math.max(1, Math.round(base));
    if (Math.random() < this.luck * LUCK.critChance) {
      d = Math.max(2, Math.round(base * (LUCK.critBase + this.luck * LUCK.critPerPoint)));
      game.fx.text(at.x, at.y - 14, 'CRIT!', PAL.volt, 9); game.fx.burst(at.x, at.y, PAL.volt, 6, 120, 0.3, 2);
    }
    return d;
  }

  // ---------------------------------------------------------- damage
  hurt(dmg, dir, game, opts) {
    if (this.iframes > 0 || this.state === S.DEAD || game.inputLocked) return;
    const c = center(this);
    // PERFECT DODGE: a dash started just before the hit lands negates it (chance scales with luck)
    const dashing = this.state === S.DASH || this.state === S.AIR_DASH;
    if (!(opts && opts.noPerfect) && dashing && this.stateTime <= DODGE.window + (this.touch ? DODGE.touchBonus : 0)
        && Math.random() < Math.min(0.95, DODGE.baseChance + this.luck * DODGE.luckChance)) {
      this.iframes = Math.max(this.iframes, DODGE.iframes); this.stamina = Math.min(this.st.stamina, this.stamina + DODGE.staminaRefund);
      game.fx.slow(DODGE.slowMo, DODGE.slowTime); game.fx.screenFlash(PAL.cyan, 0.35); game.fx.ring(c.x, c.y, PAL.cyan, 34); game.fx.ring(c.x, c.y, PAL.white, 22);
      game.fx.text(c.x, this.y - 14, 'PERFECT!', PAL.cyan, 12, 1.1); sfx.charge(); game.fx.haptic(15);
      return;
    }
    // LUCKY DODGE: any hit has a small luck-scaled chance to just miss
    if (Math.random() < this.luck * LUCK.dodgeChance) {
      this.iframes = Math.max(this.iframes, 0.4); game.fx.text(c.x, this.y - 14, 'LUCKY DODGE', PAL.volt, 9, 1); game.fx.ring(c.x, c.y, PAL.volt, 26); sfx.pickup(); return;
    }
    dmg = Math.max(1, Math.round(dmg * this.st.dmgTaken));
    // LAST STAND: luck-scaled chance to survive a killing blow at 1 HP (once per life)
    if (this.hp - dmg <= 0 && this.hp > 1 && !this.lastStandUsed && Math.random() < this.luck * LUCK.lastStand) {
      this.lastStandUsed = true; dmg = this.hp - 1; game.fx.text(c.x, this.y - 22, 'LAST STAND!', PAL.fire, 10, 1.4); game.fx.screenFlash(PAL.fire, 0.4);
    }
    this.hp -= dmg; this.iframes = PLAYER.iframes * this.st.iframes; this.hurtT = PLAYER.hurtTime; this.trailDelay = 0.7;
    const kb = Math.max(0.2, 1 - this.st.knockResist);
    this.vx = dir * PLAYER.knockX * kb; this.vy = -PLAYER.knockY * 0.6 * (0.5 + 0.5 * kb); this.action = A.NONE; this.charging = false; this.charge = 0; sfx.chargeHumStop();
    this.setState(S.HURT); this.dashCarry = false;
    game.fx.stop(FEEL.hitstop.playerHurt); game.fx.shake(FEEL.shake.playerHurt); game.fx.haptic(25); sfx.hurt();
    game.fx.burst(this.x + this.w / 2, this.y + this.h / 2, PAL.white, 8, 120, 0.3, 2);
    if (this.hp <= 0) this.die(game, false);
  }
  die(game, pit) {
    if (this.state === S.DEAD) return;
    this.hp = 0; this.setState(S.DEAD); this.deadT = 0; this.alive = false; this.vx = this.vy = 0; this.action = A.NONE;
    const c = center(this);
    game.fx.stop(0.15); game.fx.shake(0.6); game.fx.haptic(80); sfx.boom();
    for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; game.fx.spawn(c.x, Math.min(c.y, game.level.pxH - 20), Math.cos(a) * 140, Math.sin(a) * 140, 1.4, i % 2 ? PAL.cyan : PAL.magenta, 6, 0, true); }
    game.onPlayerDeath();
  }

  // ---------------------------------------------------------- render
  pose(tint = null) {
    const air = this.action === A.AIR_SLASH, def = air ? SWORD.air : (this.combo ? this.comboDef(this.combo) : null);
    return {
      x: this.x + this.w / 2, y: this.y + this.h, facing: this.facing, state: this.state, t: this.animT, shoot: this.shootPose > 0, action: this.action, slashT: this.slashT, combo: this.combo, tint,
      // sprite-selection extras (ignored by the procedural fallback)
      stateT: this.stateTime, vy: this.vy, flip: this.dashCarry, chargeTier: this.charging ? this.chargeTier() : 0, slashDur: def ? def.time : 0.22, airSeg: this.airSeg,
      sprite: this.cls.sprite, landT: this.landT, runEndT: this.runEndT, blockT: this.blockT, heavyT: this.heavyT, deadT: this.deadT, shootMax: !!(this.flashMax || this.heavyT > 0),
    };
  }
  draw(ctx, time) {
    if (this.state === S.DEAD) {
      if (spriteReady(this.cls.sprite) && this.deadT < 1.1) {   // death anim: 7 frames, hold the last, fade out
        ctx.save(); ctx.globalAlpha = Math.min(1, (1.1 - this.deadT) / 0.3); drawPlayerPose(ctx, this.pose(), time); ctx.restore();
      }
      return;
    }
    if (this.iframes > 0 && this.state !== S.HURT && Math.floor(time * 30) % 2 === 0) return;
    // charge aura + hand orb (sprite VFX with procedural glow / spiral)
    if (this.action === A.CHARGING) {
      const tier = this.chargeTier(); const col = tier === 2 ? (Math.floor(time * 20) % 2 ? PAL.magenta : PAL.white) : tier === 1 ? PAL.cyan : PAL.cyanDim;
      const pulse = 1 + Math.sin(time * 12) * 0.12;
      const cx = this.x + this.w / 2, cy = this.y + this.h / 2;
      drawGlow(ctx, cx, cy, (24 + tier * 10) * pulse, col, 0.5 + tier * 0.12);
      ctx.save(); ctx.strokeStyle = col; ctx.globalAlpha = 0.3 + 0.3 * pulse; ctx.lineWidth = 1.5 + tier * 0.5;
      ctx.strokeRect(this.x + 1, this.y + 1, this.w - 2, this.h - 2); ctx.restore();
    }
    drawPlayerPose(ctx, this.pose(this.state === S.HURT ? PAL.white : null), time);
    if (this.action === A.CHARGING) {
      const m = this.muzzle();
      drawCharge(ctx, m.x, m.y, this.charge, this.chargeTier(), time, !!this.cls.fists);
    }
    const spr = spriteReady(this.cls.sprite);
    if (!spr && (this.action.startsWith('SLASH') || this.action === A.AIR_SLASH)) drawSaber(ctx, this);
    else if (spr && this.cls.fists && (this.action.startsWith('SLASH') || this.action === A.AIR_SLASH)) drawFist(ctx, this);   // sprites carry their own slash VFX
    // neon muzzle flash at the forward hand (blaster has no gun in the sprite pack)
    if (this.flashT > 0) {
      const m = this.muzzle(), k = this.flashT / (this.flashMax ? 0.18 : 0.12);
      const ang = Math.atan2(this.aimDir().y, this.aimDir().x);
      drawMuzzle(ctx, m.x, m.y, ang, k, this.flashMax ? 2 : 0, !!this.cls.fists);
    }
  }
}

/** Vagabond sprite hero (falls back to the procedural chrome/neon hero below if the atlas didn't load). `tint` draws a flat silhouette (afterimages, hurt flash). */
export function drawPlayerPose(ctx, p, time, alpha = 1) {
  const sid = p.sprite || sel.id;
  if (spriteReady(sid)) {
    const { anim, f } = pickFrame(p);
    ctx.save(); ctx.translate(Math.round(p.x), Math.round(p.y)); ctx.scale(p.facing, 1); ctx.globalAlpha = alpha;
    drawFrame(ctx, sid, anim, f, p.state === 'HURT' ? null : p.tint);   // knockback anim already has its own white flash frame
    ctx.restore();
    return;
  }
  ctx.save(); ctx.translate(Math.round(p.x), Math.round(p.y)); ctx.scale(p.facing, 1); ctx.globalAlpha = alpha;
  const T = p.tint;
  const col = (c) => T || c;
  const run = p.state === 'RUN', air = ['JUMP', 'FALL', 'WALL_JUMP', 'AIR_DASH'].includes(p.state), dash = p.state === 'DASH' || p.state === 'AIR_DASH';
  const wall = p.state === 'WALL_SLIDE';
  const cyc = run ? Math.sin(p.t * 16) : 0;
  const lean = dash ? 4 : run ? 2 : 0;
  // legs
  ctx.fillStyle = col(PAL.slate3);
  if (dash) { ctx.fillRect(-9, -10, 9, 6); ctx.fillRect(1, -8, 9, 8); }
  else if (air) { ctx.fillRect(-6, -12, 5, 9); ctx.fillRect(1, -10, 5, 7); }
  else { ctx.fillRect(-6 + cyc * 3, -12, 5, 12); ctx.fillRect(1 - cyc * 3, -12, 5, 12); }
  ctx.fillStyle = col(PAL.chrome);
  if (!dash && !air) { ctx.fillRect(-7 + cyc * 3, -3, 7, 3); ctx.fillRect(0 - cyc * 3, -3, 7, 3); }
  else { ctx.fillRect(-7, -5, 7, 3); ctx.fillRect(1, -4, 8, 3); }
  // torso
  ctx.save(); ctx.translate(lean, 0);
  ctx.fillStyle = col(PAL.chrome); ctx.fillRect(-7, -24, 14, 13);
  ctx.fillStyle = col(PAL.slate2); ctx.fillRect(-7, -14, 14, 3);
  ctx.fillStyle = col(PAL.magenta); ctx.fillRect(-2, -21, 5, 5);
  if (!T) { ctx.fillStyle = PAL.white; ctx.fillRect(-1, -20, 2, 2); }
  // head
  ctx.fillStyle = col(PAL.slate2); ctx.fillRect(-6, -33, 12, 10);
  ctx.fillStyle = col(PAL.chrome); ctx.fillRect(-6, -34, 12, 3); ctx.fillRect(-8, -31, 3, 4);
  ctx.fillStyle = col(PAL.magenta); ctx.beginPath(); ctx.moveTo(-6, -33); ctx.lineTo(-13, -36 + (run ? cyc : 0)); ctx.lineTo(-5, -30); ctx.fill(); // fin/ponytail
  ctx.fillStyle = col(PAL.cyan); ctx.fillRect(1, -29, 6, 2);
  // arm cannon
  const armOut = p.shoot || p.action === 'CHARGING';
  ctx.fillStyle = col(PAL.slate3);
  if (wall) { ctx.fillRect(-2, -22, 10, 5); }
  else if (armOut) { ctx.fillRect(2, -22, 13, 6); ctx.fillStyle = col(PAL.cyan); ctx.fillRect(14, -21, 2, 4); }
  else { ctx.fillRect(1, -22, 6, 11); ctx.fillStyle = col(PAL.cyan); ctx.fillRect(2, -12, 4, 2); }
  ctx.restore();
  ctx.restore();
}

function drawSaber(ctx, pl) {
  const c = { x: pl.x + pl.w / 2, y: pl.y + pl.h / 2 - 2 };
  ctx.save(); ctx.translate(c.x, c.y); ctx.scale(pl.facing, 1);
  const air = pl.action === 'AIR_SLASH';
  const def = air ? SWORD.air : SWORD.combo[pl.combo - 1];
  const k = Math.min(1, pl.slashT / def.active[1]);
  ctx.globalCompositeOperation = 'lighter';
  if (air) {
    const a0 = -Math.PI / 2 + k * Math.PI * 2;
    ctx.strokeStyle = PAL.ok; ctx.lineWidth = 6; ctx.globalAlpha = 0.5;
    ctx.beginPath(); ctx.arc(0, 0, SWORD.air.radius - 4, a0 - 2.4, a0); ctx.stroke();
    ctx.strokeStyle = PAL.white; ctx.lineWidth = 2; ctx.globalAlpha = 0.9;
    ctx.beginPath(); ctx.arc(0, 0, SWORD.air.radius - 4, a0 - 1.2, a0); ctx.stroke();
  } else {
    const R = def.reach + 4;
    const from = pl.combo === 2 ? 1.1 : -1.3, to = pl.combo === 2 ? -1.1 : 1.2;
    const a = from + (to - from) * k;
    ctx.strokeStyle = pl.combo === 3 ? PAL.cyan : PAL.ok; ctx.lineWidth = pl.combo === 3 ? 12 : 8; ctx.globalAlpha = 0.45 * (1 - Math.max(0, pl.slashT - def.active[1]) / def.time);
    ctx.beginPath(); ctx.arc(2, 0, R * 0.8, Math.min(from, a), Math.max(from, a)); ctx.stroke();
    ctx.globalAlpha = 0.95; ctx.strokeStyle = PAL.white; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(4, 0); ctx.lineTo(4 + Math.cos(a) * R, Math.sin(a) * R); ctx.stroke();
  }
  ctx.restore();
}

/** NAKED class: the sprite has no weapon, so punches get a small additive impact smear at the fist. */
function drawFist(ctx, pl) {
  const c = center(pl), air = pl.action === 'AIR_SLASH', def = air ? SWORD.air : SWORD.combo[pl.combo - 1];
  const k = Math.min(1, pl.slashT / def.active[1]), reach = (air ? 20 : def.reach * pl.st.reach * 0.8);
  const x = c.x + pl.facing * (10 + reach * k), y = c.y + (air ? 0 : (pl.combo === 2 ? 2 : -3));
  ctx.save(); ctx.globalCompositeOperation = 'lighter';
  drawGlow(ctx, x, y, 9 + (pl.combo === 3 ? 6 : 0), PAL.white, 0.8 * (1 - Math.max(0, k - 0.6)));
  ctx.globalAlpha = 0.8; ctx.fillStyle = PAL.magenta; ctx.fillRect(Math.min(c.x + pl.facing * 8, x), y - 1, Math.abs(x - (c.x + pl.facing * 8)), 3);
  ctx.restore();
}
