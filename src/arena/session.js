import { Judge, GOOD_MS, tapAllowed } from '../../shared/arena/score.js';

const BEAT_MS = 1500;                 // how often taps are sent
const SETTLE_MS = 120;                // a touch can reach the page this much after it happened
const AGAIN_MS = 2000, RETRY_MS = 600;  // no answer yet (sooner would swamp a slow server), or asking failed

/**
 * One round as the phone sees it: judges taps with the server's own rules, sends them in small beats and keeps
 * trying through a bad connection. All times are milliseconds from the start of the clip.
 * onOver(message) is called once if the round can't go on.
 */
export class RoundSession {
  constructor(api, round, { onOver = () => {} } = {}) {
    Object.assign(this, { api, onOver, id: round.roundId, durationMs: round.durationMs, revealedMs: round.revealedMs });
    this.notes = [...round.notes]; this.taps = []; this.judge = new Judge(this.notes);
    this.sentTaps = 0; this.sentUpTo = 0; this.settled = 0; this.seq = 0;
    this.sending = null; this.over = false; this.offline = false;
  }

  start() { return this.#post('start', {}); }

  /** Returns the judge's answer, or null when the tap is a finger bounce or faster than hands can go. */
  tap(t, lane) {
    if (this.over) return null;
    t = Math.max(Math.round(t), this.sentUpTo + 1, this.settled, this.taps.at(-1)?.[0] ?? 0);
    if (t > this.durationMs || !tapAllowed(this.taps, t, lane)) return null;
    this.taps.push([t, lane]);
    return { ...this.judge.tap(t, lane), t };
  }

  /** Call every frame with the song's position. Returns notes that were just missed. */
  tick(t) {
    if (this.over) return [];
    this.settled = Math.max(this.settled, Math.min(this.durationMs, Math.floor(t) - SETTLE_MS));
    if (!this.sending && this.settled - this.sentUpTo >= BEAT_MS) this.sending = this.#beat().finally(() => { this.sending = null; });
    return this.judge.advance(this.settled);
  }

  async #beat() {
    const answer = await this.#post('beat', { seq: ++this.seq, ...this.#take(this.settled) });
    if (!answer) return;
    this.revealedMs = answer.revealedMs; this.notes.push(...answer.notes);
    const late = answer.notes.length && answer.notes[0][0] - GOOD_MS <= (this.taps.at(-1)?.[0] ?? -Infinity);
    if (!late) return this.judge.addNotes(answer.notes);
    // Notes for a moment already tapped (the connection was away): judge it all again, as the server will.
    this.judge = new Judge(this.notes);
    for (const [t, lane] of this.taps) this.judge.tap(t, lane);
  }

  #take(upTo) {
    const inputs = this.taps.slice(this.sentTaps);
    this.sentTaps = this.taps.length; this.sentUpTo = Math.max(upTo, inputs.at(-1)?.[0] ?? 0);
    return { upTo: this.sentUpTo, inputs };
  }

  /** Call when the whole clip has played. Resolves to the server's result, or null if the round is over. */
  async finish() {
    await this.sending;
    this.judge.advance(Infinity);
    return this.#post('finish', this.#take(this.durationMs));
  }

  /**
   * Asks until there is an answer, and takes the first to arrive. On a slow line the same request goes out again
   * while the first may still be on its way: the server never counts one twice.
   */
  #post(step, body) {
    return new Promise((done) => {
      const asked = []; let next, answered = false;
      const end = (answer, from) => { answered = true; clearTimeout(next); for (const a of asked) if (a !== from) a.abort(); done(answer); };
      const ask = async () => {
        if (this.over) return end(null);
        const abort = new AbortController(); asked.push(abort);
        next = setTimeout(ask, AGAIN_MS);
        try {
          const answer = await this.api.post(`/arena/rounds/${this.id}/${step}`, body, { signal: abort.signal });
          if (answered) return;
          this.offline = false; end(answer, abort);
        } catch (err) {
          if (answered) return;
          if (err.code === 'already_started' && asked.length > 1) return end({});       // an earlier try got there, but its answer didn't get back
          if (err.status >= 400 && err.status < 500) { this.stop(); end(null); return this.onOver(err.message); }
          this.offline = true;
          if (abort === asked.at(-1)) { clearTimeout(next); next = setTimeout(ask, RETRY_MS); }
        }
      };
      ask();
    });
  }

  stop() { this.over = true; }
}
