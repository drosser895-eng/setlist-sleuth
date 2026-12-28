import crypto from 'node:crypto';
import { promisify } from 'node:util';
import { signInNeeded, forbidden, notFound } from './errors.js';
import { isUuid } from './validate.js';

const scrypt = promisify(crypto.scrypt);
const N = 1 << 15, R = 8, P = 1, KEYLEN = 32, MAXMEM = 64 * 1024 * 1024;
export const SESSION_DAYS = 30;
export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const newToken = () => crypto.randomBytes(32).toString('base64url');

export async function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const key = await scrypt(password.normalize('NFKC'), salt, KEYLEN, { N, r: R, p: P, maxmem: MAXMEM });
  return `scrypt$${N}$${R}$${P}$${salt.toString('base64')}$${key.toString('base64')}`;
}
const DUMMY = await hashPassword(crypto.randomBytes(8).toString('hex'));
/** Takes the same time whether or not the account exists. */
export async function verifyPassword(password, stored) {
  const [, n, r, p, salt, key] = (stored || DUMMY).split('$');
  const want = Buffer.from(key, 'base64');
  const got = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), want.length, { N: +n, r: +r, p: +p, maxmem: MAXMEM });
  return crypto.timingSafeEqual(got, want) && Boolean(stored);
}

export function readCookies(req) {
  const out = {};
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) { try { out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim()); } catch { /* not ours */ } }
  }
  return out;
}
const cookieOptions = (config) => ({ httpOnly: true, sameSite: 'lax', secure: config.publicUrl.startsWith('https:'), path: '/' });

export async function startSession({ db, config, clock }, res, userId) {
  const token = newToken(), now = clock.now();
  await db.query('delete from sessions where user_id=$1 and expires_at<=$2', [userId, new Date(now)]);
  await db.query('insert into sessions(token_hash,user_id,created_at,expires_at) values ($1,$2,$3,$4)',
    [sha256(token), userId, new Date(now), new Date(now + SESSION_DAYS * 86400_000)]);
  res.cookie('btv_session', token, { ...cookieOptions(config), maxAge: SESSION_DAYS * 86400_000 });
}
/** Forgets the session this browser came in with, so signing in always starts a fresh one. */
export async function dropSession({ db }, req) {
  const token = readCookies(req).btv_session;
  if (token) await db.query('delete from sessions where token_hash=$1', [sha256(token)]);
}
export async function endSession(ctx, req, res) {
  await dropSession(ctx, req);
  res.clearCookie('btv_session', cookieOptions(ctx.config));
}

/** Sets req.user (or null) from the session cookie on every API and media request. */
export const loadUser = ({ db, clock }) => async (req, _res, next) => {
  const token = readCookies(req).btv_session;
  req.user = token
    ? await db.one(`select u.id,u.email,u.handle,u.display_name,u.role,u.is_artist,u.trusted,u.is_test
        from sessions s join users u on u.id=s.user_id
        where s.token_hash=$1 and s.expires_at>$2 and u.banned_at is null`, [sha256(token), new Date(clock.now())])
    : null;
  next();
};
export const requireUser = (req, _res, next) => next(req.user ? undefined : signInNeeded());
/** Outsiders get "not found", so the admin area doesn't announce itself. */
export const requireAdmin = (req, _res, next) => next(req.user?.role === 'admin' ? undefined : notFound());

/** Anonymous visitor id for a page that may count something later. Writes nothing down, so crawlers leave no trace. */
export async function visitorCookie({ db, config }, req, res) {
  const cur = readCookies(req).btv_visitor;
  // A second person signing in on the same phone is a second person, so they get their own id.
  const known = isUuid(cur) && req.user ? await db.one('select user_id from visitors where id=$1', [cur]) : null;
  const samePerson = isUuid(cur) && !(known?.user_id && known.user_id !== req.user.id);
  const id = samePerson ? cur : crypto.randomUUID();
  if (id !== cur) res.cookie('btv_visitor', id, { ...cookieOptions(config), maxAge: 400 * 86400_000 });
  return id;
}
/** The same id, saved. Call in routes that count something. */
export async function visitorId(ctx, req, res) {
  const id = await visitorCookie(ctx, req, res);
  await saveVisitor(ctx, req, id);
  return id;
}
export async function saveVisitor({ db }, req, id) {
  await db.query(`insert into visitors(id,user_id,is_test) values ($1,$2,$3)
    on conflict (id) do update set user_id=coalesce(visitors.user_id,excluded.user_id), is_test=visitors.is_test or excluded.is_test
    where (visitors.user_id is null and excluded.user_id is not null) or (excluded.is_test and not visitors.is_test)`,
    [id, req.user?.id ?? null, Boolean(req.user && (req.user.is_test || req.user.role === 'admin'))]);
}

/** Refuses changes that another website tries to make with someone's cookies. */
export const sameSiteOnly = ({ config }) => (req, _res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (['cross-site', 'same-site'].includes(req.headers['sec-fetch-site'])) return next(forbidden('That request came from another site.'));
  const origin = req.headers.origin;
  if (origin && origin !== config.publicUrl) {
    let host = null; try { host = new URL(origin).host; } catch { /* "null" */ }
    if (host !== req.headers.host) return next(forbidden('That request came from another site.'));
  }
  next();
};
