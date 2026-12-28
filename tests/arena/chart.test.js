import test from 'node:test';
import assert from 'node:assert/strict';
import { analyse } from '../../server/arena/chart.js';
import { rng } from '../../shared/arena/score.js';
import { makeSong, Song, SR } from './synth.js';

const distance = (list, t) => list.reduce((best, x) => (Math.abs(t - x) < Math.abs(best) ? t - x : best), Infinity);

function checkShape(chart, seconds) {
  const { clipStartMs, durationMs, beats } = chart;
  assert.ok(clipStartMs >= 0 && clipStartMs + durationMs <= Math.ceil(seconds * 1000), 'the clip is inside the song');
  assert.ok(durationMs >= 15_000 && durationMs <= 60_050, `clip is ${durationMs} ms`);
  assert.ok(beats[0][0] >= 2000, 'time to get ready');
  assert.ok(beats.at(-1)[0] <= durationMs - 1000, 'last note before the end');
  for (const [i, [t, strength]] of beats.entries()) {
    assert.ok(Number.isInteger(t) && Number.isInteger(strength) && strength >= 0 && strength <= 100);
    if (i) assert.ok(t - beats[i - 1][0] >= 200, 'notes are at least 200 ms apart');
  }
}

for (const style of ['house', 'boombap', 'rock', 'ballad', 'jazz', 'latin']) {
  test(`${style}: notes land on what you hear, at every tempo`, () => {
    const errors = [], barErrors = [];
    for (const [bpm, extra] of [[72, { jitterMs: 6 }], [96, { drift: 0.05 }], [124, { wash: 0.1 }], [168, { jitterMs: 4, wash: 0.05 }]]) {
      const song = makeSong({ style, bpm, seconds: 85, seed: bpm, ...extra }), chart = analyse(song.x);
      assert.ok(chart, `${style} at ${bpm} gives a chart`);
      checkShape(chart, 85);
      assert.ok(chart.durationMs >= 40_000);
      const rate = chart.beats.length / (chart.durationMs / 1000);
      assert.ok(rate >= 1.3 && rate <= 2.6, `${bpm}: ${rate.toFixed(2)} notes a second`);
      const half = chart.durationMs / 2, early = chart.beats.filter(([t]) => t < half).length;
      assert.ok(chart.beats.length - early >= early, 'it builds up');
      const start = chart.clipStartMs / 1000;
      for (const [t] of chart.beats) errors.push(Math.abs(distance(song.onsets, start + t / 1000)) * 1000);
      barErrors.push(Math.min(...song.beats.map((b) => Math.abs(b - start))));
    }
    errors.sort((a, b) => a - b);
    assert.ok(errors[Math.floor(errors.length * 0.98)] <= 25, `98% within ${errors[Math.floor(errors.length * 0.98)].toFixed(1)} ms`);
    assert.ok(errors[errors.length >> 1] <= 10);
    if (style !== 'latin') assert.ok(barErrors.every((e) => e < 0.04), `clips start on a beat: ${barErrors}`);
  });
}

test('the clip starts and ends on a bar and takes in the loud part', () => {
  const song = makeSong({ style: 'house', bpm: 120, seconds: 150, seed: 5 }), chart = analyse(song.x);
  const start = chart.clipStartMs / 1000, end = start + chart.durationMs / 1000;
  assert.ok(Math.abs(distance(song.bars, start)) < 0.04 && Math.abs(distance(song.bars, end)) < 0.04);
  assert.ok(start >= 55 && end <= 130, `${start}-${end}: the loud part is 60-128 s`);
});

test('a short song is used whole; under 15 s there is no chart', () => {
  const short = analyse(makeSong({ seconds: 22 }).x);
  assert.equal(short.clipStartMs, 0); assert.equal(short.durationMs, 22_000); checkShape(short, 22);
  assert.equal(analyse(makeSong({ seconds: 14 }).x), null);
  assert.equal(analyse(new Float32Array(0)), null);
});

test('silence, hiss, hum and a held chord give no chart', () => {
  const r = rng(7), n = SR * 40, make = (f) => Float32Array.from({ length: n }, (_, i) => f(i / SR));
  assert.equal(analyse(new Float32Array(n)), null, 'silence');
  assert.equal(analyse(make(() => (r() - 0.5) * 0.0005)), null, 'near silence');
  assert.equal(analyse(make(() => (r() - 0.5) * 0.8)), null, 'white noise');
  let low = 0; assert.equal(analyse(make(() => { low = low * 0.98 + (r() - 0.5) * 0.1; return low; })), null, 'rumble');
  assert.equal(analyse(make((t) => 0.4 * Math.sin(2 * Math.PI * 50 * t))), null, 'mains hum');
  assert.equal(analyse(make((t) => 0.2 * (Math.sin(2 * Math.PI * 220 * t) + Math.sin(2 * Math.PI * 277 * t)))), null, 'drone');
});

test('speech-like sound never breaks it: nothing, or notes that still land on syllables', () => {
  const s = new Song(40, 3), r = rng(11); let t = 0.3;
  while (t < 39) { const len = 0.1 + r() * 0.18; s.note(t, 110 + r() * 60, len, 0.3 + r() * 0.3, 0.02); t += len + (r() < 0.2 ? 0.4 + r() * 0.5 : 0.02 + r() * 0.05); }
  const chart = analyse(s.done().x);
  if (!chart) return;
  checkShape(chart, 40);
  const near = chart.beats.filter(([ms]) => Math.abs(distance(s.onsets, ms / 1000)) < 0.03).length;
  assert.ok(near / chart.beats.length > 0.9);
});

test('a five-minute song takes under 5 seconds', () => {
  const minute = makeSong({ style: 'rock', seconds: 60 }).x, x = new Float32Array(minute.length * 5);
  for (let i = 0; i < 5; i++) x.set(minute, i * minute.length);
  const t0 = performance.now(), chart = analyse(x), took = performance.now() - t0;
  assert.ok(chart); assert.ok(took < 5000, `${took} ms`);
});
