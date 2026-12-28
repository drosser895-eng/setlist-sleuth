import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../api.js';
import { SearchIcon } from '../components/Icons.jsx';
import { ErrorState } from '../components/States.jsx';
import { GridBones, VideoGrid } from '../components/Video.jsx';
import { GENRES, count, genreName } from '../lib/format.js';
import { useApi } from '../lib/useApi.js';
import { usePageTitle } from '../lib/usePageTitle.js';

const PAGE = 24;
export default function Search() {
  const [params, setParams] = useSearchParams();
  const q = params.get('q') ?? '';
  const genre = params.get('genre') ?? '';
  const [typed, setTyped] = useState(q);
  const lastQ = useRef(q);
  usePageTitle(q ? `Search: ${q}` : genre ? genreName(genre) : 'Search');

  const change = (next) => setParams((old) => {
    const p = new URLSearchParams(old);
    for (const [k, v] of Object.entries(next)) { if (v) p.set(k, v); else p.delete(k); }
    return p;
  }, { replace: true, preventScrollReset: true });

  // The address follows the typing after a short pause; the box follows the address when it changes elsewhere.
  useEffect(() => { if (q !== lastQ.current) { lastQ.current = q; setTyped(q); } }, [q]);
  useEffect(() => {
    if (typed.trim() === q) return;
    const timer = setTimeout(() => { lastQ.current = typed.trim(); change({ q: typed.trim() }); }, 300);
    return () => clearTimeout(timer);
  }, [typed]); // eslint-disable-line react-hooks/exhaustive-deps

  const base = `/videos?${new URLSearchParams({ ...(q && { q }), ...(genre && { genre }), sort: 'new', limit: PAGE })}`;
  const { data, error, reload, setData } = useApi(base);
  const [moreError, setMoreError] = useState(null);
  const [adding, setAdding] = useState(false);
  const showMore = async () => {
    setAdding(true); setMoreError(null);
    try {
      const next = await api.get(`${base}&offset=${data.videos.length}`);
      setData((d) => ({ ...d, videos: [...d.videos, ...next.videos.filter((v) => !d.videos.some((o) => o.id === v.id))] }));
    } catch (err) { setMoreError(err); }
    setAdding(false);
  };

  return (
    <>
      <section className="band on-yellow search-head">
        <h1 className="title">Find a song</h1>
        <form className="search-box" role="search" onSubmit={(e) => { e.preventDefault(); lastQ.current = typed.trim(); change({ q: typed.trim() }); document.activeElement?.blur?.(); }}>
          <SearchIcon />
          <input type="search" className="input" value={typed} onChange={(e) => setTyped(e.target.value)} maxLength={100} aria-label="Song, artist or sound" placeholder="Song, artist or sound" enterKeyHint="search" autoComplete="off" />
        </form>
        <div className="chips scroll-chips" role="group" aria-label="Kind of music">
          <button type="button" className="chip" aria-pressed={!genre} onClick={() => change({ genre: '' })}>All</button>
          {GENRES.map(([id, name]) => <button type="button" key={id} className="chip" aria-pressed={genre === id} onClick={() => change({ genre: genre === id ? '' : id })}>{name}</button>)}
        </div>
      </section>
      <section className="band">
        {error ? <ErrorState error={error} onRetry={reload} what="the search" /> : !data ? <GridBones n={8} /> : data.videos.length === 0 ? (
          <div className="state">
            <h2 className="title">Nothing found</h2>
            <p>{q ? `No video matches "${q}"${genre ? ` in ${genreName(genre)}` : ''}. Try fewer words, or part of the artist's name.` : genre ? `No ${genreName(genre)} videos yet.` : 'There are no videos yet.'}</p>
            {(q || genre) && <button type="button" className="btn" onClick={() => { setTyped(''); lastQ.current = ''; change({ q: '', genre: '' }); }}>Show all videos</button>}
          </div>
        ) : (
          <>
            <h2 className="results" role="status">{q || genre ? `${count(data.total, 'video')} found` : `All ${count(data.total, 'video')}, newest first`}</h2>
            <VideoGrid videos={data.videos} eager={4} />
            {moreError && <p className="alert" role="alert">{moreError.message}</p>}
            {data.videos.length < data.total && <p className="more-row"><button type="button" className="btn" disabled={adding} onClick={showMore}>{adding ? 'Loading' : 'Show more'}</button></p>}
          </>
        )}
      </section>
    </>
  );
}
