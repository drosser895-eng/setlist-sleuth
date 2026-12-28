import { countedUser, PUBLIC_VIDEO_SQL, toVideo, videoSelect } from '../lib/shapes.js';

/**
 * Everyone's best round, ranked. Only rounds that count: finished, not waiting for a check, not refused.
 * Banned people, staff and test accounts are left out, except that a test account ($2) sees itself.
 * Equal scores: whoever got there first is ahead.
 */
const RANKED_SQL = (where) => `with best as (select distinct on (r.user_id) r.user_id, r.score, r.accuracy, r.max_combo, r.finished_at, r.id
    from rounds r where ${where} and r.status = 'finished' and r.review in ('none','cleared') and r.user_id is not null and r.score > 0
    order by r.user_id, r.score desc, r.finished_at, r.id),
  ranked as (select b.*, u.handle, u.display_name, row_number() over (order by b.score desc, b.finished_at, b.id) as rank
    from best b join users u on u.id = b.user_id where u.banned_at is null and u.role <> 'admin' and (${countedUser('u')} or u.id = $2))`;

async function board(db, where, id, { limit = 50, viewer = null, only = null } = {}) {
  const rows = await db.many(`${RANKED_SQL(where)} select * from ranked where $3::uuid is null or user_id = $3 order by rank limit $4`, [id, viewer, only, limit]);
  return rows.map((r) => ({ rank: r.rank, handle: r.handle, displayName: r.display_name, score: r.score, accuracy: r.accuracy, maxCombo: r.max_combo, at: r.finished_at }));
}

const ON_VIDEO = 'r.video_id = $1';
/** The board stops at the end time, or earlier if an admin closed it. The song's own artist never ranks. */
const IN_CONTEST = `r.contest_id = $1 and exists (select 1 from contests c join videos v on v.id = c.video_id
  where c.id = r.contest_id and r.finished_at <= c.ends_at and (c.closed_at is null or r.finished_at <= c.closed_at) and v.user_id <> r.user_id)`;

export const videoBoard = (db, videoId, options) => board(db, ON_VIDEO, videoId, options);
export const contestBoard = (db, contestId, options) => board(db, IN_CONTEST, contestId, options);
export const placeOnVideo = async (db, videoId, userId) => (await videoBoard(db, videoId, { viewer: userId, only: userId }))[0] ?? null;
export const placeInContest = async (db, contestId, userId) => (await contestBoard(db, contestId, { viewer: userId, only: userId }))[0] ?? null;

/** Call inside a transaction. Rounds that finish later don't count. Returns the closed row, or null if it wasn't open to close. */
export const closeContest = (t, id, now = new Date()) =>
  t.one(`update contests set status = 'closed', closed_at = $2 where id = $1 and status = 'scheduled' returning *`, [id, now]);

export function contestState(contest, now) {
  if (contest.status !== 'scheduled') return contest.status;
  return now < contest.starts_at ? 'upcoming' : now < contest.ends_at ? 'open' : 'closed';
}

async function toContest({ db, config }, c, video, now) {
  const state = contestState(c, now), { players } = await db.one(`${RANKED_SQL(IN_CONTEST)} select count(*) as players from ranked`, [c.id, null]);
  return {
    id: c.id, title: c.title, sponsor: c.sponsor, prize: config.prizesApproved ? c.prize : null, rules: c.rules,
    startsAt: c.starts_at, endsAt: c.ends_at, state, video, players,
    ...(state === 'closed' ? { winners: await contestBoard(db, c.id, { limit: 3 }) } : {}),
  };
}

const videosById = async (db, ids) => new Map((await db.many(`${videoSelect()} where v.id = any($1) and ${PUBLIC_VIDEO_SQL}`, [ids])).map((v) => [v.id, toVideo(v)]));

export async function getContest(ctx, id, now) {
  const c = await ctx.db.one('select * from contests where id = $1', [id]);
  const video = c && (await videosById(ctx.db, [c.video_id])).get(c.video_id);
  return video ? toContest(ctx, c, video, now) : null;
}

/** Open ones first, then those coming up, then the latest results. */
export async function listContests(ctx, now) {
  const rows = await ctx.db.many(`(select * from contests where status = 'scheduled' and ends_at > $1 order by starts_at <= $1 desc, case when starts_at <= $1 then ends_at else starts_at end limit 30)
    union all (select * from contests where status = 'closed' or (status = 'scheduled' and ends_at <= $1) order by least(ends_at, closed_at) desc limit 10)`, [now]);
  const videos = await videosById(ctx.db, rows.map((c) => c.video_id));
  return Promise.all(rows.filter((c) => videos.has(c.video_id)).map((c) => toContest(ctx, c, videos.get(c.video_id), now)));
}
