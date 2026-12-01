import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 2 })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:8765/index.html');
await page.evaluate(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ unlocked: ['blaster', 'plasma'], cleared: { foundry: true }, bestTime: { foundry: 95 } })));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(500);
await page.keyboard.press('KeyQ'); await page.waitForTimeout(100);
console.log('weapon', await page.evaluate(() => NOX.scene.player.weapon.id));
await page.keyboard.down('ArrowLeft'); await page.waitForTimeout(80); await page.keyboard.up('ArrowLeft');
await page.keyboard.press('KeyX'); await page.waitForTimeout(150);
await page.screenshot({ path: '/workspace/sidescroller/screenshots-review/10-plasma-launcher.png' });
await page.waitForTimeout(800);
console.log('barrier tiles left', await page.evaluate(() => { const L = NOX.scene.level; let n = 0; for (const v of L.data) if (v === 3) n++; return n; }));
// burn on enemy
const r = await page.evaluate(() => { const g = NOX.scene; const e = g.enemies.find(x => x.kind === 'drone'); const hp0 = e.hp; e.takeHit({ dmg: 10, element: 'thermal', dir: 1, burn: 3 }, g); return { hp0, hp1: e.hp, burnT: e.burnT }; });
console.log('thermal on drone', r);
// wheel via hold Q
await page.keyboard.down('KeyQ'); await page.waitForTimeout(450); await page.keyboard.down('ArrowUp'); await page.waitForTimeout(100);
console.log('wheel open', await page.evaluate(() => [NOX.scene.wheelOpen, NOX.scene.wheelSel]));
await page.keyboard.up('KeyQ'); await page.keyboard.up('ArrowUp'); await page.waitForTimeout(100);
console.log('weapon after wheel', await page.evaluate(() => NOX.scene.player.weapon.id), 'errs', errs);
await browser.close();
