import express from 'express';
import { PUBLIC_ARTIST_SQL, PUBLIC_VIDEO_SQL, countedUser } from '../lib/shapes.js';
import { utcDay } from './tips.js';

const DAY = 86_400_000, CACHE_MS = 60_000, MAX_DAYS = 90;

const DEFINITIONS = {
  counting: 'Every number is counted from our database. Accounts that belong to BlazeTV staff or are used for testing, and accounts we closed, are left out, and so is everything that happens on their videos. Days start at midnight UTC.',
  person: 'A person is one account when signed in, or one browser when not. Someone who uses two browsers without signing in counts twice.',
  week: 'This week means today and the 6 days before it. Last week means the 7 days before that.',
  viewers: 'People who watched at least one video for 8 seconds or longer.',
  players: 'People who finished at least one Arena round and scored points, signed in or not. Rounds with no points, and rounds we refused for cheating, never count.',
  signedInPlayers: 'Players who have an account.',
  guestPlayers: "Players without an account, counted by browser. We count at most 20 new guests a day from one internet connection, so clearing cookies can't run this number up.",
  returningPlayers: 'Signed-in players who finished a round this week and also finished one last week.',
  returnRate: "The share of last week's signed-in players who came back and finished a round this week. Empty when nobody signed in played last week.",
  tipClicks: "Times someone opened an artist's tip link: once per person, artist and day. We count at most 100 a day from one internet connection, and 20 for one artist. We can't see whether they paid, and we take nothing.",
  artists: 'Artists with at least one video up right now.',
  videos: 'Videos up right now.',
  views: 'Times a video was watched for 8 seconds or longer: once per browser, video and day. We count at most 200 a day from one internet connection, and 20 for one video. Views of deleted videos are gone from the total.',
  rounds: 'Arena rounds played to the end with points scored. We count at most 200 guest rounds a day from one internet connection.',
  shares: 'Times someone shared a video, artist, contest or score: once per browser, thing and day.',
};

// Everything that counts, one row per event. who = the person, member = their account if signed in,
// p = the person's account, o = the account that owns the video.
const COUNTED = `(p.id is null or ${countedUser('p')}) and (o.id is null or ${countedUser('o')})`;
const VIEWS = `select vw.day, coalesce(vi.user_id, vi.id) as who from views vw
  join visitors vi on vi.id=vw.visitor_id left join users p on p.id=vi.user_id
  join videos v on v.id=vw.video_id join users o on o.id=v.user_id
  where not vi.is_test and ${COUNTED}`;
const ROUNDS = `select (r.finished_at at time zone 'utc')::date as day, coalesce(r.user_id, vi.user_id, vi.id) as who, r.user_id as member, p.id is null as guest from rounds r
  left join visitors vi on vi.id=r.visitor_id left join users p on p.id=coalesce(r.user_id, vi.user_id)
  left join videos v on v.id=r.video_id left join users o on o.id=v.user_id
  where r.status='finished' and r.score > 0 and not r.uncounted and r.review<>'refused' and (r.user_id is not null or vi.is_test is not true) and ${COUNTED}`;
// distinct: someone with two browsers is still one person
const TIPS = `select distinct t.artist_id, t.day, coalesce(vi.user_id, vi.id) as who from tip_clicks t
  join visitors vi on vi.id=t.visitor_id left join users p on p.id=vi.user_id join users o on o.id=t.artist_id
  where not vi.is_test and ${COUNTED}`;
const SHARES = `select count(*) as n from shares s
  join visitors vi on vi.id=s.visitor_id left join users p on p.id=vi.user_id
  left join contests c on s.target='contest' and c.id=s.target_id
  left join rounds r on s.target='score' and r.id=s.target_id
  left join videos v on v.id=coalesce(c.video_id, r.video_id, case when s.target in ('video','score') then s.target_id end)
  left join users o on o.id=coalesce(v.user_id, case when s.target='artist' then s.target_id end)
  where not vi.is_test and r.uncounted is not true and ${COUNTED}`;
const perDay = (count) => `(select coalesce(json_object_agg(day, n), '{}') from (select day, ${count} as n from e where day >= $3 group by day) d)`;

async function compute(db, now) {
  const today = utcDay(now), weekStart = utcDay(now - 6 * DAY), lastWeekStart = utcDay(now - 13 * DAY), firstShown = utcDay(now - (MAX_DAYS - 1) * DAY);
  const [views, rounds, tips, shares, up] = await Promise.all([
    db.one(`with e as materialized (${VIEWS}) select
      (select count(*) from e) as total, (select min(day) from e) as first,
      (select count(distinct who) from e where day between $2 and $1) as week, ${perDay('count(distinct who)')} as days`, [today, weekStart, firstShown]),
    db.one(`with e as materialized (${ROUNDS}),
      this_week as (select distinct member from e where member is not null and day between $2 and $1),
      last_week as (select distinct member from e where member is not null and day >= $4 and day < $2)
      select (select count(*) from e) as total, (select count(distinct who) from e) as players, (select count(distinct who) from e where guest) as guests,
      (select min(day) from e) as first, (select count(distinct who) from e where day between $2 and $1) as week,
      (select count(distinct who) from e where guest and day between $2 and $1) as week_guests,
      (select count(*) from last_week) as last_week, (select count(*) from last_week join this_week using (member)) as returning,
      ${perDay('count(distinct who)')} as days`, [today, weekStart, firstShown, lastWeekStart]),
    db.one(`with e as materialized (${TIPS}) select
      (select count(*) from e) as total, (select min(day) from e) as first,
      (select count(*) from e where day between $2 and $1) as week, ${perDay('count(*)')} as days`, [today, weekStart, firstShown]),
    db.one(SHARES),
    db.one(`select (select count(*) from users a where ${PUBLIC_ARTIST_SQL} and ${countedUser('a')}) as artists,
      (select count(*) from videos v join users a on a.id=v.user_id where ${PUBLIC_VIDEO_SQL} and ${countedUser('a')}) as videos`),
  ]);

  const startedAt = [views.first, rounds.first, tips.first].filter(Boolean).sort()[0] ?? null;
  const days = [];
  if (startedAt) {
    for (let t = Date.parse(startedAt > firstShown ? startedAt : firstShown); utcDay(t) <= today; t += DAY) {
      const day = utcDay(t);
      days.push({ day, viewers: views.days[day] ?? 0, players: rounds.days[day] ?? 0, tipClicks: tips.days[day] ?? 0 });
    }
  }
  return {
    updatedAt: new Date(now).toISOString(), startedAt,
    week: {
      viewers: views.week, players: rounds.week, signedInPlayers: rounds.week - rounds.week_guests, guestPlayers: rounds.week_guests, returningPlayers: rounds.returning,
      returnRate: rounds.last_week ? Math.round((rounds.returning / rounds.last_week) * 1000) / 1000 : null,
      tipClicks: tips.week,
    },
    total: { artists: up.artists, videos: up.videos, views: views.total,
      players: rounds.players, signedInPlayers: rounds.players - rounds.guests, guestPlayers: rounds.guests, rounds: rounds.total, tipClicks: tips.total, shares: shares.n },
    days, definitions: DEFINITIONS,
  };
}

export default function routes({ db, clock }) {
  const router = express.Router();
  let cached = null;
  router.get('/numbers', async (_req, res) => {
    const now = clock.now();
    if (!cached || Math.abs(now - cached.at) >= CACHE_MS) {
      const fresh = { at: now, numbers: compute(db, now) };          // everyone who asks meanwhile waits for the same count
      cached = fresh;
      fresh.numbers.catch(() => { if (cached === fresh) cached = null; });
    }
    res.json(await cached.numbers);
  });
  return router;
}
