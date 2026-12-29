import test from 'node:test';
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { startTestServer } from '../helpers.js';
import { addRound, addVideo, addVisitor, errorOf, movableClock } from './fixtures.js';

const run = promisify(execFile);
const NOBODY = '00000000-0000-4000-8000-000000000000';

test('admin', async (t) => {
  const clock = movableClock();
  const s = await startTestServer({ clock }); t.after(() => s.stop());
  const boss = await s.admin('boss'), mia = await s.user('mia'), fan = await s.user('fan');
  const lastAudit = () => s.db.one('select action,target,detail,admin_id from audit_log order by id desc limit 1');
  const audits = async () => (await s.db.one('select count(*) as n from audit_log')).n;
  const inDays = (n) => new Date(clock.now() + n * 86400_000).toISOString();

  await t.test('everyone else gets 404, whatever they try', async () => {
    const v = await addVideo(s.db, mia, { status: 'review' });
    for (const c of [s.client(), mia]) {
      for (const at of ['queue', 'users?q=a', 'audit', 'nothing']) { const r = await c.get(`/api/admin/${at}`); assert.deepEqual([r.status, errorOf(r).code], [404, 'not_found']); }
      for (const at of [`videos/${v}/approve`, 'users/mia/ban', 'users/boss/reset-link', 'contests']) assert.equal((await c.post(`/api/admin/${at}`, { role: 'admin' })).status, 404);
    }
    assert.equal((await s.db.one('select status from videos where id=$1', [v])).status, 'review');
    assert.equal(await audits(), 0);
    await s.db.query('delete from videos where id=$1', [v]);
  });

  await t.test('the queue, and approving a first video', async () => {
    const v = await addVideo(s.db, mia, { status: 'review', published_at: null });
    await fan.post('/api/reports', { target: 'artist', targetId: 'mia', reason: 'spam', detail: 'hm' });
    const round = await addRound(s.db, { user: fan, video: v, at: new Date(), review: 'flagged', review_reason: 'Too even' });
    const q = (await boss.get('/api/admin/queue')).body;
    assert.deepEqual(q.counts, { videos: 1, reports: 1, rounds: 1 });
    assert.deepEqual([q.videos[0].id, q.videos[0].status, q.videos[0].streamUrl], [v, 'review', `/media/videos/${v}/master.m3u8`]);
    assert.deepEqual([q.reports[0].artist, q.reports[0].video, q.reports[0].reason], [{ handle: 'mia', displayName: 'mia' }, null, 'spam']);
    assert.deepEqual({ ...q.rounds[0], createdAt: 0 }, { id: round, video: { id: v, title: 'Night Drive' }, handle: 'fan', displayName: 'fan', score: 1000, accuracy: 9000, reviewReason: 'Too even', contest: null, createdAt: 0 });
    const r = await boss.post(`/api/admin/videos/${v}/approve`);
    assert.deepEqual([r.status, r.body.video.status], [200, 'live']); assert.ok(r.body.video.publishedAt);
    assert.equal((await s.db.one('select trusted from users where id=$1', [mia.user.id])).trusted, true);
    assert.deepEqual(await lastAudit(), { action: 'video.approve', target: `video:${v}`, detail: { from: 'review', reason: null }, admin_id: boss.user.id });
    assert.equal((await boss.post(`/api/admin/videos/${v}/approve`)).status, 409);
    assert.equal((await boss.post(`/api/admin/rounds/${round}/clear`)).body.review, 'cleared');
    assert.equal((await boss.post(`/api/admin/rounds/${round}/refuse`)).body.review, 'refused');
    assert.equal((await fan.get('/api/me')).body.user.bestScore, null);
    await boss.post(`/api/admin/rounds/${round}/clear`);
    assert.equal((await fan.get('/api/me')).body.user.bestScore, 1000);
  });

  await t.test('reject, remove, restore, and actions that make no sense change and record nothing', async () => {
    const v = await addVideo(s.db, mia, { status: 'review', published_at: null });
    const why = await boss.post(`/api/admin/videos/${v}/reject`, { reason: 'Please blur the phone number.' });
    assert.deepEqual([why.body.video.status, why.body.video.statusReason], ['rejected', 'Please blur the phone number.']);
    assert.deepEqual((await boss.post(`/api/admin/videos/${v}/restore`)).body.video.statusReason, null);
    assert.ok((await boss.post(`/api/admin/videos/${v}/remove`)).body.video.statusReason);
    const n = await audits();
    const unfinished = await addVideo(s.db, mia, { status: 'removed', playable_at: null });
    const deleted = await addVideo(s.db, mia, { status: 'removed', deleted_at: new Date() });
    for (const [at, status] of [[`${deleted}/restore`, 404], [`${v}/remove`, 409], [`${unfinished}/restore`, 409], [`${NOBODY}/approve`, 404], ['x/approve', 404]]) assert.equal((await boss.post(`/api/admin/videos/${at}`)).status, status);
    assert.equal((await boss.post(`/api/admin/videos/${v}/restore`, { reason: ['x'] })).status, 400);
    assert.equal(await audits(), n);
  });

  await t.test('after a removal or a rejection the next upload is checked again; an approval restores trust', async () => {
    const trusted = async () => (await s.db.one('select trusted from users where id=$1', [mia.user.id])).trusted;
    const act = async (action, status) => { const v = await addVideo(s.db, mia, { status }); assert.equal((await boss.post(`/api/admin/videos/${v}/${action}`)).status, 200); return v; };
    await act('approve', 'review'); assert.equal(await trusted(), true);
    await act('remove', 'live'); assert.equal(await trusted(), false);
    await act('approve', 'review'); assert.equal(await trusted(), true);
    const rejected = await act('reject', 'review'); assert.equal(await trusted(), false);
    await boss.post(`/api/admin/videos/${rejected}/restore`); assert.equal(await trusted(), false);
    await act('approve', 'review');
    const v = await addVideo(s.db, mia), { id } = (await fan.post('/api/reports', { target: 'video', targetId: v, reason: 'sexual' })).body;
    await boss.post(`/api/admin/reports/${id}/action`); assert.equal(await trusted(), false);
  });

  await t.test('two admins press at once: it happens once', async () => {
    const v = await addVideo(s.db, mia, { status: 'review' });
    const all = await Promise.all(['approve', 'reject', 'approve', 'reject'].map((a) => boss.post(`/api/admin/videos/${v}/${a}`)));
    assert.equal(all.filter((r) => r.status === 200).length, 1);
  });

  await t.test('someone deletes their account the moment an admin acts on it: the admin still gets a proper answer', async () => {
    const { tx } = s.db;
    for (const act of [(v) => `videos/${v}/remove`, () => 'users/gone/mark-test']) {
      const gone = await s.user('gone'), v = await addVideo(s.db, gone, { status: 'live' });
      s.db.tx = async (fn) => { s.db.tx = tx; const out = await tx(fn); await s.db.query('delete from users where id=$1', [gone.user.id]); return out; };
      const r = await boss.post(`/api/admin/${act(v)}`); s.db.tx = tx;
      assert.equal(r.status, 200, JSON.stringify(r.body));
      const again = await boss.post(`/api/admin/${act(v)}`); assert.equal(again.status, 404);
    }
  });

  await t.test('acting on a report takes the video down; dismissing leaves it', async () => {
    const v = await addVideo(s.db, mia), report = async () => (await fan.post('/api/reports', { target: 'video', targetId: v, reason: 'copyright', claimant: { name: 'Lee', email: 'l@e.xx', work: 'Song', statement: true } })).body.id;
    const status = async () => (await s.db.one('select status from videos where id=$1', [v])).status;
    const first = await report(), second = await report(), third = await report();
    assert.equal((await boss.post(`/api/admin/reports/${first}/dismiss`)).status, 200);
    assert.equal(await status(), 'live');
    assert.equal((await boss.post(`/api/admin/reports/${second}/action`)).body.status, 'actioned');
    assert.equal(await status(), 'removed');
    assert.equal((await boss.post(`/api/admin/reports/${third}/action`)).status, 200, 'already down is fine');
    assert.equal((await boss.post(`/api/admin/reports/${third}/action`)).status, 409);
    assert.equal((await boss.post(`/api/admin/reports/${NOBODY}/action`)).status, 404);
  });

  await t.test('ban: out at once, videos hidden, no way back in; unban undoes it', async () => {
    const eve = await s.user('eve'), v = await addVideo(s.db, eve);
    const link = (await boss.post('/api/admin/users/eve/reset-link')).body.url;
    assert.equal((await boss.post('/api/admin/users/EVE/ban')).status, 200);
    assert.equal((await eve.get('/api/me')).body.user, null);
    assert.equal((await s.client().get('/api/artists/eve')).status, 404);
    assert.equal((await s.client().post('/api/reports', { target: 'video', targetId: v, reason: 'spam' })).status, 404);
    const login = () => s.client().post('/api/auth/login', { email: 'eve@example.test', password: 'correct horse battery' });
    assert.equal((await login()).status, 403);
    assert.equal((await s.client().post('/api/auth/login', { email: 'eve@example.test', password: 'wrong password' })).status, 401, 'only the owner learns about the ban');
    assert.equal((await s.client().post('/api/auth/reset', { token: new URL(link).searchParams.get('token'), password: 'velvet turnip lamp' })).status, 400);
    assert.equal((await boss.post('/api/admin/users/eve/reset-link')).status, 409);
    await boss.post('/api/admin/users/eve/unban');
    assert.equal((await login()).status, 200);
    assert.equal((await s.client().get('/api/artists/eve')).status, 200);
    assert.equal((await boss.post('/api/admin/users/boss/ban')).status, 409);
    assert.equal((await boss.post('/api/admin/users/nobody/ban')).status, 404);
  });

  await t.test('reset link works once and is not written in the record', async () => {
    const { url, expiresAt } = (await boss.post('/api/admin/users/fan/reset-link')).body;
    assert.ok(new Date(expiresAt) > clock.now());
    const token = new URL(url).searchParams.get('token');
    assert.ok(!JSON.stringify(await s.db.many('select * from audit_log')).includes(token));
    assert.equal((await s.client().post('/api/auth/reset', { token, password: 'velvet turnip lamp' })).status, 204);
    assert.equal((await fan.get('/api/me')).body.user, null);
    assert.equal((await fan.post('/api/auth/login', { email: 'fan@example.test', password: 'velvet turnip lamp' })).status, 200);
  });

  await t.test('test accounts, and searching people', async () => {
    const browser = await addVisitor(s.db, fan);
    assert.equal((await boss.post('/api/admin/users/fan/mark-test')).body.user.isTest, true);
    assert.equal((await s.db.one('select is_test from visitors where id=$1', [browser])).is_test, true);
    assert.equal((await boss.post('/api/admin/users/fan/unmark-test')).body.user.isTest, false);
    const find = async (q) => (await boss.get(`/api/admin/users?q=${encodeURIComponent(q)}`)).body.users.map((u) => u.handle).sort();
    assert.deepEqual(await find('@fan'), ['fan']); assert.deepEqual(await find('MIA@EX'), ['mia']);
    for (const q of ['%', '_', '\\', "' or 1=1 --", '%a%']) assert.deepEqual(await find(q), [], q);
    assert.equal((await boss.get('/api/admin/users')).body.total, 4);
    assert.equal((await boss.get('/api/admin/users?q[]=a&q[]=b')).status, 200);
    assert.equal((await boss.get('/api/admin/users?q=a&q=b')).status, 400);
    assert.ok(!JSON.stringify((await boss.get('/api/admin/users')).body).includes('scrypt'));
  });

  await t.test('contests: made, edited, closed and cancelled', async () => {
    const video = await addVideo(s.db, mia), other = await addVideo(s.db, mia), noArena = await addVideo(s.db, mia, { allow_arena: false });
    const body = { title: 'Friday Cup', videoId: video, startsAt: inDays(1), endsAt: inDays(3) };
    const make = (over = {}) => boss.post('/api/admin/contests', { ...body, ...over });
    const made = await make({ sponsor: 'Corner Shop', status: 'closed', created_by: mia.user.id });
    assert.equal(made.status, 201);
    const c = made.body.contest;
    assert.deepEqual([c.title, c.sponsor, c.prize, c.state, c.video.id], ['Friday Cup', 'Corner Shop', null, 'upcoming', video]);
    for (const word of [/free/i, /13/, /server counts/, /Ties/, /Who runs it/]) assert.match(c.rules, word);
    const prize = await make({ prize: '$100' });
    assert.deepEqual([prize.status, errorOf(prize).field], [400, 'prize']); assert.match(errorOf(prize).message, /lawyer/);
    for (const over of [{ title: '' }, { title: undefined }, { title: ['x'] }, { videoId: 'x' }, { videoId: undefined }, { videoId: noArena }, { videoId: NOBODY }, { endsAt: undefined }, { endsAt: 'soon' }, { endsAt: 5 }, { endsAt: '2026-99-99' }, { endsAt: inDays(1) }, { startsAt: inDays(-3), endsAt: inDays(-1) }, { endsAt: inDays(200) }]) {
      assert.equal((await make(over)).status, 400, JSON.stringify(over));
    }
    const edit = (over) => boss.patch(`/api/admin/contests/${c.id}`, over);
    assert.equal((await edit({ title: 'Saturday Cup', videoId: other })).body.contest.video.id, other);
    assert.equal((await edit({ prize: 'A car' })).status, 400);
    assert.equal((await edit({})).status, 400);
    assert.equal((await boss.post(`/api/admin/contests/${c.id}/close`)).status, 409, 'not started yet');
    clock.forward(1.5 * 86400_000);
    assert.equal((await edit({ videoId: video })).status, 409);
    assert.equal((await edit({ endsAt: inDays(4) })).status, 200);
    const round = await addRound(s.db, { user: fan, video: other, contest_id: c.id, at: new Date(clock.now()), review: 'flagged' });
    assert.match(errorOf(await boss.post(`/api/admin/contests/${c.id}/close`)).message, /still open/);
    assert.equal((await boss.post(`/api/admin/contests/${c.id}/end`)).body.contest.state, 'checking');
    assert.match(errorOf(await boss.post(`/api/admin/contests/${c.id}/close`)).message, /Check the round/);
    await boss.post(`/api/admin/rounds/${round}/clear`);
    assert.equal((await boss.post(`/api/admin/contests/${c.id}/close`)).body.contest.state, 'closed');
    for (const again of [boss.post(`/api/admin/contests/${c.id}/cancel`), edit({ title: 'Late change' })]) assert.equal((await again).status, 409);
    const over = (await make({ startsAt: inDays(0), endsAt: inDays(1) })).body.contest.id;
    clock.forward(1.1 * 86400_000);
    assert.equal((await boss.patch(`/api/admin/contests/${over}`, { endsAt: inDays(5) })).status, 409, 'a finished contest cannot be reopened');
    assert.equal((await boss.get('/api/admin/contests')).body.contests.find((x) => x.id === over).state, 'checking', 'nothing is final until an admin says so');
    assert.equal((await boss.post(`/api/admin/contests/${over}/close`)).body.contest.state, 'closed');
    const second = (await make({ startsAt: inDays(1), endsAt: inDays(2) })).body.contest.id;
    assert.equal((await boss.post(`/api/admin/contests/${second}/cancel`)).body.contest.state, 'cancelled');
  });

  await t.test('the record can be read and never changed', async () => {
    const { entries, total } = (await boss.get('/api/admin/audit?limit=2')).body;
    assert.deepEqual([entries.length, entries[0].action, entries[0].admin], [2, 'contest.cancel', 'boss']);
    assert.ok(total > 10);
    await assert.rejects(s.db.query('delete from audit_log'), /append only/);
    await assert.rejects(s.db.query("update audit_log set action='x'"), /append only/);
  });

  await t.test('npm run make-admin', async () => {
    const env = { ...process.env, DATABASE_URL: s.config.databaseUrl };
    const { stdout } = await run(process.execPath, ['scripts/make-admin.js', '@Mia'], { env });
    assert.match(stdout, /@mia is now an admin/);
    assert.equal((await mia.get('/api/admin/queue')).status, 200);
    await assert.rejects(run(process.execPath, ['scripts/make-admin.js', 'nobody@example.test'], { env }), /No open account/);
    await assert.rejects(run(process.execPath, ['scripts/make-admin.js'], { env }), /Usage/);
  });
});

test('with prizes approved, a contest can have one', async (t) => {
  const s = await startTestServer({ env: { ARENA_PRIZES_APPROVED: 'true' } }); t.after(() => s.stop());
  const boss = await s.admin('boss'), video = await addVideo(s.db, await s.user('mia'));
  const r = await boss.post('/api/admin/contests', { title: 'Cup', videoId: video, prize: '$100 from Corner Shop', endsAt: new Date(Date.now() + 86400_000).toISOString() });
  assert.equal(r.body.contest.prize, '$100 from Corner Shop');
});
