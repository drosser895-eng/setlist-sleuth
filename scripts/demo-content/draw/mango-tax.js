/** Mango Tax: every mango gets stamped, the receipt never ends, and the mangoes throw a street party anyway. */
import { C, TAU, clamp, ease, hash, pick, smooth, spring } from './kit.js';

const FRUIT = 'M-6 -54C36 -64 64 -22 52 22C42 58 -4 68 -34 46C-68 20 -58 -40 -6 -54Z';

function mango(p, x, y, size, { turn = 0, sx = 1, sy = 1, shades = false, stamped = 0, skin = C.yellow } = {}) {
  p.at(x, y, () => {
    p.path(FRUIT, skin);
    p.ctx.save(); p.ctx.clip(new Path2D(FRUIT)); p.circle(44, -26, 52, C.red); p.dots(-40, -70, 90, 110, 9, C.red, (u) => u * 0.9 - 0.1); p.ctx.restore();
    p.path('M-6 -54Q-10 -66 -4 -74', null, C.ink, 6); p.path('M-5 -66Q-44 -96 -62 -66Q-34 -50 -5 -66Z', C.blue, C.ink, 5);
    p.path(FRUIT, null, C.ink, 6);
    if (stamped) p.at(-12, 14, () => { p.circle(0, 0, 25 * stamped, C.paper, C.ink, 4); p.text('TAX', 0, -8, 15, C.ink, { align: 'center' }); }, { turn: -0.25 });
    if (shades) { p.path('M-40 -18H40V-6Q36 14 20 14Q6 14 3 -6H-3Q-6 14 -20 14Q-36 14 -40 -6Z', C.ink); p.line([[-30, -10], [-22, -10]], C.paper, 4); p.line([[12, -10], [20, -10]], C.paper, 4); p.path('M-10 28Q2 38 16 26', null, C.ink, 5); }
  }, { turn, sx: size * sx, sy: size * sy });
}
function half(p, x, y, size, turn, flesh = C.yellow, skin = C.red) {
  p.at(x, y, () => { p.path(FRUIT, flesh, skin, 9); p.oval(0, -2, 20, 32, C.paper, skin, 5, 0.3); for (let i = -1; i < 2; i++) p.line([[i * 8 - 4, -14], [i * 8, 12]], skin, 3); }, { turn, scale: size });
}

/** One square of the cloth, 160 wide. */
function tile(p, n, turn) {
  const [a, b, c] = pick([[C.red, C.yellow, C.paper], [C.blue, C.pink, C.yellow], [C.yellow, C.ink, C.red], [C.pink, C.red, C.ink], [C.paper, C.blue, C.red], [C.ink, C.yellow, C.pink]], n * 5 + (n >> 2));
  p.at(0, 0, () => p.clip((k) => k.rect(-81, -81, 162, 162), () => {
    p.box(-81, -81, 162, 162, a);
    switch (n % 6) {
      case 0: half(p, 0, 0, 1, 0, a === C.yellow ? C.paper : C.yellow, b); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p.circle(x * 80, y * 80, 26, c); break;
      case 1: for (let r = 5; r > 0; r--) p.circle(-80, -80, r * 32, r % 2 ? b : c); break;
      case 2: for (let i = 0; i < 4; i++) p.at(0, 0, () => { p.path('M0 0Q34 -34 0 -78Q-34 -34 0 0Z', i % 2 ? b : c); p.line([[0, -14], [0, -58]], a, 4); }, { turn: i * TAU / 4 + TAU / 8 }); break;
      case 3: for (let i = -2; i < 4; i++) p.line([[-80, i * 40 + 20], [-40, i * 40 - 20], [0, i * 40 + 20], [40, i * 40 - 20], [80, i * 40 + 20]], i % 2 ? b : c, 14); break;
      case 4: p.rays(0, 0, 8, 0, b, 120); p.circle(0, 0, 42, c); p.circle(0, 0, 18, a); break;
      default: mango(p, 0, 6, 1.02, { skin: a === C.yellow ? C.paper : C.yellow }); for (const [x, y] of [[-1, -1], [1, 1]]) p.path(`M${x * 80} ${y * 80}L${x * 80} ${y * 36}L${x * 36} ${y * 80}Z`, b);
    }
  }), { turn });
}
function cloth(p, k, zoom = 1, drift = 40) {
  const hits = k.last('snare') + 1, x = ease(k.since('snare') / 0.16);
  p.at(640, 360, () => {
    for (let r = -4; r < 4; r++) for (let c = -7; c < 7; c++) {
      const now = (r + 40 + hits) % 3 === 0, turns = Math.floor((r + 40 + hits) / 3), n = Math.floor(hash(c * 7 + r * 13 + 900) * 24);
      p.at(c * 160 + 80 + ((k.t * drift) % 160) * (r % 2 ? 1 : -1), r * 160 + 80, () => tile(p, n, (turns - (now ? 1 - x : 0)) * TAU / 4));
    }
  }, { scale: zoom + 0.03 * k.pulse('kick', 0.14), turn: 0.06 });
}

function intro(p, k) {
  p.bg(C.yellow); const cut = smooth((k.partBars - 2.6) * 2.4), grow = spring(k.partBars * 1.4);
  p.rays(900, 370, 20, k.t * 0.15, '#ffc400');
  if (cut > 0) { const d = cut * 118; half(p, 900 - d, 370, 3.3, -0.25 * cut); p.at(0, 0, () => half(p, 900 + d, 370, 3.3, 0.4 * cut, C.pink, C.blue)); }
  else mango(p, 900, 388, 3.6 * grow, { turn: Math.sin(k.beats * Math.PI / 2) * 0.09 });
  if (k.partBars > 2.45 && cut < 0.5) p.line([[900, -20], [900, lerpTo(k.partBars)]], C.ink, 10);
  const jump = (i) => ({ dy: -26 * Math.max(0, Math.sin((k.beats * 2 - i * 0.5) * Math.PI / 2)) ** 5 });
  p.text('MANGO', 80, 226, 118, C.ink, { weight: 2.7, each: jump }); p.text('TAX', 80, 384, 118, C.red, { weight: 2.7, each: jump });
}
const lerpTo = (bars) => 740 * clamp((bars - 2.45) * 6);

function stamping(p, k) {
  const step = k.beats / 2, i = Math.floor(step), x = step - i, move = smooth((x - 0.42) / 0.5), press = x < 0.1 ? 1 : x < 0.42 ? 1 - ease((x - 0.1) / 0.32) : x > 0.93 ? ((x - 0.93) / 0.07) ** 2 : 0;
  p.bg(pick([C.blue, C.pink, C.red, C.blue], Math.floor(k.partBars / 2))); p.dots(0, 0, p.W, 500, 40, pick(['#2039dd', '#ff9db0', '#d3254a', '#2039dd'], Math.floor(k.partBars / 2)), (u, v) => 0.75 - v * 0.7);
  p.box(-20, 546, 1320, 200, C.ink); p.box(-20, 546, 1320, 34, C.yellow, C.ink, 7);
  for (let b = 0; b < 12; b++) { const w = b * 125 + (move + i) * 260 % 125 - 60; p.line([[w, 550], [w + 26, 576]], C.ink, 7); }
  for (let g = 0; g < 7; g++) p.at(110 + g * 190, 646, () => { p.circle(0, 0, 38, C.paper); p.line([[-22, 0], [22, 0]], C.ink, 9); p.line([[0, -22], [0, 22]], C.ink, 9); }, { turn: (i + move) * 2.2 });
  for (let m = -3; m < 4; m++) {
    const at = 640 + (m + move) * 260, squash = m === 0 ? press * 0.28 : 0, done = m > 0 || (m === 0 && x >= 0 && x < 0.95);
    if (at < 1010) mango(p, at, 466 + squash * 70, 1.35, { sx: 1 + squash, sy: 1 - squash, turn: Math.sin(k.beats * Math.PI + m) * 0.06 + move * 0.12, stamped: done ? (m === 0 ? Math.min(1, x * 12) : 1) : 0 });
  }
  const down = 150 + press * 128;                         // the stamp
  p.box(616, -20, 48, down - 60, C.paper, C.ink, 8); p.path(`M560 ${down - 60}H720L742 ${down + 14}H538Z`, C.red, C.ink, 8); p.box(538, down + 14, 204, 30, C.ink, null, 0, 6);
  if (x < 0.16) for (let s = 0; s < 6; s++) { const a = Math.PI + (s + 0.5) * Math.PI / 6; p.line([[640 + Math.cos(a) * 150, 470 + Math.sin(a) * 110], [640 + Math.cos(a) * 205, 470 + Math.sin(a) * 160]], C.paper, 9); }
  p.box(1010, 330, 300, 250, C.yellow, C.ink, 9, 20); p.box(1046, 366, 170, 58, C.ink, null, 0, 10); p.text(String(i % 90 + 10), 1200, 378, 34, C.yellow, { align: 'right' });
  const curl = 40 + (i + ease(x)) * 26 % 260; p.box(1050, 330 - curl, 150, curl + 8, C.paper, C.ink, 6); for (let l = 0; l * 26 < curl - 24; l++) p.line([[1070, 330 - curl + 24 + l * 26], [1070 + 60 + hash(i - l) * 50, 330 - curl + 24 + l * 26]], C.ink, 5);
}

function party(p, k) {
  const swap = Math.floor(k.partBars / 2) % 2; p.bg(swap ? C.blue : C.red);
  p.rays(640, 420, 18, k.t * 0.35, swap ? C.pink : C.yellow, 1500); p.circle(640, 420, 262 + 26 * k.pulse('kick', 0.16), swap ? C.yellow : C.paper, C.ink, 9);
  p.box(-20, 606, 1320, 140, C.ink); p.dots(0, 616, 1280, 110, 30, swap ? C.yellow : C.pink, (_u, v) => 0.75 - v * 0.6);
  for (const [n, x, s] of [[0, 268, 1.45], [2, 1012, 1.45], [1, 640, 2.15]]) {
    const b = k.beats + n * 0.5, step = Math.sin(b * Math.PI), up = Math.abs(step), y = 610 - s * 104 - up * 26, lean = step * 0.13;
    for (const side of [-1, 1]) { const lift = Math.max(0, side * step) * 34 * s; p.line([[x + side * 20 * s, y + 46 * s], [x + side * 34 * s + side * lift * 0.4, y + 76 * s - lift * 0.3], [x + side * 24 * s, 608 - lift]], C.ink, 10 * s * 0.8); p.line([[x + side * 24 * s, 608 - lift], [x + side * 40 * s, 608 - lift]], C.ink, 14 * s * 0.8);
      p.line([[x + side * 48 * s, y], [x + side * 74 * s, y - 6 * s - side * step * 22 * s], [x + side * 82 * s, y - 40 * s - side * step * 30 * s]], C.ink, 9 * s * 0.8); }
    mango(p, x, y, s, { turn: lean, shades: true, sy: 1 + 0.05 * up });
  }
}

function receipt(p, k) {
  p.bg(C.pink); p.dots(0, 0, p.W, p.H, 44, C.red, (u) => Math.abs(u - 0.5) * 1.3 - 0.12);
  const roll = k.partBars * 330; p.box(390, -20, 500, 760, C.paper, C.ink, 8);
  p.clip((c) => c.rect(394, 0, 492, 720), () => {
    const lines = ['1 MANGO', 'MANGO TAX', '2 MANGOES', 'SHADES', 'DANCE TAX', '3 MANGOES', 'SUN TAX', '5 MANGOES', 'TOTAL', '11 MANGOES'];
    for (let i = 0; i < 26; i++) { const y = 640 + i * 78 - roll; if (y < -80 || y > 730) continue; if (i % 5 === 4) for (let m = 0; m < 6; m++) half(p, 440 + m * 80, y + 20, 0.5, (k.beats + m) * 0.5); else { const s = pick(lines, i - Math.floor(i / 5)); p.text(s, 430, y, 36, C.ink, { weight: 2 }); p.circle(846, y + 18, 13, pick([C.red, C.blue, C.yellow], i)); } }
  });
  p.box(330, 612, 620, 130, C.blue, C.ink, 9, 26); p.box(380, 640, 520, 16, C.ink, null, 0, 8);
}

export function draw(p, k) {
  if (k.t > k.cues.end - 0.02 || (k.part === 'outro' && k.partBars > 3)) {
    const x = k.partBars - 3; p.bg(C.yellow); p.rays(640, 360, 20, k.t * 0.15, '#ffc400'); mango(p, 640, 372, 4.2, { turn: -0.05 });
    if (x > 0.5) p.at(640, 380, () => { p.box(-270, -92, 540, 184, null, C.blue, 20, 26); p.text('PAID', 0, -54, 108, C.blue, { align: 'center', weight: 2.7, gap: 0.4 }); }, { turn: -0.2, scale: 1 + 2.4 * (1 - ease((x - 0.5) * 7)) });
    return;
  }
  if (k.part === 'intro') intro(p, k);
  else if (k.part === 'verse') (k.partBars < 6 ? stamping : cloth)(p, k);
  else if (k.part === 'break') receipt(p, k);
  else if (k.part === 'outro') cloth(p, k, 1.5 - 0.22 * k.partBars, 0);
  else if (k.partBars % 4 < (k.nth ? 2 : 3)) party(p, k);
  else cloth(p, k, 1.15);
}
