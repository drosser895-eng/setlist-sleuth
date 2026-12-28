/** The drawing kit every video shares: colours, timing helpers, poster shapes and a home-made alphabet. */
export const C = { yellow: '#FFD21F', ink: '#17120F', red: '#F23557', blue: '#2F4BFF', paper: '#FFFDF4', pink: '#FFB3C1' };
export const TAU = Math.PI * 2;

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const lerp = (a, b, x) => a + (b - a) * x;
export const ease = (x) => 1 - (1 - clamp(x)) ** 3;
export const smooth = (x) => { x = clamp(x); return x * x * (3 - 2 * x); };
/** Overshoots a little, then settles. */
export const spring = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : 1 - Math.cos(x * 9) * Math.exp(-5.5 * x));
/** The same "random" number every time for the same i. */
export const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
export const pick = (list, i) => list[((Math.floor(i) % list.length) + list.length) % list.length];

/** Where we are in the song. */
export class Clock {
  constructor(cues) { this.cues = cues; }
  set(t) {
    const { beat, sections } = this.cues;
    this.t = t; this.beats = t / beat; this.bar = Math.floor(this.beats / 4); this.inBar = (this.beats / 4) % 1; this.inBeat = this.beats % 1;
    this.index = Math.max(0, sections.findLastIndex((s) => s.t <= t + 1e-4));
    this.section = sections[this.index];
    this.part = this.section.name;
    this.partTime = t - this.section.t; this.partBars = this.partTime / beat / 4;
    this.partDone = clamp(this.partBars / this.section.bars);
    this.nth = sections.slice(0, this.index).filter((s) => s.name === this.part).length;
  }
  last(name) { const list = this.cues[name]; let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if ((list[m][0] ?? list[m]) <= this.t + 0.001) lo = m + 1; else hi = m; } return lo - 1; }
  /** 1 at the moment of a hit, fading to 0. */
  pulse(name, fade = 0.18) { const i = this.last(name); if (i < 0) return 0; const h = this.cues[name][i]; return (h[1] ?? 1) * Math.exp(-(this.t - (h[0] ?? h)) / fade); }
  since(name) { const i = this.last(name); return i < 0 ? 99 : this.t - (this.cues[name][i][0] ?? this.cues[name][i]); }
  /** A bounce on every beat: 1 on the beat, 0 between. */
  bounce(k = 3) { return (1 - this.inBeat) ** k; }
}

const LETTERS = {
  A: [6, 'M0 10V3A3 3 0 0 1 6 3V10M0 6.6H6'], B: [5.8, 'M0 0H3.2A2.4 2.4 0 0 1 3.2 4.8H0M3.2 4.8A2.6 2.6 0 0 1 3.2 10H0V0'], C: [6, 'M6 2.8A3 3 0 0 0 0 3V7A3 3 0 0 0 6 7.2'],
  D: [6, 'M0 0H2.5A3.5 3.5 0 0 1 6 3.5V6.5A3.5 3.5 0 0 1 2.5 10H0Z'], E: [5.2, 'M5.2 0H0V10H5.2M0 5H4.5'], F: [5.2, 'M5.2 0H0V10M0 5H4.5'], G: [6, 'M6 2.8A3 3 0 0 0 0 3V7A3 3 0 0 0 6 7V5.4H3.6'],
  H: [6, 'M0 0V10M6 0V10M0 5H6'], I: [0, 'M0 0V10'], J: [5, 'M5 0V7A2.5 3 0 0 1 0 7'], K: [6, 'M0 0V10M5.8 0L0 5.8M2.2 4L6 10'], L: [4.8, 'M0 0V10H4.8'], M: [7.6, 'M0 10V0L3.8 5.6L7.6 0V10'],
  N: [6, 'M0 10V0L6 10V0'], O: [6, 'M3 0A3 3 0 0 1 6 3V7A3 3 0 0 1 0 7V3A3 3 0 0 1 3 0Z'], P: [5.9, 'M0 10V0H3A2.9 2.9 0 0 1 3 5.8H0'], R: [6, 'M0 10V0H3A2.9 2.9 0 0 1 3 5.8H0M3 5.8L6 10'],
  S: [6, 'M5.8 2.4A2.9 2.5 0 0 0 .1 2.6C.1 5.4 5.9 4.4 5.9 7.3A2.9 2.7 0 0 1 0 7.6'], T: [6.4, 'M0 0H6.4M3.2 0V10'], U: [6, 'M0 0V7A3 3 0 0 0 6 7V0'], V: [6.4, 'M0 0L3.2 10L6.4 0'],
  W: [9, 'M0 0L2.2 10L4.5 2.6L6.8 10L9 0'], X: [6, 'M0 0L6 10M6 0L0 10'], Y: [6.4, 'M0 0L3.2 5.2L6.4 0M3.2 5.2V10'], Z: [6, 'M0 0H6L0 10H6'],
  0: [6, 'M3 0A3 3 0 0 1 6 3V7A3 3 0 0 1 0 7V3A3 3 0 0 1 3 0Z'], 1: [2.4, 'M0 1.8L2.4 0V10'], 2: [6, 'M0 2.8A3 2.8 0 0 1 6 2.9C6 5.6 0 7 0 10H6'], 3: [5.8, 'M.2 0H5.4L2.7 4A3 3 0 1 1 0 7.8'],
  4: [6, 'M4.6 10V0L0 7H6.2'], 5: [6, 'M5.4 0H.6V4.2H3A2.9 2.9 0 0 1 3 10H0'], 6: [6, 'M4.6 0L.6 5.4A3 3 0 1 0 3 4.1'], 7: [6, 'M0 0H6L2 10'], 8: [6, 'M3 0A2.4 2.4 0 0 1 3 4.8A2.4 2.4 0 0 1 3 0M3 4.8A2.6 2.6 0 0 1 3 10A2.6 2.6 0 0 1 3 4.8'], 9: [6, 'M1.4 10L5.4 4.6A3 3 0 1 0 3 5.9'],
  '!': [0, 'M0 0V6.4M0 10V10'], '.': [0, 'M0 10V10'], '-': [3.4, 'M0 5H3.4'], ' ': [2.6, ''],
};
for (const k in LETTERS) LETTERS[k][1] = new Path2D(LETTERS[k][1]);

export class Pen {
  constructor(ctx, W, H) { Object.assign(this, { ctx, W, H }); ctx.lineJoin = 'round'; ctx.lineCap = 'round'; }
  /** Runs fn with the paper moved, turned and scaled, then puts it back. */
  at(x, y, fn, { turn = 0, scale = 1, sx = scale, sy = scale } = {}) { const c = this.ctx; c.save(); c.translate(x, y); if (turn) c.rotate(turn); if (sx !== 1 || sy !== 1) c.scale(sx, sy); fn(); c.restore(); }
  clip(path, fn) { const c = this.ctx; c.save(); c.beginPath(); path(c); c.clip(); fn(); c.restore(); }
  bg(color) { this.ctx.fillStyle = color; this.ctx.fillRect(-20, -20, this.W + 40, this.H + 40); }
  paint(fill, line, width = 6) { const c = this.ctx; if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = width; c.stroke(); } }
  circle(x, y, r, fill, line, width) { this.ctx.beginPath(); this.ctx.arc(x, y, Math.max(0, r), 0, TAU); this.paint(fill, line, width); }
  oval(x, y, rx, ry, fill, line, width, turn = 0) { this.ctx.beginPath(); this.ctx.ellipse(x, y, Math.max(0, rx), Math.max(0, ry), turn, 0, TAU); this.paint(fill, line, width); }
  box(x, y, w, h, fill, line, width, r = 0) { this.ctx.beginPath(); if (r) this.ctx.roundRect(x, y, w, h, r); else this.ctx.rect(x, y, w, h); this.paint(fill, line, width); }
  poly(points, fill, line, width) { const c = this.ctx; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); this.paint(fill, line, width); }
  path(d, fill, line, width) { const p = typeof d === 'string' ? new Path2D(d) : d, c = this.ctx; if (fill) { c.fillStyle = fill; c.fill(p); } if (line) { c.strokeStyle = line; c.lineWidth = width ?? 6; c.stroke(p); } }
  line(points, color, width = 6) { const c = this.ctx; c.beginPath(); points.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.strokeStyle = color; c.lineWidth = width; c.stroke(); }
  arc(x, y, r, from, to, color, width) { const c = this.ctx; c.beginPath(); c.arc(x, y, Math.max(0, r), from, to); c.strokeStyle = color; c.lineWidth = width; c.stroke(); }
  star(x, y, points, outer, inner, turn, fill, line, width) { this.poly(Array.from({ length: points * 2 }, (_, i) => { const r = i % 2 ? inner : outer, a = turn + (i * Math.PI) / points; return [x + Math.cos(a) * r, y + Math.sin(a) * r]; }), fill, line, width); }
  /** Sunbeams from a point. */
  rays(x, y, count, turn, color, reach = 1600, inner = 0) {
    const c = this.ctx; c.beginPath();
    for (let i = 0; i < count; i++) { const a = turn + (i * TAU) / count, b = a + Math.PI / count; c.moveTo(x + Math.cos(a) * inner, y + Math.sin(a) * inner); c.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach); c.lineTo(x + Math.cos(b) * reach, y + Math.sin(b) * reach); c.lineTo(x + Math.cos(b) * inner, y + Math.sin(b) * inner); }
    c.fillStyle = color; c.fill();
  }
  /** Printed dots; size(u, v) from 0 to 1 says how big each dot is across the area. */
  dots(x, y, w, h, step, color, size) {
    const c = this.ctx; c.beginPath();
    for (let j = 0, row = 0; j <= h; j += step * 0.5, row++) for (let i = row % 2 ? step / 2 : 0; i <= w; i += step) {
      const r = clamp(size(i / w, j / h)) * step * 0.62;
      if (r > 0.6) { c.moveTo(x + i + r, y + j); c.arc(x + i, y + j, r, 0, TAU); }
    }
    c.fillStyle = color; c.fill();
  }
  measure(text, size, gap = 0.32) { return [...text].reduce((w, ch) => w + (LETTERS[ch][0] / 10 + gap) * size, -gap * size); }
  /** Letters `size` tall. each(i) may return { dx, dy, scale, turn, color, hide } to move one letter. */
  text(text, x, y, size, color, { weight = 2.1, align = 'left', outline, gap = 0.32, each } = {}) {
    const c = this.ctx, k = size / 10; let at = x - this.measure(text, size, gap) * { left: 0, center: 0.5, right: 1 }[align];
    [...text].forEach((ch, i) => {
      const [w, path] = LETTERS[ch], m = each?.(i) ?? {};
      if (!m.hide && ch !== ' ') {
        c.save(); c.translate(at + (w * k) / 2 + (m.dx ?? 0), y + size / 2 + (m.dy ?? 0)); c.rotate(m.turn ?? 0); c.scale(k * (m.scale ?? 1), k * (m.scale ?? 1)); c.translate(-w / 2, -5);
        if (outline) { c.strokeStyle = outline; c.lineWidth = weight + 1.5; c.stroke(path); }
        c.strokeStyle = m.color ?? color; c.lineWidth = weight; c.stroke(path); c.restore();
      }
      at += (w / 10 + gap) * size;
    });
  }
  eye(x, y, r, lookX, lookY, open = 1, iris = C.blue) {
    const c = this.ctx, h = r * 1.05 * open;
    if (open < 0.08) { this.line([[x - r * 1.6, y], [x + r * 1.6, y]], C.ink, r * 0.16); return; }
    const lid = () => { c.moveTo(x - r * 1.7, y); c.quadraticCurveTo(x, y - h * 2, x + r * 1.7, y); c.quadraticCurveTo(x, y + h * 2, x - r * 1.7, y); };
    c.beginPath(); lid(); this.paint(C.paper);
    this.clip(lid, () => { this.circle(x + lookX * r * 0.7, y + lookY * r * 0.4, r * 0.78, iris); this.circle(x + lookX * r * 0.8, y + lookY * r * 0.45, r * 0.4, C.ink); this.circle(x + lookX * r * 0.8 + r * 0.16, y + lookY * r * 0.45 - r * 0.18, r * 0.12, C.paper); });
    c.beginPath(); lid(); this.paint(null, C.ink, r * 0.16);
  }
  /** The honest little label every demo video carries. */
  demo() { const s = 20, w = this.measure('DEMO', s) + 28; this.box(this.W - w - 24, 24, w, 40, C.ink, null, 0, 20); this.text('DEMO', this.W - w - 10, 34, s, C.paper, { weight: 2 }); }
}
