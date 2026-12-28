export const GENRES = [
  ['hip-hop', 'Hip-hop'], ['r-and-b', 'R&B'], ['pop', 'Pop'], ['electronic', 'Electronic'], ['rock', 'Rock'], ['latin', 'Latin'],
  ['afrobeats', 'Afrobeats'], ['reggae', 'Reggae'], ['country', 'Country'], ['gospel', 'Gospel'], ['jazz', 'Jazz'], ['other', 'Other'],
];
export const genreName = (id) => GENRES.find(([g]) => g === id)?.[1] ?? 'Other';

/** The example is what an artist sees next to the box they type in. */
export const PROVIDERS = {
  kofi: { name: 'Ko-fi', base: 'https://ko-fi.com/', example: 'ko-fi.com/yourname' },
  paypal: { name: 'PayPal', base: 'https://paypal.me/', example: 'paypal.me/yourname' },
  cashapp: { name: 'Cash App', base: 'https://cash.app/$', example: 'cash.app/$yourname' },
  venmo: { name: 'Venmo', base: 'https://venmo.com/u/', example: 'venmo.com/u/yourname' },
  patreon: { name: 'Patreon', base: 'https://www.patreon.com/', example: 'patreon.com/yourname' },
  buymeacoffee: { name: 'Buy Me a Coffee', base: 'https://buymeacoffee.com/', example: 'buymeacoffee.com/yourname' },
};
export const providerName = (id) => PROVIDERS[id]?.name ?? id;

const whole = new Intl.NumberFormat('en-US');
export const number = (n) => whole.format(n ?? 0);
export const count = (n, one, many = `${one}s`) => `${number(n)} ${n === 1 ? one : many}`;
export const percent = (hundredths) => `${(hundredths / 100).toFixed(hundredths % 100 ? 1 : 0)}%`;

export function duration(ms) {
  const s = Math.round((ms ?? 0) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export function fileSize(bytes) {
  const mb = bytes / 1024 / 1024;
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : mb >= 1 ? `${Math.round(mb)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}
export const date = (iso) => new Date(iso).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
export const dateTime = (iso) => new Date(iso).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
export function ago(iso) {
  const s = (Date.now() - new Date(iso)) / 1000;
  if (s < 60) return 'just now';
  for (const [size, unit] of [[31536000, 'year'], [2592000, 'month'], [604800, 'week'], [86400, 'day'], [3600, 'hour'], [60, 'minute']]) {
    const n = Math.floor(s / size);
    if (n >= 1) return `${count(n, unit)} ago`;
  }
}
