import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import net from 'node:net';
import { setTimeout as sleep } from 'node:timers/promises';
import { mailAdmins, startContestMail } from '../../server/arena/contestmail.js';
import { createMailer } from '../../server/lib/mailer.js';
import { startWorld } from './world.js';

const HOUR = 3600_000, DAY = 24 * HOUR;
let w, song, ann, ben, sent;
before(async () => {
  w = await startWorld(); song = await w.song(await w.user('star'));
  ann = await w.admin('ann'); ben = await w.admin('ben'); await w.user('fan');
  await w.admin('gone').then((c) => w.db.query('update users set banned_at = now() where id = $1', [c.user.id]));
});
after(() => w.stop());
const ctx = (mailer = { sendMail: async (m) => { sent.push(m); } }) => ({ db: w.db, config: w.config, mailer, clock: { now: () => w.time.ms } });
const look = (mailer) => mailAdmins(ctx(mailer));
/** A new contest, with every earlier one out of the way. */
async function contest(times) { await w.db.query(`update contests set status = 'cancelled'`); sent = []; return w.contest(song, times); }
const to = () => sent.map((m) => m.to).sort();
const BOTH = ['ann@example.test', 'ben@example.test'];

test('each admin gets one email when the time is up, and one more after 3 days, even with several servers', async () => {
  const id = await contest({ to: HOUR });
  await look(); assert.deepEqual(to(), [], 'it is still open');
  w.forward(HOUR);
  await Promise.all([look(), look(), look()]); await look();
  assert.deepEqual(to(), BOTH);
  assert.match(sent[0].subject, /Friday Night/); assert.match(sent[0].text, /is over/); assert.ok(sent[0].text.includes(`${w.config.publicUrl}/admin/contests/${id}`));
  w.forward(3 * DAY - 1000); await look(); assert.equal(sent.length, 2);
  w.forward(1000); await Promise.all([look(), look()]); assert.deepEqual(to(), [...BOTH, ...BOTH].sort()); assert.match(sent[3].text, /3 days/);
  w.forward(30 * DAY); await look(); assert.equal(sent.length, 4, 'and never again');
});

test('no email once the winners are named or the contest is called off', async () => {
  const id = await contest({ to: HOUR }); w.forward(HOUR); await look(); assert.equal(sent.length, 2);
  await w.admin('chief'); await look(); assert.deepEqual(to(), [...BOTH, 'chief@example.test'], 'a new admin hears about it too');
  await w.db.query(`update users set banned_at = now() where handle = 'chief'`);
  await w.db.query(`update contests set status = 'closed' where id = $1`, [id]); w.forward(4 * DAY); await look(); assert.equal(sent.length, 3);
});

test('a contest that has to be checked again is a new wait', async () => {
  const id = await contest({ to: HOUR }), rounds = [], boss = await w.admin('boss_2');
  for (let i = 0; i < 4; i++) rounds.push((await w.db.one(`insert into rounds(user_id,video_id,contest_id,seed,chart_version,status,finished_at,score,accuracy,max_combo) values ($1,$2,$3,'00',1,'finished',$4,$5,1,1) returning id`, [(await w.user(`player_${i}`)).user.id, song, id, new Date(w.time.ms), 900 - i])).id);
  w.forward(HOUR); await look(); assert.equal(sent.length, 3);
  for (const round of rounds.slice(0, 3)) await boss.post(`/api/admin/rounds/${round}/clear`);
  assert.equal((await boss.post(`/api/admin/contests/${id}/close`)).status, 200);
  w.forward(4 * DAY); await look(); assert.equal(sent.length, 3);
  await boss.post(`/api/admin/rounds/${rounds[0]}/refuse`);
  await look(); await look(); assert.equal(sent.length, 6); assert.match(sent[5].text, /is over/, 'the first email of a new wait, not the reminder');
  w.forward(3 * DAY); await look(); assert.equal(sent.length, 9);
  await w.db.query(`update users set banned_at = now() where handle = 'boss_2'`);
});

test('mail trouble: tried again an hour later when it surely was not sent, never when it may have been', async () => {
  await contest({ to: HOUR }); w.forward(HOUR);
  let tries = 0; const fails = (error) => ({ sendMail: async () => { tries++; throw Object.assign(new Error('no luck'), error); } });
  await look(createMailer({ smtpUrl: 'smtp://127.0.0.1:1', mailFrom: 'a@b.test' }));       // nobody listens there
  await look(); assert.equal(sent.length, 0, 'not again at once');
  w.forward(HOUR); await look(fails({ responseCode: 451 })); assert.equal(tries, 2);
  w.forward(HOUR); await look(); assert.deepEqual(to(), BOTH);

  await contest({ to: HOUR }); w.forward(HOUR); tries = 0;
  await look(fails({ code: 'ETIMEDOUT' })); w.forward(5 * HOUR); await look(); assert.deepEqual([tries, sent.length], [2, 0]);
  await contest({ to: HOUR }); w.forward(HOUR); tries = 0;
  for (let i = 0; i < 12; i++) { await look(fails({ responseCode: 550 })); w.forward(HOUR); }
  assert.equal(tries, 10, 'five times for each admin, then it gives up');
});

test('the clock looks at once, survives a broken database, and stops even while the mail server hangs', async () => {
  await contest({ to: HOUR }); w.forward(HOUR);
  const broken = startContestMail({ ...ctx(), db: { many: async () => { throw new Error('the database is away'); } } }); await broken.stop();
  let asked; const hanging = new Promise((ok) => { asked = ok; }), began = Date.now();
  const clock = startContestMail(ctx({ sendMail: () => { asked(); return new Promise(() => {}); } }));
  await hanging; await clock.stop(); assert.ok(Date.now() - began < 6000);
});

test('real servers: two running at once and a restart send one email each; without mail the server just runs', async (t) => {
  await contest(); await w.db.query(`update contests set starts_at = now() - interval '2 days', ends_at = now() - interval '1 hour' where status = 'scheduled'`);
  const got = [], smtp = net.createServer((socket) => {
    let data = false; socket.on('error', () => {}); socket.write('220 test\r\n');
    socket.on('data', (chunk) => {
      if (data) { if (/\r\n\.\r\n$/.test(chunk)) { data = false; socket.write('250 ok\r\n'); } return; }
      for (const line of String(chunk).split('\r\n').filter(Boolean)) { if (/^RCPT/i.test(line)) got.push(line.match(/<(.*)>/)[1]); data = /^DATA/i.test(line); socket.write(data ? '354 go\r\n' : '250 ok\r\n'); }
    });
  });
  await new Promise((ok) => smtp.listen(0, '127.0.0.1', ok)); t.after(() => smtp.close());
  const run = async (mail) => {
    const probe = net.createServer(), port = await new Promise((ok) => probe.listen(0, '127.0.0.1', () => ok(probe.address().port))); await new Promise((ok) => probe.close(ok));
    const env = { ...process.env, DATABASE_URL: w.config.databaseUrl, MEDIA_DIR: w.mediaDir, PORT: port, RUN_WORKER: 'false', SMTP_URL: mail ? `smtp://127.0.0.1:${smtp.address().port}` : '', MAIL_FROM: mail ? 'hello@blaze.test' : '' };
    const child = spawn(process.execPath, ['server/index.js'], { env, stdio: 'inherit' }), ended = new Promise((ok) => child.on('exit', ok)); t.after(() => child.kill('SIGKILL'));
    for (let i = 0; ; i++) { try { if ((await fetch(`http://127.0.0.1:${port}/healthz`)).ok) break; } catch { /* not up yet */ } assert.ok(i < 100, 'the server never answered'); await sleep(100); }
    return async () => { child.kill('SIGTERM'); assert.equal(await ended, 0); };
  };
  await (await run(false))(); assert.deepEqual(got, []);
  const stops = await Promise.all([run(true), run(true)]);
  for (let i = 0; got.length < 2 && i < 100; i++) await sleep(100);
  await Promise.all(stops.map((stop) => stop()));
  const stop = await run(true); await sleep(500); await stop();
  assert.deepEqual(got.sort(), BOTH);
});
