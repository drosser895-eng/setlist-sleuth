import test from 'node:test';
import assert from 'node:assert/strict';
import { openSite } from '../web/browser.js';
import { H264, clips, picture, tone, uploadAndConvert } from './fixtures.js';

test('a real browser on a phone-size screen plays every quality', async (t) => {
  const site = await openSite(t), clip = await clips(t);
  const artist = await site.server.user('screen_one', { trusted: true });
  const video = await uploadAndConvert(site.server, artist, await clip.make('a.mp4', ...picture('1280x720', 30, 24), ...tone(24), ...H264));

  /** Plays for two seconds: the clock and the picture must both move, with sound. */
  const watch = (page) => page.locator('.btv-player-video').evaluate(async (el) => {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d', { willReadFrequently: true });
    canvas.width = 64; canvas.height = 36;
    const look = () => { pen.drawImage(el, 0, 0, 64, 36); return pen.getImageData(0, 0, 64, 36).data; };
    if (el.currentTime > 18) el.currentTime = 1;
    await el.play();
    while (el.readyState < 3 || el.seeking) await new Promise((ok) => setTimeout(ok, 50));
    const from = el.currentTime, before = look();
    await new Promise((ok) => setTimeout(ok, 2000));
    const after = look();
    return { moved: el.currentTime - from, changed: before.reduce((n, x, i) => n + (Math.abs(x - after[i]) > 20 ? 1 : 0), 0), size: `${el.videoWidth}x${el.videoHeight}`, sound: el.webkitAudioDecodedByteCount > 0 };
  });
  const check = (seen, size) => { assert.ok(seen.moved > 1, JSON.stringify(seen)); assert.ok(seen.changed > 100, JSON.stringify(seen)); assert.ok(seen.sound); if (size) assert.equal(seen.size, size); };
  const choose = async (page, quality, size) => {
    await page.getByLabel('Picture quality').selectOption(String(quality));
    await page.waitForFunction((q) => { const v = document.querySelector('.btv-player-video'); return Math.min(v.videoWidth, v.videoHeight) === q; }, quality, { timeout: 30_000 });
    check(await watch(page), size);
  };

  await t.test('with hls.js', async () => {
    const page = await site.visitor();
    assert.equal(await page.evaluate(() => MediaSource.isTypeSupported('video/mp4; codecs="avc1.64001f,mp4a.40.2"')), true, 'this browser has H.264 and AAC');
    await page.goto(`/v/${video.id}`);
    check(await watch(page));
    await choose(page, 720, '1280x720'); await choose(page, 360, '640x360'); await choose(page, 480, '854x480');
    // In the last part of a video everything has loaded already. A new choice must still be seen, not wait for a part that never comes.
    const player = page.locator('.btv-player-video');
    await player.evaluate((v) => { v.pause(); v.currentTime = 20.5; });
    await page.waitForFunction(() => { const v = document.querySelector('.btv-player-video'); return !v.seeking && v.buffered.length && v.buffered.end(v.buffered.length - 1) > v.duration - 0.5; });
    await page.getByLabel('Picture quality').selectOption('720');
    await player.evaluate((v) => v.play());
    await page.waitForFunction(() => document.querySelector('.btv-player-video').videoHeight === 720);
    assert.deepEqual(page.faults, []);
  });
  await t.test('the quality control comes and goes with the other controls', async () => {
    const page = await site.visitor(), control = page.locator('.btv-player-quality');
    const shown = (yes) => page.waitForFunction((want) => (getComputedStyle(document.querySelector('.btv-player-quality')).opacity === '1') === want, yes);
    await page.goto(`/v/${video.id}`);
    await page.getByRole('button', { name: `Play ${video.title}` }).waitFor();
    assert.equal(await control.count(), 0, 'nothing on the picture before it plays');
    await page.getByRole('button', { name: `Play ${video.title}` }).tap();
    await shown(true); await shown(false);
    const box = await page.locator('.btv-player').boundingBox();
    await page.touchscreen.tap(box.x + 40, box.y + 60);
    await shown(true); await shown(false);
    await page.locator('.btv-player-video').evaluate((v) => v.pause());
    await shown(true); await page.waitForTimeout(3500); await shown(true);
    assert.deepEqual(page.faults, []);
  });
  await t.test('the way an iPhone does it, without hls.js', async () => {
    const page = await site.visitor();
    await page.addInitScript(() => { delete window.MediaSource; });
    const scripts = []; page.on('request', (r) => scripts.push(r.url()));
    await page.goto(`/v/${video.id}`);
    check(await watch(page));
    await choose(page, 480, '854x480');
    assert.ok(!scripts.some((u) => /hls\.light/.test(u)));
  });
  await t.test('a tap anywhere on the picture plays it, even before the player has loaded, and the big button goes away', async () => {
    const page = await site.visitor(), big = page.getByRole('button', { name: `Play ${video.title}` }), picture = page.locator('.btv-player');
    const playing = () => page.waitForFunction(() => { const v = document.querySelector('.btv-player-video'); return !v.paused && v.currentTime > 0.5; });
    let release; const held = new Promise((ok) => { release = ok; });
    await page.route(/hls\.light/, async (r) => { await held; await r.continue(); });
    await page.goto(`/v/${video.id}`);
    await big.waitFor();
    assert.equal(await page.locator('.btv-player-video').evaluate((v) => v.paused), true);
    const box = await picture.boundingBox(), button = await big.boundingBox(), circle = await big.locator('span').boundingBox();
    assert.ok(Math.abs(button.width - box.width) < 2 && Math.abs(button.height - box.height) < 2, 'the whole picture is the button');
    assert.ok(circle.width >= 80, 'and it is easy to see');
    await page.touchscreen.tap(box.x + 40, box.y + box.height * 0.75);
    await page.getByRole('status').filter({ hasText: 'Loading' }).waitFor({ state: 'attached' });
    release(); await playing();
    assert.equal(await big.count(), 0, 'gone while playing');
    await page.locator('.btv-player-video').evaluate((v) => v.pause());
    await big.tap(); await playing();
    assert.equal(await big.count(), 0);

    await page.goto(`/v/${video.id}`); await big.focus(); await page.keyboard.press('Enter'); await playing();
    assert.equal(await page.evaluate(() => document.activeElement.className), 'btv-player-video', 'the keyboard stays in the player');
    assert.deepEqual(page.faults, []);
  });
  await t.test('says so when the line drops, and Try again carries on', async () => {
    const page = await site.visitor();
    await page.route('**/media/**', (r) => r.abort());
    await page.goto(`/v/${video.id}`);
    await page.getByText('The video stopped loading.').waitFor({ timeout: 60_000 });
    await page.unroute('**/media/**');
    await page.getByRole('button', { name: 'Try again' }).click();
    check(await watch(page));
  });
});
