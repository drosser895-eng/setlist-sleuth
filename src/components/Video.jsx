import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ago, count, duration } from '../lib/format.js';
import { ArenaIcon } from './Icons.jsx';

const GROUNDS = ['blue', 'red', 'yellow', 'pink', 'ink'];
/** The video's picture, or its title set as a small poster until there is one. */
export function Poster({ video, eager }) {
  const [broken, setBroken] = useState(false);
  if (video.posterUrl && !broken) {
    return <img src={video.posterUrl} alt="" width="640" height="360" loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setBroken(true)} />;
  }
  const ground = GROUNDS[[...video.title].reduce((n, c) => n + c.codePointAt(0), 0) % GROUNDS.length];
  return <span className={`poster-type on-${ground}`} aria-hidden="true">{video.title}</span>;
}

export function VideoCard({ video, eager }) {
  return (
    <li className="card">
      <Link to={`/v/${video.id}`} state={{ play: true }}>
        <span className="card-pic">
          <Poster video={video} eager={eager} />
          <span className="card-time">{duration(video.durationMs)}</span>
        </span>
        <h3>{video.title}</h3>
      </Link>
      <p className="card-by"><Link to={`/a/${video.artist.handle}`}>{video.artist.displayName}</Link></p>
      <p className="card-more quiet small">
        {count(video.views, 'view')}{video.publishedAt && ` · ${ago(video.publishedAt)}`}
        {video.arena && <span className="card-arena"><ArenaIcon size={16} />Playable</span>}
      </p>
    </li>
  );
}

export function VideoGrid({ videos, feature = false, eager = 0 }) {
  return <ul className={`grid${feature && videos.length > 2 ? ' grid-feature' : ''}`}>{videos.map((v, i) => <VideoCard key={v.id} video={v} eager={i < eager} />)}</ul>;
}
export function GridBones({ n = 4, feature = false }) {
  return (
    <ul className={`grid${feature ? ' grid-feature' : ''}`} aria-busy="true">
      {Array.from({ length: n }, (_, i) => (
        <li className="card" key={i}><span className="card-pic bone" /><h3 className="bone">Loading</h3><p className="card-by bone">Loading</p><p className="card-more small bone">Loading</p></li>
      ))}
    </ul>
  );
}
