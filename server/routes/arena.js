import express from 'express';
import { readCookies, visitorId } from '../lib/auth.js';
import { badRequest, notFound } from '../lib/errors.js';
import { addressKey, createLimiter, rateLimit } from '../lib/ratelimit.js';
import { PUBLIC_VIDEO_SQL, toVideo, videoSelect } from '../lib/shapes.js';
import { isUuid, uuidParam } from '../lib/validate.js';
import { contestPage, listContests, placeOnVideo, videoBoard } from '../arena/contests.js';
import { beatRound, createRound, finishRound, startRound, triesLeft } from '../arena/rounds.js';

const NO_CONTEST = "We couldn't find that contest. It may be over.";
const NO_ROUND = "We couldn't find that round. Start a new one.";

export default function routes(ctx) {
  const { db, clock } = ctx;
  const router = express.Router();
  const now = () => new Date(clock.now());
  const player = (req) => { const v = readCookies(req).btv_visitor; return { userId: req.user?.id ?? null, visitor: isUuid(v) ? v : null }; };
  const viewer = (req) => ({ viewer: req.user?.id ?? null });

  router.get('/arena', async (_req, res) => {
    const [contests, playable] = await Promise.all([
      listContests(ctx, now()),
      db.many(`${videoSelect()} where v.allow_arena and v.arena_ready and ${PUBLIC_VIDEO_SQL} order by v.published_at desc limit 48`),
    ]);
    res.json({ contests, playable: playable.map(toVideo) });
  });

  router.get('/arena/contests/:id', async (req, res) => {
    const id = uuidParam(req.params.id, NO_CONTEST), page = await contestPage(ctx, id, req.user, now());
    if (!page) throw notFound(NO_CONTEST);
    res.json({ ...page, triesLeft: req.user ? await triesLeft(db, id, req.user.id, now()) : null });
  });

  router.get('/arena/videos/:id/board', async (req, res) => {
    const id = uuidParam(req.params.id);
    if (!await db.one(`select 1 from videos v join users a on a.id = v.user_id where v.id = $1 and ${PUBLIC_VIDEO_SQL}`, [id])) throw notFound();
    const [board, me] = await Promise.all([videoBoard(db, id, viewer(req)), req.user ? placeOnVideo(db, id, req.user.id) : null]);
    res.json({ board, me });
  });

  const perMinute = rateLimit(ctx, { max: 60, windowMs: 60_000, message: 'That is a lot of rounds. Wait a minute and try again.' });
  router.post('/arena/rounds', perMinute, async (req, res) => {
    const { videoId, contestId = null } = req.body ?? {};
    if (!isUuid(videoId)) throw badRequest('Pick a song to play.', 'videoId');
    if (contestId !== null && !isUuid(contestId)) throw notFound(NO_CONTEST);
    const visitor = await visitorId(ctx, req, res);
    res.status(201).json(await createRound(ctx, { user: req.user, visitor, videoId: videoId.toLowerCase(), contestId: contestId?.toLowerCase() ?? null }));
  });

  /**
   * Anyone can throw away the cookie and look like a new player, so guests are capped by address in the public numbers,
   * like views are. The round itself is played and scored as always.
   */
  const DAY = 24 * 3600_000;
  const newGuests = createLimiter(ctx, { max: 20, windowMs: DAY }), guestRounds = createLimiter(ctx, { max: 200, windowMs: DAY });
  const countGuest = (req) => (isNew) => {
    const address = addressKey(req);
    return !(isNew && newGuests.take(address)) && !guestRounds.take(address);
  };

  for (const [step, run] of Object.entries({ start: startRound, beat: beatRound, finish: finishRound })) {
    router.post(`/arena/rounds/:id/${step}`, async (req, res) => {
      res.json(await run(ctx, uuidParam(req.params.id, NO_ROUND), player(req), req.body ?? {}, countGuest(req)));
    });
  }
  return router;
}
