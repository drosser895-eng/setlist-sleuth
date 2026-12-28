import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';

test('the server starts on an empty database and answers', async (t) => {
  const s = await startTestServer(); t.after(() => s.stop());
  assert.deepEqual((await s.client().get('/healthz')).body, { ok: true });
  const missing = await s.client().get('/api/nothing-here');
  assert.equal(missing.status, 404);
  assert.equal(missing.body.error.code, 'not_found');
});
