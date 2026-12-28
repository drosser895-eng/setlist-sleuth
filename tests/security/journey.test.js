// The promises in docs/pitch, tried in the order a real artist and a real fan would meet them.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { play, startWorld } from '../arena/world.js';
import { H264, clips, ffmpeg, picture, upload } from '../media/fixtures.js';
import { runJobs } from '../../server/media/worker.js';

test('from an upload to a tip', async (t) => {
  const w = await startWorld({ env: { TRANSCODE_THREADS: '2' } }); t.after(() => w.stop());
  const clip = await clips(t);
  const beat = "aevalsrc='0.8*sin(2*PI*60*t)*exp(-12*mod(t,0.5))+0.15*sin(2*PI*(200+37*mod(floor(t*2),9))*t)':s=44100:d=40";
  const file = await clip.make('song.mp4', ...picture('1280x720', 10, 40), '-f', 'lavfi', '-i', beat, ...H264);

  const artist = await w.user('pier'), boss = await w.admin('boss'), stranger = w.client(), fan = await w.user('fan');
  assert.equal((await artist.put('/api/me/tip-links', { links: [{ provider: 'kofi', url: 'https://ko-fi.com/pier' }] })).status, 200);
  const id = await upload(artist, await fs.readFile(file), { title: 'Low Tide' });
  await runJobs(w);

  await t.test("nobody can see an artist's first video until a person approves it", async () => {
    assert.equal((await artist.get(`/api/videos/${id}`)).body.video.status, 'review');
    assert.equal((await stranger.get(`/api/videos/${id}`)).status, 404);
    assert.equal((await stranger.get('/api/videos')).body.total, 0);
    assert.equal((await boss.post(`/api/admin/videos/${id}/approve`)).status, 200);
    assert.equal((await stranger.get('/api/videos')).body.videos[0].title, 'Low Tide');
  });

  await t.test('someone with no account can watch, and every smaller copy really plays', async () => {
    const { video, viewToken } = (await stranger.get(`/api/videos/${id}`)).body;
    assert.deepEqual(video.qualities, [360, 480, 720]);
    const master = (await stranger.get(video.streamUrl)).body;
    const sizes = master.match(/^\d+\/index\.m3u8$/gm);
    assert.equal(sizes.length, 3);
    for (const size of sizes) {
      const playlist = path.join(w.mediaDir, 'videos', id, size);
      assert.equal((await stranger.get(`/media/videos/${id}/${size}`)).status, 200);
      const frame = await ffmpeg('-ss', '20', '-i', playlist, '-frames:v', '1', '-f', 'rawvideo', '-pix_fmt', 'gray', 'pipe:1');
      assert.ok(frame.length > 0, `${size} has no picture`);
    }
    w.forward(9000);
    assert.equal((await stranger.post(`/api/videos/${id}/view`, { viewToken })).status, 204);
  });

  await t.test('the game is made from the song by itself, and a fan who paid nothing gets on the contest board', async () => {
    assert.equal((await stranger.get(`/api/videos/${id}`)).body.video.arena, true);
    const made = await boss.post('/api/admin/contests', { title: 'Friday Cup', videoId: id, sponsor: 'Corner Shop', endsAt: new Date(w.time.ms + 86400_000).toISOString() });
    assert.equal(made.status, 201, JSON.stringify(made.body));
    w.forward(1000);
    const contestId = made.body.contest.id;
    const { answer } = await play(w, fan, { videoId: id, contestId });
    assert.ok(answer.result.score > 0);
    const { board } = (await stranger.get(`/api/arena/contests/${contestId}`)).body;
    assert.deepEqual(board.map((r) => [r.rank, r.handle, r.score]), [[1, 'fan', answer.result.score]]);
  });

  await t.test("a tip goes straight to the artist's own page, with nothing of ours in between", async () => {
    const r = await stranger.get('/go/tip/pier/kofi');
    assert.deepEqual([r.status, r.headers.get('location')], [302, 'https://ko-fi.com/pier']);
  });

  await t.test('the public numbers count the fans once and leave out staff', async () => {
    await boss.get('/go/tip/pier/kofi');
    await play(w, boss, { videoId: id });
    w.forward(61_000);
    const { week, total } = (await stranger.get('/api/numbers')).body;
    assert.deepEqual([week.viewers, week.players, week.tipClicks], [1, 1, 1]);
    assert.deepEqual([total.artists, total.videos, total.views, total.players, total.tipClicks], [1, 1, 1, 1, 1]);
  });

  await t.test('an artist can delete a video and our copy of the file goes too', async () => {
    const folder = path.join(w.mediaDir, 'videos', id);
    assert.ok((await fs.readdir(folder)).length > 0);
    const contest = (await stranger.get('/api/arena')).body.contests[0];
    assert.equal((await boss.post(`/api/admin/contests/${contest.id}/cancel`)).status, 200);
    assert.equal((await artist.delete(`/api/videos/${id}`)).status, 204);
    assert.equal((await stranger.get(`/media/videos/${id}/master.m3u8`)).status, 404);
    await assert.rejects(fs.readdir(folder), { code: 'ENOENT' });
  });
});
