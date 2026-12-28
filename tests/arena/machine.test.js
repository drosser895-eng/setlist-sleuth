import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTiming, ROUNDS_TOGETHER } from '../../server/arena/machine.js';
import { dealNotes, rng, scoreRound, tapAllowed } from '../../shared/arena/score.js';

const r = rng(2027), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const pick = (a, b) => a + r() * (b - a), oneOf = (list) => list[Math.floor(r() * list.length)];
const FRAME = 1000 / 60;

/** Note times. onFrames: the beat is a whole number of 60 Hz frames, the hardest case for telling steady people from machines. */
function song({ onFrames, count = Math.round(pick(40, 110)) }) {
  const beat = onFrames ? oneOf([20, 24, 27, 30, 32, 36, 40]) * FRAME : pick(330, 850), out = [];
  for (let t = 2000 + pick(0, 17); out.length < count; t += beat * (beat > 400 ? oneOf([0.5, 1, 1, 1.5]) : 1)) out.push([Math.round(t), 50]);
  return out;
}
const fair = (taps) => { const ok = []; for (const tap of taps.sort((a, b) => a[0] - b[0])) if (tap[0] > 0 && tapAllowed(ok, ...tap)) ok.push(tap); return ok; };

/** One person's habits: drifting, swaying, tiring, a beat they always rush, missed notes, wrong lanes, fingers that land twice. */
const habits = () => ({ miss: pick(0, 0.1), drift: gauss() * 8, rho: pick(0, 0.7), sway: pick(0, 0.6), every: oneOf([2, 3, 4]), rush: r() < 0.5 ? gauss() * (r() < 0.3 ? 30 : 10) : 0, tired: pick(0, 0.4), wrong: pick(0, 0.05), twice: r() < 0.3 ? 0.05 : 0 });
const NONE = { miss: 0, drift: 0, rho: 0, sway: 0, every: 2, rush: 0, tired: 0, wrong: 0, twice: 0 };
/** Their taps, seen only when the screen draws a frame. */
function human(notes, { spread, offset, hz, phase, style: s }) {
  const tick = 1000 / hz, seen = (at) => (hz ? Math.round(Math.ceil((at - phase) / tick) * tick + phase) : Math.round(at)), taps = []; let sway = 0;
  notes.forEach(([t, lane], i) => {
    const through = i / notes.length; sway = s.rho * sway + gauss() * spread * Math.sqrt(1 - s.rho ** 2) * s.sway;
    if (r() < s.miss) return;
    const at = t + offset + s.drift * through + (i % s.every ? 0 : s.rush) + sway + gauss() * spread * Math.sqrt(1 - s.sway ** 2) * (1 + s.tired * through), l = r() < s.wrong ? (lane + 1) % 3 : lane;
    taps.push([seen(at), l]); if (r() < s.twice) taps.push([seen(at + pick(50, 140)), l]);
  });
  return fair(taps);
}
const check = (notes, inputs, rest = {}) => checkTiming({ notes, inputs, hits: scoreRound(notes, inputs).hits, ...rest });

test('people are never flagged: 6 to 60 ms spread, on every kind of screen, half on songs in step with the screen', (t) => {
  const flagged = []; let rounds = 0;
  for (let p = 0; p < 1680; p++) {
    const spread = [6, 7, 8, 10, 15, 30, 60][p % 7], hz = [60, 90, 120, 125, 59.94, 0][Math.floor(p / 7) % 6], who = { spread, hz, offset: pick(-60, 60), style: p % 4 < 2 ? habits() : NONE };
    const notes = song({ onFrames: Math.floor(p / 42) % 2 === 0 }), phase = pick(0, 17), earlier = [], before = [];
    for (let k = 0; k < ROUNDS_TOGETHER; k++) {
      const dealt = dealNotes(notes, r), inputs = human(dealt, { ...who, phase: r() < 0.3 ? phase : pick(0, 17) }), { reason, evidence } = check(dealt, inputs, { earlier, before });
      rounds++; if (reason) flagged.push(`${reason} spread ${spread}, ${hz} Hz`);
      earlier.push(inputs); before.push(evidence);
    }
  }
  t.diagnostic(`${rounds} rounds, ${flagged.length} flagged`);
  assert.deepEqual(flagged, []);
});

test('machines are caught, most in one round and the rest within a few', (t) => {
  const steady = (offset) => (notes) => notes.map(([at, l], i) => [Math.round(at + offset(i, at)), l]);
  const nextFrame = (hz) => () => { const tick = 1000 / hz, phase = pick(0, tick); return steady((_, at) => Math.ceil((at - phase) / tick) * tick + phase - at); };
  const pattern = (n, spread = 18) => () => { const o = Array.from({ length: n }, () => gauss() * spread); return steady((i) => o[i % n]); };
  const pair = (choose) => () => { const a = pick(-40, 40), b = a + pick(8, 50); return steady((i) => (choose(i) ? a : b)); };
  const kinds = {                                                  // [machine, caught in one round, caught in five], at least, in 80-note rounds
    'exactly on time': [() => steady(() => 0), 0.9, 1], 'always 37 ms late': [() => steady(() => 37), 0.9, 1],
    'the next 60 Hz frame': [nextFrame(60), 0.9, 1], 'the next 120 Hz frame': [nextFrame(120), 0.95, 1],
    'two offsets in turn': [pair((i) => i % 2), 0.98, 1], 'two offsets in blocks of 8': [pair((i) => i % 16 < 8), 0.6, 0.98], 'two offsets at random': [pair(() => r() < 0.5), 0.5, 0.95],
    'a pattern of 3': [pattern(3), 0.95, 1], 'a pattern of 7': [pattern(7), 0.98, 1], 'a pattern of 12': [pattern(12), 0.98, 1],
    'a pattern of 5, give or take 1 ms': [() => { const o = Array.from({ length: 5 }, () => gauss() * 18); return steady((i) => o[i % 5] + oneOf([-1, 0, 1])); }, 0.98, 1],
    'perfect with 15% missed': [() => (notes) => notes.filter(() => r() > 0.15).map((x) => [...x]), 0.1, 1],
    'perfect with a quarter wild': [() => steady(() => (r() < 0.25 ? pick(-130, 130) : 0)), 0.5, 0.95],
    'a wobble of 2 ms': [() => steady(() => gauss() * 2), 0.9, 1], 'a wobble of 3 ms': [() => steady(() => gauss() * 3), 0.9, 1], 'a wobble of 4 ms': [() => steady(() => gauss() * 4), 0, 0.98],
    'a wobble of 15 ms, like a person': [() => steady(() => gauss() * 15), 0, 0],
  };
  const all = {};
  for (const [name, [make, once, soon]] of Object.entries(kinds)) for (const onFrames of [true, false]) {
    let first = 0, any = 0; const n = 60;
    for (let i = 0; i < n; i++) {
      const notes = song({ onFrames, count: 80 }), before = [];
      for (let k = 0; k < ROUNDS_TOGETHER; k++) {
        const dealt = dealNotes(notes, r), { reason, evidence } = check(dealt, fair(make()(dealt)), { before });
        if (reason) { any++; if (!k) first++; break; }
        before.push(evidence);
      }
    }
    all[`${name}${onFrames ? ', on frames' : ''}`] = [first / n, any / n, once, soon];
  }
  for (const [name, [first, any]] of Object.entries(all)) t.diagnostic(`${name}: ${Math.round(first * 100)}% in one round, ${Math.round(any * 100)}% within five`);
  for (const [name, [first, any, once, soon]] of Object.entries(all)) assert.ok(first >= once && any >= soon, `${name}: ${first}, ${any}`);
  assert.equal(all['a wobble of 15 ms, like a person'][1], 0, 'a good copy of a person is not caught, and we say so');
});

test('the same taps as an earlier round are caught, even few of them', () => {
  for (let i = 0; i < 100; i++) {
    const notes = song({ onFrames: i % 2 === 0, count: 30 }), wobble = notes.map(() => gauss() * 20), again = () => { const n = dealNotes(notes, r); return [n, fair(n.map(([t, l], k) => [Math.round(t + wobble[k]), l]))]; };
    const [, old] = again(), [dealt, inputs] = again();
    assert.match(check(dealt, inputs, { earlier: [old] }).reason, /earlier round/);
  }
});
