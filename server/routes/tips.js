import express from 'express';
import { notFound } from '../lib/errors.js';
import { bodyOf, isUuid, oneOf } from '../lib/validate.js';
import { visitorId } from '../lib/auth.js';
import { countCaps } from '../lib/countcaps.js';
import { rateLimit } from '../lib/ratelimit.js';
import { PUBLIC_VIDEO_SQL } from '../lib/shapes.js';
import { findArtist } from './artists.js';

const HOUR = 3_600_000;
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);

/** Programs that open a link to draw a preview or index it. Nobody pressed anything. */
const isPreview = (req) => req.method === 'HEAD'
  || /prefetch|prerender|preview/i.test([req.headers['sec-purpose'], req.headers.purpose, req.headers['x-purpose'], req.headers['x-moz']].join(' '))
  || /(?<!cu)bot\b|crawl|spider|preview|facebookexternalhit|facebookcatalog|^whatsapp\/|embedly|iframely|vkshare|quora link/i.test(req.headers['user-agent'] || '');

/** GET /go/tip/:handle/:provider. Mounted by pages.js, which also says what to show when there is no such link. */
export function tipRedirect(ctx, missing) {
  const { db, clock } = ctx;
  const caps = countCaps(ctx, [{ max: 100 }, { max: 20, each: true }]);
  return async (req, res) => {
    res.set({ 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow' });
    const artist = await findArtist(db, req.params.handle);
    const link = artist?.tip_links.find((l) => l.provider === req.params.provider);
    if (!link) return missing(res, 'tip link');
    // An artist trying their own link isn't a tip, and one address can't run the count up for ever.
    const giveBack = !isPreview(req) && req.user?.id !== artist.id && caps.take(req, artist.id);
    if (giveBack) {
      const now = clock.now();
      const { rowCount } = await db.query('insert into tip_clicks(visitor_id,artist_id,provider,day,at) values ($1,$2,$3,$4,$5) on conflict do nothing',
        [await visitorId(ctx, req, res), artist.id, link.provider, utcDay(now), new Date(now)]);
      if (!rowCount) giveBack();                                // the same person again today
    }
    res.redirect(302, link.url);
  };
}

export default function routes(ctx) {
  const { db, clock } = ctx;
  const router = express.Router();
  const limit = rateLimit(ctx, { max: 60, windowMs: HOUR, message: 'That is a lot of sharing. Try again in an hour.' });

  /** The id we count a share under, or null when there is no such public thing. */
  async function shared(target, id) {
    if (typeof id !== 'string') return null;
    if (target === 'artist' && !isUuid(id)) return (await findArtist(db, id))?.id;
    if (!isUuid(id)) return null;
    const publicVideo = `select v.id from videos v join users a on a.id=v.user_id where v.id=$1 and ${PUBLIC_VIDEO_SQL}`;
    const find = {
      artist: 'select id from users where id=$1 and banned_at is null and is_artist',
      video: publicVideo,
      contest: "select id from contests where id=$1 and status<>'cancelled'",
      // A score is shared by its round, or by the video it was played on.
      score: `select id from rounds where id=$1 and status='finished' union all (${publicVideo}) limit 1`,
    };
    return (await db.one(find[target], [id]))?.id;
  }

  router.post('/shares', limit, async (req, res) => {
    const b = bodyOf(req);
    const target = oneOf(b.target, 'target', ['video', 'artist', 'contest', 'score']);
    const id = await shared(target, b.targetId);
    if (!id) throw notFound();
    await db.query('insert into shares(visitor_id,target,target_id,day) values ($1,$2,$3,$4) on conflict do nothing',
      [await visitorId(ctx, req, res), target, id, utcDay(clock.now())]);
    res.status(204).end();
  });
  return router;
}
