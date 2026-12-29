import fs from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { isUuid } from '../lib/validate.js';
import { inspect } from './probe.js';
import { BadFile, TookTooLong, systemTrouble } from './run.js';
import { listedQualities, makePoster, makeQualities, qualitiesFor, writeMaster } from './transcode.js';
import { chartFromSource } from './arena.js';
import { deleteVideoFiles, sourcePath, videoDir } from './storage.js';

export { rebuildChart } from './arena.js';

const MAX_ATTEMPTS = 3, RETRY_SECONDS = [30, 180], WAIT_SECONDS = [600, 3600];
const HEARTBEAT_MS = 10_000, LOST_AFTER_SECONDS = 60, POLL_MS = 1000, SWEEP_MS = 10 * 60_000;
const UNFINISHED_HOURS = 48, ORPHAN_DAYS = 7;
const GAVE_UP = "We tried three times but couldn't convert this video. Export it again as an MP4 and upload the new file.";
const TOO_HEAVY = 'This video took too long to convert. Export it at 1080p, 30 frames a second, and upload it again.';

class Superseded extends Error {}                              // the video was deleted or removed, or another worker has the job
const alive = (signal) => { if (signal.aborted) throw signal.reason; };

/**
 * A video is converted in two jobs. "prepare" makes the first quality, after which the artist can already
 * watch it. "finish" adds the better qualities and the beat chart, and puts it live or up for review.
 * Each kind has its own line, so one long video never keeps the next person waiting to see theirs.
 * Each returns what to write to the database, which is saved together with "this job is done".
 */
const KINDS = { prepare, finish };

async function prepare(ctx, id) {
  const { config, signal } = ctx;
  const source = sourcePath(config, id), dir = videoDir(config, id);
  const info = await inspect(source, { maxDurationMs: config.maxDurationMs, signal });
  const [first] = qualitiesFor(info);
  await makeQualities({ source, dir, info, qualities: [first], threads: ctx.threads, signal, timeoutMs: timeLimit(info), nice: 5 });
  await makePoster({ source, dir, info, playlist: path.join(dir, String(first), 'index.m3u8'), signal });
  await writeMaster(dir, info, [first]);
  return async (t) => {
    const row = await t.one(`update videos set duration_ms = $2, width = $3, height = $4, qualities = $5, playable_at = coalesce(playable_at, now())
      where id = $1 and status = 'processing' returning id`, [id, info.durationMs, info.width, info.height, [first]]);
    if (!row) throw new Superseded();
    await t.query(`insert into jobs (kind, payload) values ('finish', $1)`, [{ videoId: id, info }]);
  };
}

async function finish(ctx, id, { info }, attempt) {
  const { config, signal } = ctx;
  const source = sourcePath(config, id), dir = videoDir(config, id);
  // After three crashes only publish what is already there: a video that plays must not be lost.
  const extras = attempt < MAX_ATTEMPTS;
  if (extras && info.audioIndex !== null) {
    // The Arena is an extra. If the sound can't be charted the video still goes live without it.
    await chartFromSource(ctx, id, info).catch((e) => { alive(signal); if (systemTrouble(e)) throw e; console.error(`no beat chart for video ${id}:`, e.message); });
  }
  const [first, ...better] = qualitiesFor(info);
  const listed = await listedQualities(dir);
  let ready = listed.length ? listed : [first];
  if (extras && better.length) {
    try {
      await makeQualities({ source, dir, info, qualities: better, threads: ctx.threads, signal, timeoutMs: timeLimit(info), nice: 12 });
      ready = [first, ...better];
      await writeMaster(dir, info, ready);
    } catch (e) {
      if (!(e instanceof TookTooLong || e instanceof BadFile)) throw e;
      console.error(`video ${id} stays at ${ready.join(', ')}p:`, e.message);     // it already plays, so keep what works
    }
  }
  if (!listed.length) await writeMaster(dir, info, ready);
  const bytes = await tidy(dir);
  return async (t) => {
    await t.query('select 1 from users where id = (select user_id from videos where id = $1) for no key update', [id]);   // people before videos, as in contests.js
    const row = await t.one(`update videos v set qualities = $2, stored_bytes = $3, status_reason = null,
        status = case when $4 and not a.trusted then 'review' else 'live' end,
        published_at = case when $4 and not a.trusted then null else now() end
      from users a where v.id = $1 and v.status = 'processing' and a.id = v.user_id returning v.user_id`,
    [id, ready, bytes, config.reviewFirstUpload]);
    if (!row) throw new Superseded();
    await t.query('update users set is_artist = true where id = $1 and not is_artist', [row.user_id]);
  };
}

/** Generous for a slow server, but nothing can hold a CPU for ever. */
const timeLimit = (info) => 10 * 60_000 + 8 * info.durationMs;

/** Clears leftovers of tries that were cut short and returns the size of the rest, not counting the upload itself. */
async function tidy(dir) {
  let total = 0;
  for (const name of await fs.readdir(dir)) if (/^(work-|part-)|\.tmp$/.test(name)) await fs.rm(path.join(dir, name), { recursive: true, force: true });
  for (const f of await fs.readdir(dir, { recursive: true, withFileTypes: true })) {
    if (f.isFile() && f.name !== 'source') total += (await fs.stat(path.join(f.parentPath, f.name))).size;
  }
  return total;
}

/** Takes the next job. "skip locked" lets several workers ask at once without two getting the same one. */
const claim = (db, kind) => db.one(`update jobs set state = 'running', attempts = attempts + 1, locked_at = now()
  where id = (select id from jobs where state = 'queued' and kind = $1 and run_after <= now() order by run_after, id for update skip locked limit 1)
  returning id, kind, payload, attempts`, [kind]);

/** attempts works as a claim number: a worker that lost its job can't change it any more. */
const settle = (db, job, set, params = []) => db.query(`update jobs set ${set}, locked_at = null where id = $1 and state = 'running' and attempts = $2`, [job.id, job.attempts, ...params]);

async function fail(db, config, job, reason, error) {
  const id = job.payload.videoId;
  const mine = await db.tx(async (t) => {
    const { rowCount } = await settle(t, job, `state = 'failed', error = $3`, [String(error?.message ?? error).slice(0, 2000)]);
    if (!rowCount) return false;
    await t.query(`update videos set status = 'failed', status_reason = $2, playable_at = null, qualities = '{}', arena_ready = false where id = $1 and status = 'processing'`, [id, reason]);
    return true;
  });
  if (mine) await deleteVideoFiles(config, id);
}

async function runJob(ctx, job) {
  const { db, config } = ctx, id = job.payload.videoId;
  const lost = new AbortController(), signal = AbortSignal.any([ctx.signal, lost.signal]);
  const heartbeat = setInterval(async () => {
    try {
      const mine = await db.one(`update jobs j set locked_at = now() where j.id = $1 and j.state = 'running' and j.attempts = $2
        and exists (select 1 from videos v where v.id = $3 and v.status = 'processing') returning j.id`, [job.id, job.attempts, id]);
      if (!mine) lost.abort(new Superseded());
    } catch (e) { console.error('worker could not reach the database:', e.message); }
  }, HEARTBEAT_MS);
  try {
    if (!(await db.one(`select 1 from videos where id = $1 and status = 'processing'`, [id]))) throw new Superseded();
    const save = await KINDS[job.kind]({ ...ctx, signal }, id, job.payload, job.attempts);
    alive(signal);
    await db.tx(async (t) => {
      if (!(await settle(t, job, `state = 'done', error = null`)).rowCount) throw new Superseded();
      await save(t);
    });
    // The original can hold the place it was filmed, and it is big. Once the video is published nothing needs it.
    if (job.kind === 'finish') await fs.rm(sourcePath(config, id), { force: true });
  } catch (e) {
    if (ctx.signal.aborted) {                                          // we are shutting down: hand the job back untouched
      return void await settle(db, job, `state = 'queued', attempts = attempts - 1, run_after = now()`);
    }
    const video = await db.one('select status from videos where id = $1', [id]);
    if (!video) await deleteVideoFiles(config, id);
    if (e instanceof Superseded || video?.status !== 'processing') return void await settle(db, job, `state = 'done', error = 'no longer needed'`);
    if (e instanceof BadFile) return void await fail(db, config, job, e.message, e.cause ?? e);
    if (e instanceof TookTooLong) return void await fail(db, config, job, TOO_HEAVY, e);
    console.error(`${job.kind} job ${job.id}, try ${job.attempts}:`, e.message);
    if (e.crashed && job.attempts < MAX_ATTEMPTS) return void await settle(db, job, `state = 'queued', error = $3, run_after = now() + make_interval(secs => $4)`, [e.message.slice(0, 2000), RETRY_SECONDS[job.attempts - 1]]);
    if (e.crashed) return void await fail(db, config, job, GAVE_UP, e);
    // Anything else is our trouble, such as a full disk. The file may be fine, so keep it and wait for as long as it takes:
    // as long again as the job has waited so far, so an odd file that only looks like our trouble costs little.
    await tidy(videoDir(config, id)).catch(() => {});
    await settle(db, job, `state = 'queued', attempts = attempts - 1, error = $3, run_after = now() + greatest(make_interval(secs => ${WAIT_SECONDS[0]}), least(now() - created_at, make_interval(secs => ${WAIT_SECONDS[1]})))`, [e.message.slice(0, 2000)]);
  } finally {
    clearInterval(heartbeat);
  }
}

/** Jobs whose worker stopped without a word (a crash or a power cut) go back in the queue. A video that can't be played yet gets three tries. */
async function recover({ db, config }) {
  const lost = `state = 'running' and locked_at < now() - make_interval(secs => ${LOST_AFTER_SECONDS})`;
  for (const job of await db.many(`select id, kind, payload, attempts from jobs where ${lost} and kind = 'prepare' and attempts >= $1`, [MAX_ATTEMPTS])) {
    await fail(db, config, job, GAVE_UP, 'the worker stopped during the last try');
  }
  await db.query(`update jobs set state = 'queued', locked_at = null, run_after = now() where ${lost}`);
}

/** Deletes uploads nobody came back to, and folders whose video is gone (a crash can leave one behind). */
export async function sweep({ db, config }) {
  const old = await db.many(`delete from videos where status = 'uploading' and touched_at < now() - make_interval(hours => ${UNFINISHED_HOURS}) returning id`);
  for (const { id } of old) await deleteVideoFiles(config, id);
  const root = path.join(config.mediaDir, 'videos');
  const names = (await fs.readdir(root).catch(() => [])).filter(isUuid);
  const known = new Set((await db.many('select id from videos where id = any($1::uuid[])', [names])).map((r) => r.id));
  // Not one match means this is the wrong or a half-restored database, so nothing may be deleted.
  if (known.size) {
    for (const name of names.filter((n) => !known.has(n))) {
      const stat = await fs.stat(path.join(root, name)).catch(() => null);
      if (stat && Date.now() - stat.mtimeMs > ORPHAN_DAYS * 86400_000) await deleteVideoFiles(config, name);
    }
  }
  await db.query(`delete from jobs where state = 'done' and created_at < now() - interval '30 days'`);
}

const context = ({ db, config }, signal) => ({ db, config, signal, threads: Math.max(1, Math.floor(config.transcodeThreads / config.transcodeJobs)) });

/** Does every job that is ready now, one at a time, then returns. For tests and scripts. */
export async function runJobs(base) {
  const ctx = context(base, new AbortController().signal);
  await recover(ctx);
  for (;;) {
    const job = (await claim(ctx.db, 'prepare')) ?? (await claim(ctx.db, 'finish'));
    if (!job) return;
    await runJob(ctx, job);
  }
}

export function startWorker(base) {
  const stopping = new AbortController(), ctx = context(base, stopping.signal);
  const every = (ms, fn) => (async () => {
    while (!stopping.signal.aborted) {
      let busy = false;
      try { busy = await fn(); } catch (e) { console.error('worker:', e.message); }
      if (!busy) await sleep(ms, null, { signal: stopping.signal }).catch(() => {});
    }
  })();
  const line = (kind) => every(POLL_MS, async () => {
    const job = await claim(ctx.db, kind);
    if (job) await runJob(ctx, job);
    return Boolean(job);
  });
  const lines = Array.from({ length: ctx.config.transcodeJobs }, () => Object.keys(KINDS).map(line)).flat();
  lines.push(every(LOST_AFTER_SECONDS * 250, () => recover(ctx)), every(SWEEP_MS, () => sweep(ctx)));
  return {
    /** Kills any ffmpeg that is running and puts its job back in the queue. */
    async stop() { stopping.abort(new Error('the server is stopping')); await Promise.all(lines); },
  };
}
