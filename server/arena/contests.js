import { audit } from '../lib/audit.js';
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
  return rows.map((r) => toRow(savedRow(r)));
}
/** A row as contests.results keeps it. toRow leaves out what is not for everyone to see. */
const savedRow = (r) => ({ userId: r.user_id, rank: r.rank, handle: r.handle, displayName: r.display_name, score: r.score, accuracy: r.accuracy, maxCombo: r.max_combo, at: r.finished_at, roundId: r.id, review: r.review });
const toRow = ({ userId: _u, roundId: _r, review: _w, ...row }) => row;

const ON_VIDEO = 'r.video_id = $1';
/** The board stops at the end time, or earlier if an admin closed it. The song's own artist never ranks. */
const IN_CONTEST = `r.contest_id = $1 and exists (select 1 from contests c left join videos v on v.id = c.video_id
  where c.id = r.contest_id and r.finished_at <= c.ends_at and (c.closed_at is null or r.finished_at <= c.closed_at) and v.user_id is distinct from r.user_id)`;

export const videoBoard = (db, videoId, options) => board(db, ON_VIDEO, videoId, options);
export const contestBoard = (db, contestId, options) => board(db, IN_CONTEST, contestId, options);
export const placeOnVideo = async (db, videoId, userId) => (await videoBoard(db, videoId, { viewer: userId, only: userId }))[0] ?? null;
export const placeInContest = async (db, contestId, userId) => (await contestBoard(db, contestId, { viewer: userId, only: userId }))[0] ?? null;

/* ---------- who waits for whom ---------- */

export const MAX_LAG_MS = 20_000;       // how old an unsent tap may be: a slow start and a tunnel. A round silent for longer is over

/**
 * Everything that can change who wins takes its locks in this order: contests (by id), then people (by id: the
 * player or owner, and the admin, whom the record of the change points to), then the song, then rounds. Naming, refusing, banning and deleting hold the contests alone. Playing only shares them, so players
 * don't wait for each other. One order means nobody waits in a circle, and what an admin names is what is really there.
 */
const CONTESTS_OF = `(select contest_id from rounds where id = $1 or user_id = $2
  union select id from contests where created_by = $2 or video_id = $3 or video_id in (select id from videos where user_id = $2))`;
const LIST = 31;                        // the lock on "which contests are there, about which song", next to the one in rounds.js
export async function holdContests(t, { roundId = null, userId = null, videoId = null }) {
  await t.query('select pg_advisory_xact_lock_shared($1)', [LIST]);
  return (await t.many(`select id from contests where id in ${CONTESTS_OF} order by id for update`, [roundId, userId, videoId])).map((c) => c.id);
}
/** Before anything else, for making a contest or changing its song: otherwise a change under way could miss that contest. */
export const holdContestList = (t) => t.query('select pg_advisory_xact_lock($1)', [LIST]);
export const holdPeople = (t, ids) => t.query('select 1 from users where id = any($1) order by id for no key update', [ids.filter(Boolean)]);

/** For playing: holds what a round belongs to, before the round itself. Returns the contest, or null. */
export async function shareContest(t, { contestId, userId, videoId }) {
  const contest = contestId && await t.one('select * from contests where id = $1 for share', [contestId]);
  if (userId) await t.query('select 1 from users where id = $1 for key share', [userId]);
  if (videoId) await t.query('select 1 from videos where id = $1 for key share', [videoId]);
  return contest || null;
}

/* ---------- ending a contest: every function here runs inside the caller's transaction ---------- */

const SAVED_ROWS = 1000;                // far past anyone who could win
const CAN_WIN = 3;

/** For each player their best round that counts, and their best one we set aside. In one question, so all of it is from one moment. */
const STANDINGS_SQL = `with best as (select distinct on (r.user_id, r.review = 'flagged') r.*
    from rounds r where ${IN_CONTEST} and r.status = 'finished' and r.review <> 'refused' and r.user_id is not null and r.score > 0
    order by r.user_id, r.review = 'flagged', r.score desc, r.finished_at, r.id)
  select b.user_id, b.score, b.accuracy, b.max_combo, b.finished_at, b.id, b.review, u.handle, u.display_name, count(*) filter (where b.review <> 'flagged') over () as players
    from best b join users u on u.id = b.user_id where u.banned_at is null and u.role <> 'admin' and ${countedUser('u')}
    order by b.score desc, b.finished_at, b.id limit ${2 * SAVED_ROWS}`;

/**
 * The places of a contest. contest: its row.
 * possible: who would be where if every round a person hasn't decided about turned out fine. saved: without the rounds we set aside.
 * Someone who deleted their account keeps their place only if a person had cleared their round. Otherwise it is gone with them.
 */
export async function standings(t, contest) {
  const rows = await t.many(STANDINGS_SQL, [contest.id]), left = (contest.results?.board ?? []).filter((r) => !r.userId && r.review === 'cleared');
  const inOrder = (list) => [...list.map(savedRow), ...left].sort((a, b) => b.score - a.score || new Date(a.at) - new Date(b.at)).map((r, i) => ({ ...r, rank: i + 1 }));
  const seen = new Set(), possible = inOrder(rows.filter((r) => !seen.has(r.user_id) && seen.add(r.user_id)));
  return {
    possible, toCheck: possible.slice(0, CAN_WIN).filter((p) => p.review !== 'cleared').length,
    saved: { players: (rows[0]?.players ?? 0) + left.length, board: inOrder(rows.filter((r) => r.review !== 'flagged')).slice(0, SAVED_ROWS) },
  };
}
const winnersOf = (saved) => (saved?.board ?? []).slice(0, CAN_WIN).filter((r) => r.review === 'cleared');
const roundsOf = (rows) => rows.map((r) => r.roundId);

/** Rounds that began before the end and could still send their last taps. They don't count, but nobody wins while someone plays. */
export const stillPlaying = async (t, id, now) => (await t.one(`select count(*) as n from rounds where contest_id = $1 and status = 'playing'
  and started_at + make_interval(secs => (committed_ms + $3) / 1000.0) >= $2 and started_at <= $2::timestamptz + make_interval(secs => $3 / 1000.0)`, [id, now, MAX_LAG_MS])).n;

/**
 * Names the winners: saves the final board and closes the contest. Only a person may set this off, and only once the time
 * is up and a person has cleared every place that could win. Returns { open }, { playing } or { toCheck } if it can't be
 * done yet, null if it was closed or called off already, otherwise { winners }: their rounds.
 */
export async function closeContest(t, id, now = new Date()) {
  const contest = await t.one(`select * from contests where id = $1 and status = 'scheduled' for update`, [id]);
  if (!contest) return null;
  if (contestState(contest, now) !== 'checking') return { open: true };
  const playing = await stillPlaying(t, id, now), { toCheck, saved } = await standings(t, contest);
  if (playing) return { playing };
  if (toCheck) return { toCheck };
  await t.query(`update contests set status = 'closed', closed_at = $2, results = $3 where id = $1`, [id, now, saved]);
  return { winners: roundsOf(winnersOf(saved)) };
}

/** Rounds we set aside that a person still has to look at. */
const WAITING_SQL = (id) => `(select count(*) from rounds r join users u on u.id = r.user_id where r.contest_id = ${id} and r.review = 'flagged' and u.banned_at is null)`;

export const CALLED_OFF_BY_ARTIST = 'The artist took this song down, so the contest was called off.';
export const CALLED_OFF_BY_US = 'This song was taken down, so the contest was called off.';

/**
 * For songs that go away: call it before the videos are deleted or hidden. Contests that aren't over yet are called off,
 * and note is what their page says. Contests that are over keep their results. The caller holds the contests already.
 */
export async function songGone(t, videoIds, { now, note, adminId = null }) {
  const running = await t.many(`update contests set status = 'cancelled', closed_at = $2, note = $3
    where video_id = any($1) and status = 'scheduled' and ends_at > $2 returning id`, [videoIds, now, note]);
  for (const { id } of running) await audit(t, adminId, 'contest.cancel', `contest:${id}`, { why: note });
  for (const { id } of await t.many(`select id from contests where video_id = any($1) and status <> 'cancelled'`, [videoIds])) {
    await audit(t, adminId, 'contest.song-gone', `contest:${id}`, { why: 'The song was taken down after the contest ended. The results stay.' });
  }
}

/**
 * Every change to a round or a person that could change who wins goes through here: it holds their contests, makes the
 * change, and works out the saved results again. If someone nobody has checked moves up to a place that wins, the contest
 * goes back to being checked until the winners are named again. change(ids) gets the contests it holds.
 */
export async function withContests(t, who, { adminId = null, now }, change) {
  const ids = await holdContests(t, who);
  await holdPeople(t, [who.userId, adminId]);
  const out = await change(ids);
  for (const c of await t.many('select * from contests where results is not null and id = any($1) order by id', [ids])) {
    const { toCheck, saved } = await standings(t, c), moved = { from: roundsOf(winnersOf(c.results)), to: roundsOf(winnersOf(saved)) };
    if (c.status === 'closed' && toCheck) {
      await t.query(`update contests set results = $2, status = 'scheduled', ends_at = least(ends_at, closed_at), closed_at = null, reopened_at = $3 where id = $1`, [c.id, saved, now]);
      await audit(t, adminId, 'contest.reopen', `contest:${c.id}`, { ...moved, why: 'Someone nobody has checked moved up to a winning place.' });
      continue;
    }
    await t.query('update contests set results = $2 where id = $1', [c.id, saved]);
    if (c.status === 'closed' && moved.from.join() !== moved.to.join()) await audit(t, adminId, 'contest.winners-changed', `contest:${c.id}`, moved);
  }
  return out;
}

/**
 * Call it inside withContests, before an account is deleted. A place with a cleared round stays, without the name.
 * A place nobody cleared goes, and the others move up.
 */
export async function leaveResults(t, contestIds, userId) {
  for (const c of await t.many('select id, results from contests where results is not null and id = any($1)', [contestIds])) {
    const mine = c.results.board.find((r) => r.userId === userId);
    if (!mine) continue;
    const kept = Boolean(await t.one(`select 1 from rounds where id = $1 and review = 'cleared'`, [mine.roundId]));
    if (kept) {
      Object.assign(mine, { userId: null, handle: null, displayName: 'Someone who left', review: 'cleared' });
      await t.query('update contests set results = $2 where id = $1', [c.id, c.results]);
    }
    await audit(t, null, 'contest.player-left', `contest:${c.id}`, { place: mine.rank, kept });
  }
}

/* ---------- showing contests ---------- */

/** 'checking': the time is up, and a person is looking at the top scores before the winners are named. */
export function contestState(contest, now) {
  if (contest.status !== 'scheduled') return contest.status;
  return now < contest.starts_at ? 'upcoming' : now < contest.ends_at ? 'open' : 'checking';
}

export async function toContest({ db, config }, c, video, now) {
  const state = contestState(c, now), saved = c.results;
  const players = saved ? saved.players : (await db.one(`${RANKED_SQL(IN_CONTEST)} select count(*) as players from ranked`, [c.id, null])).players;
  return {
    id: c.id, title: c.title, sponsor: c.sponsor, prize: config.prizesApproved ? c.prize : null, rules: c.rules,
    startsAt: c.starts_at, endsAt: c.ends_at, state, video, players,
    ...(state === 'closed' ? { winners: winnersOf(saved).map(toRow) } : {}),
    ...(state === 'cancelled' ? { note: c.note } : {}),
  };
}

export const videosById = async (db, ids) => new Map((await db.many(`${videoSelect()} where v.id = any($1) and ${PUBLIC_VIDEO_SQL}`, [ids])).map((v) => [v.id, toVideo(v)]));

/** Everything a contest's page shows. contest.video is null once the song was taken down. */
export async function contestPage(ctx, id, user, now) {
  const { db } = ctx, c = await db.one('select * from contests where id = $1', [id]);
  if (!c) return null;
  const mine = user && c.results?.board.find((r) => r.userId === user.id);
  return {
    contest: await toContest(ctx, c, (await videosById(db, [c.video_id])).get(c.video_id) ?? null, now),
    board: c.results ? c.results.board.slice(0, 50).map(toRow) : await contestBoard(db, id, { viewer: user?.id ?? null }),
    me: mine ? toRow(mine) : user ? await placeInContest(db, id, user.id) : null,
  };
}

/** Open ones first, then those coming up, then the latest results. */
export async function listContests(ctx, now) {
  const rows = await ctx.db.many(`(select * from contests where status = 'scheduled' and ends_at > $1 order by starts_at <= $1 desc, case when starts_at <= $1 then ends_at else starts_at end limit 30)
    union all (select * from contests where video_id is not null and (status = 'closed' or (status = 'scheduled' and ends_at <= $1)) order by least(ends_at, closed_at) desc limit 10)`, [now]);
  const videos = await videosById(ctx.db, rows.map((c) => c.video_id));
  return Promise.all(rows.filter((c) => videos.has(c.video_id)).map((c) => toContest(ctx, c, videos.get(c.video_id), now)));
}

/** For admins: every contest, the ones that still need something first, with how many rounds wait for a check. */
export async function allContests(ctx, now) {
  const rows = await ctx.db.many(`select c.*, ${WAITING_SQL('c.id')} as waiting from contests c order by c.status = 'scheduled' desc, c.ends_at desc limit 100`);
  const videos = await videosById(ctx.db, rows.map((c) => c.video_id));
  return Promise.all(rows.map(async (c) => ({ ...await toContest(ctx, c, videos.get(c.video_id) ?? null, now), roundsWaiting: c.waiting })));
}
