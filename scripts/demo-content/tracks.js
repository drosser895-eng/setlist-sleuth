/**
 * Six original songs, written for BlazeTV's demo. Chords, tunes and beats were made up here;
 * nothing is sampled or copied. Each function returns a Song full of notes.
 */
import { Song } from './song.js';

const every = (from, count, fn) => { for (let i = 0; i < count; i++) fn(from + i, i); };
/** A filter that opens from a to b across a stretch of the song, and stays out of the way elsewhere. */
const opening = (moves) => (t) => {
  for (const [from, to, a, b] of moves) if (t >= from && t < to) return a * (b / a) ** ((t - from) / (to - from));
  return 18000;
};

/** Boom-bap: dusty electric piano, round bass, a flute that sounds like it came off an old record. */
function sundayCrates() {
  const s = new Song({ slug: 'sunday-crates', title: 'Sunday Crates', bpm: 90, swing: 0.24, seed: 11, sections: [['intro', 4], ['verse', 8], ['hook', 8], ['break', 4], ['hook', 8]] });
  s.room = { seconds: 1.3, dark: 3800 };
  s.bus('kick', { voice: 'kick', level: -18, sound: { low: 58, high: 170, len: 0.2, click: 0.5, drive: 2.2 } });
  s.bus('snare', { voice: 'snare', level: -19, reverb: 0.16, sound: { tone: 205, len: 0.17, body: 0.85, snap: 0.8, bright: 4200 } });
  s.bus('hats', { voice: 'hat', level: -27, loose: 0.009, reverb: 0.05, lp: 11000, sound: { len: 0.05, grit: 0.7, pan: 0.25 } });
  s.bus('bass', { voice: 'synth', level: -18, drive: 1.8, duck: 0.35, lp: 2200, hp: 36, loose: 0.006, sound: { wave: 'triangle', sub: 0.2, a: 0.008, d: 0.5, s: 0.55, r: 0.09, cutoff: 700, env: 1.4, fd: 0.12, slide: -0.5, slideTime: 0.03 } });
  s.bus('keys', { voice: 'fm', level: -22, chorus: 0.3, reverb: 0.22, duck: 0.25, hp: 170, lp: 8000, loose: 0.01, tremolo: { depth: 0.22, rate: 3 }, sound: { index: 2.1, tine: 0.45 }, sweep: opening([[0, s.at(4), 500, 3500], [s.at(20), s.at(24), 700, 5000]]) });
  s.bus('lead', { voice: 'synth', level: -21, reverb: 0.3, delay: 0.24, hp: 300, sound: { wave: 'square', breath: 0.2, a: 0.03, d: 1, s: 0.8, r: 0.12, cutoff: 1500, env: 1, fd: 0.15, vib: 0.2, slide: -0.7, slideTime: 0.03, pan: -0.12 } });
  s.bus('vibes', { voice: 'fm', level: -25.5, reverb: 0.4, delay: 0.25, hp: 350, tremolo: { depth: 0.35, rate: 4.5 }, sound: { ratio: 4, index: 0.5, indexDecay: 0.12, tine: 0, body: 1.2, pan: 0.35 } });
  s.bus('guitar', { voice: 'string', level: -24, reverb: 0.2, delay: 0.15, hp: 250, sound: { bright: 0.65, ring: 1.2, pan: 0.45 } });
  s.bus('dust', { voice: 'crackle', level: -44 });
  s.bus('fx', { voice: 'riser', level: -34, reverb: 0.3 });
  s.add('dust', 0, s.end + 1.5, null, 1);

  const chords = ['Ab3 C4 Eb4 G4', 'Ab3 C4 Eb4 F4', 'Ab3 C4 Db4 F4', 'Bb3 Db4 E4 G4'];
  const roots = ['F1:5 -:2 F1:2 -:1 Ab1:3 C2:3', 'Db2:5 -:2 Db2:2 -:1 Ab1:3 C2:3', 'Bb1:5 -:2 Bb1:2 -:1 Db2:3 F2:3', 'C2:5 -:2 C2:2 -:1 E2:3 G1:3'];
  const hook = ['-:2 C5:2 Eb5:2 G5:4 F5:2 Eb5:4', '-:2 C5:2 Eb5:2 F5:3 Eb5:1 C5:6', '-:2 Bb4:2 C5:2 Db5:4 C5:2 Ab4:4', '-:2 G4:2 Bb4:2 C5:4 Bb4:2 G4:4',
    '-:2 C5:2 Eb5:2 G5:4 F5:2 Eb5:4', '-:2 C5:2 Eb5:2 Ab5:4 G5:2 F5:4', '-:1 F5:3 Eb5:2 Db5:4 C5:2 Bb4:4', '-:2 E5:2 G5:2 E5:4 Db5:2 C5:4'];
  const answers = ['-:9 C4:1 Eb4:2 F4:4', '-:16', '-:9 F4:1 Ab4:2 Bb4:4', '-:8 G4:2 E4:2 Db4:4'];

  every(0, s.bars, (bar) => {
    const c = chords[bar % 4]; s.chord(bar, 0, c);
    s.comp('keys', bar, c, bar % 2 ? [[0, 5, 0.75], [7, 2, 0.45], [10, 5, 0.65]] : [[0, 6, 0.8], [10, 5, 0.6]], { strum: 0.012 });
  });
  const beat = (bar, i, full) => {
    s.hits('kick', bar, ['X......x..X.....', 'X..o...x..X....o'][i % 2]);
    s.hits('snare', bar, i % 4 === 3 ? '....X..-.-..X.-o' : '....X..-....X...');
    s.hits('hats', bar, full ? 'x-o-x-o-x-o-x-oo' : 'x.o.x.o.x.o.x.o.');
    if (i % 4 === 1) s.hits('hats', bar, '..............x.', { len: 0.2 });
  };
  every(2, 2, (bar) => s.hits('hats', bar, 'x.o.x.o.x.o.x.o.'));
  s.hits('snare', 3, '............o.xX'); s.hits('kick', 3, '..........x.....');
  s.add('fx', s.at(2), s.at(4) - s.at(2), null, 1);
  every(4, 8, (bar, i) => { beat(bar, i, false); s.line('bass', bar, roots[bar % 4]); s.line('guitar', bar, answers[bar % 4]); });
  for (const start of [12, 24]) every(start, 8, (bar, i) => {
    beat(bar, i, true); s.line('bass', bar, roots[bar % 4]); s.line('lead', bar, hook[i], { vel: 0.85 });
    if (start === 24) s.line('vibes', bar, hook[i], { vel: 0.7, up: 12 });
    else s.comp('vibes', bar, chords[bar % 4], [[14, 4, 0.5]], { up: 12, strum: 0.05 });
  });
  every(20, 4, (bar, i) => {
    s.line('bass', bar, ['F1:16', 'Db2:16', 'Bb1:16', 'C2:8 G1:8'][i], { vel: 0.7 });
    s.line('vibes', bar, ['C5:4 G5:4 Eb5:8', 'C5:4 F5:4 Eb5:8', 'Db5:4 F5:4 C5:8', 'E5:4 G5:4 Bb5:8'][i], { vel: 0.7 });
    if (i > 1) s.hits('kick', bar, 'x.........x.....');
  });
  s.hits('snare', 23, '........o.x.xxXX'); s.add('fx', s.at(22), s.at(24) - s.at(22), null, 1);
  s.chord(s.bars, 0, chords[0]); s.comp('keys', s.bars, chords[0], [[0, 14, 0.8]], { strum: 0.04 }); s.hits('kick', s.bars, 'X'); s.line('bass', s.bars, 'F1:16');
  return s;
}

/** House: the two notes of a doorbell, organ stabs, and a bass that bounces between the kicks. */
function doorbellDisco() {
  const s = new Song({ slug: 'doorbell-disco', title: 'Doorbell Disco', bpm: 124, swing: 0.1, seed: 22, sections: [['intro', 4], ['verse', 8], ['build', 4], ['hook', 8], ['break', 4], ['hook', 12]] });
  s.room = { seconds: 1.7, dark: 6500 };
  const [, verse, build, , brk] = s.sections;
  s.bus('kick', { voice: 'kick', level: -16, loose: 0, sound: { low: 48, high: 220, len: 0.27, click: 0.45, drive: 2.4 } });
  s.bus('snare', { voice: 'clap', level: -21, loose: 0.002, reverb: 0.16 });
  s.bus('hats', { voice: 'hat', level: -26, loose: 0.003, duck: 0.3, sound: { len: 0.05, pan: 0.15 } });
  s.bus('shaker', { voice: 'shaker', level: -33, loose: 0.004 });
  s.bus('bass', { voice: 'synth', level: -18.5, drive: 1.2, duck: 0.7, duckTime: 0.09, loose: 0.002, sound: { wave: 'saw', sub: 0.5, a: 0.004, d: 0.16, s: 0.45, r: 0.05, cutoff: 260, env: 2.6, fd: 0.09, q: 1.3 } });
  s.bus('keys', { voice: 'organ', level: -21.5, duck: 0.5, reverb: 0.22, delay: 0.12, hp: 190, chorus: 0.25, sound: { s: 0.3, bars: [1, 0.7, 0.6, 0.45, 0.2, 0.35, 0, 0.3], click: 0.4 }, sweep: opening([[verse.t, build.t, 900, 5200], [build.t, build.t + s.beat * 16, 700, 16000]]) });
  s.bus('pad', { voice: 'synth', level: -27, duck: 0.8, duckTime: 0.16, reverb: 0.35, hp: 260, sound: { wave: 'saw', voices: 5, detune: 16, width: 0.9, a: 0.25, d: 1, s: 0.9, r: 0.5, cutoff: 4200 }, sweep: opening([[build.t, build.t + s.beat * 16, 500, 12000]]) });
  s.bus('bell', { voice: 'fm', level: -22.5, reverb: 0.35, delay: 0.3, hp: 400, sound: { ratio: 3.5, index: 0.9, indexDecay: 0.35, tine: 0.12, tineRatio: 9, body: 1.6, r: 0.6, pan: 0.1 } });
  s.bus('lead', { voice: 'voice', level: -20.5, reverb: 0.2, delay: 0.24, duck: 0.25, hp: 250, sound: { from: 'eh', to: 'ah', morph: 0.05, a: 0.008, r: 0.07, slide: -1.2 } });
  s.bus('fx', { voice: 'riser', level: -28, reverb: 0.3 });
  s.bus('crash', { voice: 'crash', level: -28, reverb: 0.2 });

  const chords = ['C4 Eb4 G4 Bb4', 'Ab3 C4 Eb4 G4', 'Bb3 Eb4 G4 Bb4', 'Bb3 Eb4 F4 Bb4'];
  const stabs = [[0, 2, 0.95], [3, 2, 0.75], [6, 2, 0.85], [10, 2, 0.8], [13, 2, 0.75]];
  const roots = ['-:2 C2:2 -:2 C2:1 C3:1 -:2 C2:2 -:1 Bb1:1 C2:2', '-:2 Ab1:2 -:2 Ab1:1 Ab2:1 -:2 Ab1:2 -:1 G1:1 Ab1:2', '-:2 G1:2 -:2 G1:1 G2:1 -:2 G1:2 -:1 Eb2:1 G1:2', '-:2 Bb1:2 -:2 Bb1:1 Bb2:1 -:2 Bb1:2 -:1 F2:1 Bb1:2'];
  const hook = ['C5:2 -:1 C5:1 Bb4:2 G4:2 -:2 Bb4:2 C5:2 Eb5:2', 'Eb5:3 C5:3 Ab4:2 -:2 G4:2 Ab4:2 C5:2', 'Bb4:2 -:1 Bb4:1 G4:2 Eb4:2 -:2 G4:2 Bb4:2 Eb5:2', 'F5:3 Eb5:3 F5:2 -:2 D5:2 Bb4:4',
    'C5:2 -:1 C5:1 Bb4:2 G4:2 -:2 Bb4:2 C5:2 Eb5:2', 'G5:3 Eb5:3 C5:2 -:2 Ab4:2 C5:2 Eb5:2', 'G5:2 -:1 G5:1 F5:2 Eb5:2 -:2 Eb5:2 Bb4:2 G4:2', 'F5:3 Eb5:3 F5:2 D5:8'];
  const harmony = (bar, rhythm) => {
    const i = bar % 4; s.chord(bar, 0, chords[i]);
    if (i === 3) {
      s.chord(bar, 12, 'Bb3 D4 F4 Bb4');
      s.comp('keys', bar, chords[3], rhythm.filter(([step]) => step < 12)); s.comp('keys', bar, 'Bb3 D4 F4 Bb4', rhythm.filter(([step]) => step >= 12));
    } else s.comp('keys', bar, chords[i], rhythm);
  };
  const doorbell = (bar) => s.line('bell', bar, bar % 4 === 3 ? 'F5:4 D5:12' : 'G5:4 Eb5:12', { vel: 0.9, hold: 1 });
  const groove = (bar, i) => {
    s.hits('kick', bar, i % 8 === 7 ? 'X...X...X...X.o.' : 'X...X...X...X...');
    s.hits('snare', bar, '....X.......X...');
    s.hits('hats', bar, '..X...X...X...X.', { len: 0.11 }); s.hits('hats', bar, 'o.-oo.-oo.-oo.-o');
  };
  every(0, 4, (bar, i) => { s.hits('kick', bar, 'X...X...X...X...'); if (i % 2 === 0) doorbell(bar); if (i > 1) s.hits('hats', bar, '..X...X...X...X.', { len: 0.09 }); s.chord(bar, 0, chords[bar % 4]); });
  s.add('fx', s.at(2), s.at(4) - s.at(2), null, 1);
  every(4, 8, (bar, i) => { groove(bar, i); harmony(bar, stabs); s.line('bass', bar, roots[bar % 4]); s.hits('shaker', bar, 'xoXoxoXoxoXoxoXo'); if (i % 4 === 0) doorbell(bar); });
  every(12, 4, (bar, i) => {
    harmony(bar, stabs); s.comp('pad', bar, chords[i], [[0, 16, 0.8]]); doorbell(bar);
    s.hits('snare', bar, ['x...x...x...x...', 'x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'xxxxxxxxxxxx....'][i]);
    if (i < 3) s.hits('kick', bar, 'X...X...X...X...');
  });
  s.add('fx', s.at(12), s.at(15, 14) - s.at(12), null, 1);
  for (const [start, count] of [[16, 8], [28, 12]]) {
    s.add('crash', s.at(start), 0, null, 1);
    every(start, count, (bar, i) => {
      groove(bar, i); harmony(bar, stabs); s.line('bass', bar, roots[bar % 4]); s.comp('pad', bar, chords[bar % 4], [[0, 16, 0.8]]); s.hits('shaker', bar, 'xoXoxoXoxoXoxoXo');
      s.line('lead', bar, hook[i % 8], { vel: 0.85 });
      if (i % 4 === 0) doorbell(bar);
      if (i === 8) s.add('crash', s.at(bar), 0, null, 0.8);
    });
  }
  every(24, 4, (bar, i) => {
    harmony(bar, [[0, 4, 0.8], [6, 3, 0.6]]); s.comp('pad', bar, chords[i], [[0, 16, 1]]); doorbell(bar);
    s.line('bass', bar, ['C2:16', 'Ab1:16', 'G1:16', 'Bb1:16'][i], { vel: 0.6 });
    if (i > 1) s.hits('snare', bar, i === 2 ? 'o.o.o.o.x.x.x.x.' : 'xxxxxxxxXXXX....');
  });
  s.add('fx', s.at(brk.bar), s.at(brk.bar + 3, 14) - s.at(brk.bar), null, 1);
  s.chord(s.bars, 0, chords[0]); s.line('bell', s.bars, 'G5:4 Eb5:12', { hold: 1 }); s.hits('kick', s.bars, 'X'); s.comp('keys', s.bars, chords[0], [[0, 4, 0.9]]);
  return s;
}

/** Afrobeats: a talking bass drum, a clave, and a highlife guitar that never sits still. */
function mangoTax() {
  const s = new Song({ slug: 'mango-tax', title: 'Mango Tax', bpm: 108, swing: 0.14, seed: 33, sections: [['intro', 4], ['verse', 8], ['hook', 8], ['break', 4], ['hook', 8], ['outro', 4]] });
  s.room = { seconds: 1.4, dark: 5600 };
  s.bus('kick', { voice: 'kick', level: -17.5, sound: { low: 52, high: 160, len: 0.22, click: 0.3, drive: 1.6 } });
  s.bus('snare', { voice: 'rim', level: -23, reverb: 0.16, sound: { tone: 1500, len: 0.04, pan: 0.12 } });
  s.bus('clap', { voice: 'clap', level: -26, reverb: 0.2 });
  s.bus('hats', { voice: 'hat', level: -31, loose: 0.006, sound: { len: 0.035, pan: 0.3 } });
  s.bus('shaker', { voice: 'shaker', level: -28, loose: 0.007 });
  s.bus('conga', { voice: 'tom', level: -26, reverb: 0.14, loose: 0.007, sound: { len: 0.11, slap: 0.6, fall: 0.12 } });
  s.bus('bass', { voice: 'synth', level: -17, drive: 1.5, duck: 0.4, lp: 2600, sound: { wave: 'sine', sub: 0.3, a: 0.003, d: 0.22, s: 0.35, r: 0.09, cutoff: 1800, slide: 7, slideTime: 0.018 } });
  s.bus('guitar', { voice: 'string', level: -21.5, chorus: 0.3, reverb: 0.16, delay: 0.16, hp: 220, loose: 0.006, sound: { bright: 0.78, ring: 1.1, pan: -0.4, r: 0.1 } });
  s.bus('guitar2', { voice: 'string', level: -26, chorus: 0.2, reverb: 0.18, hp: 300, loose: 0.008, sound: { bright: 0.7, ring: 0.5, pan: 0.5 } });
  s.bus('keys', { voice: 'fm', level: -25, chorus: 0.35, reverb: 0.28, duck: 0.3, hp: 220, sound: { index: 1.1, tine: 0.2 } });
  s.bus('marimba', { voice: 'fm', level: -25, reverb: 0.25, delay: 0.18, hp: 200, sound: { ratio: 4, index: 0.7, indexDecay: 0.03, tine: 0.15, tineRatio: 10, body: 0.28, pan: 0.25 } });
  s.bus('lead', { voice: 'voice', level: -20, reverb: 0.22, delay: 0.24, hp: 220, sound: { from: 'oh', to: 'ah', morph: 0.1, slide: -0.9 } });
  s.bus('fx', { voice: 'riser', level: -33, reverb: 0.3 });

  const chords = ['A3 D4 F#4 C#5', 'A3 D4 F#4 B4', 'A3 C#4 E4 B4', 'A3 C#4 E4 A4'];
  const roots = ['B1:3 -:3 B1:2 D2:3 -:1 F#2:2 B1:2', 'E2:3 -:3 E2:2 B1:3 -:1 D2:2 E2:2', 'A1:3 -:3 A1:2 E2:3 -:1 C#2:2 A1:2', 'F#1:3 -:3 F#1:2 C#2:3 -:1 E2:2 F#2:2'];
  const riff = ['F#4:1 B4:1 D5:1 F#5:2 D5:1 B4:2 -:1 C#5:1 D5:2 B4:2 F#4:2', 'F#4:1 B4:1 D5:1 E5:2 D5:1 B4:2 -:1 G#4:1 B4:2 D5:2 B4:2',
    'E4:1 A4:1 C#5:1 E5:2 C#5:1 B4:2 -:1 G#4:1 A4:2 C#5:2 E5:2', 'F#4:1 A4:1 C#5:1 F#5:2 E5:1 C#5:2 -:1 A4:1 C#5:2 B4:2 A4:2'];
  const hook = ['D5:3 C#5:3 B4:4 -:2 A4:2 B4:2', 'B4:6 -:2 F#4:2 G#4:2 B4:4', 'C#5:3 B4:3 A4:4 -:2 E4:2 A4:2', 'A4:6 -:4 A4:2 B4:2 C#5:2',
    'F#5:3 E5:3 D5:4 -:2 C#5:2 D5:2', 'E5:6 -:2 D5:2 E5:2 F#5:4', 'E5:3 C#5:3 B4:4 -:2 A4:2 B4:2', 'C#5:6 A4:10'];
  const congas = (bar) => { s.hits('conga', bar, '..o...x...o...xo', { tone: 210, pan: -0.25 }); s.hits('conga', bar, 'o...o...o..xo...', { tone: 310, pan: 0.3 }); };
  const beat = (bar, i) => {
    s.hits('kick', bar, i % 4 === 3 ? 'X.....o.X..x..x.' : 'X.......X.....o.');
    s.hits('snare', bar, '...x..X...x.X...'); s.hits('shaker', bar, 'XoxoXoxoXoxoXoxo'); s.hits('hats', bar, '..x...x...x...x.');
  };
  const harmony = (bar, vel = 0.7) => {
    const c = chords[bar % 4]; s.chord(bar, 0, c);
    if (bar % 4 === 1) { s.chord(bar, 8, 'G#3 D4 F#4 B4'); s.comp('keys', bar, c, [[0, 7, vel]]); s.comp('keys', bar, 'G#3 D4 F#4 B4', [[8, 7, vel * 0.9]]); }
    else s.comp('keys', bar, c, [[0, 9, vel], [11, 4, vel * 0.7]]);
  };
  const skank = (bar) => s.comp('guitar2', bar, chords[bar % 4], [[2, 1, 0.7], [6, 1, 0.8], [10, 1, 0.7], [14, 1, 0.8]], { strum: 0.009 });

  every(0, 4, (bar, i) => { s.line('guitar', bar, riff[i]); s.chord(bar, 0, chords[i]); s.hits('shaker', bar, 'XoxoXoxoXoxoXoxo'); if (i > 1) { s.hits('snare', bar, '...x..X...x.X...'); congas(bar); } });
  s.hits('conga', 3, '........x.xxX.X.', { tone: 180 }); s.add('fx', s.at(2), s.at(4) - s.at(2), null, 1);
  every(4, 8, (bar, i) => { beat(bar, i); congas(bar); harmony(bar); s.line('bass', bar, roots[bar % 4]); s.line('guitar', bar, riff[bar % 4], { vel: 0.75 }); if (i > 3) skank(bar); });
  for (const start of [12, 24]) every(start, 8, (bar, i) => {
    beat(bar, i); congas(bar); harmony(bar); skank(bar); s.line('bass', bar, roots[bar % 4]); s.line('guitar', bar, riff[bar % 4], { vel: 0.62 });
    s.hits('clap', bar, '....x.......x...'); s.line('lead', bar, hook[i], { vel: 0.85 });
    if (start === 24) s.line('marimba', bar, hook[i], { up: 12 });
  });
  every(20, 4, (bar, i) => {
    harmony(bar, 0.55); congas(bar); s.hits('shaker', bar, 'XoxoXoxoXoxoXoxo');
    s.line('marimba', bar, ['D5:2 F#5:2 B5:3 A5:3 F#5:2 D5:4', 'D5:2 F#5:2 B5:3 G#5:3 F#5:2 E5:4', 'C#5:2 E5:2 A5:3 B5:3 A5:2 E5:4', 'C#5:2 E5:2 A5:3 F#5:3 E5:2 C#5:4'][i]);
    s.line('bass', bar, ['B1:12 -:4', 'E2:12 -:4', 'A1:12 -:4', 'F#1:6 F#1:2 A1:2 C#2:2 E2:4'][i], { vel: 0.8 });
  });
  s.hits('conga', 23, '........xxxxX.X.', { tone: 180 }); s.add('fx', s.at(22), s.at(24) - s.at(22), null, 1);
  every(32, 4, (bar, i) => { beat(bar, i); congas(bar); harmony(bar); s.line('guitar', bar, riff[i]); s.line('marimba', bar, riff[i], { vel: 0.7 }); s.line('bass', bar, roots[i]); });
  s.chord(s.bars, 0, 'F#3 B3 D4 A4'); s.comp('keys', s.bars, 'F#3 B3 D4 A4', [[0, 12, 0.8]], { strum: 0.03 }); s.hits('kick', s.bars, 'X'); s.line('bass', s.bars, 'B1:16');
  return s;
}

/** Slow R&B: warm electric piano, deep bass, finger snaps, a wordless voice and its harmonies. */
function slowElevator() {
  const s = new Song({ slug: 'slow-elevator', title: 'Slow Elevator', bpm: 72, swing: 0.16, seed: 44, sections: [['intro', 4], ['verse', 4], ['hook', 8], ['break', 2], ['hook', 6]] });
  s.room = { seconds: 2.4, dark: 4800, wait: 0.03 };
  s.bus('kick', { voice: 'kick', level: -18, sound: { low: 48, high: 140, len: 0.28, click: 0.25, drive: 1.7 } });
  s.bus('snare', { voice: 'snare', level: -22, reverb: 0.3, sound: { tone: 175, len: 0.15, body: 0.6, snap: 0.8 } });
  s.bus('snap', { voice: 'rim', level: -24, reverb: 0.35, loose: 0.008, sound: { tone: 2100, len: 0.018, wood: 0.5, pan: 0.1 } });
  s.bus('hats', { voice: 'hat', level: -27.5, loose: 0.005, sound: { len: 0.03, pan: 0.3 } });
  s.bus('bass', { voice: 'synth', level: -18.5, drive: 2.4, duck: 0.35, lp: 2400, hp: 34, sound: { wave: 'sine', sub: 0, a: 0.01, d: 1.4, s: 0.6, r: 0.14, cutoff: 1500, slide: 3, slideTime: 0.05 } });
  s.bus('keys', { voice: 'fm', level: -20.5, chorus: 0.4, reverb: 0.3, duck: 0.15, hp: 150, loose: 0.012, tremolo: { depth: 0.28, rate: 2.4 }, sound: { index: 2.3, tine: 0.5, body: 2.2, r: 0.4 } });
  s.bus('pad', { voice: 'synth', level: -29, reverb: 0.4, hp: 240, sound: { wave: 'saw', voices: 5, detune: 13, width: 1, a: 0.7, d: 2, s: 0.9, r: 0.9, cutoff: 2600 } });
  s.bus('lead', { voice: 'voice', level: -20, reverb: 0.34, delay: 0.28, hp: 200, loose: 0.012, sound: { from: 'oo', to: 'ah', morph: 0.35, a: 0.05, r: 0.25, vib: 0.3, slide: -1, detune: 7 } });
  s.bus('choir', { voice: 'voice', level: -25.5, reverb: 0.5, hp: 260, loose: 0.015, sound: { from: 'oo', to: 'ah', morph: 0.5, a: 0.14, r: 0.4, vib: 0.2, width: 1, detune: 12 } });
  s.bus('bell', { voice: 'fm', level: -29, reverb: 0.5, delay: 0.35, hp: 500, sound: { ratio: 3.5, index: 0.6, indexDecay: 0.2, tine: 0, body: 1.6, r: 0.8, pan: 0.4 } });

  const chords = ['G3 Bb3 D4 F4', 'F#3 C4 F4 Bb4', 'F3 Bb3 D4 A4', 'Ab3 C4 Eb4 G4'], turn = 'Ab3 C4 D4 G4';
  const roots = ['Eb2:7 -:1 Eb2:2 -:2 G1:2 Bb1:2', 'D2:7 -:1 D2:2 -:2 A1:2 F#1:2', 'G1:7 -:1 G1:2 -:2 Bb1:2 D2:2', 'F1:7 -:1 Bb1:5 F2:3'];
  const hook = ['-:4 D5:3 F5:5 -:2 D5:2', 'C5:6 Bb4:4 -:2 C5:2 D5:2', 'Bb4:6 A4:2 G4:4 -:4', '-:2 G4:2 Ab4:2 C5:4 D5:2 F5:2 D5:2',
    '-:2 F5:2 G5:4 F5:4 D5:4', 'F5:3 D5:3 C5:2 Bb4:4 -:4', '-:2 D5:2 F5:4 D5:4 C5:2 Bb4:2', 'C5:6 Ab4:2 G4:4 F4:4'];
  const under = ['Bb4:16', 'F#4:16', 'Bb4:16', 'C5:8 D5:8'];
  const harmony = (bar, vel) => {
    const i = bar % 4; s.chord(bar, 0, chords[i]);
    if (i === 3) { s.chord(bar, 8, turn); s.comp('keys', bar, chords[3], [[0, 8, vel]], { strum: 0.02 }); s.comp('keys', bar, turn, [[8, 8, vel * 0.9]], { strum: 0.02 }); }
    else s.comp('keys', bar, chords[i], [[0, 10, vel], [10, 2, vel * 0.55], [13, 3, vel * 0.7]], { strum: 0.02 });
  };
  const beat = (bar, i) => {
    s.hits('kick', bar, i % 2 ? 'X.....o...X....o' : 'X.....x...X.....'); s.hits('snare', bar, '....X.......X...'); s.hits('snap', bar, '....x.......x...');
    s.hits('hats', bar, i % 2 ? 'x.o.x.o.x.oox.o.' : 'x.o.x.oox.o.x.o.');
    if (i % 4 === 3) for (let k = 0; k < 6; k++) s.add('hats', s.at(bar, 14) + k * s.beat / 12, 0, null, 0.25 + k * 0.08);
  };
  every(0, 4, (bar) => { harmony(bar, 0.75); if (bar > 1) s.hits('snap', bar, '....x.......x...'); s.line('bell', bar, ['D6:4 F6:4 Bb5:8', 'C6:4 F6:4 Bb5:8', 'D6:4 A5:4 Bb5:8', 'C6:4 G5:4 D6:8'][bar], { vel: 0.7 }); });
  every(4, 4, (bar, i) => { harmony(bar, 0.75); beat(bar, i); s.line('bass', bar, roots[i]); if (i > 1) s.line('choir', bar, under[i]); });
  every(8, 8, (bar, i) => { harmony(bar, 0.7); beat(bar, i); s.line('bass', bar, roots[bar % 4]); s.comp('pad', bar, chords[bar % 4], [[0, 15, 0.8]]); s.line('lead', bar, hook[i]); if (i > 3) s.line('choir', bar, under[bar % 4]); });
  every(16, 2, (bar, i) => { harmony(bar, 0.8); s.line('choir', bar, under[i], { vel: 1 }); s.line('bell', bar, ['D6:4 F6:4 G6:8', 'F6:4 C6:4 Bb5:8'][i]); s.hits('snap', bar, '....x.......x...'); });
  every(18, 6, (bar, i) => {
    harmony(bar, 0.7); beat(bar, i + 2); s.line('bass', bar, roots[bar % 4]); s.comp('pad', bar, chords[bar % 4], [[0, 15, 0.8]]);
    s.line('lead', bar, hook[(i + 2) % 8]); s.line('choir', bar, under[bar % 4]); s.line('bell', bar, i % 2 ? '-:16' : '-:8 D6:2 F6:2 G6:4', { vel: 0.6 });
  });
  s.chord(s.bars, 0, 'G3 Bb3 D4 F4 A4'); s.comp('keys', s.bars, 'G3 Bb3 D4 F4 A4', [[0, 16, 0.75]], { strum: 0.06 }); s.line('bass', s.bars, 'Eb2:16'); s.hits('kick', s.bars, 'x'); s.line('lead', s.bars, 'D5:14 -:2', { vel: 0.7 });
  return s;
}

/** Garage rock: a stomping riff on two amps, a loud drum room, and a hook you can shout. */
function vendingMachine() {
  const s = new Song({ slug: 'kick-the-vending-machine', title: 'Kick the Vending Machine', bpm: 140, seed: 55, sections: [['intro', 8], ['verse', 8], ['build', 4], ['hook', 8], ['break', 8], ['hook', 8], ['outro', 4]] });
  s.room = { seconds: 1.1, dark: 5400, wait: 0.012 };
  const amp = { voice: 'string', drive: 7, cabinet: true, side: -0.85, reverb: 0.1, loose: 0.007 };
  s.bus('kick', { voice: 'kick', level: -17, sound: { low: 58, high: 210, len: 0.17, click: 0.9, drive: 2.4 } });
  s.bus('snare', { voice: 'snare', level: -18, reverb: 0.26, sound: { tone: 215, len: 0.18, body: 0.9, snap: 1 } });
  s.bus('hats', { voice: 'hat', level: -28, reverb: 0.06, loose: 0.005, sound: { len: 0.06, pan: 0.3 } });
  s.bus('crash', { voice: 'crash', level: -25, reverb: 0.15 });
  s.bus('toms', { voice: 'tom', level: -21, reverb: 0.22, sound: { len: 0.19, slap: 0.5 } });
  s.bus('bass', { voice: 'synth', level: -18.5, drive: 1.6, duck: 0.25, lp: 3200, sound: { wave: 'saw', sub: 0.9, a: 0.004, d: 0.5, s: 0.7, r: 0.05, cutoff: 420, env: 1.9, fd: 0.1 } });
  s.bus('ampL', { ...amp, level: -21, sound: { bright: 0.8, ring: 4 } });
  s.bus('ampR', { ...amp, level: -21, drive: 5.5, side: 0.85, sound: { bright: 0.72, ring: 4, pick: 0.26 } });
  s.bus('lead', { voice: 'synth', level: -20, drive: 3, cabinet: true, chorus: 0.3, reverb: 0.2, delay: 0.22, sound: { wave: 'saw', a: 0.006, d: 1.4, s: 0.75, r: 0.08, cutoff: 3800, vib: 0.28, slide: -1, slideTime: 0.03 } });
  s.bus('clean', { voice: 'string', level: -23, chorus: 0.4, reverb: 0.3, delay: 0.2, hp: 180, sound: { bright: 0.72, ring: 2.6, pan: 0.2, r: 0.3 } });
  s.bus('fx', { voice: 'riser', level: -30, reverb: 0.2 });

  const power = (bar, tune, extra) => { for (const side of ['ampL', 'ampR']) for (const up of [0, 7, 12]) s.line(side, bar, tune, { up, vel: 0.95, ...extra }); };
  const riff = ['E2:3 G2:3 A2:4 -:2 G2:2 E2:2', 'E2:3 G2:3 A2:2 B2:2 A2:4 D2:2'];
  const low = ['E1:3 G1:3 A1:4 -:2 G1:2 E1:2', 'E1:3 G1:3 A1:2 B1:2 A1:4 D2:2'];
  const chug = (root) => Array(8).fill(`${root}:2`).join(' ');
  const hookRoots = ['C2', 'G2', 'D2', 'E2'], hookBass = ['C2', 'G1', 'D2', 'E1'];
  const hook = ['E5:4 G5:4 E5:2 D5:6', 'B4:4 D5:4 B4:2 G4:6', 'A4:4 D5:4 F#5:4 E5:4', 'E5:10 D5:2 B4:4', 'E5:4 G5:4 A5:2 G5:6', 'D5:4 G5:4 B5:4 A5:4', 'A5:4 F#5:4 D5:4 F#5:4', 'E5:14 -:2'];
  const spell = { E2: 'E3 G3 B3', C2: 'C3 E3 G3', G2: 'G3 B3 D4', D2: 'D3 F#3 A3' };
  const rock = (bar, i, hats = 'x.o.x.o.x.o.x.o.') => {
    s.hits('kick', bar, i % 2 ? 'X.....x.X.x.....' : 'X.......X.x.....');
    s.hits('snare', bar, i % 4 === 3 ? '....X.......X.xx' : '....X.......X...'); s.hits('hats', bar, hats);
  };
  const fill = (bar) => { s.hits('toms', bar, '........xx......', { tone: 190, pan: -0.4 }); s.hits('toms', bar, '..........xx....', { tone: 140 }); s.hits('toms', bar, '............X.X.', { tone: 95, pan: 0.4 }); };

  every(0, 8, (bar, i) => {
    power(bar, riff[i % 2]); s.chord(bar, 0, spell.E2);
    if (i > 3) { s.line('bass', bar, low[i % 2]); rock(bar, i); } else s.hits('hats', bar, i < 3 ? 'x...x...x...x...' : 'x...x...........');
  });
  fill(3); s.add('crash', s.at(4), 0, null, 1);
  every(8, 8, (bar, i) => {
    s.chord(bar, 0, spell.E2); rock(bar, i); s.line('bass', bar, chug(i % 4 === 3 ? 'G1' : 'E1'));
    if (i % 4 === 3) { s.chord(bar, 0, spell.G2); power(bar, 'G2:6 A2:6 B2:4'); s.chord(bar, 6, 'A3 C4 E4'); s.chord(bar, 12, 'B3 D4 F#4'); s.notes = s.notes.filter((n) => !(n.bus === 'bass' && n.t > s.at(bar) - 0.02)); s.line('bass', bar, 'G1:2 G1:2 G1:2 A1:2 A1:2 A1:2 B1:2 B1:2'); }
    else for (const side of ['ampL', 'ampR']) for (const up of [0, 7]) s.line(side, bar, chug('E2'), { up, vel: 0.8, ring: 0.25, hold: 0.7 });
    s.line('clean', bar, ['B3:2 E4:2 G4:4 -:8', '-:8 G4:2 E4:2 D4:4', 'B3:2 E4:2 G4:4 A4:2 G4:2 E4:4', '-:16'][i % 4]);
  });
  every(16, 4, (bar, i) => {
    const root = ['A2', 'C2', 'D2', 'B1'][i]; power(bar, `${root}:16`); s.chord(bar, 0, ['A3 C4 E4', 'C3 E3 G3', 'D3 F#3 A3', 'B3 D4 F#4'][i]);
    s.line('bass', bar, chug(['A1', 'C2', 'D2', 'B1'][i])); s.hits('kick', bar, 'X...X...X...X...'); s.hits('snare', bar, ['....x.......x...', '....x.......x...', 'x...x...x...x...', 'x.x.x.x.xxxxXXXX'][i]); s.hits('hats', bar, 'x.x.x.x.x.x.x.x.');
  });
  s.add('fx', s.at(16), s.at(20) - s.at(16), null, 1);
  for (const start of [20, 36]) every(start, 8, (bar, i) => {
    const k = i % 4; if (k === 0) s.add('crash', s.at(bar), 0, null, 1);
    power(bar, `${hookRoots[k]}:6 ${hookRoots[k]}:4 ${hookRoots[k]}:6`); s.line('bass', bar, chug(hookBass[k])); s.chord(bar, 0, spell[hookRoots[k]]);
    rock(bar, i, 'X.x.X.x.X.x.X.x.'); s.line('lead', bar, hook[i]);
    if (start === 36) s.line('clean', bar, hook[i], { up: -12 });
    if (i === 7) fill(bar);
  });
  every(28, 8, (bar, i) => {
    const k = Math.floor(i / 2); s.chord(bar, 0, ['A3 C4 E4', 'C4 E4 G4', 'G3 B3 D4', 'B3 D#4 F#4'][k]);
    s.line('clean', bar, ['A3:2 E4:2 A4:2 C5:2 B4:2 A4:2 E4:4', 'G3:2 E4:2 G4:2 C5:2 B4:2 G4:2 E4:4', 'G3:2 D4:2 G4:2 B4:2 A4:2 G4:2 D4:4', 'B3:2 F#4:2 B4:2 D#5:2 C#5:2 B4:2 F#4:4'][k]);
    s.line('bass', bar, ['A1:16', 'C2:16', 'G1:16', 'B1:16'][k], { vel: 0.7 });
    s.hits('kick', bar, 'X.........x.....'); s.hits('snare', bar, '........X.......'); s.hits('hats', bar, 'x...x...x...x...');
    if (i > 5) { power(bar, 'B1:16'); s.hits('toms', bar, i === 6 ? 'x..x..x.x..x..x.' : 'xxxxxxxxXXXXXXXX', { tone: 110 }); }
  });
  s.add('fx', s.at(33), s.at(36) - s.at(33), null, 1);
  every(44, 4, (bar, i) => { power(bar, riff[i % 2]); s.line('bass', bar, low[i % 2]); rock(bar, i, 'X.x.X.x.X.x.X.x.'); s.chord(bar, 0, spell.E2); if (i === 0) s.add('crash', s.at(bar), 0, null, 1); if (i === 3) fill(bar); });
  power(s.bars, 'E2:16'); s.line('bass', s.bars, 'E1:16'); s.hits('kick', s.bars, 'X'); s.hits('snare', s.bars, 'X'); s.add('crash', s.at(s.bars), 0, null, 1);
  return s;
}

/** Synth-pop: running arpeggios, gated drums, a homesick tune that lifts a whole step at the end. */
function postcardFromPluto() {
  const s = new Song({ slug: 'postcard-from-pluto', title: 'Postcard from Pluto', bpm: 116, seed: 66, sections: [['intro', 4], ['verse', 8], ['build', 4], ['hook', 8], ['break', 4], ['hook', 8], ['outro', 4]] });
  s.room = { seconds: 2, dark: 6800 };
  s.bus('kick', { voice: 'kick', level: -17, loose: 0, sound: { low: 50, high: 200, len: 0.24, click: 0.5, drive: 2 } });
  s.bus('snare', { voice: 'snare', level: -19, loose: 0.001, reverb: 0.34, sound: { tone: 180, len: 0.19, body: 0.7, snap: 1, bright: 4600 } });
  s.bus('hats', { voice: 'hat', level: -30, loose: 0.002, sound: { len: 0.035, pan: 0.2 } });
  s.bus('crash', { voice: 'crash', level: -29, reverb: 0.2 });
  s.bus('toms', { voice: 'tom', level: -23, reverb: 0.3, sound: { len: 0.2, fall: 0.8 } });
  s.bus('bass', { voice: 'synth', level: -18.5, drive: 1.1, duck: 0.5, duckTime: 0.08, loose: 0.001, sound: { wave: 'square', sub: 0.7, a: 0.003, d: 0.14, s: 0.4, r: 0.04, cutoff: 380, env: 2.2, fd: 0.08, q: 1.2 } });
  s.bus('arp', { voice: 'synth', level: -25, duck: 0.4, reverb: 0.2, delay: 0.28, hp: 280, loose: 0.001, sound: { wave: 'square', a: 0.002, d: 0.12, s: 0.2, r: 0.08, cutoff: 1100, env: 1.8, fd: 0.09, q: 1.6, pan: -0.3 }, sweep: opening([[0, s.at(4), 700, 8000]]) });
  s.bus('pad', { voice: 'synth', level: -24.5, duck: 0.6, duckTime: 0.13, chorus: 0.35, reverb: 0.35, hp: 220, sound: { wave: 'saw', voices: 5, detune: 14, width: 1, a: 0.18, d: 1.5, s: 0.85, r: 0.4, cutoff: 2300 } });
  s.bus('lead', { voice: 'synth', level: -19.5, reverb: 0.24, delay: 0.24, hp: 260, loose: 0.003, sound: { wave: 'saw', voices: 5, detune: 17, width: 0.55, sub: 0.2, a: 0.01, d: 0.6, s: 0.75, r: 0.14, cutoff: 3400, env: 0.8, fd: 0.2, vib: 0.18, slide: -0.4 } });
  s.bus('bell', { voice: 'fm', level: -27, reverb: 0.4, delay: 0.3, hp: 500, sound: { ratio: 7, index: 0.5, indexDecay: 0.15, tine: 0, body: 1.2, r: 0.5, pan: 0.35 } });
  s.bus('fx', { voice: 'riser', level: -30, reverb: 0.3 });

  const verse = [['A3 C#4 F#4', 'D2'], ['A3 D4 F#4', 'B1'], ['B3 D4 F#4', 'G1'], ['Bb3 D4 E4', 'G1']];
  const chorus = [['B3 D4 G4', 'G1'], ['A3 C#4 E4', 'A1'], ['A3 C#4 F#4', 'F#1'], ['B3 D4 F#4', 'B1'], ['B3 D4 G4', 'G1'], ['A3 C#4 E4', 'A1'], ['A3 D4 F#4', 'F#1'], ['Bb3 D4 E4', 'G1']];
  const hook = ['D5:3 E5:3 G5:4 D5:2 B4:4', 'C#5:3 D5:3 E5:4 C#5:2 A4:4', 'A4:3 C#5:3 E5:4 F#5:2 E5:4', 'D5:6 B4:2 F#5:8', 'G5:3 F#5:3 D5:4 B4:2 D5:4', 'E5:3 F#5:3 E5:4 C#5:2 A4:4', 'F#5:3 A5:3 F#5:4 D5:2 D5:4', 'E5:6 D5:2 Bb4:8'];
  const octaves = (root) => Array(4).fill(`${root}:2 ${root.slice(0, -1)}${Number(root.at(-1)) + 1}:2`).join(' ');
  const harmony = (bar, [notes, root], { up = 0, pad = true, bass = true } = {}) => {
    s.chord(bar, 0, notes, up);
    if (pad) s.comp('pad', bar, notes, [[0, 15, 0.8]], { up, strum: 0 });
    if (bass) s.line('bass', bar, octaves(root), { up });
    const n = notes.split(' '), high = `${n[0].slice(0, -1)}${Number(n[0].at(-1)) + 1}`;
    s.line('arp', bar, [0, 1, 2, 3, 2, 1, 2, 3, 0, 1, 2, 3, 2, 3, 2, 1].map((k) => `${[...n, high][k]}:1`).join(' '), { up: up + 12, vel: 0.75 });
  };
  const beat = (bar, i) => { s.hits('kick', bar, i % 2 ? 'X.....x.X.x.....' : 'X.......X.x.....'); s.hits('snare', bar, '....X.......X...'); s.hits('hats', bar, 'x.o.x.o.x.o.x.oo'); };
  const fill = (bar) => { s.hits('toms', bar, '........x.x.....', { tone: 210, pan: -0.5 }); s.hits('toms', bar, '............x.x.', { tone: 130, pan: 0.5 }); };

  every(0, 4, (bar, i) => { harmony(bar, verse[i], { pad: i > 1, bass: false }); s.hits('kick', bar, i > 1 ? 'X...X...X...X...' : '................'); });
  s.add('fx', s.at(2), s.at(4) - s.at(2), null, 0.8); fill(3);
  every(4, 8, (bar, i) => { harmony(bar, verse[i % 4], { pad: i > 3 }); beat(bar, i); s.line('bell', bar, ['F#5:4 A5:4 C#6:8', 'D6:4 B5:4 F#5:8', 'B5:4 D6:4 F#6:8', 'E6:4 D6:4 Bb5:8'][i % 4]); });
  every(12, 4, (bar, i) => {
    harmony(bar, [['B3 D4 F#4', 'G1'], ['A3 C#4 E4', 'A1'], ['B3 D4 F#4', 'B1'], ['A3 C#4 E4', 'A1']][i]); s.hits('kick', bar, 'X...X...X...X...');
    s.hits('snare', bar, ['x...x...x...x...', 'x...x...x...x...', 'x.x.x.x.x.x.x.x.', 'xxxxxxxxXXXX....'][i]);
    s.line('bell', bar, ['D6:8 B5:8', 'C#6:8 A5:8', 'F#6:8 D6:8', 'E6:16'][i]);
  });
  s.add('fx', s.at(12), s.at(16) - s.at(12), null, 1);
  for (const [start, up] of [[16, 0], [28, 2]]) every(start, 8, (bar, i) => {
    if (i % 4 === 0) s.add('crash', s.at(bar), 0, null, 1);
    harmony(bar, chorus[i], { up }); beat(bar, i); s.line('lead', bar, hook[i], { up }); if (up) s.line('bell', bar, hook[i], { up: up + 12, vel: 0.7 });
    if (i === 7) fill(bar);
  });
  every(24, 4, (bar, i) => {
    harmony(bar, [['B3 D4 G4', 'G1'], ['Bb3 D4 G4', 'G1'], ['A3 D4 F#4', 'D2'], ['B3 D#4 F#4', 'B1']][i], { bass: i > 1 });
    s.line('bell', bar, ['D6:4 B5:4 G5:8', 'D6:4 Bb5:4 G5:8', 'F#6:4 D6:4 A5:8', 'F#6:4 D#6:4 B5:8'][i], { vel: 0.9 });
    if (i > 1) s.hits('snare', bar, i === 2 ? 'x...x...x...x...' : 'x.x.x.x.xxxxXX..');
  });
  s.add('fx', s.at(25), s.at(28) - s.at(25), null, 1);
  every(36, 4, (bar, i) => { harmony(bar, [['B3 D4 G4', 'G1'], ['A3 C#4 E4', 'A1'], ['B3 D4 G4', 'G1'], ['Bb3 D4 E4', 'G1']][i], { up: 2 }); beat(bar, i); s.line('bell', bar, ['D6:4 E6:4 G6:8', 'C#6:4 E6:4 A5:8', 'D6:4 B5:4 G5:8', 'E6:4 D6:4 Bb5:8'][i], { up: 2 }); });
  s.chord(s.bars, 0, 'A3 D4 F#4 A4', 2); s.comp('pad', s.bars, 'A3 D4 F#4 A4', [[0, 14, 0.8]], { up: 2 }); s.line('bass', s.bars, 'D2:16', { up: 2 }); s.hits('kick', s.bars, 'X'); s.line('bell', s.bars, 'F#5:4 A5:4 D6:8', { up: 2 });
  return s;
}

export const TRACKS = { 'sunday-crates': sundayCrates, 'doorbell-disco': doorbellDisco, 'mango-tax': mangoTax, 'slow-elevator': slowElevator, 'kick-the-vending-machine': vendingMachine, 'postcard-from-pluto': postcardFromPluto };
