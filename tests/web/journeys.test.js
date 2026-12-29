// What people come to BlazeTV to do, done in a real browser the way they would do it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runJobs } from '../../server/media/worker.js';
import { H264, clips, picture, uploadAndConvert } from '../media/fixtures.js';
import fs from 'node:fs/promises';
import { LAPTOP, button, heading, link, openSite, signUp } from './browser.js';

const BEAT = "aevalsrc='0.8*sin(2*PI*60*t)*exp(-12*mod(t,0.5))+0.15*sin(2*PI*(200+37*mod(floor(t*2),9))*t)':s=44100:d=16";

/** Plays a whole round by touch, roughly on the beat, the way a person reading the screen would. Call before the round is made. */
function player(page) {
  const notes = [];
  page.on('response', async (r) => {
    if (!/\/api\/arena\/rounds(\/[\w-]+\/beat)?$/.test(r.url()) || !r.ok()) return;
    if (r.url().endsWith('/rounds')) notes.length = 0;
    notes.push(...(await r.json()).notes);
  });
  return async () => {
    await button(page, 'Start').click();
    const music = Date.now() + 2100;                        // after 3, 2, 1
    for (let i = 0; await page.locator('.arena[data-phase=results]').count() === 0;) {
      if (i < notes.length && Date.now() >= music + notes[i][0] - 40) await page.touchscreen.tap([65, 195, 325][notes[i++][1]], 640);
      else await page.waitForTimeout(15);
    }
  };
}

test('the main journeys, on a phone and a laptop', async (t) => {
  const site = await openSite(t), { server } = site, clip = await clips(t);
  const file = await clip.make('song.mp4', ...picture('640x360', 10, 16), '-f', 'lavfi', '-i', BEAT, ...H264);
  const boss = await server.admin('boss'), mara = await server.user('mara');
  await mara.put('/api/me/tip-links', { links: [{ provider: 'kofi', url: 'https://ko-fi.com/mara' }] });
  const song = await uploadAndConvert(server, mara, file, { title: 'Low Tide' });
  await boss.post(`/api/admin/videos/${song.id}/approve`);

  await t.test('a stranger watches, plays, signs up, ranks, tips and shares', async () => {
    const page = await site.visitor();
    await page.goto('/');
    await page.getByRole('link', { name: 'Low Tide' }).first().click();
    await heading(page, 'Low Tide').waitFor();
    const counted = page.waitForResponse((r) => r.url().endsWith('/view') && r.ok(), { timeout: 20_000 });
    await page.locator('video').evaluate((v) => v.play());
    await counted;

    const playRound = player(page);
    await link(page, 'Play it as a game').click();
    await playRound();
    assert.match(await page.locator('.arena-strip').first().innerText(), /Sign up and your next round counts/);
    await button(page, 'Sign up free').click();
    await signUp(page, 'fan');
    await page.waitForURL((url) => url.pathname === `/arena/play/${song.id}`);
    await page.getByText('This round counts on the score board.').waitFor();
    await page.route('**/finish', async (r) => { const answer = await r.fetch(); await r.fulfill({ response: answer, json: { ...await answer.json(), newLooks: ['silver'] } }); });
    await playRound();
    assert.match(await page.locator('.arena-strip').first().innerText(), /Number 1 on this song/);
    await button(page, 'Use it').click();                    // new colors go on right here, and the result stays
    await page.getByText("It's on. Play again to see it.").waitFor();
    assert.equal(await page.evaluate(() => localStorage.getItem('btv-look')), 'silver');
    await button(page, 'Share my score').click();
    await page.getByText(/copied/i).waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp(`/arena/play/${song.id}`));

    await page.goto(`/v/${song.id}`);
    await button(page, 'Tip mara').click();
    await page.getByText('BlazeTV takes nothing.').waitFor();
    const [tipPage] = await Promise.all([page.waitForEvent('popup'), page.context().waitForEvent('request', (r) => r.url() === 'https://ko-fi.com/mara'), link(page, /Ko-fi/).click()]);
    await tipPage.close();
    await page.evaluate(() => window.dispatchEvent(new Event('focus')));      // a browser with no screen never says a tab came back
    await heading(page, /Welcome back/).waitFor();
    await button(page, 'Close').click();
    await button(page, 'Share').click();
    await page.getByText(/copied/i).waitFor();
    assert.match(await page.evaluate(() => navigator.clipboard.readText()), new RegExp(`/v/${song.id}$`));

    await page.evaluate(() => { navigator.clipboard.writeText = () => Promise.reject(new Error('not allowed')); });       // some apps' own browsers can do neither
    await button(page, 'Share').click();
    const box = page.getByLabel('Link to share');
    await box.waitFor();
    assert.match(await box.evaluate((el) => el.value.slice(el.selectionStart, el.selectionEnd)), new RegExp(`/v/${song.id}$`), 'the link is ready to copy');
    await button(page, 'Close').click();

    await page.setViewportSize({ width: 844, height: 390 });                       // the phone on its side
    await page.evaluate(() => { document.querySelector('.watch h1').textContent = 'A title that needs two lines'; window.scrollTo(0, 0); });
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/watch-sideways.png` });
    const tabs = await page.locator('.tabs').boundingBox();
    for (const part of [heading(page, 'A title that needs two lines'), button(page, 'Tip mara'), button(page, 'Share'), link(page, 'Play it as a game')]) {
      const at = await part.boundingBox();
      assert.ok(at.y + at.height <= tabs.y + 1, `${await part.innerText()} is in sight`);
    }

    const { total } = (await server.client().get('/api/numbers')).body;
    assert.deepEqual([total.views, total.players, total.rounds, total.tipClicks], [1, 1, 2, 1]);
    assert.deepEqual(page.faults, []);
  });

  await t.test('an artist signs up and uploads, an admin approves, then everyone can watch', async () => {
    const page = await site.visitor(), admin = await site.visitor({ device: LAPTOP, as: boss }), stranger = await site.visitor();
    await page.goto('/studio/upload');
    await signUp(page, 'pier');
    await page.waitForURL((url) => url.pathname === '/studio/upload');
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByLabel('Song title').fill('Night Bus');
    await page.getByLabel('Kind of music').selectOption({ label: 'Rock' });
    await page.getByLabel(/This is mine to share/).check();
    await button(page, 'Upload it').click();
    await heading(page, 'We have it').waitFor();
    await runJobs(server);

    await admin.goto('/admin');
    const item = admin.locator('.queue-item', { hasText: 'Night Bus' });
    await item.getByRole('button', { name: /play/i }).click();
    await admin.waitForFunction(() => document.querySelector('.queue-player video')?.currentTime > 0.5);
    await stranger.goto('/search?q=night');
    await heading(stranger, 'Nothing found').waitFor();
    await item.getByRole('button', { name: 'Put it live' }).click();
    await item.waitFor({ state: 'detached' });

    await heading(page, "You're live").waitFor();
    await stranger.reload();
    await link(stranger, 'Night Bus').first().click();
    await heading(stranger, 'Night Bus').waitFor();
    assert.deepEqual([...page.faults, ...admin.faults, ...stranger.faults], []);
  });

  await t.test('leaving in the middle of an upload asks first, and the upload can be picked up again', async () => {
    const page = await site.visitor();
    await page.goto('/studio/upload');
    await signUp(page, 'halfway');
    await page.waitForURL((url) => url.pathname === '/studio/upload');
    let letGo; const held = new Promise((resolve) => { letGo = resolve; });
    await page.route('**/api/videos/*/file*', async (route) => { await held; await route.continue().catch(() => {}); });
    await page.locator('input[type=file]').setInputFiles(file);
    await page.getByLabel('Song title').fill('Half a Song');
    await page.getByLabel('Kind of music').selectOption({ label: 'Pop' });
    await page.getByLabel(/This is mine to share/).check();
    await button(page, 'Upload it').click();
    await button(page, 'Pause').waitFor();
    await page.locator('.tabs').getByRole('link', { name: 'Arena' }).click();
    await button(page, 'Stay and finish').click();
    await page.getByRole('dialog').waitFor({ state: 'hidden' });
    assert.equal(new URL(page.url()).pathname, '/studio/upload');
    await page.locator('.tabs').getByRole('link', { name: 'You' }).click();
    await button(page, 'Leave for now').click();
    await page.waitForURL((url) => url.pathname === '/studio');
    letGo();
    await link(page, 'Carry on').click();
    await page.locator('input[type=file]').setInputFiles(file);
    await button(page, 'Upload it').or(button(page, 'Carry on uploading')).first().click();
    await heading(page, 'We have it').waitFor();
    assert.deepEqual(page.faults, []);
  });

  await t.test('someone reports a stolen video and an admin takes it down', async () => {
    const page = await site.visitor(), admin = await site.visitor({ device: LAPTOP, as: boss });
    await page.goto(`/v/${song.id}`);
    await link(page, 'Report this video').click();
    await page.getByLabel('It uses my work without permission').check();
    await page.getByLabel('Your full name').fill('Pat Example');
    await page.getByLabel('Your email').fill('pat@example.test');
    await page.getByLabel(/What work is yours/).fill('Low Tide, my song from 2023');
    await page.getByLabel(/What I say here is true/).check();
    await page.locator('form .btn').click();
    await heading(page, 'Thank you').waitFor();

    await admin.goto('/admin');
    const item = admin.locator('.queue-item', { hasText: 'Pat Example' });
    await item.getByRole('button', { name: 'Take the video down' }).click();
    await item.getByLabel(/Why\? The artist reads this/).fill('This song belongs to someone else.');
    await item.getByRole('button', { name: 'Take the video down' }).click();
    await item.waitFor({ state: 'detached' });

    await page.goto(`/v/${song.id}`);
    await heading(page, "This video isn't here").waitFor();
    assert.equal((await mara.get('/api/me/videos')).body.videos[0].status, 'removed');
  });

  await t.test('someone who forgot their password gets back in', async () => {
    const page = await site.visitor();
    await page.goto('/login');
    await link(page, /forgot/i).click();
    await page.getByRole('heading', { name: /forgot your password/i }).waitFor();       // the log-in form has an email box too
    await page.getByLabel('Email').fill('mara@example.test');
    await page.locator('form .btn').click();
    await button(page, 'Try another email').waitFor();
    const mail = site.mails.find((m) => m.to === 'mara@example.test' && /\/reset\?token=/.test(m.text));
    await page.goto(mail.text.match(/\/reset\?token=\S+/)[0]);
    await page.getByLabel('New password').fill('brand new kettle train');
    await page.locator('form .btn').click();
    await page.waitForURL((url) => url.pathname === '/login');
    await page.getByLabel('Email').fill('mara@example.test');
    await page.getByLabel('Password', { exact: true }).fill('brand new kettle train');
    await button(page, 'Log in').click();
    await page.locator('.tabs').getByRole('link', { name: 'You' }).waitFor();
    assert.deepEqual(page.faults, []);
  });
});
