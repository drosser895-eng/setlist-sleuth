import crypto from 'node:crypto';
import { ApiError, badRequest, conflict, forbidden, notFound, signInNeeded } from '../lib/errors.js';
import { countedUser, PUBLIC_VIDEO_SQL } from '../lib/shapes.js';
import { dealNotes, LANES, scoreRound, tapAllowed } from '../../shared/arena/score.js';
import { looksFor } from '../../shared/arena/looks.js';
import { contestState, MAX_LAG_MS, placeInContest, placeOnVideo, shareContest } from './contests.js';
import { checkTiming, checkTogether, errorsOf } from './machine.js';

export const LEAD_MS = 8_000;          // how far ahead of the server's clock notes are shown
const EARLY_MS = 150;                  // two clocks never agree to the last millisecond
const READY_MS = 10 * 60_000;          // how long a round waits for its player to press start
export const TRIES_A_DAY = 10;
const DROPS_FORGIVEN = 10;             // lost rounds a day that cost no try; more than that is no longer bad luck

const BEST_ROUNDS = 50;                // of a player's, weighed together

const LOST = "We lost touch with your phone for too long, so this round doesn't count. Play again when your signal is back.";
const TOGETHER = "This player's best rounds, taken together, are more exact or easier to guess than a person's.";
const WAITED = 'This round waited too long to start. Start a new one.';
const REPLACED = 'You started another round, so this one stopped.';
const CHANGED = 'This song was just updated, so this round had to stop. Start a new one.';
const GONE = 'This song was taken down, so this round had to stop. Pick another one.';
const over = (message) => new ApiError(409, 'round_over', message);

/* ---------- notes ---------- */

/** Numbers nobody can guess without the round's secret, however many they have seen. */
function secretNumbers(seed) {
  const key = Buffer.from(seed, 'hex'); let n = 0;
  return () => crypto.createHmac('sha256', key).update(String(n++)).digest().readUIntBE(0, 6) / 2 ** 48;
}
const notesOf = (round) => dealNotes(round.beats, secretNumbers(round.seed));
const between = (notes, from, to) => notes.filter(([t]) => t > from && t <= to);

/* ---------- who and when ---------- */

const ROUND_SQL = `select r.*, c.beats, c.duration_ms, c.version as chart_now from rounds r left join charts c on c.video_id = r.video_id`;

/** Locks the player's own round until the transaction ends, so two requests never work on it at once. */
async function lockRound(t, id, { userId, visitor }) {
  const round = await t.one(`${ROUND_SQL} where r.id = $1 and (r.user_id = $2 or (r.user_id is null and r.visitor_id = $3)) for update of r`, [id, userId, visitor]);
  if (!round) throw notFound("We couldn't find that round. Start a new one.");
  return round;
}

/** Why this round can't go on, or null. Waiting too long ends it, whoever asks first. */
function whyOver(round, now) {
  if (round.status === 'void') return round.void_reason;
  if (!round.video_id) return GONE;
  if (round.chart_now !== round.chart_version) return CHANGED;
  if (round.status === 'ready' && now - round.created_at > READY_MS) return WAITED;
  if (round.status === 'playing' && (now - round.started_at - round.committed_ms > MAX_LAG_MS || round.started_at - now > MAX_LAG_MS)) return LOST;   // started later than now: the server's clock was put back
  return null;
}
const voidRound = (t, id, reason) => t.query(`update rounds set status = 'void', void_reason = $2 where id = $1 and status in ('ready','playing')`, [id, reason]);

/**
 * Runs work(t, round, now, contest) under the round's lock. A round that is over is saved as void before the player hears
 * about it. shared: also hold its contest, player and song, for work that goes further than the round itself.
 */
async function withRound({ db, clock }, id, who, work, { shared = false } = {}) {
  const out = await db.tx(async (t) => {
    const of = shared && await t.one('select contest_id, user_id, video_id from rounds where id = $1', [id]);
    const contest = of ? await shareContest(t, { contestId: of.contest_id, userId: of.user_id, videoId: of.video_id }) : null;
    const round = await lockRound(t, id, who);
    const now = new Date(clock.now());                             // read after the lock: waiting for it takes time too
    if (round.status !== 'finished') {
      const reason = whyOver(round, now);
      if (reason) { await voidRound(t, id, reason); return { reason: reason + await triesNote(t, round, now) }; }
    }
    return { value: await work(t, round, now, contest) };
  });
  if (out.reason) throw over(out.reason);
  return out.value;
}

/** Closes rounds nobody came back to. One that is locked is being played or deleted right now, so it is left alone. */
const sweep = (db, now) => db.query(`update rounds set status = 'void', void_reason = case when status = 'ready' then $2 else $3 end
  where id in (select id from rounds where (status = 'ready' and created_at < $1::timestamptz - make_interval(secs => $4))
     or (status = 'playing' and (started_at < $1::timestamptz - make_interval(secs => (committed_ms + $5) / 1000.0) or started_at > $1::timestamptz + make_interval(secs => $5 / 1000.0))) for update skip locked)`,
  [now, WAITED, LOST, READY_MS / 1000, MAX_LAG_MS]);

/* ---------- contests ---------- */

export async function triesLeft(db, contestId, userId, now) {
  const day = new Date(now); day.setUTCHours(0, 0, 0, 0);
  const { done, lost } = await db.one(`select count(*) filter (where status in ('finished','playing')) as done, count(*) filter (where status = 'void') as lost
    from rounds where contest_id = $1 and user_id = $2 and started_at >= $3`, [contestId, userId, day]);
  return Math.max(0, TRIES_A_DAY - done - Math.max(0, lost - DROPS_FORGIVEN));
}

async function triesNote(t, round, now) {
  if (!round.contest_id) return '';
  const left = await triesLeft(t, round.contest_id, round.user_id, now);
  return left === 1 ? ' You have 1 try left today.' : ` You have ${left} tries left today.`;
}

/** A round that finishes after the end doesn't count, so nobody starts one that could, even on a slow line. */
const tooLate = (contest, durationMs, now) => contest.ends_at - now < durationMs + MAX_LAG_MS;

async function checkContest(t, { contestId, videoId, user, durationMs, now }) {
  if (!user) throw signInNeeded('Sign in to enter the contest. You can practice the song without an account.');
  const c = await t.one('select c.*, v.user_id as artist_id from contests c join videos v on v.id = c.video_id where c.id = $1', [contestId]);
  if (!c) throw notFound("We couldn't find that contest.");
  if (c.video_id !== videoId) throw badRequest('That song is not the one this contest is played on.', 'videoId');
  const state = contestState(c, now);
  if (state === 'upcoming') throw conflict("This contest hasn't started yet. You can practice the song until it does.");
  if (state === 'cancelled') throw conflict('This contest was called off. You can still play the song for fun.');
  if (state !== 'open') throw conflict('This contest has ended. You can still play the song for fun.');
  if (c.artist_id === user.id) throw forbidden("This is your own song, so you can't enter its contest. You can still play it for fun.");
  if (user.role === 'admin') throw forbidden("Admins can't enter contests. You can still play the song for fun.");
  if (tooLate(c, durationMs, now)) throw conflict('This contest ends before a round could finish. You can still play the song for fun.');
  if (!(await triesLeft(t, contestId, user.id, now))) throw conflict(`You've used your ${TRIES_A_DAY} tries for today. Come back tomorrow, or play the song for practice.`);
}

/* ---------- a round, step by step ---------- */

/** A person has one round at a time: a new one ends the last. */
export async function createRound({ db, clock }, { user, visitor, videoId, contestId }) {
  const now = new Date(clock.now());
  await sweep(db, now);
  return db.tx(async (t) => {
    await shareContest(t, { contestId });
    await t.query('select pg_advisory_xact_lock(hashtextextended($1, 30))', [user?.id ?? visitor]);
    await shareContest(t, { userId: user?.id, videoId });
    const chart = await t.one(`select c.* from charts c join videos v on v.id = c.video_id join users a on a.id = v.user_id
      where v.id = $1 and v.allow_arena and v.arena_ready and ${PUBLIC_VIDEO_SQL}`, [videoId]);
    if (!chart) throw notFound("That song isn't in the Arena. Pick another one.");
    await t.query(`update rounds set status = 'void', void_reason = $3 where status in ('ready','playing') and (user_id = $1 or (user_id is null and visitor_id = $2))`,
      [user?.id ?? null, visitor, REPLACED]);
    if (contestId) await checkContest(t, { contestId, videoId, user, durationMs: chart.duration_ms, now });
    const seed = crypto.randomBytes(16).toString('hex'), revealedMs = Math.min(LEAD_MS, chart.duration_ms);
    const { id } = await t.one(`insert into rounds(user_id, visitor_id, video_id, contest_id, seed, chart_version, revealed_ms, created_at)
      values ($1,$2,$3,$4,$5,$6,$7,$8) returning id`, [user?.id ?? null, visitor, videoId, contestId, seed, chart.version, revealedMs, now]);
    return {
      roundId: id, audioUrl: `/media/videos/${videoId}/arena.m4a`, durationMs: chart.duration_ms, leadMs: LEAD_MS, maxLagMs: MAX_LAG_MS,
      notes: between(notesOf({ seed, beats: chart.beats }), -1, revealedMs), revealedMs, noteCount: chart.beats.length,
    };
  });
}

export function startRound(ctx, id, who) {
  return withRound(ctx, id, who, async (t, round, now, c) => {
    if (round.status !== 'ready') throw new ApiError(409, 'already_started', 'This round has already started. Start a new one.');
    if (c && (contestState(c, now) !== 'open' || tooLate(c, round.duration_ms, now))) throw conflict('This contest ended before you pressed start. You can still play the song for fun.');
    await t.query(`update rounds set status = 'playing', started_at = $2 where id = $1`, [id, now]);
    return {};
  }, { shared: true });
}

/** Checks new taps against the round and the clock. Throws on anything a fair phone never sends. */
function checkTaps(round, { upTo, inputs }, elapsed) {
  if (!Number.isSafeInteger(upTo) || upTo < round.committed_ms || upTo > round.duration_ms) throw badRequest("That part of the round isn't valid.", 'upTo');
  if (upTo > elapsed + EARLY_MS) throw badRequest("That part of the song hasn't played yet.", 'upTo');
  if (!Array.isArray(inputs) || inputs.length > 1000) throw badRequest("Those taps aren't valid.", 'inputs');
  const all = round.inputs.slice(-40), fresh = [];                 // enough earlier taps to check the pace across two beats
  let last = round.committed_ms;
  for (const tap of inputs) {
    const ok = Array.isArray(tap) && tap.length === 2 && Number.isSafeInteger(tap[0]) && Number.isSafeInteger(tap[1]) && tap[1] >= 0 && tap[1] < LANES
      && tap[0] >= last && tap[0] > round.committed_ms && tap[0] <= upTo;
    if (!ok) throw badRequest("Those taps aren't valid.", 'inputs');
    if (!tapAllowed(all, tap[0], tap[1])) throw badRequest('That is more taps than two hands can make.', 'inputs');
    all.push(tap); fresh.push(tap); last = tap[0];
  }
  return fresh;
}
const digest = (value) => crypto.createHash('sha256').update(JSON.stringify(value)).digest('hex');

/** Takes the latest taps for good and shows the next notes. The same beat sent again gets the same answer. */
export function beatRound(ctx, id, who, { seq, upTo, inputs }) {
  return withRound(ctx, id, who, async (t, round, now) => {
    if (round.status !== 'playing') throw conflict(round.status === 'ready' ? "This round hasn't started yet." : 'This round is already finished.');
    if (!Number.isSafeInteger(seq) || seq < 1) throw badRequest("That beat isn't valid.", 'seq');
    const sent = digest([upTo, inputs]);
    if (seq === round.beat_seq && round.last_beat.sent === sent) return round.last_beat.answer;
    if (seq !== round.beat_seq + 1) throw conflict('That part of the round has already been counted, or came too soon.', 'seq');
    const elapsed = now - round.started_at, fresh = checkTaps(round, { upTo, inputs }, elapsed);
    const revealedMs = Math.max(round.revealed_ms, Math.min(round.duration_ms, elapsed + LEAD_MS));
    const answer = { notes: between(notesOf(round), round.revealed_ms, revealedMs), revealedMs };
    await t.query(`update rounds set inputs = inputs || $2::jsonb, committed_ms = $3, revealed_ms = $4, beat_seq = $5, last_beat = $6 where id = $1`,
      [id, JSON.stringify(fresh), upTo, revealedMs, seq, JSON.stringify({ sent, answer })]);
    return answer;
  });
}

const BEST_SCORE_SQL = `select max(score) as best from rounds where user_id = $1 and id <> $2 and status = 'finished' and review in ('none','cleared')`;

/**
 * Ends the round and works out the score from the taps. Sending the same ending again gives the same result.
 * countGuest(isNew) says whether a guest's round goes into the public numbers.
 */
export async function finishRound(ctx, id, who, { upTo, inputs }, countGuest = () => true) {
  const sent = digest([upTo, inputs]);
  const round = await withRound(ctx, id, who, async (t, r, now, contest) => {
    if (r.status === 'finished') {
      if (r.last_beat.sent !== sent) throw conflict('This round is already finished.');
      return r;
    }
    if (r.status !== 'playing') throw conflict("This round hasn't started yet.");
    if (now - r.started_at < r.duration_ms) throw conflict("The song isn't over yet.");
    const all = [...r.inputs, ...checkTaps(r, { upTo, inputs }, now - r.started_at)];
    const notes = notesOf(r), { errors: _, hits, ...result } = scoreRound(notes, all);
    let look = { reason: null, evidence: null };
    if (r.user_id) {
      const others = `select inputs, errors from rounds where video_id = $1 and id <> $2 and chart_version = $3 and status = 'finished'`;
      const earlier = await t.many(`(${others} and user_id = $4 order by finished_at desc limit 40)
        union all (${others} and user_id is distinct from $4 order by finished_at desc limit 40)`, [r.video_id, id, r.chart_version, r.user_id]);
      look = checkTiming({ notes, hits, inputs: all, earlier });
      const best = await t.many(`select id, steadiness as evidence, accuracy from rounds where user_id = $1 and status = 'finished' and review <> 'cleared' and steadiness is not null order by accuracy desc limit $2`,
        [r.user_id, BEST_ROUNDS]);
      const odd = checkTogether([...best, { id, evidence: look.evidence, accuracy: result.accuracy }]);
      if (odd.length) {
        await t.query(`update rounds set review = 'flagged', review_reason = $2 where id = any($1) and review = 'none'`, [odd, TOGETHER]);
        if (odd.includes(id)) look.reason ??= TOGETHER;
      }
    }
    const uncounted = !r.user_id && result.score > 0
      && !countGuest(!await t.one(`select 1 from rounds where visitor_id = $1 and user_id is null and status = 'finished' and score > 0 and not uncounted limit 1`, [r.visitor_id]));
    // Two servers' clocks differ a little. Once a contest is over, a round is late, whatever this clock says.
    const at = contest && contestState(contest, now) !== 'open' ? new Date(Math.max(now, +contest.ends_at + 1)) : now;
    return t.one(`update rounds set status = 'finished', finished_at = $2, inputs = $3, committed_ms = $4, score = $5, accuracy = $6, max_combo = $7,
        review = $8, review_reason = $9, last_beat = $10, steadiness = $11, uncounted = $12, errors = $13 where id = $1 returning *`,
      [id, at, JSON.stringify(all), r.duration_ms, result.score, result.accuracy, result.maxCombo, look.reason ? 'flagged' : 'none', look.reason, JSON.stringify({ sent, result }), look.evidence, uncounted, JSON.stringify(errorsOf(notes, hits))]);
  }, { shared: true });
  const answer = { result: round.last_beat.result, ...(await standing(ctx.db, round)) };
  if (round.contest_id) answer.triesLeft = await triesLeft(ctx.db, round.contest_id, round.user_id, new Date(ctx.clock.now()));
  return answer;
}

/** Where this round leaves its player. */
async function standing(db, round) {
  const underReview = round.review === 'flagged';
  if (!round.user_id) {
    const { ahead } = await db.one(`select count(distinct r.user_id) as ahead from rounds r join users u on u.id = r.user_id
      where r.video_id = $1 and r.status = 'finished' and r.review in ('none','cleared') and r.score >= $2 and u.banned_at is null and ${countedUser('u')}`, [round.video_id, round.score]);
    return { ranked: false, rank: null, best: null, underReview, newLooks: [], wouldRank: round.score > 0 ? ahead + 1 : null };
  }
  const place = await (round.contest_id ? placeInContest(db, round.contest_id, round.user_id) : placeOnVideo(db, round.video_id, round.user_id));
  const { best } = await db.one(BEST_SCORE_SQL, [round.user_id, round.id]), counts = ['none', 'cleared'].includes(round.review);
  const had = looksFor(best);
  return {
    ranked: Boolean(place) && counts && round.score > 0, rank: place?.rank ?? null, best: place?.score ?? null, underReview,
    newLooks: counts ? looksFor(Math.max(round.score, best ?? 0)).filter((l) => !had.includes(l)) : [],
  };
}
