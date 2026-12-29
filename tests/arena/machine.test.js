import test from 'node:test';
import assert from 'node:assert/strict';
import { checkTiming, checkTogether, errorsOf } from '../../server/arena/machine.js';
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
/** Plays the same song a few times. tapsFor(notes) gives the taps. Returns the rounds, each with how it was found out: 'alone', 'together' or null. */
function session(beats, times, tapsFor) {
  const rounds = [];
  for (let id = 0; id < times; id++) {
    const notes = dealNotes(beats, r), inputs = tapsFor(notes), { hits, accuracy } = scoreRound(notes, inputs);
    rounds.push({ id, inputs, accuracy, errors: errorsOf(notes, hits), ...checkTiming({ notes, hits, inputs, earlier: rounds }), found: null });
    const round = rounds.at(-1); if (round.reason) round.found = 'alone';
    for (const odd of checkTogether(rounds)) rounds[odd].found ??= 'together';
  }
  return rounds;
}
const steady = (offset) => (notes) => fair(notes.map(([at, l], i) => [Math.round(at + offset(i, at, l)), l]));

test('people are never flagged: 6 to 60 ms spread, on every kind of screen, half on songs in step with the screen', (t) => {
  const flagged = []; let rounds = 0;
  for (let p = 0; p < 378; p++) {
    const spread = [6, 7, 8, 10, 15, 30, 60][p % 7], hz = [30, 60, 90, 120, 144, 125, 240, 59.94, 0][Math.floor(p / 7) % 9], who = { spread, hz, offset: pick(-60, 60), style: p % 4 < 2 ? habits() : NONE };
    const phase = pick(0, 17), played = session(song({ onFrames: Math.floor(p / 63) % 2 === 0 }), 6, (notes) => human(notes, { ...who, phase: r() < 0.3 ? phase : pick(0, 34) }));
    rounds += played.length; for (const x of played) if (x.found) flagged.push(`${x.found} ${x.reason} spread ${spread}, ${hz} Hz`);
  }
  t.diagnostic(`${rounds} rounds, ${flagged.length} flagged`);
  assert.deepEqual(flagged, []);
});

test('programs whose errors can be guessed are caught, most in one round and the rest within a few', (t) => {
  const nextFrame = (hz) => () => { const tick = 1000 / hz, phase = pick(0, tick); return steady((_, at) => Math.ceil((at - phase) / tick) * tick + phase - at); };
  const list = (n, wobble = 0) => () => { const o = Array.from({ length: n }, () => gauss() * 18); return steady((i) => o[i % n] + gauss() * wobble); };
  const kinds = {                                                  // [program, caught in one round, within five], at least
    // On a song in step with a 30 Hz screen, one perfect round could be very steady hands and luck. Five could not.
    'exactly on time': [() => steady(() => 0), 0.4, 1], 'always 37 ms late': [() => steady(() => 37), 0.4, 1],
    'a wobble of 2 ms': [() => steady(() => gauss() * 2), 0.6, 0.9], 'a wobble of 4 ms': [() => steady(() => gauss() * 4), 0, 0.9],
    'the next 120 Hz frame': [nextFrame(120), 0.6, 0.95],
    'a list of 3 in turn': [list(3), 0.9, 1], 'a list of 17 in turn': [list(17), 0.9, 1], 'a list of 11, give or take 2 ms': [list(11, 2), 0.7, 0.9],
    'a wave': [() => { const a = pick(12, 40), w = pick(0.1, 2); return steady((i) => a * Math.sin(w * i) + gauss()); }, 0.8, 1],
    'a slow slide from early to late': [() => steady((i) => -40 + i + gauss()), 0.4, 0.95],
    'its own error for each lane': [() => { const o = [pick(-40, -10), 0, pick(10, 40)]; return steady((_i, _t, l) => o[l] + gauss()); }, 0.9, 1],
    'lanes on top of a wave': [() => { const o = [pick(-30, 30), 0, pick(-30, 30)], w = pick(0.1, 0.8); return steady((i, _t, l) => o[l] + 12 * Math.sin(w * i) + gauss()); }, 0.7, 0.95],
    'half the song exact, half like a person': [() => steady((i) => (i < 40 ? 0 : gauss() * 25)), 0.8, 1],
    'exact on half the notes, wild on the rest': [() => steady(() => (r() < 0.5 ? 0 : pick(-60, 60))), 0.5, 0.9],
  };
  const share = {};
  for (const [name, [make, once, soon]] of Object.entries(kinds)) {
    const n = 20; let first = 0, any = 0;
    for (let i = 0; i < n; i++) { const played = session(song({ onFrames: i % 2 === 0, count: 80 }), 5, make()); first += Boolean(played[0].reason); any += played.some((x) => x.found); }
    share[name] = [first / n, any / n, once, soon]; t.diagnostic(`${name}: ${Math.round(100 * first / n)}% in one round, ${Math.round(100 * any / n)}% within five`);
  }
  for (const [name, [first, any, once, soon]] of Object.entries(share)) assert.ok(first >= once && any >= soon, `${name}: ${first}, ${any}`);
});

test('what can not be told apart is not flagged, and we say so: a program that copies a person', () => {
  for (let i = 0; i < 20; i++) assert.ok(session(song({ onFrames: false, count: 80 }), 5, steady(() => gauss() * 15)).every((x) => !x.found));
});

test('playing more rounds, or bad ones in between, does not help a program', () => {
  let held = 0; const n = 20;
  for (let i = 0; i < n; i++) {
    let turn = 0; const good = steady(() => gauss() * 4), junk = steady(() => pick(-130, 130));
    const played = session(song({ onFrames: false, count: 60 }), 16, (notes) => (turn++ % 2 ? junk(notes) : good(notes)));
    held += Boolean([...played].sort((a, b) => b.accuracy - a.accuracy)[0].found);
  }
  assert.ok(held >= 0.95 * n, `its best round was held in ${held} of ${n}`);
});

test('the same taps, or the same mistakes on other lanes, are caught when they come back', () => {
  for (let i = 0; i < 40; i++) {
    const beats = song({ onFrames: i % 2 === 0, count: 60 }), wobble = beats.map(() => gauss() * 20), shake = i % 4 < 2 ? 0 : 1.5;
    assert.ok(session(beats, 2, steady((k) => wobble[k] + gauss() * shake))[1].reason, `shake ${shake}`);
  }
});

test('a tap that rounding puts a little beside its frame is not a sign of a machine', () => {
  // A made-up person: 12 ms of spread, a 144 Hz screen, a song in step with it. This very round was once flagged with full certainty.
  const times = [2012, 2262, 3012, 3512, 4012, 4762, 5262, 5512, 7512, 7762, 8512, 9262, 10012, 10512, 11012, 11262, 11762, 12012, 12762, 13262, 13762, 14512, 15512, 16262, 16512, 17012, 17512, 18262, 18762, 19512, 20012, 20512, 20762, 21262, 22012, 22262, 22512, 22762, 23262, 23512, 24012, 24762, 25262, 25762, 26262, 26512, 27012, 27512, 28012, 28762, 29262, 29762, 30512, 31262, 31762, 32262, 33012, 33512, 33762];
  const errors = [-23, 11, -3, 18, 4, 11, -23, -17, -10, 11, -3, 4, -3, -114, -23, -3, -23, -3, -10, -10, -17, -10, -17, 60, 11, -30, -17, 11, -23, -10, -10, 11, -3, -23, 18, -23, -10, 25, -3, -3, -23, 4, -17, -23, -3, -3, -23, 4, -23, 4, -10, -10, 4, -10, -3, 4, 4, 4, -10];
  const notes = times.map((at, i) => [at, i % 3]), hits = times.map((at, i) => [at, at + errors[i]]), inputs = hits.map(([, tap], i) => [tap, i % 3]);
  assert.equal(checkTiming({ notes, hits, inputs }).reason, null);
});
