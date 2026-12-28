import express from 'express';
import { badRequest, notFound } from '../lib/errors.js';
import { bodyOf, pageParams } from '../lib/validate.js';
import { requireUser } from '../lib/auth.js';
import { canonicalTipLink } from '../lib/tiplinks.js';
import { ARTIST_COLUMNS_SQL, PROFILE_SQL, PUBLIC_ARTIST_SQL, PUBLIC_VIDEO_SQL, VIDEO_COLUMNS_SQL, loadMe, toArtist, toVideo } from '../lib/shapes.js';

const HANDLE = /^[a-z0-9_]{3,24}$/i;

/** The artist behind a public page, or null. The artist can always see their own. */
export async function findArtist(db, handle, user = null) {
  if (typeof handle !== 'string' || !HANDLE.test(handle)) return null;
  return db.one(`select ${ARTIST_COLUMNS_SQL} where lower(a.handle)=$1 and (${PROFILE_SQL} or a.id=$2)`, [handle.toLowerCase(), user?.id ?? null]);
}

export default function routes({ db }) {
  const router = express.Router();

  router.get('/artists', async (req, res) => {
    const { limit, offset } = pageParams(req.query);
    const rows = await db.many(`select ${ARTIST_COLUMNS_SQL} where ${PUBLIC_ARTIST_SQL}
      order by (select max(lv.published_at) from videos lv where lv.user_id=a.id and lv.status='live') desc nulls last, a.id limit $1 offset $2`, [limit, offset]);
    const { total } = await db.one(`select count(*) as total from users a where ${PUBLIC_ARTIST_SQL}`);
    res.json({ artists: rows.map(toArtist), total });
  });

  router.get('/artists/:handle', async (req, res) => {
    const row = await findArtist(db, req.params.handle, req.user);
    if (!row) throw notFound("We couldn't find that artist. Check the spelling of the link.");
    const videos = await db.many(`select ${VIDEO_COLUMNS_SQL} where v.user_id=$1 and ${PUBLIC_VIDEO_SQL} order by v.published_at desc nulls last, v.id limit 200`, [row.id]);
    res.json({ artist: toArtist(row), videos: videos.map(toVideo) });
  });

  router.put('/me/tip-links', requireUser, async (req, res) => {
    const { links } = bodyOf(req);
    if (!Array.isArray(links) || links.length > 6) throw badRequest('Send your tip links as a list, one for each service.', 'links');
    const clean = links.map((l) => ({ provider: l?.provider, url: canonicalTipLink(l?.provider, l?.url) }));
    if (new Set(clean.map((l) => l.provider)).size !== clean.length) throw badRequest('Add only one link for each service.', 'links');
    await db.tx(async (tx) => {
      await tx.query('select 1 from users where id=$1 for update', [req.user.id]);
      await tx.query('delete from tip_links where user_id=$1', [req.user.id]);
      for (const l of clean) await tx.query('insert into tip_links(user_id,provider,url) values ($1,$2,$3)', [req.user.id, l.provider, l.url]);
    });
    res.json({ user: await loadMe(db, req.user.id) });
  });

  return router;
}
