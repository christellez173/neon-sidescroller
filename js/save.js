/** save.js — tiny localStorage persistence (survives Capacitor WebView restarts). */
const KEY = 'neonOverdriveX.save.v1';
const DEFAULT = { unlocked: ['blaster'], cleared: {}, bestTime: {}, classId: null };   // classId null => show CLASS SELECT on first launch

export function loadSave() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULT);
    const s = JSON.parse(raw);
    return { ...structuredClone(DEFAULT), ...s, unlocked: Array.from(new Set(['blaster', ...(s.unlocked || [])])) };
  } catch (e) { return structuredClone(DEFAULT); }
}
export function writeSave(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) { /* private mode */ } }
export function resetSave() { try { localStorage.removeItem(KEY); } catch (e) {} return structuredClone(DEFAULT); }
