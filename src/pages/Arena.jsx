import { Link } from 'react-router-dom';
import { Halftone } from '../components/Art.jsx';
import ContestTicket from '../components/ContestTicket.jsx';
import { PlayIcon } from '../components/Icons.jsx';
import { Bone, ErrorState } from '../components/States.jsx';
import { Poster } from '../components/Video.jsx';
import { useAuth } from '../lib/auth.jsx';
import { duration, number } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Arena() {
  usePageTitle('The Arena');
  const { user } = useAuth();
  const { data, error, reload } = useApi('/arena');
  const contests = data?.contests ?? [];
  const live = contests.filter((c) => c.state === 'open' || c.state === 'upcoming');
  const past = contests.filter((c) => c.state === 'checking' || c.state === 'closed');

  return (
    <>
      <section className="band on-blue arena-head">
        <NoteFall />
        <div>
          <h1 className="huge">The Arena</h1>
          <p className="lead">A free music game. Tap the notes in time with a real song, and try to beat everyone's best score.</p>
          {user?.bestScore > 0 && <p className="arena-best"><b>{number(user.bestScore)}</b> your best score</p>}
        </div>
      </section>
      <section className="band">
        <Halftone color="var(--blue)" />
        {error ? <ErrorState error={error} onRetry={reload} what="the Arena" /> : !data ? <ul className="songs" aria-busy="true">{[1, 2, 3].map((n) => <li key={n}><Bone h={96} /></li>)}</ul> : (
          <>
            {live.length > 0 && <div className="tickets">{live.map((c) => <ContestTicket key={c.id} contest={c} />)}</div>}
            <h2 className="title">Play a song</h2>
            {data.playable.length === 0
              ? <div className="state"><p>No songs are ready to play yet. A song shows up here once its artist adds a video and leaves the Arena switched on.</p><Link className="btn" to="/studio/upload">Upload a video</Link></div>
              : <ul className="songs">{data.playable.map((v) => (
                <li key={v.id}>
                  <Link to={`/arena/play/${v.id}`}>
                    <span className="songs-pic"><Poster video={v} /></span>
                    <span className="songs-words"><b>{v.title}</b><span className="quiet">{v.artist.displayName} · {duration(v.durationMs)}</span></span>
                    <span className="songs-go"><PlayIcon size={22} />Play</span>
                  </Link>
                </li>
              ))}</ul>}
          </>
        )}
      </section>
      <section className="band on-yellow">
        <h2 className="title">How it works</h2>
        <ol className="steps">
          <li><b>Tap on the beat</b>Tap a lane when its record hits the line. The closer to the beat, the more points.</li>
          <li><b>Our server keeps score</b>Your phone sends your taps, never a score. The server plays them back and works it out itself.</li>
          <li><b>Get on the board</b>Anyone can play. Sign up free and your best score gets a place. It never costs anything.</li>
        </ol>
        <Link className="link" to="/rules">Read the full rules</Link>
      </section>
      {past.length > 0 && <section className="band"><h2 className="title">Finished contests</h2><div className="tickets">{past.map((c) => <ContestTicket key={c.id} contest={c} level="h3" />)}</div></section>}
    </>
  );
}

/** Three lanes with notes coming down to the line. */
function NoteFall() {
  return (
    <svg className="notefall" viewBox="0 0 360 420" aria-hidden="true" focusable="false">
      <path d="M96 0h168l96 420H0Z" style={{ fill: 'var(--ink)' }} />
      <path d="M152 0 120 420M208 0l32 420" style={{ stroke: 'var(--paper)' }} strokeWidth="2" opacity="0.35" />
      <path d="M16 348h328" style={{ stroke: 'var(--paper)' }} strokeWidth="6" />
      {[[124, 60, 15, 'yellow'], [180, 120, 18, 'pink'], [238, 178, 21, 'red'], [96, 232, 24, 'yellow'], [180, 286, 28, 'pink']].map(([x, y, r, c]) => (
        <g key={y}><ellipse cx={x} cy={y + r * 0.35} rx={r * 1.25} ry={r * 0.72} style={{ fill: 'var(--paper)' }} opacity="0.3" /><ellipse cx={x} cy={y} rx={r * 1.25} ry={r * 0.72} style={{ fill: `var(--${c})` }} /><ellipse cx={x} cy={y - r * 0.12} rx={r * 0.7} ry={r * 0.32} style={{ fill: 'var(--paper)' }} opacity="0.55" /></g>
      ))}
      <ellipse cx="288" cy="348" rx="52" ry="30" fill="none" style={{ stroke: 'var(--red)' }} strokeWidth="5" /><ellipse cx="288" cy="348" rx="36" ry="21" style={{ fill: 'var(--red)' }} />
    </svg>
  );
}
