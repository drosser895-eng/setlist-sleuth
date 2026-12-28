/** Writes a song down as a list of timed notes. Nothing here makes sound; synth.js plays it. */

const STEP = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export function midi(name) {
  const [, letter, accidental, octave] = /^([A-G])([#b]?)(\d)$/.exec(name);
  return 12 * (Number(octave) + 1) + STEP[letter] + (accidental === '#' ? 1 : accidental === 'b' ? -1 : 0);
}

export function random(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const LOUDNESS = { X: 1, x: 0.78, o: 0.45, '-': 0.22 };

export class Song {
  /** sections: [[name, bars], ...]. swing: how late every second sixteenth lands, as a part of a sixteenth. */
  constructor({ slug, title, bpm, swing = 0, seed, sections }) {
    Object.assign(this, { slug, title, bpm, swing, seed });
    this.beat = 60 / bpm;
    this.random = random(seed);
    this.buses = {};
    this.notes = [];
    this.chords = [];
    let bar = 0;
    this.sections = sections.map(([name, bars]) => { const s = { name, bar, bars, t: this.at(bar) }; bar += bars; return s; });
    this.bars = bar;
    this.end = this.at(bar);
  }

  at(bar, step = 0) {
    const odd = step % 2 === 1 ? this.swing : 0;
    return (bar * 16 + step + odd) * this.beat / 4;
  }
  section(name, nth = 0) { return this.sections.filter((s) => s.name === name)[nth]; }

  /** One instrument with its own place in the mix. level is its loudness in LUFS while it plays. */
  bus(name, settings) { this.buses[name] = settings; }

  add(bus, t, dur, pitch, vel, extra) {
    const loose = this.buses[bus].loose ?? 0.004;
    const late = (this.random() + this.random() - 1) * loose;
    this.notes.push({ bus, t: Math.max(0, t + late), dur, midi: pitch, vel: vel * (0.94 + 0.12 * this.random()), ...extra });
  }

  /** Drum steps: 'X...x.o.' where X is loud, x normal, o soft and - a ghost. */
  hits(bus, bar, pattern, extra) {
    [...pattern].forEach((c, step) => { if (LOUDNESS[c]) this.add(bus, this.at(bar, step), 0, null, LOUDNESS[c], extra); });
  }

  /** A tune: 'C5:2 -:1 Eb5:3', lengths in sixteenths, '-' is silence. */
  line(bus, bar, tune, { vel = 0.8, up = 0, hold = 0.92, ...extra } = {}) {
    let step = 0;
    for (const word of tune.trim().split(/\s+/)) {
      const [name, len] = word.split(':');
      if (name !== '-') {
        const accent = step % 4 === 0 ? 1 : 0.9;
        const dur = this.at(bar, step + Number(len)) - this.at(bar, step);
        this.add(bus, this.at(bar, step), dur * hold, midi(name) + up, vel * accent, extra);
      }
      step += Number(len);
    }
    if (step % 16) throw new Error(`${this.slug}: "${tune}" is ${step} sixteenths long, not whole bars`);
  }

  /** The same chord struck in a rhythm. rhythm: [[step, length, loudness], ...] */
  comp(bus, bar, notes, rhythm, { up = 0, strum = 0.006, ...extra } = {}) {
    for (const [step, len, vel] of rhythm) {
      const t = this.at(bar, step);
      const dur = (len * this.beat) / 4;
      notes.split(' ').forEach((name, i) => this.add(bus, t + i * strum, dur, midi(name) + up, vel, extra));
    }
  }

  /** Remembers which chord is sounding, for the visuals and the harmony check. */
  chord(bar, step, notes, up = 0) {
    this.chords.push({ t: this.at(bar, step), bar, step, notes: notes.split(' ').map((n) => midi(n) + up) });
    this.chords.sort((a, b) => a.t - b.t);
  }

  /** What the drawings need: when things hit, and what part of the song we're in. */
  cues() {
    const drum = (bus) => this.notes.filter((n) => n.bus === bus && n.vel > 0.4).map((n) => [round(n.t), round(n.vel)]).sort((a, b) => a[0] - b[0]);
    const tune = (bus) => this.notes.filter((n) => n.bus === bus).map((n) => [round(n.t), round(n.dur), n.midi]).sort((a, b) => a[0] - b[0]);
    return {
      slug: this.slug, title: this.title, bpm: this.bpm, beat: this.beat, end: this.end, bars: this.bars,
      sections: this.sections, kick: drum('kick'), snare: drum('snare'), bass: tune('bass'), lead: tune('lead'),
      chords: this.chords.map((c) => c.t),
    };
  }
}
const round = (x) => Math.round(x * 1000) / 1000;
