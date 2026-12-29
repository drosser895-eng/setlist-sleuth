import { useEffect, useRef, useState } from 'react';
import './VideoPlayer.css';

const shortSide = (level) => Math.min(level.width, level.height);
const STOPPED = 'The video stopped loading. Check your connection, then try again.';
// Before someone presses play we load only the first few seconds, to save their data.
const WAITING_BUFFER = { maxBufferLength: 4, maxBufferSize: 0 }, PLAYING_BUFFER = { maxBufferLength: 30, maxBufferSize: 60_000_000 };
const AWAKE_MS = 3000;                 // the browser's own controls hide after about this long
const GONE = "This video can't be played any more. It may have been taken down.";

/**
 * Plays one video. iPhones play the stream themselves; every other browser uses hls.js, loaded only here.
 * onPlayedSeconds(total) counts seconds really played: jumping ahead or pausing adds nothing.
 */
export default function VideoPlayer({ video, autoPlay = false, muted = false, onPlayedSeconds }) {
  const element = useRef(null), hls = useRef(null), resumeAt = useRef(null), played = useRef({ total: 0, last: 0 });
  const wanted = useRef(autoPlay);                              // Play was pressed, perhaps before the player had loaded
  const picked = useRef(null);                                  // the level someone just chose, until it shows
  const report = useRef(onPlayedSeconds);
  report.current = onPlayedSeconds;
  const [attempt, setAttempt] = useState(0);
  const [qualities, setQualities] = useState([]);
  const [quality, setQuality] = useState('auto');
  const [awake, setAwake] = useState(false);                    // someone just moved, tapped or pressed a key here
  const sleep = useRef(0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(!autoPlay);
  const [waiting, setWaiting] = useState(autoPlay);
  const [error, setError] = useState(null);
  const { streamUrl } = video;

  useEffect(() => { played.current = { total: 0, last: 0 }; resumeAt.current = null; wanted.current = autoPlay; setQuality('auto'); setStarted(false); setPaused(!autoPlay); setWaiting(autoPlay); }, [video.id]);

  useEffect(() => {
    if (!streamUrl) return;
    const el = element.current;
    let left = false;
    const place = resumeAt.current;
    setError(null);
    const start = () => { 
      if (place ? !place.playing : !wanted.current) return;
      el.play().catch(() => { if (!left && el.paused) { setPaused(true); setWaiting(false); } });   // a browser may want a tap first
    };

    if (!window.MediaSource && el.canPlayType('application/vnd.apple.mpegurl')) {
      setQualities(video.qualities);
      el.src = streamUrl;
      if (place) el.addEventListener('loadedmetadata', () => { el.currentTime = place.time; }, { once: true });
      start();
    } else {
      import('hls.js/light').then(({ default: Hls }) => {
        if (left) return;
        if (!Hls.isSupported()) return setError("This browser can't play our videos. Update it, or open this page in Chrome, Safari or Firefox.");
        const player = new Hls({ capLevelToPlayerSize: true, startPosition: place?.time ?? -1, ...(el.paused ? WAITING_BUFFER : PLAYING_BUFFER) });
        hls.current = player;
        let repaired = false;
        player.on(Hls.Events.MANIFEST_PARSED, () => { setQualities(player.levels.map(shortSide)); start(); });
        // The browser goes on showing the old picture until told to look again at the same spot.
        player.on(Hls.Events.FRAG_BUFFERED, (_e, { frag }) => { if (frag.level === picked.current) { picked.current = null; el.currentTime = el.currentTime; } });
        player.on(Hls.Events.ERROR, (_e, data) => {
          if (!data.fatal) return;
          if (data.type === Hls.ErrorTypes.MEDIA_ERROR && !repaired) { repaired = true; return player.recoverMediaError(); }
          stop(data.response?.code === 404 ? GONE : STOPPED);
        });
        player.loadSource(streamUrl);
        player.attachMedia(el);
      }, () => { if (!left) stop(STOPPED); });
    }
    return () => { left = true; hls.current?.destroy(); hls.current = null; el.removeAttribute('src'); el.load(); };
  }, [streamUrl, attempt]);

  // Back online after an error: carry on without being asked.
  useEffect(() => {
    if (error !== STOPPED) return;
    window.addEventListener('online', retry);
    return () => window.removeEventListener('online', retry);
  }, [error]);

  useEffect(() => () => clearTimeout(sleep.current), []);
  function wake() { clearTimeout(sleep.current); setAwake(true); sleep.current = setTimeout(() => setAwake(false), AWAKE_MS); }

  function keepPlace(playing) { resumeAt.current = { time: element.current.currentTime, playing }; }
  function stop(message) { keepPlace(!element.current.paused); setWaiting(false); setError(message); }
  function retry() { resumeAt.current = { time: resumeAt.current?.time ?? 0, playing: true }; setQuality('auto'); setAttempt((n) => n + 1); }

  function play() {
    const el = element.current;
    wanted.current = true;
    setPaused(false); setWaiting(true);
    el.focus({ preventScroll: true });                          // the button is about to go; keyboard users stay in the player
    // If the player is still loading, start() above plays it as soon as it can.
    el.play().catch(() => { if (el.readyState > 0 && el.paused) { setPaused(true); setWaiting(false); } });
  }

  function choose(value) {
    setQuality(value);
    if (hls.current) {
      // Someone who picks a quality wants to see it now. nextLevel would first play what has loaded already, which near the end is everything.
      picked.current = value === 'auto' ? null : hls.current.levels.findIndex((l) => shortSide(l) === Number(value));
      if (value === 'auto') hls.current.nextLevel = -1;
      else hls.current.currentLevel = picked.current;
      return;
    }
    const el = element.current, wasPlaying = !el.paused, time = el.currentTime;
    el.src = value === 'auto' ? streamUrl : streamUrl.replace('master.m3u8', `${value}/index.m3u8`);
    el.addEventListener('loadedmetadata', () => { el.currentTime = time; if (wasPlaying) el.play().catch(() => {}); }, { once: true });
    el.load();
  }

  function onTime() {
    const p = played.current, now = element.current.currentTime, step = now - p.last;
    p.last = now;
    if (element.current.seeking || step <= 0 || step > 2) return;
    p.total += step;
    report.current?.(p.total);
  }

  return (
    <div className="btv-player" aria-busy={waiting || undefined} onPointerMove={wake} onPointerDown={wake} onKeyDown={wake}>
      <video ref={element} className="btv-player-video" poster={video.posterUrl ?? undefined} aria-label={`${video.title} by ${video.artist.displayName}`}
        controls={started && !error} tabIndex={0} playsInline muted={muted} preload="metadata"
        onPlay={() => { setPaused(false); if (hls.current) Object.assign(hls.current.config, PLAYING_BUFFER); }}
        onTimeUpdate={onTime} onSeeking={() => { played.current.last = element.current.currentTime; }}
        onWaiting={() => setWaiting(true)} onPlaying={() => { if (!started) wake(); setStarted(true); setPaused(false); setWaiting(false); }} onCanPlay={() => setWaiting(false)} onPause={() => { setPaused(true); setWaiting(false); }}
        onError={() => { if (!hls.current && element.current.currentSrc) stop(STOPPED); }} />
      {paused && streamUrl && !error && (
        <button type="button" className="btv-player-play" data-whole={!started || undefined} aria-label={`Play ${video.title}`} onClick={play}>
          <span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 4.5v15l12-7.5Z" fill="currentColor" /></svg></span>
        </button>
      )}
      {waiting && !error && <span className="btv-player-wait" role="status"><span className="btv-player-hidden">Loading</span></span>}
      {started && !error && qualities.length > 1 && (
        <label className="btv-player-quality" data-on={awake || paused || undefined}><span className="btv-player-hidden">Picture quality</span>
          <select value={quality} onChange={(e) => choose(e.target.value)}>
            <option value="auto">Auto quality</option>
            {[...qualities].sort((a, b) => a - b).map((q) => <option key={q} value={q}>{q}p</option>)}
          </select>
        </label>
      )}
      {(error || !streamUrl) && (
        <div className="btv-player-error" role="alert">
          <p>{error ?? "This video isn't ready to play yet. Come back in a few minutes."}</p>
          {error && <button type="button" onClick={retry}>Try again</button>}
        </div>
      )}
    </div>
  );
}
