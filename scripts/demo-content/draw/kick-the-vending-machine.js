/** Kick the Vending Machine: it took the coin, it kept the can, and it has never met a drummer before. */
import { C, TAU, clamp, ease, hash, lerp, pick, smooth, spring } from './kit.js';

const CANS = [[C.red, C.paper], [C.blue, C.yellow], [C.paper, C.red], [C.pink, C.blue], [C.yellow, C.ink]];

/** A can 60 wide and 100 tall. */
function can(p, x, y, size, turn, n) {
  const [a, b] = pick(CANS, n);
  p.at(x, y, () => {
    p.box(-30, -46, 60, 92, a, C.ink, 5, 9);
    p.clip((c) => c.roundRect(-28, -44, 56, 88, 8), () => { if (n % 3 === 0) p.poly([[8, -44], [-18, 6], [-2, 6], [-10, 44], [20, -10], [4, -10], [20, -44]], b); else if (n % 3 === 1) { p.circle(0, 0, 18, b); p.circle(0, 0, 8, a); } else for (let i = -2; i < 3; i++) p.line([[-34, i * 24 + 14], [34, i * 24 - 14]], b, 9); });
    p.box(-24, -53, 48, 9, C.paper, C.ink, 4, 3); p.box(-24, 44, 48, 8, C.paper, C.ink, 4, 3);
  }, { turn, scale: size });
}
function boom(p, x, y, r, turn, a, b) { p.star(x, y, 14, r, r * 0.66, turn, a, C.ink, 9); p.star(x, y, 14, r * 0.7, r * 0.44, turn + 0.2, b); }

/** The machine: 400 wide, 600 tall. mood is where it looks and how cross it is. */
function machine(p, x, y, k, { size = 1, turn = 0, cross = 0, wobble = 0, empty = false, title = false, sy = 1 } = {}) {
  p.at(x, y, () => {
    for (const s of [-1, 1]) p.box(s * 140 - 30, 292, 60, 34, C.ink);
    p.box(-200, -300, 400, 600, C.red, C.ink, 11, 26);
    p.box(-176, -276, 262, 420, C.ink, null, 0, 14); p.box(-166, -266, 242, 400, C.blue, null, 0, 8);
    for (let r = 0; r < 3; r++) {
      const base = -140 + r * 132;
      for (let c = 0; c < 3; c++) {
        const n = r * 3 + c, jig = wobble * Math.sin(k.t * 60 + n * 2);
        if (!empty || n === 4) can(p, -124 + c * 79 + jig * 4, base - 52, 0.92, jig * 0.1, n + 1);
      }
      p.box(-166, base, 242, 13, C.ink); for (let c = 0; c < 3; c++) p.box(-140 + c * 79, base - 1, 32, 15, C.yellow, C.ink, 3);
    }
    p.poly([[-150, -266], [-90, -266], [-166, -110], [-166, -240]], 'rgba(255,253,244,.35)');
    p.box(-150, 176, 210, 84, C.ink, null, 0, 12); p.box(-134, 188, 178, 30, '#3a312b', null, 0, 6);
    for (const s of [-1, 1]) {                            // eyes and frown where the buttons go
      p.circle(142 + s * 24, -206, 20, C.paper, C.ink, 6); p.circle(142 + s * 24 + 7 * Math.sin(k.beats * 0.8), -202, 8, C.ink);
      if (cross > 0.1) p.line([[142 + s * 48, -238 - cross * 8], [142 + s * 8, -238 + cross * 14]], C.ink, 10);
    }
    p.path(cross > 0.5 ? 'M112 -152Q142 -176 172 -152' : 'M112 -164Q142 -146 172 -164', null, C.ink, 8);
    for (let i = 0; i < 6; i++) p.box(110 + (i % 2) * 36, -120 + Math.floor(i / 2) * 36, 27, 27, i === Math.floor(k.beats) % 6 ? C.yellow : C.paper, C.ink, 5, 5);
    p.box(130, 20, 26, 60, C.ink, null, 0, 8); p.box(138, 28, 10, 44, C.yellow);
    if (title) { p.box(-184, -380, 368, 72, C.yellow, C.ink, 9, 12); p.text('COLD CANS', 0, -362, 36, C.ink, { align: 'center' }); }
  }, { turn, sx: size, sy: size * sy });
}
function boot(p, x, y, size, turn, color = C.yellow) {
  p.at(x, y, () => { p.path('M-300 -70L-60 -80L-10 -120V-160H70V70Q70 96 40 96H-10L-60 70L-300 60Z', C.blue, C.ink, 10); p.path('M-20 -166Q50 -186 76 -160Q100 -110 96 0L92 104H-22Q-46 40 -30 -20Z', color, C.ink, 10); p.box(88, -166, 26, 276, C.ink, null, 0, 8); for (let i = 0; i < 3; i++) p.line([[-24, -96 + i * 40], [34, -110 + i * 40]], C.ink, 8); }, { turn, scale: size });
}

function intro(p, k) {
  const flip = Math.floor(k.beats / 8) % 2; p.bg(flip ? C.ink : C.yellow);
  p.dots(0, 0, p.W, p.H, 38, flip ? C.red : C.red, (u, v) => v * 1.1 - 0.35 + 0.15 * k.pulse('chords', 0.5) - u * 0.2);
  const hit = k.pulse('kick', 0.12); machine(p, 930 + hit * 8, 392, k, { size: 0.98, turn: hit * 0.035 * (k.last('kick') % 2 ? 1 : -1), wobble: hit, title: true });
  const fall = (from) => (i) => { const x = k.beats - from - i * 0.5; return { hide: x < 0, scale: 1 + 1.6 * (1 - ease(x * 2.4)), dx: hit * 6 * Math.sin(i * 9 + k.t * 80), dy: hit * 6 * Math.cos(i * 7 + k.t * 80) }; };
  const ink = flip ? C.paper : C.ink;
  p.text('KICK', 70, 96, 124, C.red, { weight: 2.8, outline: flip ? undefined : C.ink, each: fall(0) }); p.text('THE', 470, 142, 62, ink, { weight: 2.6, each: fall(4) });
  p.text('VENDING', 70, 292, 104, ink, { weight: 2.7, each: fall(8) }); p.text('MACHINE', 70, 460, 104, ink, { weight: 2.7, each: fall(12) });
}

function kicking(p, k) {
  const a = pick([C.yellow, C.pink, C.blue, C.pink], Math.floor(k.partBars / 2)), since = k.since('kick'), hit = Math.exp(-since / 0.13), lean = Math.exp(-since / 0.22) * Math.sin(since * 26);
  p.bg(a); p.rays(760, 380, 16, 0.1, a === C.blue ? '#2039dd' : a === C.yellow ? '#ffc200' : '#ff9db0');
  p.box(-20, 646, 1320, 100, C.ink); p.dots(0, 656, 1280, 80, 26, a, (_u, v) => 0.7 - v * 0.7);
  machine(p, 780 + hit * 26, 346, k, { turn: 0.05 * hit + 0.045 * lean, cross: k.partDone, wobble: hit });
  const back = clamp(since / 0.32), next = nextHit(k, 'kick'), swing = Math.max(1 - ease(back), next < 0.12 ? 1 - next / 0.12 : 0);
  if (hit > 0.35) boom(p, 566, 420, 90 + 90 * hit, k.last('kick'), C.paper, C.red);
  boot(p, lerp(250, 486, swing), 452 - swing * 24, 1, lerp(0.35, -0.12, swing));
  for (let i = 0; i < 4; i++) if (hit > 0.2) p.line([[1010 + i * 12, 160 + i * 120], [1060 + hit * 70, 150 + i * 124]], C.ink, 11);
}
const nextHit = (k, name) => { const n = k.cues[name][k.last(name) + 1]; return n ? n[0] - k.t : 9; };

/** So close: the can hangs off the edge while the spring turns. */
function hanging(p, k) {
  const x = k.partDone, shake = k.pulse('snare', 0.1) * 10; p.bg(C.blue);
  p.dots(0, 0, p.W, p.H, 44, '#2039dd', (_u, v) => v);
  p.at(640 + Math.sin(k.t * 70) * shake, 360, () => {
    p.box(-900, 110, 1500, 60, C.ink); p.box(-900, 110, 1500, 16, C.paper);
    for (let i = 0; i < 9; i++) p.path(`M${-640 + i * 110} 100C${-690 + i * 110} ${60 + 60 * Math.sin(k.beats * 1.5)} ${-690 + i * 110} -190 ${-620 + i * 110} -190S${-540 + i * 110} 40 ${-560 + i * 110} 100`, null, i % 2 ? C.yellow : C.paper, 17);
    can(p, 366 + x * 210, -58 + x * x * 22, 3.1, x * 0.42 + Math.sin(k.beats * Math.PI) * 0.03, 3);
  }, { scale: 1 + x * 0.12 });
  const n = 4 - Math.floor(k.partBars), pop = 1 + 0.5 * (1 - ease((k.partBars % 1) * 5)); p.circle(170, 170, 104 * pop, C.red, C.ink, 9); p.text(String(clamp(n, 1, 4)), 170, 110, 120, C.paper, { align: 'center', weight: 2.7, each: () => ({ scale: pop }) });
}

function eruption(p, k) {
  const flip = Math.floor(k.beats / 4) % 2, a = flip ? C.red : C.yellow, kick = k.pulse('kick', 0.14), snare = k.pulse('snare', 0.14);
  p.bg(a); p.rays(640, 470, 18, k.t * 0.22, flip ? C.yellow : C.red, 1500); boom(p, 640, 400, 330 + 40 * kick, k.t * 0.12, C.paper, flip ? C.blue : C.pink);
  const fly = (front) => { for (let i = 0; i < 34; i++) { if ((i % 2 === 0) !== front) continue; const life = 1.7 + hash(i) * 0.9, x = ((k.t + hash(i + 50) * life) % life) / life, side = (hash(i + 9) - 0.5) * 2, up = 620 + 380 * hash(i + 4); can(p, 640 + side * 900 * x, 420 - up * 2.1 * x + 1500 * x * x, (front ? 1.25 : 0.8) + hash(i) * 0.5, k.t * (3 + 5 * hash(i)) * (side > 0 ? 1 : -1), i); } };
  fly(false);
  const jump = Math.abs(Math.sin(k.beats * Math.PI)); machine(p, 640, 396 - jump * 46, k, { size: 0.88, turn: Math.sin(k.beats * Math.PI) * 0.13, wobble: 1, empty: true, cross: 0, sy: 1 + 0.08 * jump - 0.06 * kick });
  fly(true);
  if (snare > 0.45) for (const s of [-1, 1]) { const w = k.last('snare') % 2 ? s : -s; p.star(640 + w * 440, 180 + 300 * hash(k.last('snare') + s), 9, 120 * snare, 52 * snare, k.t, C.blue, C.ink, 8); }
}

/** Word got round: every machine on the street is dancing. */
function lineup(p, k) {
  const flip = Math.floor(k.beats / 4) % 2, a = flip ? C.blue : C.pink; p.bg(a); p.dots(0, 0, p.W, p.H, 44, flip ? C.pink : C.red, (_u, v) => v * 1.15 - 0.3 + 0.1 * k.pulse('kick', 0.15));
  p.box(-20, 640, 1320, 100, C.ink);
  for (let i = 0; i < 7; i++) { const b = k.beats + (i % 2), hop = Math.abs(Math.sin(b * Math.PI)); machine(p, 640 + (i - 3) * 214, 482 - hop * 60 - (i % 2 ? 0 : 20), k, { size: 0.5, turn: Math.sin(b * Math.PI) * 0.16, wobble: 0.6, cross: i % 3 === 0 ? 1 : 0, sy: 1 + 0.08 * hop }); }
  for (let i = 0; i < 9; i++) { const x = (k.beats / 4 + hash(i)) % 1; can(p, 80 + i * 140, -80 + x * 900, 0.9, k.t * 3 * (i % 2 ? 1 : -1), i); }
}

/** After hours: one can, one spotlight. */
function quiet(p, k) {
  const sway = Math.sin(k.beats * Math.PI / 4) * 0.16; p.bg(C.ink);
  p.at(640, -60, () => p.poly([[-60, 0], [60, 0], [420, 900], [-420, 900]], C.blue), { turn: sway * 0.6 });
  p.oval(640, 616, 300, 46, C.yellow); p.clip((c) => c.ellipse(640, 616, 300, 46, 0, 0, TAU), () => p.dots(340, 570, 600, 92, 24, C.ink, (u, v) => Math.hypot(u - 0.5, (v - 0.5) * 0.9) * 2.4 - 0.55));
  const tap = Math.floor(k.beats / 2) % 2 ? 1 : -1, hop = Math.sin((k.beats % 2) / 2 * Math.PI);
  can(p, 640 + tap * 40 * (1 - 2 * smooth(k.beats % 2 / 2)), 470 - hop * 60, 2.7, sway * 1.2 * tap, 0);
  const shut = k.beats % 7 > 6.8; for (const e of [592, 660]) { const x = e + tap * 40 * (1 - 2 * smooth(k.beats % 2 / 2)) + 14, y = 446 - hop * 60; if (shut) p.line([[x - 16, y], [x + 16, y]], C.ink, 8); else { p.circle(x, y, 21, C.paper, C.ink, 7); p.circle(x + sway * 40, y + 3, 9, C.ink); } }
  const late = clamp((k.partBars - 6) / 2); for (let i = 0; i < 30; i++) if (hash(i) < late * 1.2) can(p, hash(i + 3) * 1280, 760 - late * 150 * hash(i + 8) - 30 * k.pulse('kick', 0.1), 1.1, hash(i) * 6, i);
}

function clunk(p, k) {
  const x = k.t - k.cues.end; p.bg(C.yellow); p.rays(640, 420, 16, 0.1, '#ffc200'); p.box(150, 470, 980, 280, C.red, C.ink, 12, 30); p.box(230, 520, 820, 170, C.ink, null, 0, 20);
  const y = x < 0.22 ? lerp(-200, 590, (x / 0.22) ** 2) : 590 - Math.abs(Math.sin((x - 0.22) * 11)) * 90 * Math.exp(-(x - 0.22) * 4.5); can(p, 640, y, 2, 1.45 * ease(x / 0.4), 0);
  if (x > 0.22) p.text('CLUNK!', 640, 150, 170 * spring((x - 0.22) * 2), C.ink, { align: 'center', weight: 2.8 });
}

export function draw(p, k) {
  if (k.t > k.cues.end) return clunk(p, k);
  if (k.part === 'intro') intro(p, k);
  else if (k.part === 'verse') kicking(p, k);
  else if (k.part === 'build') hanging(p, k);
  else if (k.part === 'break') quiet(p, k);
  else if (k.part === 'hook' && k.partBars >= 4 && k.partBars < 6) lineup(p, k);
  else eruption(p, k);
}
