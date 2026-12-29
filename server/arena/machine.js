/**
 * Looks for timing that no person has. A person's taps are partly chance: whatever we know about their other taps,
 * the lane or the moment in the song, we can't guess the next one closer than about 6 ms. A program that adds its
 * mistakes by rule can be guessed. So we try many ways to guess each tap from the others, and ask how likely it is
 * that the steadiest person we can imagine, on this very screen, would be guessed so well.
 *
 * Evidence is in natural logs: 8 means about 1 in 3,000. It adds up over a player's rounds, so trying again doesn't
 * help a program, and a person's rounds count against it. tests/arena/machine.test.js has the numbers.
 *
 * Screens matter. A phone may see a touch only when it draws a frame, so a steady person's taps fall on frames,
 * and when the beat lines up with the frames, many of their taps are off by exactly the same amount.
 *
 * It can't catch a program that copies the chance in human timing. Nothing that sees only taps can.
 */
const STEADIEST_MS = 6;               // spread of the steadiest person: nobody tapping on glass is known to wobble less
const GUESSED_MS = 5.5;               // what is left of that once slow sway and drift are guessed away
const MIN_HITS = 25;                  // with fewer hits, luck could look like a machine, and the score is low anyway
export const LIMIT = 8;               // evidence needed to set a round aside
const CARE = 2;                       // taken off every guess, on top of a price for how many we tried
const RATES = [30, 60, 72, 75, 90, 100, 120, 125, 144, 165, 180, 240];   // screens and touch panels, in Hz
const SLOW_FRAME_MS = 25;
const LUCKY = 1.7;                    // evidence of a perfect round that only a slow screen could explain
const ROUNDED = 1.3;                  // notes and taps are whole milliseconds and frames are estimated, so an error can be this far from its frame

/* ---------- small sums ---------- */

const sum = (list) => list.reduce((a, b) => a + b, 0);
export const mean = (list) => sum(list) / list.length;
const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
export const spreadOf = (list) => { const m = mean(list); return Math.sqrt(sum(list.map((x) => (x - m) ** 2)) / list.length); };

/** Chance that a normal value is below x. */
function below(x) {
  const t = 1 / (1 + 0.2316419 * Math.abs(x)), d = 0.3989422804 * Math.exp(-x * x / 2);
  const p = d * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x > 0 ? 1 - p : p;
}
const inside = (half, spread) => 2 * below(half / spread) - 1;

/** How surprising it is to see a share this high in n tries when the true chance is p at most (Chernoff's bound). */
function surprise(share, p, n) {
  if (share <= p) return 0;
  p = Math.min(p, 0.9999);
  return n * (share * Math.log(share / p) + (share < 1 ? (1 - share) * Math.log((1 - share) / (1 - p)) : 0));
}

/* ---------- the screen ---------- */

/** How well these times fit a clock with this rate: size is 1 when all are at the same point of a frame, near 0 when anywhere. */
function fit(times, hz) {
  const turn = 2 * Math.PI * hz / 1000; let c = 0, s = 0;
  for (const t of times) { c += Math.cos(turn * t); s += Math.sin(turn * t); }
  return { hz, size: Math.hypot(c, s) / times.length, first: Math.atan2(s, c) / turn };
}

/**
 * Every screen these taps could have come from: { rate, gap, first } of its frames in ms, or just null when they
 * fall anywhere. Very steady taps fit more than one, and the tests then believe whichever explains a person best.
 */
function screensFor(taps) {
  const screens = [], step = 200 / Math.max(5000, taps.at(-1) - taps[0]);        // fine enough that no frame is lost by the end of the song
  for (const rate of RATES) {
    if (screens.some((s) => rate % s.rate === 0)) continue;        // a 120 Hz screen would also show taps between the 60 Hz frames
    let best = { size: 0 };                                        // no clock is exact, so look a little to each side
    for (let hz = rate * 0.9985; hz <= rate * 1.0015; hz += step) { const x = fit(taps, hz); if (x.size > best.size) best = x; }
    if (best.size < 0.7) continue;
    for (let hz = best.hz - step, to = best.hz + step; hz <= to; hz += step / 10) { const x = fit(taps, hz); if (x.size > best.size) best = x; }
    // Taps sit within about a millisecond of their frame. On short frames even that spreads them out.
    if (best.size >= Math.max(0.8, Math.exp(-((2 * Math.PI * best.hz / 1000) ** 2) / 2))) screens.push({ rate, gap: 1000 / best.hz, first: best.first });
  }
  return screens.length ? screens : [null];
}

/** Highest chance the steadiest person has of an error inside one of these [from, to] ranges, on any of these screens. */
const chanceOf = (ranges, notes, screens) => Math.max(...screens.map((frames) => chanceOn(ranges, notes, frames)));
function chanceOn(ranges, notes, frames) {
  const anywhere = inside(sum(ranges.map(([a, b]) => b - a + 1)) / 2, STEADIEST_MS);
  if (!frames) return anywhere;
  const { gap, first } = frames, phases = new Map();               // where in a frame each note falls, to half a millisecond
  for (const t of notes) { const u = Math.round(((((t - first) % gap) + gap) % gap) * 2) / 2; phases.set(u, (phases.get(u) ?? 0) + 1); }
  const from = ranges[0][0], to = ranges.at(-1)[1], cells = [];    // frames that would give such an error, for each phase
  for (const [u, n] of phases) for (let e = -u + gap * Math.ceil((from - ROUNDED + u) / gap); e <= to + ROUNDED; e += gap) if (ranges.some(([a, b]) => e >= a - ROUNDED && e <= b + ROUNDED)) cells.push([e, n / notes.length]);
  let most = anywhere;                                             // frames only make it likelier that taps land on the same spot
  for (const spread of to - from > 40 ? [STEADIEST_MS, 10, 16, 30] : [STEADIEST_MS]) for (let mid = from - gap / 2; mid <= to + gap / 2; mid += gap / 10) {
    let p = 0; for (const [e, share] of cells) p += share * (below((e + gap / 2 - mid) / spread) - below((e - gap / 2 - mid) / spread));
    most = Math.max(most, p);
  }
  return most;
}

/** Highest chance that a guess is right to within `near` ms. pair: the guess is a single other tap, which has a person's chance in it too. */
const guessChance = (near, screens, pair) => Math.max(...screens.map((frames) => guessOn(near, frames, pair)));
function guessOn(near, frames, pair) {
  const loose = inside(near + 0.5, GUESSED_MS * (pair ? Math.SQRT2 : 1));
  if (!frames) return loose;
  const { gap } = frames;
  if (!pair) return Math.max(loose, inside((Math.floor((2 * near + 1) / gap) + 1) * gap / 2, GUESSED_MS));
  const cell = (k) => below((k + 0.5) * gap / GUESSED_MS) - below((k - 0.5) * gap / GUESSED_MS), reach = Math.floor((near + 1) / gap), wide = Math.ceil(40 / gap);
  let p = 0; for (let k = -wide; k <= wide; k++) for (let d = -reach; d <= reach; d++) p += cell(k) * cell(k + d);
  return Math.max(loose, p);
}

/* ---------- ways to be too exact ---------- */

/** Are the errors, or many of them, packed closer together than a person can hold them? */
function tooSteady(errors, notes, screens) {
  const e = [...errors].sort((a, b) => a - b), n = e.length; let best = { score: -CARE };
  for (const share of [1, 0.98, 0.95, 0.9, 0.85, 0.8, 0.7, 0.6, 0.45, 0.3, 0.2]) {
    const k = Math.ceil(share * n); let at = 0;
    for (let i = 0; i + k <= n; i++) if (e[i + k - 1] - e[i] < e[at + k - 1] - e[at]) at = i;
    if (e[at + k - 1] - e[at] > 8 * STEADIEST_MS) continue;        // anyone can do that
    const range = [e[at], e[at + k - 1]], inRange = e.filter((x) => x >= range[0] && x <= range[1]).length;
    const score = surprise(inRange / n, chanceOf([range], notes, screens), n) - CARE;
    if (score > best.score) best = { score, reason: `${inRange} of ${n} hits are between ${range[0]} and ${range[1]} ms off. People spread out more than that.` };
  }
  return best;
}

/** The same for one stretch of the song: a program that only sometimes plays badly. */
function exactStretch(errors, notes, screens) {
  const n = errors.length; let best = { score: -CARE };
  for (let long = 16; long < n; long = Math.ceil(long * 1.4)) {
    let at = -1, tight = Infinity;
    for (let i = 0; i + long <= n; i++) { const part = errors.slice(i, i + long).sort((a, b) => a - b), wide = part.at(-2) - part[1]; if (wide < tight) { tight = wide; at = i; } }
    if (tight > 4 * STEADIEST_MS) continue;
    const part = errors.slice(at, at + long), sorted = [...part].sort((a, b) => a - b), range = [sorted[1], sorted.at(-2)];
    const score = surprise(part.filter((x) => x >= range[0] && x <= range[1]).length / long, chanceOf([range], notes.slice(at, at + long), screens), long) - CARE - Math.log(8 * n / long);
    if (score > best.score) best = { score, reason: `${long} hits in a row are all between ${range[0]} and ${range[1]} ms off.` };
  }
  return best;
}

/** Do the errors take only a handful of values, where a person's would spread out? */
function fewValues(errors, notes, screens) {
  let best = { score: -CARE };
  for (const wide of [1, 3]) {
    const left = [...errors], ranges = [];
    for (let m = 1; m <= 6 && left.length; m++) {
      let top = [], centre = 0;
      for (const v of new Set(left)) { const hit = left.filter((x) => Math.abs(x - v) <= (wide - 1) / 2); if (hit.length > top.length) { top = hit; centre = v; } }
      for (const x of top) left.splice(left.indexOf(x), 1);
      ranges.push([centre - (wide - 1) / 2, centre + (wide - 1) / 2]); ranges.sort((a, b) => a[0] - b[0]);
      const score = surprise(1 - left.length / errors.length, chanceOf(ranges, notes, screens), errors.length) - m * (CARE + 1);
      if (score > best.score) best = { score, reason: `The hits are off by the same ${m} amounts again and again.` };
    }
  }
  return best;
}

/** Are the errors all steps of the same size, though the taps themselves don't fall on the frames of any screen? */
function inSteps(errors, taps, screens) {
  const none = { score: -CARE }, n = errors.length; let size = 0, gap = 0;
  if (screens[0]) return none;
  for (let g = 3; g <= 11; g += 0.05) { const x = fit(errors, 1000 / g).size; if (x > size) { size = x; gap = g; } }
  const score = n * size * size - 6 - CARE;
  if (score < 0) return none;
  const step = 200 / Math.max(5000, taps.at(-1) - taps[0]);
  for (let hz = 940 / gap; hz <= 1060 / gap; hz += step) if (fit(taps, hz).size > 0.5) return none;        // a screen we don't know
  return { score, reason: `The hits are off by whole steps of ${+gap.toFixed(1)} ms.` };
}

/* ---------- ways to guess a tap from the others ---------- */

/** How well these guesses do. left: what remains of each error once guessed. tried: how many guesses like this we made. */
function guessed(left, screens, { pair = false, tried = 1, reason }) {
  const n = left.length, within = (near) => left.filter((x) => Math.abs(x) <= near + 0.5).length / n; let score = 0;
  if (n < MIN_HITS) return { score: -CARE };
  for (const near of [1, 2, 3, 5]) score = Math.max(score, surprise(within(near), guessChance(near, screens, pair), n));
  score -= CARE + Math.log(tried);
  // A screen this slow can hide every wobble of very steady hands, if each tap falls well inside a frame.
  // That is luck, and hardly anyone has it in five rounds.
  if (within(2) >= 0.95 && screens.some((s) => s?.gap > SLOW_FRAME_MS)) score = Math.max(score, LUCKY);
  return { score, reason };
}

/**
 * Least squares, each error guessed by a rule worked out from all the others. A guess that never saw the tap can't
 * come closer than the chance in it, however many columns there are.
 */
function byRule(columns, y) {
  const n = y.length, k = columns.length, A = columns.map((a, i) => [...columns.map((b, j) => { let s = i === j ? 1e-6 * n : 0; for (let r = 0; r < n; r++) s += a[r] * b[r]; return s; }), ...columns.map((_, j) => +(i === j))]);
  for (let i = 0; i < k; i++) {
    let top = i; for (let r = i + 1; r < k; r++) if (Math.abs(A[r][i]) > Math.abs(A[top][i])) top = r;
    [A[i], A[top]] = [A[top], A[i]];
    const d = A[i][i]; if (Math.abs(d) < 1e-12) return y;
    for (let c = i; c < 2 * k; c++) A[i][c] /= d;
    for (let r = 0; r < k; r++) if (r !== i && A[r][i]) { const f = A[r][i]; for (let c = i; c < 2 * k; c++) A[r][c] -= f * A[i][c]; }
  }
  const inverse = A.map((row) => row.slice(k)), by = columns.map((a) => { let s = 0; for (let r = 0; r < n; r++) s += a[r] * y[r]; return s; }), rule = inverse.map((row) => sum(row.map((v, j) => v * by[j])));
  return y.map((v, r) => {
    let guess = 0, own = 0;
    for (let i = 0; i < k; i++) { guess += rule[i] * columns[i][r]; let s = 0; for (let j = 0; j < k; j++) s += inverse[i][j] * columns[j][r]; own += columns[i][r] * s; }
    return (v - guess) / Math.max(0.05, 1 - own);
  });
}

/** Each error against the average of the others in its group. */
function byGroup(errors, group) {
  const groups = new Map();
  errors.forEach((e, i) => { const g = groups.get(group(i)) ?? { n: 0, s: 0 }; g.n++; g.s += e; groups.set(group(i), g); });
  return errors.flatMap((e, i) => { const g = groups.get(group(i)); return g.n > 2 ? [e - (g.s - e) / (g.n - 1)] : []; });
}

/** hits: [{ i, t, lane, error }], i counting the song's notes. Every guess, with the evidence it gives. */
function guesses(hits, screens) {
  const e = hits.map((h) => h.error), n = e.length, all = [], add = (left, options) => all.push(guessed(left, screens, options));
  // From the taps just before and after: any slow drift, wave or walk.
  for (const w of [1, 2, 3]) add(e.slice(w, n - w).map((x, k) => { let s = 0; for (let d = 1; d <= w; d++) s += e[k + w - d] + e[k + w + d]; return x - s / 2 / w; }), { tried: 3, pair: false, reason: 'Each hit is off by almost exactly the average of the hits around it.' });
  // From one tap some way back, counted in hits, in notes, or in notes of the same lane.
  const byNote = [], lanes = [[], [], []]; for (const h of hits) { byNote[h.i] = h.error; lanes[h.lane].push(h.error); }
  const back = (list, p) => { const out = []; for (let i = p; i < list.length; i++) if (list[i] !== undefined && list[i - p] !== undefined) out.push(list[i] - list[i - p]); return out; };
  const most = Math.min(48, n - MIN_HITS);
  for (let p = 1; p <= most; p++) for (const list of [e, byNote]) add(back(list, p), { pair: true, tried: 2 * most, reason: `Hits are off by the same amount as the one ${p} before.` });
  for (let p = 1; p <= 8; p++) add(lanes.flatMap((list) => back(list, p)), { pair: true, tried: 8, reason: 'Hits are off by the same amount as an earlier one in the same lane.' });
  // From taps that came after a like run of taps: any rule that works out the next error from the last ones.
  for (const past of [1, 2, 3]) {                                  // priced higher: one tap can be the guess for many
    const left = [];
    for (let i = past; i < n; i++) {
      let near = Infinity, next = 0;
      for (let j = past; j < n; j++) { if (Math.abs(i - j) < 2) continue; let d = 0; for (let b = 1; b <= past; b++) d = Math.max(d, Math.abs(e[i - b] - e[j - b])); if (d < near) { near = d; next = e[j]; } }
      left.push(e[i] - next);
    }
    add(left, { pair: true, tried: 20, reason: `What comes next can be read from the last ${past === 1 ? 'hit' : `${past} hits`}.` });
  }
  // From the lane, the lane before, and the time between notes.
  const lane = (i) => hits[i].lane, last = (i) => hits[i - 1]?.lane ?? -1, wait = (i) => (i ? Math.round((hits[i].t - hits[i - 1].t) / 15) : -1);
  for (const group of [lane, (i) => 4 * lane(i) + last(i), wait, (i) => 8 * wait(i) + lane(i)]) add(byGroup(e, group), { tried: 4, reason: 'How far off a hit is depends on its lane or on the time between notes.' });
  // From all of that together, as a straight rule.
  const from = 6, y = e.slice(from), rows = y.map((_, k) => k + from), one = rows.map(() => 1), time = rows.map((i) => 2 * i / n - 1);
  const past = (count) => Array.from({ length: count }, (_, b) => rows.map((i) => e[i - b - 1] / 20)), isLane = [0, 1].map((l) => rows.map((i) => +(lane(i) === l))), wasLane = [0, 1].map((l) => rows.map((i) => +(last(i) === l)));
  const gaps = [rows.map((i) => (hits[i].t - hits[i - 1].t) / 500), rows.map((i) => ((hits[i + 1]?.t ?? hits[i].t + 500) - hits[i].t) / 500)];
  for (const columns of [past(2), past(6), [time, ...isLane], [...past(2), ...isLane, ...wasLane, time], [...past(4), ...isLane, ...wasLane, ...gaps, time, time.map((x) => x * x)]]) {
    add(byRule([one, ...columns], y), { tried: 5, reason: 'How far off a hit is follows a rule: it can be worked out from the hits before it, the lane and the time.' });
  }
  // From the taps on both sides and their lanes: a drift or wave with something added for each lane.
  const mid = e.map((_, i) => i).slice(3, n - 3), beside = [1, 2, 3].map((d) => mid.map((i) => (e[i - d] + e[i + d]) / 40)), laneBeside = [0, 1, 2].flatMap((d) => [0, 1].map((l) => mid.map((i) => (+(lane(i - d) === l) + +(lane(i + d) === l)) / 2)));
  for (const columns of [beside, [...beside.slice(0, 2), ...laneBeside], [...beside, ...laneBeside]]) add(byRule([mid.map(() => 1), ...columns], mid.map((i) => e[i])), { tried: 3, reason: 'How far off a hit is can be worked out from its lane and the hits around it.' });
  // From a steady wave over the song, slow or fast.
  const length = hits.at(-1).t - hits[0].t, waves = 2 * n, half = e.map((x) => x - mean(e)); let top = { size: 0 };
  for (let k = 1; k <= waves; k++) {
    const hz = k / 2 / length; let c = 0, s = 0;
    for (let i = 0; i < n; i++) { const a = 2 * Math.PI * hz * hits[i].t; c += half[i] * Math.cos(a); s += half[i] * Math.sin(a); }
    if (Math.hypot(c, s) > top.size) top = { size: Math.hypot(c, s), hz };
  }
  for (const nudge of [-0.2, -0.1, 0, 0.1, 0.2]) {
    const turn = 2 * Math.PI * (top.hz + nudge / length);
    add(byRule([hits.map(() => 1), ...[1, 2].flatMap((m) => [hits.map((h) => Math.cos(m * turn * h.t)), hits.map((h) => Math.sin(m * turn * h.t))])], e), { tried: 5 * waves, reason: 'How early or late the hits are goes up and down in a perfect wave.' });
  }
  return all;
}

/* ---------- other rounds ---------- */

/** How much of this round's tapping sits at the very same moments as an earlier round's, 0..1. */
function sameTaps(inputs, earlier) {
  let k = 0, same = 0;
  for (const [t] of inputs) {
    while (k < earlier.length && earlier[k][0] < t - 1) k++;
    if (k < earlier.length && earlier[k][0] <= t + 1) { same++; k++; }
  }
  return same / Math.max(inputs.length, earlier.length, 1);
}

/** How alike two lists of errors are, note by note: 1 is the same ups and downs, 0 nothing in common. */
export function alike(a, b, shift = 0) {
  let n = 0, x = 0, y = 0, xx = 0, yy = 0, xy = 0;
  for (let i = Math.max(0, shift), end = Math.min(a.length, b.length + shift); i < end; i++) {
    const p = a[i], q = b[i - shift]; if (p === null || q === null) continue;
    n++; x += p; y += q; xx += p * p; yy += q * q; xy += p * q;
  }
  const spread = (n * xx - x * x) * (n * yy - y * y);
  return n < MIN_HITS || spread <= 0 ? 0 : (n * xy - x * y) / Math.sqrt(spread);
}

/** Does the list of errors come back from another round, on the same notes or starting somewhere else, a bit earlier or later? Lists count the song's notes. */
function sameList(list, others, screens) {
  const n = list.length, tried = 1 + 2 * others.length * n; let best = { score: -CARE };
  for (const other of others) for (let shift = MIN_HITS - other.length; shift <= n - MIN_HITS; shift++) {
    if (alike(list, other, shift) < 0.6) continue;                 // quick to work out, and settles nearly all of them
    const left = []; for (let i = Math.max(0, shift); i < n && i - shift < other.length; i++) if (list[i] != null && other[i - shift] != null) left.push(list[i] - other[i - shift]);
    const mid = median(left), score = guessed(left.map((x) => x - mid), screens, { pair: true, tried: shift ? tried : 2 * others.length }).score;
    if (score > best.score) best = { score, reason: 'The mistakes are the same as in another round, one after the other.' };
  }
  return best;
}

/** How far off each note's hit was, in ms, null for a miss. hits: [[note time, tap time]]. */
export function errorsOf(notes, hits) {
  const byNote = new Map(hits.map(([t, tap]) => [t, tap - t]));
  return notes.map(([t]) => byNote.get(t) ?? null);
}

/**
 * notes: [[t, lane]] of the round. hits: [[note time, tap time]]. inputs: all the taps.
 * earlier: other finished rounds on the same song, by anyone: { inputs, errors }, errors as errorsOf gives them.
 * Returns { reason, evidence }. reason: why it looks like a machine, for the person who checks it, or null.
 */
export function checkTiming({ notes, hits, inputs, earlier = [] }) {
  const long = hits.length >= MIN_HITS, taps = long ? hits.map(([, tap]) => tap) : inputs.map(([t]) => t), screens = screensFor(taps), found = [{ score: -CARE }];
  if (inputs.length >= MIN_HITS) for (const old of earlier) {
    const same = sameTaps(inputs, old.inputs);
    if (same >= 0.8) found.push({ score: surprise(same, Math.max(0.3, guessChance(2, screens, true)), inputs.length) - CARE, reason: `${Math.round(same * 100)}% of the taps are at the same millisecond as in an earlier round.` });
  }
  if (long) {
    const at = new Map(notes.map(([t, lane], i) => [t, { i, lane }])), errors = hits.map(([note, tap]) => tap - note), times = hits.map(([note]) => note);
    found.push(tooSteady(errors, times, screens), exactStretch(errors, times, screens), fewValues(errors, times, screens), inSteps(errors, taps, screens),
      sameList(errorsOf(notes, hits), earlier.map((o) => o.errors).filter(Boolean), screens), ...guesses(hits.map(([t, tap]) => ({ ...at.get(t), t, error: tap - t })), screens));
  }
  const { score, reason } = found.reduce((a, b) => (b.score > a.score ? b : a));
  return { reason: score >= LIMIT ? reason : null, evidence: Math.min(score, 2 * LIMIT) };
}

/**
 * Weighs a player's rounds together. rounds: [{ id, evidence, accuracy }]. It looks at the best rounds first, because
 * those are the ones that win, so losing on purpose in between changes nothing.
 * Returns the ids of rounds that together look like a machine, or [].
 */
export function checkTogether(rounds) {
  const best = [...rounds].sort((a, b) => b.accuracy - a.accuracy); let total = 0, sure = 0;
  best.forEach((r, i) => { total += r.evidence; if (total >= LIMIT) sure = i + 1; });
  return best.slice(0, sure).filter((r) => r.evidence > 0).map((r) => r.id);
}
