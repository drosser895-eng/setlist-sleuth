/** Doorbell Disco: ring once and every door in the building has a party behind it. */
import { C, TAU, clamp, ease, hash, pick, smooth } from './kit.js';

const COLORS = [C.red, C.blue, C.yellow, C.pink, C.paper];

function ball(p, x, y, r, turn) {
  p.circle(x, y, r, C.paper, C.ink, r * 0.07);
  p.clip((c) => c.arc(x, y, r * 0.965, 0, TAU), () => {
    for (let row = 0; row < 7; row++) {
      const a = -Math.PI / 2 + (row * Math.PI) / 7, b = a + Math.PI / 7, wide = Math.max(Math.cos(a), Math.cos(b)) * r;
      for (let col = 0; col < 8; col++) {
        const u = ((col + turn * 2) % 8 + 8) % 8, x0 = x - Math.cos(u * Math.PI / 8) * wide, x1 = x - Math.cos((u + 1) * Math.PI / 8) * wide;
        p.box(x0, y + Math.sin(a) * r, x1 - x0, (Math.sin(b) - Math.sin(a)) * r, pick([C.pink, C.paper, C.yellow, C.blue, C.paper, C.red], col * 5 + row * 2 + Math.floor(col + turn * 2 - u + 64)));
      }
    }
    for (let row = 1; row < 7; row++) { const yy = y + Math.sin(-Math.PI / 2 + (row * Math.PI) / 7) * r; p.line([[x - r, yy], [x + r, yy]], C.ink, r * 0.03); }
  });
  p.circle(x, y, r, null, C.ink, r * 0.07);
}

/** What's inside: a little room 100 by 200, floor at y 100. */
function room(p, n, k, beat) {
  const back = pick([C.yellow, C.red, C.blue, C.ink, C.pink], n * 3 + 1), hop = Math.abs(Math.sin(beat * Math.PI)), sway = Math.sin(beat * Math.PI);
  p.box(-50, -100, 100, 200, back); p.rays(0, -10, 9, k.t * 0.7 + n, back === C.ink ? C.blue : 'rgba(255,253,244,.35)', 180);
  p.poly([[-50, 100], [-50, 78], [50, 78], [50, 100]], C.ink);
  switch (n % 6) {
    case 0: ball(p, 0, -34 + hop * 5, 32, k.t * 1.3); p.line([[0, -100], [0, -66 + hop * 5]], C.ink, 3); break;
    case 1: p.at(0, 78, () => { p.box(-30, -92, 60, 92, C.ink, null, 0, 6); p.circle(0, -64, 15 + hop * 3, C.paper); p.circle(0, -28, 22 + hop * 4, C.paper); p.circle(0, -28, 10, C.red); }, { sx: 1 + hop * 0.05, sy: 1 - hop * 0.04 }); break;
    case 2: p.at(0, 78, () => { p.poly([[-20, 0], [20, 0], [15, -30], [-15, -30]], C.red, C.ink, 4); for (let i = -2; i <= 2; i++) p.at(0, -30, () => p.oval(0, -36, 8, 34, i % 2 ? C.blue : C.ink), { turn: i * 0.42 + sway * 0.22 }); }); break;
    case 3: p.at(0, 78, () => { p.line([[0, 0], [sway * 5, -58]], C.ink, 6); p.poly([[-26 + sway * 6, -58], [26 + sway * 6, -58], [15 + sway * 10, -104], [-15 + sway * 10, -104]], C.red, C.ink, 4); p.box(-16, -5, 32, 5, C.ink); }); break;
    case 4: p.at(0, 78 - hop * 22, () => { p.path('M-24 0V-58Q-24 -78 -28 -92L-10 -78H10L28 -92Q24 -78 24 -58V0Z', C.paper, C.ink, 4); p.circle(-9, -58, 4, C.ink); p.circle(9, -58, 4, C.ink); p.path('M-6 -46Q0 -40 6 -46', null, C.ink, 3); p.path(`M24 -6Q${48 + sway * 10} -20 ${34 + sway * 14} -54`, null, C.ink, 6); }, { turn: sway * 0.12 }); break;
    default: p.eye(0, -10, 26, sway, 0, clamp(1.6 - Math.exp(-((beat + n) % 4) * 9) * 2, 0.05, 1), C.red);
  }
}

/** A door 100 wide and 200 tall. open goes from 0 to 1. */
function door(p, x, y, size, color, n, k, open, beat = k.beats) {
  p.at(x, y, () => {
    p.box(-60, -110, 120, 212, C.ink, null, 0, 5);
    p.clip((c) => c.rect(-50, -100, 100, 200), () => { if (open > 0.02) room(p, n, k, beat); else p.box(-50, -100, 100, 200, color); });
    const w = 100 * (1 - 0.86 * open), lean = 16 * open, dark = color === C.ink ? C.paper : C.ink;
    p.poly([[-50, -100], [-50 + w, -100 - lean], [-50 + w, 100 + lean], [-50, 100]], color, C.ink, 4);
    const px = (u) => -50 + w * u, py = (u, v) => v * (1 + 0.16 * open * u);
    for (const [a, b] of [[-82, -14], [8, 78]]) p.poly([[px(0.18), py(0.18, a)], [px(0.82), py(0.82, a)], [px(0.82), py(0.82, b)], [px(0.18), py(0.18, b)]], null, dark, 3.4);
    p.circle(px(0.88), 0, 5.5, C.yellow, C.ink, 3);
  }, { scale: size });
}

function porch(p, k) {
  const ring = k.last('lead') < 0 ? k.beats % 8 : 9, knock = k.pulse('kick', 0.09) * (k.partBars < 3.9 ? 1 : 0);
  p.bg(C.red);
  for (let i = 0; i < 9; i++) { const r = ((k.beats / 2 + i) % 9) * 130; p.circle(930, 370, r + 40, null, i % 2 ? C.pink : '#d92549', 26 * clamp(1 - r / 1200)); }
  p.text('DOORBELL', 84, 214, 98, C.paper, { weight: 2.7, each: (i) => ({ dy: -18 * Math.max(0, Math.sin((k.beats - i * 0.12) * TAU / 2)) ** 6 }) });
  p.text('DISCO', 84, 360, 98, C.yellow, { weight: 2.7, each: (i) => ({ dy: 18 * Math.max(0, Math.sin((k.beats - i * 0.12) * TAU / 2)) ** 6 }) });
  p.box(740, 634, 420, 26, C.ink, null, 0, 13);
  door(p, 900 + Math.sin(k.t * 90) * knock * 7, 380, 2.4, C.blue, 0, k, k.partBars > 3 ? ease((k.partBars - 3) * 1.6) : 0);
  const press = Math.exp(-(ring % 1) * 5) * (ring < 2 ? 1 : 0);
  p.box(1096, 330, 84, 128, C.yellow, C.ink, 8, 20); p.circle(1138, 394, 25 - press * 5, press > 0.2 ? C.paper : C.red, C.ink, 7);
  if (ring < 4) for (let i = 0; i < 3; i++) p.arc(1138, 394, 70 + i * 26 + ring * 22, -0.7, 0.7, C.paper, 9 * clamp(1 - ring / 4));
}

function building(p, k, cols = 7, rows = 3) {
  const zoom = 1 + 0.025 * k.pulse('kick', 0.12), four = Math.floor(k.beats / 4);
  p.bg(pick([C.yellow, C.pink, C.blue, C.red], Math.floor(k.partBars / 2)));
  p.at(640, 360, () => {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const n = r * cols + c, wave = k.beats - (c + r) * 0.125, on = (Math.floor(hash(n + four * 31) * 3) + Math.floor(wave / 2)) % 3 === 0;
      const x = (wave / 2) % 1, open = on ? ease(x * 5) * (1 - smooth((x - 0.72) * 4)) : 0;
      door(p, (c - (cols - 1) / 2) * 184, (r - (rows - 1) / 2) * 246, 1.08, pick(COLORS, n * 2 + Math.floor(k.partBars / 2)), n + r, k, open);
    }
  }, { scale: zoom });
}

/**
 * Doors inside doors inside doors. travel is how many we have gone through.
 * Never faster than half a door a beat: quicker than that and the colours flash.
 */
function tunnel(p, k, travel) {
  const step = 2.1, f = travel - Math.floor(travel), first = Math.floor(travel);
  p.bg(pick(COLORS, first));
  p.at(640, 360, () => {
    for (let d = 0; d < 7; d++) {
      const s = step ** (f + 1.35 - d) * 1.55, n = first + d + 1, color = pick(COLORS, n);
      p.box(-60 * s, -106 * s, 120 * s, 212 * s, C.ink, null, 0, 5 * s); p.box(-50 * s, -98 * s, 100 * s, 196 * s, color);
      if (d < 6) p.clip((c) => c.rect(-50 * s, -98 * s, 100 * s, 196 * s), () => p.rays(0, 0, 12, k.t * (n % 2 ? 0.6 : -0.6), pick([C.pink, C.yellow, C.red, C.paper, C.blue], n), 240 * s));
      const w = 34 * s;                                  // both halves of the door, folded back
      p.poly([[-50 * s, -98 * s], [-50 * s - w, -118 * s], [-50 * s - w, 118 * s], [-50 * s, 98 * s]], color, C.ink, 4 * s); p.poly([[50 * s, -98 * s], [50 * s + w, -118 * s], [50 * s + w, 118 * s], [50 * s, 98 * s]], color, C.ink, 4 * s);
      p.circle(-50 * s - w * 0.75, 0, 5 * s, C.yellow, C.ink, 2.5 * s); p.circle(50 * s + w * 0.75, 0, 5 * s, C.yellow, C.ink, 2.5 * s);
    }
  });
  const r = 92 + 16 * k.pulse('kick', 0.14);
  if (k.part === 'hook') ball(p, 640, 360, r, k.t * 1.6);
}

function peephole(p, k) {
  p.bg(C.ink); const r = 300 + 8 * k.pulse('chords', 0.4), look = Math.sin(k.beats * Math.PI / 4), blink = k.beats % 8;
  p.circle(640, 360, r + 52, C.yellow, C.paper, 10); p.circle(640, 360, r, pick([C.pink, C.blue, C.red, C.yellow], k.partBars));
  p.clip((c) => c.arc(640, 360, r, 0, TAU), () => {
    p.rays(640, 360, 16, k.t * 0.4, pick([C.red, C.yellow, C.pink, C.blue], k.partBars), 400);
    p.eye(640, 360, 150, look, Math.cos(k.beats * 0.4) * 0.6, blink > 7.5 ? Math.abs(1 - (blink - 7.5) * 4) : 1, C.blue);
  });
  p.circle(640, 360, r, null, C.ink, 14);
  for (let i = 0; i < 8; i++) { const a = i * TAU / 8; p.at(640 + Math.cos(a) * (r + 26), 360 + Math.sin(a) * (r + 26), () => p.line([[-7, 0], [7, 0]], C.ink, 6), { turn: a + 0.6 }); }
}

export function draw(p, k) {
  if (k.t > k.cues.end) { p.bg(C.red); door(p, 640, 370, 2.7, C.blue, 4, k, 1 - ease((k.t - k.cues.end) / 0.9)); return; }
  if (k.part === 'intro') porch(p, k);
  else if (k.part === 'verse') building(p, k);
  else if (k.part === 'build') { const b = k.partBars * 4; tunnel(p, k, 0.12 * b + 0.011 * b * b); }
  else if (k.part === 'break') peephole(p, k);
  else if (k.partBars % 8 < 4) tunnel(p, k, k.beats / 2);
  else building(p, k, 9, 4);
}
