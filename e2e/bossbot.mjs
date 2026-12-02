import { chromium } from 'playwright-core';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 } })).newPage();
const CLS = process.argv[2] || 'vagabond', LIMIT = +(process.argv[3] || 45) * 1000;   // usage: node e2e/bossbot.mjs [class] [seconds]
await page.addInitScript((id) => { try { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })); } catch (e) {} }, CLS);
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto('http://localhost:8765/index.html?boss=1'); await page.waitForTimeout(500);
await page.keyboard.down('ArrowRight'); await page.waitForTimeout(1500); await page.keyboard.up('ArrowRight');
await page.waitForTimeout(4000);
await page.evaluate(() => { setInterval(() => { const p = NOX.scene.player; if (p.alive) p.iframes = 5; }, 100); });
// bot: face boss, alternate charge shots and jump; sword when close
const t0 = Date.now();
while (Date.now() - t0 < LIMIT) {
  const s = await page.evaluate(() => { const g = NOX.scene, p = g.player, b = g.boss; return { sub: g.sub, bx: b && b.x + b.w / 2, px: p.x, hp: b && b.hp, ph: b && b.phase, st: b && b.state, dist: b && Math.abs(b.x + b.w/2 - p.x), by: b && b.y }; });
  if (s.sub !== 'play' || !s.hp) { console.log('end', s); break; }
  const dir = s.bx > s.px ? 'ArrowRight' : 'ArrowLeft';
  await page.keyboard.down(dir); await page.waitForTimeout(40); await page.keyboard.up(dir);
  if (s.dist < 50 && s.st === 'grounded') { for (let i = 0; i < 3; i++) { await page.keyboard.press('KeyV'); await page.waitForTimeout(150); } }
  else { await page.keyboard.down('KeyX'); await page.keyboard.down('KeyZ'); await page.waitForTimeout(500); await page.keyboard.up('KeyZ'); await page.waitForTimeout(500); await page.keyboard.up('KeyX'); }
  console.log(`boss hp=${s.hp} phase=${s.ph} state=${s.st}`);
}
await page.waitForTimeout(6000);
console.log('final sub', await page.evaluate(() => NOX.scene.sub || NOX.scene.constructor.name), 'errs', errs);
await browser.close();
