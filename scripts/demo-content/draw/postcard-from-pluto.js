/** Postcard from Pluto: a tiny planet, a letter with wings, and a very long way home. */
import { C, TAU, clamp, ease, hash, lerp, pick, smooth, spring } from './kit.js';

function stars(p, k, speed, color = C.paper, count = 90) {
  for (let i = 0; i < count; i++) { const depth = 0.3 + hash(i + 2), x = ((hash(i) * 1400 - k.t * speed * depth) % 1400 + 1400) % 1400 - 60, y = hash(i + 31) * 740, r = 1.5 + 3 * hash(i + 77); if (speed > 300) p.line([[x, y], [x + speed * 0.07 * depth, y]], color, r * 1.6); else if (i % 11 === 0) p.star(x, y, 4, r * 6, r * 1.6, 0, C.yellow); else p.circle(x, y, r * (0.75 + 0.25 * Math.sin(k.beats * Math.PI + i)), color); }
}
function planet(p, x, y, r, kind, turn = 0) {
  const [a, b] = pick([[C.red, C.yellow], [C.pink, C.red], [C.yellow, C.red], [C.blue, C.pink], [C.paper, C.blue]], kind);
  p.at(x, y, () => {
    if (kind % 2) p.path(`M${-r * 1.75} 0A${r * 1.75} ${r * 0.42} 0 0 1 ${r * 1.75} 0`, null, C.paper, r * 0.17);
    p.circle(0, 0, r, a, C.ink, Math.max(3, r * 0.06));
    p.clip((c) => c.arc(0, 0, r * 0.97, 0, TAU), () => { if (kind % 3 === 0) for (let i = -3; i < 4; i++) p.oval(0, i * r * 0.3, r * 1.2, r * 0.07, b); else if (kind % 3 === 1) p.dots(-r, -r, r * 2, r * 2, r * 0.22, b, (u, v) => (u + v) * 0.7 - 0.35); else for (const [cx, cy, cr] of [[-0.3, -0.35, 0.22], [0.4, 0.1, 0.3], [-0.2, 0.5, 0.17]]) p.circle(cx * r, cy * r, cr * r, b); });
    if (kind % 2) p.path(`M${-r * 1.75} 0A${r * 1.75} ${r * 0.42} 0 0 0 ${r * 1.75} 0`, null, C.paper, r * 0.17);
  }, { turn: -0.35 + turn });
}
function letter(p, x, y, size, turn, k) {
  const flap = Math.sin(k.beats * Math.PI * 2);
  p.at(x, y, () => {
    for (const s of [-1, 1]) p.at(s * 58, -10, () => p.path('M0 0Q34 -70 116 -64Q92 -44 98 -34Q72 -26 74 -12Q44 -8 0 18Z', C.pink, C.ink, 6), { turn: -flap * 0.42 * s, sx: s });
    p.box(-72, -46, 144, 94, C.paper, C.ink, 7, 6); p.path('M-70 -42L0 14L70 -42', null, C.ink, 7); p.path('M0 30C-34 6 -22 -18 0 -2C22 -18 34 6 0 30Z', C.red, C.ink, 5);
  }, { turn, scale: size });
}

/** The little world: houses, trees and one mailbox standing round a turning ball. */
function world(p, k, x, y, r, spin, line = C.ink) {
  const bop = k.pulse('kick', 0.16);
  p.at(x, y, () => {
    const things = 14;
    for (let i = 0; i < things; i++) p.at(0, 0, () => p.at(0, -r + 5, () => {
      const wall = pick([C.red, C.yellow, C.pink, C.paper], i * 3), s = 1 + 0.16 * bop * (i % 2 ? 1 : -0.6);
      p.at(0, 0, () => {
        if (i % 7 === 0) { p.line([[0, 0], [0, -52]], line, 9); p.path('M-34 -52V-84Q-34 -104 -12 -104H34V-52Z', C.red, line, 7); p.line([[34, -84], [34, -122], [52, -114]], C.yellow, 8); }
        else if (i % 3 === 0) { p.line([[0, 0], [0, -46]], line, 9); p.circle(0, -74, 36, C.yellow, line, 7); p.dots(-22, -94, 42, 40, 10, C.red, (u) => u - 0.15); }
        else if (i % 3 === 1) { const h = 58 + hash(i) * 52; p.box(-29, -h, 58, h + 4, wall, C.ink, 7); p.poly([[-40, -h], [0, -h - 42], [40, -h]], i % 2 ? C.red : C.blue, line, 7); p.box(-14, -h + 16, 28, 24, C.ink, null, 0, 4); p.box(-10, -h + 20, 20, 16, (Math.floor(k.beats) + i) % 3 ? C.yellow : C.paper); }
        else { p.box(-46, -30, 92, 34, wall, C.ink, 7, 16); for (let w = 0; w < 3; w++) p.circle(-26 + w * 26, -14, 7, C.ink); p.line([[20, -30], [30, -58]], line, 8); }
      }, { sy: s });
    }), { turn: i * TAU / things + spin });
    p.circle(0, 0, r, C.blue, line, 9);
    p.clip((c) => c.arc(0, 0, r - 4, 0, TAU), () => { p.dots(-r, -r, r * 2, r * 2, 34, C.pink, (u, v) => (u * 0.6 + v) * 0.85 - 0.45); for (let i = 0; i < 7; i++) { const a = i * 2.4 + spin; p.circle(Math.cos(a) * r * (0.35 + 0.09 * i), Math.sin(a) * r * (0.35 + 0.09 * i), r * (0.06 + 0.05 * hash(i)), null, C.ink, 7); } });
  });
}

/** The picture side of a card with stamp and postmark. */
function card(p, x, y, scale, turn, picture) {
  p.at(x, y, () => {
    p.box(-470, -290, 940, 580, C.paper, C.ink, 9, 10);
    p.clip((c) => c.rect(-438, -258, 876, 516), picture);
    p.box(-438, -258, 876, 516, null, C.ink, 7);
    p.at(356, -178, () => { p.box(-62, -74, 124, 148, C.paper, C.ink, 6); p.box(-48, -60, 96, 120, C.yellow); planet(p, 0, 0, 28, 1); }, { turn: 0.08 });
    for (let i = 0; i < 4; i++) { const pts = []; for (let w = 0; w < 14; w++) pts.push([130 + w * 14, -214 + i * 20 + Math.sin(w * 0.9) * 6]); p.line(pts, C.ink, 5); }
  }, { scale, turn });
}

function intro(p, k) {
  p.bg(C.red); p.dots(0, 0, p.W, p.H, 40, '#d5264b', (u, v) => 0.3 + 0.5 * Math.sin(u * 4 + v * 5 + k.t));
  const come = spring(k.partBars * 1.1), into = smooth((k.partBars - 3) * 1.05), size = lerp(0.94, 1.62, into);
  card(p, 640, lerp(1100, 360, come), size, lerp(-0.06, 0, into), () => {
    p.box(-440, -260, 880, 520, C.ink); for (let i = 0; i < 50; i++) p.circle(hash(i) * 880 - 440, hash(i + 9) * 520 - 260, 1.5 + 3 * hash(i + 4), C.paper);
    world(p, k, 0, 452, 330, k.t * 0.12, C.paper);
    const word = (text, y, size2, color, from) => p.text(text, -400, y, size2, color, { weight: 2.7, each: (i) => { const x = k.beats - from - i * 0.25; return { hide: x < 0, dy: (1 - spring(x)) * 60 }; } });
    if (into < 0.6) { word('POSTCARD', -226, 72, C.yellow, 2); word('FROM', -118, 42, C.paper, 5); word('PLUTO', -46, 72, C.pink, 6.5); }
  });
}
function home(p, k) {
  const skies = [C.ink, C.red, C.yellow, C.ink], n = Math.floor(k.partBars / 2); p.bg(pick(skies, n)); if (pick(skies, n) === C.yellow) p.rays(640, 700, 20, k.t * 0.1, '#ffc200'); else stars(p, k, 24, pick(skies, n) === C.red ? C.pink : C.paper);
  planet(p, 230 + k.partBars * 26, 170, 60, 2); planet(p, 1040 + k.partBars * 10, 230, 84, 1);
  world(p, k, 640, 790, 440, -k.beats * Math.PI / 28, pick(skies, n) === C.ink ? C.paper : C.ink);
  if (k.partBars > 6) { const x = ease((k.partBars - 6) / 2); letter(p, 640 + x * 130, lerp(300, 210, x) + Math.sin(k.beats * Math.PI) * 9, 0.4 + x * 0.6, -0.1, k); }
}
function launch(p, k) {
  p.bg(C.blue); const x = k.partDone; stars(p, k, 60 + 900 * x * x, C.paper, 100);
  p.rays(640, 1000, 18, k.t * 0.2, '#2039dd'); world(p, k, 640 - x * 500, 1130 + x * 420, 540, -k.beats * Math.PI / 20);
  for (let i = 0; i < 5; i++) p.circle(640 - 90 - i * 60 + Math.sin(k.t * 9 + i) * 6, 330 + i * 34 * (1 - x) + 14, (22 - i * 3) * (0.5 + x), i % 2 ? C.yellow : C.paper, C.ink, 5);
  letter(p, 640, 330 + Math.sin(k.beats * Math.PI) * 14, 1 + x * 0.7, -0.35 + x * 0.3, k);
}
/** Every note of the tune pops a planet at its own height. */
function journey(p, k) {
  const last = k.nth === 1, n = Math.floor(k.partBars / 2); p.bg(last ? pick([C.red, C.blue], n) : C.ink); stars(p, k, 420, last ? C.pink : C.paper, 80);
  const height = (m) => 640 - (m - 68) * 27, now = k.last('lead');
  for (let i = 0; i < 6; i++) { const y = 110 + i * 100; p.line(Array.from({ length: 24 }, (_, j) => [j * 58 - 20, y + Math.sin(j * 0.5 + k.beats * 0.8 + i) * 12]), last ? 'rgba(255,253,244,.22)' : '#3a312b', 5); }
  const lead = k.cues.lead; let at = [420, height(lead[Math.max(0, now)][2])];
  for (let i = Math.max(0, now - 9); i < Math.min(lead.length, now + 10); i++) {
    const [t, , m] = lead[i], x = 420 + (t - k.t) * 330; if (x < -120 || x > 1420) continue;
    const hit = k.t >= t ? spring((k.t - t) * 2.2) : 0; planet(p, x, height(m), 30 + 26 * hit, i % 5, k.t >= t ? k.t * 0.6 : 0);
    if (k.t >= t && k.t - t < 0.5) p.circle(x, height(m), 60 + (k.t - t) * 260, null, C.yellow, 12 * (1 - (k.t - t) * 2));
  }
  const next = lead[now + 1]; if (now >= 0 && next && next[0] - lead[now][0] < 1.6) at[1] = lerp(height(lead[now][2]), height(next[2]), smooth((k.t - lead[now][0]) / (next[0] - lead[now][0])));
  for (let i = 1; i < 9; i++) p.circle(at[0] - 50 - i * 42, at[1] - 90 + Math.sin(k.t * 8 - i) * (6 + i * 2), 17 - i * 1.7, pick([C.yellow, C.pink, C.paper], i));
  letter(p, at[0], at[1] - 128 - 14 * k.bounce(), 1.12, -0.12 + 0.1 * Math.sin(k.beats * Math.PI / 2), k);
}
function faraway(p, k) {
  p.bg(C.blue); stars(p, k, 12, C.paper, 120); const x = k.partDone;
  const r = 46 + 60 * x * x; p.circle(960, 250, r * 2.4, null, 'rgba(255,253,244,.35)', 5); p.circle(960, 250, r * 1.7, null, 'rgba(255,253,244,.6)', 5);
  p.circle(960, 250, r, C.paper, C.ink, 7); p.clip((c) => c.arc(960, 250, r - 3, 0, TAU), () => { for (const [a, b, c] of [[-0.4, -0.3, 0.5], [0.5, 0.35, 0.42], [-0.3, 0.75, 0.3]]) p.circle(960 + a * r, 250 + b * r, c * r, C.yellow, C.ink, 5); });
  letter(p, 380 + x * 170, 470 - x * 50 + Math.sin(k.beats * Math.PI / 2) * 22, 1.25, -0.16 + Math.sin(k.beats * Math.PI / 4) * 0.1, k);
  for (let i = 0; i < 9; i++) p.circle(640 + i * 26 + x * 80, 392 - i * 14, 5, C.paper);
}
function arrive(p, k) {
  const back = smooth((k.partBars - 2) / 1.6), size = lerp(1.62, 0.94, back); p.bg(C.yellow); p.rays(640, 360, 22, k.t * 0.12, '#ffc200');
  card(p, 640, 360, size, -0.05 * back, () => {
    p.box(-440, -260, 880, 520, C.pink); p.circle(-240, -90, 74, C.yellow, C.ink, 7); p.path('M-440 150Q-200 60 60 140T440 110V300H-440Z', C.blue, C.ink, 7);
    const open = k.partBars < 1.2, bump = Math.exp(-Math.max(0, k.partBars - 1.2) * 6) * (open ? 0 : 1);
    p.at(130, 170, () => { p.box(-13, -120, 26, 150, C.ink); p.path('M-105 -118V-190Q-105 -250 -45 -250H105V-118Z', C.red, C.ink, 9); p.path('M-105 -118V-190Q-105 -250 -52 -250Q0 -250 0 -190V-118Z', open ? C.ink : C.paper, C.ink, 9); p.line([[70, -190], [70, -290], [118, -270]], C.ink, 12); if (!open) p.path('M-52 -166C-82 -188 -70 -210 -52 -196C-34 -210 -22 -188 -52 -166Z', C.red, C.ink, 5); }, { sx: 1 + bump * 0.14, sy: 1 - bump * 0.1 });
    if (open) { const x = smooth(k.partBars / 1.2); letter(p, lerp(-420, 78, x), lerp(-190, -14, x) - Math.sin(x * Math.PI) * 40, lerp(0.95, 0.35, x), 0.1, k); }
  });
}

export function draw(p, k) {
  if (k.part === 'intro') intro(p, k);
  else if (k.part === 'verse') home(p, k);
  else if (k.part === 'build') launch(p, k);
  else if (k.part === 'hook') journey(p, k);
  else if (k.part === 'break') faraway(p, k);
  else arrive(p, k);
}
