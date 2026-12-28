import { Suspense, lazy, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Field, FormError, useSubmit } from '../../components/Form.jsx';
import { PlayIcon } from '../../components/Icons.jsx';
import { ErrorState, PageBones } from '../../components/States.jsx';
import { toast } from '../../components/Toast.jsx';
import { Poster } from '../../components/Video.jsx';
import { ago, duration, genreName, number, percent } from '../../lib/format.js';
import { useApi } from '../../lib/useApi.js';
import { usePageTitle } from '../../lib/usePageTitle.js';

const VideoPlayer = lazy(() => import('../../components/VideoPlayer.jsx'));
const REASON = { copyright: 'Copyright takedown request', sexual: 'Sexual content', violence: 'Violence', hate: 'Hate or bullying', spam: 'Spam or a trick', other: 'Something else' };

export default function Queue() {
  usePageTitle('To check');
  const { data, error, reload } = useApi('/admin/queue');
  if (error) return <ErrorState error={error} onRetry={reload} what="the list" />;
  if (!data) return <PageBones />;
  const { videos, reports, rounds, counts } = data;
  return (
    <>
      <h1 className="title">To check</h1>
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

/** One thing to decide: a yes, or a no that asks why. */
function Item({ path, yes, no, ask, onDone, children }) {
  const [asking, setAsking] = useState(false);
  const run = async (action, reason) => { await api.post(`${path}/${action}`, { reason }); toast('Done.'); onDone(); };
  const agree = useSubmit(() => run(yes[0]));
  const refuse = useSubmit((f) => run(no[0], f.reason));
  return (
    <li className="queue-item">
      <div className="stack">{children}</div>
      <FormError error={agree.error} />
      {asking ? (
        <form className="stack" onSubmit={refuse.submit}>
          <Field label={ask} name="reason" as="textarea" maxLength={500} autoFocus error={refuse.error} hint="You can leave it empty." />
          <FormError error={refuse.error} fields={['reason']} />
          <div className="row"><button className="btn btn-red" disabled={refuse.busy}>{no[1]}</button><button type="button" className="link" onClick={() => setAsking(false)}>Go back</button></div>
        </form>
      ) : <div className="row"><button type="button" className="btn" disabled={agree.busy} onClick={agree.submit}>{yes[1]}</button><button type="button" className="btn btn-paper" onClick={() => setAsking(true)}>{no[1]}</button></div>}
    </li>
  );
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
