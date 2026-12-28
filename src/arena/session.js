import { Judge, GOOD_MS, tapAllowed } from '../../shared/arena/score.js';

const BEAT_MS = 1500;                 // how often taps are sent
const SETTLE_MS = 120;                // a touch can reach the page this much after it happened
const ANSWER_MS = 4000, RETRY_MS = 600;
const pause = (ms) => new Promise((ok) => setTimeout(ok, ms));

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

  /** The same request again until it is answered: the server never counts one twice. */
  async #post(step, body) {
    while (!this.over) {
      const abort = new AbortController(), timer = setTimeout(() => abort.abort(), ANSWER_MS);
      try {
        const answer = await this.api.post(`/arena/rounds/${this.id}/${step}`, body, { signal: abort.signal });
        this.offline = false;
        return answer;
      } catch (err) {
        if (err.status >= 400 && err.status < 500) { this.stop(); this.onOver(err.message); return null; }
        this.offline = true;
      } finally { clearTimeout(timer); }
      await pause(RETRY_MS);
    }
    return null;
  }

  stop() { this.over = true; }
}
