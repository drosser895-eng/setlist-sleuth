/** Runs inside the browser: draws every frame and hands them to the server, a batch at a time. */
import { Clock, Pen } from './kit.js';

const job = await (await fetch('/job')).json();
const { draw } = await import(`./${job.cues.slug}.js`);
const canvas = new OffscreenCanvas(job.width, job.height), ctx = canvas.getContext('2d', { alpha: false });
const clock = new Clock(job.cues), pen = new Pen(ctx, job.width, job.height);

async function frame(t) {
  ctx.save(); clock.set(t); draw(pen, clock); ctx.restore();
  pen.demo();
  return canvas.convertToBlob({ type: 'image/jpeg', quality: 0.93 });
}
const send = async (blobs) => { const r = await fetch('/frames', { method: 'POST', body: new Blob(blobs) }); if (!r.ok) throw new Error('the frames were refused'); };

try {
  let batch = [], sending = Promise.resolve();
  for (const t of job.times) {
    batch.push(await frame(t));
    if (batch.length === 12) { await sending; sending = send(batch); batch = []; }
  }
  await sending; if (batch.length) await send(batch);
  await fetch('/done', { method: 'POST' });
} catch (err) { await fetch('/failed', { method: 'POST', body: String(err.stack || err) }); }
