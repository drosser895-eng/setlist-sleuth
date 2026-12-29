import { useEffect, useRef, useState } from 'react';
import { LOOKS } from '../../shared/arena/looks.js';
import { Game } from './game.js';
import Results from './Results.jsx';
import TimingCheck from './TimingCheck.jsx';
import { readSettings, saveSettings } from './settings.js';
import './arena.css';

const paletteOf = (look) => (LOOKS.find((l) => l.id === look) ?? LOOKS[0]).palette;
const matches = (query) => window.matchMedia(query).matches;

/** The whole game, from "how to play" to the result. Everything that counts is decided by the server. */
export default function ArenaGame({ video, contestId: wanted = null, user, look = 'default', onLook, onDone, onExit, onSignUp, onShare }) {
  const field = useRef(null), canvas = useRef(null), game = useRef(null), go = useRef(null);
  const [{ phase, detail }, setPhase] = useState({ phase: 'loading' });
  const [settings, setSettings] = useState(readSettings);
  const [timing, setTiming] = useState(false);
  const [forFun, setForFun] = useState(false);                     // a contest that can't be entered can still be played
  const contestId = forFun ? null : wanted;
  const [keys] = useState(() => matches('(hover: hover) and (pointer: fine)'));
  const done = useRef(onDone); done.current = onDone;

  const change = (part) => { const next = saveSettings(part); setSettings(next); if (game.current) game.current.settings = next; };

  useEffect(() => {
    const g = game.current = new Game(canvas.current, {
      videoId: video.id, contestId, palette: paletteOf(look), keys, settings: readSettings(),
      calm: matches('(prefers-reduced-motion: reduce)'),
      onPhase: (name, more) => { setPhase({ phase: name, detail: more }); if (name === 'results') done.current?.(more.answer); },
    });
    if (video.posterUrl) { const img = new Image(); img.onload = () => g.setPicture(img); img.src = video.posterUrl; }

    const el = field.current, box = () => el.getBoundingClientRect();
    const down = (e) => g.pointerDown(e, box()), up = (e) => g.pointerUp(e), keyDown = (e) => g.keyDown(e), keyUp = (e) => g.keyUp(e), hold = (e) => e.preventDefault();
    el.addEventListener('pointerdown', down); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', keyDown); window.addEventListener('keyup', keyUp);
    for (const name of ['touchstart', 'touchmove', 'contextmenu', 'gesturestart']) el.addEventListener(name, hold, { passive: false });     // no scroll, zoom or magnifier
    document.documentElement.classList.add('arena-open');
    return () => {
      g.destroy(); document.documentElement.classList.remove('arena-open');
      window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); window.removeEventListener('keydown', keyDown); window.removeEventListener('keyup', keyUp);
    };
  }, [video.id, video.posterUrl, contestId, keys]);
  useEffect(() => { game.current.setPalette(paletteOf(look)); }, [look]);

  useEffect(() => { if (keys && phase === 'ready' && !timing) go.current?.focus({ preventScroll: true }); }, [keys, phase, timing]);

  const again = () => game.current.prepare();
  const first = phase === 'loading' || phase === 'ready', live = phase === 'counting' || phase === 'playing' || phase === 'adding';

  return (
    <div className="arena" data-phase={phase}>
      <div ref={field} className="arena-field"><canvas ref={canvas} aria-hidden="true" /></div>

      {(first || live) && (
        <header className="arena-top">
          {first && <p className="arena-song"><b>{video.title}</b><span>{video.artist.displayName}</span></p>}
          <button type="button" className="arena-x" aria-label="Leave the game" onClick={onExit}><Cross /></button>
        </header>
      )}

      {first && !timing && (
        <>
          <p className="arena-how"><b>Tap a lane when its record hits the line.</b>{keys && <span>Or use the A, S and D keys.</span>}<span>Tapping the wrong lane, or off the beat, costs you points.</span></p>
          <div className="arena-start">
            <p className="arena-kind">{contestId ? 'This round counts in the contest.' : user ? 'This round counts on the score board.' : 'This one is for practice. Sign up free to get on the score board.'}</p>
            <button ref={go} type="button" className="btn btn-yellow btn-wide arena-go" disabled={phase === 'loading'} onClick={() => game.current.begin()}>
              {phase === 'loading' ? 'Loading the song' : 'Start'}
            </button>
            <p className="arena-options">
              <button type="button" onClick={() => setTiming(true)}>Using wireless earphones?</button>
              {'vibrate' in navigator && !keys && <button type="button" aria-pressed={settings.buzz} onClick={() => change({ buzz: !settings.buzz })}>Vibration: {settings.buzz ? 'on' : 'off'}</button>}
            </p>
          </div>
        </>
      )}

      {timing && <TimingCheck onSave={(offset) => change({ offset })} onClose={() => { setTiming(false); if (phase === 'results') again(); }} />}

      {phase === 'results' && !timing && (
        <Results {...detail} video={video} contestId={contestId} user={user} look={look} onLook={onLook} onAgain={again} onExit={onExit} onSignUp={onSignUp} onShare={onShare}
          onFixTiming={() => change({ offset: settings.offset + detail.offBeat })} onCheckTiming={() => setTiming(true)} />
      )}

      {(phase === 'over' || phase === 'failed') && (
        <section className="arena-page arena-stopped" role="alert">
          <h2 className="big">{phase === 'over' ? 'That round stopped' : "Can't play right now"}</h2>
          <p className="lead">{detail.message}</p>
          <div className="arena-buttons">
            {detail.code === 'sign_in' && onSignUp && <button type="button" className="btn btn-wide" onClick={onSignUp}>Sign up free</button>}
            {!['sign_in', 'forbidden', 'not_found', 'conflict'].includes(detail.code) && <button type="button" className="btn btn-wide" autoFocus onClick={again}>{phase === 'over' ? 'Play again' : 'Try again'}</button>}
            {contestId && phase === 'failed' && detail.code !== 'not_found' && <button type="button" className={`btn btn-wide${detail.code === 'sign_in' ? ' btn-paper' : ''}`} onClick={() => setForFun(true)}>Play it for fun</button>}
            <button type="button" className="btn btn-paper btn-wide" onClick={onExit}>{contestId ? 'Back to the contest' : 'Pick another song'}</button>
          </div>
        </section>
      )}
    </div>
  );
}

const Cross = () => <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" aria-hidden="true"><path d="m5 5 14 14M19 5 5 19" /></svg>;
