/**
 * music.js — adaptive stage music (Web Audio).
 * Cues crossfade by progress: start → (blend) → build → approach → battle → victory.
 * Unlocked with the first user gesture (see unlockAudio). Android WebView plays the AAC loops.
 */
import { unlockAudio, getAudioContext, getMusicNodes, setMusicVolume, setMusicDuck } from './audio.js';

const MANIFEST_URL = 'assets/music/manifest.json';
const MUSIC_LEVEL = 0.55;          // headroom so SFX stay on top of the slider
const XFADE = 2.2;                 // seconds for a full cue change
const APPROACH_TILE = 405;         // corridor after the combat zone, before the gate
const TILE = 24;

const STAGE_CUES = {
  foundry: { start: 'foundry-start', build: 'foundry-build' },
  yard: { start: 'yard-start', build: 'yard-build' },
};

let manifest = null, buffers = new Map();
let loadPromise = null, stageId = null, running = false;
let voices = new Map();            // cueName -> { src, gain, started }
let mode = 'idle';                 // idle|start|blend|build|approach|battle|victory
let pausedDuck = 1, hiddenDuck = 1, deadDuck = 1;
let volume = 0.7, muted = false;
let victoryArmed = false;

export function applySettings(save) {
  if (!save) return;
  if (typeof save.musicVolume === 'number') volume = Math.max(0, Math.min(1, save.musicVolume));
  if (save.musicMuted != null) muted = !!save.musicMuted;
  _applyBus();
}
export function getSettings() { return { volume, muted }; }
export function setVolume(v) { volume = Math.max(0, Math.min(1, v)); _applyBus(); }
export function setMuted(m) { muted = !!m; _applyBus(); }
export function toggleMuted() { muted = !muted; _applyBus(); return muted; }

function _applyBus() {
  setMusicVolume(muted ? 0 : volume * MUSIC_LEVEL);
  setMusicDuck(pausedDuck * hiddenDuck * deadDuck);
}

export function preload() {
  if (loadPromise) return loadPromise;
  loadPromise = (async () => {
    const res = await fetch(MANIFEST_URL);
    manifest = await res.json();
    const ctx = unlockAudio();
    if (!ctx) return;
    await Promise.all(Object.entries(manifest.cues).map(async ([name, info]) => {
      const r = await fetch(info.file);
      const buf = await r.arrayBuffer();
      const audio = await ctx.decodeAudioData(buf.slice(0));
      buffers.set(name, audio);
    }));
  })().catch((e) => { console.warn('music preload failed', e); loadPromise = null; });
  return loadPromise;
}

function _ensureVoice(name, loop) {
  const ctx = getAudioContext();
  const { musicGain } = getMusicNodes();
  if (!ctx || !musicGain || !buffers.has(name)) return null;
  if (voices.has(name)) return voices.get(name);
  const gain = ctx.createGain();
  gain.gain.value = 0;
  gain.connect(musicGain);
  const src = ctx.createBufferSource();
  src.buffer = buffers.get(name);
  src.loop = !!loop;
  src.connect(gain);
  try { src.start(); } catch (e) { return null; }
  const v = { src, gain, name };
  voices.set(name, v);
  src.onended = () => { if (voices.get(name) === v) voices.delete(name); };
  return v;
}

function _setGain(v, target, seconds = XFADE) {
  const ctx = getAudioContext();
  if (!ctx || !v) return;
  target = Math.max(0, Math.min(1, target));
  const t = ctx.currentTime;
  // setTargetAtTime is safe to call every frame; do not cancel or the gain never leaves 0.
  const tau = Math.max(0.08, seconds / 3);
  try { v.gain.gain.setTargetAtTime(Math.max(0.0001, target), t, tau); }
  catch (e) { v.gain.gain.value = Math.max(0.0001, target); }
  v.want = target;
}

function _fadeTo(name, target, seconds = XFADE) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const info = manifest && manifest.cues[name];
  const v = _ensureVoice(name, !info || info.loop !== false);
  if (!v) return;
  if (v.stopAt) { clearTimeout(v.stopAt); v.stopAt = 0; }
  _setGain(v, target, seconds);
}

function _fadeOutOthers(keep, seconds = XFADE) {
  const ctx = getAudioContext();
  if (!ctx) return;
  const d = Math.max(0.05, seconds);
  for (const [name, v] of voices) {
    if (keep.has(name)) {
      if (v.stopAt) { clearTimeout(v.stopAt); v.stopAt = 0; }
      continue;
    }
    _setGain(v, 0, d);
    if (!v.stopAt) {
      const src = v.src;
      v.stopAt = setTimeout(() => {
        if (voices.get(name) && voices.get(name).src === src) {
          try { src.stop(); } catch (e) {}
          voices.delete(name);
        }
      }, (d + 0.4) * 1000);
    }
  }
}

function _setExploreMix(startName, buildName, startG, buildG, seconds = 1.2) {
  if (startG > 0.01) _fadeTo(startName, startG, seconds); else if (!voices.has(startName)) { /* stay silent */ }
  if (buildG > 0.01) _fadeTo(buildName, buildG, seconds);
  if (startG <= 0.01 && voices.has(startName)) _fadeTo(startName, 0, seconds);
  if (buildG <= 0.01 && voices.has(buildName)) _fadeTo(buildName, 0, seconds);
  const keep = new Set();
  if (startG > 0.01) keep.add(startName);
  if (buildG > 0.01) keep.add(buildName);
  _fadeOutOthers(keep, seconds);
}

export function startStage(id) {
  stageId = id === 'yard' ? 'yard' : 'foundry';
  running = true;
  mode = 'start';
  victoryArmed = false;
  deadDuck = 1; pausedDuck = 1; _applyBus();
  preload();
  const pair = STAGE_CUES[stageId];
  // If buffers already ready, kick the start cue immediately.
  if (buffers.has(pair.start)) _setExploreMix(pair.start, pair.build, 1, 0, 1.4);
  else preload().then(() => { if (running && mode === 'start') _setExploreMix(pair.start, pair.build, 1, 0, 1.4); });
}

export function stop(fade = 0.8) {
  running = false;
  mode = 'idle';
  stageId = null;
  victoryArmed = false;
  _fadeOutOthers(new Set(), fade);
}

export function update(game) {
  if (!running || !stageId) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') ctx.resume();
  if (!buffers.size) return;

  // ducks
  const wantPause = game.sub === 'paused' || game.wheelOpen ? 0.28 : 1;
  const wantDead = game.sub === 'dead' ? 0.22 : 1;
  const wantHidden = (typeof document !== 'undefined' && document.hidden) ? 0.0001 : 1;
  if (wantPause !== pausedDuck || wantDead !== deadDuck || wantHidden !== hiddenDuck) {
    pausedDuck = wantPause; deadDuck = wantDead; hiddenDuck = wantHidden; _applyBus();
  }

  const pair = STAGE_CUES[stageId] || STAGE_CUES.foundry;
  const boss = game.boss;
  const A = game.level && game.level.arena;
  const p = game.player;

  // victory: fire once the VANQUISHED banner is up (dyingT > 1.5)
  if (boss && boss.state === 'dying' && boss.dyingT > 1.5) {
    if (!victoryArmed) {
      victoryArmed = true;
      mode = 'victory';
      _fadeTo('victory', 1, 0.35);
      _fadeOutOthers(new Set(['victory']), 0.8);
    }
    return;
  }
  if (game.sub === 'weaponGet') {
    if (mode !== 'victory' && mode !== 'idle') { mode = 'victory'; _fadeOutOthers(new Set(['victory']), 1.0); }
    return;
  }
  if (game.sub === 'dead') return;   // ducked; cue stays so retry can fade back in

  // boss fight / intro
  if (boss && boss.alive) {
    const intro = game.sub === 'bossIntro';
    const foggy = game.spec && game.spec.bossKind === 'colossus';
    // Colossus: keep the eerie cue through the fog, swell the battle as the name bar / reveal lands.
    // Ignis: start the battle with the letterbox (after a short beat of approach if we just entered).
    let battleG = 1, approachG = 0, xf = 2.0;
    if (intro && foggy) {
      const s = game.subT || 0;
      approachG = s < 3.4 ? 1 : Math.max(0, 1 - (s - 3.4) / 1.6);
      battleG = s < 3.4 ? 0 : Math.min(1, (s - 3.4) / 1.8);
      xf = 1.4;
    } else if (intro) {
      const s = game.subT || 0;
      approachG = s < 1.2 ? 1 : Math.max(0, 1 - (s - 1.2) / 1.2);
      battleG = s < 1.2 ? 0 : Math.min(1, (s - 1.2) / 1.4);
      xf = 1.2;
    } else {
      // in the fight: lift a little at each phase (filter-less gain nudge; still the same loop)
      const ph = boss.phase || 1;
      battleG = ph >= 3 ? 1.0 : ph >= 2 ? 0.92 : 0.84;
      approachG = 0;
    }
    if (battleG > 0.02) _fadeTo('battle', battleG, xf);
    if (approachG > 0.02) _fadeTo('approach', approachG, xf);
    else if (voices.has('approach')) _fadeTo('approach', 0, xf);
    const keep = new Set();
    if (battleG > 0.02) keep.add('battle');
    if (approachG > 0.02) keep.add('approach');
    _fadeOutOthers(keep, xf);
    mode = battleG >= approachG ? 'battle' : 'approach';
    return;
  }

  // explore / approach (no live boss yet)
  const trigger = A ? A.trigger : 1;
  const x = p ? p.x : 0;
  const progress = Math.max(0, Math.min(1, x / trigger));
  const nearGate = x >= APPROACH_TILE * TILE || (game.checkpoint != null && game.level.checkpoints[game.checkpoint] && game.level.checkpoints[game.checkpoint].boss);

  if (nearGate) {
    _fadeTo('approach', 1, 2.4);
    _fadeOutOthers(new Set(['approach']), 2.4);
    mode = 'approach';
    return;
  }

  // start 0–0.28, blend 0.28–0.52 (the intermediate ramp), build after
  let startG = 1, buildG = 0, next = 'start';
  if (progress < 0.28) { startG = 1; buildG = 0; next = 'start'; }
  else if (progress < 0.52) {
    const k = (progress - 0.28) / 0.24;
    startG = 1 - k; buildG = k; next = 'blend';
  } else { startG = 0; buildG = 1; next = 'build'; }
  _setExploreMix(pair.start, pair.build, startG, buildG, 1.6);
  mode = next;
}

export function debugState() {
  const gains = {};
  for (const [n, v] of voices) gains[n] = +v.gain.gain.value.toFixed(3);
  return {
    ready: buffers.size > 0, stageId, running, mode, volume, muted,
    duck: +(pausedDuck * hiddenDuck * deadDuck).toFixed(3),
    cues: [...voices.keys()], gains, wants: Object.fromEntries([...voices].map(([n, v]) => [n, +(v.want || 0).toFixed(3)])),
    ctx: getAudioContext() ? getAudioContext().state : 'none',
  };
}

// restore duck when the tab is shown again (game.js also calls update)
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    hiddenDuck = document.hidden ? 0.0001 : 1;
    _applyBus();
  });
}
