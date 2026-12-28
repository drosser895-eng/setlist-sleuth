import { badRequest } from './errors.js';

// Each address is matched against exactly what was typed, so nothing a URL parser might tidy up
// (user@host, ports, backslashes, look-alike letters, encoded characters) can slip past it.
const PROVIDERS = {
  paypal: { label: 'PayPal', at: ['paypal\\.me/', 'paypal\\.com/paypalme/'], name: '[A-Za-z0-9]{1,20}', to: 'https://paypal.me/', example: 'https://paypal.me/yourname' },
  kofi: { label: 'Ko-fi', at: ['ko-fi\\.com/'], name: '[A-Za-z0-9_]{1,50}', to: 'https://ko-fi.com/', example: 'https://ko-fi.com/yourname' },
  patreon: { label: 'Patreon', at: ['patreon\\.com/'], name: '[A-Za-z0-9_-]{1,64}', to: 'https://www.patreon.com/', example: 'https://www.patreon.com/yourname' },
  cashapp: { label: 'Cash App', at: ['cash\\.app/(?:\\$|%24)'], name: '(?=[0-9_-]*[A-Za-z])[A-Za-z0-9_-]{1,20}', to: 'https://cash.app/$', short: '$', example: '$yourname' },
  venmo: { label: 'Venmo', at: ['venmo\\.com/u/', 'venmo\\.com/'], name: '[A-Za-z0-9_-]{1,30}', to: 'https://venmo.com/u/', short: '@', example: '@yourname' },
  buymeacoffee: { label: 'Buy Me a Coffee', at: ['buymeacoffee\\.com/'], name: '[A-Za-z0-9][A-Za-z0-9_.-]{0,49}', to: 'https://buymeacoffee.com/', example: 'https://buymeacoffee.com/yourname' },
};
// Pages of the providers' own sites, not people.
const NOT_PEOPLE = new Set(['login', 'signin', 'signup', 'sign-up', 'register', 'home', 'explore', 'search', 'settings', 'account', 'help', 'about',
  'join', 'redirect', 'oauth2', 'logout', 'checkout', 'pricing', 'policy', 'terms', 'legal', 'privacy', 'user', 'u', 'c', 'paypalme']);

/** Turns what an artist typed into the one address we store, or throws saying what to type. */
export function canonicalTipLink(provider, input) {
  if (typeof provider !== 'string' || !Object.hasOwn(PROVIDERS, provider)) {
    throw badRequest(`Pick one of these for tips: ${Object.values(PROVIDERS).map((p) => p.label).join(', ')}.`, 'links');
  }
  const p = PROVIDERS[provider];
  const refuse = () => badRequest(`That isn't a ${p.label} link we can use. It should look like ${p.example}`, provider);
  if (typeof input !== 'string' || input.length > 300) throw refuse();
  const typed = input.trim();
  const patterns = p.at.map((at) => new RegExp(`^(?:https://)?(?:www\\.)?${at}(${p.name})/?(?:[?#][\\x21-\\x7e]*)?$`, 'i'));
  if (p.short) patterns.push(new RegExp(`^[${p.short}](${p.name})$`));
  const name = patterns.map((re) => typed.match(re)?.[1]).find(Boolean);
  if (!name || NOT_PEOPLE.has(name.toLowerCase())) throw refuse();
  return p.to + name;
}
