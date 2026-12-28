import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../api.js';

/** Last answer for each path, so going back shows the page at once and keeps its scroll place. */
const cache = new Map();
export const clearCache = () => cache.clear();

/** Loads a GET path. Returns { data, error, loading, reload, setData }. A null path waits. */
export function useApi(path) {
  const [state, setState] = useState(() => ({ path, data: cache.get(path) ?? null, error: null }));
  const [tries, setTries] = useState(0);
  const current = useRef(path);
  current.current = path;

  useEffect(() => {
    if (!path) return;
    const stop = new AbortController();
    setState({ path, data: cache.get(path) ?? null, error: null });
    api.get(path, { signal: stop.signal }).then(
      (data) => { if (!stop.signal.aborted) { cache.set(path, data); setState({ path, data, error: null }); } },
      (error) => { if (!stop.signal.aborted) setState((s) => ({ ...s, path, error })); },
    );
    return () => stop.abort();
  }, [path, tries]);

  const reload = useCallback(() => setTries((n) => n + 1), []);
  const setData = useCallback((change) => setState((s) => {
    const data = typeof change === 'function' ? change(s.data) : change;
    cache.set(current.current, data);
    return { ...s, data };
  }), []);
  const mine = state.path === path;
  const data = mine ? state.data : cache.get(path) ?? null;
  // An answer we already have beats an error message, unless the thing is really gone.
  const error = mine && (!data || state.error?.status === 404) ? state.error : null;
  return { data: error ? null : data, error, loading: !data && !error, reload, setData };
}
