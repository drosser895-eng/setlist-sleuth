import fs from 'node:fs/promises';
import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { run, TookTooLong } from './run.js';
import { hostileInput } from './probe.js';
import { aac } from './transcode.js';
import { sourcePath, videoDir } from './storage.js';

const RATE = 22050;
// The chart and the clip are cut from the same decoded sound, so a beat at time t in one is at t in the other.
const STEADY = 'aresample=48000:async=1:first_pts=0';
// Our own converted sound begins with the 1024 silent samples every AAC encoder adds; HLS can't mark them, so drop them here.
const STEADY_HLS = `${STEADY},atrim=start_sample=1024,asetpts=PTS-STARTPTS`;

/** Finding beats is heavy arithmetic, so it runs on its own thread and the web server stays quick. */
function analyseOnThread(samples, signal) {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./analyse-thread.js', import.meta.url), { workerData: samples, transferList: [samples.buffer] });
    const end = (fn, value) => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); worker.terminate(); fn(value); };
    const onAbort = () => end(reject, signal.reason);
    const timer = setTimeout(() => end(reject, new TookTooLong('finding the beat took longer than 2 minutes')), 120_000);
    signal?.addEventListener('abort', onAbort, { once: true });
    worker.once('message', (chart) => end(resolve, chart));
    worker.once('error', (e) => end(reject, e));
  });
}

async function decode({ input, map, durationMs, steady }, signal) {
  // Room for the whole song plus a second; anything past that is dropped.
  const bytes = Buffer.alloc(Math.ceil((durationMs / 1000 + 1) * RATE) * 4);
  let used = 0;
  await run('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', ...input, '-map', map, '-vn', '-af', steady, '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'],
    { signal, timeoutMs: 180_000, onData: (c) => { used += c.copy(bytes, used); } });
  return new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(used / 4));
}

/** Makes the beat chart and the matching sound clip. Returns true when the video can be played in the Arena. */
async function makeChart({ db, config, signal }, id, sound) {
  const dir = videoDir(config, id), clip = path.join(dir, 'arena.m4a'), tmp = path.join(dir, 'arena.tmp');
  const chart = await analyseOnThread(await decode(sound, signal), signal);
  if (chart) {
    const start = chart.clipStartMs / 1000, length = chart.durationMs / 1000;
    await run('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-y', ...sound.input, '-map', sound.map, '-vn', '-map_metadata', '-1', '-map_chapters', '-1',
      '-af', `${sound.steady},atrim=start=${start}:duration=${length},asetpts=PTS-STARTPTS`,
      ...aac(192), '-movflags', '+faststart', '-f', 'ipod', tmp], { signal, timeoutMs: 180_000 });
  }
  await db.tx(async (t) => {
    if (!(await t.one('select 1 from videos where id = $1 for update', [id]))) return;
    if (chart) {
      // The number goes up each time, so a round started on the old chart can be told from the new one.
      await t.query(`insert into charts (video_id, version, clip_start_ms, duration_ms, beats) values ($1, 1, $2, $3, $4)
        on conflict (video_id) do update set version = charts.version + 1, clip_start_ms = excluded.clip_start_ms,
          duration_ms = excluded.duration_ms, beats = excluded.beats`, [id, Math.round(chart.clipStartMs), Math.round(chart.durationMs), JSON.stringify(chart.beats)]);
      await fs.rename(tmp, clip);
    }
    await t.query('update videos set arena_ready = $2 where id = $1', [id, Boolean(chart)]);
  });
  return Boolean(chart);
}

export const chartFromSource = (ctx, id, info) =>
  makeChart(ctx, id, { input: hostileInput(sourcePath(ctx.config, id)), map: `0:${info.audioIndex}`, durationMs: info.durationMs, steady: STEADY });

/** Makes the chart again from the converted video; the original upload is gone by then. */
export async function rebuildChart(ctx, videoId) {
  const video = await ctx.db.one('select duration_ms, qualities from videos where id = $1', [videoId]);
  if (!video?.qualities.length) return false;
  const playlist = path.join(videoDir(ctx.config, videoId), String(video.qualities.at(-1)), 'index.m3u8');
  const input = ['-protocol_whitelist', 'file', '-i', playlist];
  const { out } = await run('ffprobe', ['-v', 'error', '-protocol_whitelist', 'file', '-select_streams', 'a', '-show_entries', 'stream=index', '-of', 'csv=p=0', playlist], { timeoutMs: 60_000 });
  if (!out.trim()) return false;
  return makeChart(ctx, videoId, { input, map: '0:a:0', durationMs: video.duration_ms, steady: STEADY_HLS });
}
