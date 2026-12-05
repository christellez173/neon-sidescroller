// Records the v0.6.6 FURNACE HALL demo (real-time, real game loop): fog entrance -> the Colossus crosses the hall and hunts the
// player (rules-aware bot, e2e/colossusbot.js) -> the player climbs conveyor -> bracket -> 216 px gantry and camps -> the Colossus
// VAULTS up after it -> phase 2 (ladle pours, vents, belts reverse) -> MELTDOWN floor collapse, slag pit + geysers, it leaps the pit.
// The demo player is topped up when low and the boss HP is nudged to the phase thresholds so everything fits in ~28 s.
// Usage: PORT=8765 node e2e/v066video.mjs   -> screenshots-review/v066/furnace-hall-v066-demo.webm (+ stills)
import { chromium } from 'playwright-core';
import fs from 'fs';
import { execFileSync } from 'child_process';
const PORT = process.env.PORT || 8765, OUT = '/workspace/sidescroller/screenshots-review/v066', TMP = '/tmp/v066vid';
fs.mkdirSync(OUT, { recursive: true }); fs.rmSync(TMP, { recursive: true, force: true }); fs.mkdirSync(TMP, { recursive: true });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
const tCtx = Date.now();
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, recordVideo: { dir: TMP, size: { width: 891, height: 412 } } });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript(() => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true })));
await page.goto(`http://localhost:${PORT}/index.html?play=1&boss=1&stage=yard`); await page.waitForTimeout(900);
await page.addScriptTag({ path: new URL('./colossusbot.js', import.meta.url).pathname });
await page.addScriptTag({ path: new URL('./v066director.js', import.meta.url).pathname });
await page.evaluate(() => { const g = NOX.scene, A = g.level.arena; g.player.x = A.trigger + 40; g.player.y = A.floorY - g.player.h; });
const mark = {}, gmark = {}; const now = () => (Date.now() - tCtx) / 1000;
const at = (k) => { if (!(k in mark)) { mark[k] = now(); page.evaluate(() => NOX.scene.runTime).then((v) => { gmark[k] = v; }).catch(() => {}); } };
const shots = {}; const shot = async (n) => { if (shots[n]) return; shots[n] = 1; await page.screenshot({ path: `${OUT}/${n}.png` }); };
// fog entrance + roar
for (let i = 0; i < 300; i++) {
  const s = await page.evaluate(() => ({ sub: NOX.scene.sub, st: NOX.scene.boss && NOX.scene.boss.state, t: NOX.scene.boss && NOX.scene.boss.t }));
  if (s.t > 1.5) at('entrance'); if (s.t > 2.2) await shot('v066-01-entrance-fog'); if (s.t > 4.0) at('roar'); if (s.t > 4.4) await shot('v066-02-entrance-roar');
  if (s.st === 'fight' && s.sub === 'play') break; await page.waitForTimeout(80);
}
at('fight');
await page.evaluate(() => {
  const g = NOX.scene, b = g.boss; window.__bot = makeColossusBot(g, { sigma: 0.012, miss: 0 }, {}); window.__dir = makeDirector(g, window.__bot);
  window.__trk = { travel: 0, bx: b.x, names: [], vaultAir: 0, leapPit: 0 };
  const os = b._start.bind(b); b._start = (nm, gg, ch) => { window.__trk.names.push([+g.runTime.toFixed(1), nm]); return os(nm, gg, ch); };
  const orig = g.update.bind(g);
  g.update = (dt) => { window.__dir.tick(); const p = g.player; if (p.alive && p.hp < p.maxHp * 0.45) p.hp = p.maxHp; const r = orig(dt);
    const T = window.__trk; T.travel += Math.abs(b.x - T.bx); T.bx = b.x;
    if (b.act && b.act.name === 'vault' && b.y + b.h < b.floorY - 60) T.vaultAir++;
    const F = g.arenaFx; if (F && F.pitOpen && b.act && b.act.name === 'leap' && !b.onGround && b.x + b.w > F.pitX0 && b.x < F.pitX1) T.leapPit++;
    return r; };
});
const st = () => page.evaluate(() => { const g = NOX.scene, b = g.boss, F = g.arenaFx, p = g.player;
  return { ph: b.phase, st: b.state, hp: b.hp / b.maxHp, act: b.act && b.act.name, bx: Math.round(b.x + b.w / 2), by: Math.round(b.y + b.h), px: Math.round(p.x + p.w / 2), pf: Math.round(p.y + p.h),
    mode: window.__dir.mode, dt: window.__dir.t, pour: F.pour.st, vents: F.vents.map((v) => v.st), belt: F.belt.warn, col: F.collapse.st, gey: F.geysers.some((q) => q.st === 'fire'), trk: { ...window.__trk, names: undefined }, sub: g.sub }; });
const setMode = (m) => page.evaluate((m) => window.__dir.set(m), m);
const hp = (f) => page.evaluate((f) => { const b = NOX.scene.boss; b.hp = Math.min(b.hp, b.maxHp * f); }, f);
let crossed = 0, leg = 'hunt', legT = now(), vaultSeen = 0, p2T = 0, p3T = 0;
const T0 = Date.now();
while (Date.now() - T0 < 75000) {
  const s = await st(); const t = now();
  if (s.sub === 'dead') break;
  if (leg === 'hunt') {                       // ~3.5 s: it crosses the hall and closes in while the bot dodges
    if (t - legT > 1.2) await shot('v066-03-hunt-crossing');
    if (t - legT > 3.0 && !s.act) { leg = 'climb'; legT = t; await setMode('climb'); at('climb'); }
  } else if (leg === 'climb') {
    if (s.pf === 288) { leg = 'camp'; legT = t; at('camp'); await shot('v066-04-camping-gantry'); }
    if (t - legT > 6) { leg = 'p2'; legT = t; await setMode('bot'); }
  } else if (leg === 'camp') {
    if (s.act === 'vault') { at('vault'); if (s.by < 450) { vaultSeen = 1; await shot('v066-05-vault-onto-gantry'); } }
    if ((vaultSeen && !s.act) || t - legT > 7) { leg = 'p2'; legT = t; await setMode('bot'); }
  } else if (leg === 'p2') {
    if (s.ph === 1 && t - legT > 0.6 && !s.act && s.st === 'fight') await page.evaluate(() => { const g = NOX.scene, b = g.boss; if (b.phase === 1 && !b.act) { b.hp = b.maxHp * 0.5; b._transform(g); } });
    if (s.ph === 2 && s.st === 'transform') at('phase2');
    if (s.ph === 2 && s.st === 'fight') { if (!p2T) p2T = t;
      if (s.pour === 'pour') await shot('v066-06-phase2-ladle-pour');
      if (s.vents.includes('fire')) await shot('v066-07-phase2-vent');
      if (s.belt) await shot('v066-08-phase2-belt-reverse');
      if (t - p2T > 5.5 && !s.act) { await page.evaluate(() => { const g = NOX.scene, b = g.boss; if (b.phase === 2 && !b.act && b.state === 'fight') { b.hp = b.maxHp * 0.25; b._meltdown(g); } }); } }
    if (s.ph === 3) { leg = 'p3'; legT = t; }
  } else if (leg === 'p3') {
    if (s.ph === 3) { at('meltdown'); if (s.col === 'warn') await shot('v066-09-meltdown-cracks'); if (s.col === 'drop') await shot('v066-10-meltdown-collapse');
      if (s.col === 'open' && !p3T) p3T = t;
      if (s.col === 'open' && s.gey) await shot('v066-11-pit-geysers');
      if (s.act === 'leap' && s.by < 470) await shot('v066-12-leap-over-pit');
      // if it is on our side, dash-jump the pit so the clip shows it hunting us back across (it leaps the pit, never walks in)
      if (p3T && !s.trk.leapPit && !crossed && t - p3T > 1.2 && s.mode === 'bot' && !s.act && (s.px < 10536) === (s.bx < 10536)) { crossed = 1; await setMode('cross'); at('crossPit'); }
      if (s.trk.leapPit > 0 && !mark.leapPit) at('leapPit'); if (p3T && ((mark.leapPit && t - mark.leapPit > 3.5) || t - p3T > 14)) break; }
  }
  await page.waitForTimeout(60);
}
const gEnd = await page.evaluate(() => NOX.scene.runTime);
const fin = await page.evaluate(() => ({ trk: window.__trk, dir: window.__dir.log, stats: { ...NOX.scene.boss.stats }, phase: NOX.scene.boss.phase, arena: NOX.scene.arenaFx.snapshot() }));
const tEnd = now();
const vid = page.video(); await ctx.close(); const raw = await vid.path();
const start = Math.max(0, (mark.entrance || mark.fight - 3) - 0.6), dur = tEnd - start;
// keep the whole story but cap it near 30 s: speed up the middle only if needed (setpts), never cut a set piece
// recording runs the fixed-step game slower than wall time under swiftshader: play back at true game speed
const speed = gmark.fight != null ? Math.min(1.35, Math.max(1, (tEnd - mark.fight) / Math.max(1, gEnd - gmark.fight))) : 1;   // runTime only ticks in play, so measure over the fight
execFileSync('ffmpeg', ['-y', '-ss', start.toFixed(2), '-i', raw, '-t', dur.toFixed(2), '-vf', `setpts=PTS/${speed.toFixed(3)}`, '-c:v', 'libvpx-vp9', '-b:v', '1.4M', '-an', `${OUT}/furnace-hall-v066-demo.webm`], { stdio: 'ignore' });
fs.writeFileSync(`${OUT}/demo-log.json`, JSON.stringify({ mark, gmark, gEnd, fin, errs, trimStart: +start.toFixed(1), rawDur: +dur.toFixed(1), speed: +speed.toFixed(2) }, null, 1));
console.log(JSON.stringify({ mark, travel: Math.round(fin.trk.travel), vaultAir: fin.trk.vaultAir, leapPit: fin.trk.leapPit, moves: fin.trk.names.map((x) => x.join(':')).join(' '), dir: fin.dir, errs: errs.slice(0, 5), trimStart: +start.toFixed(1), dur: +dur.toFixed(1), speed: +speed.toFixed(2) }, null, 1));
await browser.close();
