/** Plays one clip and knows, to a few milliseconds, which moment of it is being heard. */
export class Sound {
  constructor() {
    const Context = window.AudioContext ?? window.webkitAudioContext;
    this.ctx = new Context({ latencyHint: 'interactive' });
    this.gain = this.ctx.createGain(); this.gain.connect(this.ctx.destination);
    this.source = null; this.shift = null;
  }

  /** Must be called from a tap or a key press: browsers keep sound off until then. */
  async unlock() {
    if (navigator.audioSession) navigator.audioSession.type = 'playback';     // iPhones: play even with the ring switch off
    if (this.ctx.state !== 'running') await this.ctx.resume();
  }

  /** Starts the clip so that its first moment is inMs from now. */
  play(buffer, inMs) {
    this.stop();
    const { ctx, gain } = this, at = ctx.currentTime + inMs / 1000, end = at + buffer.duration;
    this.source = ctx.createBufferSource(); this.source.buffer = buffer; this.source.connect(gain);
    gain.gain.cancelScheduledValues(0);
    gain.gain.setValueAtTime(0, ctx.currentTime); gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(1, at + 0.03);
    gain.gain.setValueAtTime(1, Math.max(at + 0.03, end - 0.9)); gain.gain.linearRampToValueAtTime(0, end);
    this.source.start(at);
    this.startsAt = at; this.shift = null;
  }

  /** The song's position in ms heard at a moment on the page's clock (performance.now, event.timeStamp). */
  positionAt(when) { return when + this.shift; }

  /** Call every frame. The sound clock moves in steps, so its difference from the page's clock is smoothed. */
  sync() {
    const { ctx } = this, now = performance.now();
    const guess = (ctx.currentTime - (ctx.outputLatency || ctx.baseLatency || 0) - this.startsAt) * 1000 - now;
    const out = ctx.getOutputTimestamp?.();
    let shift = guess;
    if (out?.contextTime > 0 && out.performanceTime > 0) {
      const exact = (out.contextTime - this.startsAt) * 1000 - out.performanceTime;
      if (Math.abs(exact - guess) < 250) shift = exact;             // some browsers report nonsense here
    }
    this.shift = this.shift === null || Math.abs(shift - this.shift) > 60 ? shift : this.shift + (shift - this.shift) * 0.08;
  }

  /** A short tick at a moment on the sound clock, for the timing check. */
  tick(at, high) {
    const osc = this.ctx.createOscillator(), env = this.ctx.createGain();
    osc.frequency.value = high ? 1320 : 880;
    env.gain.setValueAtTime(0.5, at); env.gain.exponentialRampToValueAtTime(0.001, at + 0.07);
    osc.connect(env).connect(this.ctx.destination); osc.start(at); osc.stop(at + 0.08);
  }

  stop() { if (this.source) { try { this.source.stop(); } catch { /* it never started */ } this.source.disconnect(); this.source = null; } }
  close() { this.stop(); this.ctx.close().catch(() => {}); }
}

const clips = new Map();                                            // the last clip stays decoded, so "Play again" is instant
export function loadClip(url) {
  if (!clips.has(url)) {
    clips.clear();
    const clip = (async () => {
      const res = await fetch(url, { credentials: 'same-origin' });
      if (!res.ok) throw new Error(`sound ${res.status}`);
      const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
      return new Offline(2, 1, 48000).decodeAudioData(await res.arrayBuffer());
    })();
    clip.catch(() => clips.delete(url));
    clips.set(url, clip);
  }
  return clips.get(url);
}
