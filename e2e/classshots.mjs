// Per-class sprite/gameplay check: drives real input, freezes the sim at key moments, screenshots the hero.
//   python3 -m http.server 8765 &   node e2e/classshots.mjs [vagabond|striker|naked]   -> screenshots-review/<class>-*.png
import { chromium } from 'playwright-core';
const CLS = process.argv[2] || 'vagabond';
const OUT = (process.env.OUT||'/workspace/sidescroller/screenshots-review')+'';
const URL = 'http://localhost:'+(process.env.PORT||8765)+'/index.html';
const W = 891, H = 412;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
const page = await ctx.newPage();
await page.addInitScript((id) => { try { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id })); } catch (e) {} }, CLS);
const errors = [];
page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('requestfailed', (r) => errors.push('requestfailed: ' + r.url()));
const wait = (ms) => page.waitForTimeout(ms);
const key = async (k, ms = 60) => { await page.keyboard.down(k); await wait(ms); await page.keyboard.up(k); };

await page.goto(URL + '?play=1'); await wait(1200);
await page.evaluate(() => { NOX.scene.enemies.length = 0; });   // keep the shot area free of hostiles
console.log('sprites ready:', await page.evaluate(() => import('./js/sprites.js').then((m) => Object.fromEntries(Object.entries(m.atlases).map(([k, v]) => [k, v.ready])))));

/** Wait (raf-polled) until cond() is true inside the page, then freeze the simulation so the frame can be shot. */
async function freezeWhen(src, timeout = 4000) {
  await page.waitForFunction(`(() => { const s = NOX.scene, p = s.player; if (!(${src})) return false; if (!s._u) { s._u = s.update; s.update = () => {}; } return true; })()`, null, { polling: 'raf', timeout });
}
const unfreeze = () => page.evaluate(() => { const s = NOX.scene; if (s._u) { s.update = s._u; s._u = null; } });
async function shot(name) {
  await wait(120);   // let a render frame land
  const c = await page.evaluate(() => { const s = NOX.scene, p = s.player; return { x: (p.x + p.w / 2 - s.cam.x) * NOX.scale, y: (p.y + p.h / 2 - s.cam.y) * NOX.scale }; });
  const cw = 360, ch = 240;
  const clip = { x: Math.max(0, Math.min(W - cw, c.x - cw / 2)), y: Math.max(0, Math.min(H - ch, c.y - ch / 2)), width: cw, height: ch };
  await page.screenshot({ path: `${OUT}/${CLS}-${name}.png`, clip });
  console.log('shot', name, await page.evaluate(() => { const p = NOX.scene.player; return `${NOX.scene.sub} hp=${p.hp} ${p.state}/${p.action} x=${Math.round(p.x)} y=${Math.round(p.y)}`; }));
  await unfreeze();
}
const tp = (x, y) => page.evaluate(([x, y]) => { if (NOX.scene.sub === 'dead' || !NOX.scene.player.alive) { NOX.scene._retry(); NOX.scene.enemies.length = 0; } const p = NOX.scene.player; p.x = x; p.y = y; p.vx = p.vy = 0; p.iframes = 0; NOX.scene.cam.x = NOX.scene._camTarget(); }, [x, y]);

// ---- idle
await wait(800); await freezeWhen('p.state === "IDLE" && p.onGround'); await shot('idle');
// ---- run
await tp(99 * 24, 20 * 24 - 8); await wait(300);
await page.keyboard.down('ArrowRight'); await wait(300);
await freezeWhen('p.state === "RUN" && p.vx > 120'); await shot('run');
// ---- dash (ground) while holding right
await key('KeyL', 40); await freezeWhen('p.state === "DASH" && p.stateTime > 0.06'); await shot('dash');
await page.keyboard.up('ArrowRight'); await wait(500);
// ---- 3-hit combo
await tp(100 * 24, 20 * 24 - 8); await wait(400);
await key('KeyV', 40); await freezeWhen('p.action === "SLASH_1" && p.slashT > 0.05'); await shot('combo-1'); 
await key('KeyV', 40); await freezeWhen('p.action === "SLASH_2" && p.slashT > 0.05').catch(() => {}); await shot('combo-2');
await key('KeyV', 40); await freezeWhen('p.action === "SLASH_3" && p.slashT > 0.09').catch(() => {}); await shot('combo-3');
await wait(700);
// ---- shooting (small) + muzzle flash
await key('KeyX', 40); await freezeWhen('p.shootPose > 0.12 && p.flashT > 0'); await shot('shoot');
await wait(400);
// ---- max charge release -> heavy
await page.keyboard.down('KeyX'); await wait(1900);
{ const f = freezeWhen('p.flashMax && p.flashT > 0.06'); await page.keyboard.up('KeyX'); await f; } await shot('heavy-release'); await wait(600);
// ---- jump / air dash / air slash
await tp(100 * 24, 20 * 24 - 8); await wait(300);
await page.keyboard.down('Space'); await freezeWhen('p.state === "JUMP" && p.vy < -250 && p.vy > -330'); await shot('jump'); 
await key('KeyV', 40); await freezeWhen('p.action === "AIR_SLASH" && p.slashT > 0.06').catch(() => {}); await shot('air-slash'); await page.keyboard.up('Space'); await wait(800);
await tp(100 * 24, 16 * 24); await page.keyboard.down('ArrowRight'); await key('KeyL', 40); await freezeWhen('p.state === "AIR_DASH" && p.stateTime > 0.06').catch(() => {}); await shot('air-dash'); await page.keyboard.up('ArrowRight'); await wait(900);
// ---- wall slide: 2-wide chimney between pillar 74-75 and block 78 (tiles), push into the left wall
await tp(76 * 24 + 1, 13 * 24); await page.keyboard.down('ArrowLeft');
await freezeWhen('p.state === "WALL_SLIDE" && p.stateTime > 0.25').catch(() => {}); await shot('wall-slide'); await page.keyboard.up('ArrowLeft'); await wait(300);
// ---- hurt / death
await tp(100 * 24, 20 * 24 - 8); await wait(300);
await page.evaluate(() => { const s = NOX.scene; s.player.iframes = 0; s.player.hurt(4, -1, s); });
await freezeWhen('p.state === "HURT" && p.stateTime > 0.12').catch(() => {}); await shot('hurt'); await wait(500);
await page.evaluate(() => { const s = NOX.scene; s.player.iframes = 0; s.player.die(s, false); });
await freezeWhen('p.state === "DEAD" && p.deadT > 0.25').catch(() => {}); await shot('death');
// ---- whole frame for context
await wait(1500);
await page.screenshot({ path: `${OUT}/${CLS}-fullscreen.png` });

console.log('console errors/warnings:', errors.length ? errors : 'none');
await browser.close();
process.exit(errors.length ? 1 : 0);
