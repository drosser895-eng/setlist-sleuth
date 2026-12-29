/**
 * Draws the playfield: three lanes running down from the song's picture, records sliding along them to the line,
 * and everything that answers a tap. Flat cut-paper shapes; nothing here changes the score.
 */
const TRAVEL_MS = 1550;               // from the far end to the line
const FAR = 0.36;                     // how small things are at the far end
const PASSED_MS = 260;
const TOP = 62;                       // px at the top for the button that leaves the game
const GRADES = { perfect: 'Perfect', great: 'Great', good: 'Good', missed: 'Miss' };
const DISPLAY = "700 {}px 'Big Shoulders', 'Roboto Condensed', 'Arial Narrow', Impact, sans-serif";
const font = (px) => DISPLAY.replace('{}', Math.round(px));
const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const whole = new Intl.NumberFormat('en-US');

export class Stage {
  constructor(canvas, { palette, calm = false, ink = '#17120F', bad = '#F23557' }) {
    Object.assign(this, { canvas, palette, calm, ink, bad, c: canvas.getContext('2d', { alpha: false }) });
    this.picture = null; this.reset(); this.resize();
  }

  reset() {
    this.bits = []; this.rings = []; this.words = []; this.lit = [-1e9, -1e9, -1e9]; this.down = [false, false, false];
    this.popAt = -1e9; this.shownScore = 0; this.brokeAt = -1e9; this.heat = 0;
  }

  setPicture(img) { this.picture = img; this.#paintBack(); }

  resize() {
    const { clientWidth: W, clientHeight: H } = this.canvas;
    if (!W || !H) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2, Math.max(1, Math.sqrt(2.2e6 / (W * H))));       // sharp, but never more than the slowest phones can fill
    this.canvas.width = Math.round(W * dpr); this.canvas.height = Math.round(H * dpr);
    const u = clamp(Math.min(W / 380, H / 640), 0.62, 1.5);         // size of words and buttons on this screen
    const lane = Math.min(W * 0.96, 540, H * 0.86) / 3, hitY = H - Math.max(96 * u, H * 0.2), farY = Math.max(150 * u, H * 0.25, TOP + 84 * u);
    Object.assign(this, { W, H, dpr, u, lane, cx: W / 2, hitY, farY, endY: (farY - hitY * FAR) / (1 - FAR), puck: lane * 0.4 });
    this.discs = this.palette.lanes.map((colour) => this.#paintDisc(colour));
    this.greyDisc = this.#paintDisc('#8B8178');
    this.#paintBack();
  }

  laneAt(x) { return clamp(Math.floor((x - (this.cx - this.lane * 1.5)) / this.lane), 0, 2); }

  /* ---------- things painted once ---------- */

  #sheet(w, h) {
    const s = document.createElement('canvas'); s.width = Math.max(1, Math.ceil(w * this.dpr)); s.height = Math.max(1, Math.ceil(h * this.dpr));
    const c = s.getContext('2d'); c.scale(this.dpr, this.dpr); return [s, c];
  }

  /** A record lying on the lane: rim, grooves, label. */
  #paintDisc(colour) {
    const r = this.puck * 1.3, [s, c] = this.#sheet(r * 2.2, r * 1.75), x = r * 1.1, y = r * 0.78, flat = 0.6;
    const oval = (k, fill, dy = 0) => { c.beginPath(); c.ellipse(x, y + dy, r * k, r * k * flat, 0, 0, 7); c.fillStyle = fill; c.fill(); };
    oval(1, this.ink, r * 0.2); oval(1, this.ink); oval(0.9, colour);
    c.strokeStyle = this.ink; c.globalAlpha = 0.28; c.lineWidth = r * 0.035;
    for (const k of [0.76, 0.64, 0.52]) { c.beginPath(); c.ellipse(x, y, r * k, r * k * flat, 0, 0, 7); c.stroke(); }
    c.globalAlpha = 1; oval(0.36, this.ink); oval(0.12, colour);
    c.strokeStyle = '#fff'; c.globalAlpha = 0.75; c.lineWidth = r * 0.07; c.lineCap = 'round';
    c.beginPath(); c.ellipse(x, y, r * 0.78, r * 0.78 * flat, 0, 3.5, 4.4); c.stroke();
    return { s, w: r * 2.2, h: r * 1.75, x, y };
  }

  #edge(i, y) { return this.cx + (i - 1.5) * this.lane * this.#sizeAt(y); }
  #sizeAt(y) { return (y - this.endY) / (this.hitY - this.endY); }
  #laneShape(c, i, top, bottom) {
    c.beginPath(); c.moveTo(this.#edge(i, top), top); c.lineTo(this.#edge(i + 1, top), top);
    c.lineTo(this.#edge(i + 1, bottom), bottom); c.lineTo(this.#edge(i, bottom), bottom); c.closePath();
  }

  #paintBack() {
    if (!this.W) return;
    const { W, H, farY, hitY, palette: p } = this, [s, c] = this.#sheet(W, H);
    const ground = c.createLinearGradient(0, 0, 0, H); ground.addColorStop(0, p.top); ground.addColorStop(1, p.bottom);
    c.fillStyle = ground; c.fillRect(0, 0, W, H);
    if (this.picture) {
      const { naturalWidth: w, naturalHeight: h } = this.picture, k = Math.max(W / w, (farY + 40) / h);
      c.save(); c.beginPath(); c.rect(0, 0, W, farY + 30); c.clip();
      c.drawImage(this.picture, (W - w * k) / 2, (farY + 30 - h * k) / 2, w * k, h * k); c.restore();
      const shade = c.createLinearGradient(0, 0, 0, farY); shade.addColorStop(0, 'rgba(23,18,15,.82)'); shade.addColorStop(1, 'rgba(23,18,15,.38)');
      c.fillStyle = shade; c.fillRect(0, 0, W, farY + 31);
      this.#dots(c, farY + 30, ground);
    }
    for (let i = 0; i < 3; i++) {
      this.#laneShape(c, i, farY, H); c.fillStyle = this.ink; c.globalAlpha = 0.62; c.fill();
      const tint = c.createLinearGradient(0, farY + (hitY - farY) * 0.45, 0, hitY); tint.addColorStop(0, `${p.lanes[i]}00`); tint.addColorStop(1, `${p.lanes[i]}30`);
      c.globalAlpha = 1; c.fillStyle = tint; c.fill();
    }
    c.strokeStyle = p.line;
    for (let i = 0; i <= 3; i++) {
      c.globalAlpha = i % 3 ? 0.28 : 0.7; c.lineWidth = i % 3 ? 1.5 : 3;
      c.beginPath(); c.moveTo(this.#edge(i, farY), farY); c.lineTo(this.#edge(i, H), H); c.stroke();
    }
    c.globalAlpha = 1; this.back = s;
  }

  /** The picture ends in printed dots, like the edge of a poster. */
  #dots(c, y, fill) {
    const step = 11; c.fillStyle = fill;
    for (let k = 0; k < 6; k++) for (let x = (k % 2) * step / 2; x < this.W + step; x += step) { c.beginPath(); c.arc(x, y - k * step * 0.72, step * 0.62 * (1 - k / 6.5), 0, 7); c.fill(); }
  }

  /* ---------- answers to a tap ---------- */

  press(lane, now) { this.lit[lane] = now; }

  hit(lane, { grade, points, early }, now) {
    const x = this.cx + (lane - 1) * this.lane, y = this.hitY, colour = this.palette.lanes[lane], strong = grade === 'perfect';
    this.popAt = now;
    this.words = this.words.filter((w) => w.lane !== lane);
    this.words.push({ lane, x, at: now, text: GRADES[grade], sub: strong ? `+${points}` : early ? 'early' : 'late', colour: strong ? this.palette.glow : this.palette.text });
    if (this.calm) return;
    this.rings.push({ x, y, at: now, colour, strong });
    const n = strong ? 14 : grade === 'great' ? 9 : 5;
    for (let i = 0; i < n; i++) {
      const a = -Math.PI * (0.12 + 0.76 * Math.random()), v = (0.25 + Math.random() * 0.5) * this.lane / 100;
      this.bits.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 1.5, at: now, spin: Math.random() * 6, size: (3 + Math.random() * 6) * this.u, colour: i % 3 ? colour : this.palette.glow });
    }
    if (this.bits.length > 90) this.bits.splice(0, this.bits.length - 90);
  }

  miss(lane, now, broke) {
    this.words = this.words.filter((w) => w.lane !== lane);
    this.words.push({ lane, x: this.cx + (lane - 1) * this.lane, at: now, text: GRADES.missed, colour: this.palette.soft });
    if (broke) this.brokeAt = now;
  }

  /* ---------- every frame ---------- */

  /**
   * pos is the song's position in ms; count is the
   * number to show before the music starts; keys the letters to print on the lanes; hud: false leaves out the score.
   */
  draw(now, { pos, notes, judge, progress = 0, notice, count, hud = true, keys }) {
    const { c, dpr } = this;
    if (!this.back) return;
    c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(this.back, 0, 0); c.setTransform(dpr, 0, 0, dpr, 0, 0);
    const heat = judge ? (judge.multiplier - 1) / 3 : 0; this.heat += (heat - this.heat) * 0.08;
    if (this.heat > 0.02) this.#edges(now);
    if (hud) { this.#pads(now, keys); if (judge.combo >= 5) this.#combo(now, judge); }
    this.#line(now);
    this.#notes(pos, notes);
    this.#effects(now);
    if (!hud) return;
    this.#score(now, judge, progress);
    if (count) this.#count(count);
    if (notice) this.#notice(notice);
  }

  /** The sides of the lanes light up as the multiplier grows. */
  #edges(now) {
    const { c, farY, H, palette } = this, beat = this.calm ? 0 : Math.max(0, 1 - (now - this.popAt) / 260);
    c.fillStyle = palette.glow;
    for (const [i, side] of [[0, -1], [3, 1]]) {
      const wide = (7 + 9 * beat) * this.heat * this.u;
      c.globalAlpha = 0.55 + 0.45 * beat;
      c.beginPath(); c.moveTo(this.#edge(i, farY), farY); c.lineTo(this.#edge(i, H), H); c.lineTo(this.#edge(i, H) + side * wide * 1.6, H); c.lineTo(this.#edge(i, farY) + side * wide * 0.4, farY); c.fill();
    }
    c.globalAlpha = 1;
  }

  /** Where the thumbs go. */
  #pads(now, keys) {
    const { c, hitY, H, cx, lane, puck, palette: p, u } = this, top = hitY + puck * 0.95;
    for (let i = 0; i < 3; i++) {
      const lit = this.down[i] ? 1 : clamp(1 - (now - this.lit[i]) / 160), a = 5 * u, left = (y) => this.#edge(i, y) + a, right = (y) => this.#edge(i + 1, y) - a;
      c.beginPath(); c.moveTo(left(top), top + (i - 1) * 3 * u); c.lineTo(right(top), top - (i - 1) * 3 * u); c.lineTo(right(H), H); c.lineTo(left(H), H); c.closePath();
      c.globalAlpha = 0.86; c.fillStyle = p.lanes[i]; c.fill();
      if (lit > 0) { c.globalAlpha = 0.75 * lit; c.fillStyle = p.line; c.fill(); }
      c.globalAlpha = 1;
      if (keys) this.#text(keys[i], cx + (i - 1) * lane * this.#sizeAt((top + H) / 2), (top + H) / 2 + 13 * u, 36 * u, this.ink);
    }
  }

  #line(now) {
    const { c, hitY, lane, cx, puck, palette: p, u } = this;
    for (let i = 0; i < 3; i++) {
      const flash = this.down[i] ? 1 : clamp(1 - (now - this.lit[i]) / 190);
      if (flash > 0) {
        const beam = c.createLinearGradient(0, hitY - lane * 2.2, 0, hitY); beam.addColorStop(0, `${p.lanes[i]}00`); beam.addColorStop(1, p.lanes[i]);
        c.globalAlpha = 0.6 * flash; c.fillStyle = beam; this.#laneShape(c, i, hitY - lane * 2.2, hitY); c.fill();
      }
      c.globalAlpha = 1;
    }
    c.fillStyle = p.line; c.fillRect(this.#edge(0, hitY), hitY - 2 * u, lane * 3, 4 * u);
    for (let i = 0; i < 3; i++) {
      const x = cx + (i - 1) * lane, push = clamp(1 - (now - this.lit[i]) / 140), r = puck * (1.12 - 0.1 * push);
      c.beginPath(); c.ellipse(x, hitY, r, r * 0.6, 0, 0, 7); c.fillStyle = this.ink; c.fill();
      c.lineWidth = 5 * u; c.strokeStyle = p.lanes[i]; c.stroke();
    }
  }

  #notes(pos, notes) {
    const { c, hitY, endY, lane, cx } = this, k = 1 / FAR - 1;
    for (let i = notes.length - 1; i >= 0; i--) {                    // far ones first, so near ones cover them
      const n = notes[i], left = n.t - pos;
      if (left > TRAVEL_MS || left < -PASSED_MS || (n.hit && n.hit !== 'missed')) continue;
      const p = 1 - left / TRAVEL_MS, size = 1 / (1 + k * (1 - p)), y = endY + (hitY - endY) * size;
      const disc = n.hit === 'missed' || left < -150 ? this.greyDisc : this.discs[n.lane], s = size * 0.77;
      c.globalAlpha = clamp(p * 9) * (left < 0 ? clamp(1 + left / PASSED_MS) : 1);
      c.drawImage(disc.s, cx + (n.lane - 1) * lane * size - disc.x * s, y - disc.y * s, disc.w * s, disc.h * s);
    }
    c.globalAlpha = 1;
  }

  #effects(now) {
    const { c, u, puck, hitY } = this;
    this.rings = this.rings.filter((r) => now - r.at < 320);
    for (const r of this.rings) {
      const t = (now - r.at) / 320, size = puck * (1 + t * (r.strong ? 1.5 : 0.9));
      c.globalAlpha = 1 - t; c.strokeStyle = r.colour; c.lineWidth = (r.strong ? 11 : 6) * (1 - t) * u;
      c.beginPath(); c.ellipse(r.x, r.y, size, size * 0.6, 0, 0, 7); c.stroke();
      if (r.strong && t < 0.35) { c.globalAlpha = 1 - t / 0.35; c.fillStyle = this.palette.line; c.beginPath(); c.ellipse(r.x, r.y, puck, puck * 0.6, 0, 0, 7); c.fill(); }
    }
    this.bits = this.bits.filter((b) => now - b.at < 620);
    for (const b of this.bits) {
      const t = now - b.at, a = b.spin + t * 0.012, s = b.size;
      const x = b.x + b.vx * t, y = b.y + b.vy * t + 0.0011 * u * t * t;
      c.globalAlpha = clamp(2 - t / 310); c.fillStyle = b.colour;
      c.beginPath(); c.moveTo(x + Math.cos(a) * s, y + Math.sin(a) * s); c.lineTo(x + Math.cos(a + 2.4) * s, y + Math.sin(a + 2.4) * s); c.lineTo(x + Math.cos(a + 3.7) * s, y + Math.sin(a + 3.7) * s); c.fill();
    }
    this.words = this.words.filter((w) => now - w.at < 520);
    for (const w of this.words) {
      const t = (now - w.at) / 520, pop = this.calm ? 1 : 1 + 0.35 * clamp(1 - t * 6), y = hitY - puck * 1.35 - (this.calm ? 0 : 16 * u * t);
      c.globalAlpha = clamp(2.2 - 2.2 * t);
      this.#text(w.text, w.x, y, 30 * u * pop, w.colour, true);
      if (w.sub) this.#text(w.sub, w.x, y + 20 * u, 18 * u, w.colour, true);
    }
    c.globalAlpha = 1;
  }

  #combo(now, judge) {
    const { c, u, cx, farY, hitY, palette: p } = this, pop = this.calm ? 0 : clamp(1 - (now - this.popAt) / 150), y = farY + (hitY - farY) * 0.34;
    c.globalAlpha = 0.92;
    this.#text(String(judge.combo), cx, y, (66 + 12 * pop + 16 * this.heat) * u, judge.multiplier === 4 ? p.glow : p.text);
    this.#text('in a row', cx, y + 24 * u, 20 * u, p.soft);
    c.globalAlpha = 1;
  }

  #score(now, judge, progress) {
    const { c, u, W, cx, lane, palette: p } = this, left = Math.max(14 * u, cx - lane * 1.5), right = Math.min(W - 14 * u, cx + lane * 1.5), y = this.farY - 34 * u;
    this.shownScore = this.calm || Math.abs(judge.score - this.shownScore) < 4 ? judge.score : this.shownScore + (judge.score - this.shownScore) * 0.28;
    c.fillStyle = this.ink; c.globalAlpha = 0.8; c.fillRect(0, 0, W, y + 26 * u); c.globalAlpha = 1;             // the song's picture is too busy to read a score on
    this.#text(whole.format(Math.round(this.shownScore)), left, y, 50 * u, p.text, true, 'left');
    const m = judge.multiplier, bw = 58 * u, bh = 42 * u, x = right - bw, broke = now - this.brokeAt < 300;
    if (m > 1 || broke) {
      c.fillStyle = broke ? this.bad : m === 4 ? p.glow : p.line; c.beginPath(); c.moveTo(x, y - bh + 6 * u); c.lineTo(x + bw, y - bh + 2 * u); c.lineTo(x + bw - 3 * u, y + 5 * u); c.lineTo(x + 3 * u, y + 8 * u); c.fill();
      this.#text(`x${m}`, x + bw / 2, y - 3 * u, 34 * u, this.ink);
    }
    c.fillStyle = p.text; c.globalAlpha = 0.25; c.fillRect(left, y + 14 * u, right - left, 5 * u);
    c.globalAlpha = 1; c.fillStyle = p.glow; c.fillRect(left, y + 14 * u, (right - left) * clamp(progress), 5 * u);
  }

  #count(n) { this.#text(String(n), this.cx, this.farY + (this.hitY - this.farY) * 0.62, 190 * this.u, this.palette.glow, true); }

  #notice(words) {
    const { c, u, cx, farY } = this; c.font = font(22 * u); const w = c.measureText(words).width + 28 * u;
    c.fillStyle = this.palette.line; c.fillRect(cx - w / 2, farY + 8 * u, w, 36 * u); this.#text(words, cx, farY + 34 * u, 22 * u, this.ink);
  }

  #text(words, x, y, px, colour, outlined = false, align = 'center') {
    const { c } = this; c.font = font(px); c.textAlign = align; c.textBaseline = 'alphabetic';
    if (outlined) { c.lineJoin = 'round'; c.lineWidth = px * 0.16; c.strokeStyle = this.ink; c.strokeText(words, x, y); }
    c.fillStyle = colour; c.fillText(words, x, y);
  }
}
