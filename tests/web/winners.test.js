import test from 'node:test';
import assert from 'node:assert/strict';
import { rng } from '../../shared/arena/score.js';
import { button, heading, LAPTOP, openSite, PHONE } from './browser.js';

const HOUR = 3600_000;

test('a contest is over: an admin checks the top places on one screen and names the winners', async (t) => {
  const site = await openSite(t), { db } = site.server, r = rng(3), gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const mara = await site.server.user('mara', { display_name: 'Mara Quill' }), boss = await site.server.admin('boss_1');
  const { id: video } = await db.one(`insert into videos(user_id,title,status,rights_confirmed_at,size_bytes,duration_ms,arena_ready,published_at,playable_at) values ($1,'Night Drive','live',now(),1000,90000,true,now(),now()) returning id`, [mara.user.id]);
  const { id } = await db.one(`insert into contests(title,video_id,rules,starts_at,ends_at) values ('Friday Night Showdown',$1,'Be kind.',$2,$3) returning id`, [video, new Date(Date.now() - 48 * HOUR), new Date(Date.now() - HOUR)]);
  const like = (spread) => (_, i) => (r() < 0.05 ? null : Math.round(gauss() * spread + i / 12));
  for (const [name, score, errors, review, reason] of [['Robo Rick', 61_200, Array.from({ length: 90 }, (_, i) => Math.round(18 * Math.sin(i / 5))), 'flagged', 'The hits follow a steady wave.'],
    ['June Park', 58_450, Array.from({ length: 90 }, like(17)), 'none'], ['Theo', 51_900, Array.from({ length: 90 }, like(24)), 'none'], ['Ada Lind', 47_310, Array.from({ length: 90 }, like(31)), 'none'], ['Sam', 40_000, null, 'none']]) {
    const user = await site.server.user(name.toLowerCase().replace(' ', '_'), { display_name: name });
    await db.query(`insert into rounds(user_id,video_id,contest_id,seed,chart_version,status,finished_at,score,accuracy,max_combo,review,review_reason,errors,steadiness) values ($1,$2,$3,'00',1,'finished',$4,$5,8712,44,$6,$7,$8,$9)`,
      [user.user.id, video, id, new Date(Date.now() - 5 * HOUR), score, review, reason ?? null, JSON.stringify(errors), reason ? 16 : -2]);
  }
  const fan = await site.visitor(), admin = await site.visitor({ device: LAPTOP, as: boss });

  await fan.goto(`/arena/c/${id}`);
  await fan.getByText('Being checked.').waitFor();
  await fan.getByText('Provisional: we check the top scores before we name a winner.').waitFor();
  assert.equal(await fan.getByText('Robo Rick').count(), 0);

  await admin.goto('/admin');
  await admin.getByRole('link', { name: 'Check the top places' }).click();
  await heading(admin, '1. Robo Rick').waitFor();
  assert.equal(await admin.locator('.places > li').count(), 5); assert.equal(await admin.locator('.timing').count(), 4);
  assert.ok(await button(admin, 'Name the winners').isDisabled());
  const place = (name) => admin.locator('.places > li', { hasText: name });
  await place('Robo Rick').getByRole('button', { name: 'Refuse' }).click();
  await place('Robo Rick').getByLabel('Why? Only admins see this.').fill('A perfect wave.');
  if (process.env.SHOTS) await admin.screenshot({ path: `${process.env.SHOTS}/places-laptop.png`, fullPage: true });
  await place('Robo Rick').getByRole('button', { name: 'Refuse' }).click();
  await heading(admin, '1. June Park').waitFor();
  for (const name of ['June Park', 'Theo', 'Ada Lind']) {
    assert.ok(await button(admin, 'Name the winners').isDisabled());
    await place(name).getByRole('button', { name: 'Clear' }).click();
    await place(name).getByText('Cleared by a person').waitFor();
  }
  await button(admin, 'Name the winners').click();
  await admin.getByRole('dialog').getByRole('button', { name: 'Name the winners' }).click();
  await admin.getByText('The winners are named.').first().waitFor();

  await fan.reload();
  await fan.getByText('June Park won with 58,450.').waitFor();
  await fan.getByText('Theo came second and Ada Lind came third.').waitFor();
  await heading(fan, 'Final board').waitFor();
  assert.deepEqual([...fan.faults, ...admin.faults].filter((f) => !/status of 404/.test(f)), []);
  if (process.env.SHOTS) {
    const phone = await site.visitor({ device: PHONE, as: boss });
    await phone.goto(`/admin/contests/${id}`); await heading(phone, '1. June Park').waitFor(); await phone.screenshot({ path: `${process.env.SHOTS}/places-phone.png`, fullPage: true });
  }
});
