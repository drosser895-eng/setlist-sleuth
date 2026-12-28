import express from 'express';
import { badRequest, notFound } from '../lib/errors.js';
import { bodyOf, isUuid, oneOf, text } from '../lib/validate.js';
import { rateLimit } from '../lib/ratelimit.js';
import { PUBLIC_VIDEO_SQL } from '../lib/shapes.js';
import { findArtist } from './artists.js';

const REASONS = ['copyright', 'sexual', 'violence', 'hate', 'spam', 'other'];

function copyrightClaim(c) {
  if (typeof c !== 'object' || c === null || Array.isArray(c)) throw badRequest('Tell us who you are and what work is yours, so we can act on this.', 'claimant');
  const claim = {
    name: text(c.name, 'claimant.name', { min: 2, max: 120, label: 'Your full name' }),
    email: text(c.email, 'claimant.email', { max: 254, label: 'Your email' }),
    work: text(c.work, 'claimant.work', { min: 2, max: 1000, label: 'The work that is yours', multiline: true }),
    statement: c.statement,
  };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(claim.email)) throw badRequest('Type an email address where we can reach you.', 'claimant.email');
  if (claim.statement !== true) throw badRequest('Tick the box to say this is true and that you own the work or speak for its owner.', 'claimant.statement');
  return claim;
}

export default function routes(ctx) {
  const { db, clock } = ctx;
  const router = express.Router();
  const limit = rateLimit(ctx, { max: 20, windowMs: 3_600_000, message: 'Too many reports from this connection. Try again in an hour.' });

  async function reported(target, id, user) {
    if (typeof id !== 'string') return null;
    if (target === 'artist') {
      return isUuid(id) ? db.one('select id from users where id=$1 and banned_at is null', [id]) : findArtist(db, id, user);
    }
    return isUuid(id) ? db.one(`select v.id from videos v join users a on a.id=v.user_id where v.id=$1 and ${PUBLIC_VIDEO_SQL}`, [id]) : null;
  }

  router.post('/reports', limit, async (req, res) => {
    const b = bodyOf(req);
    const target = oneOf(b.target, 'target', ['video', 'artist']);
    const reason = oneOf(b.reason, 'reason', REASONS, 'The reason');
    const detail = text(b.detail, 'detail', { max: 2000, label: 'What you wrote', multiline: true });
    const claimant = reason === 'copyright' ? copyrightClaim(b.claimant) : null;
    const found = await reported(target, b.targetId, req.user);
    if (!found) throw notFound(`We couldn't find that ${target}. It may already be gone.`);
    const row = await db.one('insert into reports(target,target_id,reason,detail,claimant,reporter_id,created_at) values ($1,$2,$3,$4,$5,$6,$7) returning id',
      [target, found.id, reason, detail, claimant, req.user?.id ?? null, new Date(clock.now())]);
    res.status(201).json({ id: row.id });
  });
  return router;
}
