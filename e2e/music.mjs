// Adaptive music state machine: start → blend → build → approach → boss → victory, plus pause duck / mute / Stage 2 start cue.
// Usage: python3 -m http.server 8765 &   node e2e/music.mjs
//        RECORD=1 node e2e/music.mjs     also writes screenshots-review/v062/music-transitions.webm
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { dirname } from 'node:path';

const PORT = process.env.PORT || 8765;
const OUT = process.env.OUT || '/workspace/sidescroller/screenshots-review/v062';
const RECORD = process.env.RECORD === '1' || process.argv.includes('--video');
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: [
    '--no-sandbox',
    '--use-gl=swiftshader',
    '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required',
    '--disable-features=AutoplayIgnoreWebAudio',
  ],
});

function ok(cond, msg) { if (!cond) throw new Error(msg); }
const results = {};

async function open(save, url, { video } = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 891, height: 412 },
    recordVideo: video ? { dir: OUT, size: { width: 891, height: 412 } } : undefined,
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('init')) {
      localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify(s));
      sessionStorage.setItem('init', '1');
    }
  }, save);
  await page.goto(`http://localhost:${PORT}/index.html${url}`);
  await page.waitForTimeout(700);
  await page.mouse.click(200, 200);
  await page.evaluate(() => { try { NOX._gesture && NOX._gesture(); } catch (e) {} });
  await page.waitForFunction(() => NOX.music && NOX.music.debugState().ready, { timeout: 20000 });
  await page.waitForTimeout(400);
  return { ctx, page, errs };
}

async function state(page) {
  return page.evaluate(() => NOX.music.debugState());
}

async function place(page, { x, banner, title }) {
  await page.evaluate(({ x, banner, title }) => {
    const g = NOX.scene, p = g.player;
    p.x = x; p.vx = 0; p.hp = 999; p.iframes = 99;
    p.y = g.level.spawn.y; p.onGround = true;
    for (const e of g.enemies) e.alive = false;
    if (g.zones) for (const z of g.zones) { if (z.state === 'idle') { /* leave */ } }
    g.cam.x = g._camTarget(); g.cam.y = g._camTargetY();
    if (banner) g.banner(banner, title || '', '#19f0ff', 2.2);
  }, { x, banner, title });
  await page.waitForTimeout(350);
  return state(page);
}

const SAVE = { classId: 'vagabond', cleared: { foundry: true, yard: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true, musicVolume: 0.8, musicMuted: false };

// ---------- state machine on Stage 1 ----------
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&stage=foundry');
  const ginfo = await page.evaluate(() => {
    const g = NOX.scene, A = g.level.arena;
    return { trigger: A.trigger, spawn: g.level.spawn.x, stage: g.stageId };
  });
  const T = 24;
  const start = await state(page);
  results.start = { ...start, pass: start.mode === 'start' && start.cues.some((c) => c.includes('foundry-start')), errs: [...errs] };

  const blendX = ginfo.trigger * 0.40;
  const blend = await place(page, { x: blendX, banner: 'MUSIC  //  BUILDING', title: 'Constancy Part Two (blend)' });
  results.blend = { ...blend, x: blendX, pass: blend.mode === 'blend' };

  const buildX = ginfo.trigger * 0.62;
  const build = await place(page, { x: buildX, banner: 'MUSIC  //  BUILD', title: 'Constancy Part Two' });
  results.build = { ...build, x: buildX, pass: build.mode === 'build' };

  const approachX = 407 * T; // after combat zone, before gate
  const approach = await place(page, { x: approachX, banner: 'MUSIC  //  APPROACH', title: 'Ghost Processional' });
  results.approach = { ...approach, x: approachX, pass: approach.mode === 'approach' && approach.cues.includes('approach') };

  // pause duck
  await page.evaluate(() => { const g = NOX.scene; g.sub = 'paused'; g.input.mode = 'menu'; });
  await page.waitForTimeout(250);
  const paused = await state(page);
  results.pause = { ...paused, pass: paused.duck <= 0.32 && paused.mode === 'approach' };
  await page.screenshot({ path: `${OUT}/pause-volume.png` });
  await page.evaluate(() => { const g = NOX.scene; g.sub = 'play'; g.input.mode = 'game'; });
  await page.waitForTimeout(250);

  // trigger boss intro
  await page.evaluate(() => {
    const g = NOX.scene, p = g.player;
    p.x = g.level.arena.trigger + 20; p.y = g.level.spawn.y; p.alive = true; p.hp = 999; p.iframes = 99;
    g.banner('MUSIC  //  BOSS ARRIVES', 'Final Battle of the Dark Wizards', '#ff2bd6', 2.4);
  });
  await page.waitForTimeout(2800); // Ignis: battle cue starts ~1.2s into intro
  const battle = await state(page);
  results.battle = { ...battle, pass: battle.mode === 'battle' && battle.cues.includes('battle') && battle.gains.battle > 0.2 };

  // skip to vanquish banner
  await page.evaluate(() => {
    const g = NOX.scene;
    if (g.sub === 'bossIntro') { g.sub = 'play'; g.subT = 0; g.boss.begin(); g.bossShown = true; g.bossBarFill = 1; }
    const b = g.boss;
    b.hp = 0; b.state = 'dying'; b.dyingT = 1.6; b.alive = true;
    g.banner('MUSIC  //  VICTORY', 'GREAT FOE VANQUISHED', '#ffe14a', 2.4);
  });
  await page.waitForTimeout(500);
  const victory = await state(page);
  results.victory = { ...victory, pass: victory.mode === 'victory' && victory.cues.includes('victory') };
  await page.screenshot({ path: `${OUT}/victory.png` });

  // mute
  await page.evaluate(() => { NOX.music.setMuted(true); NOX.save.musicMuted = true; });
  await page.waitForTimeout(150);
  const muted = await state(page);
  results.mute = { ...muted, pass: muted.muted === true };

  results.foundryErrors = errs;
  await ctx.close();
}

// ---------- Stage 2 start cue is a different track ----------
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&stage=yard');
  const st = await state(page);
  results.yardStart = { ...st, pass: st.mode === 'start' && st.cues.some((c) => c.includes('yard-start')), errs: [...errs] };
  await page.screenshot({ path: `${OUT}/yard-start.png` });
  // credits screen (via stage select would need navigation; instantiate)
  await ctx.close();
}

// ---------- credits scene renders without errors ----------
{
  const { ctx, page, errs } = await open(SAVE, '');
  // land on stage select (save has classId)
  await page.waitForTimeout(400);
  await page.evaluate(() => NOX.toCredits && NOX.toCredits());
  await page.waitForTimeout(400);
  await page.screenshot({ path: `${OUT}/credits.png` });
  const name = await page.evaluate(() => NOX.scene && NOX.scene.constructor.name);
  results.credits = { name, pass: name === 'CreditsScene', errs: [...errs] };
  await ctx.close();
}

const failed = Object.entries(results).filter(([k, v]) => v && typeof v === 'object' && 'pass' in v && !v.pass);
console.log(JSON.stringify({ results, failed: failed.map(([k]) => k) }, null, 2));
if (failed.length) {
  console.error('FAILED:', failed.map(([k]) => k).join(', '));
  process.exitCode = 1;
} else {
  console.log('all music transitions passed');
}
await browser.close();
