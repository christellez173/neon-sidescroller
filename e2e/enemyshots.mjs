// Close-up of every enemy type (sim frozen), facing the player on the right. Output: screenshots-review/v03/enemies-*.png
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review/v03';
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 3 })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'striker' })));
await page.goto('http://localhost:8765/index.html?play=1'); await page.waitForTimeout(1500);
await page.evaluate(async () => {
  const g = NOX.scene, T = 24, G = 21, p = g.player;
  const { makeEnemy } = await import('./js/enemies.js');
  p.x = 128 * T; p.y = G * T - 31; p.hurt = () => {}; p.facing = -1;
  g.enemies = [
    makeEnemy({ type: 'enforcer', x: 106 * T, y: G * T, patrol: [0, 1e5] }),
    makeEnemy({ type: 'drone', x: 110 * T, y: 15.5 * T, patrol: [0, 1e5] }),
    makeEnemy({ type: 'turret', x: 115 * T, y: 17 * T }),
    makeEnemy({ type: 'spider', x: 112 * T, y: G * T }),
    makeEnemy({ type: 'mech', x: 119 * T, y: G * T }),
    makeEnemy({ type: 'mech', x: 135 * T, y: G * T, boss: true }),
    makeEnemy({ type: 'spider', x: 140 * T, y: 16 * T + 24, surface: 'ceil', patrol: [139 * T, 146 * T] }),
  ];
  for (const e of g.enemies) e.facing = e.x < p.x ? 1 : -1;
  g.enemies[5].facing = -1;
  g.cam.x = 104 * T; g.cam.y = g._camTargetY();
  g._camTarget = () => 104 * T;
  window.__step = (n) => { for (let i = 0; i < n; i++) { for (const e of g.enemies) { e.t += 1 / 60; } } };
  g.update = () => {};   // freeze
});
await page.waitForTimeout(300);
await page.screenshot({ path: `${OUT}/enemies-lineup.png` });
console.log('errors', JSON.stringify(errors));
await browser.close();
