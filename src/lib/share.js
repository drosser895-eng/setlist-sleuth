import { api } from '../api.js';

/** Opens the phone's share sheet, or copies the link. Resolves to what toast() should show, or null. */
export async function share({ title, text, path, target, targetId }) {
  const url = new URL(path, window.location.origin).href;
  const counted = () => api.post('/shares', { target, targetId }).catch(() => {});
  if (navigator.share) {
    try { await navigator.share({ title, text, url }); counted(); return null; }
    catch (err) { if (err.name === 'AbortError') return null; }
  }
  try {
    await navigator.clipboard.writeText(url);
    counted();
    return 'Link copied. Paste it anywhere to share.';
  } catch {
    return { link: url };
  }
}
