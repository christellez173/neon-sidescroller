/** audio.js — WebAudio SFX synth + shared graph for music.js. Unlocked on first user gesture. */
let ctx = null, sfxGain = null, musicGain = null, musicDuck = null, muted = false, captureDest = null;

export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    sfxGain = ctx.createGain(); sfxGain.gain.value = 0.18; sfxGain.connect(ctx.destination);
    musicGain = ctx.createGain(); musicGain.gain.value = 0;
    musicDuck = ctx.createGain(); musicDuck.gain.value = 1;
    musicGain.connect(musicDuck); musicDuck.connect(ctx.destination);
    if (ctx.state === 'suspended') ctx.resume();
  } catch (e) { ctx = null; }
  return ctx;
}
export function getAudioContext() { return ctx; }
export function getMusicNodes() { return { ctx, musicGain, musicDuck }; }
/** Mix of SFX + music for MediaRecorder / canvas capture. */
export function getCaptureStream() {
  if (!ctx || !sfxGain || !musicDuck) return null;
  if (!captureDest) {
    captureDest = ctx.createMediaStreamDestination();
    sfxGain.connect(captureDest);
    musicDuck.connect(captureDest);
  }
  return captureDest.stream;
}


/** SFX mute (rarely used). Music mute lives on the music bus. */
export function setMuted(m) { muted = m; }
export function setMusicVolume(v) {
  if (!musicGain || !ctx) return;
  const t = ctx.currentTime;
  musicGain.gain.setTargetAtTime(Math.max(0, v), t, 0.06);
}
export function setMusicDuck(k) {
  if (!musicDuck || !ctx) return;
  const t = ctx.currentTime;
  musicDuck.gain.setTargetAtTime(Math.max(0.0001, k), t, 0.08);
}

function tone(type, f0, f1, dur, vol = 1) {
  if (!ctx || muted || !sfxGain) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 1) {
  if (!ctx || muted || !sfxGain) return;
  const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = vol;
  s.buffer = buf; s.connect(g); g.connect(sfxGain); s.start();
}
let humOsc = null, humGain = null;
function chargeHumStart() {
  if (!ctx || muted || humOsc || !sfxGain) return;
  try {
    const o = ctx.createOscillator(), g = ctx.createGain(), f = ctx.createBiquadFilter();
    o.type = 'triangle'; o.frequency.value = 140;
    f.type = 'lowpass'; f.frequency.value = 1400;
    g.gain.value = 0.0001;
    o.connect(f); f.connect(g); g.connect(sfxGain); o.start();
    humOsc = o; humGain = g;
  } catch (e) { humOsc = null; }
}
function duckPunch(amount = 0.82, recover = 0.22) {
  // brief music dip so explosions still punch through
  if (!musicDuck || !ctx) return;
  const t = ctx.currentTime, g = musicDuck.gain, cur = g.value;
  try {
    g.cancelScheduledValues(t);
    g.setValueAtTime(Math.min(cur, amount), t);
    g.setTargetAtTime(1, t + recover, 0.18);
  } catch (e) {}
}
export const sfx = {
  shot: () => tone('square', 880, 440, 0.07, 0.5),
  mid: () => tone('sawtooth', 600, 200, 0.18, 0.7),
  beam: () => { tone('sawtooth', 300, 60, 0.4, 0.9); noise(0.25, 0.4); duckPunch(0.78, 0.28); },
  chargeHum(k) {
    if (!humOsc) chargeHumStart();
    if (!humOsc || !ctx) return;
    const t = ctx.currentTime;
    humOsc.frequency.setTargetAtTime(140 + k * 780, t, 0.06);
    humGain.gain.setTargetAtTime(muted ? 0.0001 : 0.07 + k * 0.11, t, 0.06);
  },
  chargeHumStop() {
    if (!humGain || !ctx) { humOsc = null; humGain = null; return; }
    const t = ctx.currentTime, o = humOsc, g = humGain;
    try { g.gain.setTargetAtTime(0.0001, t, 0.05); } catch (e) {}
    humOsc = null; humGain = null;
    setTimeout(() => { try { o && o.stop(); o && o.disconnect(); } catch (e) {} }, 140);
  },
  slash: () => { tone('triangle', 1400, 300, 0.1, 0.6); noise(0.06, 0.3); },
  hit: () => tone('square', 220, 90, 0.08, 0.6),
  clank: () => tone('square', 1800, 1200, 0.06, 0.4),
  spike: () => { noise(0.18, 0.7); tone('sawtooth', 900, 120, 0.22, 0.7); tone('square', 2400, 1600, 0.05, 0.35); duckPunch(0.8, 0.2); },
  jump: () => tone('square', 300, 600, 0.08, 0.3),
  dash: () => noise(0.12, 0.35),
  hurt: () => { tone('sawtooth', 400, 80, 0.25, 0.8); duckPunch(0.84, 0.16); },
  boom: () => { noise(0.4, 0.9); tone('sine', 120, 30, 0.4, 0.9); duckPunch(0.7, 0.32); },
  pickup: () => { tone('square', 660, 1320, 0.12, 0.5); setTimeout(() => tone('square', 990, 1980, 0.14, 0.5), 90); },
  warn: () => tone('square', 520, 520, 0.25, 0.5),
  shard: () => tone('sine', 1500, 2100, 0.05, 0.18),
  levelUp: () => { [523, 659, 784, 1047].forEach((f, i) => setTimeout(() => tone('square', f, f * 1.01, 0.16, 0.45), i * 90)); },
  charge: () => tone('sine', 200, 900, 0.3, 0.25),
  // --- v0.6.4 Scrap Colossus: dread + feedback cues
  roar: () => { noise(0.9, 0.7); tone('sawtooth', 110, 38, 0.9, 0.8); tone('square', 70, 28, 0.9, 0.5); duckPunch(0.55, 0.7); },
  growl: () => { noise(0.35, 0.35); tone('sawtooth', 130, 55, 0.35, 0.55); },
  stomp: (v = 1) => { tone('sine', 78, 28, 0.22, 0.9 * v); noise(0.12, 0.35 * v); },
  windup: () => tone('sawtooth', 70, 190, 0.32, 0.55),        // low rising whine: an attack is charging
  snap: () => { tone('square', 1760, 1760, 0.045, 0.6); setTimeout(() => tone('square', 2349, 2349, 0.05, 0.55), 55); },   // the "DING": dash into the strike now
  resist: () => { tone('square', 2600, 1700, 0.05, 0.4); tone('triangle', 900, 700, 0.05, 0.3); },                 // armour clink
  vent: () => { noise(0.7, 0.6); tone('sine', 520, 70, 0.6, 0.6); duckPunch(0.7, 0.4); },                          // steam hiss as the armour opens
  crit: () => { tone('sawtooth', 1500, 180, 0.16, 0.8); tone('square', 120, 40, 0.18, 0.8); noise(0.1, 0.5); },
  reseal: () => { tone('square', 300, 120, 0.12, 0.5); noise(0.1, 0.3); },
};
