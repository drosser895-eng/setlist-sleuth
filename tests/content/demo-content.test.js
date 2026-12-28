import test from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS } from '../../scripts/demo-content/tracks.js';
import { loudness, render } from '../../scripts/demo-content/mix.js';
import { drawFrames } from '../../scripts/demo-content/make.js';
import { SR, string } from '../../scripts/demo-content/synth.js';

const songs = Object.entries(TRACKS).map(([slug, write]) => [slug, write()]);

test('there are six songs with different tempos, each a minute or more', () => {
  assert.equal(songs.length, 6);
  assert.equal(new Set(songs.map(([, s]) => s.bpm)).size, 6);
  for (const [slug, s] of songs) assert.ok(s.end >= 60 && s.end <= 100, `${slug} lasts ${s.end} s`);
});

test('no held note grinds against the chord under it', () => {
  for (const [slug, s] of songs) for (const n of s.notes) {
    if (!n.midi || n.bus === 'bass' || n.dur < s.beat * 0.9) continue;      // a bass note a semitone under a chord tone is just a major seventh
    const chord = s.chords.findLast((c) => c.t <= n.t + 0.03)?.notes.map((m) => m % 12) ?? [];
    assert.ok(chord.includes(n.midi % 12) || !chord.includes((n.midi + 11) % 12), `${slug}: ${n.bus} plays ${n.midi} at ${n.t.toFixed(1)} s against ${chord}`);
  }
});

test('strings are in tune', () => {
  for (const midi of [35, 52, 71]) {
    const bus = { L: new Float32Array(SR), R: new Float32Array(SR) }; string(bus, { t: 0, dur: 1, midi, vel: 1 }, { ring: 5 });
    const want = SR / (440 * 2 ** ((midi - 69) / 12)), match = (lag) => { let sum = 0; for (let i = 8000; i < 26000; i++) { const at = i + lag, j = Math.floor(at); sum += bus.L[i] * (bus.L[j] + (at - j) * (bus.L[j + 1] - bus.L[j])); } return sum; };
    const cents = Array.from({ length: 81 }, (_, i) => i - 40), best = cents.reduce((a, c) => (match(want * 2 ** (c / 1200)) > match(want * 2 ** (a / 1200)) ? c : a));
    assert.ok(Math.abs(best) <= 5, `note ${midi} is ${best} cents out`);
  }
});

test('a finished mix is at streaming loudness, never clips, and fades to silence', () => {
  const song = TRACKS['sunday-crates'](), mix = render(song);
  assert.ok(Math.abs(loudness(mix) + 14) < 0.3, `${loudness(mix)} LUFS`);
  let peak = 0; for (const c of [mix.L, mix.R]) for (const x of c) { assert.ok(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); }
  assert.ok(peak < 0.85 && peak > 0.5, `peak ${peak}`);
  assert.ok(Math.abs(mix.L.at(-1)) < 1e-3 && Math.abs(mix.R.at(-1)) < 1e-3);
});

test('every video draws in every part of its song', async (t) => {
  for (const [slug, s] of songs) {
    const frames = [];
    try {
      await drawFrames({ slug, times: [...s.sections.map((x) => x.t + x.bars * s.beat * 1.7), s.end + 1], write: async (data) => { for (let at = 0; at < data.length;) { const next = data.indexOf(Buffer.from([0xff, 0xd9]), at) + 2; frames.push(data.subarray(at, next)); at = next; } } });
    } catch (err) { if (/is needed to draw/.test(err.message)) return t.skip(err.message); throw err; }
    assert.equal(frames.length, s.sections.length + 1, slug);
    for (const f of frames) assert.ok(f.length > 15_000, `${slug} drew an empty frame`);
  }
});
