// JUGGERNAUT mini-boss screenshots (zone teleport). Output screenshots-review/v04/jug-*.png
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review/v04';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 2 })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'naked' })));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(1200);
await page.evaluate(() => { const g = NOX.scene; g.player.hurt = () => {}; g.player.x = 365 * 24; g.player.y = 20 * 24 - 8; g.level.checkpoints.forEach((c) => (c.trigger = 1e9)); });
const mb = () => page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; return m ? { st: m.state, a: m.act && m.act.name, hp: m.hp, ph: m.phase, wave: g.zones[0].wave } : null; });
// kill earlier waves quickly
for (let i = 0; i < 30; i++) { await page.evaluate(() => { for (const e of NOX.scene.zoneEnemies) if (!e.boss) e.alive = false; }); const m = await mb(); if (m && m.st) break; await page.waitForTimeout(400); }
await page.waitForTimeout(900); await page.screenshot({ path: `${OUT}/jug-intro.png` });
await page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; g.player.x = m.x - 90; m.begin(); });
for (let i = 0; i < 40; i++) { const m = await mb(); if (m && m.a === 'smash' || (m && m.a === 'punch')) break; await page.waitForTimeout(150); if (i === 5) await page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; m.act = null; m.idleT = 0; m.nextMove = { name: 'punch', r: [0, 999] }; }); }
await page.waitForTimeout(350); await page.screenshot({ path: `${OUT}/jug-windup.png` });
await page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; m.act = null; m.poise = 1; m.takeHit({ dmg: 12, element: 'slash', dir: 1, isSword: true }, g); });
await page.waitForTimeout(400); await page.screenshot({ path: `${OUT}/jug-stagger.png` });
await page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; m.stagger = 0; m.hp = m.maxHp * 0.45; m.takeHit({ dmg: 1, element: 'neutral', dir: 1 }, g); });
await page.waitForTimeout(2300);
await page.evaluate(() => { const g = NOX.scene, m = g.miniBoss; g.player.x = m.x - 200; m._start('beam', g); });
await page.waitForTimeout(1500); await page.screenshot({ path: `${OUT}/jug-phase2-beam.png` });
console.log(JSON.stringify(await mb()), 'errors', JSON.stringify(errors));
await browser.close();
