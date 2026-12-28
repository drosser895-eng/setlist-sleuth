// Run with: cd tests/security/firestore && npm install && npm test   (needs Java for the emulator)
// The same attacks run against the old rules and the new ones, so a passing result can't come from a broken test.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
import {
  addDoc, collection, deleteDoc, doc, getDoc, getDocs, serverTimestamp, setDoc, setLogLevel, updateDoc,
} from 'firebase/firestore';

setLogLevel('silent');
const here = (p) => new URL(p, import.meta.url);
const files = { new: here('../../../firestore.rules'), old: here('./old-rules-for-comparison.txt') };
const [host, port] = (process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8089').split(':');
const envs = {};

before(async () => {
  for (const [which, file] of Object.entries(files)) {
    envs[which] = await initializeTestEnvironment({
      projectId: `demo-blazetv-${which}`, firestore: { host, port: Number(port), rules: fs.readFileSync(file, 'utf8') },
    });
  }
});
after(async () => { for (const env of Object.values(envs)) await env.cleanup(); });

/** Fresh data, then one request. Returns true when the rules let it through. */
async function allowed(which, act) {
  const env = envs[which];
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const db = c.firestore();
    const seed = {
      'users/alice': { displayName: 'Alice', email: 'alice@example.test', role: 'member', payment_links: { paypal: 'https://paypal.me/alice' } },
      'users/alice/private/x': { v: 1 },
      'videos/aliceVid': { owner: 'alice', title: 'Real', hls_url: 'https://cdn.example/a.m3u8' },
      'videos/old': { title: 'No owner on record' },
      'tracks/t1': { owner: 'alice', title: 'Track' },
      'scores/aliceScore': { uid: 'alice', score: 10 },
      'tips/tip1': { artist: 'alice', amount: 5 },
      'proofs/p1': { root: 'abc' },
      'payouts/p1': { uid: 'alice', amount: 5 },
      'watch_events/w1': { user_id: 'alice', video_id: 'aliceVid', watched_seconds: 1 },
    };
    for (const [path, data] of Object.entries(seed)) await setDoc(doc(db, path), data);
  });
  const as = (uid) => env.authenticatedContext(uid, { email: `${uid}@example.test` }).firestore();
  try {
    await act({ alice: as('alice'), mallory: as('mallory'), nobody: env.unauthenticatedContext().firestore() });
    return true;
  } catch (err) {
    if (err.code === 'permission-denied') return false;
    throw err;
  }
}

const event = (over = {}) => ({
  user_id: 'mallory', video_id: 'aliceVid', event_type: 'play_start', watched_seconds: 3, created_at: serverTimestamp(), ...over,
});

const twelve = {
  "overwrite another person's video": (u) => setDoc(doc(u.mallory, 'videos/aliceVid'), { owner: 'mallory', owner_verified: true, hls_url: 'evil' }),
  "delete another person's video": (u) => deleteDoc(doc(u.mallory, 'videos/aliceVid')),
  "overwrite another person's track": (u) => setDoc(doc(u.mallory, 'tracks/t1'), { owner: 'mallory' }),
  "change another person's score": (u) => updateDoc(doc(u.mallory, 'scores/aliceScore'), { score: 0 }),
  'write a made-up score of 999,999,999': (u) => setDoc(doc(u.mallory, 'scores/m'), { uid: 'mallory', score: 999999999 }),
  'edit a payout record': (u) => setDoc(doc(u.mallory, 'payouts/p1'), { uid: 'mallory', amount: 1e6 }),
  'edit a watch event': (u) => setDoc(doc(u.mallory, 'watch_events/w1'), { v: 999 }),
  "swap another person's payment link": (u) => setDoc(doc(u.mallory, 'users/alice'), { payment_links: { paypal: 'mallory' } }),
  "write under another person's profile": (u) => setDoc(doc(u.mallory, 'users/alice/private/x'), { v: 1 }),
  'read a profile and its email without signing in': (u) => getDoc(doc(u.nobody, 'users/alice')),
  'create a watch event without signing in': (u) => addDoc(collection(u.nobody, 'watch_events'), { v: 1 }),
  'write a video without signing in': (u) => setDoc(doc(u.nobody, 'videos/z'), { v: 1 }),
};

const more = {
  'give yourself a role when signing up': (u) => setDoc(doc(u.mallory, 'users/mallory'), { displayName: 'M', role: 'admin' }),
  'give yourself a role later': (u) => updateDoc(doc(u.alice, 'users/alice'), { role: 'admin' }),
  'mark your own profile verified': (u) => updateDoc(doc(u.alice, 'users/alice'), { verified: true }),
  'claim someone else’s email address': (u) => updateDoc(doc(u.alice, 'users/alice'), { email: 'bank@example.test' }),
  'use a script as a payment link': (u) => updateDoc(doc(u.alice, 'users/alice'), { 'payment_links.paypal': 'javascript:alert(1)' }),
  'read another person’s profile when signed in': (u) => getDoc(doc(u.mallory, 'users/alice')),
  'list every profile': (u) => getDocs(collection(u.mallory, 'users')),
  "delete another person's profile": (u) => deleteDoc(doc(u.mallory, 'users/alice')),
  'create a video in someone else’s name': (u) => setDoc(doc(u.mallory, 'videos/v'), { owner: 'alice', title: 'x' }),
  'create a video already verified': (u) => setDoc(doc(u.mallory, 'videos/v'), { owner: 'mallory', title: 'x', owner_verified: true }),
  'verify your own video': (u) => updateDoc(doc(u.alice, 'videos/aliceVid'), { owner_verified: true }),
  'hand your video to someone else': (u) => updateDoc(doc(u.alice, 'videos/aliceVid'), { owner: 'mallory' }),
  'take a video that has no owner': (u) => updateDoc(doc(u.mallory, 'videos/old'), { owner: 'mallory' }),
  'read watch events': (u) => getDocs(collection(u.mallory, 'watch_events')),
  'write a watch event for someone else': (u) => addDoc(collection(u.mallory, 'watch_events'), event({ user_id: 'alice' })),
  'add extra fields to a watch event': (u) => addDoc(collection(u.mallory, 'watch_events'), event({ payout: 5 })),
  'claim a year of watching': (u) => addDoc(collection(u.mallory, 'watch_events'), event({ watched_seconds: 31536000 })),
  'watch a video that does not exist': (u) => addDoc(collection(u.mallory, 'watch_events'), event({ video_id: 'nope' })),
  'back-date a watch event': (u) => addDoc(collection(u.mallory, 'watch_events'), event({ created_at: new Date(0) })),
  'write a tip': (u) => setDoc(doc(u.mallory, 'tips/t'), { artist: 'mallory', amount: 100 }),
  'read tips': (u) => getDoc(doc(u.mallory, 'tips/tip1')),
  'write a proof': (u) => setDoc(doc(u.mallory, 'proofs/p1'), { root: 'mine' }),
  'write to a collection nobody planned': (u) => setDoc(doc(u.mallory, 'anything/x'), { v: 1 }),
};

const setLink = (provider, url) => (u) => updateDoc(doc(u.alice, 'users/alice'), { payment_links: { [provider]: url } });
for (const [provider, url] of [
  ['paypal', 'https://evil.example/paypal'], ['paypal', 'https://evil.example/paypal.me/alice'], ['paypal', 'https://paypal.me.evil.example/alice'],
  ['paypal', 'https://paypal.me@evil.example/alice'], ['paypal', 'https://paypalxme/alice'], ['paypal', 'https://notpaypal.me/alice'],
  ['paypal', 'https://evil.paypal.me/alice'], ['paypal', 'https://paypal.me:8443/alice'], ['paypal', 'http://paypal.me/alice'],
  ['paypal', 'https://paypal.me/alice\nhttps://evil.example'], ['paypal', 'https://www.paypal.com/signin?returnUri=https://evil.example'],
  ['paypal', 'https://paypal.me/alice?next=https://evil.example'], ['paypal', 'https://ko-fi.com/alice'], ['paypal', 'https://pаypal.me/alice'],
  ['kofi', 'https://ko-fi.evil.example/alice'], ['patreon', 'https://patreon.com.evil.example/alice'],
  ['cashapp', 'https://cash.app.evil.example/$alice'], ['venmo', 'https://evil.example/venmo.com/u/alice'], ['venmo', ['https://venmo.com/u/alice']],
]) more[`point a ${provider} link at ${JSON.stringify(url)}`] = setLink(provider, url);

const legitimate = {
  'anyone can read a video': (u) => getDoc(doc(u.nobody, 'videos/aliceVid')),
  'anyone can list videos': (u) => getDocs(collection(u.nobody, 'videos')),
  'anyone can read a track': (u) => getDoc(doc(u.nobody, 'tracks/t1')),
  'you can read your own profile': (u) => getDoc(doc(u.alice, 'users/alice')),
  'you can make your own profile': (u) => setDoc(doc(u.mallory, 'users/mallory'), { displayName: 'M', email: 'mallory@example.test' }),
  'you can change your name and payment link': (u) => updateDoc(doc(u.alice, 'users/alice'), { displayName: 'Al', payment_links: { kofi: 'https://ko-fi.com/alice' } }),
  'you can post your own video': (u) => setDoc(doc(u.mallory, 'videos/v'), { owner: 'mallory', title: 'Mine', hls_url: 'https://cdn.example/m.m3u8' }),
  'you can edit your own video': (u) => updateDoc(doc(u.alice, 'videos/aliceVid'), { title: 'Better title' }),
  'you can delete your own video': (u) => deleteDoc(doc(u.alice, 'videos/aliceVid')),
  'you can record that you watched something': (u) => addDoc(collection(u.mallory, 'watch_events'), event()),
};

for (const [provider, url] of [
  ['paypal', 'https://paypal.me/alice'], ['paypal', 'https://www.paypal.com/paypalme/alice'], ['kofi', 'https://ko-fi.com/alice_b/'],
  ['patreon', 'https://www.patreon.com/alice-b'], ['cashapp', 'https://cash.app/$alice'], ['venmo', 'https://venmo.com/u/alice-b'],
]) legitimate[`you can use the ${provider} link ${url}`] = setLink(provider, url);

test('the old rules let 11 of the 12 attacks through', async () => {
  let through = 0;
  for (const act of Object.values(twelve)) through += await allowed('old', act);
  assert.equal(through, 11);
});
for (const [name, act] of Object.entries(twelve)) test(`refused: ${name}`, async () => assert.equal(await allowed('new', act), false));
for (const [name, act] of Object.entries(more)) test(`also refused: ${name}`, async () => assert.equal(await allowed('new', act), false));
for (const [name, act] of Object.entries(legitimate)) test(`still works: ${name}`, async () => assert.equal(await allowed('new', act), true));
test('count of the extra attacks the old rules let through', async (t) => {
  let through = 0;
  for (const act of Object.values(more)) through += await allowed('old', act);
  t.diagnostic(`old rules: ${through} of ${Object.keys(more).length} extra attacks got through; new rules: 0`);
  assert.ok(through > 0);
});
