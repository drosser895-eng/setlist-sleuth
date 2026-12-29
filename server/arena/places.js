import { alike, LIMIT, mean, spreadOf } from './machine.js';
import { standings, stillPlaying, toContest, videosById } from './contests.js';

const ROUNDS_COMPARED = 100;            // of a player's in one contest

/** What a person needs to judge each of the top 10 places of a contest before the winners are named. */
export async function contestPlaces(ctx, id, now) {
  const { db } = ctx, row = await db.one('select * from contests where id = $1', [id]);
  if (!row) return null;
  const { possible, toCheck } = await standings(db, row), top = possible.slice(0, 10), playing = await stillPlaying(db, id, now);
  const contest = await toContest(ctx, row, (await videosById(db, [row.video_id])).get(row.video_id) ?? null, now);
  return { contest, toCheck, playing, canName: contest.state === 'checking' && !toCheck && !playing, places: await Promise.all(top.map((p) => place(db, id, p))) };
}

async function place(db, contestId, { rank, userId, roundId, handle, displayName, score, accuracy, at, review }) {
  const shown = { rank, handle, displayName, score, accuracy, at };
  if (!userId) return { ...shown, round: null };                    // they deleted their account, and their rounds with it
  const [round, others, player] = await Promise.all([
    db.one('select review_reason, steadiness, errors, chart_version from rounds where id = $1', [roundId]),
    db.many(`select errors, chart_version from rounds where user_id = $1 and contest_id = $2 and id <> $3 and status = 'finished' order by finished_at desc limit $4`, [userId, contestId, roundId, ROUNDS_COMPARED]),
    db.one(`select u.created_at, count(r.id) as rounds, count(r.id) filter (where r.review = 'refused') as refused, count(r.id) filter (where r.review = 'flagged') as flagged,
      count(r.id) filter (where r.contest_id = $2) as here from users u left join rounds r on r.user_id = u.id and r.status = 'finished' where u.id = $1 group by u.id`, [userId, contestId]),
  ]);
  const hits = round.errors?.filter((e) => e !== null) ?? [], comparable = round.errors ? others.filter((o) => o.errors && o.chart_version === round.chart_version) : [];
  return {
    ...shown,
    round: {
      id: roundId, review, reason: round.review_reason, odd: round.steadiness >= LIMIT ? 'very' : round.steadiness > 0 ? 'a little' : 'no',
      errors: round.errors,                                          // how early (minus) or late each note was hit, in ms, null for a miss
      average: hits.length ? mean(hits) : null, spread: hits.length > 1 ? spreadOf(hits) : null,
    },
    player: { joinedAt: player.created_at, rounds: player.rounds, here: player.here, refused: player.refused, flagged: player.flagged,
      alike: comparable.length ? Math.max(0, ...comparable.map((o) => alike(round.errors, o.errors))) : null },
  };
}
