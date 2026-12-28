import fs from 'node:fs/promises';
import path from 'node:path';
import { isUuid } from '../lib/validate.js';

/** Everything we keep for one video lives in this folder and nowhere else. */
export function videoDir(config, id) {
  if (!isUuid(id)) throw new Error('not a video id');
  return path.join(config.mediaDir, 'videos', id.toLowerCase());
}
export const sourcePath = (config, id) => path.join(videoDir(config, id), 'source');

/** Safe to call twice, or for a video that never got a file. */
export async function deleteVideoFiles(config, id) {
  await fs.rm(videoDir(config, id), { recursive: true, force: true, maxRetries: 3 });
}
