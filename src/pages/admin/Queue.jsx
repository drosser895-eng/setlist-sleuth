import { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import { PlayIcon } from '../../components/Icons.jsx';
import { ErrorState, PageBones } from '../../components/States.jsx';
import { Poster } from '../../components/Video.jsx';
import { ago, dateTime, duration, genreName, number, percent } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';
import Item from './Item.jsx';

const VideoPlayer = lazy(() => import('../../components/VideoPlayer.jsx'));
const REASON = { copyright: 'Copyright takedown request', sexual: 'Sexual content', violence: 'Violence', hate: 'Hate or bullying', spam: 'Spam or a trick', other: 'Something else' };

export default function Queue() {
  usePageTitle('To check');
  const { data, error, reload } = useApi('/admin/queue');
  if (error) return <ErrorState error={error} onRetry={reload} what="the list" />;
  if (!data) return <PageBones />;
  const { videos, reports, rounds, contests, counts } = data;
  return (
    <>
      <h1 className="title">To check</h1>
      {contests.length > 0 && (
        <Section name="Contests that need winners" n={contests.length}>
          {contests.map((c) => (
            <li key={c.id} className="queue-item">
              <div className="stack"><h3>{c.title}</h3><p>Ended {dateTime(c.endsAt)}. Nobody wins until you have checked the top places.</p></div>
              <div className="row"><Link className="btn" to={`/admin/contests/${c.id}`}>Check the top places</Link></div>
            </li>
          ))}
        </Section>
      )}
      <Section name="First videos" n={counts.videos} none="No videos are waiting.">
        {videos.map((v) => (
          <Item key={v.id} onDone={reload} path={`/admin/videos/${v.id}`} yes={['approve', 'Put it live']} no={['reject', "Don't accept"]} ask="Why not? The artist reads this.">
            <Player video={v} />
            <h3>{v.title}</h3>
            <p><Link to={`/a/${v.artist.handle}`}>{v.artist.displayName}</Link> (@{v.artist.handle}) · {genreName(v.genre)} · {duration(v.durationMs)} · sent {ago(v.createdAt)}</p>
            {v.description && <p className="pre">{v.description}</p>}
          </Item>
        ))}
      </Section>
      <Section name="Reports" n={counts.reports} none="No open reports.">
        {reports.map((r) => (
          <Item key={r.id} onDone={reload} path={`/admin/reports/${r.id}`} yes={['dismiss', 'Leave it up']}
            no={['action', r.target === 'video' ? 'Take the video down' : 'Mark as dealt with']} ask={r.target === 'video' ? 'Why? The artist reads this.' : 'What did you do?'}>
            {r.video && <Player video={r.video} />}
            <h3>{REASON[r.reason]}</h3>
            <p>{r.video ? <Link to={`/v/${r.video.id}`}>{r.video.title}</Link> : r.artist ? <Link to={`/a/${r.artist.handle}`}>{r.artist.displayName}</Link> : 'It is already gone'}{r.video && ` by ${r.video.artist.displayName}, now ${r.video.status}`} · reported {ago(r.createdAt)}</p>
            {r.detail && <blockquote className="pre">{r.detail}</blockquote>}
            {r.claimant && <dl className="facts"><dt>From</dt><dd>{r.claimant.name}, <a href={`mailto:${r.claimant.email}`}>{r.claimant.email}</a></dd><dt>Their work</dt><dd className="pre">{r.claimant.work}</dd></dl>}
            {r.target === 'artist' && r.artist && <p>To close this account, use <Link to={`/admin/users?q=${r.artist.handle}`}>People</Link>.</p>}
          </Item>
        ))}
      </Section>
      <Section name="Rounds that look odd" n={counts.rounds} none="No rounds are waiting.">
        {rounds.map((r) => (
          <Item key={r.id} onDone={reload} path={`/admin/rounds/${r.id}`} yes={['clear', 'Looks fine, count it']} no={['refuse', "Don't count it"]} ask="Why? Only admins see this.">
            <h3>{number(r.score)} by @{r.handle}</h3>
            <p>{r.video ? r.video.title : 'A song that was taken down'}{r.contest && <> · <Link to={`/arena/c/${r.contest.id}`}>{r.contest.title}</Link></>} · {percent(r.accuracy)} · {ago(r.createdAt)}</p>
            <p>{r.reviewReason}</p>
          </Item>
        ))}
      </Section>
    </>
  );
}

function Section({ name, n, none, children }) {
  return <section className="queue"><h2>{name} <span className="tag">{number(n)}</span></h2>{n === 0 ? <p className="quiet">{none}</p> : <ul>{children}</ul>}</section>;
}

/** The video loads only when asked, so a long list stays light. */
function Player({ video }) {
  const [on, setOn] = useState(false);
  if (!video.streamUrl) return null;
  return (
    <div className="queue-player">
      {on ? <Suspense fallback={<Poster video={video} />}><VideoPlayer video={video} autoPlay /></Suspense>
        : <button type="button" onClick={() => setOn(true)}><Poster video={video} /><span className="btn"><PlayIcon />Play {video.title}</span></button>}
    </div>
  );
}
