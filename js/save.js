/** save.js — tiny localStorage persistence (survives Capacitor WebView restarts). */
const KEY = 'neonOverdriveX.save.v1';
const DEFAULT = { unlocked: ['blaster'], cleared: {}, bestTime: {}, classId: null, chargeShot: false, musicVolume: 0.7, musicMuted: false };   // classId null => show CLASS SELECT on first launch

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const s = JSON.parse(raw);
    const out = { ...structuredClone(DEFAULT), ...s, unlocked: Array.from(new Set(['blaster', ...(s.unlocked || [])])) };
    // v0.6.1: charged shots are an unlock (hidden capsule in Stage 1). Saves that already beat Ignis keep it.
    if (s.chargeShot === undefined) out.chargeShot = !!(s.cleared && s.cleared.foundry);
    if (typeof out.musicVolume !== 'number') out.musicVolume = 0.7;
    if (out.musicMuted == null) out.musicMuted = false;
    return out;
  } catch (e) { return structuredClone(DEFAULT); }
}
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
export function resetSave() { try { localStorage.removeItem(KEY); } catch (e) {} return structuredClone(DEFAULT); }
