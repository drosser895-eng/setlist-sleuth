/** What this phone remembers about playing: how late its sound is, and whether it buzzes. */
const KEY = 'btv-arena';
const EARLIEST = -120, LATEST = 300;

export function readSettings() {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { /* private mode */ }
  return { offset: Number.isFinite(saved.offset) ? keepIn(saved.offset) : 0, buzz: saved.buzz !== false };
}
export function saveSettings(change) {
  const next = { ...readSettings(), ...change };
  next.offset = keepIn(next.offset);
  try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* private mode */ }
  return next;
}
const keepIn = (ms) => Math.round(Math.min(LATEST, Math.max(EARLIEST, ms)));

const middle = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];

/** How far off the beat someone taps, in ms (positive: late), or null when their taps don't agree with each other. */
export function steadyOffset(errors, { min = 15, within = 70 } = {}) {
  if (errors.length < min) return null;
  const mid = middle(errors);
  return middle(errors.map((e) => Math.abs(e - mid))) <= within / 2 ? Math.round(mid) : null;
}
