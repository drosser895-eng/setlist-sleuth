import { Suspense, lazy, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Toasts, toast } from '../components/Toast.jsx';
import { ErrorState, Missing } from '../components/States.jsx';
import { useAuth, withNext } from '../lib/auth.jsx';
import { number } from '../lib/format.js';
import { chooseLook, chosenLook } from '../lib/look.js';
import { share } from '../lib/share.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const ArenaGame = lazy(() => import('../arena/ArenaGame.jsx'));

export default function Play() {
  const { videoId } = useParams();
  const contestId = useSearchParams()[0].get('contest') ?? undefined;
  const { user, refresh } = useAuth();
  const navigate = useNavigate();
  const [look, setLook] = useState(null);                       // picked just now, on the result page
  const { data, error, reload } = useApi(`/videos/${videoId}`);
  const video = data?.video;
  usePageTitle(video ? `Play ${video.title}` : 'Play');
  // A guest who comes from a contest plays a practice round first; signing up brings them back here for a round that counts.
  const here = `/arena/play/${videoId}${contestId ? `?contest=${contestId}` : ''}`;

  if (error?.status === 404 || (video && !video.arena)) return <main><Missing title="This song can't be played">It may have been taken down, or its artist switched the Arena off. <Link to="/arena">Pick another song</Link>.</Missing></main>;
  if (error) return <main className="band"><ErrorState error={error} onRetry={reload} what="this song" /></main>;
  if (!video || user === undefined) return <Wait />;
  return (
    <main className="play">
      <h1 className="sr">Play {video.title} by {video.artist.displayName}</h1>
      <Suspense fallback={<Wait />}>
        <ArenaGame
          video={video} contestId={user ? contestId : undefined} user={user} look={look ?? chosenLook(user?.looks)} onLook={(id) => { chooseLook(id); setLook(id); }}
          onDone={() => { if (user) refresh(); }}
          onExit={() => navigate(contestId ? `/arena/c/${contestId}` : '/arena')}
          onSignUp={() => navigate(withNext('/signup', here))}
          onShare={async ({ roundId, result: { score } }) => toast(await share({
            title: `${video.title} in the BlazeTV Arena`,
            text: score ? `I scored ${number(score)} on ${video.title} by ${video.artist.displayName}. Can you beat it?` : `Play ${video.title} by ${video.artist.displayName}`,
            path: contestId ? `/arena/c/${contestId}` : here, target: 'score', targetId: roundId,
          }))}
        />
      </Suspense>
      <Toasts />
    </main>
  );
}
const Wait = () => <main className="play-wait" aria-busy="true"><p role="status">Getting the song ready</p></main>;
