import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../shared/arena/score.js';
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

const act = (id, action) => boss.post(`/api/admin/rounds/${id}/${action}`);
const nameWinners = (id) => boss.post(`/api/admin/contests/${id}/close`);
const places = async (id) => (await boss.get(`/api/admin/contests/${id}/places`)).body;
/** What an admin does when nothing is odd: clears every place that could win, then names the winners. */
async function settle(id) {
  for (const p of (await places(id)).places.slice(0, 3)) if (p.round && p.round.review !== 'cleared') assert.equal((await act(p.round.id, 'clear')).status, 200);
  assert.equal((await nameWinners(id)).status, 200);
}

test('no contest has a winner until a person says so, however long it takes', async () => {
  const [artist, ann, ben, cat, dan] = await people('art', 'ann', 'ben', 'cat', 'dan'), song = await w.song(artist), id = await w.contest(song);
  const rounds = []; for (const [who, score] of [[ann, 900], [ben, 800], [cat, 700], [dan, 600]]) rounds.push(await finished(who, song, id, score));
  assert.match((await nameWinners(id)).body.error.message, /still open/);
  w.forward(3 * 86400_000);
  assert.match((await nameWinners(id)).body.error.message, /^Check the 3 rounds at the top/);
  const { contest, board } = (await page(id)).body;
  assert.deepEqual([contest.state, contest.winners, names(board).length], ['checking', undefined, 4]);
  assert.equal((await w.client().get('/api/arena')).body.contests.find((c) => c.id === id).state, 'checking');
  assert.ok((await boss.get('/api/admin/queue')).body.contests.some((c) => c.id === id));

  await act(rounds[0], 'clear'); await act(rounds[1], 'clear');
  assert.deepEqual([(await places(id)).toCheck, (await places(id)).canName], [1, false]);
  assert.match((await nameWinners(id)).body.error.message, /^Check the round at the top/);
  await act(rounds[2], 'refuse');                                         // Dan moves up, and nobody has looked at him yet
  assert.deepEqual((await places(id)).places.map((p) => [p.rank, p.handle, p.round.review]), [[1, ann.user.handle, 'cleared'], [2, ben.user.handle, 'cleared'], [3, dan.user.handle, 'none']]);
  assert.equal((await nameWinners(id)).status, 409);
  assert.equal((await page(id)).body.contest.state, 'checking');
  await act(rounds[3], 'clear');
  assert.equal((await places(id)).canName, true);
  const said = await Promise.all([nameWinners(id), nameWinners(id)]);
  assert.deepEqual(said.map((x) => x.status).sort(), [200, 409], 'named once, even when two admins press at once');
  const done = (await page(id)).body;
  assert.deepEqual([done.contest.state, names(done.contest.winners), names(done.board)], ['closed', ...Array(2).fill([ann, ben, dan].map((x) => x.user.handle))]);
  const entry = (await log(id)).at(-1);
  assert.deepEqual([entry.action, entry.admin_id, entry.detail.winners], ['contest.close', boss.user.id, [rounds[0], rounds[1], rounds[3]]]);
  assert.ok(!(await boss.get('/api/admin/queue')).body.contests.some((c) => c.id === id));
});

test('fewer than three players, or none: as many as there are must be cleared, and a person still finishes it', async () => {
  const [artist, ann] = await people('art', 'ann'), song = await w.song(artist), one = await w.contest(song), none = await w.contest(song);
  const round = await finished(ann, song, one, 5); w.forward(2 * 3600_000);
  assert.equal((await nameWinners(one)).status, 409); await act(round, 'clear'); assert.equal((await nameWinners(one)).status, 200);
  assert.equal((await page(none)).body.contest.state, 'checking'); assert.equal((await nameWinners(none)).status, 200);
  assert.deepEqual([(await page(none)).body.contest.state, (await page(none)).body.contest.winners], ['closed', []]);
});

test('a round we set aside is among the places, off the public board, and must be decided first', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist), id = await w.contest(song);
  const good = await finished(ann, song, id, 700), odd = await finished(ben, song, id, 900, { review: 'flagged', review_reason: 'Too exact.' }), low = await finished(ben, song, id, 300);
  w.forward(2 * 3600_000); await act(good, 'clear');
  assert.deepEqual(names((await page(id)).body.board), [ann.user.handle, ben.user.handle]);
  const { places: [first], toCheck } = await places(id);
  assert.deepEqual([first.handle, first.round.id, first.round.reason, toCheck], [ben.user.handle, odd, 'Too exact.', 1]);
  await act(odd, 'refuse');
  assert.deepEqual((await places(id)).places.map((p) => p.round.id), [good, low], 'his next best round takes over, and needs a look too');
  assert.equal((await nameWinners(id)).status, 409);
  await act(low, 'clear'); assert.equal((await nameWinners(id)).status, 200);
});

test('a decision after the winners are named: they change, or the contest goes back to being checked', async () => {
  const [artist, ...four] = await people('art', 'ann', 'ben', 'cat', 'dan'), [ann, ben, cat, dan] = four, song = await w.song(artist), id = await w.contest(song), rounds = [];
  for (const [i, who] of four.entries()) rounds.push(await finished(who, song, id, 900 - i * 100));
  w.forward(2 * 3600_000); await settle(id);
  await boss.post(`/api/admin/users/${cat.user.handle}/ban`);              // third place goes, and nobody has looked at fourth
  const { contest, board } = (await page(id)).body;
  assert.deepEqual([contest.state, contest.winners, names(board)], ['checking', undefined, [ann, ben, dan].map((x) => x.user.handle)]);
  assert.equal((await log(id)).at(-1).action, 'contest.reopen');
  assert.equal((await w.round(ann, song, id)).status, 409, 'nobody can play it again');
  await settle(id);
  await act(rounds[0], 'refuse');                                         // the ones left were all cleared
  assert.deepEqual([(await page(id)).body.contest.state, names((await page(id)).body.contest.winners)], ['closed', [ben, dan].map((x) => x.user.handle)]);
  assert.equal((await log(id)).at(-1).action, 'contest.winners-changed');
  await boss.post(`/api/admin/users/${cat.user.handle}/unban`);
  assert.deepEqual([(await page(id)).body.contest.state, names((await page(id)).body.contest.winners)], ['closed', [ben, cat, dan].map((x) => x.user.handle)]);
});

test('naming the winners and refusing one of them at the same moment never leaves a refused winner', async () => {
  for (let i = 0; i < 8; i++) {
    const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist), id = await w.contest(song);
    const top = await finished(ann, song, id, 900), next = await finished(ben, song, id, 800); await act(top, 'clear'); await act(next, 'clear'); w.forward(2 * 3600_000);
    await Promise.all(i % 2 ? [nameWinners(id), act(top, 'refuse')] : [act(top, 'refuse'), nameWinners(id)]);
    assert.deepEqual(names((await page(id)).body.board), [ben.user.handle]);
  }
});

test('ending a contest early only stops the playing', async () => {
  const [artist, ann] = await people('art', 'ann'), song = await w.song(artist), id = await w.contest(song), soon = await w.contest(song, { from: 1000 });
  await finished(ann, song, id, 700); w.forward(500);
  assert.equal((await ann.post(`/api/admin/contests/${id}/end`)).status, 404, 'admins only'); assert.equal((await boss.post(`/api/admin/contests/${soon}/end`)).status, 409);
  assert.equal((await boss.post(`/api/admin/contests/${id}/end`)).body.contest.state, 'checking');
  assert.equal((await boss.post(`/api/admin/contests/${id}/end`)).status, 409);
  assert.equal((await w.round(ann, song, id)).status, 409);
  assert.deepEqual([names((await page(id)).body.board), (await log(id)).at(-1).action], [[ann.user.handle], 'contest.end']);
});

test('what an admin sees about each place, and only an admin', async () => {
  const [artist, ann, bot] = await people('art', 'ann', 'bot'), song = await w.song(artist, { durationMs: 30_000 }), id = await w.contest(song), r = rng(4);
  await play(w, ann, { videoId: song, how: person({ seed: 8, wobble: 25 }) });
  for (const seed of [1, 2]) await play(w, ann, { videoId: song, contestId: id, how: person({ seed, wobble: 25, offset: -12, miss: 0.1 }) });
  const list = Array.from({ length: 200 }, () => 60 * r() - 30), copy = () => { let i = 0; return ([t, lane]) => [Math.round(t + list[i++] + 6 * r() - 3), lane]; };
  for (let k = 0; k < 2; k++) await play(w, bot, { videoId: song, contestId: id, how: copy() });
  const seen = await places(id), of = (who) => seen.places.find((p) => p.handle === who.user.handle);
  assert.equal(seen.canName, false, 'it is still open');
  const { round, player } = of(ann);
  assert.ok(round.spread > 17 && round.spread < 33 && round.average > -22 && round.average < -2, `${round.spread} ${round.average}`);
  assert.equal(round.errors.length, (await w.db.one('select beats from charts where video_id=$1', [song])).beats.length); assert.ok(round.errors.includes(null));
  assert.deepEqual([player.here, player.rounds, player.refused], [2, 3, 0]); assert.ok(player.joinedAt);
  assert.ok(player.alike < 0.6, `${player.alike}`); assert.ok(of(bot).player.alike > 0.9, `${of(bot).player.alike}`);
  for (const who of [ann, w.client()]) assert.equal((await who.get(`/api/admin/contests/${id}/places`)).status, 404);
  assert.equal((await boss.get(`/api/admin/contests/${song}/places`)).status, 404);
  assert.ok(!/errors|review|alike|round/.test(JSON.stringify((await page(id)).body.board)), 'none of it is public');
});

test('an artist deletes their account: running contests are called off, finished ones and other people keep everything', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist);
  const done = await w.contest(song, { to: 60_000 }), over = await w.contest(song, { to: 60_000 }), open = await w.contest(song, { to: 9e6 }), soon = await w.contest(song, { from: 8e6, to: 9e6 });
  await finished(ann, song, done, 26_000); await finished(ben, song, done, 500); await finished(ben, song, over, 400);
  const waiting = await finished(ann, song, over, 300, { review: 'flagged' });
  w.forward(130_000); await settle(done);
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
  assert.equal((await page(over)).body.contest.state, 'checking'); await settle(over);
  assert.deepEqual(names((await page(over)).body.contest.winners), [ben.user.handle, ann.user.handle]);
  assert.equal((await w.client().get('/api/arena')).status, 200);
  assert.equal((await boss.get('/api/admin/contests')).status, 200);
});

test('a player deletes their account: their place stays without a name, and nobody moves up', async () => {
  const [artist, ann, ben] = await people('art', 'ann', 'ben'), song = await w.song(artist), id = await w.contest(song);
  await finished(ann, song, id, 700); const low = await finished(ben, song, id, 500);
  w.forward(2 * 3600_000); await settle(id);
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
    await finished(ann, song, done, 700); w.forward(70_000); await settle(done);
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
