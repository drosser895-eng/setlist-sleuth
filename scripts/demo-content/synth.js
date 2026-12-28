/** Every sound, made from sine waves, saws, noise and string models. A voice adds itself into a stereo bus. */
export const SR = 44100;
const TAU = Math.PI * 2;
const hz = (m) => 440 * 2 ** ((m - 69) / 12);
const decay60 = (seconds) => Math.exp(-6.9 / (seconds * SR));

/** Fast repeatable noise in -1..1. */
export function noise(seed) {
  let s = (Math.imul(seed + 1, 0x9e3779b1) ^ 0x5bf03635) | 0 || 1;
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return s / 2147483648; };
}

/** Two-pole filter (trapezoidal state-variable), stable while the cutoff moves. */
export class Filter {
  constructor(cutoff, q = 0.707) { this.a = 0; this.b = 0; this.set(cutoff, q); }
  set(cutoff, q) {
    const g = Math.tan(Math.PI * Math.min(cutoff, SR * 0.45) / SR);
    if (q) this.k = 1 / q;
    this.a1 = 1 / (1 + g * (g + this.k)); this.a2 = g * this.a1; this.a3 = g * this.a2;
  }
  run(x) {
    const v3 = x - this.b;
    const v1 = this.a1 * this.a + this.a2 * v3;
    const v2 = this.b + this.a2 * this.a + this.a3 * v3;
    this.a = 2 * v1 - this.a; this.b = 2 * v2 - this.b;
    this.band = v1; this.low = v2;
    return v2;
  }
  lp(x) { return this.run(x); }
  bp(x) { this.run(x); return this.band * this.k; }
  hp(x) { this.run(x); return x - this.k * this.band - this.low; }
}

const panL = (p) => Math.cos((p + 1) * Math.PI / 4);
const panR = (p) => Math.sin((p + 1) * Math.PI / 4);

/** Smooths the corner of a saw or square so it doesn't alias. */
function blep(phase, dt) {
  if (phase < dt) { const x = phase / dt; return x + x - x * x - 1; }
  if (phase > 1 - dt) { const x = (phase - 1) / dt; return x * x + x + x + 1; }
  return 0;
}

/** Classic synth voice: stacked oscillators, a moving filter and a volume shape. */
export function synth(bus, n, p) {
  const { wave = 'saw', voices = 1, detune = 0, width = 0, sub = 0, breath = 0,
    a = 0.005, d = 0.2, s = 0.7, r = 0.12, cutoff = 18000, env = 0, fd = 0.2, q = 0.8,
    vib = 0, slide = 0, slideTime = 0.05, pan = 0, drive = 0 } = { ...p, ...n };
  const start = Math.floor(n.t * SR), on = Math.max(1, Math.floor(n.dur * SR)), total = on + Math.floor(r * SR);
  const f0 = hz(n.midi), rand = noise(start + n.midi * 7919);
  const osc = Array.from({ length: voices }, (_, i) => {
    const spot = voices === 1 ? 0 : (i / (voices - 1)) * 2 - 1;
    return { ph: voices === 1 ? 0 : (rand() + 1) / 2, ratio: 2 ** (spot * detune / 1200), l: panL(pan + spot * width * (1 - Math.abs(pan))), r: panR(pan + spot * width * (1 - Math.abs(pan))) };
  });
  const fl = new Filter(cutoff, q), fr = new Filter(cutoff, q);
  const kd = Math.exp(-1 / (d * SR)), kr = decay60(r), norm = n.vel / Math.sqrt(voices);
  const attack = Math.max(1, a * SR);
  let level = 0, dec = 1, subPh = 0, bend = 1;
  for (let i = 0; i < total; i++) {
    const at = start + i;
    if (at >= bus.L.length) break;
    if (i < on) { if (i < attack) level = i / attack; else { dec *= kd; level = s + (1 - s) * dec; } } else level *= kr;
    if ((i & 15) === 0) {
      const sec = i / SR;
      const wob = vib ? vib * Math.min(1, Math.max(0, (sec - 0.15) * 4)) * Math.sin(TAU * 5.4 * sec) : 0;
      bend = 2 ** ((slide * Math.exp(-sec / slideTime) + wob) / 12);
      const fc = Math.min(18000, cutoff * 2 ** (env * Math.exp(-sec / fd) * (0.5 + 0.5 * n.vel)));
      fl.set(fc); fr.set(fc);
    }
    let l = 0, rr = 0;
    for (const o of osc) {
      const dt = f0 * bend * o.ratio / SR;
      o.ph += dt; if (o.ph >= 1) o.ph -= 1;
      let v;
      if (wave === 'saw') v = 2 * o.ph - 1 - blep(o.ph, dt);
      else if (wave === 'square') v = (o.ph < 0.5 ? 1 : -1) + blep(o.ph, dt) - blep((o.ph + 0.5) % 1, dt);
      else if (wave === 'triangle') v = 1.4 * (4 * Math.abs(o.ph - 0.5) - 1);
      else v = Math.sin(TAU * o.ph);
      l += v * o.l; rr += v * o.r;
    }
    if (sub) { subPh += f0 * bend / SR; const v = sub * Math.sin(TAU * subPh); l += v; rr += v; }
    if (breath) { const v = breath * rand(); l += v; rr += v; }
    l = fl.lp(l); rr = fr.lp(rr);
    if (drive) { l = Math.tanh(l * drive) / Math.tanh(drive); rr = Math.tanh(rr * drive) / Math.tanh(drive); }
    bus.L[at] += l * level * norm; bus.R[at] += rr * level * norm;
  }
}

/** Electric piano and bells: one sine wave shaking another. */
export function fm(bus, n, p) {
  const { ratio = 1, index = 1.4, indexDecay = 0.5, tine = 0.25, tineRatio = 14, body = 1.6, r = 0.18, pan = 0, hard = 1 } = { ...p, ...n };
  const start = Math.floor(n.t * SR), on = Math.floor(n.dur * SR), total = on + Math.floor(r * SR);
  const w = TAU * hz(n.midi) / SR, kr = decay60(r), life = body * 2 ** ((60 - n.midi) / 24);
  const bright = index * (0.35 + 0.65 * n.vel ** hard), gl = panL(pan), gr = panR(pan);
  const kBody = Math.exp(-1 / (life * SR)), kIndex = Math.exp(-1 / (indexDecay * SR)), kTine = Math.exp(-1 / (0.09 * SR));
  let e = 1, ei = 1, et = 1, rel = 1;
  for (let i = 0; i < total; i++) {
    const at = start + i;
    if (at >= bus.L.length) break;
    e *= kBody; ei *= kIndex; et *= kTine; if (i > on) rel *= kr;
    const soft = Math.min(1, i / 60);
    const mod = bright * ei * Math.sin(w * ratio * i);
    const ting = tine * et * Math.sin(w * tineRatio * i) * (n.midi < 84 ? 1 : 0.4);
    const v = (e * n.vel * rel * soft) * (Math.sin(w * i + mod) + ting);
    const v2 = (e * n.vel * rel * soft) * (Math.sin(w * 1.0012 * i + mod) + ting);
    bus.L[at] += v * gl; bus.R[at] += v2 * gr;
  }
}

/** A plucked string: a burst of noise going round a loop that slowly dulls it (Karplus-Strong). */
export function string(bus, n, p) {
  const { bright = 0.6, ring = 3, pan = 0, r = 0.06, pick = 0.18 } = { ...p, ...n };
  const f = hz(n.midi), start = Math.floor(n.t * SR), on = Math.floor(n.dur * SR), total = on + Math.floor(r * SR);
  const damp = 0.5 * (1 - bright) + 0.02;                                    // loop filter: y = (1-damp)x + damp·x'
  const loop = SR / f - damp, size = Math.floor(loop - 0.3), frac = loop - size, ap = (1 - frac) / (1 + frac);
  const line = new Float64Array(size), rand = noise(start * 3 + n.midi);
  let low = 0; const open = 0.25 + 0.7 * bright * (0.5 + 0.5 * n.vel);
  for (let i = 0; i < size; i++) { low += open * (rand() - low); line[i] = low; }
  const comb = Math.max(1, Math.floor(size * pick)), raw = line.slice();
  let mean = 0;
  for (let i = 0; i < size; i++) { line[i] = raw[i] - raw[(i + size - comb) % size]; mean += line[i] / size; }
  let power = 0; for (let i = 0; i < size; i++) { line[i] -= mean; power += line[i] ** 2; }
  const norm = 0.5 * n.vel / Math.sqrt(power / size + 1e-9), fb = 10 ** (-3 / (f * ring)), kr = decay60(r);
  const gl = panL(pan), gr = panR(pan);
  let pos = 0, prev = 0, apX = 0, apY = 0, rel = 1;
  for (let i = 0; i < total; i++) {
    const at = start + i;
    if (at >= bus.L.length) break;
    const x = line[pos], y = (1 - damp) * x + damp * prev;
    prev = x;
    const out = ap * (y - apY) + apX; apX = y; apY = out;
    line[pos] = out * fb;
    if (++pos >= size) pos = 0;
    if (i > on) rel *= kr;
    const v = x * norm * rel * Math.min(1, i / 30);
    bus.L[at] += v * gl; bus.R[at] += v * gr;
  }
}

/** Something like a singer holding a vowel: a buzz through the resonances of a mouth. */
const VOWELS = {
  oo: [[320, 1, 9], [800, 0.4, 9], [2500, 0.14, 10]],
  oh: [[480, 1, 8], [900, 0.6, 9], [2700, 0.25, 10]],
  ah: [[760, 1, 7], [1250, 0.8, 8], [2850, 0.5, 9]],
  eh: [[560, 1, 8], [1800, 0.7, 9], [2700, 0.45, 9]],
};
export function voice(bus, n, p) {
  const { from = 'oo', to = 'ah', morph = 0.12, a = 0.03, r = 0.16, pan = 0, vib = 0.22, voices = 3, detune = 9, width = 0.5, air = 0.05, slide = -0.6 } = { ...p, ...n };
  const start = Math.floor(n.t * SR), on = Math.floor(n.dur * SR), total = on + Math.floor(r * SR), f0 = hz(n.midi), kr = decay60(r);
  const rand = noise(start + n.midi), size = Math.min(total, bus.L.length - start), left = new Float32Array(size), right = new Float32Array(size);
  for (let k = 0; k < voices; k++) {
    const spot = voices === 1 ? 0 : (k / (voices - 1)) * 2 - 1;
    const gl = panL(pan + spot * width), gr = panR(pan + spot * width), ratio = 2 ** (spot * detune / 1200);
    const mouth = VOWELS[from].map(([f, , q]) => new Filter(f, q)), base = new Filter(Math.max(f0 * 1.1, 240), 1.2);
    let ph = (rand() + 1) / 2, level = 0, bend = 1;
    const gains = VOWELS[from].map(([, g]) => g), rate = 5 + spot * 0.3;
    for (let i = 0; i < size; i++) {
      if ((i & 31) === 0) {
        const sec = i / SR, m = 1 - Math.exp(-sec / morph);
        bend = 2 ** ((slide * Math.exp(-sec / 0.035) + vib * Math.min(1, Math.max(0, (sec - 0.2) * 3)) * Math.sin(TAU * rate * sec)) / 12);
        mouth.forEach((f, j) => { const A = VOWELS[from][j], B = VOWELS[to][j]; f.set(A[0] * (B[0] / A[0]) ** m); gains[j] = A[1] + (B[1] - A[1]) * m; });
      }
      level = i < on ? Math.min(1, i / (a * SR)) : level * kr;
      const dt = f0 * bend * ratio / SR; ph += dt; if (ph >= 1) ph -= 1;
      const x = 2 * ph - 1 - blep(ph, dt) + air * rand();
      let v = base.lp(x) * 0.5;
      for (let j = 0; j < 3; j++) v += mouth[j].bp(x) * gains[j];
      left[i] += v * level * gl; right[i] += v * level * gr;
    }
  }
  // Some notes sit right on a resonance and some between two, so even them out as a singer would.
  let power = 0; const held = Math.min(on, size);
  for (let i = 0; i < held; i++) power += left[i] ** 2 + right[i] ** 2;
  const gain = 0.25 * n.vel / Math.sqrt(power / held + 1e-9);
  for (let i = 0; i < size; i++) { bus.L[start + i] += left[i] * gain; bus.R[start + i] += right[i] * gain; }
}

/** Drawbar organ for house stabs. */
export function organ(bus, n, p) {
  const { bars = [1, 0.7, 0.5, 0.25, 0, 0.15], d = 0.25, s = 0.35, r = 0.07, pan = 0, click = 0.25 } = { ...p, ...n };
  const start = Math.floor(n.t * SR), on = Math.floor(n.dur * SR), total = on + Math.floor(r * SR);
  const w = TAU * hz(n.midi) / SR, kr = decay60(r), kd = Math.exp(-1 / (d * SR)), kc = Math.exp(-1 / (0.012 * SR));
  const gl = panL(pan), gr = panR(pan);
  let e = 1, rel = 1, c = 1;
  for (let i = 0; i < total; i++) {
    const at = start + i;
    if (at >= bus.L.length) break;
    e *= kd; c *= kc; if (i > on) rel *= kr;
    let v = 0;
    for (let h = 0; h < bars.length; h++) if (bars[h]) v += bars[h] * Math.sin(w * (h + 1) * i);
    v += click * c * Math.sin(w * 8.03 * i);
    v *= (s + (1 - s) * e) * rel * n.vel * Math.min(1, i / 50) * 0.5;
    bus.L[at] += v * gl; bus.R[at] += v * gr;
  }
}

function drum(bus, n, seconds, pan, sample) {
  const start = Math.floor(n.t * SR), total = Math.floor(seconds * SR), gl = panL(pan) * n.vel, gr = panR(pan) * n.vel;
  for (let i = 0; i < total; i++) {
    const at = start + i;
    if (at >= bus.L.length) break;
    const v = sample(i, i / SR) * Math.min(1, (total - i) / 200);
    bus.L[at] += v * gl; bus.R[at] += v * gr;
  }
}

export function kick(bus, n, p) {
  const { low = 50, high = 190, drop = 0.028, len = 0.32, click = 0.35, drive = 1.8 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), tip = new Filter(3800, 0.8);
  let ph = 0;
  drum(bus, n, len * 2.2, 0, (i, t) => {
    ph += (low + (high - low) * Math.exp(-t / drop) + 900 * Math.exp(-t / 0.0025)) / SR;
    const body = Math.tanh(drive * Math.sin(TAU * ph) * Math.exp(-((t / len) ** 1.4) * 2.2)) / Math.tanh(drive);
    return body * Math.min(1, i / 20) + click * tip.bp(rand()) * Math.exp(-t / 0.004);
  });
}

export function snare(bus, n, p) {
  const { tone = 190, len = 0.16, snap = 0.9, body = 0.7, bright = 5200, pan = 0 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), hp = new Filter(1400, 0.7), air = new Filter(bright, 0.6), soft = new Filter(9000, 0.6);
  let a = 0, b = 0;
  drum(bus, n, len * 3, pan, (i, t) => {
    const pitch = 1 + 0.6 * Math.exp(-t / 0.012);
    a += tone * pitch / SR; b += tone * 1.72 * pitch / SR;
    const skin = body * (Math.sin(TAU * a) + 0.45 * Math.sin(TAU * b)) * Math.exp(-t / (len * 0.4));
    const w = soft.lp(rand()), wires = snap * (0.7 * hp.hp(w) + 1.1 * air.bp(w)) * (0.65 * Math.exp(-t / (len * 0.5)) + 0.5 * Math.exp(-t / 0.012));
    return Math.tanh(1.3 * (skin + wires)) * Math.min(1, i / 12);
  });
}

export function clap(bus, n, p) {
  const { len = 0.14, tone = 1300, pan = 0 } = { ...p, ...n };
  for (const side of [-0.35, 0.35]) {
    const rand = noise(Math.floor(n.t * SR) + (side > 0 ? 99 : 0)), f = new Filter(tone * (1 + side * 0.15), 1.1), hp = new Filter(700, 0.7), soft = new Filter(8000, 0.6);
    drum(bus, n, len * 3, Math.max(-1, Math.min(1, pan + side)), (_i, t) => {
      let e = Math.exp(-Math.max(0, t - 0.024) / (len * 0.45)) * (t >= 0.024 ? 1 : 0);
      for (const k of [0, 0.009, 0.017]) if (t >= k && t < 0.024) e = Math.max(e, 0.8 * Math.exp(-(t - k) / 0.0035));
      return 1.7 * soft.lp(hp.hp(f.bp(rand()) + 0.3 * rand())) * e;
    });
  }
}

/** Finger snap / side stick: a short knock with a high ring. */
export function rim(bus, n, p) {
  const { tone = 1700, len = 0.035, pan = 0, wood = 0.8 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), f = new Filter(tone * 1.6, 2);
  drum(bus, n, len * 6, pan, (i, t) => (wood * (Math.sin(TAU * tone * t) + 0.6 * Math.sin(TAU * tone * 0.47 * t)) * Math.exp(-t / len) + 1.4 * f.bp(rand()) * Math.exp(-t / (len * 0.6))) * Math.min(1, i / 8));
}

const METAL = [2.0, 3.01, 4.16, 5.43, 6.79, 8.21];
export function hat(bus, n, p) {
  const { len = 0.045, tone = 520, pan = 0.2, grit = 0.55 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), hp = new Filter(7200, 0.8), hp2 = new Filter(5200, 0.7);
  drum(bus, n, len * 5, pan, (i, t) => {
    let m = 0; for (const r of METAL) m += Math.sin(TAU * tone * r * t + 2.2 * Math.sin(TAU * tone * r * 1.47 * t));
    return hp2.hp(hp.hp(m / 6 * (1 - grit) * 1.6 + rand() * grit)) * Math.exp(-t / len) * Math.min(1, i / 10);
  });
}
export function shaker(bus, n, p) {
  const { len = 0.05, pan = -0.35 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), f = new Filter(6800, 1.1);
  drum(bus, n, len * 4, pan, (_i, t) => f.bp(rand()) * (t < 0.018 ? t / 0.018 : Math.exp(-(t - 0.018) / len)));
}
export function crash(bus, n, p) {
  const { len = 1.1 } = { ...p, ...n };
  for (const side of [-0.6, 0.6]) {
    const rand = noise(Math.floor(n.t * SR) + (side > 0 ? 7 : 0)), hp = new Filter(3800, 0.6);
    drum(bus, n, len * 3, side, (i, t) => {
      let m = 0; for (const r of METAL) m += Math.sin(TAU * 431 * r * t * (1 + side * 0.01) + 3 * Math.sin(TAU * 431 * r * 1.31 * t));
      return hp.hp(rand() * 0.8 + m * 0.08) * (0.6 * Math.exp(-t / len) + 0.4 * Math.exp(-t / 0.12)) * Math.min(1, i / 30);
    });
  }
}
/** Conga, tom or wood drum, depending on the numbers. */
export function tom(bus, n, p) {
  const { tone = 200, len = 0.16, pan = 0, slap = 0.3, fall = 0.35 } = { ...p, ...n };
  const rand = noise(Math.floor(n.t * SR)), f = new Filter(tone * 7, 1);
  let a = 0;
  drum(bus, n, len * 5, pan, (i, t) => {
    a += tone * (1 + fall * Math.exp(-t / 0.03)) / SR;
    return (Math.sin(TAU * a) + 0.35 * Math.sin(TAU * a * 1.58) * Math.exp(-t / (len * 0.4)) + slap * f.bp(rand()) * Math.exp(-t / 0.01) * 2) * Math.exp(-t / len) * Math.min(1, i / 20);
  });
}
/** Wind that rises (or falls) into the next part. */
export function riser(bus, n, p) {
  const { from = 400, to = 9000, fall = false } = { ...p, ...n };
  for (const side of [-0.7, 0.7]) {
    const rand = noise(Math.floor(n.t * SR) + (side > 0 ? 5 : 0)), f = new Filter(from, 1.6);
    drum(bus, n, n.dur, side, (i, t) => {
      const x = t / n.dur;
      if ((i & 31) === 0) f.set(from * (to / from) ** x);
      return f.bp(rand()) * (fall ? (1 - x) ** 2 * Math.min(1, i / 200) : x ** 2);
    });
  }
}
/** Dust on an old record. */
export function crackle(bus, n) {
  const rand = noise(77), soft = new Filter(2600, 0.7);
  drum(bus, n, n.dur, 0, () => { const x = rand(); return soft.lp((Math.abs(x) > 0.9996 ? Math.sign(x) * 6 : 0) + x * 0.03); });
}
