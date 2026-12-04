// v0.6.1 checks: arc whip damage + chain, energy refills, charge-shot unlock (+ legacy save), spikes, Colossus facing.
// Usage: node e2e/v061.mjs
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review/v061';
const PORT = process.env.PORT || 8765;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = {};
async function open(save, url) {
  const ctx = await browser.newContext({ viewport: { width: 891, height: 412 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((s) => { if (!sessionStorage.getItem('init')) { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify(s)); sessionStorage.setItem('init', '1'); } }, save);
  await page.goto(`http://localhost:${PORT}/index.html${url}`); await page.waitForTimeout(900);
  return { ctx, page, errs };
}
const T = 24;

// 1) ARC WHIP: equip arc, fire at drones lined up in open space, confirm damage + chain
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: { foundry: true, yard: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true }, '?play=1&stage=yard');
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, lvl = g.level; p.selectWeapon('arc');
    let spot = -1;
    for (let tx = 10; tx < 400 && spot < 0; tx++) {
      let ok = true;
      for (let k = 0; k < 16; k++) { for (const ty of [17, 18, 19, 20]) if (lvl.get(tx + k, ty) !== 0) ok = false; if (lvl.get(tx + k, 21) !== 1) ok = false; }
      if (ok) spot = tx;
    }
    p.x = spot * 24 + 4; p.y = 21 * 24 - p.h; p.facing = 1;
    window.__foes = g.enemies.filter((e) => e.alive && e.kind === 'drone').slice(0, 3);
    const my = p.muzzle().y;
    window.__foes.forEach((e, i) => { e.x = p.x + p.w + 60 + i * 55; e.y = my - e.h / 2; e.baseY = e.y; e.hp = 40; });
    g.cam.x = g._camTarget(); g.cam.y = g._camTargetY();
    return { weapon: p.weapon.id, foes: window.__foes.length, hp0: window.__foes.map((e) => e.hp), energy0: p.energy.arc };
  });
  await page.keyboard.press('KeyX'); await page.waitForTimeout(230);
  await page.screenshot({ path: OUT + '/arc-whip.png' });
  await page.waitForTimeout(300);
  const after = await page.evaluate(() => ({ hp1: window.__foes.map((e) => e.hp), energy1: NOX.scene.player.energy.arc }));
  results.arc = { ...r, ...after, pass: after.hp1.filter((h, i) => h < r.hp0[i]).length >= 2 && after.energy1 < r.energy0, errs };
  await ctx.close();
}

// 2) ENERGY REFILL pickup
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true }, '?play=1&stage=yard');
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player; p.selectWeapon('plasma');
    p.energy.plasma = 4; p.energy.arc = 4;
    const k = g.pickups.find((k) => k.type === 'energy');
    if (!k) return { found: false };
    p.x = k.x; p.y = k.y;
    return { found: true, key: k.key, before: { plasma: p.energy.plasma, arc: p.energy.arc } };
  });
  await page.waitForTimeout(200);
  const after = await page.evaluate(() => ({ plasma: NOX.scene.player.energy.plasma, arc: NOX.scene.player.energy.arc }));
  await page.screenshot({ path: OUT + '/energy-refill.png' });
  results.energy = { ...r, after, errs };
  await ctx.close();
}

// 3) CHARGE SHOT unlock: fresh save -> no charge; legacy save that cleared foundry -> granted; pickup -> saved
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: {}, unlocked: ['blaster'] }, '?play=1&stage=foundry');
  const fresh = await page.evaluate(() => ({ save: NOX.scene.save.chargeShot, canCharge: NOX.scene.player.canCharge, capsule: NOX.scene.pickups.some((k) => k.type === 'chargepart') }));
  await page.keyboard.down('KeyX'); await page.waitForTimeout(2200);
  const held = await page.evaluate(() => ({ charge: NOX.scene.player.charge, charging: NOX.scene.player.action }));
  await page.keyboard.up('KeyX'); await page.waitForTimeout(300);
  const fired = await page.evaluate(() => NOX.scene.projectiles.filter((p) => p.kind === 'mid' || p.kind === 'max').length);
  results.chargeFresh = { fresh, held, chargedProjectilesAfterRelease: fired, errs };
  await ctx.close();
}
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma'] }, '?play=1&stage=foundry');
  results.chargeLegacy = await page.evaluate(() => ({ save: NOX.scene.save.chargeShot, canCharge: NOX.scene.player.canCharge, capsule: NOX.scene.pickups.some((k) => k.type === 'chargepart') }));
  results.chargeLegacy.errs = errs;
  await ctx.close();
}
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: {}, unlocked: ['blaster'] }, '?play=1&stage=foundry');
  await page.evaluate(() => { const g = NOX.scene, k = g.pickups.find((k) => k.type === 'chargepart'); g.player.x = k.x - 4; g.player.y = k.y - 4; g.cam.x = g._camTarget(); g.cam.y = g._camTargetY(); });
  await page.waitForTimeout(150);
  await page.screenshot({ path: OUT + '/charge-capsule.png' });
  await page.waitForTimeout(400);
  results.chargePickup = await page.evaluate(() => ({ save: NOX.scene.save.chargeShot, canCharge: NOX.scene.player.canCharge, stored: JSON.parse(localStorage.getItem('neonOverdriveX.save.v1')).chargeShot }));
  await page.screenshot({ path: OUT + '/charge-shot-acquired.png' });
  results.chargePickup.errs = errs;
  await ctx.close();
}

// 4) SPIKES
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: {}, unlocked: ['blaster'] }, '?play=1&stage=foundry');
  const r = await page.evaluate(() => {
    const g = NOX.scene, lvl = g.level, p = g.player;
    // find a floor spike pit
    let sx = -1; for (let tx = 0; tx < lvl.w; tx++) if (lvl.get(tx, 20) === 2) { sx = tx; break; }
    p.x = sx * 24 + 4; p.y = 21 * 24 - p.h - 2; p.iframes = 0;
    g.cam.x = g._camTarget(); g.cam.y = g._camTargetY();
    return { sx, hp0: p.hp, maxHp: p.maxHp };
  });
  await page.waitForTimeout(120);
  const hit = await page.evaluate(() => { const p = NOX.scene.player; return { hp: p.hp, iframes: p.iframes, vx: p.vx, vy: p.vy, alive: p.alive }; });
  await page.screenshot({ path: OUT + '/spikes.png' });
  // second hit after i-frames expire
  await page.waitForTimeout(1100);
  const again = await page.evaluate(() => { const g = NOX.scene, p = g.player; p.x = r0x(g); p.y = 21 * 24 - p.h - 2; p.vx = 0; p.vy = 0;
    function r0x(g) { const lvl = g.level; for (let tx = 0; tx < lvl.w; tx++) if (lvl.get(tx, 20) === 2) return tx * 24 + 4; }
    return { hpBefore: p.hp }; });
  await page.waitForTimeout(150);
  const hit2 = await page.evaluate(() => ({ hp: NOX.scene.player.hp, alive: NOX.scene.player.alive }));
  results.spikes = { ...r, hit, again, hit2, errs };
  await ctx.close();
}

// 5) COLOSSUS FACING: player left, then player right
{
  const { ctx, page, errs } = await open({ classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true }, '?play=1&boss=1&stage=yard');
  await page.evaluate(() => { const g = NOX.scene, A = g.level.arena; g.player.x = A.trigger + 20; g.player.y = A.floorY - g.player.h; });
  for (let i = 0; i < 90; i++) { if (await page.evaluate(() => NOX.scene.sub) === 'play') break; await page.waitForTimeout(100); }
  await page.waitForTimeout(600);
  const L = await page.evaluate(() => { const g = NOX.scene, b = g.boss; return { facing: b.facing, px: g.player.x + g.player.w / 2, bx: b.x + b.w / 2 }; });
  await page.screenshot({ path: OUT + '/colossus-facing-player-left.png' });
  await page.evaluate(() => { const g = NOX.scene, b = g.boss; g.player.x = b.x + b.w + 150; g.player.y = b.floorY - g.player.h; });
  await page.waitForTimeout(900);
  const R = await page.evaluate(() => { const g = NOX.scene, b = g.boss; return { facing: b.facing, px: g.player.x + g.player.w / 2, bx: b.x + b.w / 2, act: b.act && b.act.name }; });
  await page.screenshot({ path: OUT + '/colossus-facing-player-right.png' });
  results.facing = { playerLeft: L, playerRight: R, errs };
  await ctx.close();
}
console.log(JSON.stringify(results, null, 1));
await browser.close();
