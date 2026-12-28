// The checker must catch a pitch that says more than we can prove.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startTestServer } from '../helpers.js';

const pitch = fileURLToPath(new URL('../../docs/pitch', import.meta.url));
const checker = fileURLToPath(new URL('../../scripts/check-pitch.js', import.meta.url));
let work;
before(() => { work = fs.mkdtempSync(path.join(os.tmpdir(), 'blaze-pitch-')); });
after(() => fs.rmSync(work, { recursive: true, force: true }));

const claimsIn = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'claims.json'), 'utf8'));
/** A report in which every test the pitch names passed. `npm run check:pitch` runs the real ones. */
const passingReport = () => [...new Set(Object.values(claimsIn(pitch)).filter((c) => c.type === 'test').map((c) => c.name))].map((n, i) => `ok ${i + 1} - ${n}`);

/** Checks a copy of the pitch after change({ add, claims, report }) has spoiled it. */
async function check(change = () => {}, args = []) {
  const dir = fs.mkdtempSync(path.join(work, 'copy-'));
  fs.cpSync(pitch, dir, { recursive: true });
  const claims = claimsIn(dir), report = passingReport();
  change({ claims, report, add: (text, claim) => { fs.appendFileSync(path.join(dir, 'one-pager.md'), `\n${text}\n`); if (claim) claims[text] = claim; } });
  fs.writeFileSync(path.join(dir, 'claims.json'), JSON.stringify(claims));
  fs.writeFileSync(path.join(dir, 'report.tap'), report.join('\n'));
  return new Promise((ok) => {
    const child = spawn(process.execPath, [checker, '--dir', dir, '--results', path.join(dir, 'report.tap'), ...args]);
    let output = '';
    for (const pipe of [child.stdout, child.stderr]) pipe.on('data', (d) => { output += d; });
    child.on('exit', (code) => ok({ code, output, dir }));
  });
}
const anyTest = () => Object.values(claimsIn(pitch)).find((c) => c.type === 'test');

test('the pitch as written passes, given that its tests pass', async () => {
  const { code, output } = await check();
  assert.equal(code, 0, output);
});

for (const [name, change, reason] of [
  ['a sentence with no proof', ({ add }) => add('Artists love it.'), /Has no proof/],
  ['a long heading with a claim in it', ({ add }) => add('## Artists everywhere love it and tell their friends'), /Has no proof/],
  ['a heading that boasts', ({ add }) => add('## Thousands of fans'), /Has no proof/],
  ['a test that does not exist', ({ add }) => add('It is fast.', { ...anyTest(), name: 'it is fast' }), /There is no test called "it is fast"/],
  ['a test file that does not exist', ({ add }) => add('It is fast.', { type: 'test', file: 'tests/nope.test.js', name: 'x' }), /does not exist/],
  ['a test that fails', ({ report }) => { report[0] = `not ${report[0]}`; }, /does not pass/],
  ['a test that is skipped', ({ report }) => { report[0] += ' # SKIP not today'; }, /does not pass/],
  ['a number typed by hand', ({ add }) => add('So far 340 artists have joined.', { type: 'number', key: 'total.artists' }), /Must show \{\{total\.artists\}\}/],
  ['a typed number next to a live one', ({ add }) => add('Artists: {{total.artists}} of 500.', { type: 'number', key: 'total.artists' }), /typed by hand/],
  ['a typed number behind an unrelated test', ({ add }) => add('We have 48,213 fans.', anyTest()), /48,213 is typed by hand/],
  ['a crowd behind an unrelated test', ({ add }) => add('Thousands of fans play it.', anyTest()), /large numbers/],
  ['a number the site does not publish', ({ add }) => add('Money earned: {{total.revenue}}.', { type: 'number', key: 'total.revenue' }), /not a field/],
  ['a plan written as a fact', ({ add }) => add('Prizes are paid every Friday.', { type: 'plan' }), /not worded as one/],
  ['a forecast in a plan', ({ add }) => add('We plan to earn $5 million in a year.', { type: 'plan' }), /not a figure the founder has chosen/],
  ['made-up fans inside a plan', ({ add }) => add('We plan to grow from our 5,000 fans.', { type: 'plan' }), /5,000 is not a figure/],
  ['a source without what it says', ({ add }) => add('Music is big.', { type: 'source', url: 'https://example.com/a', checked: '2026-12-28' }), /needs an https url/],
  ['a source that says another number', ({ add }) => add('Music is worth $9 billion.', { type: 'source', url: 'https://example.com/a', checked: '2026-12-28', says: 'worth $3 billion' }), /not in what the source says/],
  ['proof left over from a deleted sentence', ({ claims }) => { claims['Gone.'] = { type: 'plan' }; }, /not in any pitch page/],
]) {
  test(`the pitch check refuses ${name}`, async () => {
    const { code, output } = await check(change);
    assert.equal(code, 1, output);
    assert.match(output, reason);
  });
}

test('--fill puts the live numbers in, and stops once "nobody uses it yet" is untrue', async (t) => {
  const s = await startTestServer(); t.after(() => s.stop());
  const { code, output, dir } = await check(undefined, ['--fill', s.base]);
  assert.equal(code, 0, output);
  const page = fs.readFileSync(path.join(dir, 'filled/one-pager.md'), 'utf8');
  assert.match(page, /Artists with a video up: 0\n/);
  assert.doesNotMatch(page, /\{\{/);
  assert.match(page, new RegExp(`Numbers read from ${s.base} at 20`));

  const artist = await s.user(), fan = await s.user();
  const { id } = await s.db.one("insert into videos (user_id, title, status, rights_confirmed_at, size_bytes, published_at) values ($1, 'x', 'live', now(), 1, now()) returning id", [artist.user.id]);
  const visitor = await s.db.one('insert into visitors (id, user_id) values (gen_random_uuid(), $1) returning id', [fan.user.id]);
  await s.db.query('insert into views (visitor_id, video_id) values ($1, $2)', [visitor.id, id]);
  const later = await startTestServerOn(s); t.after(() => later.close());
  const now = await check(undefined, ['--fill', later.base]);
  assert.equal(now.code, 1, now.output);
  assert.match(now.output, /no longer true, because total\.views is 1/);
});

/** A second server on the same database: the first one keeps its count for a minute. */
async function startTestServerOn({ db, config }) {
  const { createApp } = await import('../../server/app.js');
  const server = await new Promise((ok) => { const l = createApp({ db, config }).listen(0, '127.0.0.1', () => ok(l)); });
  return { base: `http://127.0.0.1:${server.address().port}`, close: () => new Promise((ok) => { server.closeAllConnections(); server.close(ok); }) };
}
