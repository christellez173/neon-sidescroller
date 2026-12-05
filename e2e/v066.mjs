// v0.6.6 checks: FURNACE HALL arena (layout, hazards + telegraphs, damage/i-frames, ladle mover, MELTDOWN collapse, retry reset)
// and the Scrap Colossus pursuit AI (crosses the arena, faces you, vaults onto tiers, never enters the pit).
// Usage: PORT=8765 node e2e/v066.mjs   (exit code 1 on any failed assertion)
import { chromium } from 'playwright-core';
const PORT = process.env.PORT || 8765;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
let fails = 0; const results = {};
const ok = (name, cond, extra) => { results[name] = { pass: !!cond, ...(extra || {}) }; if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name + (extra ? ' ' + JSON.stringify(extra) : '')); };
async function open() {
  const ctx = await browser.newContext({ viewport: { width: 891, height: 412 } });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.addInitScript((s) => { if (!sessionStorage.getItem('init')) { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify(s)); sessionStorage.setItem('init', '1'); } },
    { classId: 'vagabond', cleared: { foundry: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true });
  await page.goto(`http://localhost:${PORT}/index.html?play=1&boss=1&stage=yard`); await page.waitForTimeout(900);
  await page.evaluate(`(async () => {
    window.__t = {}; window.__m = { F: await import('./js/furnace.js'), L: await import('./js/level.js'), S: await import('./js/soulsboss.js') };
    const g = NOX.scene, A = g.level.arena; NOX.frame = () => {};
    g.player.x = A.trigger + 40; g.player.y = A.floorY - g.player.h;
    let n = 0; while ((!g.boss || g.boss.state !== 'fight' || g.sub !== 'play') && n++ < 60 * 20) g.update(1 / 60);
    window.__t.step = (k = 1, each) => { for (let i = 0; i < k; i++) { g.update(1 / 60); if (each) each(i); } };
    window.__t.names = []; const b = g.boss, os = b._start.bind(b); b._start = (nm, gg, ch) => { window.__t.names.push(nm); return os(nm, gg, ch); };
  })()`);
  return { ctx, page, errs };
}

const { ctx, page, errs } = await open();

// 1) layout: three tiers (72 / 144 / 216 px), arena module present, hazard constants telegraph 0.5-1.2 s
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, L = g.level, F = window.__m.F.FURNACE, fy = L.arena.floorY, T = 24;
    const tierH = (c, row) => L.get(c, row) === window.__m.L.TILE_SOLID ? fy - row * T : -1;
    return { fx: !!g.arenaFx, tiers: [tierH(425, 18), tierH(429, 15), tierH(426, 12), tierH(451, 18), tierH(448, 15), tierH(450, 12)],
      warns: [F.vent.warn, F.pour.warn, F.geyser.warn, F.collapse.warn, F.conveyor.flipWarn], dmg: [F.vent.dmg, F.pour.dmg, F.geyser.dmg, F.pit.dmg],
      ladle: L.movers.length, atlas: !!(NOX.atlases && NOX.atlases.furnace) || null };
  });
  ok('arena.present', r.fx && r.ladle === 1, r);
  ok('arena.tiers72_144_216', JSON.stringify(r.tiers) === JSON.stringify([72, 144, 216, 72, 144, 216]), { tiers: r.tiers });
  ok('hazards.telegraph0.5to1.2s', r.warns.every((w) => w >= 0.5 && w <= 1.2), { warns: r.warns });
  ok('hazards.dmgBelowSpikes', r.dmg.every((d) => d > 0 && d < 0.5), { dmg: r.dmg });
}

// 2) hazard damage scales off base max HP x dmgTaken and respects i-frames; slag tiles hurt 25 %
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, out = {};
    p.hp = p.maxHp; p.iframes = 0; const h0 = p.hp;
    out.first = p.hazardHit(g, 0.15, 'VENT!', 1); out.dealt = h0 - p.hp; out.ifr = +p.iframes.toFixed(2);
    out.second = p.hazardHit(g, 0.15, 'VENT!', 1); out.dealt2 = h0 - p.hp;
    p.hp = p.maxHp; p.iframes = 0; const h1 = p.hp, L = g.level, tx = Math.floor((p.x + p.w / 2) / 24), ty = Math.floor((p.y + p.h - 1) / 24) + 1, old = L.get(tx, ty);
    L.set(tx, ty, window.__m.L.TILE_SLAG); p.spikeHit(g); L.set(tx, ty, old); out.slag = h1 - p.hp;
    out.expected = Math.round(32 * 0.15 * (p.st.dmgTaken || 1)); out.expSlag = Math.round(32 * 0.25 * (p.st.dmgTaken || 1));
    p.hp = p.maxHp; p.iframes = 0; return out;
  });
  ok('hazards.damageScales', r.first && r.dealt === r.expected, r);
  ok('hazards.respectIframes', r.second === false && r.dealt2 === r.dealt && r.ifr > 0.5, r);
  ok('hazards.slag25pct', r.slag === r.expSlag, r);
}

// 3) vent cycle: warn (>=0.8 s, no damage) -> fire hurts a player standing on it
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, F = g.arenaFx, b = g.boss, T = window.__t, v = F.vents[0];
    b.x = g.level.arena.x1 - b.w - 10; b.act = null;
    v.st = 'idle'; v.t = 0.001; F.vents[1].t = 99;
    const seen = []; let hurtInWarn = false, hurtInFire = false, warnT = 0;
    T.step(150, () => { p.x = v.x - p.w / 2; p.vx = 0; if (p.hp < p.maxHp) { if (v.st === 'warn') hurtInWarn = true; if (v.st === 'fire') hurtInFire = true; p.hp = p.maxHp; }
      if (v.st === 'warn') warnT += 1 / 60; if (seen[seen.length - 1] !== v.st) seen.push(v.st); b.x = g.level.arena.x1 - b.w - 10; });
    return { seen, hurtInWarn, hurtInFire, warnT: +warnT.toFixed(2), hits: F.stats.ventHits };
  });
  ok('vent.cycle', r.seen.join('>').startsWith('idle>warn>fire') && r.warnT >= 0.75 && !r.hurtInWarn && r.hurtInFire && r.hits >= 1, r);
}

// 4) ladle is a real moving platform: a rider is carried and stays grounded
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, F = g.arenaFx, L = F.ladle, b = g.boss, T = window.__t;
    p.iframes = 99; b.x = g.level.arena.x1 - b.w - 10;
    p.x = L.x + L.w / 2 - p.w / 2; p.y = L.y - p.h - 1; p.vx = 0; p.vy = 0;
    T.step(10); const x0 = p.x, lx0 = L.x; let grounded = 0;
    T.step(60, () => { if (p.rider === L && p.onGround) grounded++; p.hp = p.maxHp; b.x = g.level.arena.x1 - b.w - 10; });
    p.iframes = 0; return { ladleMoved: Math.round(L.x - lx0), riderMoved: Math.round(p.x - x0), grounded, feet: Math.round(p.y + p.h - L.y) };
  });
  ok('ladle.carriesRider', Math.abs(r.ladleMoved) > 15 && Math.abs(r.riderMoved - r.ladleMoved) <= 6 && r.grounded >= 55, r);
}

// 5) pursuit: from across the arena the Colossus closes in, and faces the player
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, b = g.boss, A = g.level.arena, T = window.__t;
    p.x = A.x0 + 30; p.y = A.floorY - p.h; b.x = A.x1 - b.w - 20; b.act = null; b.nextMove = null; b.idleT = 0.5; p.iframes = 0;
    const d0 = Math.abs((b.x + b.w / 2) - (p.x + p.w / 2)); let travel = 0, bx = b.x, minD = d0, faceOk = 0, faceN = 0;
    T.step(60 * 9, () => { p.hp = p.maxHp; p.iframes = 1; travel += Math.abs(b.x - bx); bx = b.x;
      const d = (p.x + p.w / 2) - (b.x + b.w / 2); minD = Math.min(minD, Math.abs(d));
      if (!b.act && Math.abs(d) > 40) { faceN++; if (Math.sign(d) === b.facing) faceOk++; } });
    // swap sides: it must turn around and follow
    p.x = A.x1 - 40; p.y = A.floorY - p.h; const bx1 = b.x; let faceOk2 = 0, faceN2 = 0;
    T.step(60 * 4, () => { p.hp = p.maxHp; p.iframes = 1; const d = (p.x + p.w / 2) - (b.x + b.w / 2); if (!b.act && Math.abs(d) > 40) { faceN2++; if (Math.sign(d) === b.facing) faceOk2++; } });
    p.iframes = 0;
    return { d0: Math.round(d0), minD: Math.round(minD), travel: Math.round(travel), faceOk, faceN, follow: Math.round(b.x - bx1), faceOk2, faceN2 };
  });
  ok('pursuit.closesDistance', r.minD < 220 && r.travel > 300, r);
  ok('pursuit.facesPlayer', r.faceN === 0 || r.faceOk / r.faceN > 0.9, r);
  ok('pursuit.followsAcross', r.follow > 100 && (r.faceN2 === 0 || r.faceOk2 / r.faceN2 > 0.9), r);
}

// 6) camping on the 216 px gantry: it vaults up to punish
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, b = g.boss, A = g.level.arena, T = window.__t, gy = 12 * 24;
    T.names.length = 0; b.vaultCd = 0; b.campT = 0;
    const put = () => { p.x = 426 * 24; p.y = gy - p.h; p.vx = 0; p.vy = 0; };
    put(); b.x = A.x1 - b.w - 60; let maxRise = 0;
    T.step(60 * 14, () => { p.hp = p.maxHp; p.iframes = 1; if (Math.abs(p.y + p.h - gy) > 2 || Math.abs(p.x - 426 * 24) > 30) put(); maxRise = Math.max(maxRise, A.floorY - (b.y + b.h)); });
    p.iframes = 0; return { names: [...new Set(T.names)], vaults: T.names.filter((n) => n === 'vault').length, maxRise: Math.round(maxRise) };
  });
  ok('pursuit.vaultsOntoTiers', r.vaults >= 1 && r.maxRise > 60, r);
}

// 7) MELTDOWN: floor collapses into TILE_SLAG, geysers run, the Colossus never stands in the pit
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, b = g.boss, A = g.level.arena, F = g.arenaFx, T = window.__t, M = window.__m;
    b.hp = b.maxHp * 0.2; b.phase = 2; b._meltdown(g);
    p.x = A.x0 + 60; p.y = A.floorY - p.h;
    const sts = []; let inPit = 0, geyserFire = 0, leaps = 0; const dbg = [];
    T.names.length = 0;
    T.step(60 * 30, (i) => { p.hp = p.maxHp; p.iframes = 1;
      if (sts[sts.length - 1] !== F.collapse.st) sts.push(F.collapse.st);
      if (i === 60 * 12) { p.x = A.x1 - 60; p.y = A.floorY - p.h; }   // cross over: it has to get across the pit
      const grounded = b.onGround && !(b.act && b.act.s && (b.act.s.air || b.act.s.vault));
      if (F.collapse.st === 'open' && grounded && b.state === 'fight' && b.x + b.w > F.pitX0 + 2 && b.x < F.pitX1 - 2) { inPit++; if (dbg.length < 12) dbg.push([i, Math.round(b.x), Math.round(b.y + b.h), b.act && b.act.name, b.act && b.act.i, b.act && Object.keys(b.act.s).join('/'), F.collapse.st, JSON.stringify(b.bounds)].join(' ')); }
      if (F.geysers.some((q) => q.st === 'fire')) geyserFire++; });
    const C = g.level.furnace, slag = [];
    for (let c = C.pit[0]; c <= C.pit[1]; c++) slag.push(g.level.get(c, A.floorY / 24) === M.L.TILE_SLAG);
    const crossed = (b.x + b.w / 2) > F.pitX1;
    p.iframes = 0;
    return { dbg, sts, slag: slag.every(Boolean), inPit, geyserFire, names: [...new Set(T.names)], crossed, bossX: Math.round(b.x) };
  });
  ok('meltdown.collapses', r.sts.filter((x) => x !== 'intact').join('>') === 'warn>drop>open' && r.slag, r);
  ok('meltdown.geysers', r.geyserFire > 20, { geyserFire: r.geyserFire });
  ok('meltdown.bossNeverInPit', r.inPit === 0, { inPit: r.inPit });
  ok('meltdown.bossCrossesPit', r.crossed, { crossed: r.crossed, names: r.names, bossX: r.bossX });
}

// 8) retry at the boss checkpoint restores the intact floor + phase-1 hazards + phase-1 boss
{
  const r = await page.evaluate(() => {
    const g = NOX.scene, A = g.level.arena, M = window.__m;
    g._retry(); const F = g.arenaFx, C = g.level.furnace, solid = [];
    for (let c = C.pit[0]; c <= C.pit[1]; c++) solid.push(g.level.get(c, A.floorY / 24) === M.L.TILE_SOLID);
    const out = { phase: F.phase, collapse: F.collapse.st, solid: solid.every(Boolean), ventIdle: F.vents.every((v) => v.st === 'idle'), cp: g.checkpoint };
    // walk back in through the fog: a fresh phase-1 Colossus
    const p = g.player; p.x = A.trigger + 40; p.y = A.floorY - p.h; let n = 0;
    while ((!g.boss || g.boss.state !== 'fight' || g.sub !== 'play') && n++ < 60 * 20) { g.update(1 / 60); p.hp = p.maxHp; }
    out.bossPhase = g.boss && g.boss.phase; out.bossHp = !!g.boss && g.boss.hp === g.boss.maxHp; out.phaseAfter = F.phase; out.collapseAfter = F.collapse.st;
    return out;
  });
  ok('retry.restoresPhase1', r.phase === 1 && r.collapse === 'intact' && r.solid && r.bossPhase === 1 && r.bossHp && r.ventIdle && r.phaseAfter === 1 && r.collapseAfter === 'intact', r);
}
ok('errors.none', errs.length === 0, { errs });
await ctx.close(); await browser.close();
console.log(fails ? `RESULT ${fails} FAILED` : 'RESULT ALL PASS');
process.exit(fails ? 1 : 0);
