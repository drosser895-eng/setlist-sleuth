import { ApiError, api } from '../api.js';

const MB = 1024 * 1024;
const FIRST_PIECE = MB, SMALLEST_PIECE = MB / 4, PIECE_SECONDS = 3;    // about one progress step every 3 seconds, however slow the phone's line
const GIVE_UP_MS = 5 * 60_000;

/** Waits, but wakes at once when the phone is back online or the person presses Pause. */
function pause(ms, signal) {
  return new Promise((resolve, reject) => {
    const end = () => { clearTimeout(timer); globalThis.removeEventListener?.('online', end); signal?.removeEventListener('abort', end); if (signal?.aborted) reject(signal.reason); else resolve(); };
    const timer = setTimeout(end, ms);
    globalThis.addEventListener?.('online', end);
    signal?.addEventListener('abort', end);
    if (signal?.aborted) end();
  });
}
const worthRetrying = (err) => err instanceof ApiError && (err.status === 0 || err.status === 429 || err.status >= 500) && err.status !== 507;

/**
 * Sends a video in pieces and returns it once the server has the whole file.
 * A dropped connection is retried for five minutes. After that, or after a pause, call again with resumeId
 * (onProgress gives it as id) and the same file: it carries on from the last byte that arrived.
 */
export async function uploadVideo({ file, fields, onProgress = () => {}, signal, resumeId }) {
  let id = resumeId, offset = 0, most = 8 * MB, size = FIRST_PIECE;

  /** Tries again while the trouble is the line or the server, never when the answer is a real no. */
  const keepTrying = async (send, onTrouble) => {
    const giveUpAt = Date.now() + GIVE_UP_MS;
    for (let wait = 1000; ; wait = Math.min(wait * 2, 20_000)) {
      try { return await send(); } catch (err) {
        if (!worthRetrying(err) || Date.now() + wait > giveUpAt) throw err;
        await onTrouble?.(err);
      }
      await pause(wait, signal);
    }
  };

  const screen = await globalThis.navigator?.wakeLock?.request('screen').catch(() => null);   // a phone that falls asleep stops sending
  try {
    if (id) {
      const { video } = await keepTrying(() => api.get(`/videos/${id}`, { signal }));
      if (video.status !== 'uploading') return video;
      if (video.sizeBytes !== file.size) throw new ApiError(400, { code: 'invalid', message: 'This is not the file you started with. Pick the same one to carry on.' });
      offset = video.receivedBytes;
    } else {
      // Not retried: if only the answer got lost, a second try would start a second upload.
      const made = await api.post('/videos', { ...fields, sizeBytes: file.size, filename: file.name }, { signal });
      id = made.video.id; most = made.chunkSize;
    }
    const report = () => onProgress({ id, sentBytes: offset, totalBytes: file.size });
    report();

    while (offset < file.size) {
      await keepTrying(async () => {
        const piece = file.slice(offset, offset + size), began = Date.now();
        try {
          offset = (await api.put(`/videos/${id}/file?offset=${offset}`, piece, { signal })).receivedBytes;
        } catch (err) {
          if (err.status !== 409 || !Number.isInteger(err.body?.receivedBytes)) throw err;
          offset = err.body.receivedBytes;                      // it had arrived after all, or another tab sent it
          return;
        }
        size = Math.round(Math.min(most, size * 2, Math.max(SMALLEST_PIECE, (piece.size * PIECE_SECONDS * 1000) / Math.max(1, Date.now() - began))));
      }, async () => {
        size = Math.max(SMALLEST_PIECE, Math.round(size / 2));
        await file.slice(offset, offset + 1).arrayBuffer().catch(() => {
          throw new ApiError(400, { code: 'invalid', message: "We can't read that file any more. Pick it again to carry on." });
        });
      });
      report();
    }
    return (await keepTrying(() => api.post(`/videos/${id}/complete`, {}, { signal }))).video;
  } finally {
    screen?.release().catch(() => {});
  }
}
