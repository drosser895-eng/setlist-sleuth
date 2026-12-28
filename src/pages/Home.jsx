import { Link } from 'react-router-dom';
import { BlazingMic, Halftone } from '../components/Art.jsx';
import ContestTicket from '../components/ContestTicket.jsx';
import { UploadIcon } from '../components/Icons.jsx';
import { ErrorState } from '../components/States.jsx';
import { GridBones, Poster, VideoGrid } from '../components/Video.jsx';
import { useAuth, withNext } from '../lib/auth.jsx';
import { GENRES, count } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Home() {
  usePageTitle();
  const { user } = useAuth();
  const newest = useApi('/videos?sort=new&limit=7');
  const top = useApi('/videos?sort=top&limit=5');
  const arena = useApi('/arena');
  const contest = arena.data?.contests.find((c) => c.state === 'open') ?? arena.data?.contests.find((c) => c.state === 'upcoming');
  const watched = top.data?.videos.filter((v) => v.views > 0) ?? [];
  const videos = newest.data?.videos;

  return (
    <>
      <section className="hero on-yellow">
        <BlazingMic className="hero-art" />
        <div className="hero-words">
          <h1 className="huge"><span>Watch it. </span><span>Play it. </span><span>Tip the artist.</span></h1>
          <p className="lead">Free music videos from independent artists. Tap along to their songs in the Arena. Tips go straight to them, and we take nothing.</p>
          <div className="row">
            <Link to="/arena" className="btn">Play a song</Link>
            {!user && <Link to="/signup" className="btn btn-red">Sign up free</Link>}
          </div>
        </div>
      </section>

      {/* What comes below depends on whether a contest is on, so nothing is placed until that is known and nothing jumps. */}
      {!arena.data && !arena.error ? <section className="band"><GridBones n={3} feature /></section> : <>
      {contest && <section className="band on-red contest-band"><Halftone color="var(--yellow)" /><ContestTicket contest={contest} /></section>}

      <section className="band">
        <Halftone color={contest ? 'var(--red)' : 'var(--yellow)'} />
        <div className="head"><h2 className="title">Just in</h2>{newest.data?.total > 7 && <Link className="link" to="/search">See all {newest.data.total}</Link>}</div>
        {newest.error ? <ErrorState error={newest.error} onRetry={newest.reload} what="the videos" />
          : !videos ? <GridBones n={7} feature />
          : videos.length ? <VideoGrid videos={videos} feature eager={2} />
          : <FirstVideo />}
      </section>

      <section className="band on-pink">
        <h2 className="title">Pick a sound</h2>
        <ul className="chips genre-chips">{GENRES.filter(([id]) => id !== 'other').map(([id, name]) => <li key={id}><Link className="chip" to={`/search?genre=${id}`}>{name}</Link></li>)}</ul>
      </section>

      {watched.length > 2 && (
        <section className="band">
          <h2 className="title">Most watched</h2>
          <ol className="ranked">
            {watched.map((v, i) => (
              <li key={v.id}>
                <span className="ranked-n" aria-hidden="true">{i + 1}</span>
                <span className="ranked-pic"><Poster video={v} /></span>
                <span className="ranked-words">
                  <Link to={`/v/${v.id}`} state={{ play: true }}>{v.title}</Link>
                  <span className="quiet">{v.artist.displayName} · {count(v.views, 'view')}</span>
                </span>
              </li>
            ))}
          </ol>
        </section>
      )}

      <section className="band on-blue artists-band">
        <h2 className="big">You make music?</h2>
        <div className="stack">
          <p className="lead">Put your video up for free. Add your own tip link, like Ko-fi or PayPal, and fans pay you directly. BlazeTV never touches the money.</p>
          <Link to={user ? '/studio/upload' : withNext('/signup', '/studio/upload')} className="btn btn-yellow"><UploadIcon />Upload your video</Link>
        </div>
      </section>
      </>}
    </>
  );
}

function FirstVideo() {
  return (
    <div className="state">
      <h3 className="title">The stage is empty</h3>
      <p>No videos yet. Yours can be the first one people see here.</p>
      <Link to="/studio/upload" className="btn">Upload a video</Link>
    </div>
  );
}
