/** Makes small songs whose true onsets we know, so the beat finder can be checked against the truth. */
import { rng } from '../../shared/arena/score.js';

export const SR = 22050;

const VOICES = {
  kick:  { len: 0.28, gen: (t) => Math.sin(2 * Math.PI * (48 * t + 9 * (1 - Math.exp(-t * 30)))) * Math.exp(-t * 14) },
  snare: { len: 0.2,  gen: (t, r) => (0.7 * (r() * 2 - 1) + 0.4 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-t * 22) },
  hat:   { len: 0.06, gen: (t, r) => (r() * 2 - 1) * Math.exp(-t * 70) },
  clap:  { len: 0.15, gen: (t, r) => (r() * 2 - 1) * Math.exp(-t * 28) },
};

export class Song {
  constructor(seconds, seed = 1) { this.x = new Float32Array(Math.round(seconds * SR)); this.r = rng(seed); this.onsets = []; this.seconds = seconds; }
  add(at, len, gen, amp) {
    const i0 = Math.round(at * SR), n = Math.round(len * SR);
    if (i0 < 0) return;
    for (let i = 0; i < n && i0 + i < this.x.length; i++) this.x[i0 + i] += amp * gen(i / SR, this.r);
  }
  drum(name, at, amp = 1) { this.add(at, VOICES[name].len, VOICES[name].gen, amp); this.onsets.push(at); }
  /** A pitched note with a chosen attack time: 5 ms is a pluck, 40 ms a soft pad or voice. */
  note(at, freq, len, amp = 0.3, attack = 0.005) {
    const parts = [1, 0.5, 0.3, 0.18, 0.1];
    this.add(at, len, (t) => {
      const env = Math.min(1, t / attack) * Math.min(1, (len - t) / 0.03) * Math.exp(-t * 1.2);
      let v = 0; for (let k = 0; k < parts.length; k++) v += parts[k] * Math.sin(2 * Math.PI * freq * (k + 1) * t);
      return v * env;
    }, amp);
    this.onsets.push(at);
  }
  done() {
    let m = 0; for (const v of this.x) m = Math.max(m, Math.abs(v));
    if (m) for (let i = 0; i < this.x.length; i++) this.x[i] *= 0.9 / m;
    this.onsets.sort((a, b) => a - b);
    return this;
  }
}
const hz = (semi) => 110 * 2 ** (semi / 12);
const CHORDS = [[0, 3, 7], [-4, 0, 3], [3, 7, 10], [-2, 2, 5]];

/**
 * style: house, boombap (swung), rock, ballad (soft attacks), jazz (ride swing), latin.
 * jitterMs: how loosely the players play. drift: tempo change over the song, e.g. 0.04 for 4%.
 * wash: a constant bed of noise, like cymbals or tape.
 */
export function makeSong({ style = 'house', bpm = 120, seconds = 90, seed = 1, jitterMs = 0, drift = 0, lead = 0.35, wash = 0 } = {}) {
  const s = new Song(seconds, seed), r = rng(seed + 99);
  const j = () => (r() - 0.5) * 2 * jitterMs / 1000;
  const beats = []; let t = lead;
  while (t < seconds - 0.5) { beats.push(t); t += 60 / (bpm * (1 + drift * (t / seconds))); }
  s.beats = beats; s.bars = beats.filter((_, i) => i % 4 === 0);
  const half = beats.length / 2;
  beats.forEach((b, i) => {
    const next = beats[i + 1] ?? b + 60 / bpm, L = next - b, pos = i % 4, chord = CHORDS[Math.floor(i / 4) % 4];
    const g = i > half * 0.8 && i < half * 1.7 ? 1 : 0.6;             // a louder middle: the chorus
    const at = (f) => b + f * L + j();
    if (style === 'house') {
      const k = at(0); s.drum('kick', k, g); if (pos % 2) s.drum('clap', k, 0.6 * g);
      const h = at(0.5); s.drum('hat', h, 0.35 * g); s.note(h, hz(chord[0] - 12), L * 0.4, 0.35 * g);
      if (pos === 0) for (const c of chord) s.note(k, hz(c + 12), L * 3.5, 0.12 * g, 0.01);
    } else if (style === 'boombap') {
      const k = at(0), sw = at(0.62);
      s.drum(pos % 2 ? 'snare' : 'kick', k, g); s.drum('hat', sw, 0.3 * g); if (pos === 2) s.drum('kick', sw, 0.8 * g);
      if (pos === 0) for (const c of chord) s.note(k, hz(c + 12), L * 3.8, 0.1 * g, 0.02);
    } else if (style === 'rock') {
      const k = at(0), h = at(0.5); s.drum(pos % 2 ? 'snare' : 'kick', k, g); s.drum('hat', k, 0.3 * g); s.drum('hat', h, 0.35 * g);
      for (const c of [0, 7]) { s.note(h, hz(chord[0] + c), L * 0.45, 0.2 * g, 0.004); s.note(k, hz(chord[0] + c), L * 0.45, 0.2 * g, 0.004); }
    } else if (style === 'ballad') {
      const k = at(0); s.note(k, hz(chord[pos % 3] + 12), L * 0.95, 0.3 * g, 0.03);
      if (pos === 0) { s.note(k, hz(chord[0] - 12), L * 3.8, 0.35 * g, 0.03); for (const c of chord) s.note(k, hz(c), L * 3.8, 0.1 * g, 0.06); }
      if (pos % 2) s.note(at(0.5), hz(chord[(pos + 1) % 3] + 24), L * 0.45, 0.2 * g, 0.02);
    } else if (style === 'jazz') {
      const k = at(0), sw = at(2 / 3); s.drum('hat', k, 0.6 * g); if (pos % 2) s.drum('hat', sw, 0.45 * g);
      s.note(k, hz(chord[pos % 3] - 12), L * 0.9, 0.45 * g, 0.008);
      if (pos === 1) for (const c of chord) s.note(sw, hz(c + 12), L * 0.5, 0.12 * g, 0.006);
    } else if (style === 'latin') {
      const k = at(0); s.drum('kick', k, 0.8 * g); s.drum('snare', at(pos % 2 ? 0.5 : 0.75), 0.7 * g);
      s.note(k, hz(chord[0] - 12), L * 0.5, 0.3 * g, 0.006);
    }
  });
  if (wash) { let low = 0; for (let i = 0; i < s.x.length; i++) { low = 0.6 * low + 0.4 * (r() * 2 - 1); s.x[i] += wash * low; } }
  return s.done();
}

/** 16-bit mono WAV bytes. */
export function wav(x, rate = SR) {
  const b = Buffer.alloc(44 + x.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + x.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 2, 28);
  b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(x.length * 2, 40);
  for (let i = 0; i < x.length; i++) b.writeInt16LE(Math.max(-1, Math.min(1, x[i])) * 32767 | 0, 44 + i * 2);
  return b;
}
