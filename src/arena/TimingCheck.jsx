import { useEffect, useRef, useState } from 'react';
import { Sound } from './sound.js';
import { steadyOffset } from './settings.js';

const TICK_MS = 600, LISTEN = 4, TICKS = 16;

/** Taps along to a click, to learn how late the sound reaches this person's ears and fingers. */
export default function TimingCheck({ onSave, onClose }) {
  const [step, setStep] = useState('intro');                        // intro, tapping, saved, unsteady
  const [count, setCount] = useState(0);
  const run = useRef(null);
  useEffect(() => () => end(run.current), []);

  async function begin() {
    end(run.current);
    const sound = new Sound(), mine = run.current = { sound, errors: [], timer: 0 };
    await sound.unlock();
    if (run.current !== mine) return;
    sound.startsAt = sound.ctx.currentTime + 0.4;
    for (let i = 0; i < TICKS; i++) sound.tick(sound.startsAt + i * TICK_MS / 1000, i % 4 === 0);
    sound.sync(); setCount(0); setStep('tapping');
    mine.timer = setInterval(() => {
      sound.sync();
      if (sound.positionAt(performance.now()) < TICKS * TICK_MS + 300) return;
      const offset = steadyOffset(mine.errors, { min: 7, within: 90 });
      end(mine); run.current = null;
      if (offset === null) return setStep('unsteady');
      onSave(offset); setStep('saved');
    }, 50);
  }
  function tap(e) {
    const mine = run.current; if (!mine || e.repeat) return;
    const t = mine.sound.positionAt(Math.abs(performance.now() - e.timeStamp) < 500 ? e.timeStamp : performance.now());
    const n = Math.round((t - 80) / TICK_MS);                        // sound is late far more often than early
    setCount((c) => c + 1);
    if (n >= 2 && n < TICKS) mine.errors.push(t - n * TICK_MS);
  }

  const words = {
    intro: ['Does the sound feel late?', 'Wireless earphones can do that. Tap along to a few clicks and we will move the notes to match.'],
    tapping: ['Tap with the clicks', 'Listen first, then join in.'],
    saved: ['All set', 'The notes on this device now match what you hear.'],
    unsteady: ["We couldn't find your beat", 'Your taps were spread out. Try once more, and tap once for every click.'],
  }[step];
  return (
    <section className="arena-page arena-timing" role="dialog" aria-modal="true" aria-label="Timing check">
      <h2 className="big">{words[0]}</h2>
      <p className="lead">{words[1]}</p>
      {step === 'tapping' ? (
        <button key="tap" type="button" className="arena-tapper" autoFocus onPointerDown={tap} onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') tap(e); }}>{count < LISTEN ? 'Tap here' : count}</button>
      ) : (
        <div className="arena-buttons">
          {step !== 'saved' && <button key={step} type="button" className="btn btn-wide" autoFocus onClick={begin}>{step === 'intro' ? 'Start the clicks' : 'Try again'}</button>}
          <button type="button" className={`btn btn-wide${step === 'saved' ? '' : ' btn-paper'}`} onClick={onClose}>{step === 'saved' ? 'Play' : 'Back to the game'}</button>
        </div>
      )}
    </section>
  );
}
function end(run) { if (run) { clearInterval(run.timer); run.sound.close(); } }
