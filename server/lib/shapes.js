import { looksFor } from '../../shared/arena/looks.js';

/**
 * How database rows become the shapes in docs/ARCHITECTURE.md, and the one rule for what the public may see.
 *
 *   const rows = await db.many(`select ${VIDEO_COLUMNS_SQL} where ${PUBLIC_VIDEO_SQL} order by v.published_at desc limit $1`, [24]);
 *   res.json({ videos: rows.map(toVideo) });
 *
 * In every query below: v = videos, a = the artist (users).
 */

/** Every public list, page, stream, contest and count must use this: live, and the artist isn't banned. */
export const PUBLIC_VIDEO_SQL = `(v.status = 'live' and a.banned_at is null)`;
/** An artist has a public page once one of their videos has gone live. */
export const PUBLIC_ARTIST_SQL = `(a.banned_at is null and exists (select 1 from videos lv where lv.user_id = a.id and lv.status = 'live'))`;
/** Whose page can be opened: anyone who has uploaded or added a tip link, unless they're banned. Lists use PUBLIC_ARTIST_SQL. */
export const PROFILE_SQL = `(a.banned_at is null and (a.is_artist or exists (select 1 from tip_links pl where pl.user_id = a.id)))`;
/** A person who counts in public numbers. Give it the alias of a users row. */
export const countedUser = (alias) => `(not ${alias}.is_test and ${alias}.role <> 'admin' and ${alias}.banned_at is null)`;

export const VIDEO_FIELDS_SQL = `v.id, v.user_id, v.title, v.description, v.genre, v.status, v.status_reason, v.duration_ms, v.width, v.height,
  v.qualities, v.allow_arena, v.arena_ready, v.received_bytes, v.size_bytes, v.created_at, v.playable_at, v.published_at,
  a.handle as artist_handle, a.display_name as artist_name,
  (select count(*) from views vw join visitors vs on vs.id = vw.visitor_id where vw.video_id = v.id and not vs.is_test) as view_count`;
export const VIDEO_FROM_SQL = `from videos v join users a on a.id = v.user_id`;
export const VIDEO_COLUMNS_SQL = `${VIDEO_FIELDS_SQL} ${VIDEO_FROM_SQL}`;
/** Same thing with extra columns: `${videoSelect('v.playable_at, $1::int as n')} where v.id = $2`. */
export const videoSelect = (extra) => `select ${VIDEO_FIELDS_SQL}${extra ? `, ${extra}` : ''} ${VIDEO_FROM_SQL}`;

export function toVideo(row) {
  const playable = row.status === 'live' || Boolean(row.playable_at);
  return {
    id: row.id, title: row.title, description: row.description, genre: row.genre,
    artist: { handle: row.artist_handle, displayName: row.artist_name },
    durationMs: row.duration_ms, width: row.width, height: row.height, qualities: row.qualities,
    posterUrl: playable ? `/media/videos/${row.id}/poster.jpg` : null,
    streamUrl: playable ? `/media/videos/${row.id}/master.m3u8` : null,
    views: row.view_count, publishedAt: row.published_at,
    arena: row.allow_arena && row.arena_ready,
  };
}
/** What the video's owner and admins see. */
export function toMyVideo(row) {
  return {
    ...toVideo(row),
    status: row.status, statusReason: row.status_reason,
    receivedBytes: row.received_bytes, sizeBytes: row.size_bytes,
    allowArena: row.allow_arena, createdAt: row.created_at,
  };
}

const TIP_LINKS_SQL = `coalesce((select json_agg(json_build_object('provider', tl.provider, 'url', tl.url) order by tl.provider)
  from tip_links tl where tl.user_id = a.id), '[]') as tip_links`;

export async function loadMe(db, userId) {
  const row = await db.one(`select a.*, ${TIP_LINKS_SQL},
      (select max(r.score) from rounds r where r.user_id = a.id and r.status = 'finished' and r.review in ('none','cleared')) as best_score
    from users a where a.id = $1`, [userId]);
  return row && toMe(row);
}
export function toMe(row) {
  return {
    id: row.id, email: row.email, handle: row.handle, displayName: row.display_name, bio: row.bio,
    role: row.role, isArtist: row.is_artist, tipLinks: row.tip_links, bestScore: row.best_score, looks: looksFor(row.best_score),
  };
}

export const ARTIST_COLUMNS_SQL = `a.id, a.handle, a.display_name, a.bio, a.created_at, ${TIP_LINKS_SQL},
  (select count(*) from videos lv where lv.user_id = a.id and lv.status = 'live') as video_count
  from users a`;
export const toArtist = (row) => ({
  handle: row.handle, displayName: row.display_name, bio: row.bio, videoCount: row.video_count,
  tipProviders: row.tip_links.map((l) => l.provider), joinedAt: row.created_at,
});
