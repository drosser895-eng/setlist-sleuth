import express from 'express';
import { ApiError, badRequest, conflict, forbidden, tooMany } from '../lib/errors.js';
import { bodyOf, text } from '../lib/validate.js';
import { soundsLikeStaff } from '../lib/names.js';
import { addressKey, createLimiter, rateLimit } from '../lib/ratelimit.js';
import { dropSession, endSession, hashPassword, newToken, readCookies, requireUser, sha256, startSession, verifyPassword, visitorId } from '../lib/auth.js';
import { checkNewPassword } from '../lib/passwords.js';
import { loadMe } from '../lib/shapes.js';
import { CALLED_OFF_BY_ARTIST, leaveResults, songGone, withContests } from '../arena/contests.js';
import { deleteVideoFiles } from '../media/storage.js';

const MINUTE = 60_000, HOUR = 60 * MINUTE;
const EMAIL = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/;
// Names that sound like us, or that are parts of the site.
const RESERVED = new Set(`admin administrator root system sysadmin moderator mod mods staff official support help helpdesk contact info security abuse
  legal copyright dmca privacy terms rules about press billing payments prizes api www mail email static assets media videos upload uploads
  arena contests artists numbers reports queue audit search login logout signin signup signout register account settings profile studio
  anonymous everyone nobody null undefined reset password healthz robots sitemap constructor prototype __proto__ hasownproperty tostring valueof`.split(/\s+/));

const cleanEmail = (v) => {
  const email = typeof v === 'string' ? v.trim().toLowerCase() : '';
  if (email.length > 254 || !EMAIL.test(email)) throw badRequest('Type your full email address, like name@example.com.', 'email');
  return email;
};
function cleanHandle(v) {
  const handle = typeof v === 'string' ? v.trim().replace(/^@/, '').toLowerCase() : '';
  if (!/^[a-z0-9_]{3,24}$/.test(handle)) throw badRequest('Your handle needs 3 to 24 letters, numbers or underscores, with no spaces.', 'handle');
  if (RESERVED.has(handle) || soundsLikeStaff(handle) || !/[a-z0-9]/.test(handle)) throw badRequest('That handle is kept for BlazeTV. Pick another one.', 'handle');
  return handle;
}
function cleanDisplayName(v) {
  const name = text(v, 'displayName', { min: 1, max: 50, label: 'Your name' });
  if (soundsLikeStaff(name)) throw badRequest('That name looks like it belongs to BlazeTV staff. Pick another one, so people know who really speaks for us.', 'displayName');
  return name;
}

/** Makes a link that sets a new password once, within the hour. Only its hash is kept. */
export async function createResetLink({ db, config, clock }, userId) {
  const token = newToken(), expiresAt = new Date(clock.now() + HOUR);
  await db.query('insert into password_resets(token_hash,user_id,expires_at) values ($1,$2,$3)', [sha256(token), userId, expiresAt]);
  return { url: `${config.publicUrl}/reset?token=${token}`, expiresAt };
}

export default function routes(ctx) {
  const { db, config, clock, mailer } = ctx;
  const router = express.Router();

  // Whole venues share one address, so the per-address limits leave room for a crowd.
  const signupLimit = rateLimit(ctx, { max: 40, windowMs: HOUR, message: 'Too many sign-ups from this connection. Try again in an hour, or switch to mobile data.' });
  const loginLimit = rateLimit(ctx, { max: 60, windowMs: MINUTE });
  const resetLimit = rateLimit(ctx, { max: 20, windowMs: HOUR, message: 'Too many reset requests. Try again in an hour.' });
  const resetUseLimit = rateLimit(ctx, { max: 20, windowMs: HOUR });
  const passwordTries = rateLimit(ctx, { max: 10, windowMs: 15 * MINUTE, key: (req) => req.user.id, message: 'Too many wrong tries. Wait 15 minutes and try again.' });
  const resetMails = createLimiter(ctx, { max: 3, windowMs: HOUR });
  // Wrong passwords: strict for one address guessing at one account, looser for an address, and a short
  // window for the whole account, so strangers guessing from many places can't keep its owner out.
  const wrongPair = createLimiter(ctx, { max: 10, windowMs: 15 * MINUTE });
  const wrongAddress = createLimiter(ctx, { max: 50, windowMs: 15 * MINUTE });
  const wrongAccount = createLimiter(ctx, { max: 30, windowMs: MINUTE });

  router.get('/site', (_req, res) => res.json({
    mail: Boolean(mailer), contactEmail: config.contactEmail, prizes: config.prizesApproved,
    maxUploadBytes: config.maxUploadBytes, maxVideoMinutes: config.maxDurationMs / MINUTE,
  }));
  router.get('/me', async (req, res) => res.json({ user: req.user && await loadMe(db, req.user.id) }));

  router.post('/auth/signup', signupLimit, async (req, res) => {
    const b = bodyOf(req);
    const email = cleanEmail(b.email), handle = cleanHandle(b.handle);
    const displayName = b.displayName === undefined || b.displayName === '' ? handle : cleanDisplayName(b.displayName);
    checkNewPassword(b.password, { email, handle });
    if (b.over13 !== true) throw badRequest('You need to be 13 or older to join. Tick the box if you are.', 'over13');
    const hash = await hashPassword(b.password);
    let user;
    try {
      user = await db.one('insert into users(email,password_hash,handle,display_name,created_at) values ($1,$2,$3,$4,$5) returning id',
        [email, hash, handle, displayName, new Date(clock.now())]);
    } catch (err) {
      if (err.constraint === 'users_email_key') throw conflict('That email already has an account. Sign in instead, or reset your password.', 'email');
      if (err.constraint === 'users_handle_key') throw conflict('Someone already has that handle. Try another one.', 'handle');
      throw err;
    }
    await dropSession(ctx, req);
    await startSession(ctx, res, user.id);
    res.status(201).json({ user: await loadMe(db, user.id) });
  });

  /** A browser this account has used before. It isn't held back when strangers guess at the account. */
  const knownBrowser = async (req, email) => {
    const id = readCookies(req).btv_visitor ?? '';
    return Boolean(await db.one('select 1 from visitors vi join users u on u.id = vi.user_id where vi.id::text = $1 and lower(u.email) = $2', [id, email]));
  };

  router.post('/auth/login', loginLimit, async (req, res) => {
    const b = bodyOf(req);
    if (typeof b.email !== 'string' || typeof b.password !== 'string') throw badRequest('Type your email and password.', 'email');
    const email = b.email.trim().toLowerCase().slice(0, 254), password = b.password.slice(0, 201);
    const address = addressKey(req), pair = `${address} ${email}`;
    // Count first and give the try back when it was right, so a burst of guesses can't get in between.
    const waits = [wrongPair.take(pair), wrongAddress.take(address), wrongAccount.take(email)];
    const wait = Math.max(waits[0], waits[1]) || (waits[2] && !(await knownBrowser(req, email)) ? waits[2] : 0);
    if (wait) {
      res.set('Retry-After', String(wait));
      throw tooMany(`Too many wrong tries. Wait ${wait > 90 ? `${Math.ceil(wait / 60)} minutes` : 'a minute'} and try again, or reset your password.`);
    }
    const user = EMAIL.test(email) ? await db.one('select id,password_hash,banned_at,is_test,role from users where lower(email)=$1', [email]) : null;
    if (!await verifyPassword(password, user?.password_hash)) throw new ApiError(401, 'wrong_login', "That email and password don't match. Check both and try again.");
    wrongPair.refund(pair); wrongAddress.refund(address); wrongAccount.refund(email);
    if (user.banned_at) throw forbidden(`This account was closed for breaking our rules.${config.contactEmail ? ` If that's a mistake, write to ${config.contactEmail}.` : ''}`);
    await dropSession(ctx, req);
    await startSession(ctx, res, user.id);
    req.user = user;
    await visitorId(ctx, req, res);
    res.json({ user: await loadMe(db, user.id) });
  });

  router.post('/auth/logout', async (req, res) => { await endSession(ctx, req, res); res.status(204).end(); });

  router.patch('/me', requireUser, async (req, res) => {
    const b = bodyOf(req);
    const name = b.displayName === undefined ? null : cleanDisplayName(b.displayName);
    const bio = b.bio === undefined ? null : text(b.bio, 'bio', { max: 500, label: 'Your bio', multiline: true });
    await db.query('update users set display_name=coalesce($2,display_name), bio=coalesce($3,bio) where id=$1', [req.user.id, name, bio]);
    res.json({ user: await loadMe(db, req.user.id) });
  });

  /** Checks the signed-in person's own password again before something that can't be undone. */
  async function confirmPassword(req, password, field) {
    const { password_hash: hash } = await db.one('select password_hash from users where id=$1', [req.user.id]);
    if (typeof password !== 'string' || !await verifyPassword(password.slice(0, 201), hash)) throw badRequest("That isn't your current password. Try again.", field);
  }

  async function setPassword(tx, userId, password) {
    await tx.query('update users set password_hash=$2 where id=$1', [userId, await hashPassword(password)]);
    await tx.query('delete from sessions where user_id=$1', [userId]);
    await tx.query('delete from password_resets where user_id=$1', [userId]);
  }

  router.post('/me/password', requireUser, passwordTries, async (req, res) => {
    const b = bodyOf(req);
    await confirmPassword(req, b.current, 'current');
    checkNewPassword(b.next, req.user, 'next');
    await db.tx((tx) => setPassword(tx, req.user.id, b.next));
    await startSession(ctx, res, req.user.id);
    res.status(204).end();
  });

  router.delete('/me', requireUser, passwordTries, async (req, res) => {
    await confirmPassword(req, bodyOf(req).password, 'password');
    const now = new Date(clock.now());
    const videos = await db.tx((tx) => withContests(tx, { userId: req.user.id }, { now }, async (contests) => {
      await tx.query('select 1 from users where id=$1 for update', [req.user.id]);      // no new video can start while we list them
      const rows = await tx.many('select id from videos where user_id=$1', [req.user.id]);
      await songGone(tx, rows.map((v) => v.id), { now, note: CALLED_OFF_BY_ARTIST });
      await leaveResults(tx, contests, req.user.id);
      await tx.query('delete from videos where user_id=$1', [req.user.id]);             // before the account, so rounds still know whose song it was
      await tx.query('delete from users where id=$1', [req.user.id]);
      return rows;
    }));
    for (const { id } of videos) await deleteVideoFiles(config, id).catch((err) => console.error(`could not delete the files of video ${id}:`, err));
    await endSession(ctx, req, res);
    res.status(204).end();
  });

  async function mailResetLink(email) {
    const user = await db.one('select id, display_name from users where lower(email)=$1 and banned_at is null', [email]);
    if (!user) return;
    const { url } = await createResetLink(ctx, user.id);
    await mailer.sendMail({
      to: email,
      subject: 'Set a new BlazeTV password',
      text: `Hi ${user.display_name},\n\nOpen this link to choose a new password. It works once, for the next hour.\n\n${url}\n\nIf you didn't ask for this, you can ignore this email. Your password stays the same.\n`,
    });
  }

  router.post('/auth/reset-request', resetLimit, (req, res) => {
    const email = cleanEmail(bodyOf(req).email);
    // The answer goes out before we look, so neither its words nor its timing say whether the account exists.
    res.status(202).json({ ok: true });
    if (mailer && !resetMails.take(email)) mailResetLink(email).catch((err) => console.error('could not send a password reset email:', err.message));
  });

  router.post('/auth/reset', resetUseLimit, async (req, res) => {
    const b = bodyOf(req);
    const token = typeof b.token === 'string' ? b.token : '';
    await db.tx(async (tx) => {
      const user = await tx.one(`select u.id,u.email,u.handle from password_resets p join users u on u.id=p.user_id
        where p.token_hash=$1 and p.used_at is null and p.expires_at>$2 and u.banned_at is null for update of p, u`, [sha256(token), new Date(clock.now())]);
      if (!user) throw badRequest('This link was already used or is too old. Ask for a new one.', 'token');
      checkNewPassword(b.password, user);
      await setPassword(tx, user.id, b.password);
    });
    res.status(204).end();
  });

  return router;
}
