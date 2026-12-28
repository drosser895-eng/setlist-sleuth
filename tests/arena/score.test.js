import test from 'node:test';
import assert from 'node:assert/strict';
import { dealNotes, Judge, rng, scoreRound, tapAllowed } from '../../shared/arena/score.js';

const r = rng(5), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
const beats = Array.from({ length: 75 }, (_, i) => [2000 + i * 480 + (i % 3) * 30, 50]);
const fair = (taps) => { const ok = []; for (const tap of taps.sort((a, b) => a[0] - b[0])) if (tapAllowed(ok, ...tap)) ok.push(tap); return ok; };
/** The middle score of 300 rounds of this way of playing. */
const middle = (play) => Array.from({ length: 300 }, () => { const notes = dealNotes(beats, r); return scoreRound(notes, fair(play(notes))).score; }).sort((a, b) => a - b)[150];
/** An ordinary player: 40 ms of wobble, one note in eight missed. slip and twice: how often a finger lands in the wrong lane, or lands two times. */
const ordinary = ({ slip = 0.03, twice = 0 } = {}) => (notes) => notes.flatMap(([t, lane]) => {
  if (r() < 0.12) return [];
  const at = Math.round(t + 10 + gauss() * 40), taps = [[at, r() < slip ? (lane + 1) % 3 : lane]];
  if (r() < twice) taps.push([at + 50 + Math.floor(r() * 90), taps[0][1]]);
  return taps;
});

test('a tap in the wrong lane uses up the note it was meant for', () => {
  const judge = new Judge([[1000, 0], [1500, 2]]);
  const slip = judge.tap(1010, 1);
  assert.deepEqual([slip.grade, slip.note.lane, judge.missed, judge.stray], ['stray', 0, 1, 1]);
  assert.equal(judge.tap(1020, 0).grade, 'stray', 'too late to try another lane');
  assert.equal(judge.tap(1500, 2).grade, 'perfect', 'the next note is untouched');
  assert.deepEqual([judge.finish().missed, judge.finish().stray], [1, 2]);
});

test('a finger that lands twice costs nothing', () => {
  const judge = new Judge([[1000, 0], [1500, 1]]); judge.tap(1000, 0);
  const second = judge.tap(1080, 0);
  assert.deepEqual([second.grade, second.points, judge.combo, judge.stray, judge.score], ['bounce', 0, 1, 0, 100]);
  assert.equal(judge.tap(1200, 0).grade, 'stray', 'a new tap much later is a mistake');
});

test('close notes in different lanes can both be hit, early or late', () => {
  const judge = new Judge([[1000, 0], [1200, 1]]);
  assert.equal(judge.tap(1110, 1).note.t, 1200); assert.equal(judge.tap(1120, 0).note.t, 1000); assert.equal(judge.missed, 0);
});

test('pressing every lane on every beat is worth under a tenth of an ordinary score', (t) => {
  const typical = middle(ordinary()), all = {
    'at once': (n) => n.flatMap(([at]) => [0, 1, 2].map((l) => [at, l])),
    'in a new order each time': (n) => n.flatMap(([at]) => { const o = Math.floor(r() * 3); return [0, 1, 2].map((l) => [at + l * 3, (l + o) % 3]); }),
    'one after the other': (n) => n.flatMap(([at]) => [[at - 90, 0], [at, 1], [at + 90, 2]]),
    'just early': (n) => n.flatMap(([at]) => [[at - 150, 0], [at - 145, 1], [at, 2]]),
    'by hand': (n) => n.flatMap(([at]) => [0, 1, 2].map((l) => [Math.round(at + gauss() * 20), l])),
    'two lanes only': (n) => n.flatMap(([at]) => [[at, 0], [at + 1, 1]]),
  };
  for (const [name, play] of Object.entries(all)) { const score = middle(play); t.diagnostic(`${name}: ${score} of ${typical}`); assert.ok(score < typical * 0.1, `${name}: ${score} of ${typical}`); }
});

test('an ordinary player who double taps scores the same, and one who slips still does well', (t) => {
  const typical = middle(ordinary()), doubles = middle(ordinary({ twice: 0.3 })), slips = middle(ordinary({ slip: 0.1 }));
  t.diagnostic(`ordinary ${typical}, double taps ${doubles}, slips ${slips}`);
  assert.ok(doubles > typical * 0.85); assert.ok(slips > typical * 0.5);
});
