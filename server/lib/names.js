// Letters that look like a plain Latin one: Cyrillic, Greek, small capitals, and the digits and signs people swap in.
const LOOKALIKE = new Map(Object.entries({
  a: 'аαᴀ4@', b: 'вβʙ', c: 'сϲᴄ', d: 'ԁᴅ', e: 'еεєᴇ3', f: 'ꜰ', h: 'нһʜ', i: 'іιıɪ', k: 'кκᴋ', l: 'ӏʟł1', m: 'мμᴍ', n: 'пиηɴ',
  o: 'оοᴏø0', p: 'рρᴘ', r: 'гʀ', s: 'ѕꜱ5$', t: 'тτᴛ7', u: 'υᴜ', v: 'νѵᴠ', x: 'хχ', y: 'уγʏ', z: 'ζᴢ2',
}).flatMap(([latin, others]) => [...others].map((c) => [c, latin])));

function plainLetter(c) {
  const latin = LOOKALIKE.get(c.toLowerCase());
  return latin ? (c === c.toLowerCase() ? latin : latin.toUpperCase()) : c;
}

const visible = (name) => name.normalize('NFKD').replace(/[\p{M}\p{Default_Ignorable_Code_Point}]/gu, '');

/** A name as the eye reads it: plain lower-case words, with i and l as one letter. */
const asRead = (name) => [...name].map(plainLetter).join('')
  .replace(/(?<=\p{L})[!|](?=\p{L})/gu, 'l')
  .replace(/TV/g, ' TV ').replace(/(\p{Ll})(\p{Lu})/gu, '$1 $2')
  .toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/i/g, 'l').replace(/rn/g, 'm');

// A name may not start with these.
const STARTS = ['admin', 'moderator'].map(asRead);
// Real acts start with these (MOD SUN, Support Lesbiens), so only the whole name counts.
const WHOLE = new Set(`mod mods staff support official helpdesk sysadmin officialsupport supportteam staffteam modteam
  customersupport siteadmin`.split(/\s+/).map(asRead));
// "Blaze Tveit" and "Blaze T. Vaughn" are people, so TV has to stand on its own or be stuck to Blaze.
const BLAZETV = /b ?l ?a ?z ?e(?:tv| ?t ?v\b)/;

function staffLike(read) {
  const words = read.split(' ');
  return BLAZETV.test(read) || WHOLE.has(words.join('')) || STARTS.some((form) => words[0].startsWith(form)
    || words.some((_, i) => words.slice(0, i + 1).join('') === form));           // "A d m i n Team", but not "Ad Minor"
}

/** Would people take this name for BlazeTV or its staff? */
export function soundsLikeStaff(name) {
  const seen = visible(name);
  return staffLike(asRead(seen)) || staffLike(asRead(seen.replace(/(?<=\p{L})\d+(?![\p{L}\d])/gu, ' ')));     // in "mod1" the 1 is a number, not an l
}
