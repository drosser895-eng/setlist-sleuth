// Every page, opened on the smallest phone and on a wide laptop.
import test from 'node:test';
import assert from 'node:assert/strict';
import { liveVideo } from '../media/fixtures.js';
import { LAPTOP, SMALL_PHONE, button, heading, openSite } from './browser.js';

/** What a person would trip over: sideways scrolling, buttons too small for a thumb, fields and pictures with no name. */
const problems = () => {
  const found = [], shown = (el) => el.checkVisibility() && el.getClientRects().length > 0 && !el.closest('.sr');
  if (document.documentElement.scrollWidth > document.documentElement.clientWidth) found.push('scrolls sideways');
  if (document.querySelectorAll('h1').length !== 1) found.push(`${document.querySelectorAll('h1').length} main headings`);
  for (const el of document.querySelectorAll('button, .btn, .chip, .tabs a, input:not([type=checkbox],[type=radio],[type=file]), select, textarea')) {
    if (!shown(el)) continue;
    const { height } = el.getBoundingClientRect();
    if (height < 43.5) found.push(`${el.tagName} "${el.textContent.trim().slice(0, 30)}" is ${Math.round(height)}px high`);
  }
  for (const el of document.querySelectorAll('input, select, textarea')) if (shown(el) && !el.labels.length && !el.ariaLabel) found.push(`no label: ${el.name}`);
  for (const el of document.querySelectorAll('img:not([alt])')) found.push(`no alt: ${el.src}`);
  for (const el of document.querySelectorAll('a, button')) if (shown(el) && !el.textContent.trim() && !el.ariaLabel) found.push(`no name: ${el.outerHTML.slice(0, 80)}`);
  return found;
};

test('pages', async (t) => {
  const site = await openSite(t), { server } = site;
  const boss = await server.admin('boss'), empty = await site.visitor();

  await t.test('a brand new site says so honestly', async () => {
    await empty.goto('/');
    await heading(empty, 'The stage is empty').waitFor();
    await empty.goto('/numbers');
    await empty.getByText('Too soon to say').waitFor();
    assert.equal(await empty.locator('.numbers-table').count(), 0);
  });

  const mara = await server.user('mara_with_a_long_handle', { display_name: 'Mara and the Extraordinarily Long Band Name Orche' });
  const id = await liveVideo(server, mara, { title: 'Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft and more', description: 'x'.repeat(300) });
  await server.db.query('update videos set arena_ready = true where id = $1', [id]);
  const contest = (await boss.post('/api/admin/contests', { title: 'The Extraordinary Friday Night Showdown', videoId: id, startsAt: new Date(Date.now() - 60_000), endsAt: new Date(Date.now() + 86_400_000) })).body.contest;
  await mara.put('/api/me/tip-links', { links: [{ provider: 'kofi', url: 'https://ko-fi.com/mara' }] });
  await server.client().post('/api/reports', { target: 'video', targetId: id, reason: 'spam', detail: 'y'.repeat(200) });

  const open = ['/', '/arena', `/arena/c/${contest.id}`, '/search?q=and', '/search?q=zzz', `/v/${id}`, '/a/mara_with_a_long_handle', '/numbers', '/rules', '/report', `/report?video=${id}`, '/about', '/terms', '/privacy', '/signup', '/login', '/forgot', '/reset?token=x', '/reset', '/nope'];
  const studio = ['/studio', '/studio/upload', '/studio/tips', '/studio/profile', '/studio/looks', '/studio/account'];
  const admin = ['/admin', '/admin/contests', `/admin/contests/${contest.id}`, '/admin/users', '/admin/audit'];
  for (const [size, device] of [['the smallest phone', SMALL_PHONE], ['a laptop', LAPTOP]]) {
    await t.test(`every page fits ${size}, has its own title and names every control`, async () => {
      const wrong = [];
      for (const [as, paths] of [[undefined, open], [mara, studio], [boss, admin]]) {
        const page = await site.visitor({ device, as }), titles = new Map();
        for (const path of paths) {
          page.faults.length = 0;
          await page.goto(path, { waitUntil: 'networkidle' });
          for (const p of await page.evaluate(problems)) wrong.push(`${path}: ${p}`);
          const title = await page.title();
          if (titles.has(title) && path.split('?')[0] !== titles.get(title).split('?')[0]) wrong.push(`${path}: same title as ${titles.get(title)}: ${title}`);
          titles.set(title, path);
          // The made-up video has no files, and /nope is meant to be missing: the browser logs both as 404.
          for (const f of page.faults) if (!/status of 404/.test(f)) wrong.push(`${path}: ${f}`);
        }
        await page.context().close();
      }
      assert.deepEqual(wrong, []);
    });
  }

  await t.test('with no connection, a page says so and works again after a retry', async () => {
    const page = await site.visitor();
    await page.goto('/about');
    await page.route('**/api/videos*', (route) => route.abort());
    await page.goto('/search');
    await heading(page, /We couldn't load|No connection/).waitFor();
    await page.unroute('**/api/videos*');
    await button(page, 'Try again').click();
    await page.getByRole('link', { name: /Donaudampf/ }).first().waitFor();
  });

  await t.test('the tip sheet opens, closes and gives the focus back with only a keyboard', async () => {
    const page = await site.visitor({ device: LAPTOP });
    await page.goto(`/v/${id}`);
    const tip = button(page, /^Tip /);
    await tip.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('dialog').waitFor();
    assert.ok(await page.evaluate(() => document.activeElement.closest('dialog')));
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.ok(await tip.evaluate((el) => el === document.activeElement));
  });
});
