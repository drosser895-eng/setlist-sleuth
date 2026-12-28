import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { execFile } from 'node:child_process';
import http from 'node:http';
import path from 'node:path';
import { promisify } from 'node:util';
import { startTestServer } from '../helpers.js';
import { rebuildChart, runJobs, startWorker } from '../../server/media/worker.js';
import { CHUNK, FAST, H264, clips, ffmpeg, ffprobe, picture, tone, upload, uploadAndConvert } from './fixtures.js';

const s = await startTestServer(FAST);
test.after(() => s.stop());
const folder = (id) => path.join(s.mediaDir, 'videos', id);
const until = async (check, ms = 40_000) => { for (const end = Date.now() + ms; Date.now() < end;) { const v = await check(); if (v) return v; await new Promise((ok) => setTimeout(ok, 100)); } throw new Error('waited too long'); };

/** Reads the master playlist and everything it points to, over HTTP, and checks it against the real files. */
async function checkStream(client, video) {
  const get = async (u) => { const r = await client.get(u); assert.equal(r.status, 200, u); return r; };
  const master = await get(video.streamUrl);
  assert.match(master.headers.get('content-type'), /application\/vnd\.apple\.mpegurl/);
  const lines = master.body.trim().split('\n'), out = [];
  assert.equal(lines[0], '#EXTM3U');
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^#EXT-X-STREAM-INF:BANDWIDTH=(\d+),AVERAGE-BANDWIDTH=(\d+),RESOLUTION=(\d+)x(\d+),FRAME-RATE=([\d.]+),CODECS="(avc1\.(\w{6}))(,mp4a\.40\.2)?"$/);
    if (!m) continue;
    const quality = Number(lines[i + 1].split('/')[0]);
    const playlist = (await get(`/media/videos/${video.id}/${lines[i + 1]}`)).body;
    assert.match(playlist, /#EXT-X-ENDLIST/);
    const lengths = [...playlist.matchAll(/#EXTINF:([\d.]+)/g)].map((x) => Number(x[1])), names = playlist.match(/^seg_\d+\.ts$/gm);
    const first = await get(`/media/videos/${video.id}/${quality}/${names[0]}`);
    assert.equal(first.headers.get('content-type'), 'video/mp2t');
    const sps = first.body.indexOf(Buffer.from([0, 0, 1, 0x67]));
    assert.equal(first.body.subarray(sps + 4, sps + 7).toString('hex'), m[7].toLowerCase(), 'CODECS says what the video really is');
    let peak = 0;
    for (const [n, name] of names.entries()) if (lengths[n] >= 1) peak = Math.max(peak, ((await fs.stat(path.join(folder(video.id), String(quality), name))).size * 8) / lengths[n]);
    assert.ok(Number(m[1]) >= peak - 1, 'BANDWIDTH covers the busiest piece');
    const info = (await ffprobe(path.join(folder(video.id), String(quality), 'index.m3u8'), '-show_streams', '-show_format'));
    const v = info.streams.find((x) => x.codec_type === 'video'), a = info.streams.find((x) => x.codec_type === 'audio');
    assert.deepEqual([v.width, v.height], [Number(m[3]), Number(m[4])]);
    assert.equal(v.pix_fmt, 'yuv420p'); assert.equal(Boolean(a), Boolean(m[8]));
    if (a) assert.deepEqual([a.codec_name, a.profile, a.sample_rate, a.channels], ['aac', 'LC', '48000', 2]);
    out.push({ quality, lengths, width: v.width, height: v.height, fps: Number(m[5]), seconds: lengths.reduce((x, y) => x + y, 0) });
  }
  assert.deepEqual(out.map((x) => x.quality), video.qualities);
  for (const x of out) assert.deepEqual(x.lengths, out[0].lengths, 'every quality is cut at the same moments');
  const poster = await get(video.posterUrl);
  assert.equal(poster.headers.get('content-type'), 'image/jpeg');
  return out;
}

test('a 1080p song becomes 360, 480 and 720, waits for review the first time, then goes straight live', async (t) => {
  const c = await s.user(), clip = await clips(t);
  const file = await clip.make('a.mp4', ...picture('1920x1080', 30, 9), ...tone(9), ...H264, '-metadata', 'title=secret place', '-metadata', 'location=+40.7-074.0/');
  const v = await uploadAndConvert(s, c, file);
  assert.equal(v.status, 'review'); assert.equal(v.publishedAt, null);
  assert.deepEqual(v.qualities, [360, 480, 720]);
  assert.deepEqual([v.width, v.height], [1920, 1080]);
  assert.ok(Math.abs(v.durationMs - 9000) < 60, String(v.durationMs));
  const stream = await checkStream(c, v);
  assert.deepEqual(stream.map((x) => [x.width, x.height]), [[640, 360], [854, 480], [1280, 720]]);
  assert.ok(Math.abs(stream[0].seconds - 9) < 0.1);
  assert.equal(stream[0].lengths.length, 3);
  assert.equal((await s.client().get(v.streamUrl)).status, 404, 'not public before review');
  const files = await fs.readdir(folder(v.id));
  assert.deepEqual(files.filter((f) => f !== 'arena.m4a').sort(), ['360', '480', '720', 'master.m3u8', 'poster.jpg'], 'the original is not kept');
  for (const f of await fs.readdir(folder(v.id), { recursive: true })) {
    const p = path.join(folder(v.id), f);
    if ((await fs.stat(p)).isFile()) assert.ok(!(await fs.readFile(p)).includes('secret place') && !(await fs.readFile(p)).includes('+40.7'), `${f} still has the old details`);
  }
  assert.equal((await c.get('/api/me')).body.user.isArtist, true);
  assert.ok((await s.db.one('select stored_bytes from videos where id = $1', [v.id])).stored_bytes > 10_000);
  await s.db.query('update users set trusted = true where id = $1', [c.user.id]);
  const second = await uploadAndConvert(s, c, await clip.make('small.mp4', ...picture('320x180', 30, 2), ...H264));
  assert.equal(second.status, 'live'); assert.ok(second.publishedAt);
  assert.equal((await s.client().get(second.streamUrl)).status, 200);
});

test('the owner can watch at 360 before the better qualities are done', async (t) => {
  const c = await s.user(), clip = await clips(t);
  const file = await clip.make('b.mp4', ...picture('1280x720', 30, 8), ...tone(8), ...H264);
  const id = await upload(c, await fs.readFile(file));
  const seen = new Set();
  const worker = startWorker(s);
  try {
    await until(async () => {
      const v = (await c.get(`/api/videos/${id}`)).body.video;
      if (v.streamUrl) {
        const master = (await c.get(v.streamUrl)).body;
        for (const line of master.match(/^\d+\/index\.m3u8$/gm)) assert.equal((await c.get(`/media/videos/${id}/${line}`)).status, 200);
        seen.add(`${v.status} ${v.qualities}`);
      }
      return v.status === 'review';
    });
  } finally { await worker.stop(); }
  assert.ok(seen.has('processing 360'), [...seen].join(' | ')); assert.ok(seen.has('review 360,480,720'));
});

test('phone, odd-sized, silent, uneven, HDR and studio files all come out right', async (t) => {
  const c = await s.user('kinds', { trusted: true }), clip = await clips(t);
  const upright = await clip.make('plain.mp4', ...picture('1280x720'), ...tone(), ...H264);
  const phone = clip.file('phone.mov');
  await ffmpeg('-display_rotation', '90', '-i', upright, '-c', 'copy', phone);
  const cases = [
    ['phone.mov', phone, [360, 480, 720], [360, 640], 720, 1280],
    ['odd.mkv', await clip.make('odd.mkv', ...picture('853x479'), ...tone(), '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv444p', '-c:a', 'flac'), [360], [642, 360]],
    ['small.webm', await clip.make('small.webm', ...picture('321x241'), ...tone(), '-c:v', 'libvpx', '-deadline', 'realtime', '-c:a', 'libopus'), [240], [320, 240]],
    ['quiet.mp4', await clip.make('quiet.mp4', ...picture('640x360'), ...H264), [360], [640, 360]],
    ['uneven.mp4', await clip.make('uneven.mp4', ...picture('640x360', 60), ...tone(), '-vf', "select='lt(mod(n,7),3)+gt(random(0),0.6)'", '-fps_mode', 'vfr', ...H264), [360], [640, 360]],
    ['hdr.mp4', await clip.make('hdr.mp4', ...picture('1280x720'), ...tone(), '-c:v', 'libx265', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p10le', '-x265-params', 'log-level=none:colorprim=bt2020:transfer=arib-std-b67:colormatrix=bt2020nc', '-c:a', 'aac'), [360, 480, 720], [640, 360]],
    ['cam.ts', await clip.make('cam.ts', ...picture('720x576', 25), ...tone(), '-c:v', 'mpeg2video', '-flags', '+ildct+ilme', '-vf', 'setsar=64/45,setfield=tff', '-c:a', 'mp2', '-b:v', '4M'), [360, 480], [640, 360]],
    ['old.avi', await clip.make('old.avi', ...picture('640x480', 24), ...tone(), '-c:v', 'mpeg4', '-c:a', 'mp3'), [360, 480], [480, 360]],
    ['cover.mp4', await clip.make('cover.mp4', ...picture('640x360', 1, 1), ...tone(8), ...H264), [360], [640, 360]],
  ];
  for (const [filename, file, qualities, first, width, height] of cases) {
    const v = await uploadAndConvert(s, c, file, { filename });
    assert.equal(v.status, 'live', `${filename}: ${v.statusReason}`);
    assert.deepEqual(v.qualities, qualities, filename);
    if (width) assert.deepEqual([v.width, v.height], [width, height], filename);
    const stream = await checkStream(c, v);
    assert.deepEqual([stream[0].width, stream[0].height], first, filename);
    assert.ok(Math.abs(stream[0].seconds - v.durationMs / 1000) < 0.15, `${filename} plays for ${stream[0].seconds} s, not ${v.durationMs} ms`);
    assert.ok(stream[0].fps <= 30.001);
    if (filename === 'cover.mp4') assert.ok(v.durationMs > 7900, 'one still picture lasts the whole song');
  }
});

test('the poster is a good frame, not the black one at the start', async (t) => {
  const c = await s.user(), clip = await clips(t);
  const file = await clip.make('fade.mp4', ...picture('640x360', 30, 4), '-vf', "drawbox=c=black:t=fill:enable='lt(t,2)',drawbox=c=white:t=fill:enable='gt(t,3)'", ...H264);
  const v = await uploadAndConvert(s, c, file);
  await fs.writeFile(clip.file('p.jpg'), (await c.get(v.posterUrl)).body);
  const pixels = await ffmpeg('-i', clip.file('p.jpg'), '-vf', 'scale=32:18,format=gray', '-f', 'rawvideo', 'pipe:1');
  const mean = pixels.reduce((a, b) => a + b, 0) / pixels.length;
  assert.ok(mean > 50 && mean < 220 && new Set(pixels).size > 40, `mean ${mean}`);
});

test('the poster has the right colours, and is there when the sound outlasts the picture', async (t) => {
  const c = await s.user('painter', { trusted: true }), clip = await clips(t);
  const red = ['-f', 'lavfi', '-i', 'color=0xC83232:s=1280x720:r=30:d=2,scale=out_color_matrix=bt709:out_range=tv,format=yuv420p'];
  const tags = ['-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv'];
  for (const [name, seconds] of [['red.mp4', 2], ['long-song.mp4', 9]]) {
    const v = await uploadAndConvert(s, c, await clip.make(name, ...red, ...tone(seconds), ...H264, ...tags));
    assert.equal(v.status, 'live', `${name}: ${v.statusReason}`);
    await fs.writeFile(clip.file('p.jpg'), (await c.get(v.posterUrl)).body);
    const pixel = [...(await ffmpeg('-i', clip.file('p.jpg'), '-vf', 'crop=16:16,scale=1:1,format=rgb24', '-f', 'rawvideo', 'pipe:1'))];
    [200, 50, 50].forEach((want, i) => assert.ok(Math.abs(pixel[i] - want) <= 8, `${name}: ${pixel}, not 200,50,50`));
  }
});

test('files that are not a proper video fail once, with a reason that helps, and never open anything else', async (t) => {
  const c = await s.user(), clip = await clips(t);
  let called = 0;
  const trap = http.createServer((_q, r) => { called++; r.end(); }); await new Promise((ok) => trap.listen(0, '127.0.0.1', ok)); t.after(() => trap.close());
  const outside = `http://127.0.0.1:${trap.address().port}/x.ts`;
  const good = await clip.make('good.mp4', ...picture('640x360', 30, 6), ...tone(6), ...H264);
  const fast = await clip.make('fast.mp4', '-i', good, '-c', 'copy', '-movflags', '+faststart');
  const bytes = await fs.readFile(good), fastBytes = await fs.readFile(fast);
  const secret = await clip.make('secret.ts', ...picture('640x360', 30, 2), ...tone(2), ...H264);
  const cases = {
    'text': [Buffer.from('hello, I am not a video\n'.repeat(50)), /couldn't read this file as a video/],
    'cut off with no index': [bytes.subarray(0, bytes.length * 0.6), /stops partway/],
    'cut off after the index': [fastBytes.subarray(0, fastBytes.length * 0.5), /stops partway/],
    'sound only': [await fs.readFile(await clip.make('s.m4a', ...tone(), '-c:a', 'aac')), /sound but no picture/],
    'playlist to a local file': [Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:2,\nfile://${secret}\n#EXT-X-ENDLIST\n`), /couldn't read/],
    'playlist to the network': [Buffer.from(`#EXTM3U\n#EXT-X-TARGETDURATION:3\n#EXTINF:2,\n${outside}\n#EXT-X-ENDLIST\n`), /couldn't read/],
    'concat list': [Buffer.from(`ffconcat version 1.0\nfile '${secret}'\n`), /couldn't read/],
    'dash': [Buffer.from(`<?xml version="1.0"?><MPD xmlns="urn:mpeg:dash:schema:mpd:2011" type="static"><Period><AdaptationSet><Representation id="1"><BaseURL>${outside}</BaseURL></Representation></AdaptationSet></Period></MPD>`), /couldn't read/],
    'a tiny picture': [await fs.readFile(await clip.make('t.mp4', ...picture('64x64'), ...H264)), /too small/],
    'a blink': [await fs.readFile(await clip.make('b.mp4', ...picture('640x360', 30, 0.3), ...H264)), /less than a second/],
    'a ribbon': [await fs.readFile(await clip.make('r.mp4', ...picture('1000x120'), ...H264)), /too long and thin/],
    'too big a picture': [await fs.readFile(await clip.make('8k.mp4', ...picture('5120x2160', 2, 1), ...H264)), /bigger than 4K/],
    'noise': [Buffer.concat([bytes.subarray(0, 40), Buffer.alloc(50_000, 7)]), /./],
  };
  for (const [name, [content, reason]] of Object.entries(cases)) {
    const id = await upload(c, content);
    await runJobs(s);
    const v = (await c.get(`/api/videos/${id}`)).body.video;
    assert.equal(v.status, 'failed', name); assert.match(v.statusReason, reason, name);
    assert.match(v.statusReason, /upload/i, `${name}: says what to do`); assert.equal(v.streamUrl, null);
    assert.deepEqual(await s.db.one(`select state, attempts from jobs where payload->>'videoId' = $1`, [id]), { state: 'failed', attempts: 1 }, name);
    await assert.rejects(fs.stat(folder(id)), name);
  }
  assert.equal(called, 0, 'no network calls');
});

test('length is checked against the real packets, not just the header', async (t) => {
  const short = await startTestServer({ env: { ...FAST.env, MAX_VIDEO_MINUTES: '0.1' } }); t.after(() => short.stop());
  const c = await short.user(), clip = await clips(t);
  const long = await uploadAndConvert(short, c, await clip.make('l.mp4', ...picture('320x180', 5, 9), ...H264));
  assert.equal(long.status, 'failed'); assert.match(long.statusReason, /up to 0.1 minutes/);
  const quick = await uploadAndConvert(short, c, await clip.make('q.mp4', ...picture('128x128', 500, 3), ...H264));
  assert.equal(quick.status, 'failed'); assert.match(quick.statusReason, /too many frames/);
});

/** Swaps ffmpeg for a script (ffprobe stays real) until the returned function is called. */
async function brokenFfmpeg(clip, script) {
  const dir = await fs.mkdtemp(clip.file('bin-')), PATH = process.env.PATH;
  await fs.writeFile(path.join(dir, 'ffmpeg'), `#!/bin/sh\n${script}\n`, { mode: 0o755 });
  process.env.PATH = `${dir}:${PATH}`;
  return () => { process.env.PATH = PATH; };
}
const jobOf = (id, kind) => s.db.one(`select state, attempts, run_after > now() + interval '4 minutes' as waits from jobs where payload->>'videoId' = $1 and kind = $2`, [id, kind]);
const WAITING = { state: 'queued', attempts: 0, waits: true };
const tryNow = async () => { await s.db.query(`update jobs set run_after = now() where state = 'queued'`); await runJobs(s); };
const see = async (c, id) => (await c.get(`/api/videos/${id}`)).body.video;
/** A video that already plays at its first quality, with "finish" still to come. */
async function halfway(c, bytes) {
  await s.db.query(`create function hold() returns trigger language plpgsql as $$ begin if new.kind = 'finish' then new.run_after = now() + interval '1 hour'; end if; return new; end $$;
    create trigger hold before insert on jobs for each row execute function hold()`);
  try { const id = await upload(c, bytes); await runJobs(s); return id; } finally { await s.db.query('drop trigger hold on jobs; drop function hold()'); }
}

test('trouble on our side waits as long as it takes, uses up no tries and deletes nothing', async (t) => {
  const c = await s.user(), clip = await clips(t), bytes = await fs.readFile(await clip.make('a.mp4', ...picture('640x480', 30, 2), ...tone(2), ...H264));
  for (const [why, script] of [['full disk', 'echo "av_interleaved_write_frame(): No space left on device" >&2; exit 228'], ['killed for memory', 'kill -KILL $$'], ['cannot start', 'exit 127']]) {
    const playing = await halfway(c, bytes), waiting = await upload(c, bytes);
    const master = (await c.get(`/media/videos/${playing}/master.m3u8`)).body, mend = await brokenFfmpeg(clip, script);
    try {
      for (let i = 0; i < 5; i++) await tryNow();
      assert.deepEqual(await jobOf(waiting, 'prepare'), WAITING, why);
      assert.deepEqual(await jobOf(playing, 'finish'), WAITING, why);
      assert.equal((await see(c, waiting)).status, 'processing');
      assert.equal((await c.get(`/media/videos/${playing}/master.m3u8`)).body, master, 'still plays');
      for (const id of [waiting, playing]) assert.equal((await fs.stat(path.join(folder(id), 'source'))).size, bytes.length, 'the original is still there');
    } finally { mend(); }
    await tryNow();
    for (const id of [waiting, playing]) {
      const v = await see(c, id);
      assert.equal(v.status, 'review', why); assert.deepEqual(v.qualities, [360, 480], 'nobody is stuck at 360'); await checkStream(c, v);
    }
  }
});

test('a really full disk is waited out', async (t) => {
  const c = await s.user(), clip = await clips(t), id = await halfway(c, await fs.readFile(await clip.make('a.mp4', ...picture('1280x720', 30, 6), ...tone(6), ...H264)));
  const dir = folder(id), aside = clip.file('aside'), root = (...args) => promisify(execFile)(args[0], args.slice(1));
  await fs.cp(dir, aside, { recursive: true });
  try { await root('mount', '-t', 'tmpfs', '-o', 'size=48m', 'tmpfs', dir); } catch { return t.skip('only root can make a small disk'); }
  try {
    await fs.cp(aside, dir, { recursive: true });
    const fill = path.join(dir, 'fill'), master = await fs.readFile(path.join(dir, 'master.m3u8'), 'utf8');
    await assert.rejects(fs.writeFile(fill, Buffer.alloc(64 * 1024 * 1024)), { code: 'ENOSPC' });
    for (let i = 0; i < 4; i++) await tryNow();
    assert.deepEqual(await jobOf(id, 'finish'), WAITING);
    assert.equal((await c.get(`/media/videos/${id}/master.m3u8`)).body, master);
    assert.deepEqual((await fs.readdir(dir)).filter((n) => /^work-|\.tmp$/.test(n)), [], 'half-made files give their room back');
    await fs.rm(fill); await tryNow();
    const v = await see(c, id);
    assert.equal(v.status, 'review'); assert.deepEqual(v.qualities, [360, 480, 720]); await checkStream(c, v);
  } finally { await root('umount', dir); }
});

test('a file that keeps crashing the converter is given up on, but a video that already plays is published as it is', async (t) => {
  const c = await s.user(), clip = await clips(t), file = await clip.make('a.mp4', ...picture('1280x720', 30, 2), ...tone(2), ...H264), bytes = await fs.readFile(file);
  const whole = await uploadAndConvert(s, c, file), playing = await halfway(c, bytes), last = await halfway(c, bytes);
  // "last" had every quality ready when its worker vanished on the third try
  await fs.cp(folder(whole.id), folder(last), { recursive: true });
  await s.db.query(`update jobs set state = 'running', attempts = 3, locked_at = now() - interval '1 hour' where kind = 'finish' and payload->>'videoId' = $1`, [last]);
  const bad = await upload(c, bytes), mend = await brokenFfmpeg(clip, 'kill -SEGV $$');
  try { for (let i = 0; i < 4; i++) await tryNow(); } finally { mend(); }
  assert.equal((await see(c, bad)).status, 'failed'); assert.match((await see(c, bad)).statusReason, /Export it again/);
  await assert.rejects(fs.stat(folder(bad)));
  for (const [id, qualities] of [[playing, [360]], [last, [360, 480, 720]]]) {
    const v = await see(c, id);
    assert.equal(v.status, 'review'); assert.deepEqual(v.qualities, qualities); await checkStream(c, v);
  }
});

test('a job left running by a crash is picked up again, and a poisonous one is not retried for ever', async (t) => {
  const c = await s.user(), clip = await clips(t), bytes = await fs.readFile(await clip.make('a.mp4', ...picture('320x180', 30, 1), ...H264));
  const [one, two] = [await upload(c, bytes), await upload(c, bytes)];
  const left = (id, attempts) => s.db.query(`update jobs set state = 'running', attempts = $2, locked_at = now() - interval '5 minutes' where payload->>'videoId' = $1`, [id, attempts]);
  await left(one, 1); await left(two, 3);
  await runJobs(s);
  assert.equal((await c.get(`/api/videos/${one}`)).body.video.status, 'review');
  assert.equal((await c.get(`/api/videos/${two}`)).body.video.status, 'failed');
});

test('stop() ends ffmpeg at once and hands the job back; deleting a video stops its conversion', async (t) => {
  const c = await s.user(), clip = await clips(t);
  const id = await upload(c, await fs.readFile(await clip.make('long.mp4', ...picture('1280x720', 30, 40), ...H264)));
  let worker = startWorker(s);
  await until(async () => (await fs.readdir(folder(id))).some((f) => f.startsWith('work-')));
  const began = Date.now(); await worker.stop();
  assert.ok(Date.now() - began < 2000);
  assert.deepEqual(await s.db.one(`select state, attempts from jobs where payload->>'videoId' = $1`, [id]), { state: 'queued', attempts: 0 });
  assert.ok(!(await fs.readdir(folder(id))).some((f) => f.startsWith('work-')));
  worker = startWorker(s);
  try {
    await until(async () => (await fs.readdir(folder(id))).some((f) => f.startsWith('work-')));
    assert.equal((await c.delete(`/api/videos/${id}`)).status, 204);
    await until(async () => (await s.db.one(`select state from jobs where payload->>'videoId' = $1`, [id])).state === 'done');
  } finally { await worker.stop(); }
  await assert.rejects(fs.stat(folder(id)));
});

test('several workers at once never convert the same video twice', async (t) => {
  const c = await s.user('crowd', { trusted: true }), clip = await clips(t), bytes = await fs.readFile(await clip.make('a.mp4', ...picture('320x180', 30, 1), ...H264));
  const ids = [await upload(c, bytes), await upload(c, bytes), await upload(c, bytes)];
  await Promise.all([runJobs(s), runJobs(s), runJobs(s)]); await runJobs(s);
  for (const id of ids) assert.equal((await c.get(`/api/videos/${id}`)).body.video.status, 'live');
  const jobs = await s.db.many(`select kind, attempts from jobs where payload->>'videoId' = any($1)`, [ids]);
  assert.equal(jobs.length, 6); assert.ok(jobs.every((j) => j.attempts === 1));
});

test('media answers only for expected names, with ranges, caching and the same privacy as the page', async (t) => {
  const c = await s.user('streamy', { trusted: true }), clip = await clips(t), stranger = s.client(), admin = await s.admin('chief_1');
  const v = await uploadAndConvert(s, c, await clip.make('a.mp4', ...picture('640x360', 30, 2), ...tone(2), ...H264));
  const base = `/media/videos/${v.id}`, seg = `${base}/360/seg_00000.ts`;
  const whole = (await stranger.get(seg)).body, part = await stranger.get(seg, { range: 'bytes=188-375' });
  assert.equal(part.status, 206); assert.ok(part.body.equals(whole.subarray(188, 376)));
  assert.equal((await stranger.get(seg, { range: 'bytes=99999999-' })).status, 416);
  assert.equal((await stranger.get(seg)).headers.get('cache-control'), 'public, max-age=86400, s-maxage=60');
  assert.equal((await stranger.get(v.streamUrl)).headers.get('cache-control'), 'public, max-age=60');
  await fs.writeFile(path.join(folder(v.id), 'source'), 'original');
  for (const bad of ['source', '', '360', '360/', '360/seg_0.ts', '360/../source', '..%2f..%2fsecret', '360/..%2fsource', '%2e%2e/source', '720/index.m3u8', 'arena.tmp', 'master.m3u8%00.jpg', '//etc/passwd']) {
    assert.equal((await stranger.get(`${base}/${bad}`)).status, 404, bad);
  }
  assert.equal((await stranger.get('/media/videos/nope/master.m3u8')).status, 404);
  await s.db.query(`update videos set status = 'removed' where id = $1`, [v.id]);
  for (const u of [seg, v.streamUrl, v.posterUrl]) assert.equal((await stranger.get(u)).status, 404);
  assert.equal((await admin.get(seg)).headers.get('cache-control'), 'private, no-cache');
  assert.equal((await c.get(seg)).status, 200);
});

test('the Arena clip lines up with its chart to within 5 ms', async (t) => {
  const c = await s.user('beats', { trusted: true }), clip = await clips(t);
  // 120 beats a minute, a different pitch each beat, and sound that starts late inside the file.
  const song = "aevalsrc='0.8*sin(2*PI*60*t)*exp(-12*mod(t,0.5))+0.4*(random(0)-0.5)*exp(-60*mod(t+0.25,0.5))+0.15*sin(2*PI*(200+37*mod(floor(t*2),9))*t)':s=44100:d=75";
  const file = await clip.make('song.mp4', ...picture('320x180', 10, 75), '-itsoffset', '0.137', '-f', 'lavfi', '-i', song, ...H264);
  const v = await uploadAndConvert(s, c, file);
  assert.equal(v.arena, true);
  const check = async () => {
    const chart = await s.db.one('select * from charts where video_id = $1', [v.id]);
    assert.ok(chart.beats.length > 20);
    const late = chart.beats.map(([ms]) => (ms + chart.clip_start_ms - 137 + 125) % 250 - 125).sort((x, y) => x - y);
    t.diagnostic(`beats land ${late[late.length >> 1]} ms from where they are in the song (middle one)`);
    assert.ok(Math.abs(late[late.length >> 1]) < 15);
    const clipBytes = await c.get(`/media/videos/${v.id}/arena.m4a`);
    assert.equal(clipBytes.headers.get('content-type'), 'audio/mp4');
    await fs.writeFile(clip.file('arena.m4a'), clipBytes.body);
    const mono = async (...args) => { const b = await ffmpeg(...args, '-ac', '1', '-ar', '8000', '-f', 'f32le', 'pipe:1'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
    const got = await mono('-i', clip.file('arena.m4a')), whole = await mono('-i', file, '-vn', '-af', 'aresample=async=1:first_pts=0');
    assert.ok(Math.abs(got.length / 8 - chart.duration_ms) < 30, `${got.length / 8} ms against ${chart.duration_ms}`);
    const at = Math.round(chart.clip_start_ms * 8);
    let best = -Infinity, lag = 0;
    for (let d = -400; d <= 400; d++) {
      let sum = 0; for (let i = 4000; i < 84_000; i += 1) sum += got[i] * (whole[at + i + d] || 0);
      if (sum > best) { best = sum; lag = d; }
    }
    assert.ok(Math.abs(lag / 8) < 5, `the clip is ${lag / 8} ms off`);
    t.diagnostic(`offset ${lag / 8} ms, clip from ${chart.clip_start_ms} for ${chart.duration_ms} ms, version ${chart.version}`);
    return chart;
  };
  const first = await check();
  assert.equal(await rebuildChart(s, v.id), true);
  assert.equal((await check()).version, first.version + 1);
  const quiet = await uploadAndConvert(s, c, await clip.make('quiet.mp4', ...picture('320x180', 10, 2), ...tone(2), ...H264));
  assert.equal(quiet.status, 'live'); assert.equal(quiet.arena, false);
});

test('drum hits come through without added clicks', async (t) => {
  const c = await s.user('drummer', { trusted: true }), clip = await clips(t);
  const drums = "aevalsrc='0.7*(random(0)-0.5)*exp(-25*mod(t+0.25,0.5))+0.6*sin(2*PI*60*t)*exp(-10*mod(t,0.5))+0.3*(random(1)-0.5)*exp(-120*mod(t,0.125))+0.12*(gt(mod(t*330,1),0.5)-0.5)+0.12*(gt(mod(t*440,1),0.5)-0.5)':s=48000:d=20";
  const file = await clip.make('drums.mov', ...picture('320x180', 10, 20), '-f', 'lavfi', '-i', drums, '-c:v', 'libx264', '-preset', 'ultrafast', '-pix_fmt', 'yuv420p', '-c:a', 'pcm_f32le');
  const v = await uploadAndConvert(s, c, file);
  assert.equal(v.status, 'live', v.statusReason);
  const sound = async (input, filter) => { const b = await ffmpeg('-i', input, '-vn', '-af', filter, '-ac', '2', '-f', 'f32le', 'pipe:1'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
  const before = await sound(file, 'anull'), after = await sound(path.join(folder(v.id), '180', 'index.m3u8'), 'aresample=async=1:first_pts=0,atrim=start_sample=1024');
  let wrong = 0;
  for (let i = 0; i < before.length; i++) if (Math.abs(before[i] - after[i]) > 0.25) wrong++;
  t.diagnostic(`${wrong} of ${before.length} samples are far off`);
  assert.ok(wrong < 300);                                     // about 140 now, about 700 with ffmpeg's own settings
});
