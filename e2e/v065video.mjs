// Records the v0.6.5 Scrap Colossus demo (ATLAS-09 3D art) (real-time, real game loop, rules-aware bot from e2e/colossusbot.js):
// armoured RESIST hits -> perfect-dodge DING -> OVERHEAT vent -> CRIT punish -> phase 2 -> MELTDOWN (red eyes). ~20 s.
// The demo bot is topped up when low (so the clip survives), and the boss HP is nudged to the phase thresholds so all three phases fit in 20 s.
// Usage: PORT=8765 node e2e/v065video.mjs   -> screenshots-review/v065/colossus-v065-demo.webm (+ stills)
import { chromium } from 'playwright-core';
import fs from 'fs';
import { execFileSync } from 'child_process';
const PORT = process.env.PORT || 8765, OUT = '/workspace/sidescroller/screenshots-review/v065', TMP = '/tmp/v065vid';
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const tCtx = Date.now();
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, recordVideo: { dir: TMP, size: { width: 891, height: 412 } } });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true })));
await page.goto(`http://localhost:${PORT}/index.html?play=1&boss=1&stage=yard`); await page.waitForTimeout(900);
await page.addScriptTag({ path: new URL('./colossusbot.js', import.meta.url).pathname });
await page.evaluate(() => { const g = NOX.scene, A = g.level.arena; g.player.x = A.trigger + 40; g.player.y = A.floorY - g.player.h; });
const mark = {}; const at = (k) => { if (!(k in mark)) mark[k] = (Date.now() - tCtx) / 1000; };
const shot = async (n) => page.screenshot({ path: `${OUT}/${n}.png` });
// wait for the roar (entrance), then the fight
for (let i = 0; i < 200; i++) { const s = await page.evaluate(() => ({ sub: NOX.scene.sub, st: NOX.scene.boss && NOX.scene.boss.state, t: NOX.scene.boss && NOX.scene.boss.t })); if (s.t > 4.0) at('roar'); if (s.t > 4.4 && !mark.roarShot) { mark.roarShot = 1; await shot('v065-entrance-roar'); } if (s.st === 'fight' && s.sub === 'play') break; await page.waitForTimeout(100); }
at('fight');
await page.evaluate(() => {
  const g = NOX.scene; window.__bot = makeColossusBot(g, { sigma: 0.012, miss: 0 }, {});
  const orig = g.update.bind(g); g.update = (dt) => { window.__bot.tick(); const p = g.player; if (p.alive && p.hp < p.maxHp * 0.45) p.hp = p.maxHp; return orig(dt); };
});
const shots = {}; let nudged1 = false, nudged2 = false, ended = false;
const T0 = Date.now();
while (Date.now() - T0 < 60000) {
  const s = await page.evaluate(() => { const g = NOX.scene, b = g.boss; const tx = g.fx.texts.map((t) => t.str); return { ph: b.phase, st: b.state, hp: b.hp, max: b.maxHp, stats: { ...b.stats }, ex: b.exposure(), texts: tx, cueT: b.cueT, banner: g.bannerData && g.bannerData.title, sub: g.sub }; });
  const now = (Date.now() - tCtx) / 1000;
  if (s.texts.includes('RESIST') && !shots.resist) { shots.resist = 1; at('resist'); await shot('v065-resist'); }
  if (s.stats.perfect >= 1) at('perfect');
  if (s.stats.perfect >= 1 && s.ex === 'vent' && !shots.vent) { shots.vent = 1; await shot('v065-perfect-vent'); }
  if (s.texts.some((t) => t.startsWith('CRIT')) && !shots.crit) { shots.crit = 1; at('crit'); await shot('v065-crit-punish'); }
  if (s.ph === 1 && s.stats.vents >= 1 && s.stats.punishDmg > 0 && !nudged1 && s.ex !== 'vent') { nudged1 = true; await page.evaluate(() => { const b = NOX.scene.boss; b.hp = Math.min(b.hp, b.maxHp * 0.515); }); }
  if (s.ph === 2 && s.st === 'transform') { at('phase2'); if (!shots.p2) { shots.p2 = 1; await shot('v065-phase2'); } }
  if (s.ph === 2 && s.st === 'fight' && s.stats.vents >= 2 && !nudged2 && s.ex !== 'vent') { nudged2 = true; await page.evaluate(() => { const b = NOX.scene.boss; b.hp = Math.min(b.hp, b.maxHp * 0.265); }); }
  if (s.ph === 3) { at('phase3'); if (s.st === 'fight' && !shots.p3) { shots.p3 = 1; await page.waitForTimeout(700); await shot('v065-meltdown-red-eyes'); } }
  if (mark.phase3 && now - mark.phase3 > 6.5) { ended = true; break; }
  if (s.sub !== 'play' && s.st !== 'transform') { if (s.sub === 'dead') break; }
  await page.waitForTimeout(80);
}
const stats = await page.evaluate(() => ({ ...NOX.scene.boss.stats, hp: NOX.scene.boss.hp, phase: NOX.scene.boss.phase, hpPlayer: NOX.scene.player.hp }));
const tEnd = (Date.now() - tCtx) / 1000;
const vid = page.video(); await ctx.close(); const raw = await vid.path();
const start = Math.max(0, (mark.roar ? mark.roar - 1.2 : mark.fight - 2)), dur = Math.min(26, tEnd - start);
execFileSync('ffmpeg', ['-y', '-ss', start.toFixed(2), '-i', raw, '-t', dur.toFixed(2), '-c:v', 'libvpx-vp9', '-b:v', '1.2M', '-an', `${OUT}/colossus-v065-demo.webm`], { stdio: 'ignore' });
console.log(JSON.stringify({ mark, stats, errs: errs.slice(0, 5), trimStart: +start.toFixed(1), dur: +dur.toFixed(1), ended }, null, 1));
await browser.close();
