import express from 'express';
import { badRequest, conflict, notFound } from '../lib/errors.js';
import { bodyOf, isUuid, pageParams, text, uuidParam } from '../lib/validate.js';
import { requireAdmin } from '../lib/auth.js';
import { audit } from '../lib/audit.js';
import { DEFAULT_CONTEST_RULES } from '../lib/contestrules.js';
import { PUBLIC_VIDEO_SQL, toMyVideo, videoSelect } from '../lib/shapes.js';
import { CALLED_OFF_BY_US, allContests, closeContest, contestState, holdContestList, holdContests, holdPeople, songGone, withContests } from '../arena/contests.js';
import { contestPlaces } from '../arena/places.js';
import { createResetLink } from './auth.js';

const DAY = 86_400_000;

// What each button does to a video: the states it works from, and what it says when it can't.
const VIDEO_ACTIONS = {
  approve: { from: ['review'], to: 'live', no: "That video isn't waiting for a check." },
  reject: { from: ['review'], to: 'rejected', no: "That video isn't waiting for a check. To take down a live one, remove it.", reason: "This video doesn't fit our rules, so we couldn't put it up." },
  remove: { from: ['live', 'review'], to: 'removed', no: "That video isn't up, so there is nothing to remove.", reason: 'We took this video down because it broke our rules.' },
  restore: { from: ['removed', 'rejected'], to: 'live', no: "That video can't be put back. Only removed or rejected videos can." },
};
const ROUND_ACTIONS = {
  // Both also work on rounds nobody flagged, because a person checks the top of the board before anyone wins.
  clear: { from: ['none', 'flagged', 'refused'], to: 'cleared', no: 'That round was already cleared.' },
  refuse: { from: ['none', 'flagged', 'cleared'], to: 'refused', no: 'That round was already refused.' },
};

const toAdminUser = (u) => ({
  id: u.id, handle: u.handle, displayName: u.display_name, email: u.email, role: u.role, isArtist: u.is_artist, trusted: u.trusted,
  isTest: u.is_test, bannedAt: u.banned_at, createdAt: u.created_at, videoCount: u.video_count,
});
const ADMIN_USER_SQL = `select u.id,u.handle,u.display_name,u.email,u.role,u.is_artist,u.trusted,u.is_test,u.banned_at,u.created_at,
  (select count(*) from videos v where v.user_id=u.id and v.status='live') as video_count from users u`;

export default function routes(ctx) {
  const { db, config, clock } = ctx;
  const router = express.Router();
  router.use('/admin', requireAdmin);
  const now = () => new Date(clock.now());
  const reasonOf = (req) => text(bodyOf(req).reason, 'reason', { max: 500, label: 'The reason' });

  router.get('/admin/queue', async (_req, res) => {
    const [videos, reports, rounds, contests, counts] = await Promise.all([
      db.many(`${videoSelect()} where v.status='review' and a.banned_at is null order by v.created_at limit 100`),
      db.many(`select r.*, t.handle as target_handle, t.display_name as target_name from reports r
        left join users t on r.target='artist' and t.id=r.target_id where r.status='open' order by r.created_at limit 100`),
      db.many(`select r.id,r.score,r.accuracy,r.review_reason,r.created_at,r.video_id,v.title as video_title,u.handle,u.display_name,c.id as contest_id,c.title as contest_title
        from rounds r left join videos v on v.id=r.video_id left join users u on u.id=r.user_id left join contests c on c.id=r.contest_id
        where r.review='flagged' order by r.created_at limit 100`),
      db.many(`select id,title,ends_at from contests where status='scheduled' and ends_at<=$1 order by ends_at`, [now()]),
      db.one(`select (select count(*) from videos v join users a on a.id=v.user_id where v.status='review' and a.banned_at is null) as videos,
        (select count(*) from reports where status='open') as reports, (select count(*) from rounds where review='flagged') as rounds`),
    ]);
    const reported = new Map((await db.many(`${videoSelect()} where v.id = any($1)`, [reports.filter((r) => r.target === 'video').map((r) => r.target_id)])).map((v) => [v.id, toMyVideo(v)]));
    res.json({
      videos: videos.map(toMyVideo),
      reports: reports.map((r) => ({
        id: r.id, target: r.target, targetId: r.target_id, reason: r.reason, detail: r.detail, claimant: r.claimant, createdAt: r.created_at,
        video: reported.get(r.target_id) ?? null, artist: r.target_handle ? { handle: r.target_handle, displayName: r.target_name } : null,
      })),
      rounds: rounds.map((r) => ({
        id: r.id, video: r.video_id ? { id: r.video_id, title: r.video_title } : null, handle: r.handle, displayName: r.display_name, score: r.score, accuracy: r.accuracy,
        reviewReason: r.review_reason, contest: r.contest_id ? { id: r.contest_id, title: r.contest_title } : null, createdAt: r.created_at,
      })),
      contests: contests.map((c) => ({ id: c.id, title: c.title, endsAt: c.ends_at })),
      counts,
    });
  });

  /** Holds a video with everything around it, in the order contests.js explains. */
  async function holdVideo(tx, id, adminId) {
    await holdContests(tx, { videoId: id });
    await holdPeople(tx, [adminId, (await tx.one('select user_id from videos where id=$1', [id]))?.user_id]);
  }
  async function changeVideo(tx, adminId, id, action, reason) {
    const { from, to, no, reason: standard } = VIDEO_ACTIONS[action];
    await holdVideo(tx, id, adminId);
    const video = await tx.one('select status, playable_at, deleted_at, user_id from videos where id=$1 for update', [id]);
    if (!video || video.deleted_at) throw notFound("We couldn't find that video. Its owner may have deleted it.");
    if (!from.includes(video.status) || (action === 'restore' && !video.playable_at)) throw conflict(no);
    const why = to === 'live' ? null : reason || standard;
    await tx.query(`update videos set status=$2, status_reason=$3, published_at=case when $2='live' then coalesce(published_at,$4) else published_at end where id=$1`,
      [id, to, why, now()]);
    // After a video we took down or turned away, a person looks at the next one first.
    if (action !== 'restore') await tx.query('update users set trusted=$2 where id=$1', [video.user_id, action === 'approve']);
    if (action === 'remove') await songGone(tx, [id], { now: now(), note: CALLED_OFF_BY_US, adminId });
    await audit(tx, adminId, `video.${action}`, `video:${id}`, { from: video.status, reason: why });
  }

  for (const action of Object.keys(VIDEO_ACTIONS)) {
    router.post(`/admin/videos/:id/${action}`, async (req, res) => {
      const id = uuidParam(req.params.id), reason = reasonOf(req);
      // Read before the locks go: a moment later the owner may have deleted it.
      const video = await db.tx(async (tx) => { await changeVideo(tx, req.user.id, id, action, reason); return tx.one(`${videoSelect()} where v.id=$1`, [id]); });
      res.json({ video: toMyVideo(video) });
    });
  }

  for (const [action, status] of [['action', 'actioned'], ['dismiss', 'dismissed']]) {
    router.post(`/admin/reports/:id/${action}`, async (req, res) => {
      const id = uuidParam(req.params.id), reason = reasonOf(req);
      await db.tx(async (tx) => {
        const about = await tx.one('select target,target_id from reports where id=$1', [id]);
        if (action === 'action' && about?.target === 'video') await holdVideo(tx, about.target_id, req.user.id);
        const report = await tx.one(`update reports set status=$2, resolved_at=$3, resolved_by=$4 where id=$1 and status='open' returning target,target_id,reason`,
          [id, status, now(), req.user.id]);
        if (!report) {
          if (await tx.one('select 1 from reports where id=$1', [id])) throw conflict('Someone already dealt with that report.');
          throw notFound();
        }
        await audit(tx, req.user.id, `report.${action}`, `report:${id}`, { ...report, note: reason });
        if (action === 'action' && report.target === 'video') {
          const video = await tx.one('select status from videos where id=$1', [report.target_id]);
          const standard = report.reason === 'copyright' ? 'Someone told us this work is theirs, so we took it down.' : null;
          if (VIDEO_ACTIONS.remove.from.includes(video?.status)) await changeVideo(tx, req.user.id, report.target_id, 'remove', reason || standard);
        }
      });
      res.json({ id, status });
    });
  }

  for (const [action, { from, to, no }] of Object.entries(ROUND_ACTIONS)) {
    router.post(`/admin/rounds/:id/${action}`, async (req, res) => {
      const id = uuidParam(req.params.id), reason = reasonOf(req);
      await db.tx((tx) => withContests(tx, { roundId: id }, { adminId: req.user.id, now: now() }, async () => {
        const round = await tx.one(`select review,score from rounds where id=$1 and status='finished' and user_id is not null for update`, [id]);
        if (!round) throw notFound();
        if (!from.includes(round.review)) throw conflict(no);
        await tx.query('update rounds set review=$2 where id=$1', [id, to]);
        await audit(tx, req.user.id, `round.${action}`, `round:${id}`, { from: round.review, score: round.score, reason });
      }));
      res.json({ id, review: to });
    });
  }

  router.get('/admin/users', async (req, res) => {
    const { limit, offset } = pageParams(req.query);
    const q = text(req.query.q, 'q', { max: 100, label: 'The search' }).replace(/^@/, '').replace(/[\\%_]/g, '\\$&');
    const where = `where $1='' or u.handle ilike '%'||$1||'%' or u.display_name ilike '%'||$1||'%' or u.email ilike '%'||$1||'%'`;
    const users = await db.many(`${ADMIN_USER_SQL} ${where} order by u.created_at desc, u.id limit $2 offset $3`, [q, limit, offset]);
    const { total } = await db.one(`select count(*) as total from users u ${where}`, [q]);
    res.json({ users: users.map(toAdminUser), total });
  });

  const userActions = {
    async ban(tx, user, adminId) {
      if (user.role === 'admin') throw conflict("Admins can't be banned. Take away their admin role in the database first.");
      await tx.query('update users set banned_at=coalesce(banned_at,$2) where id=$1', [user.id, now()]);
      await tx.query('delete from sessions where user_id=$1', [user.id]);
      await tx.query('delete from password_resets where user_id=$1', [user.id]);
      await songGone(tx, (await tx.many(`select id from videos where user_id=$1 and status='live'`, [user.id])).map((v) => v.id), { now: now(), note: CALLED_OFF_BY_US, adminId });
    },
    unban: (tx, user) => tx.query('update users set banned_at=null where id=$1', [user.id]),
    async 'mark-test'(tx, user) {
      await tx.query('update users set is_test=true where id=$1', [user.id]);
      await tx.query('update visitors set is_test=true where user_id=$1', [user.id]);
    },
    async 'unmark-test'(tx, user) {
      await tx.query('update users set is_test=false where id=$1', [user.id]);
      if (user.role !== 'admin') await tx.query('update visitors set is_test=false where user_id=$1', [user.id]);
    },
  };
  /** Finds the person, runs the change and writes it down, all or nothing. */
  const onUser = async (req, action, change) => {
    const found = await db.one('select id from users where lower(handle)=$1', [text(req.params.handle, 'handle').toLowerCase()]);
    const nobody = () => notFound("We couldn't find anyone with that handle.");
    if (!found) throw nobody();
    return db.tx((tx) => withContests(tx, { userId: found.id }, { adminId: req.user.id, now: now() }, async () => {
      const user = await tx.one('select id,handle,role,banned_at from users where id=$1', [found.id]);
      if (!user) throw nobody();
      const out = await change(tx, user);
      await audit(tx, req.user.id, `user.${action}`, `user:${user.id}`, { handle: user.handle });
      return out ?? user;
    }));
  };
  for (const [action, change] of Object.entries(userActions)) {
    router.post(`/admin/users/:handle/${action}`, async (req, res) => {
      const changed = await onUser(req, action, async (tx, user) => { await change(tx, user, req.user.id); return tx.one(`${ADMIN_USER_SQL} where u.id=$1`, [user.id]); });
      res.json({ user: toAdminUser(changed) });
    });
  }
  router.post('/admin/users/:handle/reset-link', async (req, res) => {
    res.json(await onUser(req, 'reset-link', (tx, user) => {
      if (user.banned_at) throw conflict('That account is banned. Unban it first.');
      return createResetLink({ db: tx, config, clock }, user.id);
    }));
  });

  const contestFields = {
    title: (v) => text(v, 'title', { min: 3, max: 120, label: 'The title' }),
    sponsor: (v) => text(v, 'sponsor', { max: 120, label: 'The sponsor' }) || null,
    prize(v) {
      const prize = text(v, 'prize', { max: 200, label: 'The prize' }) || null;
      if (prize && !config.prizesApproved) throw badRequest('Prizes are switched off until a lawyer has approved the contest rules. Leave the prize empty for now.', 'prize');
      return prize;
    },
    rules: (v) => text(v, 'rules', { max: 10_000, label: 'The rules', multiline: true }) || DEFAULT_CONTEST_RULES,
    startsAt: (v) => time(v, 'startsAt', 'The start time'),
    endsAt: (v) => time(v, 'endsAt', 'The end time'),
    videoId(v) { if (!isUuid(v)) throw badRequest('Pick the video people will play.', 'videoId'); return v.toLowerCase(); },
  };
  const COLUMN = { title: 'title', sponsor: 'sponsor', prize: 'prize', rules: 'rules', startsAt: 'starts_at', endsAt: 'ends_at', videoId: 'video_id' };
  function time(v, field, label) {
    const t = typeof v === 'string' && /^\d{4}-\d\d-\d\d([T ]\d\d:\d\d.*)?$/.test(v) ? new Date(v) : null;
    if (!t || Number.isNaN(+t)) throw badRequest(`${label} isn't a date and time we can read.`, field);
    return t;
  }
  const readFields = (b) => Object.fromEntries(Object.entries(contestFields).filter(([k]) => b[k] !== undefined).map(([k, read]) => [k, read(b[k])]));
  function checkTimes({ startsAt, endsAt }) {
    if (endsAt <= startsAt) throw badRequest('The end has to come after the start.', 'endsAt');
    if (endsAt <= now()) throw badRequest('The end has to be in the future.', 'endsAt');
    if (endsAt - startsAt > 90 * DAY) throw badRequest('A contest can last 90 days at most.', 'endsAt');
  }
  async function checkVideo(tx, videoId, adminId) {
    await holdPeople(tx, [adminId]);
    if (!await tx.one(`select 1 from videos v join users a on a.id=v.user_id where v.id=$1 and ${PUBLIC_VIDEO_SQL} and v.allow_arena and v.arena_ready for share of v`, [videoId])) {
      throw badRequest('That video is not ready for the Arena. Pick a live one whose artist allows Arena play.', 'videoId');
    }
  }
  const sendContest = async (res, status, id) => {
    const c = await db.one('select * from contests where id=$1', [id]);
    const video = await db.one(`${videoSelect()} where v.id=$1`, [c.video_id]);
    res.status(status).json({ contest: {
      id: c.id, title: c.title, sponsor: c.sponsor, prize: config.prizesApproved ? c.prize : null, rules: c.rules, startsAt: c.starts_at, endsAt: c.ends_at,
      state: contestState(c, now()), closedAt: c.closed_at, video: video && toMyVideo(video), note: c.note,
    } });
  };

  router.get('/admin/contests', async (_req, res) => res.json({ contests: await allContests(ctx, now()) }));

  router.post('/admin/contests', async (req, res) => {
    const c = { sponsor: null, prize: null, rules: DEFAULT_CONTEST_RULES, startsAt: now(), ...readFields({ title: '', videoId: '', endsAt: '', ...bodyOf(req) }) };
    checkTimes(c);
    const { id } = await db.tx(async (tx) => {
      await holdContestList(tx);
      await checkVideo(tx, c.videoId, req.user.id);
      const row = await tx.one(`insert into contests(title,video_id,sponsor,prize,rules,starts_at,ends_at,created_by,created_at) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
        [c.title, c.videoId, c.sponsor, c.prize, c.rules, c.startsAt, c.endsAt, req.user.id, now()]);
      await audit(tx, req.user.id, 'contest.create', `contest:${row.id}`, c);
      return row;
    });
    await sendContest(res, 201, id);
  });

  const openContest = async (tx, id) => {
    const c = await tx.one('select * from contests where id=$1 for update', [id]);
    if (!c) throw notFound("We couldn't find that contest.");
    if (c.status !== 'scheduled') throw conflict(`That contest is already ${c.status}.`);
    return c;
  };

  router.patch('/admin/contests/:id', async (req, res) => {
    const id = uuidParam(req.params.id), changes = readFields(bodyOf(req));
    if (!Object.keys(changes).length) throw badRequest('Nothing to change was sent.');
    await db.tx(async (tx) => {
      if (changes.videoId) await holdContestList(tx);
      const c = await openContest(tx, id);
      if (c.ends_at <= now()) throw conflict("That contest is over, so it can't change. Check the top places, then name the winners.");
      if (c.starts_at <= now()) {
        if (changes.videoId && changes.videoId !== c.video_id) throw conflict("People may already be playing, so the video can't change now. Cancel this contest and make a new one.", 'videoId');
        if (changes.startsAt && +changes.startsAt !== +c.starts_at) throw conflict("This contest has started, so its start time can't change.", 'startsAt');
      }
      if (changes.startsAt || changes.endsAt) checkTimes({ startsAt: changes.startsAt ?? c.starts_at, endsAt: changes.endsAt ?? c.ends_at });
      if (changes.videoId && changes.videoId !== c.video_id) await checkVideo(tx, changes.videoId, req.user.id);
      const keys = Object.keys(changes);
      await tx.query(`update contests set ${keys.map((k, i) => `${COLUMN[k]}=$${i + 2}`).join(', ')} where id=$1`, [id, ...keys.map((k) => changes[k])]);
      await audit(tx, req.user.id, 'contest.edit', `contest:${id}`, changes);
    });
    await sendContest(res, 200, id);
  });

  router.post('/admin/contests/:id/close', async (req, res) => {
    const id = uuidParam(req.params.id);
    await db.tx(async (tx) => {
      const c = await openContest(tx, id);
      if (c.starts_at > now()) throw conflict("That contest hasn't started. Cancel it instead.");
      const { open, playing, toCheck, winners } = await closeContest(tx, id, now());
      if (open) throw conflict('That contest is still open. End it first, then check the top places and name the winners.');
      if (playing) throw conflict('Someone is still finishing a round. Wait a minute, then try again.');
      if (toCheck) throw conflict(`Check the ${toCheck === 1 ? 'round' : `${toCheck} rounds`} at the top of the board first. Nobody can be named a winner until a person has cleared their round.`);
      await audit(tx, req.user.id, 'contest.close', `contest:${id}`, { winners });
    });
    await sendContest(res, 200, id);
  });
  /** Stops the playing early. The winners are named later, by /close. */
  router.post('/admin/contests/:id/end', async (req, res) => {
    const id = uuidParam(req.params.id);
    await db.tx(async (tx) => {
      const state = contestState(await openContest(tx, id), now());
      if (state !== 'open') throw conflict(state === 'upcoming' ? "That contest hasn't started. Cancel it instead." : 'That contest is over already. Check the top places, then name the winners.');
      const { from } = await tx.one(`update contests set ends_at=$2 where id=$1 returning (select ends_at from contests where id=$1) as from`, [id, now()]);
      await audit(tx, req.user.id, 'contest.end', `contest:${id}`, { from });
    });
    await sendContest(res, 200, id);
  });
  router.get('/admin/contests/:id/places', async (req, res) => {
    const found = await contestPlaces(ctx, uuidParam(req.params.id), now());
    if (!found) throw notFound("We couldn't find that contest.");
    res.json(found);
  });
  router.post('/admin/contests/:id/cancel', async (req, res) => {
    const id = uuidParam(req.params.id), reason = reasonOf(req);
    await db.tx(async (tx) => {
      await openContest(tx, id);
      await tx.query(`update contests set status='cancelled', closed_at=$2 where id=$1`, [id, now()]);
      await audit(tx, req.user.id, 'contest.cancel', `contest:${id}`, { reason });
    });
    await sendContest(res, 200, id);
  });

  router.get('/admin/audit', async (req, res) => {
    const { limit, offset } = pageParams(req.query, { max: 200, def: 50 });
    const rows = await db.many(`select l.id,l.action,l.target,l.detail,l.at,u.handle as admin from audit_log l left join users u on u.id=l.admin_id
      order by l.id desc limit $1 offset $2`, [limit, offset]);
    const { total } = await db.one('select count(*) as total from audit_log');
    res.json({ entries: rows, total });
  });

  return router;
}
