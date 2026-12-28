import { tooMany } from './errors.js';

/** Fixed-window limiter kept in memory (one server process). key(req) picks who is counted. */
export function rateLimit({ config, clock }, { max, windowMs, key = (req) => req.ip, message }) {
  if (!config.rateLimits) return (_req, _res, next) => next();
  const hits = new Map();
  let sweepAt = 0;
  return (req, res, next) => {
    const now = clock.now();
    if (now > sweepAt) { for (const [k, h] of hits) if (h.until <= now) hits.delete(k); sweepAt = now + windowMs; }
    const k = String(key(req));
    let h = hits.get(k);
    if (!h || h.until <= now) hits.set(k, (h = { n: 0, until: now + windowMs }));
    if (++h.n > max) { res.set('Retry-After', String(Math.ceil((h.until - now) / 1000))); return next(tooMany(message)); }
    next();
  };
}
