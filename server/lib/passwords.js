import { badRequest } from './errors.js';

// The words people reach for first. Digits and symbols around them don't help much.
const COMMON_WORDS = new Set(`password passwords passwort passw mypassword newpassword yourpassword qwerty qwertyuiop qwertyuiopasdfghjkl
  qwertyqwerty qwertyasdf asdfghjkl asdfghjklzxcvbnm zxcvbnm asdfasdf abc abcd abcdef abcdefg abcdefgh abcdefghij abcdefghijk abcabc abcabcabc
  iloveyou iloveyouso iloveu ilovemusic loveyou letmein letmeinnow welcome welcomehome admin administrator root user guest login
  test testing tester testtest changeme changemenow secret topsecret default temp master trustno sunshine princess football baseball
  basketball soccer superman batman spiderman pokemon minecraft fortnite roblox starwars dragon monkey shadow michael jennifer jordan
  hello helloworld whatever freedom computer internet google facebook instagram tiktok youtube spotify samsung music hiphop
  blaze blazetv blazeit nopassword passwordpassword loveme fuckyou iamthebest chocolate cookie butterfly summer winter spring autumn
  january february march april may june july august september october november december`.split(/\s+/));
const RUNS = ['abcdefghijklmnopqrstuvwxyz', 'qwertyuiopasdfghjklzxcvbnm', '1qaz2wsx3edc4rfv5tgb6yhn7ujm', '1q2w3e4r5t6y7u8i9o0p'];
const LEET = { 0: 'o', 1: 'l', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
const letters = (s) => s.replace(/[^a-z]/g, '');
const unleet = (s) => letters(s.replace(/[013457@$!]/g, (c) => LEET[c]));

export function isCommonPassword(password) {
  const p = password.toLowerCase();
  return new Set(p).size < 4 || /^\d+$/.test(p) || RUNS.some((run) => run.includes(p))
    || [letters(p), unleet(p), unleet(p.replace(/[\d\W_]+$/, ''))].some((w) => COMMON_WORDS.has(w));
}

/** Throws unless this is a password we accept for this person. Returns it. */
export function checkNewPassword(password, { email = '', handle = '' }, field = 'password') {
  if (typeof password !== 'string') throw badRequest('Choose a password.', field);
  if (password.length < 10) throw badRequest('Your password needs at least 10 characters. Three random words work well.', field);
  if (password.length > 200) throw badRequest('Your password can be at most 200 characters.', field);
  if (isCommonPassword(password)) throw badRequest('That password is easy to guess. Try three random words.', field);
  const p = password.toLowerCase();
  const own = [email.toLowerCase(), email.toLowerCase().split('@')[0], handle.toLowerCase()];
  if (own.some((w) => w.length >= 4 && p.includes(w))) throw badRequest("Leave your email and handle out of your password. They're the first things people guess.", field);
  return password;
}
