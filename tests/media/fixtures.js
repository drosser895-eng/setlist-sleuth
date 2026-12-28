import { execFile } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { runJobs } from '../../server/media/worker.js';

const exec = promisify(execFile);
export const CHUNK = 8 * 1024 * 1024;
export const FAST = { env: { TRANSCODE_THREADS: '2' } };

export const ffmpeg = (...args) => exec('ffmpeg', ['-hide_banner', '-nostdin', '-v', 'error', '-y', '-threads', '2', ...args], { maxBuffer: 64 * 1024 * 1024, encoding: 'buffer' }).then((r) => r.stdout);
export const ffprobe = async (file, ...args) => JSON.parse((await exec('ffprobe', ['-v', 'error', '-of', 'json', ...args, file], { maxBuffer: 16 * 1024 * 1024 })).stdout);

/** A folder for made-up clips, removed when the test ends. */
export async function clips(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'blaze-clips-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return {
    dir,
    file: (name) => path.join(dir, name),
    async make(name, ...args) { const f = path.join(dir, name); await ffmpeg(...args, f); return f; },
  };
}
export const picture = (size, rate = 30, seconds = 3) => ['-f', 'lavfi', '-i', `testsrc2=s=${size}:r=${rate}:d=${seconds}`];
export const tone = (seconds = 3) => ['-f', 'lavfi', '-i', `sine=440:r=48000:d=${seconds}`];
export const H264 = ['-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'aac'];

export const details = (sizeBytes, more = {}) => ({ title: 'Night Drive', description: 'Filmed at the pier', genre: 'electronic', rightsConfirmed: true, allowArena: true, sizeBytes, filename: 'clip.mp4', ...more });

export async function create(client, sizeBytes, more) {
  const r = await client.post('/api/videos', details(sizeBytes, more));
  if (r.status !== 201) throw new Error(`create: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.video.id;
}
/** Sends the whole file the way the website does. Returns the video id. */
export async function upload(client, bytes, more) {
  const id = await create(client, bytes.length, more);
  for (let offset = 0; offset < bytes.length; offset += CHUNK) {
    const r = await client.put(`/api/videos/${id}/file?offset=${offset}`, bytes.subarray(offset, offset + CHUNK));
    if (r.status !== 200) throw new Error(`chunk: ${r.status} ${JSON.stringify(r.body)}`);
  }
  const done = await client.post(`/api/videos/${id}/complete`);
  if (done.status !== 202) throw new Error(`complete: ${done.status} ${JSON.stringify(done.body)}`);
  return id;
}
export async function uploadAndConvert(server, client, file, more) {
  const id = await upload(client, await fs.readFile(file), more);
  await runJobs(server);
  return (await client.get(`/api/videos/${id}`)).body.video;
}
/** Puts a finished video straight in the database, for tests that are not about conversion. */
export async function liveVideo(server, client, more = {}) {
  const v = { title: 'Night Drive', description: '', genre: 'electronic', status: 'live', ...more };
  const row = await server.db.one(`insert into videos (user_id, title, description, genre, status, rights_confirmed_at, size_bytes, received_bytes, duration_ms, width, height, qualities, playable_at, published_at)
    values ($1, $2, $3, $4, $5, now(), 10, 10, 60000, 1280, 720, '{360,480,720}', now(), case when $5 = 'live' then coalesce($6::timestamptz, now()) end) returning id`,
  [client.user.id, v.title, v.description, v.genre, v.status, v.publishedAt ?? null]);
  return row.id;
}
export const randomBytes = (n) => crypto.randomBytes(n);
