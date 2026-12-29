import test from 'node:test';
import assert from 'node:assert/strict';
import { person, play, startWorld } from './world.js';

test('guests in the public numbers: only with points, and only so many from one address', async (t) => {
  const w = await startWorld({ env: { RATE_LIMITS: 'true', TRUST_PROXY: '1' } }); t.after(() => w.stop());
  const song = await w.song(await w.user('artist')), ann = await w.user('ann');
  const numbers = async () => { w.forward(61_000); return (await w.client().get('/api/numbers')).body; };
  const idle = () => null, from = (ip) => { const c = w.client(), send = c.request.bind(c); c.request = (m, u, b, h) => send(m, u, b, { ...h, 'x-forwarded-for': ip }); return c; };

  for (const client of [w.client(), w.client(), ann]) assert.equal((await play(w, client, { videoId: song, how: idle })).answer.result.score, 0);
  let n = await numbers();
  assert.deepEqual([n.week.players, n.total.players, n.total.rounds, n.days], [0, 0, 0, []], 'nobody tapped, so nobody played');

  const regular = from('9.9.9.9');
  for (let i = 0; i < 25; i++) {
    const { answer } = await play(w, i ? from('9.9.9.9') : regular, { videoId: song, how: person({ seed: i }) });
    assert.ok(answer.result.score > 0, 'the game itself works for everyone');
  }
  await play(w, regular, { videoId: song, how: person({ seed: 99 }) });     // already counted: another round, not another person
  await play(w, from('8.8.8.8'), { videoId: song, how: person({ seed: 5 }) });
  await play(w, ann, { videoId: song, how: person({ seed: 7 }) });
  n = await numbers();
  assert.deepEqual([n.week.players, n.week.signedInPlayers, n.week.guestPlayers], [22, 1, 21]);
  assert.deepEqual([n.total.players, n.total.signedInPlayers, n.total.guestPlayers, n.total.rounds], [22, 1, 21, 23]);
  assert.match(n.definitions.guestPlayers, /at most 20/);

  for (let i = 0; i < 110; i++) await play(w, from(`2001:db8:7:${i.toString(16)}::1`), { videoId: song, how: person({ seed: i }) });
  n = await numbers();
  assert.deepEqual([n.total.guestPlayers, n.total.rounds], [21 + 100, 23 + 100], 'hopping around one IPv6 block stops at five homes');
  await play(w, from('2001:db8:8::1'), { videoId: song, how: person({ seed: 1 }) });
  assert.equal((await numbers()).total.guestPlayers, 122, 'the next block is not held back');
});
