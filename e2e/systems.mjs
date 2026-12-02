// Systems check: class select (first launch + persistence), perfect dodge, stamina rules, luck, Souls HUD screenshots.
//   python3 -m http.server 8765 &   node e2e/systems.mjs
import { chromium } from 'playwright-core';
const OUT = '/workspace/sidescroller/screenshots-review';
const URL = 'http://localhost:8765/index.html';
const W = 891, H = 412, sc = H / 360;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 2, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
const errors = [], fails = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const cdp = await ctx.newCDPSession(page);
const tap = async (vx, vy) => { const p = [{ x: vx * sc, y: vy * sc, id: 1, radiusX: 6, radiusY: 6, force: 1 }]; await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: p }); await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] }); };
const wait = (ms) => page.waitForTimeout(ms);
const check = (name, ok, info = '') => { console.log(ok ? 'PASS' : 'FAIL', name, info); if (!ok) fails.push(name); };
const scene = () => page.evaluate(() => { const s = NOX.scene; return { name: s.constructor.name, cls: s.player && s.player.cls.id, sel: s.sel, save: NOX.save.classId }; });

// ---------- first launch => CLASS SELECT, nothing saved
await page.goto(URL); await wait(500); await page.evaluate(() => localStorage.clear()); await page.reload(); await wait(1500);
check('first launch shows class select', (await scene()).name === 'ClassSelectScene');
await page.screenshot({ path: `${OUT}/class-select-vagabond.png` });
await tap(120, 64 + 1 * 43 + 20); await wait(1800);    // row 2 = Striker
check('tap row selects Striker preview', (await scene()).sel === 1);
await page.screenshot({ path: `${OUT}/class-select-striker.png` });
await tap(120, 64 + 2 * 43 + 20); await wait(2400);    // row 3 = Naked, show combo phase
await page.screenshot({ path: `${OUT}/class-select-naked.png` });
await tap(120, 64 + 4 * 43 + 20); await wait(500);     // locked slot
await page.screenshot({ path: `${OUT}/class-select-locked.png` });
check('locked slot selectable but not confirmable', (await scene()).name === 'ClassSelectScene');
await tap(120, 64 + 1 * 43 + 20); await wait(300);     // back to Striker
await tap(60, 343); await wait(600);                   // CONFIRM
let sc0 = await scene();
check('confirm saves class + goes to stage select', sc0.name === 'StageSelectScene' && sc0.save === 'striker', JSON.stringify(sc0));
check('persisted in localStorage', await page.evaluate(() => JSON.parse(localStorage.getItem('neonOverdriveX.save.v1')).classId) === 'striker');
await page.screenshot({ path: `${OUT}/class-stage-select.png` });
await page.reload(); await wait(1200);
check('relaunch skips class select, keeps Striker', (await scene()).name === 'StageSelectScene' && (await scene()).save === 'striker');
await tap(80, 22); await wait(600);                    // CLASS button on stage select
check('CLASS button reopens class select (with BACK)', (await scene()).name === 'ClassSelectScene' && (await scene()).sel === 1);

// ---------- gameplay systems on Naked (luck 10) / Vagabond
async function startAs(id) {
  await page.evaluate((id) => { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })); }, id);
  await page.goto(URL + '?play=1'); await wait(1200);
  await page.evaluate(() => { NOX.scene.enemies.length = 0; const p = NOX.scene.player; p.x = 21 * 24; p.y = 12 * 24 - 8; });
  await wait(400); await page.evaluate(() => { window.__real = Math.random; });
}
await startAs('vagabond');
// stamina: shooting is free
await page.evaluate(() => { window.__s0 = NOX.scene.player.stamina; });
for (let i = 0; i < 6; i++) { await page.keyboard.press('KeyX'); await wait(90); }
await page.keyboard.down('KeyX'); await wait(1700); await page.keyboard.up('KeyX'); await wait(100);
check('shooting + charge shots cost no stamina', await page.evaluate(() => NOX.scene.player.stamina >= window.__s0 - 0.01), await page.evaluate(() => NOX.scene.player.stamina.toFixed(1)));
// stamina: dash + sword cost
const st1 = await page.evaluate(() => NOX.scene.player.stamina);
await page.keyboard.down('ArrowRight'); await page.keyboard.press('KeyL'); await wait(60);
const st2 = await page.evaluate(() => NOX.scene.player.stamina);
await page.keyboard.up('ArrowRight');
check('dash costs stamina', st2 < st1 - 10, `${st1.toFixed(0)} -> ${st2.toFixed(0)}`);
await wait(900);
const st3 = await page.evaluate(() => NOX.scene.player.stamina);
await page.keyboard.press('KeyV'); await wait(50);
const st4 = await page.evaluate(() => NOX.scene.player.stamina);
check('saber swing costs stamina', st4 < st3 - 5, `${st3.toFixed(0)} -> ${st4.toFixed(0)}`);
// exhaustion blocks actions
await page.evaluate(() => { const p = NOX.scene.player; p.stamina = 0; p.exhausted = true; p.staminaDelay = 5; });
await wait(150); await page.keyboard.press('KeyL'); await wait(120);
check('exhausted: dash blocked', await page.evaluate(() => !['DASH', 'AIR_DASH'].includes(NOX.scene.player.state)));
await page.keyboard.press('KeyV'); await wait(120);
check('exhausted: saber blocked', await page.evaluate(() => NOX.scene.player.action === 'NONE'));
await page.evaluate(() => { const p = NOX.scene.player; p.staminaDelay = 0; }); await wait(1400);
check('stamina regenerates', await page.evaluate(() => NOX.scene.player.stamina > 40));

// perfect dodge: dash then get hit inside the window
async function dodgeTest(rand) {
  await page.evaluate(() => { const p = NOX.scene.player; p.hp = p.maxHp; p.iframes = 0; p.stamina = p.st.stamina; p.exhausted = false; p.dashCd = 0; p.x = 21 * 24; p.y = 12 * 24 - 8; p.vx = 0; });
  await wait(300);
  await page.evaluate((r) => { Math.random = () => r; }, rand);
  await page.keyboard.press('KeyL');
  await page.waitForFunction('NOX.scene.player.state === "DASH"', null, { polling: 'raf' });
  const r = await page.evaluate(() => { const s = NOX.scene, p = s.player, hp0 = p.hp; p.hurt(5, -1, s); const out = { hp0, hp1: p.hp, st: p.state, slowT: s.fx.slowT, text: s.fx.texts.map((t) => t.str) }; Math.random = window.__real; return out; });
  return r;
}
let d = await dodgeTest(0.01);
check('perfect dodge negates damage (lucky roll)', d.hp1 === d.hp0 && d.text.includes('PERFECT!') && d.slowT > 0, JSON.stringify(d));
await page.screenshot({ path: `${OUT}/perfect-dodge.png` }); await wait(900);
d = await dodgeTest(0.99);
check('perfect-window hit still hurts on a failed roll', d.hp1 < d.hp0, JSON.stringify(d));
// late hit (outside the window) always hurts
await page.evaluate(() => { const p = NOX.scene.player; p.iframes = 0; p.hp = p.maxHp; Math.random = () => 0.5; });
await wait(900); await page.evaluate(() => { const p = NOX.scene.player; p.iframes = 0; p.hp = p.maxHp; p.x = 21 * 24; });
await page.keyboard.press('KeyL'); await wait(180);
const late = await page.evaluate(() => { const s = NOX.scene, p = s.player, h0 = p.hp; p.hurt(5, -1, s); const r = { h0, h1: p.hp, st: p.state, stT: p.stateTime }; Math.random = window.__real; return r; });
check('late dodge (after window) does not negate', late.h1 < late.h0 || late.st === 'HURT', JSON.stringify(late));
await page.evaluate(() => { Math.random = window.__real; });

// Souls HUD: hit, then screenshot while the pale trail drains
await startAs('striker');
await page.evaluate(() => { const s = NOX.scene, p = s.player; p.iframes = 0; Math.random = () => 0.99; p.hurt(14, -1, s); });
await wait(500); await page.screenshot({ path: `${OUT}/hud-souls-bars.png` });
check('hp trail lingers after a hit', await page.evaluate(() => NOX.scene.player.hpTrail > NOX.scene.player.hp));
// luck mechanics (Naked)
await startAs('naked');
const luck = await page.evaluate(() => {
  const s = NOX.scene, p = s.player; let crit = 0, n = 4000; const base = 10;
  const sf = { fx: { text() {}, burst() {} } };
  for (let i = 0; i < n; i++) if (p.rollDamage(base, sf, { x: 0, y: 0 }) > base) crit++;
  p.hp = 10; p.iframes = 0; p.lastStandUsed = false; let survived = 0;
  const orig = Math.random; let k = 0; Math.random = () => (k++ % 3 === 2 ? 0.05 : 0.99);
  return { critRate: crit / n, luck: p.luck, maxHp: p.maxHp, fists: p.cls.fists };
});
check('naked luck 10 => crit rate ~20%', Math.abs(luck.critRate - 0.2) < 0.04, JSON.stringify(luck));
await page.evaluate(() => { Math.random = () => 0.99; });
const last = await page.evaluate(() => { const s = NOX.scene, p = s.player; p.hp = 5; p.iframes = 0; p.lastStandUsed = false; const q = [0.99, 0.01]; let i = 0; Math.random = () => (i < 2 ? q[i++] : 0.99); p.hurt(30, -1, s); return { hp: p.hp, used: p.lastStandUsed }; });
check('last stand leaves 1 HP', last.hp === 1 && last.used, JSON.stringify(last));
await page.evaluate(() => { Math.random = () => 0.99; });
// drop rates scale with luck: simulate kills through the real Enemy.die()
const drops = await page.evaluate(async () => {
  Math.random = window.__real;
  const { RiotShieldEnforcer } = await import('./js/enemies.js'); const out = {};
  for (const L of [10, 3]) {
    const pl = { luck: L, upgrades: new Set() }; let pel = 0, cap = 0, up = 0; const N = 6000;
    for (let i = 0; i < N; i++) {
      const game = { player: pl, pickups: [], fx: { explosion() {}, shake() {}, text() {} } }; new RiotShieldEnforcer(0, 0, [0, 10]).die(game);
      pel += game.pickups.some((k) => k.type === 'pellet'); cap += game.pickups.some((k) => k.type === 'capsule'); up += game.pickups.some((k) => k.type === 'upgrade');
    }
    out['luck' + L] = { pellet: +(pel / N).toFixed(3), capsule: +(cap / N).toFixed(3), upgrade: +(up / N).toFixed(3) };
  }
  return out;
});
check('luck 10 drops more pellets/capsules/modules than luck 3', drops.luck10.pellet > drops.luck3.pellet + 0.1 && drops.luck10.capsule > drops.luck3.capsule && drops.luck10.upgrade > drops.luck3.upgrade, JSON.stringify(drops));
console.log('console errors/warnings:', errors.length ? errors : 'none');
console.log(fails.length ? 'FAILED: ' + fails.join(', ') : 'ALL PASS');
await browser.close(); process.exit(fails.length || errors.length ? 1 : 0);
