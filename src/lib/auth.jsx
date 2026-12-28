import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api } from '../api.js';
import { clearCache } from './useApi.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

/** user is undefined until the server has answered, then a Me or null. */
export function AuthProvider({ children }) {
  const [user, setUser] = useState();
  const [site, setSite] = useState(null);

  useEffect(() => {
    api.get('/me').then((r) => setUser(r.user), () => setUser(null));
    api.get('/site').then(setSite, () => {});
  }, []);

  /** Signing in or out changes what the server shows, so anything remembered is dropped. */
  const signedIn = useCallback((next) => { clearCache(); setUser(next); }, []);
  const refresh = useCallback(() => api.get('/me').then((r) => setUser(r.user), () => {}), []);

  const value = useMemo(() => ({ user, site, setUser, signedIn, refresh }), [user, site, signedIn, refresh]);
  return <AuthContext value={value}>{children}</AuthContext>;
}

/** Only a path on this site may be used as a way back. */
export function safeNext(next, fallback = '/') {
  return typeof next === 'string' && /^\/(?![/\\])/.test(next) ? next : fallback;
}
export const withNext = (path, next) => `${path}?next=${encodeURIComponent(next)}`;
