/**
 * The Arena's scoring rules. The player's phone uses this to show a live score;
 * the server runs the same code over the player's taps to decide the real one.
 * Whole numbers only, so both always agree.
 */
export const LANES = 3;
export const PERFECT_MS = 45;
export const GREAT_MS = 90;
export const GOOD_MS = 140;
export const POINTS = { perfect: 100, great: 70, good: 40 };
export const MAX_MULTIPLIER = 4;
export const STRAY_COST = 20;             // so drumming on every lane doesn't pay
export const BOUNCE_MS = 150;             // a finger that lands twice after a hit isn't a mistake
const COMBO_STEP = 10;

/** What two hands can do. The phone ignores taps beyond this and the server refuses them. */
export const MIN_LANE_GAP_MS = 45;
export const MAX_TAPS_PER_SECOND = 20;
/** May a tap at t follow these earlier ones? inputs: [[tMs, lane]], sorted by time. */
export function tapAllowed(inputs, t, lane) {
  let recent = 0;
  for (let i = inputs.length - 1; i >= 0 && t - inputs[i][0] < 1000; i--) {
    if (inputs[i][1] === lane && t - inputs[i][0] < MIN_LANE_GAP_MS) return false;
    if (++recent >= MAX_TAPS_PER_SECOND) return false;
  }
  return true;
}

/** Small seeded random generator (mulberry32) for demos and tests. Not for real rounds: it can be guessed. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deals each beat to a lane. beats: [[tMs, strength]]. Returns [[tMs, lane]] sorted by time.
 * next() gives numbers in [0,1). The server passes a cryptographic generator keyed by the round's
 * secret, so the lanes ahead can't be worked out from the ones already shown.
 */
export function dealNotes(beats, next) {
  let last = -1, run = 0;
  return beats.map(([t]) => {
    let lane = Math.floor(next() * LANES);
    if (lane === last && ++run >= 2) { lane = (lane + 1 + Math.floor(next() * (LANES - 1))) % LANES; }
    if (lane !== last) { last = lane; run = 0; }
    return [t, lane];
  });
}

/** Judges taps one at a time, in time order. */
export class Judge {
  constructor(notes = []) {
    this.notes = []; this.head = 0;
    this.score = 0; this.combo = 0; this.maxCombo = 0;
    this.perfect = 0; this.great = 0; this.good = 0; this.missed = 0; this.stray = 0;
    this.hits = [];                         // [note time, tap time] of each hit, for spotting machines
    this.lastHit = null;                    // { t, lane } of the last tap that hit
    this.addNotes(notes);
  }
  addNotes(notes) { for (const [t, lane] of notes) this.notes.push({ t, lane, hit: null }); }
  /** How many ms early (below 0) or late each hit was. */
  get errors() { return this.hits.map(([note, tap]) => tap - note); }
  get multiplier() { return Math.min(MAX_MULTIPLIER, 1 + Math.floor(this.combo / COMBO_STEP)); }
  /** Marks every note that can no longer be hit at time t as missed. Returns those notes. */
  advance(t) {
    const gone = [];
    while (this.head < this.notes.length && this.notes[this.head].t + GOOD_MS < t) {
      const n = this.notes[this.head++];
      if (!n.hit) { n.hit = 'missed'; this.missed++; this.combo = 0; gone.push(n); }
    }
    return gone;
  }
  /**
   * Returns { grade: 'perfect'|'great'|'good'|'bounce'|'stray', points, note }.
   * One tap answers one note: a tap in the wrong lane uses up the note it was nearest to, so pressing
   * every lane at once is only a guess. For a stray, note is the one it used up, or null.
   */
  tap(t, lane) {
    this.advance(t);
    let nearest = null;
    for (let i = this.head; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t - GOOD_MS > t) break;
      if (n.hit) continue;
      const off = Math.abs(t - n.t);
      if (n.lane !== lane) { if (!nearest || off < Math.abs(t - nearest.t)) nearest = n; continue; }
      const grade = off <= PERFECT_MS ? 'perfect' : off <= GREAT_MS ? 'great' : 'good';
      const points = POINTS[grade] * this.multiplier;
      n.hit = grade; this[grade]++; this.score += points; this.hits.push([n.t, t]); this.lastHit = { t, lane };
      this.maxCombo = Math.max(this.maxCombo, ++this.combo);
      return { grade, points, note: n };
    }
    if (this.lastHit?.lane === lane && t - this.lastHit.t <= BOUNCE_MS) return { grade: 'bounce', points: 0, note: null };
    this.stray++; this.combo = 0;
    if (nearest) { nearest.hit = 'missed'; this.missed++; }
    const points = -Math.min(STRAY_COST, this.score);
    this.score += points;
    return { grade: 'stray', points, note: nearest };
  }
  /** Ends the round: every note not hit is missed. */
  finish() {
    this.advance(Infinity);
    const total = this.notes.length + this.stray;
    const earned = this.perfect * POINTS.perfect + this.great * POINTS.great + this.good * POINTS.good;
    return {
      score: this.score, maxCombo: this.maxCombo,
      accuracy: total ? Math.floor((earned * 100) / total) : 0,        // hundredths of a percent
      perfect: this.perfect, great: this.great, good: this.good, missed: this.missed, stray: this.stray,
    };
  }
}

/** The whole round at once. notes: [[tMs, lane]], inputs: [[tMs, lane]], both sorted by time. */
export function scoreRound(notes, inputs) {
  const judge = new Judge(notes);
  for (const [t, lane] of inputs) judge.tap(t, lane);
  return { ...judge.finish(), errors: judge.errors, hits: judge.hits };
}
