// Record a short webm of the music transitions (level start, build, approach fade, boss start, victory).
// Usage: python3 -m http.server 8765 &   node e2e/musicvideo.mjs
import { chromium } from 'playwright-core';
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, statSync, unlinkSync } from 'node:fs';

const PORT = process.env.PORT || 8765;
const OUT = process.env.OUT || '/workspace/sidescroller/screenshots-review/v062';
mkdirSync(OUT, { recursive: true });

function ff(...args) {
  return new Promise((resolve) => {
    const p = spawn('ffmpeg', args, { cwd: '/workspace/sidescroller' });
    let err = '';
    p.stderr.on('data', (d) => { err += d; });
    p.on('close', (c) => resolve({ c, err }));
  });
}

const browser = await chromium.launch({
  executablePath: '/usr/bin/google-chrome',
  args: [
    '--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--autoplay-policy=no-user-gesture-required', '--disable-features=AutoplayIgnoreWebAudio',
  ],
});
const ctx = await browser.newContext({
  viewport: { width: 891, height: 412 },
  recordVideo: { dir: OUT, size: { width: 891, height: 412 } },
});
const page = await ctx.newPage();
page.on('pageerror', (e) => console.warn('pageerror', e.message));
const SAVE = { classId: 'vagabond', cleared: { foundry: true, yard: true }, unlocked: ['blaster', 'plasma', 'arc'], chargeShot: true, musicVolume: 0.85, musicMuted: false };
await page.addInitScript((s) => {
  if (!sessionStorage.getItem('init')) {
    localStorage.setItem('neonOverdriveX.save.v1', JSON.stringify(s));
    sessionStorage.setItem('init', '1');
  }
}, SAVE);
await page.goto(`http://localhost:${PORT}/index.html?play=1&stage=foundry`);
await page.waitForTimeout(700);
await page.mouse.click(200, 200);
await page.evaluate(() => { try { NOX._gesture && NOX._gesture(); } catch (e) {} });
await page.waitForFunction(() => NOX.music && NOX.music.debugState().ready && NOX.music.debugState().gains['foundry-start'] > 0.3, { timeout: 20000 });
await page.waitForTimeout(200);

const started = await page.evaluate(async () => {
  const mod = await import('/js/audio.js');
  const aStream = mod.getCaptureStream && mod.getCaptureStream();
  const canvas = document.getElementById('game');
  const vStream = canvas.captureStream(30);
  const tracks = [...vStream.getVideoTracks(), ...(aStream ? aStream.getAudioTracks() : [])];
  const mix = new MediaStream(tracks);
  const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
    ? 'video/webm;codecs=vp8,opus'
    : MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : 'video/webm';
  const rec = new MediaRecorder(mix, { mimeType: mime, audioBitsPerSecond: 160000, videoBitsPerSecond: 1600000 });
  window.__chunks = [];
  rec.ondataavailable = (e) => { if (e.data && e.data.size) window.__chunks.push(e.data); };
  window.__rec = rec;
  rec.start(250);
  return { mime, audioTracks: aStream ? aStream.getAudioTracks().length : 0, state: rec.state };
});
console.log('recorder', started);

async function place(x, banner, title, color = '#19f0ff') {
  await page.evaluate(({ x, banner, title, color }) => {
    const g = NOX.scene, p = g.player;
    p.x = x; p.vx = 0; p.hp = 999; p.iframes = 99;
    p.y = g.level.spawn.y; p.onGround = true;
    for (const e of g.enemies) e.alive = false;
    g.cam.x = g._camTarget(); g.cam.y = g._camTargetY();
    if (banner) g.banner(banner, title || '', color, 2.6);
  }, { x, banner, title, color });
}

const T = 24;
const trigger = await page.evaluate(() => NOX.scene.level.arena.trigger);

// Exact section lengths — keep in sync with the soundtrack bed below.
await place(14 * T, 'LEVEL START', 'Distant Tension — sparse strings');
await page.screenshot({ path: `${OUT}/start.png` });
await page.waitForTimeout(3500);

await place(trigger * 0.40, 'THE BUILD BEGINS', 'Crossfade into Constancy Part Two');
await page.screenshot({ path: `${OUT}/blend.png` });
await page.waitForTimeout(3500);

await place(trigger * 0.62, 'MID-STAGE', 'Constancy Part Two');
await page.screenshot({ path: `${OUT}/build.png` });
await page.waitForTimeout(3500);

await place(407 * T, 'BOSS APPROACH', 'Ghost Processional — eerie and nearly silent', '#c9d3e6');
await page.screenshot({ path: `${OUT}/approach.png` });
await page.waitForTimeout(4000);

await page.evaluate(() => {
  const g = NOX.scene, p = g.player;
  p.x = g.level.arena.trigger + 20; p.y = g.level.spawn.y; p.alive = true; p.hp = 999; p.iframes = 99;
  g.banner('BOSS ARRIVES', 'Final Battle of the Dark Wizards', '#ff2bd6', 3);
});
await page.waitForTimeout(2800);
await page.screenshot({ path: `${OUT}/battle.png` });
await page.waitForTimeout(2700);

await page.evaluate(() => {
  const g = NOX.scene;
  if (g.sub === 'bossIntro') { g.sub = 'play'; g.subT = 0; if (g.boss && g.boss.begin) g.boss.begin(); g.bossShown = true; g.bossBarFill = 1; }
  const b = g.boss;
  if (b) { b.hp = 0; b.state = 'dying'; b.dyingT = 1.6; b.alive = true; }
  g.banner('GREAT FOE VANQUISHED', 'Victory sting — Final Battle ending', '#ffe14a', 4);
});
await page.waitForTimeout(200);
await page.screenshot({ path: `${OUT}/vanquished.png` });
await page.waitForTimeout(4800);

const b64 = await page.evaluate(async () => {
  const rec = window.__rec;
  if (!rec) return null;
  const stopped = new Promise((res) => { rec.onstop = res; });
  if (rec.state === 'recording') rec.stop();
  await stopped;
  const blob = new Blob(window.__chunks, { type: rec.mimeType || 'video/webm' });
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let s = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    s += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(s);
});

const recPath = `${OUT}/_mediarecorder.webm`;
if (b64) {
  writeFileSync(recPath, Buffer.from(b64, 'base64'));
  console.log('mediarecorder bytes', statSync(recPath).size);
} else {
  console.warn('no mediarecorder blob');
}

const v = page.video();
await ctx.close();
await browser.close();
const raw = v ? await v.path() : null;
console.log('playwright video', raw);

const outWebm = `${OUT}/music-transitions.webm`;
const bed = `${OUT}/_bed.m4a`;

// 0-3.5 start, 3.5-7 blend, 7-10.5 build, 10.5-14.5 approach, 14.5-20 battle, 20-25 victory
const bedRes = await ff(
  '-y',
  '-i', 'assets/music/foundry-start.m4a',
  '-i', 'assets/music/foundry-build.m4a',
  '-i', 'assets/music/approach.m4a',
  '-i', 'assets/music/battle.m4a',
  '-i', 'assets/music/victory.m4a',
  '-filter_complex',
  [
    '[0:a]atrim=0:5.2,asetpts=PTS-STARTPTS,afade=t=out:st=3.5:d=1.5,volume=0.95[a0]',
    '[1:a]atrim=0:8.2,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=1.5,afade=t=out:st=6.5:d=1.4,adelay=3500|3500,volume=0.95[a1]',
    '[2:a]atrim=0:5.5,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=1.6,afade=t=out:st=3.8:d=1.2,adelay=10500|10500,volume=0.85[a2]',
    '[3:a]atrim=0:7.0,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=1.4,afade=t=out:st=5.5:d=1.0,adelay=14500|14500,volume=1.0[a3]',
    '[4:a]atrim=0:5.2,asetpts=PTS-STARTPTS,afade=t=in:st=0:d=0.25,adelay=20000|20000,volume=1.0[a4]',
    '[a0][a1][a2][a3][a4]amix=inputs=5:duration=longest:normalize=0,alimiter=limit=0.94[aout]',
  ].join(';'),
  '-map', '[aout]', '-c:a', 'aac', '-b:a', '160k', '-t', '25.5', bed,
);
if (bedRes.c !== 0) {
  console.error(bedRes.err.slice(-1200));
  throw new Error('bed failed');
}

async function hasAudio(path) {
  if (!path || !existsSync(path)) return false;
  const r = await ff('-i', path, '-f', 'null', '-');
  return /Audio:/.test(r.err) && !/Audio: none/.test(r.err);
}
async function meanVol(path) {
  const r = await ff('-i', path, '-af', 'volumedetect', '-f', 'null', '-');
  const m = r.err.match(/mean_volume:\s*([-\d.]+) dB/);
  return m ? parseFloat(m[1]) : null;
}

let src = null, audioSrc = null;
if (await hasAudio(recPath) && (await meanVol(recPath)) > -50) {
  src = recPath; audioSrc = recPath;
  console.log('using MediaRecorder (has audible audio)', await meanVol(recPath));
} else if (raw && existsSync(raw)) {
  src = raw;
  audioSrc = bed;
  console.log('muxing soundtrack onto Playwright video; rec audio?', await hasAudio(recPath), recPath && existsSync(recPath) ? await meanVol(recPath) : 'n/a');
} else if (existsSync(recPath)) {
  src = recPath; audioSrc = bed;
}

if (!src) throw new Error('no video source');

const mux = await ff(
  '-y', '-i', src, '-i', audioSrc,
  '-map', '0:v:0', '-map', audioSrc === src ? '0:a:0' : '1:a:0',
  '-c:v', 'libvpx', '-b:v', '1.8M', '-crf', '30', '-deadline', 'good', '-cpu-used', '4',
  '-c:a', 'libopus', '-b:a', '128k',
  '-shortest', '-t', '25.5',
  outWebm,
);
if (mux.c !== 0) {
  // fallback: copy video, aac in webm may fail; try vp8+aac in mp4 then remux? try libvpx-vp9
  console.warn('first mux failed, trying vp8 + copy if rec already has audio\n', mux.err.slice(-800));
  const mux2 = await ff('-y', '-i', src, '-i', audioSrc, '-map', '0:v:0', '-map', audioSrc === src ? '0:a:0' : '1:a:0',
    '-c:v', 'copy', '-c:a', 'libopus', '-b:a', '128k', '-shortest', '-t', '25.5', outWebm);
  if (mux2.c !== 0) {
    console.error(mux2.err.slice(-800));
    throw new Error('mux failed');
  }
}
console.log('wrote', outWebm, statSync(outWebm).size, 'audio mean', await meanVol(outWebm));
