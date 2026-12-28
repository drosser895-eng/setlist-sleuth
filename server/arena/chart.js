/**
 * Finds the beats of a song and picks the part to play. Plain signal processing, no packages:
 *   1. hear where sounds begin, 2. find the pulse and the bars, 3. pick the liveliest 40-60 s that
 *   starts and ends on a bar, 4. keep the onsets that fit the groove at a playable density,
 *   5. place each one to a few milliseconds.
 */
export const CHART_VERSION = 1;
const SR = 22050;
const HOP = 256, WIN = 1024, FPS = SR / HOP;
const MIN_CLIP_S = 15, WHOLE_S = 60, WINDOW_MIN_S = 40;
const FIRST_NOTE_S = 2.05, LAST_NOTE_S = 1.05, MIN_GAP_S = 0.205;
const START_RATE = 1.5, END_RATE = 2.5;            // notes a second, building up

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const quantile = (a, q) => { const s = Float64Array.from(a).sort(); return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0; };

/** samples: Float32Array, mono, 22050 Hz. Returns null when there is no usable beat. */
export function analyse(samples) {
  const seconds = samples.length / SR;
  if (seconds < MIN_CLIP_S) return null;
  const level = loudness(samples);
  const loud = quantile(level, 0.95);
  if (!(loud > 0.003)) return null;                                // silence, or as good as

  const { flux, bass } = onsetCurves(samples, loud);
  const peaks = pickPeaks(flux);
  if (peaks.length < seconds * 0.5) return null;                   // hardly anything begins: a drone, not a song
  const pulse = tempo(flux);
  if (!isRhythmic(flux, peaks, pulse)) return null;                // steady noise
  const beats = trackBeats(flux, bass, pulse.frames);
  if (beats.length < 16) return null;
  const bars = findBars(samples, beats, flux, bass);

  const clip = pickClip(seconds, bars, flux, level);
  const durationMs = Math.round((clip.end - clip.start) * 1000), out = [];
  for (const n of pickNotes(peaks, beats, bars, clip, level, loud)) {
    const t = Math.round((refine(samples, n.frame) - clip.start) * 1000);
    if (t < 2000 || t > durationMs - 1000 || (out.length && t - out.at(-1)[0] < 200)) continue;
    out.push([t, n.strength]);
  }
  if (out.length < durationMs / 1000 * 0.5) return null;
  return { clipStartMs: Math.round(clip.start * 1000), durationMs, beats: out };
}

/* ---------- 1. where sounds begin ---------- */

/** Loudness of each frame, smoothed over a quarter second. */
function loudness(x) {
  const n = Math.floor(x.length / HOP), power = new Float32Array(n), out = new Float32Array(n), w = Math.round(FPS / 8);
  for (let f = 0; f < n; f++) { let s = 0; for (let i = f * HOP; i < (f + 1) * HOP; i++) s += x[i] * x[i]; power[f] = s / HOP; }
  for (let f = 0; f < n; f++) { let s = 0; for (let i = Math.max(0, f - w); i <= Math.min(n - 1, f + w); i++) s += power[i]; out[f] = Math.sqrt(s / (2 * w + 1)); }
  return out;
}

function makeFft(n) {
  const cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n);
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = -Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) for (let b = 0; b < bits; b++) if (i & (1 << b)) rev[i] |= 1 << (bits - 1 - b);
  return (re, im) => {
    for (let i = 0; i < n; i++) { const j = rev[i]; if (j > i) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2, step = n / size;
      for (let s = 0; s < n; s += size) for (let k = 0; k < half; k++) {
        const c = cos[k * step], d = sin[k * step], a = s + k, b = a + half;
        const xr = re[b] * c - im[b] * d, xi = re[b] * d + im[b] * c;
        re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi;
      }
    }
  };
}

/** Band edges in FFT bins, evenly spaced to the ear from 40 Hz to 10 kHz, at least one bin each. */
function bandEdges(win, count) {
  const mel = (f) => 2595 * Math.log10(1 + f / 700), inv = (m) => 700 * (10 ** (m / 2595) - 1), edges = [];
  for (let i = 0; i <= count; i++) {
    const bin = Math.round(inv(mel(40) + (mel(10000) - mel(40)) * i / count) * win / SR);
    edges.push(Math.max(bin, (edges.at(-1) ?? 0) + 1));
  }
  return edges;
}

/** Returns run(x, from, hop, frames, each) that calls each(frame, sizeOfEveryBand). Two frames share one transform. */
function spectrogram(win, edges) {
  const fft = makeFft(win), w = Float64Array.from({ length: win }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / win));
  const re = new Float64Array(win), im = new Float64Array(win), bands = edges.length - 1, A = new Float32Array(bands), B = new Float32Array(bands);
  return (x, from, hop, frames, each) => {
    for (let f = 0; f < frames; f += 2) {
      const a = from + f * hop - win / 2, b = a + hop;             // frames are centred on their own time
      for (let i = 0; i < win; i++) {
        const p = a + i, q = b + i;
        re[i] = p >= 0 && p < x.length ? x[p] * w[i] : 0; im[i] = q >= 0 && q < x.length ? x[q] * w[i] : 0;
      }
      fft(re, im);
      for (let k = 0; k < bands; k++) {
        let pa = 0, pb = 0;
        for (let i = edges[k]; i < edges[k + 1]; i++) {
          const r = re[i], q = im[i], r2 = re[win - i], q2 = im[win - i];
          pa += (r + r2) * (r + r2) + (q - q2) * (q - q2); pb += (q + q2) * (q + q2) + (r2 - r) * (r2 - r);
        }
        A[k] = Math.sqrt(pa) / win; B[k] = Math.sqrt(pb) / win;
      }
      each(f, A); if (f + 1 < frames) each(f + 1, B);
    }
  };
}

const COARSE_EDGES = bandEdges(WIN, 36), LOW_BANDS = COARSE_EDGES.filter((e) => e * SR / WIN <= 160).length;

/** How much new sound starts in each frame: over all bands, and in the bass alone. */
function onsetCurves(x, loud) {
  const frames = Math.floor(x.length / HOP), bands = COARSE_EDGES.length - 1, LAG = 2;
  const flux = new Float32Array(frames), bass = new Float32Array(frames), past = Array.from({ length: LAG + 1 }, () => new Float32Array(bands));
  spectrogram(WIN, COARSE_EDGES)(x, 0, HOP, frames, (f, m) => {
    const now = past[f % (LAG + 1)], old = past[(f + 1) % (LAG + 1)]; let sum = 0, low = 0;
    for (let k = 0; k < bands; k++) {
      now[k] = Math.log1p(m[k] * 60 / loud);
      // Comparing with the loudest neighbour keeps vibrato and slides from looking like new notes.
      const d = now[k] - Math.max(old[k], k ? old[k - 1] : 0, k + 1 < bands ? old[k + 1] : 0);
      if (f >= LAG && d > 0) { sum += d; if (k < LOW_BANDS) low += d; }
    }
    flux[f] = sum / bands; bass[f] = low;
  });
  return { flux, bass };
}

/** Peaks that stand out from the half second around them. */
function pickPeaks(flux) {
  const n = flux.length, w = Math.round(FPS * 0.3), peaks = [], floor = quantile(flux, 0.98) * 0.06;
  for (let f = 1; f < n - 1; f++) {
    const v = flux[f]; let top = v > floor;
    for (let i = Math.max(0, f - 4); i <= Math.min(n - 1, f + 4) && top; i++) if (flux[i] > v || (flux[i] === v && i < f)) top = false;
    if (!top) continue;
    const a = Math.max(0, f - w), b = Math.min(n, f + w + 1); let mean = 0; for (let i = a; i < b; i++) mean += flux[i] / (b - a);
    if (v > mean * 1.4 + floor) peaks.push({ frame: f, power: v - mean });
  }
  return peaks;
}

/* ---------- 2. the pulse and the bars ---------- */

function tempo(flux) {
  const n = flux.length; let mean = 0; for (const v of flux) mean += v / n;
  const lo = Math.floor(FPS * 0.27), hi = Math.ceil(FPS * 1.1), ac = new Float64Array(hi * 4 + 4);
  const x = Float32Array.from(flux, (v) => v - mean); let zero = 0; for (const v of x) zero += v * v;
  for (let lag = lo - 1; lag < ac.length; lag++) { let s = 0; for (let i = lag; i < n; i++) s += x[i] * x[i - lag]; ac[lag] = s / (zero * (n - lag) / n); }
  const near = (l) => Math.max(ac[l - 1], ac[l], ac[l + 1]);
  let best = -Infinity, at = lo;
  for (let lag = lo; lag <= hi; lag++) {
    const prior = Math.exp(-0.5 * (Math.log2(lag / FPS / 0.52) / 0.75) ** 2);        // people like to tap near 115 a minute
    const s = (ac[lag] + 0.5 * near(lag * 2) + 0.25 * near(lag * 4)) * prior;
    if (s > best) { best = s; at = lag; }
  }
  let far = at * 4;                                                // four beats later the period is four times as finely measured
  for (let l = at * 4 - 2; l <= at * 4 + 2; l++) if (ac[l] > ac[far]) far = l;
  return { frames: far / 4, clarity: Math.max(near(at), near(at * 2), near(at * 4)) };
}

/** A hum has no real peaks. Steady noise has little ones everywhere, none much taller than the rest, and no pulse. */
function isRhythmic(flux, peaks, { clarity }) {
  const height = quantile(peaks.map((p) => p.power), 0.75);
  return height > 0.01 && (clarity > 0.12 || height > 2.5 * quantile(flux, 0.5));
}

const spread = (curve) => Math.sqrt(curve.reduce((s, v) => s + v * v, 0) / curve.length) || 1;

/** The steadiest path of beats through the strongest onsets. Bass counts extra: the kick marks the beat more often than the snare. */
function trackBeats(flux, bass, period) {
  const n = flux.length, score = new Float64Array(n), from = new Int32Array(n).fill(-1), sd = spread(flux), bassSd = spread(bass);
  const lo = Math.round(period * 0.6), hi = Math.round(period * 1.6), cost = new Float64Array(hi + 1);
  for (let d = lo; d <= hi; d++) cost[d] = 100 * Math.log(d / period) ** 2;
  for (let f = 0; f < n; f++) {
    let best = 0;
    for (let d = lo; d <= hi && f - d >= 0; d++) { const s = score[f - d] - cost[d]; if (s > best) { best = s; from[f] = f - d; } }
    score[f] = flux[f] / sd + 0.6 * bass[f] / bassSd + best;
  }
  let end = n - 1; for (let f = Math.max(0, n - Math.ceil(period * 1.2)); f < n; f++) if (score[f] > score[end]) end = f;
  const beats = []; for (let f = end; f >= 0; f = from[f]) beats.push(f);
  return beats.reverse();
}

/** How much the chord changes at each beat, 0..1: compares the pitches heard after it with those before it. */
function chordChanges(x, beats) {
  const N = 8192, fft = makeFft(N), re = new Float64Array(N), im = new Float64Array(N), pitch = new Int8Array(N).fill(-1);
  for (let i = Math.ceil(80 * N / SR); i < 1500 * N / SR; i++) pitch[i] = ((Math.round(12 * Math.log2(i * SR / N / 440)) % 12) + 12) % 12;
  const chroma = beats.map((b) => {
    const from = b * HOP + 600, c = new Float64Array(12);         // just after the drum hit
    for (let i = 0; i < N; i++) { re[i] = (x[from + i] ?? 0) * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)); im[i] = 0; }
    fft(re, im);
    for (let i = 0; i < N / 2; i++) if (pitch[i] >= 0) c[pitch[i]] += Math.sqrt(Math.hypot(re[i], im[i]));
    const low = Math.min(...c), size = Math.hypot(...c.map((v) => v - low)) || 1;
    return c.map((v) => (v - low) / size);
  });
  return chroma.map((c, i) => (i ? 1 - c.reduce((s, v, k) => s + v * chroma[i - 1][k], 0) : 0));
}

/** Every fourth beat, counted from the one where the bass and new chords usually land. */
function findBars(x, beats, flux, bass) {
  const near = (curve, f) => { let v = 0; for (let i = Math.max(0, f - 2); i <= Math.min(curve.length - 1, f + 2); i++) v = Math.max(v, curve[i]); return v; };
  const curves = [beats.map((b) => near(flux, b)), beats.map((b) => near(bass, b)), chordChanges(x, beats)], sum = [0, 0, 0, 0];
  curves.forEach((c, k) => { const all = c.reduce((s, v) => s + v, 0) || 1; c.forEach((v, i) => { sum[i % 4] += [1, 1.5, 2][k] * v / all; }); });
  return beats.filter((_, i) => i % 4 === sum.indexOf(Math.max(...sum)));
}

/* ---------- 3. the part to play ---------- */

function pickClip(seconds, bars, flux, level) {
  if (seconds <= WHOLE_S) return { start: 0, end: seconds };
  const total = (curve) => { const c = new Float64Array(curve.length + 1); curve.forEach((v, i) => { c[i + 1] = c[i] + v; }); return c; };
  const F = total(flux), L = total(level), avg = (c, a, b) => (b > a ? (c[b] - c[a]) / (b - a) : 0), fAll = avg(F, 0, flux.length), lAll = avg(L, 0, level.length);
  const LIFT = Math.round(FPS * 4);
  let best = null;
  for (let i = 0; i < bars.length; i++) for (let k = i + 1; k < bars.length; k++) {
    const a = bars[i], b = bars[k], len = (b - a) / FPS;
    if (len < WINDOW_MIN_S) continue; if (len > WHOLE_S) break;
    // A lift right at the start is where a chorus or a drop comes in.
    const lift = clamp((avg(L, a, a + LIFT) - avg(L, Math.max(0, a - LIFT), a)) / lAll, 0, 0.5);
    const phrase = (k - i) % 8 === 0 ? 0.04 : (k - i) % 4 === 0 ? 0.02 : 0;
    const s = avg(F, a, b) / fAll + avg(L, a, b) / lAll + 0.3 * lift + phrase + 0.03 * (len - WINDOW_MIN_S) / 20;
    if (!best || s > best.s) best = { s, start: a / FPS, end: b / FPS };
  }
  if (best) return best;
  const start = clamp(seconds * 0.3, 0, seconds - 50);             // no steady bars: take a stretch from the middle
  return { start, end: start + 50 };
}

/* ---------- 4. the notes to play ---------- */

function pickNotes(peaks, beats, bars, clip, level, loud) {
  const a = clip.start * FPS, b = clip.end * FPS, first = a + FIRST_NOTE_S * FPS, last = b - LAST_NOTE_S * FPS, STEPS = 24, groove = new Float64Array(STEPS);
  const pool = peaks.filter((p) => p.frame >= first && p.frame <= last && level[p.frame] > loud * 0.03);
  const top = quantile(pool.map((p) => p.power), 0.9);
  let i = 0;
  for (const p of pool) {
    while (i < beats.length - 2 && beats[i + 1] <= p.frame) i++;
    const pos = (p.frame - beats[i]) / (beats[i + 1] - beats[i]);
    p.step = ((Math.round(pos * STEPS) % STEPS) + STEPS) % STEPS;
    p.size = Math.min(1, p.power / top);
    groove[p.step] += p.size;
  }
  // What the song itself keeps repeating at this place in the beat. Swing and triplets need no special case.
  const habit = Array.from(groove, (g, s) => g + 0.7 * (groove[(s + 1) % STEPS] + groove[(s + STEPS - 1) % STEPS])), most = Math.max(...habit);
  for (const p of pool) p.value = p.size * (0.35 + 0.65 * habit[p.step] / most) + (Math.min(p.step, STEPS - p.step) <= 1 ? 0.35 : 0);

  // Bar by bar, so quiet bars still get their share and the pace rises evenly.
  const edges = [first, ...bars.filter((x) => x > first + 1 && x < last - 1), last + 1], chosen = []; let owed = 0;
  for (let k = 0; k + 1 < edges.length; k++) {
    const from = edges[k], to = edges[k + 1], through = clamp((from - a) / (b - a), 0, 1);
    const gap = FPS * (through < 0.3 ? 0.3 : through < 0.6 ? 0.25 : MIN_GAP_S);
    owed = Math.min(2, owed) + (START_RATE + (END_RATE - START_RATE) * through) * (to - from) / FPS;
    for (const p of pool.filter((q) => q.frame >= from && q.frame < to).sort((p, q) => q.value - p.value)) {
      if (owed < 0.5) break;
      if (p.value < 0.12 || chosen.some((c) => Math.abs(c.frame - p.frame) < gap)) continue;
      chosen.push(p); owed--;
    }
  }
  return chosen.sort((p, q) => p.frame - q.frame).map((p) => ({ frame: p.frame, strength: Math.max(1, Math.round(p.size * 100)) }));
}

/* ---------- 5. exact timing ---------- */

const CLIMB = 0.5;
const FINE_WIN = 256, FINE_HOP = 32, FINE_EDGES = bandEdges(FINE_WIN, 16), fine = spectrogram(FINE_WIN, FINE_EDGES);

/** Seconds into the song where the sound around this frame really begins: the first moment it climbs clearly. */
function refine(x, frame) {
  const from = Math.round(frame * HOP - 0.045 * SR), frames = Math.round(0.105 * SR / FINE_HOP), LAG = 4, rows = [], rise = new Float64Array(frames);
  fine(x, from, FINE_HOP, frames, (_f, m) => rows.push(Float32Array.from(m, Math.sqrt)));
  let peak = LAG;
  for (let f = LAG; f < frames; f++) {
    for (let k = 0; k < rows[f].length; k++) rise[f] += Math.max(0, rows[f][k] - rows[f - LAG][k]);
    if (rise[f] > rise[peak]) peak = f;
  }
  const usual = quantile(rise.subarray(LAG), 0.4), enough = usual + CLIMB * (rise[peak] - usual);     // above the wash of sound already there
  let f = LAG; while (rise[f] < enough) f++;
  return (from + f * FINE_HOP) / SR;
}
