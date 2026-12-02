// v0.3 tour: teleport through Stage 1 and screenshot each section (no sim freeze; quick sanity of art + enemies).
// usage: node e2e/tour.mjs [class]
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review/v03';
const CLS = process.argv[2] || 'vagabond';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
await page.addInitScript((id) => { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })); }, CLS);
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(1500);
const spots = (process.argv[3] || '6,20,45,64,78,110,130,160,186,212,232,250,268,298,318,334,340,370,410').split(',').map(Number);
for (const tx of spots) {
  await page.evaluate((tx) => { const g = NOX.scene, p = g.player; p.x = tx * 24; p.y = 21 * 24 - 31; if (tx === 340 || tx === 334) p.y = 5 * 24 - 31; if (tx === 250) p.y = 6 * 24 - 31; if (tx === 64) p.y = 17 * 24; p.vx = p.vy = 0; p.hurt = () => {}; g.cam.x = g._camTarget(); g.cam.y = g._camTargetY(); }, tx);
  await page.waitForTimeout(700);
  await page.screenshot({ path: `${OUT}/tour-${String(tx).padStart(3, '0')}.png` });
}
console.log('errors', JSON.stringify(errors));
await browser.close();
