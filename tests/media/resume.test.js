import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import path from 'node:path';
import { startTestServer } from '../helpers.js';
import { ApiError, setTransport } from '../../src/api.js';
import { uploadVideo } from '../../src/lib/upload.js';
import { details, randomBytes } from './fixtures.js';

const s = await startTestServer();
test.after(() => s.stop());

/** The website's own upload code against the real server, over a line we can break. */
function line(client, trouble = () => null) {
  let n = 0;
  setTransport(async (method, url, body, { signal } = {}) => {
    signal?.throwIfAborted();
    const what = trouble(method, url, ++n);
    if (what === 'lost') throw new ApiError(0, { code: 'offline', message: 'offline' });
    const r = await client.request(method, `/api${url}`, body instanceof Blob ? Buffer.from(await body.arrayBuffer()) : body);
    if (what === 'answer lost') throw new ApiError(0, { code: 'offline', message: 'offline' });
    if (r.status >= 400) throw new ApiError(r.status, r.body.error, r.body);
    return r.body;
  });
}
const saved = (id) => fs.readFile(path.join(s.mediaDir, 'videos', id, 'source'));
const { sizeBytes, filename, ...fields } = details(1);

test('sends the file whole through lost pieces and lost answers', async () => {
  const c = await s.user(), bytes = randomBytes(9_000_000), file = new File([bytes], 'a.mp4');
  line(c, (method, url, n) => (n === 3 ? 'lost' : n === 5 ? 'answer lost' : n === 8 && method === 'POST' ? 'answer lost' : null));
  const steps = [];
  const video = await uploadVideo({ file, fields, onProgress: (p) => steps.push(p) });
  assert.equal(video.status, 'processing');
  assert.ok((await saved(video.id)).equals(bytes));
  assert.deepEqual(steps[0], { id: video.id, sentBytes: 0, totalBytes: bytes.length });
  assert.equal(steps.at(-1).sentBytes, bytes.length);
  assert.ok(steps.every((p, i) => !i || p.sentBytes > steps[i - 1].sentBytes));
});

test('pause, then carry on later with the same file only', async () => {
  const c = await s.user(), bytes = randomBytes(5_000_000), file = new File([bytes], 'a.mp4'), stop = new AbortController();
  line(c);
  let id;
  await assert.rejects(uploadVideo({ file, fields, signal: stop.signal, onProgress: (p) => { id = p.id; if (p.sentBytes) stop.abort(); } }), { name: 'AbortError' });
  await assert.rejects(uploadVideo({ file: new File([randomBytes(10)], 'b.mp4'), resumeId: id }), /same one/);
  let first;
  const video = await uploadVideo({ file, resumeId: id, onProgress: (p) => { first ??= p.sentBytes; } });
  assert.ok(first > 0, 'did not start again from nothing');
  assert.equal(video.id, id); assert.ok((await saved(id)).equals(bytes));
  assert.equal((await uploadVideo({ file, resumeId: id })).status, 'processing', 'already done');
});

test('a real no is passed on at once', async () => {
  line(await s.user());
  await assert.rejects(uploadVideo({ file: new File([randomBytes(10)], 'a.mp4'), fields: { ...fields, title: '' } }), (e) => e.field === 'title');
});
