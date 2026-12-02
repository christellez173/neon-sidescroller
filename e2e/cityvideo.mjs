// Records a ~14 s webm of the opening highway (city parallax + flying traffic). Output: screenshots-review/v03/highway-city.webm
import { chromium } from 'playwright-core';
import fs from 'fs';
const OUT = '/workspace/sidescroller/screenshots-review/v03';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, recordVideo: { dir: '/tmp/vid', size: { width: 891, height: 412 } } });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'vagabond' })));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(2500);
await page.evaluate(() => { NOX.scene.player.hurt = () => {}; });
const k = page.keyboard;
await k.down('ArrowRight');
for (let i = 0; i < 26; i++) {
  const x = await page.evaluate(() => NOX.scene.player.x / 24);
  if (i % 3 === 0 || (x > 21 && x < 26) || (x > 59 && x < 64)) { await k.down('KeyC'); await page.waitForTimeout(40); await k.down('KeyZ'); await page.waitForTimeout(260); await k.up('KeyZ'); await k.up('KeyC'); }
  else { await k.down('KeyZ'); await page.waitForTimeout(220); await k.up('KeyZ'); }
  await page.waitForTimeout(250);
}
await k.up('ArrowRight');
await page.waitForTimeout(800);
const v = page.video(); await ctx.close();
fs.copyFileSync(await v.path(), `${OUT}/highway-city.webm`);
console.log('errors', JSON.stringify(errors));
await browser.close();
