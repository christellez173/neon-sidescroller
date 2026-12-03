// Fights the souls-like boss as a VULNERABLE player (no i-frame hack): dodges telegraphs with timed dashes, punishes recoveries/staggers.
// Usage: node e2e/soulsbot.mjs [class] [seconds] [--video] [stage]
// stage: foundry (default) or yard. video: screenshots-review/v06/boss-fight-<class>.webm
import { chromium } from 'playwright-core';
import fs from 'fs';
const ARGS = process.argv.slice(2).filter((a) => a !== '--video');
const CLS = ARGS[0] || 'naked', LIMIT = +(ARGS[1] || 150) * 1000, STAGE = ARGS[2] || 'foundry', VIDEO = process.argv.includes('--video');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: 891, height: 412 }, ...(VIDEO ? { recordVideo: { dir: '/tmp/vid2', size: { width: 891, height: 412 } } } : {}) });
const page = await ctx.newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
await page.addInitScript((id) => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id, cleared: { foundry: true } })), CLS);
await page.goto('http://localhost:'+(process.env.PORT||8765)+'/index.html?play=1&boss=1&stage='+STAGE); await page.waitForTimeout(800);
await page.evaluate(() => { const A = NOX.scene.level.arena; const g = NOX.scene; g.player.x = A.trigger + 32; g.player.y = A.floorY - g.player.h; g.cam.x = g._camTarget(); g.cam.y = g._camTargetY(); });
const k = page.keyboard; const t0 = Date.now(); let hits = 0, lastHp = null, perfect = 0, staggers = 0, wasStag = false, phase2At = null;
const tap = async (key, ms = 60) => { await k.down(key); await page.waitForTimeout(ms); await k.up(key); };
let moving = null; const move = async (dir) => { if (moving === dir) return; if (moving) await k.up(moving); moving = dir; if (dir) await k.down(dir); };
let lastDash = 0, res = null;
while (Date.now() - t0 < LIMIT) {
  const s = await page.evaluate(() => { const g = NOX.scene, p = g.player, b = g.boss; if (!b) return { sub: g.sub }; const a = b.act, st = a && a.s;
    return { sub: g.sub, hp: p.hp, bhp: b.hp, bmax: b.maxHp, bs: b.state, ph: b.phase, stag: b.stagger, tele: b.tele, rec: !!(a && a.recovering), act: a ? a.name : null,
      rem: st ? st.d / b.speed - a.t : null, hasHit: !!(st && st.hit), air: !!(st && st.air), bx: b.x + b.w / 2, px: p.x + p.w / 2, pg: p.onGround, alive: p.alive, ppos: p.x, poise: b.poise }; });
  if (s.sub === 'dead') { res = 'DEAD'; break; }
  if (s.sub === 'weaponGet' || (s.bhp !== undefined && s.bhp <= 0 && s.bs === 'dying')) { res = 'WON'; if (s.sub === 'weaponGet') break; }
  if (s.hp === undefined || s.bs === 'intro') { await page.waitForTimeout(100); continue; }
  if (lastHp !== null && s.hp < lastHp) hits++; lastHp = s.hp;
  if (s.stag > 0 && !wasStag) staggers++; wasStag = s.stag > 0;
  if (s.ph === 2 && phase2At === null) phase2At = Math.round((Date.now() - t0) / 1000);
  const d = s.px - s.bx, ad = Math.abs(d), toward = d > 0 ? 'ArrowLeft' : 'ArrowRight', away = d > 0 ? 'ArrowRight' : 'ArrowLeft';
  const now = Date.now();
  // --- dodge: strike imminent (hit step starting) and we're in reach / ground waves & breath
  const incoming = s.tele && s.rem !== null && s.rem < 0.22 && s.rem > 0.0 && ad < (s.act === 'breath' || s.act === 'double' ? 240 : (s.act === 'dash' || s.act === 'string' || s.act === 'charge' || s.act === 'slam' ? 180 : 140)) && now - lastDash > 350;
  if (incoming) { await move(null); await k.down(away); await tap('KeyC', 40); await k.up(away); lastDash = now; continue; }
  const wave = await page.evaluate(() => NOX.scene.projectiles.some((p) => p.team === 'enemy' && ['wave','shock','crescent','car','slag','flame'].includes(p.kind) && Math.abs(p.x - NOX.scene.player.x) < 80));
  if (wave && s.pg) { await tap('KeyZ', 160); continue; }
  const punish = s.stag > 0 || s.rec || s.act === null;
  if (s.act && !s.rec && !s.stag) {   // boss mid-attack: keep distance, shoot
    if (ad < 100) await move(away); else if (ad > 190) await move(toward); else await move(null);
    if (ad >= 100) { await tap('KeyX', 50); }
  } else if (punish) {
    if (ad > 52) await move(toward); else await move(null);
    if (ad <= 66) { await tap('KeyV', 50); await page.waitForTimeout(60); } else await tap('KeyX', 50);
  } else await move(null);
  await page.waitForTimeout(25);
}
await move(null);
const end = await page.evaluate(() => { const g = NOX.scene; return { sub: g.sub, bossHp: g.boss && g.boss.hp, playerHp: g.player.hp, lv: g.player.level }; });
console.log(JSON.stringify({ cls: CLS, stage: STAGE, result: res || 'TIMEOUT', secs: Math.round((Date.now() - t0) / 1000), hitsTaken: hits, staggers, phase2At, end, errors: errs.slice(0, 5) }));
const v = page.video(); await ctx.close();
if (VIDEO && v) { const dir = '/workspace/sidescroller/screenshots-review/v06'; fs.mkdirSync(dir, { recursive: true }); fs.copyFileSync(await v.path(), `${dir}/boss-fight-${CLS}.webm`); }
await browser.close();
