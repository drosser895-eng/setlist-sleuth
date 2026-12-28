import express from 'express';
import { errorHandler, notFound } from './lib/errors.js';
import { loadUser, sameSiteOnly } from './lib/auth.js';
import { securityHeaders } from './lib/headers.js';
import authRoutes from './routes/auth.js';
import artistRoutes from './routes/artists.js';
import videoRoutes from './routes/videos.js';
import tipRoutes from './routes/tips.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import numbersRoutes from './routes/numbers.js';
import arenaRoutes from './routes/arena.js';
import mediaRoutes from './routes/media.js';
import pageRoutes from './routes/pages.js';

/** Behind a proxy that we were not told about, every visitor has the proxy's address, so they all share one limit. */
function warnAboutProxy() {
  let warned = false;
  return (req, _res, next) => {
    if (!warned && req.headers['x-forwarded-for']) {
      warned = true;
      console.warn('TRUST_PROXY is 0, but requests are arriving through a proxy. All visitors look like one, so most views are not counted and sign-in limits are shared. Set TRUST_PROXY to the number of proxies in front of this server (1 for a single nginx, Caddy or host such as Render), then restart.');
    }
    next();
  };
}

/**
 * Every route module is (ctx) => express.Router, where ctx = { db, config, clock, mailer }.
 * clock.now() returns milliseconds; tests replace it to move time without waiting.
 */
export function createApp({ db, config, clock = { now: () => Date.now() }, mailer = null }) {
  const ctx = { db, config, clock, mailer };
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', config.trustProxy);
  if (!config.trustProxy) app.use(warnAboutProxy());
  app.use(securityHeaders(ctx));
  app.get('/healthz', async (_req, res) => { await db.query('select 1'); res.json({ ok: true }); });

  const api = express.Router();
  api.use((_req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
  api.use(sameSiteOnly(ctx), loadUser(ctx), express.json({ limit: '64kb' }));
  for (const routes of [authRoutes, artistRoutes, videoRoutes, tipRoutes, reportRoutes, adminRoutes, numbersRoutes, arenaRoutes]) api.use(routes(ctx));
  api.use((_req, _res, next) => next(notFound()));
  app.use('/api', api);

  app.use('/media', loadUser(ctx), mediaRoutes(ctx));
  app.use(pageRoutes(ctx));                       // /go/tip links, share previews, and the web app itself
  app.use(errorHandler);
  return app;
}
