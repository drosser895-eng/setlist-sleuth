import { addressKey, createLimiter } from './ratelimit.js';

const DAY = 24 * 3_600_000;
const HOMES_PER_BLOCK = 5;

/**
 * Anyone can throw away the cookie and look like someone new, so what one connection adds to the public numbers is capped.
 * An IPv6 customer can also hop between the many /64s of a bigger block, so the /48 around an address has its own cap,
 * looser because phone companies put many people in one. The reasons for the sizes are in docs/ARCHITECTURE.md.
 *
 * limits: [{ max, windowMs = a day, each }]. With each, the limit is per item (one video, one artist).
 */
export function countCaps(ctx, limits) {
  const caps = limits.flatMap(({ max, windowMs = DAY, each = false }) => [
    { limiter: createLimiter(ctx, { max: max * HOMES_PER_BLOCK, windowMs }), each, of: blockOf },
    { limiter: createLimiter(ctx, { max, windowMs }), each, of: (address) => address },
  ]);
  return {
    /** Null when this one shouldn't count. Otherwise a function that gives the place back if nothing new was counted. */
    take(req, item = '') {
      const address = addressKey(req), taken = [];
      const giveBack = () => taken.forEach(({ limiter, key }) => limiter.refund(key));
      for (const { limiter, each, of } of caps) {
        const place = of(address);
        if (place === null) continue;
        const key = each ? `${place} ${item}` : place;
        taken.push({ limiter, key });
        if (limiter.take(key)) { giveBack(); return null; }
      }
      return giveBack;
    },
  };
}

/** The /48 around an IPv6 /64. IPv4 has no such block: there a whole home or phone company sits behind one address. */
const blockOf = (address) => (address.includes(':') ? address.split(':').slice(0, 3).join(':') : null);
