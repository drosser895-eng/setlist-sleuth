import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';
import { addVideo, movableClock } from './fixtures.js';
import { countCaps } from '../../server/lib/countcaps.js';

const HOUR = 3_600_000;

test('what one connection adds to the public numbers', () => {
  const clock = movableClock(), caps = countCaps({ clock, config: { rateLimits: true } }, [{ max: 4 }, { max: 2, each: true }]);
  /** How many of these tries count. */
  const counted = (n, ip, item = () => 'a') => Array.from({ length: n }, (_, i) => caps.take({ ip: ip(i) }, item(i))).filter(Boolean).length;
  assert.equal(counted(9, () => '10.0.0.1'), 2, 'one item');
  assert.equal(counted(9, () => '10.0.0.1', (i) => `b${i}`), 2, 'all items together');
  assert.equal(counted(9, () => '2001:db8:1:1::5'), 2, 'an IPv6 home is one /64');
  assert.equal(counted(100, (i) => `2001:db8:1:${(i + 16).toString(16)}::1`), 8, 'hopping inside one /48: five homes and no more');
  assert.equal(counted(100, (i) => `2001:db8:1:${(i + 16).toString(16)}::1`, (i) => `c${i}`), 10, 'and five homes over all items');
  assert.equal(counted(3, (i) => `2001:db8:${i + 2}::1`), 3, 'other blocks are not held back');
  assert.equal(counted(100, (i) => `10.1.0.${i}`), 100, 'nor neighbours on IPv4');
  // Someone who hits their own limit does not use up the room of the others in the block.
  assert.equal(counted(500, () => '2001:db8:99:1::1'), 2);
  assert.equal(counted(8, (i) => `2001:db8:99:${i + 2}::1`), 8);
  for (let i = 0; i < 50; i++) caps.take({ ip: '10.2.0.1' }, 'a')();
  assert.equal(counted(9, () => '10.2.0.1'), 2, 'a place given back can be used again');
  clock.forward(24 * HOUR);
  assert.equal(counted(9, () => '10.0.0.1'), 2, 'a new day');
});

test('tip clicks: one address cannot stuff the count, but a full cafe still counts', async (t) => {
  const clock = movableClock(Date.UTC(2027, 0, 5, 1)), s = await startTestServer({ env: { RATE_LIMITS: 'true', TRUST_PROXY: '1' }, clock }); t.after(() => s.stop());
  const artists = ['mia', 'bob', 'cyd', 'dee', 'eli', 'fay', 'gus'];
  for (const [i, handle] of artists.entries()) {
    const c = s.client();
    c.user = (await c.post('/api/auth/signup', { email: `${handle}@example.test`, password: 'correct horse battery', handle, over13: true }, { 'x-forwarded-for': `10.9.0.${i}` })).body.user;
    await addVideo(s.db, c);
    assert.equal((await c.put('/api/me/tip-links', { links: [{ provider: 'kofi', url: `ko-fi.com/${handle}` }] })).status, 200);
  }
  const clicks = async () => (await s.db.one('select count(*) as n from tip_clicks')).n;
  const click = async (c, handle, ip) => assert.equal((await c.get(`/go/tip/${handle}/kofi`, { 'x-forwarded-for': ip })).headers.get('location'), `https://ko-fi.com/${handle}`, 'the link always works');
  const crowd = async (n, handle, ip) => { for (let i = 0; i < n; i++) await click(s.client(), handle, typeof ip === 'string' ? ip : ip(i)); };

  const regular = s.client();
  for (let i = 0; i < 30; i++) await click(regular, 'mia', '10.0.0.1');
  assert.equal(await clicks(), 1);
  await crowd(12, 'mia', '10.0.0.1');
  assert.equal(await clicks(), 13, 'one person clicking again takes nobody else\'s place');
  for (let hour = 0; hour < 3; hour++) { await crowd(30, 'mia', '10.0.0.1'); clock.forward(HOUR); }
  assert.equal(await clicks(), 20, 'at most 20 a day for one artist');
  for (const handle of artists.slice(1)) await crowd(25, handle, '10.0.0.1');
  assert.equal(await clicks(), 100, 'and 100 a day over all artists');
  await crowd(130, 'mia', (i) => `2001:db8:7:${i.toString(16)}::1`);
  assert.equal(await clicks(), 200, 'hopping inside one /48 stops at 100 for one artist');
  await crowd(1, 'mia', '2001:db8:8::1');
  assert.equal(await clicks(), 201);
});
