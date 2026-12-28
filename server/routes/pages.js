import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { notFound } from '../lib/errors.js';
import { isUuid } from '../lib/validate.js';
import { loadUser } from '../lib/auth.js';
import { PUBLIC_ARTIST_SQL, PUBLIC_VIDEO_SQL, VIDEO_COLUMNS_SQL } from '../lib/shapes.js';
import { findArtist } from './artists.js';
import { tipRedirect } from './tips.js';

// The pages in src/App.jsx. Any other address still opens the app, which says the page isn't there, with status 404.
const APP_PAGES = /^\/(?:search|arena|signup|login|forgot|reset|studio|admin|numbers|rules|report|about|terms|privacy)(?:\/|$)/;
const DEFAULT_IMAGE = '/share.png';
const NOT_BUILT = 'The web app has not been built yet. Run "npm run build", then reload this page.\n';
const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ESCAPES[c]);
/** One line, short enough for a link preview. */
const brief = (s, max = 200) => {
  const line = [...s.replace(/\s+/g, ' ').trim()];
  return line.length > max ? `${line.slice(0, max - 1).join('').trimEnd()}…` : line.join('');
};

/** Swaps the app's own title and preview tags for this page's. A page without a title keeps the app's words. */
function withPreview(html, publicUrl, { path: at, title, description, image = DEFAULT_IMAGE, type = 'website', index = true }) {
  const tag = (attr, name, value) => `<meta ${attr}="${name}" content="${escapeHtml(value)}" />`;
  const drop = ['og:url', 'og:image', 'og:type'], add = [
    tag('property', 'og:url', publicUrl + at), tag('property', 'og:image', publicUrl + image), tag('property', 'og:type', type),
    index ? `<link rel="canonical" href="${escapeHtml(publicUrl + at)}" />` : tag('name', 'robots', 'noindex'),
  ];
  if (title) {
    drop.push('og:title', 'og:description', 'description');
    add.push(tag('property', 'og:title', title), tag('property', 'og:description', description), tag('name', 'description', description));
    html = html.replace(/<title>[\s\S]*?<\/title>/i, () => `<title>${escapeHtml(title)}</title>`);
  }
  for (const name of drop) html = html.replace(new RegExp(`[ \\t]*<meta\\s[^>]*(?:name|property)="${name}"[^>]*>\\n?`, 'gi'), '');
  return html.replace(/[ \t]*<\/head>/i, () => `    ${add.join('\n    ')}\n  </head>`);
}

export default function routes(ctx) {
  const { db, config } = ctx;
  const router = express.Router();

  async function send(res, status, page) {
    let html;
    try { html = await fs.readFile(path.join(config.buildDir, 'index.html'), 'utf8'); }
    catch (err) {
      if (err.code !== 'ENOENT') throw err;
      return res.status(status === 200 ? 503 : status).type('text/plain').set('Cache-Control', 'no-store').send(NOT_BUILT);
    }
    res.status(status).set('Cache-Control', 'no-cache').type('html').send(withPreview(html, config.publicUrl, page));
  }
  const missing = (res, what) => send(res, 404, {
    path: '/', index: false, title: `We couldn't find that ${what} | BlazeTV`, description: 'The link may be old, or it was taken down. There is more to watch on BlazeTV.',
  });
  const publicVideo = (id) => (isUuid(id) ? db.one(`select ${VIDEO_COLUMNS_SQL} where v.id=$1 and ${PUBLIC_VIDEO_SQL}`, [id]) : null);

  router.get('/go/tip/:handle/:provider', loadUser(ctx), tipRedirect(ctx, missing));

  router.get('/v/:id', async (req, res) => {
    const v = await publicVideo(req.params.id);
    if (!v) return missing(res, 'video');
    return send(res, 200, {
      path: `/v/${v.id}`, type: 'video.other', image: `/media/videos/${v.id}/poster.jpg`,
      title: `${v.title} by ${v.artist_name} | BlazeTV`,
      description: brief(v.description) || `Watch ${v.title} by ${v.artist_name} on BlazeTV. Free, with no account needed.`,
    });
  });

  router.get('/a/:handle', async (req, res) => {
    const a = await findArtist(db, req.params.handle);
    if (!a) return missing(res, 'artist');
    const latest = await db.one(`select v.id from videos v join users a on a.id=v.user_id where a.id=$1 and ${PUBLIC_VIDEO_SQL} order by v.published_at desc nulls last limit 1`, [a.id]);
    return send(res, 200, {
      path: `/a/${a.handle}`, type: 'profile', index: Boolean(latest), image: latest ? `/media/videos/${latest.id}/poster.jpg` : undefined,
      title: `${a.display_name} (@${a.handle}) | BlazeTV`,
      description: brief(a.bio) || `Watch ${a.display_name}'s music videos on BlazeTV.`,
    });
  });

  router.get('/arena/c/:id', async (req, res) => {
    const c = isUuid(req.params.id) ? await db.one('select id,title,video_id from contests where id=$1', [req.params.id]) : null;
    if (!c) return missing(res, 'contest');
    const v = await publicVideo(c.video_id);
    return send(res, 200, {
      path: `/arena/c/${c.id}`, image: v ? `/media/videos/${v.id}/poster.jpg` : undefined,
      title: `${c.title} | BlazeTV Arena`,
      description: v ? `Play ${v.title} by ${v.artist_name} in the BlazeTV Arena. Free to enter, and our server checks every score.` : 'A free contest in the BlazeTV Arena.',
    });
  });

  router.get('/robots.txt', (_req, res) => {
    res.type('text/plain').set('Cache-Control', 'public, max-age=3600')
      .send(`User-agent: *\nDisallow: /api/\nDisallow: /go/\nDisallow: /admin\nDisallow: /reset\n\nSitemap: ${config.publicUrl}/sitemap.xml\n`);
  });

  router.get('/sitemap.xml', async (_req, res) => {
    const [videos, artists] = await Promise.all([
      db.many(`select v.id, v.published_at from videos v join users a on a.id=v.user_id where ${PUBLIC_VIDEO_SQL} order by v.published_at desc nulls last limit 40000`),
      db.many(`select a.handle from users a where ${PUBLIC_ARTIST_SQL} order by a.created_at desc limit 9000`),
    ]);
    const url = (at, when) => `  <url><loc>${escapeHtml(config.publicUrl + at)}</loc>${when ? `<lastmod>${when.toISOString()}</lastmod>` : ''}</url>`;
    res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(['<?xml version="1.0" encoding="UTF-8"?>',
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">', url('/'), url('/arena'), url('/numbers'),
      ...videos.map((v) => url(`/v/${v.id}`, v.published_at)), ...artists.map((a) => url(`/a/${a.handle}`)), '</urlset>', ''].join('\n'));
  });

  router.get(['/', '/index.html'], (_req, res) => send(res, 200, { path: '/' }));
  // Names in build/assets change when their content does, so browsers can keep them for good.
  router.use(express.static(config.buildDir, {
    index: false, redirect: false, dotfiles: 'ignore',
    setHeaders: (res, file) => res.set('Cache-Control', path.relative(config.buildDir, file).startsWith(`assets${path.sep}`) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600'),
  }));

  // Anything else is a page of the web app, except things that can only be a missing file.
  router.get('/{*page}', (req, res) => {
    if (/^\/(?:media|go|assets)(?:\/|$)|\/\.|\.[a-z0-9]+$/i.test(req.path)) throw notFound();
    return APP_PAGES.test(req.path) ? send(res, 200, { path: req.path, index: !/^\/(?:admin|reset|studio)(?:\/|$)/.test(req.path) }) : missing(res, 'page');
  });
  router.use(() => { throw notFound(); });
  return router;
}
