// Souls-boss screenshots: intro (name bar), fight, stagger/riposte, phase 2, death banner. Output: screenshots-review/v04/
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review/v04';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 2 })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'vagabond' })));
await page.goto('http://localhost:8765/index.html?play=1&boss=1'); await page.waitForTimeout(1500);
const shot = (n) => page.screenshot({ path: `${OUT}/${n}.png` });
await page.evaluate(() => { const g = NOX.scene; g.player.hurt = () => {}; g.player.x = (424.5) * 24; });
await page.waitForTimeout(2900); await shot('boss-intro-roar');
await page.waitForTimeout(1500); await shot('boss-intro-name');
await page.waitForTimeout(1200);
const info = () => page.evaluate(() => { const g = NOX.scene, b = g.boss; return { sub: g.sub, st: b.state, anim: b.anim, hp: b.hp, poise: b.poise, ph: b.phase, x: b.x | 0, px: g.player.x | 0 }; });
console.log(JSON.stringify(await info()));
// stagger / riposte
await page.evaluate(() => { const g = NOX.scene, b = g.boss; g.player.x = b.x - 70; g.player.y = b.y; b.poise = 1; b.hit = b.takeHit({ dmg: 6, element: 'neutral', dir: 1, source: g.player }, g); });
await page.waitForTimeout(500);
await page.evaluate(() => { const g = NOX.scene, b = g.boss; b.takeHit({ dmg: 12, element: 'slash', dir: 1, isSword: true, source: g.player }, g); });
await page.waitForTimeout(250); await shot('boss-stagger-riposte');
console.log(JSON.stringify(await info()));
// phase 2
await page.evaluate(() => { const g = NOX.scene, b = g.boss; b.stagger = 0; b.hp = b.maxHp * 0.505; b.takeHit({ dmg: 6, element: 'neutral', dir: 1, source: g.player }, g); });
await page.waitForTimeout(1100); console.log('TR', JSON.stringify(await page.evaluate(() => { const b = NOX.scene.boss; return { st: b.state, a: b.anim, f: b.frame, sc: b.scale }; }))); await shot('boss-phase2-transform');
await page.waitForTimeout(2200);
await page.evaluate(() => { const g = NOX.scene, b = g.boss; g.player.x = b.x - 160; b._start('hellwave', g); });
await page.waitForTimeout(1500); await shot('boss-phase2-breath');
console.log(JSON.stringify(await info()));
// death
await page.evaluate(() => { const g = NOX.scene, b = g.boss; b.act = null; b.hp = 1; b.takeHit({ dmg: 50, element: 'cryo', dir: 1, source: g.player }, g); });
await page.waitForTimeout(3800); await shot('boss-death-vanquished');
await page.waitForTimeout(2500);
console.log(JSON.stringify(await page.evaluate(() => ({ sub: NOX.scene.sub }))), 'errors', JSON.stringify(errors));
await browser.close();
