import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import express from 'express';
import { requireUser, visitorId } from '../lib/auth.js';
import { ApiError, badRequest, conflict, notFound } from '../lib/errors.js';
import { addressKey, createLimiter, rateLimit } from '../lib/ratelimit.js';
import { ARTIST_COLUMNS_SQL, PUBLIC_VIDEO_SQL, VIDEO_COLUMNS_SQL, VIDEO_FROM_SQL, toArtist, toMyVideo, toVideo } from '../lib/shapes.js';
import { bodyOf, integer, oneOf, pageParams, text, uuidParam } from '../lib/validate.js';
import { deleteVideoFiles, sourcePath, videoDir } from '../media/storage.js';

export const GENRES = ['hip-hop', 'r-and-b', 'pop', 'electronic', 'rock', 'latin', 'afrobeats', 'reggae', 'country', 'gospel', 'jazz', 'other'];
const CHUNK = 8 * 1024 * 1024;
const MAX_UNFINISHED = 3, QUOTA_UPLOADS = 10;                   // each artist gets room for ten of the biggest uploads
const KEEP_FREE = 1024 ** 3;                                   // never fill the last gigabyte of the disk
const VIEW_AFTER_MS = 8000, VIEW_TOKEN_MS = 24 * 3600_000;
const VIDEO_FILE = /\.(mp4|m4v|mov|mkv|webm|avi|ts|mts|m2ts|3gp)$/i;
const GONE = "We couldn't find that video.";

const titleOf = (v) => text(v, 'title', { min: 1, max: 120, label: 'The title' });
const descriptionOf = (v) => text(v, 'description', { max: 2000, label: 'The description', multiline: true });
const genreOf = (v) => oneOf(v, 'genre', GENRES, 'Genre');
const switchOf = (v) => { if (typeof v !== 'boolean') throw badRequest('Choose yes or no for the Arena.', 'allowArena'); return v; };
const size = (bytes) => { const mb = Math.round(bytes / 1024 ** 2); return mb >= 1000 ? `${+(mb / 1000).toFixed(1)} GB` : `${mb} MB`; };

export default function routes(ctx) {
  const { db, config, clock } = ctx;
  const router = express.Router();
  const mine = (id, userId) => db.one(`select ${VIDEO_COLUMNS_SQL} where v.id = $1 and v.user_id = $2 and v.deleted_at is null`, [id, userId]);

  // ---- watching

  router.get('/videos', async (req, res) => {
    const { limit, offset } = pageParams(req.query);
    const params = [], where = [PUBLIC_VIDEO_SQL];
    const add = (value) => `$${params.push(value)}`;
    if (req.query.genre) where.push(`v.genre = ${add(oneOf(req.query.genre, 'genre', GENRES, 'Genre'))}`);
    const newest = 'v.published_at desc, v.id', sort = req.query.sort === 'top' ? `view_count desc, ${newest}` : newest;
    const fetch = async (q, order, words = []) => {
      const rule = [...where, ...words].join(' and ');
      const total = await q.one(`select count(*) as n ${VIDEO_FROM_SQL} where ${rule}`, params);
      const rows = await q.many(`select ${VIDEO_COLUMNS_SQL} where ${rule} order by ${order} limit ${limit} offset ${offset}`, params);
      return { videos: rows.map(toVideo), total: total.n };
    };

    const asked = typeof req.query.q === 'string' ? req.query.q.slice(0, 200).trim() : '';
    if (!asked) return res.json(await fetch(db, sort));
    const words = [...new Set(asked.toLowerCase().match(/[\p{L}\p{N}\p{M}]+/gu) ?? [])].slice(0, 8);
    if (!words.length) return res.json({ videos: [], total: 0 });

    // Every word has to match: the start of a word in the title, artist, genre or description, or something spelled much like it
    // in the first three. Only when that finds nothing do we accept words with one or two slips.
    const starts = words.map((w) => `to_tsquery('simple', plain_text(${add(`'${w}':*`)}))`), plain = words.map((w) => `plain_text(${add(w)})`);
    const closeness = words.map((_, i) => `ts_rank(v.search, ${starts[i]}) + word_similarity(${plain[i]}, v.search_text)`).join(' + ');
    const order = `round((${closeness})::numeric, 2) desc, ${sort}`;
    const matching = (test) => words.map((_, i) => `(v.search @@ ${starts[i]} or ${test(plain[i])})`);
    res.json(await db.tx(async (t) => {
      await t.query('set local pg_trgm.word_similarity_threshold = 0.5');
      const found = await fetch(t, order, matching((w) => `${w} <% v.search_text`));
      return found.total ? found : fetch(t, order, matching((w) => `near_word(${w}, v.search_text)`));
    }));
  });

  router.get('/videos/:id', async (req, res) => {
    const id = uuidParam(req.params.id, GONE);
    const row = await db.one(`select ${VIDEO_COLUMNS_SQL} where v.id = $1 and v.deleted_at is null
      and (${PUBLIC_VIDEO_SQL} or v.user_id = $2 or $3)`, [id, req.user?.id ?? null, req.user?.role === 'admin']);
    if (!row) throw notFound(GONE);
    const inside = req.user && (req.user.id === row.user_id || req.user.role === 'admin');
    const [artist, more, viewToken] = await Promise.all([
      db.one(`select ${ARTIST_COLUMNS_SQL} where a.id = $1`, [row.user_id]),
      // More from this artist first, then the same genre, then the newest.
      db.many(`select ${VIDEO_COLUMNS_SQL} where ${PUBLIC_VIDEO_SQL} and v.id <> $1
        order by v.user_id = $2 desc, v.genre = $3 desc, v.published_at desc limit 8`, [id, row.user_id, row.genre]),
      row.status === 'live' ? visitorId(ctx, req, res).then((visitor) => signView(id, visitor)) : null,
    ]);
    res.json({ video: inside ? toMyVideo(row) : toVideo(row), artist: toArtist(artist), more: more.map(toVideo), viewToken });
  });

  // ---- counting views. The token holds the time it was made, signed, so the browser can't claim to have watched for longer.

  let viewKey;
  const sign = async (body) => {
    viewKey ??= (await db.one(`select key from server_keys where name = 'view_token'`)).key;
    return crypto.createHmac('sha256', viewKey).update(body).digest('base64url');
  };
  async function signView(videoId, visitor) {
    const at = clock.now();
    return `${at}.${await sign(`${videoId}.${visitor}.${at}`)}`;
  }
  /**
   * Anyone can throw away the cookie and look like a new visitor, so new views are also capped by address: plenty for
   * a home or a cafe, useless for stuffing the count. Addresses stay in memory and are never written down.
   */
  const DAY = 24 * 3600_000;
  const caps = [
    { limiter: createLimiter(ctx, { max: 15, windowMs: 60_000 }), key: (address) => address },
    { limiter: createLimiter(ctx, { max: 200, windowMs: DAY }), key: (address) => address },
    { limiter: createLimiter(ctx, { max: 20, windowMs: DAY }), key: (address, id) => `${address} ${id}` },
  ];
  async function countView(address, id, visitor) {
    const taken = [];
    const giveBack = () => taken.forEach(({ limiter, key }) => limiter.refund(key(address, id)));
    for (const cap of caps) {
      taken.push(cap);
      if (cap.limiter.take(cap.key(address, id))) return giveBack();
    }
    const { rowCount } = await db.query(`insert into views (visitor_id, video_id, day, at)
      values ($1, $2, (to_timestamp($3 / 1000.0) at time zone 'utc')::date, to_timestamp($3 / 1000.0)) on conflict do nothing`, [visitor, id, clock.now()]);
    if (!rowCount) giveBack();                                  // the same person again today
  }
  router.post('/videos/:id/view', rateLimit(ctx, { max: 120, windowMs: 10 * 60_000 }), async (req, res) => {
    const id = uuidParam(req.params.id, GONE), { viewToken } = bodyOf(req);
    if (typeof viewToken !== 'string') throw badRequest("We couldn't count that view. Reload the page and play the video again.", 'viewToken');
    if (!(await db.one(`select 1 ${VIDEO_FROM_SQL} where v.id = $1 and ${PUBLIC_VIDEO_SQL}`, [id]))) throw notFound(GONE);
    const [at, signature = ''] = viewToken.split('.');
    const visitor = await visitorId(ctx, req, res);
    const want = Buffer.from(await sign(`${id}.${visitor}.${at}`)), got = Buffer.from(signature);
    const age = clock.now() - Number(at);
    if (want.length !== got.length || !crypto.timingSafeEqual(want, got) || age > VIEW_TOKEN_MS) throw badRequest('This page has been open too long to count a view. Reload it.', 'viewToken');
    if (age >= VIEW_AFTER_MS) await countView(addressKey(req), id, visitor);
    res.status(204).end();
  });

  // ---- uploading

  router.post('/videos', requireUser, rateLimit(ctx, { max: 30, windowMs: 3600_000, key: (req) => req.user.id, message: "You've started a lot of uploads. Wait an hour and try again." }), async (req, res) => {
    const b = bodyOf(req);
    const title = titleOf(b.title), description = descriptionOf(b.description), genre = genreOf(b.genre);
    if (b.rightsConfirmed !== true) throw badRequest('Tick the box to confirm you own this video and its music.', 'rightsConfirmed');
    const allowArena = b.allowArena === undefined ? true : switchOf(b.allowArena);
    const filename = text(b.filename, 'filename', { max: 255, label: 'The file name' });
    if (/\.[a-z0-9]{1,5}$/i.test(filename) && !VIDEO_FILE.test(filename)) throw badRequest('Choose a video file, for example an MP4 or MOV.', 'filename');
    const bytes = integer(b.sizeBytes, 'sizeBytes', { min: 1, max: Number.MAX_SAFE_INTEGER, label: 'The file size' });
    if (bytes > config.maxUploadBytes) throw badRequest(`Videos can be up to ${size(config.maxUploadBytes)}. This one is ${size(bytes)}. Export a smaller file, for example at 1080p.`, 'sizeBytes');

    await fsp.mkdir(config.mediaDir, { recursive: true });
    const disk = await fsp.statfs(config.mediaDir);
    if (disk.bavail * disk.bsize - bytes * 2 < KEEP_FREE) throw new ApiError(507, 'full', "We're out of room for new videos right now. Try again tomorrow.");

    const id = await db.tx(async (t) => {
      await t.query('select 1 from users where id = $1 for update', [req.user.id]);   // one at a time per person, so the limits hold
      const used = await t.one(`select count(*) filter (where status = 'uploading') as unfinished,
          coalesce(sum(case when status in ('uploading', 'processing') then size_bytes else stored_bytes end), 0)::bigint as bytes
        from videos where user_id = $1 and status not in ('failed') and deleted_at is null`, [req.user.id]);
      if (used.unfinished >= MAX_UNFINISHED) throw conflict(`You have ${used.unfinished} unfinished uploads. Finish or delete one first.`);
      const quota = config.maxUploadBytes * QUOTA_UPLOADS;
      if (used.bytes + bytes > quota) throw conflict(`Your videos use ${size(used.bytes)} of your ${size(quota)}. Delete one you no longer need, then try again.`);
      return (await t.one(`insert into videos (user_id, title, description, genre, rights_confirmed_at, size_bytes, allow_arena)
        values ($1, $2, $3, $4, now(), $5, $6) returning id`, [req.user.id, title, description, genre, bytes, allowArena])).id;
    });
    res.status(201).json({ video: toMyVideo(await mine(id, req.user.id)), chunkSize: CHUNK });
  });

  /**
   * One piece of the file. It is streamed to its own temporary file first and copied into the upload only
   * after winning the row lock with the right offset, so two tabs, a retry or a half-sent piece can never
   * mix their bytes. 409 tells the browser where to carry on from.
   */
  router.put('/videos/:id/file', requireUser, async (req, res) => {
    const id = uuidParam(req.params.id, GONE), offset = /^\d{1,15}$/.test(req.query.offset) ? Number(req.query.offset) : null;
    if (offset === null) throw badRequest('That piece of the file has no valid position. Start the upload again.', 'offset');
    const owned = 'select status, size_bytes, received_bytes from videos where id = $1 and user_id = $2 and deleted_at is null';
    const refuse = (row, sent) => {
      if (!row) throw notFound(GONE);
      const wrong = (message) => { res.status(409).json({ error: { code: 'conflict', message }, receivedBytes: row.received_bytes }); return true; };
      if (row.status !== 'uploading') return wrong('This video has already been uploaded.');
      if (row.received_bytes !== offset) return wrong(`We already have ${row.received_bytes} bytes. Carry on from there.`);
      if (offset + sent > row.size_bytes) throw badRequest('This file is bigger than you said it would be. Start the upload again.', 'sizeBytes');
      return false;
    };
    const length = Number(req.headers['content-length'] ?? 0);
    try {
      if (length > CHUNK) throw tooBig();
      if (refuse(await db.one(owned, [id, req.user.id]), length)) return;
    } catch (e) {
      if (length > CHUNK) res.set('Connection', 'close');       // don't sit and read a body we won't use
      throw e;
    }

    const dir = videoDir(config, id), part = path.join(dir, `part-${crypto.randomUUID()}`);
    await fsp.mkdir(dir, { recursive: true });
    try {
      let sent = 0;
      const limit = new Transform({ transform(data, _enc, done) { sent += data.length; done(sent > CHUNK ? tooBig() : null, data); } });
      try {
        await pipeline(req, limit, fs.createWriteStream(part, { flags: 'wx' }), { end: true });
      } catch (e) {
        if (req.destroyed && !req.complete && !(e instanceof ApiError)) return;   // the phone lost its connection; it will ask again
        throw e;
      }
      if (!sent) throw badRequest('That piece of the file was empty. Try the upload again.');
      const received = await db.tx(async (t) => {
        const row = await t.one(`${owned} for update`, [id, req.user.id]);
        if (refuse(row, sent)) return null;
        const source = sourcePath(config, id);
        await pipeline(fs.createReadStream(part), fs.createWriteStream(source, { flags: offset === 0 ? 'w' : 'r+', start: offset, flush: true }));
        return (await t.one(`update videos set received_bytes = $2, touched_at = now(), uploaded_at = case when $2 = size_bytes then now() end
          where id = $1 returning received_bytes`, [id, offset + sent])).received_bytes;
      });
      if (received !== null) res.json({ receivedBytes: received });
    } finally {
      await fsp.rm(part, { force: true });
    }
  });

  router.post('/videos/:id/complete', requireUser, async (req, res) => {
    const id = uuidParam(req.params.id, GONE);
    const missing = await db.tx(async (t) => {
      const row = await t.one('select status, size_bytes, received_bytes from videos where id = $1 and user_id = $2 and deleted_at is null for update', [id, req.user.id]);
      if (!row) throw notFound(GONE);
      if (row.status !== 'uploading') return null;              // asked twice because the first answer got lost
      if (row.received_bytes !== row.size_bytes) return row;
      await t.query(`update videos set status = 'processing' where id = $1`, [id]);
      await t.query(`insert into jobs (kind, payload) values ('prepare', $1)`, [{ videoId: id }]);
      return null;
    });
    if (missing) return res.status(409).json({ error: { code: 'conflict', message: "The whole file hasn't arrived yet. Carry on with the upload." }, receivedBytes: missing.received_bytes });
    res.status(202).json({ video: toMyVideo(await mine(id, req.user.id)) });
  });

  // ---- looking after your own videos

  router.get('/me/videos', requireUser, async (req, res) => {
    const rows = await db.many(`select ${VIDEO_COLUMNS_SQL} where v.user_id = $1 and v.deleted_at is null order by v.created_at desc`, [req.user.id]);
    res.json({ videos: rows.map(toMyVideo) });
  });

  router.patch('/videos/:id', requireUser, async (req, res) => {
    const id = uuidParam(req.params.id, GONE), b = bodyOf(req);
    const change = {
      ...(b.title === undefined ? {} : { title: titleOf(b.title) }),
      ...(b.description === undefined ? {} : { description: descriptionOf(b.description) }),
      ...(b.genre === undefined ? {} : { genre: genreOf(b.genre) }),
      ...(b.allowArena === undefined ? {} : { allow_arena: switchOf(b.allowArena) }),
    };
    const names = Object.keys(change);
    if (!names.length) throw badRequest('Change the title, description, genre or Arena setting, then save.');
    const row = await db.one(`update videos set ${names.map((n, i) => `${n} = $${i + 3}`).join(', ')}
      where id = $1 and user_id = $2 and deleted_at is null returning id`, [id, req.user.id, ...Object.values(change)]);
    if (!row) throw notFound(GONE);
    res.json({ video: toMyVideo(await mine(id, req.user.id)) });
  });

  router.delete('/videos/:id', requireUser, async (req, res) => {
    const id = uuidParam(req.params.id, GONE);
    await db.tx(async (t) => {
      if (!(await t.one('select 1 from videos where id = $1 and user_id = $2 and deleted_at is null for update', [id, req.user.id]))) throw notFound(GONE);
      const contests = await t.one(`select count(*) as n, count(*) filter (where status = 'scheduled') as running from contests where video_id = $1`, [id]);
      if (contests.running) throw conflict('This video is in a contest that is still open. You can delete it once the contest closes.');
      if (contests.n) {                                         // finished contests still show which song was played, so the row stays
        await t.query(`update videos set status = 'removed', status_reason = 'Deleted by the artist.', deleted_at = now(), description = '', arena_ready = false, playable_at = null, stored_bytes = 0 where id = $1`, [id]);
      } else {
        await t.query('delete from videos where id = $1', [id]);
      }
    });
    await deleteVideoFiles(config, id);
    res.status(204).end();
  });

  return router;
}

const tooBig = () => new ApiError(413, 'too_big', 'Send the file in pieces of 8 MB or less.');
