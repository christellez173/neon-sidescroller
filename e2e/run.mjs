import { chromium } from 'playwright-core';
const OUT = (process.env.OUT||'/workspace/sidescroller/screenshots-review')+'';
const URL = 'http://localhost:'+(process.env.PORT||8765)+'/index.html';
const W = 891, H = 412;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true,
  userAgent: 'Mozilla/5.0 (Linux; Android 15; SM-S938U) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36' });
const page = await ctx.newPage();
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
const cdp = await ctx.newCDPSession(page);
const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((p, i) => ({ x: p.x, y: p.y, id: p.id ?? i, radiusX: 8, radiusY: 8, force: 1 })) });
const wait = (ms) => page.waitForTimeout(ms);
const scene = () => page.evaluate(() => { const s = window.NOX.scene; return { name: s.constructor.name, sub: s.sub, px: s.player && Math.round(s.player.x), py: s.player && Math.round(s.player.y), state: s.player && s.player.state, hp: s.player && s.player.hp, boss: s.boss && { hp: s.boss.hp, state: s.boss.state, phase: s.boss.phase }, ups: s.player && [...s.player.upgrades] }; });
const btn = (id) => page.evaluate((id) => { const b = window.NOX.input.buttons.find((x) => x.id === id); return { x: b.x, y: b.y }; }, id);

await page.goto(URL); await wait(800);
await page.evaluate(() => localStorage.clear()); await page.reload(); await wait(800);
await page.screenshot({ path: OUT + '/00-stage-select.png' });
// tap stage 1 card
const sc = H / 360; await touch('touchStart', [{ x: 167 * sc, y: 176 * sc }]); await touch('touchEnd', []); await wait(600);
console.log('after tap', await scene());

// --- movement via multi-touch: stick right (left thumb) + jump/dash (right thumb)
const stick = { x: 120, y: H - 110 };
const J = await btn('jump'), D = await btn('dash'), B = await btn('shoot'), Sw = await btn('sword');
await touch('touchStart', [{ ...stick, id: 1 }]);
await touch('touchMove', [{ x: stick.x + 50, y: stick.y, id: 1 }]);
await wait(500);
console.log('running', await scene());
// dash + jump while holding stick
await touch('touchStart', [{ x: stick.x + 50, y: stick.y, id: 1 }, { ...D, id: 2 }]); await wait(60);
await touch('touchMove', [{ x: stick.x + 50, y: stick.y, id: 1 }, { ...J, id: 2 }]); await wait(250); // thumb-roll dash->jump
console.log('dash-jump', await scene());
await touch('touchEnd', [{ x: stick.x + 50, y: stick.y, id: 1 }]); await wait(400);
await touch('touchEnd', []); await wait(300);
// fire some shots + charge
for (let i = 0; i < 3; i++) { await touch('touchStart', [{ ...B, id: 3 }]); await wait(60); await touch('touchEnd', []); await wait(120); }
await touch('touchStart', [{ ...B, id: 3 }]); await wait(1200);
await page.screenshot({ path: OUT + '/01-gameplay-charging.png' });
await touch('touchEnd', []); await wait(80);
// sword combo
for (let i = 0; i < 3; i++) { await touch('touchStart', [{ ...Sw, id: 4 }]); await wait(50); await touch('touchEnd', []); await wait(140); }
console.log('after combat', await scene());

// --- keyboard: walk right to the first enforcer area, then screenshot gameplay with enemies
await page.keyboard.down('ArrowRight'); await wait(900); await page.keyboard.press('KeyX'); await wait(200); await page.keyboard.up('ArrowRight');
await page.keyboard.down('KeyV'); await page.keyboard.up('KeyV'); await wait(60);
await page.screenshot({ path: OUT + '/02-gameplay-enemies.png' });
console.log('kbd', await scene());

// --- Boss: start at boss checkpoint, walk into arena via touch stick
await page.goto(URL + '?boss=1'); await wait(700);
// collect all 4 upgrade modules by teleporting onto them (exercises pickup -> banner -> HUD)
const ups = await page.evaluate(() => NOX.scene.level.items.filter((i) => i.type === 'upgrade').map((i) => [i.x / 24, i.y / 24]));
for (const [tx, ty] of ups) { await page.evaluate(([tx, ty]) => { const p = NOX.scene.player; p.x = tx * 24 - 8; p.y = ty * 24 - 15; p.vx = p.vy = 0; p.iframes = 2; }, [tx, ty]); await wait(150); }
console.log('upgrades', JSON.stringify((await scene()).ups));
await page.evaluate(() => { const g = NOX.scene; const cp = g.level.checkpoints.find((c) => c.boss); g.player.x = cp.x; g.player.y = cp.y; g.player.vy = 0; g.cam.x = g._camTarget(); g.cam.y = g._camTargetY(); }); await wait(400);
await touch('touchStart', [{ ...stick, id: 1 }]); await touch('touchMove', [{ x: stick.x + 55, y: stick.y, id: 1 }]);
for (let i = 0; i < 40; i++) { await wait(100); const s = await scene(); if (s.sub === 'bossIntro') break; }
await touch('touchEnd', []);
await wait(500); await page.screenshot({ path: OUT + '/03-boss-warning.png' });
await wait(1500); await page.screenshot({ path: OUT + '/04-boss-intro-card.png' });
await wait(1800); console.log('boss fight', await scene());
// fight a bit: charge a shot at boss, take HUD screenshot with lock-on reticle
await touch('touchStart', [{ ...B, id: 3 }]); await wait(1600);
await page.screenshot({ path: OUT + '/05-hud-boss-fight.png' });
await touch('touchEnd', []); await wait(400);
console.log('after beam', await scene());
// open weapon wheel (hold swap)
const SW = await btn('swap');
await touch('touchStart', [{ ...SW, id: 5 }]); await wait(500);
await page.screenshot({ path: OUT + '/06-weapon-wheel.png' });
await touch('touchEnd', []); await wait(200);
// force phase 3 then finish boss to exercise the weapon-acquired flow
await page.evaluate(() => { const b = window.NOX.scene.boss; b.hp = 50; });
await page.evaluate(() => { const s = window.NOX.scene; s.boss.takeHit({ dmg: 6, element: 'neutral', dir: 1 }, s); });
await wait(1600); await page.screenshot({ path: OUT + '/07-boss-phase3.png' });
console.log('phase3', await scene());
await page.evaluate(() => { const s = window.NOX.scene; s.boss.iframe = 0; s.boss.hp = 1; s.boss.state = 'idle'; s.boss.takeHit({ dmg: 30, element: 'slash', dir: 1, isSword: true }, s); });
for (let i = 0; i < 60; i++) { await wait(100); const s = await scene(); if (s.sub === 'weaponGet') break; }
await wait(2000); await page.screenshot({ path: OUT + '/08-weapon-acquired.png' });
const saved = await page.evaluate(() => localStorage.getItem('neonOverdriveX.save.v1'));
console.log('saved', saved);
await wait(800); await touch('touchStart', [{ x: 400, y: 200 }]); await touch('touchEnd', []); await wait(600);
console.log('back to', await scene());
await page.screenshot({ path: OUT + '/09-stage-select-cleared.png' });
// reload: persistence check + plasma in game, melt the barrier
await page.goto(URL + '?play=1'); await wait(700);
const unlocked = await page.evaluate(() => window.NOX.scene.player.unlocked);
console.log('unlocked after reload', unlocked);
// death handling: drop the player into the pit
await page.evaluate(() => { const p = window.NOX.scene.player; p.x = 24 * 24 - 8; p.y = 21 * 24; p.vy = 300; });
await wait(2200); console.log('dead?', await scene());
await touch('touchStart', [{ x: 400, y: 200 }]); await touch('touchEnd', []); await wait(400);
console.log('retry', await scene());
// fps sample
const fps = await page.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
console.log('raf fps (headless swiftshader)', fps);
console.log('ERRORS', JSON.stringify(errors, null, 1));
await browser.close();
