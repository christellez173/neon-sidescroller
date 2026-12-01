import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 }, hasTouch: true })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(600);
const st = () => page.evaluate(() => { const p = NOX.scene.player; return `${p.state} x=${p.x.toFixed(0)} y=${p.y.toFixed(0)} vx=${p.vx.toFixed(0)} vy=${p.vy.toFixed(0)}`; });
const w = (ms) => page.waitForTimeout(ms);
// dash jump distance
await page.keyboard.down('ArrowRight'); await w(300);
await page.keyboard.down('KeyC'); await w(50); await page.keyboard.down('KeyZ');
const x0 = await page.evaluate(() => NOX.scene.player.x);
for (let i = 0; i < 6; i++) { await w(90); console.log('dashjump', await st()); }
await page.keyboard.up('KeyZ'); await page.keyboard.up('KeyC'); await page.keyboard.up('ArrowRight');
await w(500);
// wall climb on pillar A (x=56 tiles): place player left of it
await page.evaluate(() => { const p = NOX.scene.player; p.x = 54.5 * 24; p.y = 12 * 24 - 30; p.vx = 0; p.vy = 0; NOX.scene.enemies.forEach(e => e.alive = false); });
await w(200);
await page.keyboard.down('ArrowRight');
for (let i = 0; i < 8; i++) { await page.keyboard.down('KeyZ'); await w(160); await page.keyboard.up('KeyZ'); await w(60); console.log('wall', await st()); }
await page.keyboard.up('ArrowRight');
// coyote + buffer counters
console.log('errs', errs);
await browser.close();
