import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { startTestServer, Client } from '../helpers.js';
import { addVideo, addVisitor, errorOf, movableClock } from './fixtures.js';

const PASSWORD = 'correct horse battery';
const person = (over = {}) => ({ email: 'mia@example.test', password: PASSWORD, handle: 'mia', over13: true, ...over });

test('accounts', async (t) => {
  const clock = movableClock();
  const mails = [];
  const s = await startTestServer({ clock, mailer: { sendMail: async (m) => { mails.push(m); } }, env: { CONTACT_EMAIL: 'hi@example.test' } });
  t.after(() => s.stop());
  const signup = (over) => s.client().post('/api/auth/signup', person(over));

  await t.test('sign up signs you in, and ignores fields people may not set', async () => {
    const c = s.client();
    const r = await c.post('/api/auth/signup', person({ handle: '@Mia', role: 'admin', is_test: true, isTest: true, trusted: true, is_artist: true, id: '00000000-0000-0000-0000-000000000000' }));
    assert.equal(r.status, 201);
    assert.deepEqual({ ...r.body.user, id: 0 }, { id: 0, email: 'mia@example.test', handle: 'mia', displayName: 'mia', bio: '', role: 'member', isArtist: false, tipLinks: [], bestScore: null, looks: ['default'] });
    const row = await s.db.one('select * from users where handle=$1', ['mia']);
    assert.deepEqual([row.role, row.is_test, row.trusted, row.is_artist], ['member', false, false, false]);
    assert.ok(!JSON.stringify(r.body).includes('scrypt'));
    assert.equal((await c.get('/api/me')).body.user.handle, 'mia');
    assert.match(r.headers.getSetCookie().join(), /btv_session=[^;]+;.*HttpOnly;.*SameSite=Lax/i);
    assert.equal((await s.client().get('/api/me')).body.user, null);
  });

  await t.test('refuses bad sign-ups and says which field', async () => {
    const bad = [
      [{ email: 'MIA@example.test', handle: 'mia2' }, 409, 'email'], [{ email: 'b@example.test', handle: 'MIA' }, 409, 'handle'],
      ...[undefined, null, 5, {}, ['a@b.co'], 'x', 'a@b', 'a b@c.co', 'a@b.co\nBcc: x@y.zz', `${'a'.repeat(250)}@b.co`].map((email) => [{ email }, 400, 'email']),
      ...['ab', 'a'.repeat(25), 'has space', 'ünïcode', 'admin', 'API', 'media', 'support', 'BlazeTV', 'real_blazetv', '__proto__', 'constructor', '___', {}, ['abc'], null, 123].map((handle) => [{ handle }, 400, 'handle']),
      ...['short', 'password123', 'Password1234!', 'P@ssw0rd123', '1234567890', '1111111111', 'qwertyuiop', 'abababababab', 'a'.repeat(201), 'zedz@example.test', 'my name is zed_99', undefined, null, 1234567890, ['correct horse battery'], {}]
        .map((password) => [{ password, email: 'zedz@example.test', handle: 'zed_99' }, 400, 'password']),
      ...[undefined, false, 'true', 1, null].map((over13) => [{ over13 }, 400, 'over13']),
      ...[{}, ['x'], 5, 'x'.repeat(51), 'Blaze TV team', '\u200b\u200b'].map((displayName) => [{ displayName }, 400, 'displayName']),
    ];
    for (const [over, status, field] of bad) {
      const r = await signup({ email: 'new@example.test', handle: 'newbie', ...over });
      assert.deepEqual([r.status, errorOf(r).field], [status, field], JSON.stringify(over).slice(0, 80) + JSON.stringify(r.body));
    }
    assert.equal((await s.db.one('select count(*) as n from users')).n, 1);
  });

  await t.test('two people racing for one handle: one wins, nobody gets a server error', async () => {
    const all = await Promise.all(Array.from({ length: 5 }, (_, i) => signup({ email: `race${i}@example.test`, handle: 'racer' })));
    assert.deepEqual(all.map((r) => r.status).sort(), [201, 409, 409, 409, 409]);
  });

  await t.test('odd JSON never breaks the server', async () => {
    for (const [body, type] of [['[]', 'application/json'], ['"x"', 'application/json'], ['{bad', 'application/json'], ['null', 'application/json'], ['x=1', 'application/x-www-form-urlencoded'], ['{"__proto__":{"role":"admin"},"constructor":1}', 'application/json'], ['{"a":'.repeat(5000) + '1' + '}'.repeat(5000), 'application/json'], [JSON.stringify({ email: 'x'.repeat(70_000) }), 'application/json']]) {
      for (const url of ['/api/auth/signup', '/api/auth/login', '/api/auth/reset', '/api/auth/reset-request', '/api/reports', '/api/shares']) {
        const r = await fetch(s.base + url, { method: 'POST', headers: { 'content-type': type }, body });
        assert.ok(r.status >= 400 && r.status < 500, `${url} ${body.slice(0, 20)} gave ${r.status}`);
        assert.ok((await r.json()).error.message);
      }
    }
    assert.equal({}.role, undefined);
  });

  await t.test('log in: same words for a wrong email and a wrong password; a new session every time', async () => {
    const wrongPassword = await s.client().post('/api/auth/login', { email: 'mia@example.test', password: 'not the password' });
    const wrongEmail = await s.client().post('/api/auth/login', { email: 'nobody@example.test', password: 'not the password' });
    assert.equal(wrongPassword.status, 401);
    assert.deepEqual([wrongEmail.status, wrongEmail.body], [wrongPassword.status, wrongPassword.body]);
    for (const body of [{ email: ['mia@example.test'], password: PASSWORD }, { email: 'mia@example.test', password: { length: 20 } }, { email: { $ne: null }, password: PASSWORD }]) {
      assert.equal((await s.client().post('/api/auth/login', body)).status, 400);
    }
    const c = s.client();
    c.cookies.set('btv_session', 'chosen-by-an-attacker');
    assert.equal((await c.post('/api/auth/login', { email: ' MIA@example.test ', password: PASSWORD })).status, 200);
    const first = c.cookies.get('btv_session');
    assert.notEqual(first, 'chosen-by-an-attacker');
    await c.post('/api/auth/login', { email: 'mia@example.test', password: PASSWORD });
    const old = s.client(); old.cookies.set('btv_session', first);
    assert.equal((await old.get('/api/me')).body.user, null, 'signing in again ends the session it replaces');
    assert.equal(await s.db.one('select 1 from sessions where token_hash=$1', [c.cookies.get('btv_session')]), null, 'the cookie itself is not stored');
  });

  await t.test('a wrong email takes as long as a wrong password', async () => {
    const time = async (email) => {
      const took = [];
      for (let i = 0; i < 9; i++) { const at = performance.now(); await s.client().post('/api/auth/login', { email, password: 'not the password' }); took.push(performance.now() - at); }
      return took.sort((a, b) => a - b)[4];
    };
    const known = await time('mia@example.test'), unknown = await time('nobody@example.test');
    assert.ok(unknown > known * 0.5 && unknown < known * 2, `known ${known} ms, unknown ${unknown} ms`);
  });

  await t.test('log out ends the session on the server too', async () => {
    const c = await s.user('leaver'); const cookie = c.cookies.get('btv_session');
    assert.equal((await c.post('/api/auth/logout')).status, 204);
    c.cookies.set('btv_session', cookie);
    assert.equal((await c.get('/api/me')).body.user, null);
  });

  await t.test('sessions run out after 30 days', async () => {
    const c = await s.user('sleeper');
    clock.forward(29 * 86400_000); assert.ok((await c.get('/api/me')).body.user);
    clock.forward(2 * 86400_000); assert.equal((await c.get('/api/me')).body.user, null);
  });

  await t.test('edit your profile, and only the parts that are yours', async () => {
    const c = await s.user('editor');
    const r = await c.patch('/api/me', { displayName: '  Ed\u202e  the   Editor ', bio: 'Line one\r\nline two', role: 'admin', handle: 'other', email: 'x@y.zz', is_test: true, trusted: true });
    assert.equal(r.status, 200);
    assert.deepEqual([r.body.user.displayName, r.body.user.bio, r.body.user.role, r.body.user.handle, r.body.user.email], ['Ed the Editor', 'Line one\nline two', 'member', 'editor', 'editor@example.test']);
    for (const body of [{ displayName: '' }, { displayName: null }, { bio: ['x'] }, { bio: 'x'.repeat(501) }, { displayName: { a: 1 } }]) assert.equal((await c.patch('/api/me', body)).status, 400);
    assert.equal((await s.client().patch('/api/me', { displayName: 'x' })).status, 401);
  });

  await t.test('change password: needs the current one, signs out other devices, keeps this one', async () => {
    const c = await s.user('changer'), other = s.client();
    await other.post('/api/auth/login', { email: 'changer@example.test', password: PASSWORD });
    assert.equal(errorOf(await c.post('/api/me/password', { current: 'wrong one here', next: 'purple monkey dishes' })).field, 'current');
    assert.equal(errorOf(await c.post('/api/me/password', { current: PASSWORD, next: 'changer is my name' })).field, 'next');
    assert.equal((await c.post('/api/me/password', { current: PASSWORD, next: 'purple monkey dishes' })).status, 204);
    assert.ok((await c.get('/api/me')).body.user);
    assert.equal((await other.get('/api/me')).body.user, null);
    assert.equal((await s.client().post('/api/auth/login', { email: 'changer@example.test', password: PASSWORD })).status, 401);
  });

  const askReset = async (email) => {
    const before = mails.length, r = await s.client().post('/api/auth/reset-request', { email });
    for (let i = 0; i < 40 && mails.length === before; i++) await new Promise((ok) => setTimeout(ok, 10));
    return { r, mail: mails[before] };
  };
  const tokenIn = (mail) => new URL(mail.text.match(/http\S+/)[0]).searchParams.get('token');

  await t.test('reset by email: works once, ends every session, and never says who has an account', async () => {
    const c = await s.user('forgetful');
    const known = await askReset('Forgetful@example.test'), unknown = await askReset('nobody@example.test');
    assert.deepEqual([known.r.status, known.r.body], [202, unknown.r.body]);
    assert.equal(unknown.mail, undefined);
    assert.equal(known.mail.to, 'forgetful@example.test');
    const token = tokenIn(known.mail), second = tokenIn((await askReset('forgetful@example.test')).mail);
    assert.equal(await s.db.one('select 1 from password_resets where token_hash=$1', [token]), null, 'only the hash is stored');
    assert.equal(errorOf(await s.client().post('/api/auth/reset', { token, password: 'password123' })).field, 'password');
    const all = await Promise.all([1, 2, 3].map((n) => s.client().post('/api/auth/reset', { token, password: `velvet turnip ${n}${n}${n}` })));
    assert.deepEqual(all.map((r) => r.status).sort(), [204, 400, 400], 'single use, even at the same moment');
    assert.equal((await s.client().post('/api/auth/reset', { token: second, password: 'velvet turnip lamp' })).status, 400, 'other links stop working');
    assert.equal((await c.get('/api/me')).body.user, null);
    for (const bad of [undefined, '', {}, [token], 'x']) assert.equal((await s.client().post('/api/auth/reset', { token: bad, password: 'velvet turnip lamp' })).status, 400);
  });

  await t.test('a reset link dies after an hour', async () => {
    await s.user('slowpoke');
    const token = tokenIn((await askReset('slowpoke@example.test')).mail);
    clock.forward(61 * 60_000);
    assert.equal((await s.client().post('/api/auth/reset', { token, password: 'velvet turnip lamp' })).status, 400);
  });

  await t.test('delete account: needs the password, takes videos, files and contests with it, leaves other people alone', async () => {
    const c = await s.user('goner'), fan = await s.user('stays');
    const id = await addVideo(s.db, c), kept = await addVideo(s.db, fan);
    for (const v of [id, kept]) { const dir = path.join(s.mediaDir, 'videos', v); await fs.mkdir(dir, { recursive: true }); await fs.writeFile(path.join(dir, 'master.m3u8'), 'x'); }
    await s.db.query(`insert into contests(title,video_id,rules,starts_at,ends_at) values ('Cup',$1,'r',now(),now()+interval '1 day')`, [id]);
    await addVisitor(s.db, c);
    assert.equal((await c.delete('/api/me', { password: 'wrong password' })).status, 400);
    assert.equal((await c.delete('/api/me')).status, 400);
    assert.equal((await s.client().delete('/api/me', { password: PASSWORD })).status, 401);
    assert.equal((await c.delete('/api/me', { password: PASSWORD })).status, 204);
    assert.equal((await c.get('/api/me')).body.user, null);
    assert.deepEqual(await s.db.many('select id from videos'), [{ id: kept }]);
    assert.deepEqual(await fs.readdir(path.join(s.mediaDir, 'videos')), [kept]);
    assert.equal((await s.client().post('/api/auth/login', { email: 'goner@example.test', password: PASSWORD })).status, 401);
  });

  await t.test('another website cannot use your cookies', async () => {
    const c = await s.user('target');
    for (const h of [{ origin: 'https://evil.example' }, { origin: 'null' }, { 'sec-fetch-site': 'cross-site' }]) assert.equal((await c.patch('/api/me', { bio: 'hacked' }, h)).status, 403);
    assert.equal((await c.get('/api/me')).body.user.bio, '');
  });

  await t.test('site facts for the web app', async () => {
    assert.deepEqual((await s.client().get('/api/site')).body, { mail: true, contactEmail: 'hi@example.test', prizes: false, maxUploadBytes: 500 * 1024 * 1024, maxVideoMinutes: 15 });
  });
});

test('limits', async (t) => {
  const clock = movableClock();
  const s = await startTestServer({ clock, env: { RATE_LIMITS: 'true', TRUST_PROXY: '1' } });
  t.after(() => s.stop());
  const from = (ip, c = new Client(s.base)) => ({ login: (email, password) => c.post('/api/auth/login', { email, password }, { 'x-forwarded-for': ip }) });
  await s.user('owner'); await s.user('fan');

  await t.test('guessing from one address is stopped, and only for that address', async () => {
    for (let i = 0; i < 10; i++) assert.equal((await from('9.9.9.9').login('owner@example.test', 'wrong password')).status, 401);
    const blocked = await from('9.9.9.9').login('owner@example.test', PASSWORD);
    assert.equal(blocked.status, 429); assert.ok(Number(blocked.headers.get('retry-after')) > 0);
    assert.equal((await from('8.8.8.8').login('owner@example.test', PASSWORD)).status, 200);
    assert.equal((await from('9.9.9.9').login('fan@example.test', PASSWORD)).status, 200);
  });

  await t.test('one IPv6 home counts as one address', async () => {
    const all = [];
    for (let i = 0; i < 11; i++) all.push((await from(`2001:db8:1:2::${i + 1}`).login('nobody@example.test', 'wrong password')).status);
    assert.equal(all.at(-1), 429);
  });

  await t.test('a crowd of strangers cannot lock the owner out', async () => {
    const home = s.client();
    assert.equal((await from('7.7.7.7', home).login('owner@example.test', PASSWORD)).status, 200);
    await Promise.all(Array.from({ length: 40 }, (_, i) => from(`10.0.${i}.1`).login('owner@example.test', 'wrong password')));
    assert.equal((await from('6.6.6.6').login('owner@example.test', PASSWORD)).status, 429, 'a browser we have never seen waits a minute');
    assert.equal((await from('7.7.7.7', home).login('owner@example.test', PASSWORD)).status, 200, 'their own browser gets straight in');
    clock.forward(61_000);
    assert.equal((await from('6.6.6.6').login('owner@example.test', PASSWORD)).status, 200);
  });

  await t.test('sign-ups, reset requests, reports and shares are limited', async () => {
    const h = { 'x-forwarded-for': '5.5.5.5' };
    for (const [url, body] of [['/api/auth/signup', {}], ['/api/auth/reset-request', { email: 'a@b.co' }], ['/api/reports', {}], ['/api/shares', {}]]) {
      let status, tries = 0;
      do { status = (await s.client().post(url, body, h)).status; tries++; } while (status !== 429 && tries < 100);
      assert.equal(status, 429, url);
      assert.notEqual((await s.client().post(url, body, { 'x-forwarded-for': '5.5.5.6' })).status, 429);
    }
  });
});
