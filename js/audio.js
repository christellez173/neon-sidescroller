/** audio.js — zero-asset WebAudio synth blips. Unlocked on first user gesture (mobile autoplay rules). */
let ctx = null, master = null, muted = false;
export function unlockAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    master = ctx.createGain(); master.gain.value = 0.18; master.connect(ctx.destination);
  } catch (e) { ctx = null; }
}
export function setMuted(m) { muted = m; }
function tone(type, f0, f1, dur, vol = 1) {
  if (!ctx || muted) return;
  const t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(g); g.connect(master); o.start(t); o.stop(t + dur + 0.02);
}
function noise(dur, vol = 1) {
  if (!ctx || muted) return;
  const len = Math.floor(ctx.sampleRate * dur), buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const s = ctx.createBufferSource(), g = ctx.createGain(); g.gain.value = vol;
  s.buffer = buf; s.connect(g); g.connect(master); s.start();
}
export const sfx = {
  shot: () => tone('square', 880, 440, 0.07, 0.5),
  mid: () => tone('sawtooth', 600, 200, 0.18, 0.7),
  beam: () => { tone('sawtooth', 300, 60, 0.4, 0.9); noise(0.25, 0.4); },
  slash: () => { tone('triangle', 1400, 300, 0.1, 0.6); noise(0.06, 0.3); },
  hit: () => tone('square', 220, 90, 0.08, 0.6),
  clank: () => tone('square', 1800, 1200, 0.06, 0.4),
  jump: () => tone('square', 300, 600, 0.08, 0.3),
  dash: () => noise(0.12, 0.35),
  hurt: () => tone('sawtooth', 400, 80, 0.25, 0.8),
  boom: () => { noise(0.4, 0.9); tone('sine', 120, 30, 0.4, 0.9); },
  pickup: () => { tone('square', 660, 1320, 0.12, 0.5); setTimeout(() => tone('square', 990, 1980, 0.14, 0.5), 90); },
  warn: () => tone('square', 520, 520, 0.25, 0.5),
  charge: () => tone('sine', 200, 900, 0.3, 0.25),
};
