import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { closeEndedContests } from '../../server/arena/contests.js';
import { person, play, startWorld } from './world.js';

let w, boss, n = 0;
before(async () => { w = await startWorld(); boss = await w.admin('boss_1'); });
after(() => w.stop());
const page = async (id, client = w.client()) => client.get(`/api/arena/contests/${id}`);
const log = (id) => w.db.many('select action, admin_id, detail from audit_log where target=$1 order by id', [`contest:${id}`]);
const finished = (user, song, contest, score, fields = {}) => {
  const row = { user_id: user.user.id, video_id: song, contest_id: contest, seed: '00', chart_version: 1, status: 'finished', finished_at: new Date(w.time.ms), score, accuracy: 5000, max_combo: 3, ...fields };
  const keys = Object.keys(row);
  return w.db.one(`insert into rounds(${keys.join(',')}) values (${keys.map((_, i) => `$${i + 1}`).join(',')}) returning id`, Object.values(row)).then((r) => r.id);
};
const people = (...names) => Promise.all(names.map((name) => w.user(`${name}_${++n}`)));
const names = (rows) => rows.map((r) => r.handle);

test('a contest closes itself once its time is up, once, even with two servers', async () => {
  const [artist, ann] = await people('art', 'ann'), song = await w.song(artist), id = await w.contest(song);
  const later = await w.contest(song, { to: 9 * 3600_000 });
  await finished(ann, song, id, 700);
  await closeEndedContests(w.db, w.time.ms);
  assert.equal((await page(id)).body.contest.state, 'open');
  w.forward(3600_000 + 10_000);
  assert.deepEqual([(await page(id)).body.contest.state, (await page(id)).body.contest.final], ['closed', false]);
  w.forward(60_000);
  await Promise.all([1, 2, 3].map(() => closeEndedContests(w.db, w.time.ms)));
  const { contest, board } = (await page(id)).body;
  assert.deepEqual([contest.final, names(contest.winners), names(board), contest.players], [true, [ann.user.handle], [ann.user.handle], 1]);
  assert.deepEqual((await log(id)).map((l) => l.action), ['contest.close']);
  assert.equal((await page(later)).body.contest.state, 'open');
});

test('a round waiting for a check holds the closing; the admin sees it and can finish the job', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist), id = await w.contest(song);
  await finished(ann, song, id, 700); const odd = await finished(ben, song, id, 900, { review: 'flagged' });
  w.forward(2 * 3600_000); await closeEndedContests(w.db, w.time.ms);
  const mine = async () => (await boss.get('/api/admin/contests')).body.contests.find((c) => c.id === id);
  assert.deepEqual([(await mine()).final, (await mine()).roundsWaiting], [false, 1]);
  assert.equal((await boss.post(`/api/admin/contests/${id}/close`)).status, 409);
  await boss.post(`/api/admin/rounds/${odd}/clear`);
  assert.equal((await boss.post(`/api/admin/contests/${id}/close`)).status, 200);
  assert.deepEqual(names((await page(id)).body.board), [ben.user.handle, ann.user.handle]);
  await boss.post(`/api/admin/rounds/${odd}/refuse`);                     // found out later, before a prize is given
  assert.deepEqual(names((await page(id)).body.contest.winners), [ann.user.handle]);
  assert.equal((await log(id)).at(-1).action, 'contest.winners-changed');
  await boss.post(`/api/admin/users/${ann.user.handle}/ban`);
  assert.deepEqual((await page(id)).body.board, []);
  await boss.post(`/api/admin/users/${ann.user.handle}/unban`);
  assert.deepEqual(names((await page(id)).body.board), [ann.user.handle]);
});

test('an artist deletes their account: running contests are called off, finished ones and other people keep everything', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist);
  const done = await w.contest(song, { to: 60_000 }), over = await w.contest(song, { to: 60_000 }), open = await w.contest(song, { to: 9e6 }), soon = await w.contest(song, { from: 8e6, to: 9e6 });
  await finished(ann, song, done, 26_000); await finished(ben, song, done, 500); await finished(ben, song, over, 400);
  const waiting = await finished(ann, song, over, 300, { review: 'flagged' });
  w.forward(130_000); await closeEndedContests(w.db, w.time.ms);
  const before = (await page(done, ann)).body, round = (await w.round(ben, song, open)).body.roundId;
  assert.equal((await artist.delete('/api/me', { password: 'correct horse battery' })).status, 204);

  const after = (await page(done, ann)).body;
  assert.equal(after.contest.video, null);
  assert.deepEqual([after.contest.title, after.contest.state, after.contest.winners, after.board, after.me], ['Friday Night', 'closed', before.contest.winners, before.board, before.board[0]]);
  for (const id of [open, soon]) {
    const { contest } = (await page(id)).body;
    assert.equal(contest.state, 'cancelled'); assert.match(contest.note, /artist took this song down/);
    assert.deepEqual((await log(id)).map((l) => l.action), ['contest.cancel']);
  }
  assert.equal((await log(done)).at(-1).action, 'contest.song-gone');
  const me = (await ann.get('/api/me')).body.user;
  assert.deepEqual([me.bestScore, me.looks], [26_000, ['default', 'silver', 'gold']]);
  const stopped = await ben.post(`/api/arena/rounds/${round}/start`);
  assert.equal(stopped.status, 409); assert.match(stopped.body.error.message, /taken down/);

  // The contest that was over but still had a round to check can be settled without the song.
  assert.equal((await boss.get('/api/admin/queue')).body.rounds.find((r) => r.id === waiting).video, null);
  await boss.post(`/api/admin/rounds/${waiting}/clear`); await closeEndedContests(w.db, w.time.ms);
  assert.deepEqual(names((await page(over)).body.contest.winners), [ben.user.handle, ann.user.handle]);
  assert.equal((await w.client().get('/api/arena')).status, 200);
  assert.equal((await boss.get('/api/admin/contests')).status, 200);
});

test('a player deletes their account: their place stays without a name, and nobody moves up', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist), id = await w.contest(song);
  await finished(ann, song, id, 700); const low = await finished(ben, song, id, 500);
  w.forward(2 * 3600_000); await closeEndedContests(w.db, w.time.ms);
  await ann.delete('/api/me', { password: 'correct horse battery' });
  const rows = async () => (await page(id)).body.board.map((r) => [r.rank, r.handle, r.displayName]);
  const want = [[1, null, 'Someone who left'], [2, ben.user.handle, ben.user.handle]];
  assert.deepEqual(await rows(), want);
  const saved = JSON.stringify([await w.db.one('select results from contests where id=$1', [id]), await log(id)]);
  assert.ok(!saved.includes(ann.user.handle) && !saved.includes(ann.user.id));
  await boss.post(`/api/admin/rounds/${low}/refuse`); await boss.post(`/api/admin/rounds/${low}/clear`);
  assert.deepEqual(await rows(), want, 'working the board out again keeps their place');
});

test('an admin removes a video, or bans its artist: running contests are called off, finished pages live on', async () => {
  for (const gone of [(song) => boss.post(`/api/admin/videos/${song}/remove`), (_, artist) => boss.post(`/api/admin/users/${artist.user.handle}/ban`)]) {
    const [artist, ann] = await people('art', 'ann'), song = await w.song(artist), done = await w.contest(song, { to: 1000 }), open = await w.contest(song, { to: 9e6 });
    await finished(ann, song, done, 700); w.forward(70_000); await closeEndedContests(w.db, w.time.ms);
    assert.equal((await gone(song, artist)).status, 200);
    const [a, b] = [(await page(done)).body, (await page(open)).body];
    assert.deepEqual([a.contest.state, a.contest.video, names(a.contest.winners)], ['closed', null, [ann.user.handle]]);
    assert.deepEqual([b.contest.state, b.contest.video], ['cancelled', null]); assert.match(b.contest.note, /taken down/);
    assert.equal((await log(open))[0].admin_id, boss.user.id);
  }
});

test('finishing a round reads two short lists, not every round', async () => {
  const [artist, ann] = await people('art', 'ann'), song = await w.song(artist), busier = await w.song(artist);
  for (const [id, many] of [[song, 500], [busier, 20_000]]) await w.db.query(`insert into rounds(user_id,video_id,seed,chart_version,status,finished_at,score) select $1,$2,'00',1,'finished',now()-g*interval '1 minute',5 from generate_series(1,$3::int) g`, [artist.user.id, id, many]);
  await w.db.query('analyze rounds');
  const plan = (await w.db.many(`explain select inputs from rounds where video_id = $1 and chart_version = 1 and status = 'finished' and user_id is distinct from $2 order by finished_at desc limit 40`, [song, ann.user.id])).map((r) => r['QUERY PLAN']).join('\n');
  assert.match(plan, /rounds_latest/); assert.doesNotMatch(plan, /Seq Scan|Sort/);
  assert.ok((await play(w, ann, { videoId: song, how: person() })).answer.ranked);
});
