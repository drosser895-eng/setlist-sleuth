/** Sunday Crates: digging through a box of records until one of them takes over the room. */
import { C, TAU, clamp, ease, hash, lerp, pick, smooth, spring } from './kit.js';

const PAIRS = [[C.yellow, C.red, C.ink], [C.blue, C.yellow, C.paper], [C.red, C.pink, C.ink], [C.paper, C.blue, C.red], [C.pink, C.red, C.blue], [C.ink, C.yellow, C.red]];

/** Made-up sleeve art, 200 wide, centred on 0,0. */
function sleeve(p, i, wiggle = 0) {
  const [a, b, c] = pick(PAIRS, i * 5 + Math.floor(i / 6));
  p.box(-100, -100, 200, 200, a, C.ink, 5);
  p.clip((k) => k.rect(-97, -97, 194, 194), () => {
    switch (((i % 9) + 9) % 9) {
      case 0: orange(p, 0, 10, 72, wiggle, b, c); break;
      case 1: for (let r = 6; r > 0; r--) p.circle(-97, 97, r * 38 + Math.sin(wiggle * 2) * 8, r % 2 ? b : c); break;
      case 2: for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) if ((x + y) % 2) p.box(-97 + x * 39, -97 + y * 39, 39, 39, y > 2 ? c : b); break;
      case 3: p.circle(0, 40, 66, b); for (let k = 0; k < 6; k++) p.box(-97, 30 + k * 14, 194, 3 + k * 1.6, a); p.circle(58, -58, 16, c); break;
      case 4: for (let k = 0; k < 8; k++) p.at(0, 0, () => p.oval(0, -48, 20, 42, k % 2 ? b : c), { turn: k * TAU / 8 + wiggle * 0.3 }); p.circle(0, 0, 20, a, C.ink, 4); break;
      case 5: for (let k = 0; k < 7; k++) p.box(-97 + k * 28, 97 - (k + 1) * 27, 28, 200, k % 2 ? b : c); break;
      case 6: p.eye(0, 0, 44, Math.sin(wiggle * 3), 0, 1, b); break;
      case 7: for (let k = 0; k < 6; k++) { const pts = []; for (let x = -100; x <= 100; x += 10) pts.push([x, -70 + k * 30 + Math.sin(x / 22 + k + wiggle * 2) * 9]); p.line(pts, k % 2 ? b : c, 13); } break;
      default: p.star(0, 0, 12, 88, 46, wiggle * 0.4, b); p.circle(0, 0, 26, c);
    }
  });
  p.box(-100, -100, 200, 200, null, C.ink, 5);
}

function orange(p, x, y, r, turn, skin = C.red, flesh = C.yellow) {
  p.circle(x, y, r, skin, C.ink, r * 0.06); p.circle(x, y, r * 0.84, C.paper);
  for (let k = 0; k < 8; k++) p.at(x, y, () => p.path(`M0 ${-r * 0.1}L${r * 0.25} ${-r * 0.66}Q0 ${-r * 0.86} ${-r * 0.25} ${-r * 0.66}Z`, flesh), { turn: turn + k * TAU / 8 });
}

function record(p, x, y, r, turn, label = C.red, flesh = C.yellow) {
  p.circle(x, y, r, C.ink);
  for (let k = 0; k < 9; k++) p.circle(x, y, r * (0.42 + k * 0.06), null, k % 3 ? '#2b2420' : '#3a312b', r * 0.008);
  for (const a of [0.5, 0.5 + Math.PI]) { const c = p.ctx; c.beginPath(); c.moveTo(x, y); c.arc(x, y, r * 0.96, a - 0.17, a + 0.17); c.closePath(); c.fillStyle = 'rgba(255,253,244,.13)'; c.fill(); }
  orange(p, x, y, r * 0.34, turn, label, flesh);
  p.circle(x, y, r * 0.035, C.ink);
}

function intro(p, k) {
  p.bg(C.yellow);
  const come = ease(k.partBars / 0.9), spin = k.t * 1.2 * smooth(k.partBars);
  p.dots(0, 0, p.W, p.H, 26, 'rgba(242,53,87,.9)', (u, v) => 1.15 - Math.hypot((u - 0.76) * 1.78, v - 0.55) * 1.25 + 0.12 * k.pulse('chords', 0.4));
  record(p, lerp(1700, 1010, come), 380, 320, spin);
  const word = (text, y, from) => p.text(text, 76, y, 116, C.ink, { weight: 2.6, gap: 0.33, each: (i) => { const x = k.beats - from - i * 0.5; return { hide: x <= 0, dy: (1 - spring(x / 1.6)) * -260, turn: (1 - spring(x / 1.6)) * 0.4 }; } });
  word('SUNDAY', 226, 0); word('CRATES', 392, 4);
}

function digging(p, k) {
  const half = k.partBars * 2, i = Math.floor(half), x = half - i, seed = 3 + k.section.bar + i;
  p.bg(pick([C.blue, C.pink, C.yellow, C.red], Math.floor(half / 4)));
  p.rays(640, 420, 14, k.t * 0.12, pick(['#2741ea', '#ffa3b5', '#ffc700', '#e32a4c'], Math.floor(half / 4)));
  const bump = k.pulse('kick', 0.12) * 9;
  for (let d = 5; d >= 0; d--) {                         // sleeves waiting in the box, back to front
    const depth = d + 1 - ease(x * 2.2), s = 1.92 - depth * 0.13;
    if (d === 5 && x < 0.1) continue;
    p.at(640 + Math.sin(d * 2 + i) * 5, 368 - depth * 34 + bump * (1 - d * 0.1), () => sleeve(p, seed + d + 1, k.t), { scale: s, turn: (hash(seed + d) - 0.5) * 0.05 });
  }
  const out = clamp((x - 0) * 1.7);                      // the front one hops out and away
  if (out < 1) {
    const side = i % 2 ? 1 : -1, y = 368 - Math.sin(out * Math.PI * 0.62) * 420 + out * out * 200;
    if (out > 0.25) record(p, 640 + side * out ** 2 * 1050 + side * 100, y, 170, k.t * 6);
    p.at(640 + side * out ** 2 * 1050, y, () => sleeve(p, seed, k.t), { scale: 1.92 + out * 0.5, turn: side * out * 0.9 });
  }
  p.box(330, 500 + bump * 0.4, 620, 300, C.yellow, C.ink, 9);
  for (let s = 0; s < 3; s++) p.line([[334, 575 + s * 75 + bump * 0.4], [946, 575 + s * 75 + bump * 0.4]], C.ink, 6);
  p.box(545, 528 + bump * 0.4, 190, 38, C.ink, null, 0, 19);
  orange(p, 420, 620 + bump * 0.4, 30, k.t); orange(p, 860, 620 + bump * 0.4, 30, -k.t);
}

function turntable(p, k) {
  const flip = Math.floor(k.beats / 8) % 2, a = flip ? C.red : C.blue, kick = k.pulse('kick', 0.16), snare = k.pulse('snare', 0.12);
  p.bg(a); p.dots(0, 0, p.W, p.H, 34, flip ? '#c91f43' : '#1f37d6', (u, v) => 0.25 + 0.55 * Math.abs(Math.sin(u * 5 + v * 3 - k.t * 1.4)) * (0.5 + kick * 0.5));
  const zoom = 1 + 0.05 * kick + (k.partBars % 4 > 3 ? smooth(k.partBars % 4 - 3) * 0.35 : 0);
  p.at(560, 372, () => {
    for (let r = 4; r > 0; r--) p.circle(0, 0, 300 + r * (24 + 34 * snare), null, r % 2 ? C.yellow : C.paper, 7);
    p.circle(0, 0, 322, C.paper, C.ink, 8);
    for (let d = 0; d < 48; d++) { const t = d * TAU / 48 + k.t * 3.1; p.circle(Math.cos(t) * 309, Math.sin(t) * 309, 5, C.ink); }
    record(p, 0, 0, 292, k.t * 3.1, flip ? C.blue : C.red);
  }, { scale: zoom });
  const swing = 0.1 + 0.16 * k.partDone + snare * 0.02;
  p.at(1010, 130, () => { p.circle(0, 0, 62, C.yellow, C.ink, 8); p.line([[0, 0], [10, 300], [-60, 400]], C.ink, 30); p.line([[0, 0], [10, 300], [-60, 400]], C.paper, 15); p.at(-74, 418, () => p.box(-26, -20, 52, 78, C.yellow, C.ink, 7, 8), { turn: 0.6 }); p.circle(0, 0, 24, C.ink); }, { turn: swing });
  for (let b = 0; b < 5; b++) {                          // the mixer's lights
    const h = 40 + 250 * Math.abs(Math.sin(k.beats * Math.PI * (0.5 + b * 0.25) + b)) * (0.45 + 0.55 * kick);
    p.box(1108 + b * 30, 640 - h, 20, h, pick([C.yellow, C.paper, C.pink], b), C.ink, 4);
  }
}

/** The needle's view: grooves rolling past like hills. */
function grooves(p, k) {
  const night = k.partBars < 2; p.bg(night ? C.ink : C.paper);
  p.ctx.translate(640, 360); p.ctx.rotate(-0.1 + 0.05 * k.partBars); p.ctx.scale(1.16 + 0.05 * k.partBars, 1.16 + 0.05 * k.partBars); p.ctx.translate(-640, -360);
  const dip = (x, row) => Math.sin(x / 90 + k.t * 2.2 + row * 0.5) * 16 * Math.sin(x / 260 - k.t * 0.8 + row * 0.2) + Math.exp(-(((x - 700) / 110) ** 2)) * (34 + 26 * k.pulse('lead', 0.3) + 20 * k.pulse('kick', 0.2)) * Math.max(0, 1 - Math.abs(row - 6) / 5);
  for (let row = -3; row < 20; row++) { const y = 60 + row * 42, pts = []; for (let x = -60; x <= p.W + 60; x += 14) pts.push([x, y + dip(x, row)]); p.line(pts, pick(night ? [C.red, C.yellow, C.pink, C.blue] : [C.red, C.ink, C.yellow, C.blue], row), 13 - Math.abs(row - 6) * 0.4); }
  const y = 312 + dip(700, 6);
  p.poly([[700, y + 6], [664, y - 88], [736, y - 88]], C.paper, C.ink, 8); p.at(700, y - 84, () => p.box(-54, -150, 330, 150, C.yellow, C.ink, 9, 18), { turn: -0.32 });
  p.circle(760, y - 160, 20, C.ink);
}

function wall(p, k) {
  p.bg(C.ink); const zoom = 1 + 0.03 * k.pulse('kick', 0.15), slide = k.partBars * 52;
  p.at(640, 360, () => {
    for (let r = -1; r < 3; r++) for (let c = -1; c < 6; c++) {
      const n = r * 7 + c + 30, dir = r % 2 ? 1 : -1, x = ((c * 262 + dir * slide) % 1834 + 1834) % 1834 - 830, y = -390 + r * 262 + 130;
      const mine = (Math.floor(k.beats) + n * 3) % 4 === 0, pop = mine ? ease(k.inBeat * 3) * (1 - smooth((k.inBeat - 0.55) * 2.4)) : 0;
      if (pop > 0.02) record(p, x, y - pop * 105, 104, k.t * 5, pick([C.red, C.blue, C.pink], n));
      p.at(x, y, () => sleeve(p, n + Math.floor(k.partBars / 2) * 4, k.t), { scale: 1.2 + pop * 0.06, turn: pop * 0.05 });
    }
  }, { scale: zoom * 1.1, turn: -0.09 });
}

/** Four posters of the same record, each jumping on its own beat. */
function quad(p, k) {
  const now = Math.floor(k.beats) % 4;
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = pick(PAIRS, i + Math.floor(k.beats / 4)), x = (i % 2) * 640, y = Math.floor(i / 2) * 360, hop = i === now ? k.bounce(2) : 0;
    p.clip((ctx) => ctx.rect(x, y, 640, 360), () => {
      p.box(x, y, 640, 360, a); p.rays(x + 320, y + 180, 12, k.t * (i % 2 ? 0.5 : -0.5), b, 800); p.circle(x + 320, y + 180, 156 + hop * 30, c, C.ink, 7);
      if (i % 2 === Math.floor(k.beats / 4) % 2) record(p, x + 320, y + 180, 136 + hop * 34, k.t * 3, b, a); else orange(p, x + 320, y + 180, 136 + hop * 34, k.t * 1.5, b === C.ink ? C.red : b, a === C.ink ? C.yellow : a);
    });
  }
  p.line([[640, 0], [640, 720]], C.ink, 12); p.line([[0, 360], [1280, 360]], C.ink, 12);
}

function goodbye(p, k) {
  const x = k.t - k.cues.end; p.bg(C.yellow); record(p, 640, 360, 300, k.cues.end * 3 + 2.5 * (1 - Math.exp(-x * 1.6)));
}

export function draw(p, k) {
  if (k.t > k.cues.end) return goodbye(p, k);
  if (k.part === 'intro') intro(p, k);
  else if (k.part === 'verse') digging(p, k);
  else if (k.part === 'break') grooves(p, k);
  else if (k.nth === 1 && k.partBars % 4 < 2) wall(p, k);
  else if (k.nth === 0 && k.partBars >= 4 && k.partBars % 4 < 2) quad(p, k);
  else turntable(p, k);
}
