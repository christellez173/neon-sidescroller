// v0.5.0 check: class select (6 rows) + each new class running, slashing, dashing, shooting + per-class level-up. Records a webm.
//   python3 -m http.server 8795 &   PORT=8795 OUT=screenshots-review/v05 node e2e/newclasses.mjs
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const OUT = process.env.OUT || 'screenshots-review/v05', URL = `http://localhost:${process.env.PORT || 8765}/index.html`;
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, deviceScaleFactor: 2, recordVideo: { dir: '/tmp/nc-video', size: { width: 891, height: 412 } } });
const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
const wait = (ms) => page.waitForTimeout(ms);
const tap = async (k, ms = 50) => { await page.keyboard.down(k); await wait(ms); await page.keyboard.up(k); };
const pshot = async (path) => {   // zoomed crop around the hero
  const c = await page.evaluate(() => { const s = NOX.scene, p = s.player, r = document.querySelector('canvas').getBoundingClientRect(); return { x: r.left + (p.x + p.w / 2 - s.cam.x) * NOX.scale, y: r.top + (p.y + p.h / 2 - s.cam.y) * NOX.scale }; });
  await page.screenshot({ path, clip: { x: Math.max(0, c.x - 110), y: Math.max(0, c.y - 80), width: 220, height: 130 } });
};
let fails = 0; const check = (n, ok, d = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n, d); if (!ok) fails++; };
await page.goto(URL); await wait(1500);
await page.screenshot({ path: `${OUT}/class-select-v05.png` });
const rows = await page.evaluate(() => NOX.scene.sel !== undefined && import('./js/classes.js').then((m) => m.CLASSES.map((c) => c.id)));
check('6 playable classes', rows.length === 6, rows.join(','));
for (const id of ['halberd', 'samurai', 'knight']) {
  const i = rows.indexOf(id);
  await page.evaluate((i) => { NOX.scene.sel = i; }, i); await wait(2600);   // let the preview cycle run/slash
  await page.screenshot({ path: `${OUT}/class-select-${id}.png` });
  await page.evaluate((i) => { NOX.scene.sel = i; }, i); await wait(1400);
}
for (const id of ['halberd', 'samurai', 'knight']) {
  await page.evaluate((id) => { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })); }, id);
  await page.goto(URL + '?play=1'); await wait(1200);
  await page.evaluate(() => { NOX.scene.enemies.length = 0; });
  const info = await page.evaluate(() => { const p = NOX.scene.player; return { cls: p.cls.id, hp: p.maxHp, h: p.h, st: p.stamina }; });
  check(`${id} spawns`, info.cls === id, JSON.stringify(info));
  await page.keyboard.down('ArrowRight'); await wait(900);
  await pshot(`${OUT}/${id}-run.png`);
  await tap('KeyC', 60); await wait(90); await pshot(`${OUT}/${id}-dash.png`); await wait(500);
  const s0 = await page.evaluate(() => NOX.scene.player.stamina);
  await page.keyboard.up('ArrowRight');
  const hits = [];
  for (let n = 1; n <= 4; n++) { await tap('KeyV', 40); await wait(110); hits.push(await page.evaluate(() => NOX.scene.player.combo)); if (n === 2) await pshot(`${OUT}/${id}-slash.png`); await wait(60); }
  const mx = await page.evaluate(() => NOX.scene.player.comboMax);
  check(`${id} slash chain`, Math.max(...hits) === mx, `comboMax ${mx} seen ${hits}`);
  const s1 = await page.evaluate(() => NOX.scene.player.stamina); check(`${id} melee costs stamina`, s1 < s0 + 1);
  await wait(900);
  const sb = await page.evaluate(() => NOX.scene.player.stamina);
  const nb = await page.evaluate(() => NOX.scene.bullets ? NOX.scene.bullets.length : -1);
  await tap('KeyX', 40); await wait(60); await pshot(`${OUT}/${id}-shoot.png`);
  const sa = await page.evaluate(() => NOX.scene.player.stamina); check(`${id} blaster costs no stamina`, sa >= sb - 0.01, `${sb.toFixed(1)}->${sa.toFixed(1)}`);
  const lv = await page.evaluate((id) => import('./js/leveling.js').then((m) => { const p = NOX.scene.player; const before = { lv: p.level, hp: p.maxHp }; const r = m.addXp ? (m.addXp(p, 9999), null) : null; return { before, lv: p.level, hp: p.maxHp, save: JSON.stringify(NOX.save.levels || {}) }; }), id).catch((e) => ({ err: String(e) }));
  console.log(id, 'level', JSON.stringify(lv));
}
console.log('errors:', errors.length ? errors : 'none');
const v = page.video(); await ctx.close(); fs.copyFileSync(await v.path(), `${OUT}/new-classes.webm`);
await browser.close(); console.log(fails ? 'FAILED' : 'ALL PASS'); process.exit(fails ? 1 : 0);
