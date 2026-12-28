/** Slow Elevator (upright video): one sleepy passenger, one lift, and a building that doesn't stop at the roof. */
import { C, TAU, clamp, ease, hash, pick, smooth } from './kit.js';

const FLOOR = 640;
/** Glides from floor to floor, one a bar, pausing at each. */
const climb = (bars) => Math.floor(bars) + smooth((bars % 1) * 1.25 - 0.2);

function passenger(p, x, y, k, size = 1) {
  const nod = Math.sin(k.beats * Math.PI), dip = Math.abs(nod);
  p.at(x, y, () => {
    p.path('M-78 150V-10Q-78 -96 0 -96Q78 -96 78 -10V150Z', C.pink, C.ink, 8);
    p.at(0, -4, () => {
      p.path('M-40 0Q-26 13 -12 0M12 0Q26 13 40 0', null, C.ink, 7); p.path('M-10 26Q0 34 10 26', null, C.ink, 6); p.circle(-50, 22, 11, C.red); p.circle(50, 22, 11, C.red);
      p.path('M-80 0Q-84 -108 0 -108Q84 -108 80 0', null, C.ink, 13); p.box(-98, -26, 32, 62, C.yellow, C.ink, 7, 14); p.box(66, -26, 32, 62, C.yellow, C.ink, 7, 14);
    }, { turn: nod * 0.05 });
    p.path(`M-76 60Q-104 ${92 - dip * 8} -70 112M76 60Q104 ${92 + dip * 8} 70 112`, null, C.ink, 8);
  }, { sx: size * (1 + dip * 0.025), sy: size * (1 - dip * 0.035) });
}
function lift(p, k, y, color = C.yellow, swing = 0) {
  p.at(360, y, () => {
    p.line([[-70, -240], [0, -330], [70, -240]], C.ink, 9); p.line([[0, -330], [0, -1200]], C.ink, 9);
    p.box(-172, -240, 344, 480, C.ink, C.paper, 6, 26); p.box(-150, -216, 300, 432, color, null, 0, 14);
    p.clip((c) => c.roundRect(-150, -216, 300, 432, 14), () => { p.dots(-150, -216, 300, 432, 26, color === C.red ? C.yellow : C.red, (_u, v) => 0.8 - v * 1.2); p.box(-150, 190, 300, 40, C.ink); });
    passenger(p, 0, 42, k);
    for (let i = 0; i < 3; i++) { const x = (k.beats / 4 + i / 3) % 1, side = i % 2 ? 1 : -1; p.at(side * (96 + 18 * Math.sin(x * 9)), 40 - x * 230, () => { p.line([[8, 0], [8, -34], [22, -26]], C.ink, 6); p.oval(0, 2, 11, 8, C.ink, null, 0, -0.3); }, { scale: Math.sin(x * Math.PI) }); }
  }, { turn: swing });
}

const ROOMS = [
  (p, k) => { for (const x of [92, 628]) { p.box(x - 70, 330, 140, 200, C.paper, C.ink, 7, 12); p.circle(x, 440, 50, C.blue, C.ink, 7); p.at(x, 440, () => { p.oval(14, 10, 26, 14, C.red); p.oval(-16, -8, 20, 12, C.yellow); }, { turn: k.t * 4 }); p.circle(x - 42, 356, 7, C.red); } },
  (p, k) => { for (let i = 0; i < 9; i++) { const dir = i % 2 ? 1 : -1, x = ((hash(i) * 900 + dir * k.t * (40 + 20 * hash(i + 5))) % 900 + 900) % 900 - 90, y = 90 + i * 52; p.at(x, y + Math.sin(k.t * 2 + i) * 8, () => { p.path('M-34 0Q0 -34 34 0Q0 34 -34 0ZM30 0L56 -20V20Z', pick([C.red, C.yellow, C.pink], i), C.ink, 5); p.circle(-16, -5, 5, C.ink); }, { sx: -dir }); } for (let i = 0; i < 12; i++) p.circle(hash(i + 40) * 720, 560 - ((k.t * 60 + hash(i) * 560) % 560), 7 + 6 * hash(i + 9), null, C.paper, 4); },
  (p, k) => { for (const [x, s] of [[80, 1], [646, -1]]) p.at(x, 548, () => { p.poly([[-52, 0], [52, 0], [40, -86], [-40, -86]], C.red, C.ink, 7); for (let i = -3; i <= 3; i++) p.at(0, -80, () => { p.path('M0 0Q46 -90 0 -210Q-46 -90 0 0Z', i % 2 ? C.blue : C.ink, C.ink, 5); }, { turn: i * 0.34 + Math.sin(k.beats * Math.PI / 2 + i) * 0.06 }); }, { sx: s }); },
  (p, k) => { for (let s = 0; s < 4; s++) { p.box(-10, 130 + s * 112, 740, 14, C.ink); for (let b = 0; b < 26; b++) { const h = 58 + hash(b + s * 30) * 36, hop = Math.floor(k.beats) % 26 === (b * 5 + s * 7) % 26 ? 12 * k.bounce(1) : 0; p.box(b * 29 - 8, 130 + s * 112 - h - hop, 23, h, pick([C.red, C.blue, C.paper, C.pink, C.yellow], b * 3 + s + Math.floor(hash(b) * 4)), C.ink, 4); } } },
  (p, k) => { for (const x of [92, 628]) { p.box(x - 70, 90, 140, 330, C.ink, C.ink, 10, 70); p.clip((c) => c.roundRect(x - 64, 96, 128, 318, 64), () => { p.box(x - 70, 90, 140, 330, C.blue); p.circle(x + 18, 170, 34, C.yellow); for (let i = 0; i < 12; i++) { const y = 90 + ((k.t * 330 + hash(i + x) * 330) % 330); p.line([[x - 66 + hash(i) * 132, y], [x - 72 + hash(i) * 132, y + 26]], C.paper, 4); } }); p.line([[x, 96], [x, 414]], C.ink, 7); p.line([[x - 64, 250], [x + 64, 250]], C.ink, 7); } },
  (p, k) => { for (let i = 0; i < 6; i++) for (let j = 0; j < 2; j++) p.box(i * 120, 500 + j * 36, 120, 36, (i + j + Math.floor(k.beats)) % 2 ? C.yellow : C.red, C.ink, 4); for (const x of [94, 626]) { const r = 46 + 7 * k.pulse('kick', 0.2); p.line([[x, 0], [x, 190]], C.ink, 6); p.circle(x, 230, r, C.paper, C.ink, 7); for (let a = -2; a < 3; a++) p.path(`M${x} ${230 - r}Q${x + a * 26} 230 ${x} ${230 + r}`, null, C.ink, 4); p.line([[x - r, 230], [x + r, 230]], C.ink, 4); } },
];
const WALLS = [C.red, C.blue, C.yellow, C.pink, C.red, C.blue, C.pink, C.yellow];

function building(p, k, floor) {
  p.bg(C.ink);
  for (let f = Math.floor(floor) - 1; f <= Math.ceil(floor) + 1; f++) {
    const y = 330 + (floor - f) * FLOOR, wall = pick(WALLS, f);
    p.at(0, y, () => {
      p.box(0, 0, 720, FLOOR, wall); p.dots(0, 0, 720, 300, 36, wall === C.yellow ? '#ffc200' : wall === C.pink ? '#ff98ac' : wall === C.red ? '#d5264b' : '#2039dd', (_u, v) => 0.8 - v);
      ROOMS[((f % 6) + 6) % 6](p, k); p.box(-10, 556, 740, 90, C.ink); p.box(-10, 570, 740, 18, C.paper);
      p.box(162, -10, 396, FLOOR + 20, C.ink); p.line([[176, 0], [176, FLOOR]], '#3a312b', 6); p.line([[544, 0], [544, FLOOR]], '#3a312b', 6);
      for (let i = 0; i < 4; i++) for (const x of [176, 544]) p.circle(x, 80 + i * 160, 9, pick([C.yellow, C.red, C.paper, C.blue], i));
      p.circle(92, 56, 36, C.paper, C.ink, 6); p.text(String(f + 1), 92, 42, 28, C.ink, { align: 'center' });
    });
  }
}

function lobby(p, k) {
  p.bg(C.red); p.dots(0, 0, 720, 900, 38, '#d5264b', (_u, v) => 0.9 - v);
  const open = smooth((k.partBars - 2.6) * 1.3), tick = k.partBars;
  p.text('SLOW', 360, 96, 104, C.yellow, { align: 'center', weight: 2.7, each: (i) => ({ dy: 14 * Math.sin(k.beats * Math.PI / 2 - i * 0.7) }) });
  p.text('ELEVATOR', 360, 240, 74, C.paper, { align: 'center', weight: 2.7, each: (i) => ({ dy: 10 * Math.sin(k.beats * Math.PI / 2 - i * 0.5) }) });
  p.path('M210 520A150 150 0 0 1 510 520Z', C.paper, C.ink, 9);
  for (let i = 0; i < 7; i++) { const a = Math.PI + (i + 0.5) * Math.PI / 7; p.circle(360 + Math.cos(a) * 118, 512 + Math.sin(a) * 118, 7, C.ink); }
  p.at(360, 516, () => p.line([[0, 0], [0, -96]], C.red, 11), { turn: -1.3 + clamp(tick / 2.6) * 2.6 + Math.sin(k.beats * Math.PI) * 0.03 }); p.circle(360, 516, 17, C.ink);
  p.box(130, 560, 460, 610, C.ink, null, 0, 12);
  p.clip((c) => c.rect(154, 584, 412, 562), () => {
    p.box(154, 584, 412, 562, C.yellow); p.dots(154, 584, 412, 400, 30, C.red, (_u, v) => 0.7 - v); passenger(p, 360, 984, k, 1.12);
    for (const s of [-1, 1]) { const x = s < 0 ? 154 - open * 206 : 360 + open * 206; p.box(x, 584, 206, 562, C.blue, C.ink, 8); p.box(x + 34, 624, 138, 482, null, C.ink, 6, 10); }
  });
  p.box(-10, 1146, 740, 150, C.ink); for (let i = 0; i < 9; i++) p.box(i * 90 - 40, 1176, 60, 120, i % 2 ? C.paper : C.yellow);
  const lit = k.partBars > 1; p.circle(650, 830, 30, lit ? C.yellow : C.paper, C.ink, 8); p.poly([[650, 814], [665, 840], [635, 840]], C.ink);
}

function sky(p, k, high) {
  const deep = high > 0; p.bg(deep ? C.ink : C.blue);
  for (let i = 0; i < 70; i++) { const y = (hash(i + 7) * 1400 + k.t * (deep ? 34 : 20) * (1 + hash(i))) % 1400 - 60, r = 2 + 4 * hash(i + 3) * (0.6 + 0.4 * Math.sin(k.beats * Math.PI / 2 + i)); if (i % 9 === 0) p.star(hash(i) * 720, y, 4, r * 5, r * 1.3, 0, C.yellow); else p.circle(hash(i) * 720, y, r, C.paper); }
  if (k.since('lead') < 1.4) p.circle(360, 700, 260 + k.since('lead') * 420, null, deep ? C.blue : C.paper, 12 * (1 - k.since('lead') / 1.4));
  const moon = deep ? 700 - high * 80 : 330; p.circle(deep ? 360 : 520, moon - 40, deep ? 330 : 190, C.yellow);
  p.clip((c) => c.arc(deep ? 360 : 520, moon - 40, deep ? 330 : 190, 0, TAU), () => { p.dots(100, moon - 380, 620, 700, 28, '#f0a818', (u) => u * 0.9 - 0.25); for (const [x, y, r] of [[-120, -150, 44], [90, 120, 60], [170, -110, 30], [-60, 190, 26]]) p.circle((deep ? 360 : 520) + x * (deep ? 1 : 0.6), moon - 40 + y * (deep ? 1 : 0.6), r, null, C.ink, 6); });
  if (!deep) for (let i = 0; i < 7; i++) { const y = (hash(i + 20) * 1500 + k.t * 95) % 1600 - 150, x = hash(i + 60) * 720, col = pick([C.paper, C.pink, C.paper], i); p.at(x, y, () => { p.path('M-130 40Q-150 -10 -92 -18Q-80 -78 -20 -62Q26 -104 68 -50Q136 -52 130 6Q148 40 110 40Z', col, C.ink, 8); }, { scale: 0.75 + hash(i) * 0.6 }); }
  else for (let i = 0; i < 4; i++) { const a = k.t * 0.25 + i * TAU / 4; p.circle(360 + Math.cos(a) * 330, 640 + Math.sin(a) * 520, 26 + i * 6, pick([C.red, C.blue, C.pink, C.paper], i), C.ink, 6); p.oval(360 + Math.cos(a) * 330, 640 + Math.sin(a) * 520, 52 + i * 8, 12, null, C.paper, 6, 0.4); }
}

function buttons(p, k) {
  p.bg(C.yellow); p.box(70, 90, 580, 1100, C.paper, C.ink, 12, 40);
  const on = Math.floor(k.beats * 2);
  for (let r = 0; r < 5; r++) for (let c = 0; c < 3; c++) { const n = 13 - r * 3 + c, lit = (on * 7) % 15 === r * 3 + c || (on * 7 + 7) % 15 === r * 3 + c; p.circle(200 + c * 160, 330 + r * 178, 64, lit ? C.red : C.pink, C.ink, 9); p.text(String(n), 200 + c * 160, 304 + r * 178, 50, lit ? C.paper : C.ink, { align: 'center', weight: 2.4 }); }
  p.box(150, 136, 420, 92, C.ink, null, 0, 14); p.text('UP', 360, 158, 48, C.yellow, { align: 'center', weight: 2.4, gap: 0.5 }); p.poly([[470, 206], [490, 160], [510, 206]], C.red);
}

export function draw(p, k) {
  const sway = Math.sin(k.beats * Math.PI / 4) * 0.02;
  if (k.part === 'intro') lobby(p, k);
  else if (k.part === 'verse') { const f = climb(k.partBars); building(p, k, f); lift(p, k, 640, C.yellow); }
  else if (k.part === 'break') buttons(p, k);
  else if (k.nth === 0 && k.partBars < 4) { building(p, k, 4 + climb(k.partBars)); lift(p, k, 640, C.yellow); }
  else if (k.nth === 0) { sky(p, k, 0); lift(p, k, 690 + Math.sin(k.beats * Math.PI / 4) * 16, C.red, sway); }
  else { sky(p, k, k.partBars + 0.01); const gone = ease((k.partBars - 5.4) / 1.6); lift(p, k, 700 - gone * 60 + Math.sin(k.beats * Math.PI / 4) * 18, pick([C.yellow, C.red], k.partBars / 2), sway * 1.6); }
}
