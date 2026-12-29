import { api } from '../api.js';
import { Judge } from '../../shared/arena/score.js';
import { RoundSession } from './session.js';
import { Sound, loadClip } from './sound.js';
import { Stage } from './stage.js';
import { steadyOffset } from './settings.js';

const COUNT_MS = 700;                 // each of 3, 2, 1
const FRESH_MS = 8 * 60_000;          // a round waits ten minutes on the server; take a new one before that
const LANE_KEYS = { ArrowLeft: 0, KeyA: 0, ArrowDown: 1, KeyS: 1, ArrowRight: 2, KeyD: 2 };
const LEFT = "You left the game, so this round stopped. A round can't be paused, because that wouldn't be fair to other players.";
const NO_SOUND = "The sound didn't start. Close other apps that play sound, then try again.";

/** A short loop that plays itself behind the first screen, to show what to do. */
const DEMO = [[900, 0], [1500, 1], [2100, 2], [2700, 1], [3300, 0], [3600, 1], [3900, 2]], DEMO_MS = 4500;

/**
 * Runs the game on a canvas. Tells the page about each new phase through onPhase(phase, detail):
 * loading, ready, counting, playing, adding, results, over (the round stopped, with a message) and failed.
 */
export class Game {
  constructor(canvas, { videoId, contestId, palette, calm, keys, settings, onPhase }) {
    Object.assign(this, { videoId, contestId, calm, settings, onPhase, keys: keys ? ['A', 'S', 'D'] : null });
    this.stage = new Stage(canvas, { palette, calm });
    this.phase = null; this.fingers = new Map(); this.demoRound = -1;
    this.watch = new ResizeObserver(() => this.stage.resize()); this.watch.observe(canvas);
    this.frame = requestAnimationFrame(this.#loop);
    document.addEventListener('visibilitychange', this.#hidden);
    document.fonts?.load("700 40px 'Big Shoulders'").catch(() => {});
    this.prepare();
  }

  destroy() {
    cancelAnimationFrame(this.frame); this.watch.disconnect(); document.removeEventListener('visibilitychange', this.#hidden);
    this.phase = 'gone'; this.session?.stop(); this.sound?.close();
  }

  setPicture(img) { this.stage.setPicture(img); }
  setPalette(palette) { if (this.stage.palette !== palette) { this.stage.palette = palette; this.stage.resize(); } }
  #go(phase, detail) { if (this.phase === 'gone') return; this.phase = phase; this.onPhase(phase, detail); }

  /** Gets a round and its sound. */
  async prepare() {
    this.#go('loading'); this.round = null;
    const mine = (this.asking = Symbol('asking'));
    try {
      const round = await api.post('/arena/rounds', { videoId: this.videoId, ...(this.contestId ? { contestId: this.contestId } : {}) });
      const clip = await loadClip(round.audioUrl).catch(() => { throw new Error("The song didn't load. Check your connection and try again."); });
      if (this.asking !== mine || this.phase === 'gone') return;
      Object.assign(this, { round, clip, madeAt: performance.now() });
      this.#go('ready');
    } catch (err) { if (this.asking === mine) this.#go('failed', { message: err.message, code: err.code }); }
  }

  /** Call straight from a tap or key press, or the browser keeps the sound off. */
  async begin() {
    if (this.phase !== 'ready') return;
    this.sound ??= new Sound();
    const unlocked = this.sound.unlock();
    if (performance.now() - this.madeAt > FRESH_MS) { await this.prepare(); if (this.phase !== 'ready') return; }
    this.stage.reset(); this.notice = null;
    const session = this.session = new RoundSession(api, this.round, { onOver: (message) => this.#stop(message) });
    this.countFrom = performance.now();
    this.#go('counting');
    const wait = (ms) => new Promise((ok) => setTimeout(ok, Math.max(0, this.countFrom + ms - performance.now())));
    const ok = await Promise.race([unlocked.then(() => true, () => false), wait(2000).then(() => this.sound.ctx.state === 'running')]);
    if (this.session !== session || session.over) return;
    if (!ok) return this.#stop(NO_SOUND);
    await wait(COUNT_MS * 2);
    const slow = setTimeout(() => { this.notice = 'Connecting'; }, 1500);
    const started = session.over ? null : await session.start();     // the server's clock starts here, just before the music
    clearTimeout(slow); this.notice = null;
    if (!started || session.over || this.session !== session) return;
    this.sound.play(this.clip, Math.max(80, this.countFrom + COUNT_MS * 3 - performance.now()));
    this.#go('playing');
  }

  #stop(message) {
    if (!['counting', 'playing', 'adding'].includes(this.phase)) return;
    this.session.stop(); this.sound.stop();
    this.#go('over', { message });
  }

  #hidden = () => { if (document.hidden && ['counting', 'playing'].includes(this.phase)) this.#stop(LEFT); };

  async #finish() {
    this.#go('adding');
    const { session } = this, answer = await session.finish();
    if (!answer || this.session !== session) return;
    this.sound.stop();
    this.#go('results', { answer: { ...answer, roundId: session.id }, offBeat: steadyOffset(session.judge.errors) });
  }

  /* ---------- taps ---------- */

  /** A lane was pressed, at a moment on the page's clock. */
  press(lane, stamp) {
    const now = performance.now(), at = Math.abs(now - stamp) < 500 ? stamp : now, { stage, session } = this;
    if (this.phase !== 'playing') return;
    stage.press(lane, now);
    if (this.sound.shift === null) return;
    const t = this.sound.positionAt(at) - this.settings.offset, first = session.notes[0]?.[0] ?? 0;
    if (t < first - 400) return;                                     // warming up before the first note costs nothing
    const combo = session.judge.combo, r = session.tap(t, lane);
    if (!r) return;
    if (r.grade === 'bounce') return;
    if (r.grade === 'stray') { if (r.note) stage.miss(r.note.lane, now, combo >= 5); else if (combo >= 5) stage.brokeAt = now; return; }
    stage.hit(lane, { grade: r.grade, points: r.points, early: r.t < r.note.t }, now);
    if (this.settings.buzz) navigator.vibrate?.(r.grade === 'perfect' ? 14 : 8);
  }
  pointerDown(e, box) {
    if (!['counting', 'playing'].includes(this.phase)) return;
    const lane = this.stage.laneAt(e.clientX - box.left);
    this.fingers.set(e.pointerId, lane); this.#held(); this.press(lane, e.timeStamp);
  }
  pointerUp(e) { if (this.fingers.delete(e.pointerId)) this.#held(); }
  keyDown(e) {
    const lane = LANE_KEYS[e.code];
    if (lane === undefined || e.ctrlKey || e.metaKey || e.altKey || !['counting', 'playing'].includes(this.phase)) return;
    e.preventDefault(); if (e.repeat) return;
    this.fingers.set(e.code, lane); this.#held(); this.press(lane, e.timeStamp);
  }
  keyUp(e) { if (this.fingers.delete(e.code)) this.#held(); }
  #held() { const held = new Set(this.fingers.values()); this.stage.down = [0, 1, 2].map((l) => held.has(l)); }

  /* ---------- every frame ---------- */

  #loop = () => {
    this.frame = requestAnimationFrame(this.#loop);
    const now = performance.now(), { stage, session, phase } = this;
    if (phase === 'playing') {
      if (this.sound.ctx.state !== 'running') return this.#stop(LEFT); // a phone call, or another app took the sound
      this.sound.sync();
      const pos = this.sound.positionAt(now) - this.settings.offset, combo = session.judge.combo;
      for (const n of session.tick(pos)) stage.miss(n.lane, now, combo >= 5);
      stage.draw(now, {
        pos, notes: session.judge.notes, judge: session.judge, progress: pos / session.durationMs, keys: this.keys,
        notice: session.offline ? 'Finding your signal. Keep playing.' : null, count: pos < 0 ? 1 : null,
      });
      if (pos > session.durationMs + 150) this.#finish();
    } else if (phase === 'counting') {
      const n = Math.max(1, 3 - Math.floor((now - this.countFrom) / COUNT_MS));
      stage.draw(now, { pos: -5000, notes: [], judge: session.judge, count: n, notice: this.notice, keys: this.keys });
    } else if (phase === 'adding') {
      stage.draw(now, { pos: 1e9, notes: [], judge: session.judge, progress: 1, notice: session.offline ? 'Finding your signal' : 'Adding up your score' });
    } else if (phase === 'loading' || phase === 'ready') this.#demo(now);
  };

  #demo(now) {
    const pos = now % DEMO_MS, round = Math.floor(now / DEMO_MS), { stage } = this;
    if (round !== this.demoRound) { this.demoRound = round; this.demo = new Judge(DEMO); this.demoNext = 0; }
    while (this.demoNext < DEMO.length && DEMO[this.demoNext][0] <= pos) {
      const [t, lane] = DEMO[this.demoNext++]; if (pos - t > 200) continue;
      this.demo.tap(t, lane); stage.press(lane, now); stage.hit(lane, { grade: 'perfect', points: 100 }, now);
    }
    stage.draw(now, { pos, notes: this.demo.notes, judge: this.demo, hud: false, keys: this.keys });
  }
}
