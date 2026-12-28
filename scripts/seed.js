/**
 * Puts demo artists, songs and one free contest on a running BlazeTV, so there is something to try.
 * The music and videos are made by code (scripts/demo-content). Safe to run again: it only adds what is missing.
 *
 *   npm run seed                                   needs DATABASE_URL, and the server running at BASE_URL
 *   npm run seed -- --only mango-tax               just some of the songs
 *   npm run seed -- --tip-link https://ko-fi.com/yourname   your own link, for trying the tip button
 *   npm run seed -- --yes-demo                     needed when NODE_ENV=production
 *
 * DEMO_TIP_LINK does the same as --tip-link. DEMO_CONTENT_DIR is where the finished videos are kept (media/demo-content).
 */
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { createDb } from '../server/db.js';
import { audit } from '../server/lib/audit.js';
import { hashPassword } from '../server/lib/auth.js';
import { DEFAULT_CONTEST_RULES } from '../server/lib/contestrules.js';
import { canonicalTipLink } from '../server/lib/tiplinks.js';
import { makeAll } from './demo-content/make.js';

const DAY = 86_400_000;
const WAIT_MINUTES = 45;
const MADE_BY_CODE = 'Demo content: the music and the pictures were made by code so people can try this site. Nobody real is behind it.';
const ARTISTS = [
  { handle: 'demo_pigeon', name: 'Velvet Pigeon (demo)', about: 'Dusty drums and late-night keys.', songs: [
    { slug: 'sunday-crates', genre: 'hip-hop', about: 'Boom-bap at 90 beats a minute. Somebody left a crate of oranges in the record shop.' },
    { slug: 'slow-elevator', genre: 'r-and-b', about: 'Slow R&B at 72 beats a minute. An upright video: one sleepy passenger, going up.' }] },
  { handle: 'demo_casserole', name: 'Neon Casserole (demo)', about: 'Bright synths and doorbells.', songs: [
    { slug: 'doorbell-disco', genre: 'electronic', about: 'House at 124 beats a minute, built on the two notes of a doorbell.' },
    { slug: 'postcard-from-pluto', genre: 'pop', about: 'Synth-pop at 116 beats a minute. A letter with wings takes the long way home.' }] },
  { handle: 'demo_voltage', name: 'Mango Voltage (demo)', about: 'Guitars, congas and fruit.', songs: [
    { slug: 'mango-tax', genre: 'afrobeats', about: 'Afrobeats at 108 beats a minute. Every mango gets stamped.' }] },
  { handle: 'demo_parade', name: 'Tin Can Parade (demo)', about: 'Loud guitars, small change.', songs: [
    { slug: 'kick-the-vending-machine', genre: 'rock', about: 'Garage rock at 140 beats a minute. It took the coin and kept the can.' }] },
];
const CONTEST = { slug: 'doorbell-disco', title: 'Demo contest: Doorbell Disco' };

class Stop extends Error {}                                    // a problem the person running this can fix
const say = (line) => console.log(line);
const option = (name) => {
  const i = process.argv.indexOf(name);
  if (i < 0) return undefined;
  if (!process.argv[i + 1] || process.argv[i + 1].startsWith('--')) throw new Stop(`${name} needs a value after it.`);
  return process.argv[i + 1];
};

/** Talks to the site the way a browser does: with a cookie, through the public API. */
class Visitor {
  constructor(base) { this.base = base; this.cookies = new Map(); }
  async ask(method, path, body) {
    const raw = Buffer.isBuffer(body);
    let res;
    try {
      res = await fetch(`${this.base}${path}`, { method, body: raw || body === undefined ? body : JSON.stringify(body),
        headers: { ...(body === undefined ? {} : { 'content-type': raw ? 'application/octet-stream' : 'application/json' }), cookie: [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; ') } });
    } catch { throw new Stop(`Nothing answers at ${this.base}. Start the server first, or set BASE_URL to where it runs.`); }
    for (const line of res.headers.getSetCookie()) { const [pair] = line.split(';'), i = pair.indexOf('='); this.cookies.set(pair.slice(0, i), pair.slice(i + 1)); }
    const data = res.status === 204 ? null : await res.json().catch(() => null);
    if (!res.ok) throw Object.assign(new Stop(data?.error?.message ?? `${method} ${path} answered ${res.status}.`), { status: res.status });
    return data;
  }
}

function tipLinks(url) {
  if (!url) return null;
  for (const provider of ['kofi', 'paypal', 'patreon', 'cashapp', 'venmo', 'buymeacoffee']) {
    try { return [{ provider, url: canonicalTipLink(provider, url) }]; } catch { /* not this one */ }
  }
  throw new Stop("That tip link isn't one BlazeTV takes. Use your own Ko-fi, PayPal.me, Patreon, Cash App, Venmo or Buy Me a Coffee address, starting with https://");
}

const newPassword = () => crypto.randomBytes(24).toString('base64url');

/** Signs the demo artist up, or in when it is already there. Its password is new each time and never shown. */
async function signIn(db, base, artist) {
  const visitor = new Visitor(base), email = `${artist.handle}@demo.invalid`, password = newPassword();
  const there = await db.one('select id, lower(email) as email from users where lower(handle) = $1', [artist.handle]);
  if (there && there.email !== email) throw new Stop(`Someone else already uses the handle @${artist.handle}, so the demo artist can't be added.`);
  let id = there?.id;
  if (there) {
    const hash = await hashPassword(password);
    await db.tx(async (t) => {
      await t.query('delete from sessions where user_id = $1', [id]);
      await t.query('delete from password_resets where user_id = $1', [id]);
      await t.query('update users set password_hash = $2, is_test = true where id = $1', [id, hash]);
    });
    await visitor.ask('POST', '/api/auth/login', { email, password });
  } else {
    id = (await visitor.ask('POST', '/api/auth/signup', { email, password, handle: artist.handle, displayName: artist.name, over13: true })).user.id;
    const marked = await db.query('update users set is_test = true where id = $1', [id]);    // before anything is uploaded, so it never counts in public numbers
    if (!marked.rowCount) throw new Stop(`The server at ${base} uses a different database from DATABASE_URL. Point both at the same one.`);
  }
  await db.query('update visitors set is_test = true where user_id = $1', [id]);
  return { visitor, id };
}

async function upload(visitor, song, made) {
  const file = await fs.readFile(made.file);
  const { video, chunkSize } = await visitor.ask('POST', '/api/videos', { title: made.title, description: `${song.about}\n\n${MADE_BY_CODE}`, genre: song.genre,
    rightsConfirmed: true, allowArena: true, sizeBytes: file.length, filename: `${song.slug}.mp4` });
  for (let at = 0; at < file.length;) at = (await visitor.ask('PUT', `/api/videos/${video.id}/file?offset=${at}`, file.subarray(at, at + chunkSize))).receivedBytes;
  await visitor.ask('POST', `/api/videos/${video.id}/complete`, {});
}

/** Waits until none of the artist's demo videos is still being converted. */
async function settled(visitor, titles) {
  const until = Date.now() + WAIT_MINUTES * 60_000;
  for (;;) {
    const videos = (await visitor.ask('GET', '/api/me/videos')).videos.filter((v) => titles.has(v.title));
    if (!videos.some((v) => v.status === 'processing')) return videos;
    if (Date.now() > until) throw new Stop(`The videos are still being converted after ${WAIT_MINUTES} minutes. Check that the server runs with RUN_WORKER=true, then run this again.`);
    await sleep(1500);
  }
}

/** Runs fn as an admin who exists only for that moment, so no staff account is left behind. */
async function asAdmin(db, base, fn) {
  const visitor = new Visitor(base), handle = `demo_setup_${crypto.randomBytes(5).toString('hex')}`, password = newPassword();
  const { user } = await visitor.ask('POST', '/api/auth/signup', { email: `${handle}@demo.invalid`, password, handle, over13: true });
  try {
    await db.tx(async (t) => {
      await t.query(`update users set role = 'admin', is_test = true where id = $1`, [user.id]);
      await audit(t, null, 'demo.seed', `user:${user.id}`, { handle, from: 'command line', note: 'Short-lived admin that approves the demo videos and opens the demo contest.' });
    });
    return await fn(visitor);
  } finally {
    await db.query('delete from users where id = $1', [user.id]);
  }
}

async function openContest(admin, db, video) {
  const ready = await db.one('select arena_ready from videos where id = $1', [video.id]);
  if (!ready.arena_ready) return say(`No contest was opened: the server made no beat chart for ${video.title}.`);
  await admin.ask('POST', '/api/admin/contests', { title: CONTEST.title, videoId: video.id, endsAt: new Date(Date.now() + 30 * DAY).toISOString(),
    rules: `This contest is here so you can try the Arena. There is no prize: play for the top of the board.\n\n${DEFAULT_CONTEST_RULES}` });
  say(`Opened the contest "${CONTEST.title}" for 30 days. Free to play, no prize.`);
}

async function main() {
  const { DATABASE_URL, NODE_ENV, PORT = 8080, BASE_URL = `http://localhost:${PORT}`, DEMO_TIP_LINK } = process.env;
  if (NODE_ENV === 'production' && !process.argv.includes('--yes-demo')) throw new Stop('This is the live site. To put demo artists on it anyway, run this again with --yes-demo.');
  if (!DATABASE_URL) throw new Stop('DATABASE_URL is not set. See .env.example.');
  const base = BASE_URL.replace(/\/$/, ''), links = tipLinks(option('--tip-link') ?? DEMO_TIP_LINK), only = option('--only')?.split(',');
  const songs = ARTISTS.flatMap((a) => a.songs.map((s) => s.slug)), unknown = only?.find((slug) => !songs.includes(slug));
  if (unknown) throw new Stop(`There's no demo song called "${unknown}". Pick from: ${songs.join(', ')}`);
  await new Visitor(base).ask('GET', '/api/site');

  const db = createDb(DATABASE_URL, { max: 2 });
  try {
    say('Making the songs and videos. The first time takes a few minutes.');
    const made = new Map((await makeAll({ out: process.env.DEMO_CONTENT_DIR || undefined, only, log: say })).map((m) => [m.slug, m]));
    const artists = [];
    for (const artist of ARTISTS.filter((a) => a.songs.some((s) => made.has(s.slug)))) {
      const { visitor } = await signIn(db, base, artist);
      const bio = `${artist.about} ${MADE_BY_CODE}${links ? ' The tip button goes to whoever runs this site.' : ''}`;
      if (links) await visitor.ask('PUT', '/api/me/tip-links', { links });
      if (links || !(await visitor.ask('GET', '/api/me')).user.bio) await visitor.ask('PATCH', '/api/me', { bio });
      const wanted = artist.songs.filter((s) => made.has(s.slug)), have = (await visitor.ask('GET', '/api/me/videos')).videos;
      for (const song of wanted) {
        const same = have.filter((v) => v.title === made.get(song.slug).title);
        for (const v of same.filter((s) => ['failed', 'uploading'].includes(s.status))) await visitor.ask('DELETE', `/api/videos/${v.id}`);
        if (same.some((v) => !['failed', 'uploading'].includes(v.status))) { say(`${made.get(song.slug).title}: already on the site`); continue; }
        await upload(visitor, song, made.get(song.slug));
        say(`${made.get(song.slug).title}: uploaded by ${artist.name}`);
      }
      artists.push({ visitor, titles: new Set(wanted.map((s) => made.get(s.slug).title)) });
    }

    say('Waiting for the server to convert them.');
    const videos = []; for (const a of artists) videos.push(...await settled(a.visitor, a.titles));
    const failed = videos.filter((v) => v.status === 'failed');
    const contestVideo = videos.find((v) => v.title === made.get(CONTEST.slug)?.title && ['review', 'live'].includes(v.status));
    const waiting = videos.filter((v) => v.status === 'review'), { contests } = await new Visitor(base).ask('GET', '/api/arena');
    const running = contests.some((c) => c.title === CONTEST.title && c.state === 'open');
    if (running) say(`The contest "${CONTEST.title}" is already open.`);
    if (waiting.length || (contestVideo && !running)) await asAdmin(db, base, async (admin) => {
      for (const v of waiting) { await admin.ask('POST', `/api/admin/videos/${v.id}/approve`, {}); say(`${v.title}: approved`); }
      if (contestVideo && !running) await openContest(admin, db, contestVideo);
    });
    if (failed.length) throw new Stop(`These did not convert: ${failed.map((v) => `${v.title} (${v.statusReason})`).join('; ')}. Run this again to retry.`);
    say(`Done. ${videos.filter((v) => ['review', 'live'].includes(v.status)).length} demo videos are on ${base}`);
  } finally { await db.close(); }
}

try { await main(); } catch (err) { console.error(err instanceof Stop ? err.message : err); process.exitCode = 1; }
