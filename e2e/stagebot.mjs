// Stage-1 traversal bot: plays the whole stage from the start with real keyboard input (invulnerable),
// shooting / slashing what's in front, jumping walls, dash-jumping gaps, wall-kicking up walls.
// Passes when the boss intro starts. usage: node e2e/stagebot.mjs [class] [timeoutSec]
import { chromium } from 'playwright-core';
const CLS = process.argv[2] || 'vagabond', LIMIT = +(process.argv[3] || 600) * 1000;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const page = await (await browser.newContext({ viewport: { width: 891, height: 412 } })).newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript((id) => localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })), CLS);
await page.goto('http://localhost:'+(process.env.PORT||8765)+'/index.html?play=1'); await page.waitForTimeout(1200);
await page.evaluate(() => {
  const g = NOX.scene; g.player.hurt = () => {};   // invulnerable (spikes/shots); pits still kill -> retry
  window.__bot = { held: new Set() };
});
const held = new Set();
const key = async (k, down) => { if (down && !held.has(k)) { held.add(k); await page.keyboard.down(k); } else if (!down && held.has(k)) { held.delete(k); await page.keyboard.up(k); } };
const tap = async (k, ms = 40) => { await page.keyboard.down(k); await page.waitForTimeout(ms); await page.keyboard.up(k); };
const t0 = Date.now(); let lastX = 0, stuckT = Date.now(), deaths = 0, maxX = 0, log = [];
while (Date.now() - t0 < LIMIT) {
  const s = await page.evaluate(() => {
    const g = NOX.scene, p = g.player, L = g.level, T = 24;
    const solid = (x, y) => L.solidAtPx(x, y);
    const f = p.x + p.w + 2, feet = p.y + p.h + 2;
    const wallAhead = solid(f + 2, p.y + 6) || solid(f + 2, p.y + p.h - 4);
    const gapAhead = p.onGround && !solid(p.x + p.w + 10, feet + 2) && !solid(p.x + p.w + 34, feet + 2);
    // a platform above-ahead to hop onto (within 3 rows up, 1-3 tiles ahead)
    let ledge = false; for (let dx = 8; dx < 64 && !ledge; dx += 8) for (let dy = 24; dy <= 76; dy += 12) if (solid(f + dx, feet - dy) && !solid(f + dx, feet - dy - 12) && !solid(f + dx, feet - dy - 30)) { ledge = true; break; }
    let near = null, nd = 1e9;
    for (const e of (g.level.lockActive ? g.zoneEnemies : g.enemies)) { if (!e.alive) continue; const dx = e.x + e.w / 2 - (p.x + p.w / 2), dy = Math.abs(e.y + e.h / 2 - (p.y + p.h / 2)); if (dx > (g.level.lockActive ? -1000 : -30) && dx < 320 && dy < (g.level.lockActive ? 300 : 140) && Math.abs(dx) < nd) { nd = Math.abs(dx); near = { kind: e.kind, dx, dy, shield: e.shielded, boss: e.boss }; } }
    return { sub: g.sub, x: p.x, y: p.y, st: p.state, ground: p.onGround, wallAhead, gapAhead, ledge, near, cp: g.checkpoint, lv: p.level, zone: g.zones && g.zones.map((z) => z.state + ':' + z.wave).join(','), boss: !!g.boss, alive: p.alive };
  });
  if (s.sub === 'bossIntro' || s.boss) { log.push('BOSS REACHED'); break; }
  if (s.sub === 'dead') { deaths++; lastX = 0; log.push(`death at x=${Math.round(s.x / 24)} cp=${s.cp}`); for (const k of [...held]) await key(k, false); await page.waitForTimeout(1600); await tap('KeyZ'); await page.waitForTimeout(400); await page.evaluate(() => { NOX.scene.player.hurt = () => {}; }); continue; }
  maxX = Math.max(maxX, s.x);
  // combat: stop to fight enemies right in front during zones / shields; otherwise run-and-gun
  const n = s.near;
  const fight = n && (s.zone.includes('active') || (n.kind === 'enforcer' && n.dx < 90) || (n.kind === 'mech' && n.dx < 200) || (n.kind === 'turret' && n.dx < 160));
  if (s.zone.includes('active') && n && n.dx < 0) { await key('ArrowRight', false); await key('ArrowLeft', true); await page.waitForTimeout(60); await key('ArrowLeft', false); }
  await key('ArrowRight', !(fight && Math.abs(n.dx) < 40 && n.kind !== 'enforcer') && !(s.zone.includes('active') && n && n.dx < 0));
  if (n && n.dx < 50 && n.dy < 40) { await tap('KeyV', 30); }            // saber (breaks shields)
  else if (n && n.dy > 45 && Math.abs(n.dx) < 200 && s.ground) { await page.keyboard.down('KeyZ'); await page.waitForTimeout(200); await tap('KeyX', 30); await page.keyboard.up('KeyZ'); }
  else if (n) { await tap('KeyX', 30); }                                   // blaster
  if (s.zone.includes('active')) { /* fight, don't climb the lock walls */ }
  else if (s.wallAhead || s.st === 'WALL_SLIDE') { await tap('KeyZ', s.st === 'WALL_SLIDE' ? 60 : 160); }
  else if (s.gapAhead) { await key('ArrowRight', true); await page.keyboard.down('KeyC'); await page.waitForTimeout(40); await page.keyboard.down('KeyZ'); await page.waitForTimeout(260); await page.keyboard.up('KeyZ'); await page.keyboard.up('KeyC'); }
  else if (s.ledge && s.ground) { await tap('KeyZ', 220); }
  if (s.x > lastX + 24) { lastX = s.x; stuckT = Date.now(); }
  else if (Date.now() - stuckT > 4000) {
    log.push(`stuck at tx=${Math.round(s.x / 24)} ty=${Math.round(s.y / 24)} st=${s.st} zone=${s.zone} near=${JSON.stringify(n)}`);
    // wiggle: back off and dash-jump
    await key('ArrowRight', false); await key('ArrowLeft', true); await page.waitForTimeout(250); await key('ArrowLeft', false);
    await key('ArrowRight', true); await page.keyboard.down('KeyC'); await page.keyboard.down('KeyZ'); await page.waitForTimeout(300); await page.keyboard.up('KeyZ'); await page.keyboard.up('KeyC');
    stuckT = Date.now();
    if (log.filter((l) => l.startsWith('stuck')).length > 80) break;
  }
  await page.waitForTimeout(30);
}
const fin = await page.evaluate(() => { const g = NOX.scene; return { sub: g.sub, boss: !!g.boss, x: Math.round(g.player.x / 24), lv: g.player.level, xp: Math.round(g.player.prog.xp), time: Math.round(g.runTime) }; });
console.log(log.join('\n'));
console.log('RESULT', JSON.stringify({ ...fin, deaths, maxTx: Math.round(maxX / 24), secs: Math.round((Date.now() - t0) / 1000) }), 'errors', JSON.stringify(errors));
await browser.close();
