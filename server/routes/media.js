import path from 'node:path';
import express from 'express';
import { notFound } from '../lib/errors.js';
import { PUBLIC_VIDEO_SQL, VIDEO_FROM_SQL } from '../lib/shapes.js';
import { isUuid } from '../lib/validate.js';
import { videoDir } from '../media/storage.js';

const TYPES = { '.m3u8': 'application/vnd.apple.mpegurl', '.ts': 'video/mp2t', '.jpg': 'image/jpeg', '.m4a': 'audio/mp4' };
const EXPECTED = /^(master\.m3u8|poster\.jpg|arena\.m4a|\d{3}\/(index\.m3u8|seg_\d{5}\.ts))$/;

/**
 * How long a copy may live. Pieces of a public video never change, so a viewer's own browser keeps them for a
 * day. Shared caches (a CDN in front of us) must ask again after a minute, so a removed video stops playing
 * within about a minute for everybody. The Arena sound is always checked, because it must match the beat chart.
 */
function cacheFor(name, isPublic) {
  if (!isPublic) return 'private, no-cache';
  if (name === 'arena.m4a') return 'public, no-cache';
  if (name.endsWith('.ts')) return 'public, max-age=86400, s-maxage=60';
  return 'public, max-age=60';
}

export default function routes({ db, config }) {
  const router = express.Router();
  router.get('/videos/:id/*file', async (req, res, next) => {
    const { id } = req.params, name = req.params.file.join('/');
    if (!isUuid(id) || !EXPECTED.test(name)) throw notFound();
    const row = await db.one(`select ${PUBLIC_VIDEO_SQL} as public, v.user_id, v.allow_arena ${VIDEO_FROM_SQL} where v.id = $1 and v.deleted_at is null`, [id]);
    const inside = row && req.user && (req.user.id === row.user_id || req.user.role === 'admin');
    if (!row || !(row.public || inside) || (name === 'arena.m4a' && !row.allow_arena && !inside)) throw notFound();
    res.type(TYPES[path.extname(name)]);
    res.set('Cache-Control', cacheFor(name, row.public));
    res.sendFile(name, { root: videoDir(config, id), cacheControl: false }, (err) => {
      if (!err || res.headersSent || err.code === 'ECONNABORTED') return;   // sent, or the viewer closed the page partway
      res.removeHeader('Cache-Control');
      if (err.status === 416) return res.status(416).end();
      next(err.status === 404 ? notFound() : err);
    });
  });
  return router;
}
