import test from 'node:test';
import assert from 'node:assert/strict';
import { machineReason } from '../../server/arena/machine.js';
import { dealNotes, rng, scoreRound, tapAllowed } from '../../shared/arena/score.js';

const r = rng(2027), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const pick = (a, b) => a + r() * (b - a);
const songs = Array.from({ length: 40 }, () => { const beat = pick(330, 850), end = pick(20_000, 60_000), out = []; for (let t = 2000 + pick(0, beat); t < end; t += beat * [0.5, 1, 1, 1.5][Math.floor(r() * 4)]) if (!out.length || t - out.at(-1)[0] >= 200) out.push([Math.round(t), 50]); return out; });

/** Taps of one person on one round: their own steadiness and habits, on hardware that rounds time. */
function human(notes, { spread, offset }) {
  const tick = [1, 1000 / 60, 1000 / 60, 1000 / 120, 8, 1000 / 240][Math.floor(r() * 6)], phase = r() < 0.2 ? 0 : r() * tick;   // sometimes two rounds line up exactly
  const miss = pick(0, 0.2), tiredness = pick(0, 0.6), drift = gauss() * 10, twice = r() < 0.3 ? 0.08 : 0, wrong = pick(0, 0.08), taps = [];
  let sway = 0;
  notes.forEach(([t, lane], i) => {
    const through = i / notes.length;
    sway = 0.5 * sway + gauss() * spread * 0.5;                   // people run early or late for a few notes at a time
    if (r() < miss * (1 + tiredness * through)) return;
    const at = t + offset + drift * through + sway + gauss() * spread * 0.82 * (1 + tiredness * through);
    const seen = Math.round(Math.ceil((at - phase) / tick) * tick + phase), l = r() < wrong ? (lane + 1) % 3 : lane;
    taps.push([seen, l]); if (r() < twice) taps.push([seen + Math.round(pick(50, 130)), l]);
  });
  return fair(taps);
}
const fair = (taps) => { const ok = []; for (const tap of taps.sort((a, b) => a[0] - b[0])) if (tap[0] > 0 && tapAllowed(ok, ...tap)) ok.push(tap); return ok; };
const check = (notes, inputs, earlier) => machineReason({ errors: scoreRound(notes, inputs).errors, inputs, earlier });

test('people are never flagged: 40,000 rounds, spreads from 8 to 60 ms, offsets to 80 ms', () => {
  const flagged = []; let rounds = 0, judged = 0;
  for (let p = 0; p < 8000; p++) {
    const expert = r() < 0.25, who = { spread: expert ? pick(8, 12) : pick(12, 60), offset: expert ? pick(-25, 25) : pick(-80, 80) }, song = songs[p % songs.length], earlier = [];
    for (let k = 0; k < 5; k++) {
      const notes = dealNotes(song, r), inputs = human(notes, who), why = check(notes, inputs, earlier);
      rounds++; if (scoreRound(notes, inputs).errors.length >= 25) judged++;
      if (why) flagged.push(`${why} spread ${who.spread.toFixed(1)} offset ${who.offset.toFixed(0)}`);
      earlier.push(inputs);
    }
  }
  assert.equal(rounds, 40_000); assert.ok(judged > 25_000, `${judged} long enough to judge`);
  assert.deepEqual(flagged, []);
});

test('machines: how many of each kind are caught', (t) => {
  const caught = (make, n = 400) => { let hits = 0; for (let i = 0; i < n; i++) { const song = songs[i % songs.length], notes = dealNotes(song, r); if (song.length < 32) { i--; n = Math.max(n, i); songs.push(songs.shift()); continue; } const [inputs, earlier] = make(notes, song); if (check(notes, fair(inputs), earlier ?? [])) hits++; } return hits / n; };
  const wobbly = (sd) => (notes) => [notes.map(([at, l]) => [Math.round(at + gauss() * sd), l])];
  const rates = {
    'exactly on time': caught((n) => [n.map((x) => [...x])]),
    'always 37 ms late': caught((n) => [n.map(([at, l]) => [at + 37, l])]),
    'perfect with 15% misses': caught((n) => [n.filter(() => r() > 0.15).map((x) => [...x])]),
    'perfect with a quarter wild': caught((n) => [n.map(([at, l]) => [r() < 0.25 ? Math.round(at + pick(-130, 130)) : at, l])]),
    'the same wobble every round': caught((n, song) => { const w = song.map(() => gauss() * 20), one = () => fair(n.map(([at, l], i) => [Math.round(at + w[i]), l])); return [one(), [one()]]; }),
    'wobble of 2 ms': caught(wobbly(2)), 'wobble of 3 ms': caught(wobbly(3)), 'wobble of 4 ms': caught(wobbly(4)), 'wobble of 6 ms': caught(wobbly(6)), 'copies a person (15 ms)': caught(wobbly(15)),
  };
  for (const [k, v] of Object.entries(rates)) t.diagnostic(`${k}: ${(v * 100).toFixed(1)}%`);
  for (const k of ['exactly on time', 'always 37 ms late', 'perfect with 15% misses', 'perfect with a quarter wild', 'the same wobble every round', 'wobble of 2 ms']) assert.ok(rates[k] >= 0.98, `${k}: ${rates[k]}`);
  assert.ok(rates['copies a person (15 ms)'] < 0.01, 'a good copy of a person is not caught, and we say so');
});
