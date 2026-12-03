/**
 * game.js — GameScene: owns the level, actors, projectiles, camera and the stage flow:
 *   play -> bossIntro -> play(boss fight) -> weaponGet -> stage select
 *   any -> dead -> (retry) play          play <-> paused
 */
import { PAL, TOUCH, FEEL } from './config.js';
import { WEAPONS } from './elements.js';
import { FX } from './fx.js';
import { Backdrop } from './level.js';
import { STAGES, buildFoundry } from './stages.js';
import { Player, drawPlayerPose } from './player.js';
import { makeEnemy } from './enemies.js';
import { LEVEL } from './leveling.js';
import { drawSprite, frameIdx } from './esprites.js';
import { Ignis, ScrapColossus } from './soulsboss.js';
import { drawVulture } from './boss.js';
import { Pickup } from './pickups.js';
import { overlap, center, findLockTarget } from './combat.js';
import { spawnImpact, drawVfxAnims } from './beamvfx.js';
import { drawHUD, drawReticle, drawBanner, drawBossIntro, drawWeaponGet, drawLevelUp, WHEEL_SLOTS } from './hud.js';
import { writeSave } from './save.js';
import { sfx } from './audio.js';

export class GameScene {
  constructor(app, opts = {}) {
    this.app = app; this.input = app.input; this.save = app.save;
    const id = opts.stage || 'foundry';
    this.stageId = id;
    this.spec = STAGES.find((s) => s.id === id) || STAGES[0];
    this.fx = new FX(); this.backdrop = new Backdrop(this.spec.theme || 'foundry');
    this.level = this.spec.build ? this.spec.build() : buildFoundry();
    this.collected = new Set();
    this.player = new Player(this.level.spawn.x, this.level.spawn.y, this.save);
    this.checkpoint = 0; this.time = 0; this.sub = 'play'; this.subT = 0;
    this.cam = { x: 0, y: 0, w: app.viewW, h: 360, lead: 0 };
    this.bannerData = null; this.bossShown = false; this.bossBarFill = 0; this.boss = null;
    this.swapHeld = -1; this.wheelOpen = false; this.wheelSel = null; this.runTime = 0;
    this.levelUp = null; this.miniBoss = null;
    this._buildActors();
    if (opts.startAtBoss) { this.checkpoint = this.level.checkpoints.findIndex((c) => c.boss); const cp = this.level.checkpoints[this.checkpoint]; this.player.respawn(cp.x, cp.y); }
    this.cam.x = this._camTarget(); this.cam.y = this._camTargetY();
    const n = String(STAGES.indexOf(this.spec) + 1).padStart(2, '0');
    this.banner(`STAGE ${n} // ${this.spec.name}`, this.spec.blurb || this.spec.boss, this.spec.color || PAL.cyan);
  }
  enter() { this.input.mode = 'game'; }
  get inputLocked() { return this.sub !== 'play' || (this.boss && this.boss.state === 'dying'); }

  _buildActors() {
    this.enemies = this.level.spawns.map(makeEnemy);
    this.level.resetCrumbles(); this.level.lockActive = false; this.miniBoss = null; this.zoneEnemies = [];
    this.zones = (this.level.locks || []).map((z) => ({ ...z, state: this.checkpoint >= 4 ? 'done' : 'idle', wave: -1 }));
    this.pickups = this.level.items.filter((i) => !this.collected.has(i.key)).map((i) => { const p = new Pickup(i.type, i.x, i.y, { id: i.id }); p.key = i.key; return p; });
    this.projectiles = []; this.boss = null; this.bossShown = false; this.bossBarFill = 0;
    this.level.gateLocked = false;
  }
  hittables() { const h = this.enemies.filter((e) => e.alive); if (this.boss && this.boss.alive) h.push(this.boss); return h; }
  banner(title, sub, color = PAL.cyan, dur = 2.4) { this.bannerData = { title, sub, color, t: dur, max: dur }; }

  // ================================================================ update
  update(dt) {
    if (this.fx.slowT > 0) { this.fx.slowT -= dt; dt *= this.fx.slowK; }   // perfect-dodge slow-mo beat (real-time duration)
    this.time += dt;
    const frozen = this.fx.hitstop > 0;
    this.fx.update(dt, frozen || this.wheelOpen || this.sub === 'paused');
    if (this.bannerData) { this.bannerData.t -= dt; if (this.bannerData.t <= 0) this.bannerData = null; }
    this.input.update(dt);
    this.keys = this.input.takeKeyEdges(); this.taps = this.input.takeTaps();
    if (this.input.pressed.pause && (this.sub === 'play' || this.sub === 'paused')) { this.sub = this.sub === 'paused' ? 'play' : 'paused'; this.input.mode = this.sub === 'paused' ? 'menu' : 'game'; this.input.releaseAll(); return; }
    if (this.sub === 'paused') return this._updatePause();
    if (frozen) { this.fx.hitstop -= dt; return; }
    this.subT += dt;

    if (this.sub === 'play') { if (this._updateWheel(dt)) return; this.runTime += dt; }
    if (this.sub === 'bossIntro') {
      this.bossBarFill = Math.min(1, Math.max(0, (this.subT - 2.6) / 1.5));
      if (this.subT > 4.3) { this.sub = 'play'; this.subT = 0; this.boss.begin(); this.bossShown = true; this.bossBarFill = 1; }
    }
    if (this.sub === 'weaponGet') {
      if (this.subT > 2.6 && (this.taps.length || this.input.pressed.jump || this.keys.includes('confirm'))) this.app.toStageSelect();
      return;
    }
    if (this.sub === 'dead') {
      this.player.update(dt, this.input, this);
      if (this.subT > 1.4 && (this.taps.length || this.input.pressed.jump || this.input.pressed.shoot || this.keys.includes('confirm'))) this._retry();
    }

    const p = this.player;
    if (this.sub !== 'dead') p.update(dt, this.input, this);
    p.lockTarget = findLockTarget(p, this.hittables());
    for (const e of this.enemies) if (e.alive) e.update(dt, this);
    if (this.boss) { if (this.boss.alive) this.boss.update(dt, this); if (this.boss.alive) this.bossBarFill = this.sub === 'bossIntro' ? this.bossBarFill : this.boss.hp / this.boss.maxHp; }
    this.bossTrail = this.bossTrail === undefined || this.bossBarFill >= this.bossTrail ? this.bossBarFill : Math.max(this.bossBarFill, this.bossTrail - 0.22 * dt);   // pale trail behind the boss bar
    this._updateProjectiles(dt);
    this.level.stepCrumbles(dt, p, this.fx);
    for (const e of this.enemies) if (e.alive && e.onGround) this.level.stepCrumbles(0, e, null);
    this._updateZones();
    if (this.levelUp) { this.levelUp.t -= dt; if (this.levelUp.t <= 0) this.levelUp = null; }
    for (const k of this.pickups) if (k.alive) k.update(dt, this);
    this.pickups = this.pickups.filter((k) => k.alive);
    this.enemies = this.enemies.filter((e) => e.alive || false);

    // checkpoints + arena trigger
    const cps = this.level.checkpoints;
    for (let i = this.checkpoint + 1; i < cps.length; i++) if (p.x > cps[i].trigger && p.onGround) { this.checkpoint = i; this.fx.text(p.x, p.y - 12, 'CHECKPOINT', PAL.ok, 9); this.fx.ring(p.x + p.w / 2, p.y + p.h / 2, PAL.ok, 30); writeSave(this.save); }
    const A = this.level.arena;
    if (!this.boss && this.sub === 'play' && p.x > A.trigger && p.alive) this._startBoss();
    this._updateCamera(dt);
  }

  _updatePause() {
    const keys = this.keys;
    for (const t of this.taps) {
      const v = this.app.toVirtual(t);
      if (Math.abs(v.y - 190) < 18) { this.sub = 'play'; this.input.mode = 'game'; }
      else if (Math.abs(v.y - 230) < 18) this.app.toStageSelect();
    }
    if (keys.includes('confirm')) { this.sub = 'play'; this.input.mode = 'game'; }
  }

  /** Tap SWAP = cycle; hold SWAP = open radial wheel (sim paused), aim stick, release to pick. */
  _updateWheel(dt) {
    const inp = this.input, p = this.player;
    if (inp.pressed.swap) this.swapHeld = 0;
    if (this.swapHeld >= 0 && inp.held.swap) {
      this.swapHeld += dt;
      if (this.swapHeld > TOUCH.wheelHold && !this.wheelOpen) { this.wheelOpen = true; this.wheelSel = p.weapon.id; }
    }
    if (this.wheelOpen) {
      const v = inp.aimVector();
      if (Math.hypot(v.x, v.y) > 0.4) {
        const a = Math.atan2(v.y, v.x); const idx = ((Math.round((a + Math.PI / 2) / (Math.PI / 2)) % 4) + 4) % 4;
        const id = WHEEL_SLOTS[idx]; if (p.unlocked.includes(id)) this.wheelSel = id;
      }
    }
    if (inp.released.swap && this.swapHeld >= 0) {
      if (this.wheelOpen) { p.selectWeapon(this.wheelSel); this.wheelOpen = false; }
      else if (p.unlocked.length > 1) { p.cycleWeapon(1); }
      else this.fx.text(p.x + p.w / 2, p.y - 8, 'DEFEAT BOSSES FOR WEAPONS', PAL.chromeDark, 8);
      this.fx.text(p.x + p.w / 2, p.y - 18, p.weapon.name, p.weapon.color, 9, 0.8);
      this.swapHeld = -1; sfx.clank();
    }
    return this.wheelOpen;
  }

  _updateProjectiles(dt) {
    const p = this.player, targets = this.hittables();
    for (const pr of this.projectiles) {
      if (!pr.alive) continue;
      pr.update(dt, this);
      if (!pr.alive) continue;
      const box = pr.box;
      if (pr.team === 'player') {
        for (const t of targets) {
          if (!t.alive || (pr.hitSet && pr.hitSet.has(t)) || !overlap(box, t)) continue;
          const res = t.takeHit({ dmg: pr.dmg, element: pr.element, dir: Math.sign(pr.vx) || 1, source: box, burn: pr.burn, isBeam: pr.isBeam }, this);
          if (pr.hitSet) pr.hitSet.add(t);
          if (res === 'blocked') { pr.alive = false; break; }
          if (res === 'hit') { if (pr.kind === 'mid' || pr.kind === 'max') spawnImpact(this.fx, pr.x, pr.y, pr.kind === 'max' ? 2 : 1, pr.flick); else this.fx.burst(pr.x, pr.y, pr.color, 6, 120, 0.2, 2); if (!pr.pierce) { pr.alive = false; break; } }
          if (res === 'immune' && !pr.isBeam) { pr.alive = false; break; }
        }
      } else if (p.alive) {
        const pb = { x: p.x + 3, y: p.y + 4, w: p.w - 6, h: p.h - 6 };
        if (overlap(box, pb) && p.iframes <= 0) {
          p.hurt(pr.dmg, Math.sign(pr.vx) || (center(p).x > pr.x ? 1 : -1), this);
          if (pr.kind !== 'wave') pr.alive = false;
        }
      }
    }
    this.projectiles = this.projectiles.filter((q) => q.alive);
  }

  // ---------------------------------------------------------------- XP / level-ups (js/leveling.js)
  dropShards(x, y, xp) {
    const n = Math.min(6, Math.max(1, Math.round(xp / 4))), per = xp / n;
    for (let i = 0; i < n; i++) this.pickups.push(new Pickup('shard', x, y, { value: per }));
  }
  addXp(v) {
    const p = this.player, pr = p.prog;
    if (pr.lv >= LEVEL.max) return;
    pr.xp += v;
    while (pr.lv < LEVEL.max && pr.xp >= LEVEL.need(pr.lv)) {
      pr.xp -= LEVEL.need(pr.lv); const before = { ...p.st }; pr.lv++;
      p.applyLevel(); p.hp = Math.min(p.maxHp, p.hp + (p.maxHp - before.maxHp) + Math.round(p.maxHp * 0.25)); p.stamina = p.st.stamina;
      this.levelUp = { lv: pr.lv, t: 2.6, max: 2.6, lines: [
        `+${p.maxHp - before.maxHp} HP`, `+${Math.round((p.st.saberDmg / before.saberDmg - 1) * 100)}% DMG`,
        `+${p.st.stamina - before.stamina} STA`, `+${(p.st.luck - before.luck).toFixed(1)} LCK`] };
      const c = center(p); this.fx.ring(c.x, c.y, PAL.cyan, 46); this.fx.ring(c.x, c.y, PAL.magenta, 30); this.fx.burst(c.x, c.y, PAL.cyan, 26, 200, 0.7, 3);
      this.fx.haptic(30); sfx.levelUp();
    }
    if (pr.lv >= LEVEL.max) pr.xp = 0;
    writeSave(this.save);
  }

  /** Combat zones: lock the walls, run the waves, unlock when the last wave dies. */
  _updateZones() {
    const p = this.player;
    for (const z of this.zones) {
      if (z.state === 'idle' && p.alive && p.x > z.trigger && p.x < z.x1) {
        z.state = 'active'; z.wave = -1; this.level.lockActive = true; this.zoneEnemies = [];
        this.banner('!! COMBAT ZONE !!', 'Walls sealed. Survive every wave.', PAL.danger, 1.8); sfx.warn(); this.fx.shake(0.3);
      }
      if (z.state !== 'active') continue;
      if (this.zoneEnemies.every((e) => !e.alive)) {
        z.wave++;
        if (z.wave >= z.waves.length) {
          z.state = 'done'; this.level.lockActive = false; this.miniBoss = null;
          this.banner('ZONE CLEAR', this.stageId === 'yard' ? 'The yard is open. The Colossus waits.' : 'The road to the foundry is open.', PAL.ok, 2); sfx.pickup(); continue;
        }
        this.zoneEnemies = z.waves[z.wave].map(makeEnemy);
        for (const e of this.zoneEnemies) { this.enemies.push(e); const c = center(e); this.fx.ring(c.x, c.y, PAL.magenta, 30); this.fx.burst(c.x, c.y, PAL.magenta, 10, 120, 0.4, 2); if (e.boss) { this.miniBoss = e; this.banner('WARNING', e.name + ' INBOUND', PAL.danger, 2); this.fx.shake(0.5); } }
        if (z.wave > 0 && !this.miniBoss) this.banner('WAVE ' + (z.wave + 1) + ' / ' + z.waves.length, '', PAL.fire, 1.2);
      }
    }
  }

  _camTarget() {
    const p = this.player, c = this.cam, L = this.level;
    let x = p.x + p.w / 2 - c.w / 2 + c.lead;
    if (this.boss || this.sub === 'bossIntro') {
      const A = L.arena; const lo = A.x0 - 24, hi = A.x1 + 48 - c.w;
      x = hi < lo ? (A.x0 + A.x1) / 2 - c.w / 2 : Math.max(lo, Math.min(hi, x));
    }
    return Math.max(0, Math.min(L.pxW - c.w, x));
  }
  /** Vertical follow: rests at street level (pxH - 360) and climbs with the player in tower / rooftop sections. */
  _camTargetY() {
    const p = this.player, L = this.level, maxY = L.pxH - 360;
    if (this.boss || this.sub === 'bossIntro') return maxY;
    return Math.max(0, Math.min(maxY, p.y + p.h / 2 - 205));
  }
  _updateCamera(dt) {
    const c = this.cam; c.w = this.app.viewW;
    c.lead += ((this.player.facing * 36) - c.lead) * Math.min(1, dt * 2.5);
    const tx = this._camTarget();
    c.x += (tx - c.x) * Math.min(1, dt * (this.boss ? 4 : 9));
    const ty = this._camTargetY(); c.y += (ty - c.y) * Math.min(1, dt * (ty > c.y ? 7 : 4));
  }

  _startBoss() {
    const A = this.level.arena;
    this.level.gateLocked = true; this.sub = 'bossIntro'; this.subT = 0;
    const Boss = this.spec.bossKind === 'colossus' ? ScrapColossus : Ignis;
    this.boss = new Boss(A, A.floorY);
    this.player.vx = 0; this.player.charging = false; this.player.charge = 0; this.player.action = 'NONE';
    for (const e of this.enemies) e.alive = false;
    sfx.warn(); setTimeout(() => sfx.warn(), 300); setTimeout(() => sfx.warn(), 600);
    this.fx.shake(0.3);
  }

  onBossDefeated(boss) {
    const reward = WEAPONS.find((w) => w.id === (this.spec.reward || 'plasma')) || WEAPONS[1];
    const firstClear = !this.save.unlocked.includes(reward.id);
    if (firstClear) this.save.unlocked.push(reward.id);
    this.save.cleared[this.stageId] = true;
    const prev = this.save.bestTime[this.stageId]; if (!prev || this.runTime < prev) this.save.bestTime[this.stageId] = Math.round(this.runTime);
    writeSave(this.save);
    if (!this.player.unlocked.includes(reward.id)) this.player.unlocked.push(reward.id);
    this.reward = reward;
    setTimeout(() => { this.sub = 'weaponGet'; this.subT = 0; this.input.mode = 'menu'; this.input.takeTaps(); sfx.pickup(); }, 1200);
  }
  onPlayerDeath() { this.sub = 'dead'; this.subT = 0; this.input.mode = 'menu'; this.input.takeTaps(); this.wheelOpen = false; }
  _retry() {
    const cp = this.level.checkpoints[this.checkpoint];
    this._buildActors();
    this.player.respawn(cp.x, cp.y);
    this.sub = 'play'; this.subT = 0; this.input.mode = 'game'; this.input.releaseAll();
    this.cam.x = this._camTarget(); this.cam.y = this._camTargetY();
    this.banner('RETRY', cp.boss ? 'Boss gate checkpoint' : this.checkpoint ? 'Checkpoint ' + this.checkpoint : 'Stage start', PAL.cyan, 1.2);
  }

  // ================================================================ render
  render(ctx, W) {
    const c = this.cam, fx = this.fx, t = this.time;
    this.backdrop.draw(ctx, c, t, W, this.level.pxH - 360);
    ctx.save();
    ctx.translate(Math.round(-c.x + fx.shakeX + fx.kickX), Math.round(-c.y + fx.shakeY + fx.kickY));
    this.level.drawStatic(ctx, c, W);
    this.level.drawProps(ctx, c, W);
    this.level.drawDynamic(ctx, c, t);
    // world hint signs
    ctx.font = 'bold 8px monospace'; ctx.textAlign = 'center';
    for (const s of this.level.signs) { if (s.x < c.x - 200 || s.x > c.x + W + 200) continue; ctx.globalAlpha = 0.55 + 0.25 * Math.sin(t * 3 + s.x); ctx.fillStyle = s.color || PAL.cyan; ctx.fillText(s.text, s.x, s.y); }
    ctx.globalAlpha = 1;
    for (const k of this.pickups) k.draw(ctx, t);
    for (const e of this.enemies) if (e.alive && e.x > c.x - 80 && e.x < c.x + W + 80) e.draw(ctx, t);
    if (this.boss) this.boss.draw(ctx, t);
    for (const a of fx.afterimages) {
      const k = a.life / a.max;
      if (a.boss) { ctx.globalAlpha = k * 0.3; drawVulture(ctx, a.x, a.y, a.facing, a.t, a.tint, 'dive'); ctx.globalAlpha = 1; }
      else drawPlayerPose(ctx, a, t, k * 0.55);
    }
    this.player.draw(ctx, t);
    for (const pr of this.projectiles) pr.draw(ctx, t);
    for (const a of fx.sprAnims) drawSprite(ctx, a.atlas, a.name, frameIdx(a.atlas, a.name, a.t), a.x, a.y, { scale: a.scale });
    fx.drawParticles(ctx); drawVfxAnims(ctx, fx);
    if (this.sub === 'play') drawReticle(ctx, this.player, t);
    fx.drawTexts(ctx);
    ctx.restore();

    drawHUD(ctx, this, W);
    drawBanner(ctx, this, W);
    if (this.levelUp) drawLevelUp(ctx, this, W);
    if (this.sub === 'bossIntro') drawBossIntro(ctx, this, W, this.subT);
    if (this.sub === 'weaponGet') drawWeaponGet(ctx, this, W, this.subT, this.reward);
    if (this.sub === 'dead' && this.subT > 0.8) {
      const k = Math.min(1, (this.subT - 0.8) / 0.4);
      ctx.fillStyle = `rgba(7,7,15,${0.6 * k})`; ctx.fillRect(0, 0, W, 360);
      ctx.globalAlpha = k; ctx.textAlign = 'center'; ctx.fillStyle = PAL.danger; ctx.font = 'bold 26px monospace'; ctx.fillText('SIGNAL LOST', W / 2, 170);
      if (this.subT > 1.4) { ctx.fillStyle = PAL.chrome; ctx.font = 'bold 11px monospace'; ctx.fillText('TAP / JUMP TO RETRY FROM CHECKPOINT', W / 2, 198); }
      ctx.globalAlpha = 1;
    }
    if (this.sub === 'paused') {
      ctx.fillStyle = 'rgba(7,7,15,0.75)'; ctx.fillRect(0, 0, W, 360); ctx.textAlign = 'center';
      ctx.fillStyle = PAL.cyan; ctx.font = 'bold 24px monospace'; ctx.fillText('PAUSED', W / 2, 140);
      for (const [y, s] of [[190, 'RESUME'], [230, 'STAGE SELECT']]) {
        ctx.strokeStyle = PAL.chrome; ctx.strokeRect(W / 2 - 80, y - 16, 160, 28); ctx.fillStyle = PAL.white; ctx.font = 'bold 12px monospace'; ctx.fillText(s, W / 2, y + 2);
      }
    }
    if (fx.flash > 0) { ctx.globalAlpha = fx.flash; ctx.fillStyle = fx.flashColor; ctx.fillRect(0, 0, W, 360); ctx.globalAlpha = 1; }
  }
}
