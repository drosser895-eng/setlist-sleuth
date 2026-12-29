import { Suspense, lazy, useCallback, useRef } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import { api } from '../api.js';
import { ArenaIcon, FlagIcon } from '../components/Icons.jsx';
import ShareButton from '../components/ShareButton.jsx';
import { Bone, ErrorState, Missing } from '../components/States.jsx';
import TipButton from '../components/Tip.jsx';
import { GridBones, VideoGrid } from '../components/Video.jsx';
import { useAuth } from '../lib/auth.jsx';
import { ago, count, genreName } from '../lib/format.js';
import { statusOf } from '../lib/status.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const VideoPlayer = lazy(() => import('../components/VideoPlayer.jsx'));
const AdminVideo = lazy(() => import('./admin/AdminVideo.jsx'));
const COUNT_AFTER_S = 8;

export default function Watch() {
  const { id } = useParams();
  const { data, error, reload } = useApi(`/videos/${id}`);
  usePageTitle(data ? `${data.video.title} by ${data.artist.displayName}` : null);
  if (error?.status === 404) return <Missing title="This video isn't here">It may have been taken down, or the link is wrong.</Missing>;
  if (error) return <div className="band"><ErrorState error={error} onRetry={reload} what="this video" /></div>;
  if (!data) return <WatchBones />;
  return <Loaded key={id} {...data} onChange={reload} />;
}

function Loaded({ video, artist, more, viewToken, onChange }) {
  const { user } = useAuth();
  const cameHereToWatch = Boolean(useLocation().state?.play);
  const counted = useRef(false);
  const token = useRef(viewToken);
  token.current = viewToken;
  const onPlayedSeconds = useCallback((seconds) => {
    if (counted.current || !token.current || seconds < COUNT_AFTER_S) return;
    counted.current = true;
    api.post(`/videos/${video.id}/view`, { viewToken: token.current }).catch(() => { counted.current = false; });
  }, [video.id]);
  const mine = user?.handle === artist.handle;
  const shareProps = { title: video.title, text: `${video.title} by ${artist.displayName}`, path: `/v/${video.id}`, target: 'video', targetId: video.id };
  const canTip = artist.tipProviders.length > 0;
  const tall = video.height > video.width;

  return (
    <div className="watch-page">
      <div className="stage on-ink">
        <div className="stage-box" data-tall={tall || undefined}>
          <Suspense fallback={<img src={video.posterUrl} alt="" />}>
            <VideoPlayer video={video} autoPlay={cameHereToWatch} onPlayedSeconds={onPlayedSeconds} />
          </Suspense>
        </div>
      </div>
      {video.status && video.status !== 'live' && <p className="note watch-note"><b>Only the artist and our team can see this page.</b> {statusOf(video).text}</p>}
      <div className="band watch">
        <div className="watch-main">
          <h1 className="title">{video.title}</h1>
          <p className="watch-by"><Link to={`/a/${artist.handle}`}>{artist.displayName}</Link><span className="quiet">{count(video.views, 'view')}{video.publishedAt && ` · ${ago(video.publishedAt)}`}</span></p>
          <div className="watch-actions">
            {canTip && <TipButton artist={artist} className="watch-tip" shareProps={shareProps} />}
            <ShareButton {...shareProps} className={canTip ? 'btn-soft' : 'watch-tip'} />
            {video.arena && <Link className="btn btn-blue" to={`/arena/play/${video.id}`}><ArenaIcon />Play it as a game</Link>}
          </div>
          {!canTip && <p className="small quiet">{mine ? <>Fans can't tip you yet. <Link to="/studio/tips">Add your tip link</Link>.</> : `${artist.displayName} hasn't added a tip link yet. Sharing this video is the best way to help right now.`}</p>}
          <div className="watch-about">
            {video.description && <p className="pre">{video.description}</p>}
            <p className="row"><Link className="chip" to={`/search?genre=${video.genre}`}>{genreName(video.genre)}</Link>
              <Link className="link small" to={`/report?video=${video.id}`}><FlagIcon size={18} />Report this video</Link></p>
          </div>
        </div>
        {user?.role === 'admin' && <Suspense fallback={null}><AdminVideo video={video} onChange={onChange} /></Suspense>}
        {more.length > 0 && <aside className="watch-more"><h2 className="title">Watch next</h2><VideoGrid videos={more} /></aside>}
      </div>
    </div>
  );
}

function WatchBones() {
  return (
    <div className="watch-page" aria-busy="true"><span className="sr" role="status">Loading the video</span>
      <div className="stage on-ink"><div className="stage-box" /></div>
      <div className="band watch"><div className="watch-main stack"><Bone w="80%" h={40} /><Bone w="50%" /><Bone h={54} /><Bone h={54} /></div><div className="watch-more"><GridBones n={3} /></div></div>
    </div>
  );
}
