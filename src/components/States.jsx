import { useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { BlazingMic } from './Art.jsx';

/** Something failed. Always says what to do next, and tries again by itself when the phone is back online. */
export function ErrorState({ error, onRetry, what = 'this page' }) {
  const retry = useRef(onRetry);
  retry.current = onRetry;
  useEffect(() => {
    const back = () => retry.current?.();
    window.addEventListener('online', back);
    return () => window.removeEventListener('online', back);
  }, []);
  const offline = error?.code === 'offline';
  return (
    <div className="state" role="alert">
      <h2 className="title">{offline ? 'No connection' : `We couldn't load ${what}`}</h2>
      <p>{error?.message ?? 'Something broke on our side. Try again.'}</p>
      {onRetry && <button type="button" className="btn" onClick={onRetry}>Try again</button>}
    </div>
  );
}

export function Missing({ title = "This page isn't here", children = 'The link may be old, or the page was taken down.' }) {
  return (
    <section className="missing on-red">
      <BlazingMic withRays={false} />
      <div>
        <h1 className="big">{title}</h1>
        <p className="lead">{children}</p>
        <div className="row"><Link to="/" className="btn">See the newest videos</Link><Link to="/search" className="link">Search</Link></div>
      </div>
    </section>
  );
}

export const Bone = ({ w = '100%', h = 20 }) => <div className="bone" style={{ width: w, height: h }} />;
export function PageBones() {
  return <div className="band stack" aria-busy="true"><span className="sr" role="status">Loading</span><Bone w="60%" h={64} /><Bone h={200} /><Bone w="80%" /></div>;
}
