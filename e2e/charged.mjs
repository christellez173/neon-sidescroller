// Charged-blast VFX screenshots per class, plus a short Naked max-release GIF/WebM.
//   python3 -m http.server 8765 &   node e2e/charged.mjs
import { chromium } from 'playwright-core';
import { spawnSync } from 'node:child_process';
import { mkdirSync, rmSync } from 'node:fs';

const OUT = '/workspace/sidescroller/screenshots-review';
const URL = 'http://localhost:8765/index.html';
const W = 891, H = 412;
const CLASSES = process.argv[2] ? [process.argv[2]] : ['vagabond', 'striker', 'naked'];

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });

async function run(CLS, { gif } = {}) {
  const ctx = await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
  const page = await ctx.newPage();
  await page.addInitScript((id) => { try { localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify({ classId: id, chargeShot: true })); } catch (e) {} }, CLS);
  const errors = [];
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text()); });
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  const wait = (ms) => page.waitForTimeout(ms);

  await page.goto(URL + '?play=1'); await wait(1000);
  await page.evaluate(() => { NOX.scene.enemies.length = 0; });
  const ready = await page.evaluate(() => import('./js/beamvfx.js').then((m) => m.vfxReady()));
  console.log(CLS, 'vfx ready:', ready);

  async function freezeWhen(src, timeout = 5000) {
    await page.waitForFunction(`(() => { const s = NOX.scene, p = s.player; if (!(${src})) return false; if (!s._u) { s._u = s.update; s.update = () => {}; } return true; })()`, null, { polling: 'raf', timeout });
  }
  const unfreeze = () => page.evaluate(() => { const s = NOX.scene; if (s._u) { s.update = s._u; s._u = null; } });
  async function shot(name, { full } = {}) {
    await wait(80);
    const c = await page.evaluate(() => {
      const s = NOX.scene, p = s.player;
      const pr = s.projectiles.find((q) => q.kind === 'max' || q.kind === 'mid');
      const x = ((pr ? pr.x : p.x + p.w / 2) * 0.65 + (p.x + p.w / 2) * 0.35 - s.cam.x) * NOX.scale;
      const y = (p.y + p.h / 2 - s.cam.y) * NOX.scale;
      return { x, y };
    });
    const cw = 420, ch = 240;
    const clip = { x: Math.max(0, Math.min(W - cw, c.x - cw * 0.35)), y: Math.max(0, Math.min(H - ch, c.y - ch / 2)), width: cw, height: ch };
    const path = `${OUT}/charged-${CLS}-${name}.png`;
    await page.screenshot({ path, clip: full ? undefined : clip });
    console.log('shot', path, await page.evaluate(() => {
      const s = NOX.scene, p = s.player;
      const pr = s.projectiles.find((q) => q.team === 'player');
      return `${p.state}/${p.action} tier=${p.charging ? p.chargeTier() : '-'} charge=${p.charge.toFixed(2)} flash=${p.flashT.toFixed(2)} heavy=${p.heavyT.toFixed(2)} pr=${pr ? pr.kind + '@' + Math.round(pr.x) : 'none'} vfx=${s.fx.anims.length}`;
    }));
    await unfreeze();
  }
  const tp = (x, y) => page.evaluate(([x, y]) => {
    if (NOX.scene.sub === 'dead' || !NOX.scene.player.alive) { NOX.scene._retry(); NOX.scene.enemies.length = 0; }
    const p = NOX.scene.player; p.x = x; p.y = y; p.vx = p.vy = 0; p.iframes = 0; p.cool = 0;
    NOX.scene.cam.x = NOX.scene._camTarget(); NOX.scene.projectiles = [];
  }, [x, y]);

  await tp(100 * 24, 20 * 24 - 8); await wait(300);

  // hold charge through all tiers
  await page.keyboard.down('KeyX');
  await freezeWhen('p.action === "CHARGING" && p.chargeTier() === 0 && p.charge > 0.38').catch(() => {});
  await shot('tier0');
  await page.keyboard.down('KeyX');
  await freezeWhen('p.charging && p.chargeTier() === 1').catch(() => {});
  await shot('tier1');
  await page.keyboard.down('KeyX');
  await freezeWhen('p.charging && p.chargeTier() === 2').catch(() => {});
  await shot('max');

  // release
  {
    const f = freezeWhen('p.flashMax && p.flashT > 0.06 && s.projectiles.some((q) => q.kind === "max")');
    await page.keyboard.up('KeyX');
    await f.catch(async () => { await wait(80); });
  }
  await shot('release');

  // let hit-stop end, then catch the beam well in front of the hero
  await page.evaluate(() => { NOX.scene.fx.hitstop = 0; NOX.scene.fx.flash = 0; });
  await freezeWhen('s.projectiles.some((q) => q.kind === "max" && Math.abs(q.x - (p.x + p.w / 2)) > 70)', 2500).catch(() => {});
  await shot('beam');

  // place a visible impact a short way in front of the hero (VFX only; does not change gameplay)
  await page.evaluate(async () => {
    const s = NOX.scene, p = s.player;
    const pr = s.projectiles.find((q) => q.kind === 'max' || q.kind === 'mid');
    const x = (pr ? pr.x : p.x + p.w / 2 + p.facing * 80);
    const y = (pr ? pr.y : p.y + 13);
    const { spawnImpact } = await import('./js/beamvfx.js');
    spawnImpact(s.fx, x, y, 2, !!(pr && pr.flick));
    if (pr) { pr.x = x; pr.y = y; }
  });
  await wait(50);
  await freezeWhen('s.fx.anims.length > 0 || s.fx.particles.some((p) => p.ring)', 1500).catch(() => {});
  await shot('impact');
  await unfreeze();
  await page.keyboard.up('KeyX');

  if (gif) {
    // second max release, record frames for a short clip
    await tp(97 * 24, 20 * 24 - 8); await wait(250);
    await page.keyboard.down('KeyX');
    await page.waitForFunction(() => { const p = NOX.scene.player; return p.charging && p.chargeTier() === 2; }, null, { timeout: 4000 }).catch(() => {});
    const dir = `${OUT}/_gif-${CLS}`;
    rmSync(dir, { recursive: true, force: true }); mkdirSync(dir, { recursive: true });
    const f = freezeWhen('p.flashMax && s.projectiles.some((q) => q.kind === "max")', 2000);
    await page.keyboard.up('KeyX');
    await f.catch(() => {});
    await unfreeze();
    // capture ~1.2s at 20 fps
    for (let i = 0; i < 24; i++) {
      const clip = { x: 80, y: 40, width: 560, height: 280 };
      await page.screenshot({ path: `${dir}/f${String(i).padStart(3, '0')}.png`, clip });
      await wait(50);
    }
    const webm = `${OUT}/charged-naked.webm`;
    const gifPath = `${OUT}/charged-naked.gif`;
    const ff = spawnSync('ffmpeg', ['-y', '-framerate', '20', '-i', `${dir}/f%03d.png`,
      '-c:v', 'libvpx-vp9', '-pix_fmt', 'yuv420p', '-b:v', '0', '-crf', '32', webm], { encoding: 'utf8' });
    if (ff.status !== 0) console.log('webm ffmpeg', ff.stderr?.slice(-400));
    const fg = spawnSync('ffmpeg', ['-y', '-framerate', '20', '-i', `${dir}/f%03d.png`,
      '-vf', 'scale=560:-1:flags=neighbor,split[s0][s1];[s0]palettegen=max_colors=64[p];[s1][p]paletteuse=dither=none',
      gifPath], { encoding: 'utf8' });
    if (fg.status !== 0) console.log('gif ffmpeg', fg.stderr?.slice(-400));
    rmSync(dir, { recursive: true, force: true });
    console.log('wrote', webm, gifPath);
  }

  console.log(CLS, 'console errors/warnings:', errors.length ? errors : 'none');
  await ctx.close();
  return errors;
}

const all = [];
for (const id of CLASSES) all.push(...await run(id, { gif: id === 'naked' }));
await browser.close();
console.log('ALL errors', all.length ? all : 'none');
process.exit(all.length ? 1 : 0);
