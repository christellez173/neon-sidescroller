// Scrap Colossus balance sim (v0.6.4). Headless, deterministic fast-forward: steps the REAL game loop at 60 Hz in-page
// (no rendering) while a rules-aware bot plays through input. The bot is a "perfect play" bot:
//   - stands just outside each telegraphed strike, then dashes INTO it inside the perfect-dodge window (-> VENT),
//   - jumps shockwaves/cars, avoids slag markers, punishes VENT / OPEN windows with sword, chips with blaster while ARMORED.
// `sigma` = timing error (seconds, gaussian) on the dash press; `miss` = chance it fails to react to a given strike.
// Usage: PORT=8812 node e2e/bosssim.mjs [--n 6] [--classes vagabond,striker,naked,halberd,samurai,knight] [--sigma 0.015] [--miss 0] [--lv 1] [--max 420] [--json out.json]
import { chromium } from 'playwright-core';
import fs from 'fs';
const arg = (k, d) => { const i = process.argv.indexOf('--' + k); return i > 0 ? process.argv[i + 1] : d; };
const N = +arg('n', 6), CLASSES = arg('classes', 'vagabond,striker,naked,halberd,samurai,knight').split(','), SIGMA = +arg('sigma', 0.015), MISS = +arg('miss', 0), LV = +arg('lv', 1), MAXT = +arg('max', 420);
const PORT = process.env.PORT || 8765, JSON_OUT = arg('json', '');
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 } })).newPage();
const errs = []; page.on('pageerror', (e) => errs.push(e.message));
await page.goto(`http://localhost:${PORT}/index.html?play=1&stage=yard`); await page.waitForTimeout(1200);
await page.addScriptTag({ path: new URL('./colossusbot.js', import.meta.url).pathname });

const AB = { nopursuit: process.argv.includes('--nopursuit'), noarena: process.argv.includes('--noarena'), dis: Object.fromEntries((arg('dis', '') || '').split(',').filter(Boolean).map((k) => [k, true])) };
await page.evaluate(async (AB) => {   // A/B switches for the v0.6.6 pursuit AI / Furnace Hall hazards (no-ops on older builds)
  try { const m = await import('/js/soulsboss.js'); if (m.COLOSSUS_PURSUIT) m.COLOSSUS_PURSUIT.off = AB.nopursuit; const f = await import('/js/furnace.js'); f.FURNACE.off = AB.noarena; f.FURNACE.dis = AB.dis; } catch (e) { /* pre-0.6.6 build */ }
}, AB);
const episode = (cfg) => page.evaluate((cfg) => {
  // ---- seeded RNG
  let sd = cfg.seed >>> 0; Math.random = () => { sd = (sd + 0x6D2B79F5) >>> 0; let t = sd; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  NOX.frame = () => {};     // stop the realtime loop; we step manually
  NOX.save.classId = cfg.cls; NOX.save.cleared = { foundry: true }; NOX.save.unlocked = ['blaster', 'plasma', 'arc']; NOX.save.chargeShot = true;
  NOX.startStage('yard', { startAtBoss: true });
  const g = NOX.scene, inp = NOX.input, p = g.player, A = g.level.arena, DT = 1 / 60;
  if (cfg.lv > 1) { p.prog.lv = cfg.lv; p.applyLevel(); p.hp = p.maxHp; }
  p.x = A.trigger + 40; p.y = A.floorY - p.h;
  inp.mode = 'game'; inp.releaseAll();
  let step = 0; const center = (e) => ({ x: e.x + e.w / 2, y: e.y + e.h / 2 });
  // intro
  let guard = 0; while ((!g.boss || g.boss.state !== 'fight' || g.sub !== 'play') && guard++ < 60 * 20) { g.update(DT); step++; }
  const b = g.boss; if (!b || b.state !== 'fight') return { error: 'boss never started', sub: g.sub };
  const res = { cls: cfg.cls, seed: cfg.seed, result: 'TIMEOUT', t: 0, hpLost: 0, hits: 0, maxHp: p.maxHp, phaseT: {}, strikes: 0, dashed: 0, spiked: 0 };
  let lastHp = p.hp, t0 = g.runTime, lastPhase = 1;
  const F = g.arenaFx, hz0 = () => F ? { ...F.stats } : {}; let hzLast = hz0(), bx0 = b.x; res.bossTravel = 0;
  const bot = makeColossusBot(g, cfg, res);
  let hurtSrc = '';
  { const oh = p.hurt.bind(p); p.hurt = (...a) => { const st = (new Error().stack || '').split('\n')[2] || ''; const m = st.match(/js\/(\w+)\.js:(\d+)/); hurtSrc = m ? m[1] + ':' + m[2] : ''; return oh(...a); }; }
  { const od = p.die.bind(p); p.die = (g2, fall) => { const ac = b.act; res.deathBy = (fall ? 'FALL ' : '') + (ac ? ac.name + ':' + (ac.s.rec ? 'rec' : ac.s.hit || ac.s.air ? 'strike' : 'wind') : 'idle') + ' x=' + Math.round(p.x) + ' y=' + Math.round(p.y) + ' hp=' + Math.round(lastHp) + ' prs=' + g.projectiles.filter((q) => q.team === 'enemy').map((q) => q.kind).join('+') + ' haz=' + JSON.stringify(F ? F.snapshot().vents : ''); return od(g2, fall); }; }
  while (step < 60 * cfg.max) {
    const pc0 = center(p);
    if (p.hp < lastHp - 1e-6 && p.alive) {
      res.hpLost += lastHp - p.hp; res.hits++;
      const ac = b.act, near = g.projectiles.filter((q) => q.team === 'enemy').map((q) => q.kind).slice(0, 2).join('+');
      const hzNow = hz0(), hz = Object.keys(hzNow).find((k) => hzNow[k] > (hzLast[k] || 0)); hzLast = hzNow;
      if (hz && cfg.dbg) (res.hz = res.hz || []).push({ hz, pst: p.state, act: p.action, prevState: res._ps, pdx: Math.round(pc0.x - center(b).x), px: Math.round(pc0.x), bact: b.act && b.act.name, vents: F.vents.map((v) => v.st + ':' + Math.round(v.x)) });
      const who = hz ? 'HAZ:' + hz.replace('Hits', '') + '/ph' + b.phase : (ac ? ac.name + (ac.s.rec ? ':rec' : ac.s.hit || ac.s.air ? ':strike' : ':wind') : (b.stagger > 0 ? 'vent' : 'idle') + (hurtSrc ? '[' + hurtSrc + ']' : '')) + (near ? '/' + near : '') + '/ph' + b.phase + (g.enemies.some((e) => e.alive && e.scrapDrone) ? '/drone' : '');
      (res.hitBy = res.hitBy || []).push(who);
      (res.dbg = res.dbg || []).push({ who, stg: +b.stagger.toFixed(2), cg: +(b.contactGrace||0).toFixed(2), anim: b.anim, bst: b.state, pvx: Math.round(p.vx), vents: b.stats.vents, idleT: +b.idleT.toFixed(2), nm: b.nextMove && b.nextMove.name, pst: p.state, pdx: Math.round(pc0.x - center(b).x), prs: g.projectiles.filter((q) => q.team === 'enemy').map((q) => [q.kind, Math.round(q.x - pc0.x), Math.round(q.vx)]), step: b.act ? b.act.i : -1, t: +(g.runTime - t0).toFixed(2) });
    } lastHp = p.hp;
    if (p.hp < lastHp - 1e-6 && !p.alive) { res.hpLost += lastHp - p.hp; res.hits++; (res.hitBy = res.hitBy || []).push('FATAL:' + (b.act ? b.act.name + ':' + (b.act.s.rec ? 'rec' : b.act.s.hit || b.act.s.air ? 'strike' : 'wind') : 'idle')); lastHp = p.hp; }
    if (g.sub === 'dead' || !p.alive) { res.result = 'LOST'; break; }
    if (g.sub === 'weaponGet' || !b.alive || b.state === 'dying') { res.result = 'WON'; break; }
    if (g.sub !== 'play') { g.update(DT); step++; continue; }
    if (b.phase !== lastPhase) { lastPhase = b.phase; res['phase' + b.phase + 'At'] = +(g.runTime - t0).toFixed(1); }
    bot.tick(); res._ps = p.state + '/' + p.action + '/' + (NOX.input.keys.left ? 'L' : NOX.input.keys.right ? 'R' : '-');
    g.update(DT); step++;
    res.bossTravel += Math.abs(b.x - bx0); bx0 = b.x;
    if (cfg.dbg && b.act && b.act.zone0 !== undefined && b.act.logK !== b.act.i) { b.act.logK = b.act.i; (res.sl = res.sl || []).push(`${b.act.name}#${b.act.i} t=${(g.runTime - t0).toFixed(2)} zone0=${b.act.zone0} pst=${p.state} pst_t=${p.stateTime.toFixed(2)} stepT=${b.act.t.toFixed(3)} perfected=${!!b.act.perfected} pdx=${Math.round(center(p).x - center(b).x)}`); }
  }
  inp._release('dash'); inp.releaseAll();
  res.t = +(g.runTime - t0).toFixed(1); if (res.result === 'LOST') res.hpLost = Math.max(res.hpLost, res.maxHp); res.bossHpLeft = Math.round(b.hp); res.boss = { ...b.stats }; res.phase = b.phase;
  for (const k of Object.keys(res.boss)) if (typeof res.boss[k] === 'number') res.boss[k] = +res.boss[k].toFixed(1);
  res.hpLost = +res.hpLost.toFixed(1);
  res.bossTravel = Math.round(res.bossTravel); res.arena = F ? F.snapshot().stats : null;
  return res;
}, cfg);

const all = [];
for (const cls of CLASSES) {
  for (let i = 0; i < N; i++) {
    const r = await episode({ nohaz: process.argv.includes('--botnohaz'), cls, seed: 1000 + i * 77, sigma: SIGMA, miss: MISS, lv: LV, max: MAXT, dbg: process.argv.includes('--dbg') });
    all.push(r);
    console.log(`${cls.padEnd(9)} #${i} ${r.result.padEnd(7)} t=${String(r.t).padStart(6)}s bossLeft=${String(r.bossHpLeft).padStart(4)} ph=${r.phase} hits=${r.hits} hpLost=${r.hpLost}/${r.maxHp} travel=${r.bossTravel}px death=[${r.deathBy || ''}] hitBy=[${(r.hitBy||[]).join(' ')}]${process.argv.includes('--dbg') ? ' SL ' + JSON.stringify(r.sl) + ' ND ' + JSON.stringify(r.noDash) + ' DBG ' + JSON.stringify(r.dbg) : ''} strikes=${r.strikes} dashed=${r.dashed} perfect=${r.boss && r.boss.perfect} vents=${r.boss && r.boss.vents} opens=${r.boss && r.boss.opens} feints=${r.boss && r.boss.feints} chains=${r.boss && r.boss.chains}${r.error ? ' ERR ' + r.error : ''}`);
  }
}
const sum = {};
for (const cls of CLASSES) {
  const rs = all.filter((r) => r.cls === cls && !r.error), w = rs.filter((r) => r.result === 'WON');
  const avg = (a, f) => a.length ? +(a.reduce((q, r) => q + f(r), 0) / a.length).toFixed(1) : null;
  sum[cls] = { runs: rs.length, winRate: +(w.length / Math.max(1, rs.length)).toFixed(2), ttkWin: avg(w, (r) => r.t), tAll: avg(rs, (r) => r.t), hpLostWin: avg(w, (r) => r.hpLost), hpLostAll: avg(rs, (r) => r.hpLost), maxHp: rs[0] && rs[0].maxHp,
    hitsWin: avg(w, (r) => r.hits), perfect: avg(rs, (r) => r.boss.perfect), vents: avg(rs, (r) => r.boss.vents), opens: avg(rs, (r) => r.boss.opens), punishDmg: avg(rs, (r) => r.boss.punishDmg), openDmg: avg(rs, (r) => r.boss.openDmg), resistedDmg: avg(rs, (r) => r.boss.resistedDmg), p2At: avg(rs, (r) => r.phase2At || 0), p3At: avg(rs, (r) => r.phase3At || 0), travelPerMin: avg(rs, (r) => r.bossTravel / Math.max(1, r.t) * 60),
    hazHits: avg(rs, (r) => r.arena ? r.arena.ventHits + r.arena.pourHits + r.arena.geyserHits + r.arena.pitHits : 0) };
}
console.log('SUMMARY', JSON.stringify({ sigma: SIGMA, miss: MISS, lv: LV, n: N, sum }, null, 1)); if (errs.length) console.log('PAGE ERRORS', errs.slice(0, 5));
if (JSON_OUT) fs.writeFileSync(JSON_OUT, JSON.stringify({ args: { N, SIGMA, MISS, LV }, sum, all }, null, 1));
await browser.close();
