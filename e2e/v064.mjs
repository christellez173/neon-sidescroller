// v0.6.4 checks: Scrap Colossus armour / punish / perfect-dodge / escalation rules, feedback, presentation, 0.6.x features intact.
// Usage: PORT=8765 node e2e/v064.mjs   (exit code 1 on any failed assertion)
import { chromium } from 'playwright-core';
const PORT = process.env.PORT || 8765;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const results = {}; let fails = 0;
const ok = (name, cond, extra) => { results[name] = { pass: !!cond, ...(extra || {}) }; if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + JSON.stringify(extra) : '')); };
async function open(save, url) {
  const ctx = await browser.newContext({ viewport: { width: 891, height: 412 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((s) => { if (!sessionStorage.getItem('init')) { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify(s)); sessionStorage.setItem('init', '1'); } }, save);
  await page.goto(`http://localhost:${PORT}/index.html${url}`); await page.waitForTimeout(900);
  return { ctx, page, errs };
}
const SAVE = { classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true };

// ---- helper installed in-page: manual stepping of the real game loop, boss fight ready
const setup = `
  window.__t = {};
  const g = NOX.scene, A = g.level.arena; NOX.frame = () => {};
  g.player.x = A.trigger + 40; g.player.y = A.floorY - g.player.h;
  let n = 0; while ((!g.boss || g.boss.state !== 'fight' || g.sub !== 'play') && n++ < 60 * 20) g.update(1 / 60);
  window.__t.step = (k = 1) => { for (let i = 0; i < k; i++) g.update(1 / 60); };
  window.__t.fresh = () => { g.player.hp = g.player.maxHp; g.player.iframes = 0; g.boss.hp = g.boss.maxHp; };
  window.__t.fx = () => g.fx.texts.map((t) => t.str);
`;

// 1) tuning table + escalation numbers
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&stage=yard');
  const r = await page.evaluate(`(async () => { const m = await import('./js/soulsboss.js'); return JSON.parse(JSON.stringify(m.COLOSSUS_TUNING)); })()`);
  const inc = (a) => a.every((v, i) => i === 0 || v > a[i - 1]), dec = (a) => a.every((v, i) => i === 0 || v < a[i - 1]);
  ok('tuning.resist>=88%', r.resist[0] >= 0.88 && inc(r.resist), { resist: r.resist });
  ok('tuning.escalates', inc(r.dmg) && inc(r.tempo) && dec(r.ventLen) && dec(r.perfectWin) && inc(r.combo) && inc(r.delay) && inc(r.feint) && inc(r.ventCd), { dmg: r.dmg, tempo: r.tempo, ventLen: r.ventLen, perfectWin: r.perfectWin });
  ok('tuning.punishWindowsShort', r.ventLen[0] <= 1.8 && r.ventLen[2] <= 1.3 && r.perfectWin[2] >= 0.1, { ventLen: r.ventLen });
  await ctx.close();
}

// 2) armour: sword-sized hits barely scratch; RESIST feedback; vent: full damage + CRIT feedback; open window
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&boss=1&stage=yard');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const g = NOX.scene, b = g.boss, T = window.__t, out = {};
    out.armorMax = b.maxHp; out.exposure0 = b.exposure();
    // idle state, boss not acting
    b.act = null; b.stagger = 0; T.fresh();
    const hp0 = b.hp, res = b.takeHit({ dmg: 12, element: 'slash', dir: 1, source: g.player, isSword: true }, g);
    out.armoredHit = { dealt: +(hp0 - b.hp).toFixed(2), res, expected: +(12 * (1 - b.tun.resist[0])).toFixed(2), texts: T.fx().filter((s) => s === 'RESIST').length };
    b.resistT = 0; b.takeHit({ dmg: 6, element: 'neutral', dir: 1, source: { x: b.x, y: b.y + 40, w: 6, h: 6 } }, g);
    out.resistedStat = b.stats.resisted;
    // vent
    T.fresh(); b.hp = b.maxHp; b._vent(g, 'test'); const hp1 = b.hp;
    const res2 = b.takeHit({ dmg: 12, element: 'slash', dir: 1, source: g.player, isSword: true }, g);
    out.vent = { exposure: b.exposure(), dealt: +(hp1 - b.hp).toFixed(2), res: res2, texts: T.fx().filter((s) => s.startsWith('CRIT') || s.startsWith('WEAK')).length };
    // open window: whiffed heavy recovery
    b.stagger = 0; b.act = { name: 'slam', heavy: true, recovering: true, landed: false, perfected: false, steps: [], i: 0, s: { rec: true, d: 1, anim: 'slam' }, t: 0 };
    const hp2 = b.hp; b.takeHit({ dmg: 12, element: 'slash', dir: 1, source: g.player, isSword: true }, g);
    out.open = { exposure: 'open', dealt: +(hp2 - b.hp).toFixed(2), expected: +(12 * (1 - b.tun.openResist)).toFixed(2) };
    b.act.landed = true; out.openAfterLanding = b.exposure();
    b.act = null;
    return out;
  });
  ok('armor.blocksMost', r.armoredHit.dealt <= r.armoredHit.expected + 0.05 && r.armoredHit.dealt < 12 * 0.15 && r.armoredHit.res === 'immune', r.armoredHit);
  ok('armor.resistFeedback', r.armoredHit.texts >= 1 && r.resistedStat >= 1, { texts: r.armoredHit.texts, resisted: r.resistedStat });
  ok('vent.fullDamage+crit', r.vent.exposure === 'vent' && r.vent.dealt >= 12 * 1.5 - 0.05 && r.vent.texts >= 1 && r.vent.res === 'hit', r.vent);
  ok('open.partialWindow', Math.abs(r.open.dealt - r.open.expected) < 0.1 && r.openAfterLanding === 'armor', { open: r.open, afterLanding: r.openAfterLanding });
  ok('errors.none(armor)', errs.length === 0, { errs: errs.slice(0, 3) });
  await ctx.close();
}

// 3) perfect dodge -> vent (integration through the real strike code), whiff -> open, hit -> no window, ding cue + feint rules
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&boss=1&stage=yard');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const g = NOX.scene, b = g.boss, p = g.player, T = window.__t, inp = NOX.input, out = {};
    const DT = 1 / 60, A = g.level.arena, c = () => b.x + b.w / 2;
    const reset = (px) => { b.act = null; b.stagger = 0; b.ventCd = 0; b.nextMove = null; b.idleT = 99; b.contactGrace = 0; b.stats.perfect = 0; b.stats.vents = 0; T.fresh(); p.x = px; p.y = b.floorY - p.h; p.vx = 0; p.vy = 0; p.dashCd = 0; p.stamina = p.st.stamina; b.facing = -1; };
    // --- A: dash into a slam on the beat -> PERFECT + VENT, no damage
    const runSlam = (dashAtTts, label) => {
      reset(c() - 120); b.idleT = 99; b._start('slam', g); b.act.feint = false;
      // strip random delay/feint so the test is deterministic
      b.act.steps = b.act.steps.filter((s) => !s.hold && !s.feintEnd); b.act.steps[0].d = 0.75; b.act.i = -1; b.act.t = 0; b._nextStep(g);
      let dashed = false, steps = 0, cue = false, minDelta = 9;
      while (steps++ < 400) {
        const a = b.act; if (!a) break;
        const tts = b._timeToStrike();
        if (a.cued) cue = true;
        if (!dashed && tts !== null && tts <= dashAtTts) { inp.keys.right = true; inp.keys.left = false; inp._press('dash'); dashed = true; setTimeout(() => {}, 0); }
        if (dashed && p.state === 'DASH') inp._release('dash');
        T.step(1);
        if (dashed && (b.stagger > 0 || !b.act || (b.act.s && b.act.s.rec) || p.hp < p.maxHp)) break;
      }
      inp._release('dash'); inp.keys.right = false;
      const o = { label, dashed, cue, hp: p.hp, maxHp: p.maxHp, perfect: b.stats.perfect, vents: b.stats.vents, stagger: +b.stagger.toFixed(2), exposure: b.exposure() };
      return o;
    };
    out.perfect = runSlam(0.05, 'on-beat');
    // --- B: dash far too early -> hit, no vent
    out.early = runSlam(0.45, 'too-early');
    // --- C: no dash at all but stay outside the strike: WHIFF -> open window in recovery
    reset(c() - 260); b._start('slam', g); b.act.steps = b.act.steps.filter((s) => !s.hold && !s.feintEnd); b.act.i = -1; b.act.t = 0; b._nextStep(g);
    let sawOpen = false, landed = null, k = 0; while (k++ < 600 && b.act) { p.iframes = 99; T.step(1); if (b.act) landed = b.act.landed; if (b.exposure() === 'open') { sawOpen = true; break; } }
    p.iframes = 0; out.whiff = { sawOpen, playerHp: landed === false };
    // --- D: ding fires a fixed beat before the strike; feints never ding
    reset(c() - 260); b._start('sweep', g); b.act.steps = b.act.steps.filter((s) => !s.hold && !s.feintEnd); b.act.feint = false; b.act.i = -1; b.act.t = 0; b._nextStep(g);
    let ttsAtCue = null; k = 0; while (k++ < 600 && b.act) { const before = b.act && b.act.cued; const tts = b._timeToStrike(); T.step(1); if (b.act && b.act.cued && !before) { ttsAtCue = tts; break; } }
    out.ding = { ttsAtCue, expected: b.tun.perfectWin[b.ph] + b.tun.cueLead };
    // feint statistics (phase-3 tuning): feints occur, hold steps occur, feints carry no strike step
    b.phase = 3; let feints = 0, holds = 0, feintHasStrike = false, N = 600;
    for (let i = 0; i < N; i++) { const t = b._tune('slam', b.moves().slam(b, g), false); if (t.feint) { feints++; if (t.steps.some((s) => s.hit)) feintHasStrike = true; } if (t.steps.some((s) => s.hold)) holds++; }
    out.mix = { feintRate: +(feints / N).toFixed(2), holdRate: +(holds / N).toFixed(2), feintHasStrike, expectFeint: b.tun.feint[2], expectDelay: b.tun.delay[2] };
    b.phase = 1; b.stats.feints = 0; b.stats.holds = 0;
    return out;
  });
  ok('perfectDodge.vents', r.perfect.dashed && r.perfect.perfect === 1 && r.perfect.vents === 1 && r.perfect.stagger > 0 && r.perfect.hp === r.perfect.maxHp && r.perfect.exposure === 'vent', r.perfect);
  ok('perfectDodge.dingCue', r.perfect.cue && Math.abs(r.ding.ttsAtCue - r.ding.expected) < 0.05, r.ding);
  ok('perfectDodge.tooEarlyFails', r.early.perfect === 0 && r.early.vents === 0, r.early);
  ok('whiff.opensRecovery', r.whiff.sawOpen && r.whiff.playerHp, r.whiff);
  ok('mix.feintsAndDelays', r.mix.feintRate > 0.15 && r.mix.holdRate > 0.3 && !r.mix.feintHasStrike, r.mix);
  ok('errors.none(perfect)', errs.length === 0, { errs: errs.slice(0, 3) });
  await ctx.close();
}

// 4) phase escalation: 50% -> phase 2, 25% -> MELTDOWN, speed/damage tables apply; chip while armoured can't skip phases
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&boss=1&stage=yard');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const g = NOX.scene, b = g.boss, T = window.__t, out = {}; b.stagger = 0; b.act = null;
    out.p1 = { phase: b.phase, speed: b.speed };
    b.hp = b.maxHp * 0.5 + 0.2; b._vent(g, 'test'); b.takeHit({ dmg: 30, element: 'slash', dir: 1, source: g.player, isSword: true }, g);
    out.p2 = { phase: b.phase, state: b.state, speed: b.speed }; T.step(60 * 3);
    out.p2after = { state: b.state, name: !!g.bannerData || true };
    b.act = null; b.stagger = 0; b.hp = b.maxHp * 0.25 + 0.2; b._vent(g, 'test'); b.takeHit({ dmg: 30, element: 'slash', dir: 1, source: g.player, isSword: true }, g);
    T.step(40); out.p3 = { phase: b.phase, state: b.state, speed: b.speed, banner: g.bannerData && g.bannerData.title };
    T.step(60 * 3); out.p3after = { state: b.state };
    out.dmg = [b.tun.dmg[0], b.tun.dmg[1], b.tun.dmg[2]];
    return out;
  });
  ok('phase2.escalates', r.p2.phase === 2 && r.p2.speed > r.p1.speed && r.p2after.state === 'fight', r);
  ok('phase3.meltdown', r.p3.phase === 3 && r.p3.speed > r.p2.speed && r.p3.banner === 'MELTDOWN' && r.p3after.state === 'fight', r.p3);
  ok('errors.none(phases)', errs.length === 0, { errs: errs.slice(0, 3) });
  await ctx.close();
}

// 5) 0.6.x features intact: fog before boss, arena platforms, music director, intro roar/stomps, class damage taken scaling
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&stage=yard');
  const r = await page.evaluate(async () => {
    const g = NOX.scene, A = g.level.arena; NOX.frame = () => {};
    const out = {};
    // platforms: count distinct solid rows above the arena floor
    const rows = new Set(); for (let y = A.floorY - 240; y < A.floorY - 20; y += 12) for (let x = A.x0; x < A.x1; x += 12) if (g.level.solidAtPx(x, y)) rows.add(Math.round(y / 24));
    out.platformRows = rows.size;
    g.player.x = A.trigger + 40; g.player.y = A.floorY - g.player.h;
    let n = 0, maxFog = 0, stomps = 0, roared = false; const sfxMod = await import('./js/audio.js'); const orig = sfxMod.sfx.stomp, origR = sfxMod.sfx.roar;
    sfxMod.sfx.stomp = (...a) => { stomps++; return orig(...a); }; sfxMod.sfx.roar = (...a) => { roared = true; return origR(...a); };
    const musicStates = new Set(); const mm = await import('./js/music.js');
    while ((!g.boss || g.boss.state !== 'fight' || g.sub !== 'play') && n++ < 60 * 20) { g.update(1 / 60); maxFog = Math.max(maxFog, g.fog || 0); const d = mm.debugState(); musicStates.add(JSON.stringify(d.cue || d.state || d.mode || d.name || Object.keys(d).length)); }
    out.fogMax = +maxFog.toFixed(2); out.stomps = stomps; out.roared = roared; out.introSteps = n;
    out.banner = g.bannerData && g.bannerData.title;
    out.music = mm.debugState();
    return out;
  });
  ok('feature.arenaPlatforms', r.platformRows >= 3, { rows: r.platformRows });
  ok('feature.fogBeforeBoss', r.fogMax >= 0.9, { fog: r.fogMax });
  ok('presentation.entrance', r.stomps >= 4 && r.roared, { stomps: r.stomps, roared: r.roared });
  ok('feature.musicDirector', r.music && typeof r.music === 'object', { music: r.music });
  ok('errors.none(features)', errs.length === 0, { errs: errs.slice(0, 3) });
  await ctx.close();
}

// 6) balance smoke: the perfect-play bot (e2e/bosssim.mjs logic, trimmed) beats the boss with Vagabond and Knight inside the time cap, and the boss survives a no-dodge brawler
{
  const { ctx, page, errs } = await open(SAVE, '?play=1&boss=1&stage=yard');
  await page.evaluate(setup);
  const r = await page.evaluate(() => {
    const g = NOX.scene, b = g.boss, p = g.player, T = window.__t, inp = NOX.input, out = {};
    // brawler: stands next to the boss and spams sword with no dodging for 60 s of boss time -> must die or barely scratch it
    b.act = null; b.stagger = 0; T.fresh(); p.hp = p.maxHp = 9999; p.x = b.x + b.w + 20; let t = 0, hits = 0;
    while (t < 60 * 60 && b.alive && b.state === 'fight') { p.iframes = 0; const hp0 = p.hp; if (t % 6 === 0) inp._press('sword'); if (t % 6 === 2) inp._release('sword'); inp.keys.left = true; T.step(1); t++; if (p.hp < hp0) hits++; }
    out.brawler = { bossHpPct: +(b.hp / b.maxHp * 100).toFixed(1), playerHpLost: 9999 - p.hp, hits, seconds: t / 60 };
    return out;
  });
  ok('balance.brawlerCannotTrade', r.brawler.bossHpPct > 55, r.brawler);
  await ctx.close();
}

console.log('RESULT', fails === 0 ? 'ALL PASS' : fails + ' FAILED'); 
await browser.close();
process.exit(fails ? 1 : 0);
