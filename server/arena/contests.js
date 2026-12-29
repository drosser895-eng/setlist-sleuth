import { audit } from '../lib/audit.js';
import { countedUser, PUBLIC_VIDEO_SQL, toVideo, videoSelect } from '../lib/shapes.js';

/**
 * Everyone's best round, ranked. Only rounds that count: finished, not waiting for a check, not refused.
 * Banned people, staff and test accounts are left out, except that a test account ($2) sees itself.
 * Equal scores: whoever got there first is ahead.
 */
const RANKED_SQL = (where, reviews = `'none','cleared'`) => `with best as (select distinct on (r.user_id) r.user_id, r.score, r.accuracy, r.max_combo, r.finished_at, r.id, r.review
    from rounds r where ${where} and r.status = 'finished' and r.review in (${reviews}) and r.user_id is not null and r.score > 0
    order by r.user_id, r.score desc, r.finished_at, r.id),
  ranked as (select b.*, u.handle, u.display_name, row_number() over (order by b.score desc, b.finished_at, b.id) as rank
    from best b join users u on u.id = b.user_id where u.banned_at is null and u.role <> 'admin' and (${countedUser('u')} or u.id = $2))`;

async function ranked(db, where, id, { limit = 50, viewer = null, only = null, reviews } = {}) {
  const rows = await db.many(`${RANKED_SQL(where, reviews)} select * from ranked where $3::uuid is null or user_id = $3 order by rank limit $4`, [id, viewer, only, limit]);
  return rows.map((r) => ({ userId: r.user_id, rank: r.rank, handle: r.handle, displayName: r.display_name, score: r.score, accuracy: r.accuracy, maxCombo: r.max_combo, at: r.finished_at, roundId: r.id, review: r.review }));
}
const toRow = ({ userId: _u, roundId: _r, review: _w, ...row }) => row;
const board = async (...args) => (await ranked(...args)).map(toRow);

const ON_VIDEO = 'r.video_id = $1';
/** The board stops at the end time, or earlier if an admin closed it. The song's own artist never ranks. */
const IN_CONTEST = `r.contest_id = $1 and exists (select 1 from contests c left join videos v on v.id = c.video_id
  where c.id = r.contest_id and r.finished_at <= c.ends_at and (c.closed_at is null or r.finished_at <= c.closed_at) and v.user_id is distinct from r.user_id)`;

export const videoBoard = (db, videoId, options) => board(db, ON_VIDEO, videoId, options);
export const contestBoard = (db, contestId, options) => board(db, IN_CONTEST, contestId, options);
export const placeOnVideo = async (db, videoId, userId) => (await videoBoard(db, videoId, { viewer: userId, only: userId }))[0] ?? null;
export const placeInContest = async (db, contestId, userId) => (await contestBoard(db, contestId, { viewer: userId, only: userId }))[0] ?? null;

/* ---------- ending a contest: every function here runs inside the caller's transaction ---------- */

const SAVED_ROWS = 1000;                // far past anyone who could win
const CAN_WIN = 3;
/** Puts back the places of people who deleted their account after the winners were named: their rounds are gone. */
const withLeft = (rows, saved) => [...rows, ...(saved?.board.filter((r) => !r.userId) ?? [])]
  .sort((a, b) => b.score - a.score || Date.parse(a.at) - Date.parse(b.at)).map((r, i) => ({ ...r, rank: i + 1 }));

/** Who would be where if every round a person hasn't decided about turned out fine. contest: its row. */
export const possiblePlaces = async (t, contest) =>
  withLeft(await ranked(t, IN_CONTEST, contest.id, { limit: 10, reviews: `'none','cleared','flagged'` }), contest.results);
/** How many of the places that could win still need a person to look at them. */
export const placesToCheck = (places) => places.slice(0, CAN_WIN).filter((p) => p.userId && p.review !== 'cleared').length;

async function results(t, contest) {
  const { players } = await t.one(`${RANKED_SQL(IN_CONTEST)} select count(*) as players from ranked`, [contest.id, null]);
  const board = withLeft(await ranked(t, IN_CONTEST, contest.id, { limit: SAVED_ROWS }), contest.results);
  return { players: players + board.filter((r) => !r.userId).length, board };
}
const saveResults = (t, id, saved) => t.query('update contests set results = $2 where id = $1', [id, saved]);
const winnersOf = (saved) => saved.board.slice(0, CAN_WIN).map((r) => r.roundId);

/**
 * Names the winners: saves the final board and closes the contest. Only a person may set this off, and only once a person
 * has cleared every place that could win. Returns { toCheck } if some still wait, otherwise { winners }: their rounds.
 */
export async function closeContest(t, id, now = new Date()) {
  const contest = await t.one(`select * from contests where id = $1 and status = 'scheduled' for update`, [id]);
  if (!contest) return null;
  const toCheck = placesToCheck(await possiblePlaces(t, contest));
  if (toCheck) return { toCheck };
  const saved = await results(t, contest);
  await t.query(`update contests set status = 'closed', closed_at = $2, results = $3 where id = $1`, [id, now, saved]);
  return { winners: winnersOf(saved) };
}

/** Rounds we set aside that a person still has to look at. */
const WAITING_SQL = (id) => `(select count(*) from rounds r join users u on u.id = r.user_id where r.contest_id = ${id} and r.review = 'flagged' and u.banned_at is null)`;

export const CALLED_OFF_BY_ARTIST = 'The artist took this song down, so the contest was called off.';
export const CALLED_OFF_BY_US = 'This song was taken down, so the contest was called off.';

/**
 * For songs that go away: call it before the videos are deleted or hidden. Contests that aren't over yet are called off,
 * and note is what their page says. Contests that are over keep their results.
 */
export async function songGone(t, videoIds, { now, note, adminId = null }) {
  const running = await t.many(`update contests set status = 'cancelled', closed_at = $2, note = $3
    where video_id = any($1) and status = 'scheduled' and ends_at > $2 returning id`, [videoIds, now, note]);
  for (const { id } of running) await audit(t, adminId, 'contest.cancel', `contest:${id}`, { why: note });
  for (const { id } of await t.many(`select id from contests where video_id = any($1) and status <> 'cancelled'`, [videoIds])) {
    await audit(t, adminId, 'contest.song-gone', `contest:${id}`, { why: 'The song was taken down after the contest ended. The results stay.' });
  }
}

const CONTESTS_OF = '(select contest_id from rounds where id = $1 or user_id = $2)';
/** Call it before changing a round or a person, so nobody names the winners from the old board at the same moment. */
export const holdContests = (t, { roundId = null, userId = null }) => t.query(`select 1 from contests where id in ${CONTESTS_OF} order by id for update`, [roundId, userId]);

/**
 * Works out saved results again after an admin's decision about a round or a person. If someone nobody has checked moves
 * up to a place that wins, the contest goes back to being checked until the winners are named again.
 */
export async function refreshResults(t, { roundId = null, userId = null }, adminId, now) {
  for (const c of await t.many(`select * from contests where results is not null and id in ${CONTESTS_OF}`, [roundId, userId])) {
    const saved = JSON.parse(JSON.stringify(await results(t, c))), change = { from: winnersOf(c.results), to: winnersOf(saved) };
    await saveResults(t, c.id, saved);
    if (c.status !== 'closed') continue;
    if (placesToCheck(await possiblePlaces(t, c))) {
      await t.query(`update contests set status = 'scheduled', ends_at = least(ends_at, closed_at), closed_at = null, reopened_at = $2 where id = $1`, [c.id, now]);
      await audit(t, adminId, 'contest.reopen', `contest:${c.id}`, { ...change, why: 'Someone nobody has checked moved up to a winning place.' });
    } else if (change.from.join() !== change.to.join()) await audit(t, adminId, 'contest.winners-changed', `contest:${c.id}`, change);
  }
}
/** Takes the name off someone's places in finished contests. Call it before their account is deleted. */
export async function leaveResults(t, userId) {
  const closed = await t.many(`select id, results from contests where results is not null and id in (select contest_id from rounds where user_id = $1) for update`, [userId]);
  for (const c of closed) {
    const mine = c.results.board.find((r) => r.userId === userId);
    if (!mine) continue;
    Object.assign(mine, { userId: null, handle: null, displayName: 'Someone who left' });
    await saveResults(t, c.id, c.results);
    await audit(t, null, 'contest.player-left', `contest:${c.id}`, { place: mine.rank });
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
    ...(state === 'closed' ? { winners: (saved?.board ?? []).slice(0, CAN_WIN).map(toRow) } : {}),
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
