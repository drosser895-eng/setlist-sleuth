/** Plays a song's notes through its instruments and mixes them into one finished stereo recording. */
import { SR, Filter } from './synth.js';
import * as voices from './synth.js';

const TAIL = 2.2;                    // seconds of ringing out after the last bar
const TARGET_LUFS = -14;
const CEILING = 10 ** (-2.5 / 20);   // leaves room for the overshoot AAC adds

class Bus { constructor(length) { this.L = new Float32Array(length); this.R = new Float32Array(length); } }
const db = (x) => 10 ** (x / 20);

/** Loudness in LUFS as in ITU-R BS.1770, with both gates. */
export function loudness({ L, R }) {
  const weight = (x) => {
    const biquad = (b, a, input) => {
      const out = new Float32Array(input.length); let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
      for (let i = 0; i < input.length; i++) { const v = input[i], y = b[0] * v + b[1] * x1 + b[2] * x2 - a[1] * y1 - a[2] * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; out[i] = y; }
      return out;
    };
    let K = Math.tan(Math.PI * 1681.974450955533 / SR), Q = 0.7071752369554196;
    const Vh = 10 ** (3.999843853973347 / 20), Vb = Vh ** 0.4996667741545416, d = 1 + K / Q + K * K;
    const shelf = biquad([(Vh + Vb * K / Q + K * K) / d, 2 * (K * K - Vh) / d, (Vh - Vb * K / Q + K * K) / d], [1, 2 * (K * K - 1) / d, (1 - K / Q + K * K) / d], x);
    K = Math.tan(Math.PI * 38.13547087602444 / SR); Q = 0.5003270373238773; const e = 1 + K / Q + K * K;
    return biquad([1, -2, 1], [1, 2 * (K * K - 1) / e, (1 - K / Q + K * K) / e], shelf);
  };
  const l = weight(L), r = weight(R), hop = Math.floor(SR * 0.1), blocks = [];
  for (let s = 0; s + hop * 4 <= l.length; s += hop) { let p = 0; for (let i = s; i < s + hop * 4; i += 2) p += l[i] ** 2 + r[i] ** 2; blocks.push(p / (hop * 2)); }
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), lufs = (p) => -0.691 + 10 * Math.log10(p + 1e-12);
  const heard = blocks.filter((p) => lufs(p) > -70);
  const gate = lufs(mean(heard)) - 10;
  return lufs(mean(heard.filter((p) => lufs(p) > gate)));
}

/** A room: eight echo lines feeding each other, darker with every pass. */
function reverb(input, out, { seconds = 1.8, dark = 5200, wait = 0.018 }) {
  const n = input.L.length, times = [1557, 1693, 1861, 2053, 2251, 2399, 2617, 2903], scale = 0.7 + seconds * 0.22;
  const lines = times.map((t) => new Float32Array(Math.floor(t * scale))), pos = times.map(() => 0), lows = times.map(() => 0);
  const fb = lines.map((l) => 10 ** (-3 * l.length / (seconds * SR))), k = 1 - Math.exp(-2 * Math.PI * dark / SR);
  const diffuse = [142, 107, 379, 277, 163, 317].map((d) => ({ buf: new Float32Array(d), at: 0 }));
  const pre = Math.floor(wait * SR), hpL = new Filter(220), hpR = new Filter(220), v = new Float64Array(8);
  const pass = (d, x) => { const old = d.buf[d.at], w = x - 0.62 * old; d.buf[d.at] = w; if (++d.at >= d.buf.length) d.at = 0; return old + 0.62 * w; };
  for (let i = 0; i < n; i++) {
    let l = i >= pre ? hpL.hp(input.L[i - pre]) : 0, r = i >= pre ? hpR.hp(input.R[i - pre]) : 0;
    l = pass(diffuse[2], pass(diffuse[1], pass(diffuse[0], l))); r = pass(diffuse[5], pass(diffuse[4], pass(diffuse[3], r)));
    let sum = 0;
    for (let j = 0; j < 8; j++) { lows[j] += k * (lines[j][pos[j]] - lows[j]); v[j] = lows[j] * fb[j]; sum += v[j]; }
    sum *= 0.25;
    for (let j = 0; j < 8; j++) { lines[j][pos[j]] = v[j] - sum + (j & 1 ? r : l) * 0.35; if (++pos[j] >= lines[j].length) pos[j] = 0; }
    out.L[i] += 2.2 * (v[0] - v[2] + v[4] - v[6] + 0.4 * (v[1] - v[5]));
    out.R[i] += 2.2 * (v[1] - v[3] + v[5] - v[7] + 0.4 * (v[2] - v[4]));
  }
}

/** Echo that bounces from left to right in time with the song. */
function echo(input, out, room, { time, feedback = 0.42 }) {
  const size = Math.floor(time * SR), a = new Float32Array(size), b = new Float32Array(size), lp = new Filter(3600), hp = new Filter(280);
  for (let i = 0, p = 0; i < input.L.length; i++) {
    const l = a[p], r = b[p];
    a[p] = hp.hp(lp.lp((input.L[i] + input.R[i]) * 0.5 + r * feedback)); b[p] = l;
    out.L[i] += l; out.R[i] += r * 0.9; room.L[i] += l * 0.15; room.R[i] += r * 0.15;
    if (++p >= size) p = 0;
  }
}

function chorus(bus, depth) {
  const size = 2048, l = new Float32Array(size), r = new Float32Array(size);
  const read = (buf, at) => { const i = Math.floor(at), f = at - i; return buf[(i + size) & 2047] * (1 - f) + buf[(i + size + 1) & 2047] * f; };
  for (let i = 0; i < bus.L.length; i++) {
    l[i & 2047] = bus.L[i]; r[i & 2047] = bus.R[i];
    const w = Math.sin(2 * Math.PI * 0.6 * i / SR) * 90;
    bus.L[i] = 0.85 * bus.L[i] + depth * read(l, i - 420 - w); bus.R[i] = 0.85 * bus.R[i] + depth * read(r, i - 560 + w);
  }
}

/** Makes room for the kick: the bus dips at every kick and swells back. */
function duck(bus, kicks, depth, back) {
  let next = 0, last = -10;
  for (let i = 0; i < bus.L.length; i++) {
    const t = i / SR;
    while (next < kicks.length && kicks[next] - 0.004 <= t) last = kicks[next++];
    const x = t - last;
    const g = 1 - depth * Math.min(1, Math.max(0, (x + 0.004) / 0.006)) * Math.exp(-((x / back) ** 2));
    bus.L[i] *= g; bus.R[i] *= g;
  }
}

function shape(bus, fx, song) {
  const { hp, lp, drive, sweep, tremolo } = fx;
  if (drive) {
    let peak = 1e-9; for (const c of [bus.L, bus.R]) for (const x of c) peak = Math.max(peak, Math.abs(x));
    for (const c of [bus.L, bus.R]) for (let i = 0; i < c.length; i++) c[i] = Math.tanh(c[i] * drive / peak);
  }
  if (fx.cabinet) for (const c of [bus.L, bus.R]) {             // the speaker box of a guitar amp
    const low = new Filter(95, 0.8), mid = new Filter(2300, 1.4), scoop = new Filter(420, 0.9), top = new Filter(4600, 0.75), top2 = new Filter(5200, 0.7);
    for (let i = 0; i < c.length; i++) { const x = low.hp(c[i]); c[i] = top2.lp(top.lp(x + 0.7 * mid.bp(x) - 0.35 * scoop.bp(x))); }
  }
  if (fx.chorus) chorus(bus, fx.chorus);
  for (const c of [bus.L, bus.R]) {
    if (hp) { const f = new Filter(hp); for (let i = 0; i < c.length; i++) c[i] = f.hp(c[i]); }
    if (lp) { const f = new Filter(lp); for (let i = 0; i < c.length; i++) c[i] = f.lp(c[i]); }
    if (sweep) { const f = new Filter(18000, 0.9); for (let i = 0; i < c.length; i++) { if ((i & 63) === 0) f.set(sweep(i / SR, song)); c[i] = f.lp(c[i]); } }
  }
  if (fx.side) for (let i = 0; i < bus.L.length; i++) { bus.L[i] *= Math.min(1, 1 - fx.side); bus.R[i] *= Math.min(1, 1 + fx.side); }
  if (tremolo) for (let i = 0; i < bus.L.length; i++) { const w = tremolo.depth * Math.sin(2 * Math.PI * tremolo.rate * i / SR); bus.L[i] *= 1 + w; bus.R[i] *= 1 - w; }
}

/** How finished records spread their energy across the octaves from 30 Hz up, in dB (average of studies of chart music). */
const TARGET_TONE = [-8, -4.8, -6.8, -8.8, -10.8, -12.8, -14.8, -18.8, -23];
const octave = (i) => 42.4 * 2 ** i;

/** Leans each octave halfway towards that balance, by at most 4 dB. */
function balance(mix) {
  const power = TARGET_TONE.map((_, i) => {
    let p = 0;
    for (const c of [mix.L, mix.R]) { const a = new Filter(octave(i), 1.41), b = new Filter(octave(i), 1.41); for (let j = 0; j < c.length; j += 1) p += b.bp(a.bp(c[j])) ** 2; }
    return p;
  });
  const total = power.reduce((a, b) => a + b, 0);
  power.forEach((p, i) => {
    const g = db(Math.max(-4, Math.min(4, 0.5 * (TARGET_TONE[i] - 10 * Math.log10(p / total))))) - 1;
    for (const c of [mix.L, mix.R]) { const f = new Filter(octave(i), 1.41); for (let j = 0; j < c.length; j++) c[j] += g * f.bp(c[j]); }
  });
}

/** Evens out the level gently, then holds every peak under the ceiling without clicks. */
function master(mix, song) {
  const n = mix.L.length;
  for (const c of [mix.L, mix.R]) { const f = new Filter(28); for (let i = 0; i < n; i++) c[i] = f.hp(c[i]); }
  // Bass below 120 Hz goes to the middle, so it's solid on every speaker.
  const sl = new Filter(120), sr = new Filter(120);
  for (let i = 0; i < n; i++) { const l = sl.lp(mix.L[i]), r = sr.lp(mix.R[i]), m = (l + r) / 2; mix.L[i] += m - l; mix.R[i] += m - r; }
  balance(mix);
  let gain = db(TARGET_LUFS + 1 - loudness(mix)), env = 0;
  const up = 1 - Math.exp(-1 / (0.012 * SR)), down = 1 - Math.exp(-1 / (0.16 * SR)), knee = db(-13) ** 2;
  for (let i = 0; i < n; i++) {
    const l = mix.L[i] * gain, r = mix.R[i] * gain, p = (l * l + r * r) / 2;
    env += (p > env ? up : down) * (p - env);
    const g = env > knee ? (knee / env) ** 0.22 : 1;          // about 1.8 to 1
    mix.L[i] = l * g; mix.R[i] = r * g;
  }
  const raw = { L: mix.L.slice(), R: mix.R.slice() };
  gain = db(TARGET_LUFS - loudness(mix));
  for (let round = 0; round < 4; round++) {
    limit(raw, mix, gain, song);
    const off = TARGET_LUFS - loudness(mix);
    if (Math.abs(off) < 0.05) break;
    gain *= db(off);
  }
}
function limit(raw, out, gain, song) {
  const n = raw.L.length, look = 200, soft = (x) => { const a = Math.abs(x); return a < 0.7 ? x : Math.sign(x) * (0.7 + 0.5 * Math.tanh((a - 0.7) / 0.5)); };
  for (let i = 0; i < n; i++) { out.L[i] = soft(raw.L[i] * gain); out.R[i] = soft(raw.R[i] * gain); }
  const need = new Float32Array(n + look), hold = new Float32Array(n + look);
  for (let i = 0; i < n; i++) need[i] = Math.min(1, CEILING / Math.max(1e-9, Math.abs(out.L[i]), Math.abs(out.R[i])));
  need.fill(1, n);
  const queue = new Int32Array(n + look); let head = 0, tail = 0, g = 1; const release = 1 - Math.exp(-1 / (0.09 * SR));
  for (let i = 0; i < n + look; i++) {                         // lowest gain needed in the next `look` samples
    while (tail > head && need[queue[tail - 1]] >= need[i]) tail--;
    queue[tail++] = i;
    if (queue[head] <= i - look) head++;
    const m = need[queue[head]];
    g = m < g ? m : g + release * (m - g);
    hold[i] = g;
  }
  let sum = look; const fade = Math.floor((song.end + 0.6) * SR);
  for (let i = 0; i < n + look; i++) {                         // sliding average turns steps into ramps
    sum += hold[i] - (i >= look ? hold[i - look] : 1);
    const at = i - look + 1;
    if (at < 0 || at >= n) continue;
    const end = at > fade ? Math.max(0, 1 - (at - fade) / (n - fade)) ** 2 : 1;
    out.L[at] *= (sum / look) * end; out.R[at] *= (sum / look) * end;
  }
}

/** Returns { L, R, report }; report has the loudness of every instrument for checking the balance. */
export function render(song) {
  const n = Math.ceil((song.end + TAIL) * SR), mix = new Bus(n), room = new Bus(n), echoes = new Bus(n), report = {};
  const kicks = song.notes.filter((x) => x.bus === 'kick').map((x) => x.t).sort((a, b) => a - b);
  for (const [name, { voice, level, ...fx }] of Object.entries(song.buses)) {
    const bus = new Bus(n);
    for (const note of song.notes) if (note.bus === name) voices[note.voice ?? voice](bus, note, fx.sound);
    shape(bus, fx, song);
    if (fx.duck) duck(bus, kicks, fx.duck, fx.duckTime ?? 0.11);
    const gain = db(level - loudness(bus)), { reverb: wet = 0, delay = 0 } = fx;
    report[name] = level;
    for (let i = 0; i < n; i++) {
      const l = bus.L[i] * gain, r = bus.R[i] * gain;
      mix.L[i] += l; mix.R[i] += r; room.L[i] += l * wet; room.R[i] += r * wet; echoes.L[i] += l * delay; echoes.R[i] += r * delay;
    }
  }
  echo(echoes, mix, room, { time: song.beat * 0.75, ...song.echo });
  reverb(room, mix, song.room ?? {});
  master(mix, song);
  return { L: mix.L, R: mix.R, report };
}

export function wav({ L, R }) {
  const out = Buffer.alloc(44 + L.length * 4);
  out.write('RIFF', 0); out.writeUInt32LE(36 + L.length * 4, 4); out.write('WAVEfmt ', 8); out.writeUInt32LE(16, 16);
  out.writeUInt16LE(1, 20); out.writeUInt16LE(2, 22); out.writeUInt32LE(SR, 24); out.writeUInt32LE(SR * 4, 28); out.writeUInt16LE(4, 32); out.writeUInt16LE(16, 34);
  out.write('data', 36); out.writeUInt32LE(L.length * 4, 40);
  for (let i = 0; i < L.length; i++) { out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, L[i])) * 32767), 44 + i * 4); out.writeInt16LE(Math.round(Math.max(-1, Math.min(1, R[i])) * 32767), 46 + i * 4); }
  return out;
}
