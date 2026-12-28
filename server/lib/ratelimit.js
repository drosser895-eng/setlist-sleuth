import net from 'node:net';
import { tooMany } from './errors.js';

/** One key per connection: an IPv6 home owns a whole /64, so those addresses count as one. */
export function addressKey(req) {
  const ip = (req.ip || '').replace(/^::ffff:(?=\d+\.)/i, '').replace(/%.*$/, '');
  if (!net.isIPv6(ip)) return ip;
  const [head, tail] = ip.toLowerCase().split('::');
  const groups = head ? head.split(':') : [];
  if (tail !== undefined) {
    const end = tail ? tail.split(':') : [];
    while (groups.length + end.length < 8) groups.push('0');
    groups.push(...end);
  }
  return groups.slice(0, 4).map((g) => parseInt(g, 16).toString(16)).join(':');
}

/** Fixed-window counter kept in memory (one server process). */
export function createLimiter({ config, clock }, { max, windowMs }) {
  const hits = new Map();
  let sweepAt = 0;
  return {
    /** Counts one try. Returns 0 when it's allowed, else the seconds to wait. */
    take(key) {
      if (!config.rateLimits) return 0;
      const now = clock.now();
      if (now > sweepAt) { for (const [k, h] of hits) if (h.until <= now) hits.delete(k); sweepAt = now + windowMs; }
      let h = hits.get(key);
      if (!h || h.until <= now) hits.set(key, (h = { n: 0, until: now + windowMs }));
      return ++h.n > max ? Math.ceil((h.until - now) / 1000) : 0;
    },
    /** Takes back a try that turned out fine. */
    refund(key) { const h = hits.get(key); if (h && h.n > 0) h.n--; },
  };
}

/** The same thing as middleware. key(req) picks who is counted. */
export function rateLimit(ctx, { max, windowMs, key = addressKey, message }) {
  const limiter = createLimiter(ctx, { max, windowMs });
  return (req, res, next) => {
    const wait = limiter.take(String(key(req)));
    if (!wait) return next();
    res.set('Retry-After', String(wait));
    next(tooMany(message));
  };
}
