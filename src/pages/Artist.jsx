import { Link, useParams } from 'react-router-dom';
import ShareButton from '../components/ShareButton.jsx';
import { Bone, ErrorState, Missing } from '../components/States.jsx';
import TipButton from '../components/Tip.jsx';
import { GridBones, VideoGrid } from '../components/Video.jsx';
import { useAuth } from '../lib/auth.jsx';
import { count } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

export default function Artist() {
  const { handle } = useParams();
  const { user } = useAuth();
  const { data, error, reload } = useApi(`/artists/${encodeURIComponent(handle)}`);
  usePageTitle(data?.artist.displayName);
  if (error?.status === 404) return <Missing title="No artist here">Nobody with a public video uses the name @{handle}. Try the search.</Missing>;
  if (error) return <div className="band"><ErrorState error={error} onRetry={reload} what="this artist" /></div>;
  const artist = data?.artist;
  const shareProps = artist && { title: artist.displayName, text: `${artist.displayName} on BlazeTV`, path: `/a/${artist.handle}`, target: 'artist', targetId: artist.handle };
  return (
    <>
      <header className="band on-pink artist-head">
        {!artist ? <div className="stack" aria-busy="true"><Bone w="70%" h={90} /><Bone w="40%" /><Bone h={54} /></div> : (
          <>
            <h1 className="huge">{artist.displayName}</h1>
            <p className="quiet">@{artist.handle} · {count(artist.videoCount, 'video')}</p>
            {artist.bio && <p className="lead pre">{artist.bio}</p>}
            <div className="row">
              <TipButton artist={artist} shareProps={shareProps} />
              <ShareButton {...shareProps} />
              {user?.handle === artist.handle && <Link className="link" to="/studio/profile">Edit your page</Link>}
            </div>
          </>
        )}
      </header>
      <section className="band">
        <h2 className="title">Videos</h2>
        {data ? <VideoGrid videos={data.videos} eager={4} /> : <GridBones />}
        {data && <Link className="link small" to={`/report?artist=${artist.handle}`}>Report this artist</Link>}
      </section>
    </>
  );
}
