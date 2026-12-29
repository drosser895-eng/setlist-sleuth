import test from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from '../helpers.js';

const STAFF = ['BlazeTV', 'blaze tv', 'B l a z e T V', 'B.L.A.Z.E. T.V.', 'ＢｌａｚｅＴＶ', 'Вlаzе ТV', 'BlаzeTѴ', 'Bla\u200bzeTV', 'Bla\u00adze\u2060TV', 'Blaze\u3164TV', '𝐁𝐥𝐚𝐳𝐞𝐓𝐕',
  'ʙʟᴀᴢᴇᴛᴠ', 'Blàzé TV', 'BIazeTV', 'B1az3 TV', 'BLAZE7V', 'Blaze TV2', 'BlazeTV Support', 'BlazeTVSupport', 'Blaze TVsupport', 'Official BlazeTV',
  'Admin', 'ADMIN', 'Adm1n', 'Аdmіn', 'Ａｄｍｉｎ', 'A d m i n', 'A-d-m-i-n Team', 'Admin!', 'Admin 2', 'AdminTeam', 'Administrator', 'Moderator', 'Mоderаtоr Jo', 'M o d', 'Mod1', 'Staff', 'Suppоrt', 'Support Team'];
const HONEST = ['Blaze Foley', 'DJ Blaze', 'Blaze', 'Blaze Tveit', 'Blaze T. Vaughn', 'Blaze Trio', 'TV on the Radio', 'Admiral Fallow', 'Ad Minor', 'Adam Min', 'Modest Mouse', 'MOD SUN', 'Moderat', 'Modern English',
  'Staffan', 'Support Lesbiens', 'Official HIGE DANdism', 'Blink-182', 'Влад', 'Модерн Токинг', 'Кино', 'Блейз', 'Αλέξανδρος', '宇多田ヒカル', '방탄소년단', 'أم كلثوم', 'लता', 'Beyoncé', 'Sigur Rós', '!!!', '🔥🔥'];

test('nobody can pass for BlazeTV or its staff, and honest names are left alone', async (t) => {
  const s = await startTestServer(); t.after(() => s.stop());
  const c = await s.user('namer');
  for (const displayName of STAFF) {
    const r = await c.patch('/api/me', { displayName });
    assert.deepEqual([r.status, r.body.error?.field], [400, 'displayName'], displayName);
  }
  for (const displayName of HONEST) {
    const r = await c.patch('/api/me', { displayName });
    assert.deepEqual([r.status, r.body.user?.displayName], [200, displayName]);
  }
  const join = (handle, displayName) => s.client().post('/api/auth/signup', { email: `${handle}@example.test`, password: 'correct horse battery', handle, displayName, over13: true });
  assert.equal((await join('honest', 'Вlаzе ТV')).body.error?.field, 'displayName', 'signing up is checked too');
  for (const handle of ['b_l_a_z_e_t_v', 'b1azetv', 'real_blazetv', 'blaze_tv_help', 'adm1n', 'admin_team', 'a_d_m_i_n', 'admin2', 'm0derator', 'moderator_jo', 'mod1', 'supp0rt', 'staff_']) {
    assert.equal((await join(handle)).body.error?.field, 'handle', handle);
  }
  for (const handle of ['blaze_foley', 'dj_blaze', 'admiral', 'mod_sun', 'owner', 'mall', 'modest_mouse', 'blaze2']) assert.equal((await join(handle)).status, 201, handle);
});
