import { useEffect, useRef, useState } from 'react';
import { LOOKS } from '../../shared/arena/looks.js';

const number = (n) => new Intl.NumberFormat('en-US').format(n);
const TOO_MANY_TAPS = 'Extra taps took your points away. Tap only when a record hits the line.';
const OFF_BEAT_MS = 25;               // closer than this, a fix would change nothing you can feel

function headline({ accuracy, maxCombo, missed, stray }) {
  if (accuracy === 10_000) return 'Perfect. Every note.';
  if (missed === 0 && stray === 0) return "You didn't miss a note";
  if (accuracy >= 9000) return 'You were on fire';
  if (accuracy >= 7000) return 'Great playing';
  if (accuracy >= 4500) return "You're getting it";
  return maxCombo >= 5 ? `${maxCombo} in a row. Go again` : 'The next one will feel easier';
}

export default function Results({ answer, offBeat, video, contestId, user, look, onLook, onAgain, onExit, onSignUp, onShare, onFixTiming, onCheckTiming }) {
  const { result: r, ranked, rank, best, underReview, newLooks, wouldRank, triesLeft } = answer;
  const top = useRef(null), [fixed, setFixed] = useState(false);
  useEffect(() => { top.current.focus({ preventScroll: true }); }, []);
  const place = contestId ? 'in this contest' : 'on this song', late = offBeat > 0;
  const steady = Math.abs(offBeat ?? 0) >= OFF_BEAT_MS && r.stray * 4 < r.perfect + r.great + r.good;       // drumming says nothing about timing
  const lost = !fixed && offBeat === null && r.missed > 8 && r.stray > 8;             // tapping a lot but never on a note
  const spent = contestId && triesLeft === 0;

  return (
    <section className="arena-page arena-results" aria-label="Your result">
      {video.posterUrl && <img className="arena-cover" src={video.posterUrl} alt="" />}
      <p className="arena-credit"><b>{video.title}</b> by {video.artist.displayName}</p>
      <h2 ref={top} tabIndex={-1}><span className="arena-said">{headline(r)}</span><span className="arena-score">{number(r.score)}</span><span className="sr"> points</span></h2>

      {underReview && <p className="arena-strip">Your timing was so steady that a person will check this round before it goes on the board. You don't need to do anything.</p>}
      {ranked && <p className="arena-strip"><b>Number {number(rank)}</b> {place}{best > r.score ? `, with your best of ${number(best)}` : ''}</p>}
      {user && !ranked && !underReview && <p className="arena-strip">{r.score === 0 ? (r.maxCombo > 0 ? TOO_MANY_TAPS : 'A round needs at least one hit to go on the board.') : contestId ? "This round isn't on the contest board, but it was fun." : "This account doesn't show on public boards."}</p>}
      {!user && <p className="arena-strip">{r.score === 0 && r.maxCombo > 0 ? TOO_MANY_TAPS : wouldRank ? <><b>That would be number {number(wouldRank)}</b> on this song. Sign up and your next round counts.</> : 'This was practice. Sign up and your next round counts.'}</p>}
      {newLooks.map((id) => <p key={id} className="arena-strip arena-new"><span>You won a new color style for the game: <b>{LOOKS.find((l) => l.id === id)?.name}</b></span>{look === id ? <span role="status">It's on. Play again to see it.</span> : <button type="button" className="btn btn-small" onClick={() => onLook(id)}>Use it</button>}</p>)}

      <dl className="arena-facts">
        <div><dt>Accuracy</dt><dd>{(r.accuracy / 100).toFixed(r.accuracy % 100 ? 1 : 0)}%</dd></div>
        <div><dt>Most in a row</dt><dd>{number(r.maxCombo)}</dd></div>
      </dl>
      <div className="arena-buttons">
        {!user && onSignUp && <button type="button" className="btn btn-red btn-wide" onClick={onSignUp}>Sign up free</button>}
        {spent ? <p className="arena-tip btn-wide">That was your last try today. Come back tomorrow for more.</p>
          : <button type="button" className="btn btn-wide" onClick={onAgain}>Play again{contestId && triesLeft !== undefined ? ` (${triesLeft} left today)` : ''}</button>}
        <div className="arena-pair">
          {onShare && <button type="button" className="btn btn-paper" onClick={() => onShare(answer)}>Share my score</button>}
          <button type="button" className="btn btn-paper" onClick={onExit}>{contestId ? 'See the board' : 'Other songs'}</button>
        </div>
      </div>

      {(fixed || steady) && (
        <div className="arena-tip" role="status">
          {fixed ? <p>Done. The notes now fit your taps.</p> : <><p>You tap a little {late ? 'late' : 'early'} every time. That can be the sound on this device, not you.</p><button type="button" onClick={() => { onFixTiming(); setFixed(true); }}>Fit the notes to me</button></>}
        </div>
      )}
      {lost && <div className="arena-tip"><p>Your taps and the notes didn't line up. Wireless earphones can make the sound late.</p><button type="button" onClick={onCheckTiming}>Check the timing</button></div>}

      <dl className="arena-counts">
        {[['Perfect', r.perfect], ['Great', r.great], ['Good', r.good], ['Missed', r.missed]].map(([name, n]) => <div key={name}><dt>{name}</dt><dd>{number(n)}</dd></div>)}
      </dl>
    </section>
  );
}
