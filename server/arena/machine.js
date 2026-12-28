/**
 * Looks for timing that no person has. Every test asks the same thing: how likely is this for the steadiest
 * person we can imagine, playing on this very screen? A round is set aside only when the answer is about one
 * in ten thousand or less. tests/arena/machine.test.js plays simulated people and machines through it.
 *
 * Screens matter. A phone may see a touch only when it draws a frame, so a steady person's taps fall on frames,
 * and when the beat lines up with the frames, many of their taps are off by exactly the same amount.
 *
 * It can't catch a program that plays in real time and copies human wobble. Nothing that sees only taps can.
 */
const BEST_SPREAD_MS = 6;             // the steadiest person: nobody tapping on glass is known to wobble less
const MIN_HITS = 25;                  // with fewer hits, luck could look like a machine, and the score is low anyway
const LIMIT = 9;                      // evidence needed, in natural logs: e^9 is about 8,000 to 1, after LUCK
const LUCK = 4;                       // taken off because we look at many windows and keep the most striking one
export const ROUNDS_TOGETHER = 5;      // a person's last rounds are also weighed together
const RATES = [60, 72, 75, 90, 100, 120, 125, 144, 165, 180, 240];       // screens and touch panels, in Hz
const ROUNDED = 0.8;                  // times are whole milliseconds, so an error can be this far from where the frame was

/* ---------- small sums ---------- */

/** Chance that a normal value is below x. */
function below(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}
const inside = (width) => 2 * below(width / 2 / BEST_SPREAD_MS) - 1;  // chance that the steadiest person stays in a window this wide

/** How surprising it is to see a share this high in n tries when the true chance is p at most (Chernoff's bound). */
function surprise(share, p, n) {
  if (share <= p) return 0;
  p = Math.min(p, 0.9999);
  return n * (share * Math.log(share / p) + (share < 1 ? (1 - share) * Math.log((1 - share) / (1 - p)) : 0));
}

/* ---------- the screen ---------- */

/**
 * Every screen these taps could have come from: { rate, gap, first } of its frames in ms, or just null when they
 * fall anywhere. Very steady taps fit more than one, and the tests then believe whichever explains a person best.
 */
function screensFor(taps) {
  const together = (hz) => {                                       // 1 when every tap is at the same point of a frame, near 0 when anywhere
    const turn = 2 * Math.PI * hz / 1000; let c = 0, s = 0;
    for (const t of taps) { c += Math.cos(turn * t); s += Math.sin(turn * t); }
    return { hz, size: Math.hypot(c, s) / taps.length, first: Math.atan2(s, c) / turn };
  };
  const screens = [], step = 200 / Math.max(5000, taps.at(-1) - taps[0]);        // fine enough that no frame is lost by the end of the song
  for (const rate of RATES) {
    if (screens.some((s) => rate % s.rate === 0)) continue;        // a 120 Hz screen would also show taps between the 60 Hz frames
    let best = { size: 0 };                                        // no clock is exact, so look a little to each side
    for (let hz = rate * 0.9985; hz <= rate * 1.0015; hz += step) { const x = together(hz); if (x.size > best.size) best = x; }
    if (best.size < 0.7) continue;
    for (let hz = best.hz - step, to = best.hz + step; hz <= to; hz += step / 10) { const x = together(hz); if (x.size > best.size) best = x; }
    if (best.size >= 0.8) screens.push({ rate, gap: 1000 / best.hz, first: best.first });
  }
  return screens.length ? screens : [null];
}

/** Highest chance the steadiest person has of an error inside one of these [from, to] ranges, on any of these screens. */
const chanceOf = (ranges, notes, screens) => Math.max(...screens.map((frames) => chanceOn(ranges, notes, frames)));
function chanceOn(ranges, notes, frames) {
  if (!frames) return inside(ranges.reduce((s, [a, b]) => s + b - a + 1, 0));
  const { gap, first } = frames, phases = new Map();               // where in a frame each note falls, to half a millisecond
  for (const t of notes) { const u = Math.round(((((t - first) % gap) + gap) % gap) * 2) / 2; phases.set(u, (phases.get(u) ?? 0) + 1); }
  const from = ranges[0][0], to = ranges.at(-1)[1], cells = [];    // frames that would give such an error, for each phase
  for (const [u, n] of phases) for (let e = -u + gap * Math.ceil((from - ROUNDED + u) / gap); e <= to + ROUNDED; e += gap) if (ranges.some(([a, b]) => e >= a - ROUNDED && e <= b + ROUNDED)) cells.push([e, n / notes.length]);
  let most = 0;
  for (const spread of to - from > 40 ? [BEST_SPREAD_MS, 10, 16, 30] : [BEST_SPREAD_MS]) for (let mid = from - gap / 2; mid <= to + gap / 2; mid += gap / 10) {
    let p = 0; for (const [e, share] of cells) p += share * (below((e + gap / 2 - mid) / spread) - below((e - gap / 2 - mid) / spread));
    most = Math.max(most, p);
  }
  return most;
}

/* ---------- the tests ---------- */

/** Are the errors packed closer together than a person can hold them? A few wild taps don't hide it. */
function tooSteady(errors, notes, screens) {
  const e = [...errors].sort((a, b) => a - b), n = e.length; let best = { score: 0 };
  for (const share of [1, 0.98, 0.95, 0.9, 0.85, 0.8, 0.7, 0.6]) {
    const k = Math.ceil(share * n); let at = 0;
    for (let i = 0; i + k <= n; i++) if (e[i + k - 1] - e[i] < e[at + k - 1] - e[at]) at = i;
    if (e[at + k - 1] - e[at] > 8 * BEST_SPREAD_MS) continue;      // anyone can do that
    const range = [e[at], e[at + k - 1]], inRange = e.filter((x) => x >= range[0] && x <= range[1]).length;
    const score = surprise(inRange / n, chanceOf([range], notes, screens), n);
    if (score > best.score) best = { score, inRange, range };
  }
  return best;
}

/** Do the errors take only a handful of values, where a person's would spread out? */
function fewValues(errors, notes, screens) {
  let best = { score: 0 };
  for (const wide of [1, 3]) {
    const left = [...errors], ranges = [];
    for (let m = 1; m <= 6 && left.length; m++) {
      let top = [], centre = 0;
      for (const v of new Set(left)) { const hit = left.filter((x) => Math.abs(x - v) <= (wide - 1) / 2); if (hit.length > top.length) { top = hit; centre = v; } }
      for (const x of top) left.splice(left.indexOf(x), 1);
      ranges.push([centre - (wide - 1) / 2, centre + (wide - 1) / 2]); ranges.sort((a, b) => a[0] - b[0]);
      const score = surprise(1 - left.length / errors.length, chanceOf(ranges, notes, screens), errors.length) - m * (LUCK + 1);
      if (score > best.score) best = { score, values: m };
    }
  }
  return best;
}

/** How often the steadiest person's taps on two like notes are off by the same amount, on this screen. */
const sameByChance = (screens, near) => Math.max(...screens.map((frames) => sameOn(frames, near)));
function sameOn(frames, near) {
  if (!frames) return 2 * below((near + 0.5) / (BEST_SPREAD_MS * Math.SQRT2)) - 1;
  const p = (k) => below((k + 0.5) * frames.gap / BEST_SPREAD_MS) - below((k - 0.5) * frames.gap / BEST_SPREAD_MS);
  let s = 0; for (let k = -6; k <= 6; k++) if (Math.abs(k) * frames.gap < 60) s += p(k) * [0, 1, -1].reduce((q, d) => q + (Math.abs(d) * frames.gap <= near ? p(k + d) : 0), 0);
  return s;
}

/** Does each error repeat the one a few notes back, as if read from a list? */
function inOrder(hits, screens) {
  const near = 2, errors = hits.map(({ error }) => error), n = errors.length; let alike = 0, best = { score: 0 };
  for (let i = 0; i < n; i++) for (let k = 0; k < i; k++) if (Math.abs(errors[i] - errors[k]) <= near) alike++;
  const chance = Math.max(alike / (n * (n - 1) / 2), sameByChance(screens, near));
  const byNote = []; for (const h of hits) byNote[h.index] = h.error;
  for (const list of [errors, byNote]) for (let back = 1; back <= 16; back++) {
    let pairs = 0, same = 0;
    for (let i = back; i < list.length; i++) if (list[i] !== undefined && list[i - back] !== undefined) { pairs++; if (Math.abs(list[i] - list[i - back]) <= near) same++; }
    if (pairs < MIN_HITS) continue;
    const score = surprise(same / pairs, chance, pairs) - LUCK;
    if (score > best.score) best = { score, back, same, pairs };
  }
  return best;
}

/** How much of this round's tapping sits at the very same moments as an earlier round's, 0..1. */
function sameTaps(inputs, earlier) {
  let k = 0, same = 0;
  for (const [t] of inputs) {
    while (k < earlier.length && earlier[k][0] < t - 1) k++;
    if (k < earlier.length && earlier[k][0] <= t + 1) { same++; k++; }
  }
  return same / Math.max(inputs.length, earlier.length, 1);
}

/**
 * notes: [[t, lane]] of the round. hits: [[note time, tap time]]. inputs: all the taps.
 * earlier: taps of other finished rounds on the same song, by anyone.
 * before: the evidence from this person's last few rounds, so a little, again and again, adds up.
 * Returns { reason, evidence, together }. reason: why it looks like a machine, for the person who checks it, or null.
 * together: true when it takes the earlier rounds to see it, so those need a look too.
 */
export function checkTiming({ notes, hits, inputs, earlier = [], before = [] }) {
  const taps = hits.length >= MIN_HITS ? hits.map(([, tap]) => tap) : inputs.map(([t]) => t), screens = screensFor(taps);
  if (inputs.length >= MIN_HITS) for (const old of earlier) {
    const same = sameTaps(inputs, old);
    if (same >= 0.8 && surprise(same, Math.max(0.3, sameByChance(screens, 2)), inputs.length) - LUCK >= LIMIT) {
      return { reason: `${Math.round(same * 100)}% of the taps are at the same millisecond as in an earlier round.`, evidence: 0 };
    }
  }
  if (hits.length < MIN_HITS) return { reason: null, evidence: 0 };
  const index = new Map(notes.map(([t], i) => [t, i])), errors = hits.map(([note, tap]) => tap - note), at = hits.map(([note]) => note);
  const steady = tooSteady(errors, at, screens), evidence = Math.max(-LUCK, Math.min(LIMIT, steady.score - LUCK));
  const total = before.reduce((s, e) => s + e, evidence);
  if (steady.score - LUCK >= LIMIT) return { reason: `${steady.inRange} of ${hits.length} hits are between ${steady.range[0]} and ${steady.range[1]} ms off. People spread out more than that.`, evidence };
  const few = fewValues(errors, at, screens);
  if (few.score >= LIMIT) return { reason: `The hits are off by the same ${few.values} amounts again and again.`, evidence };
  const order = inOrder(hits.map(([note, tap]) => ({ index: index.get(note), error: tap - note })), screens);
  if (order.score >= LIMIT) return { reason: `${order.same} of ${order.pairs} hits are off by the same amount as the one ${order.back} before.`, evidence };
  if (evidence > 1 && total >= LIMIT) return { reason: `${before.length + 1} rounds together are steadier than a person can be.`, evidence, together: true };
  return { reason: null, evidence };
}
