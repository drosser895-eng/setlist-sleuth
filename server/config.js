import path from 'node:path';
import os from 'node:os';

const bool = (v, d = false) => (v === undefined || v === '' ? d : v === 'true' || v === '1');

/** All settings come from the environment. See .env.example for what each one does. */
export function loadConfig(env = process.env) {
  const production = env.NODE_ENV === 'production';
  const config = {
    production,
    port: Number(env.PORT || 8080),
    databaseUrl: env.DATABASE_URL,
    publicUrl: (env.PUBLIC_URL || `http://localhost:${env.PORT || 8080}`).replace(/\/$/, ''),
    mediaDir: path.resolve(env.MEDIA_DIR || 'media'),
    buildDir: path.resolve(env.BUILD_DIR || 'build'),
    trustProxy: Number(env.TRUST_PROXY || 0),
    maxUploadBytes: Number(env.MAX_UPLOAD_MB || 500) * 1024 * 1024,
    maxDurationMs: Number(env.MAX_VIDEO_MINUTES || 15) * 60_000,
    transcodeJobs: Number(env.TRANSCODE_JOBS || 1),
    transcodeThreads: Number(env.TRANSCODE_THREADS || os.availableParallelism()),
    runWorker: bool(env.RUN_WORKER, true),
    reviewFirstUpload: bool(env.REVIEW_FIRST_UPLOAD, true),
    // Off until a lawyer has approved the contest rules. While off, no contest can show a prize.
    prizesApproved: bool(env.ARENA_PRIZES_APPROVED, false),
    smtpUrl: env.SMTP_URL || null,
    mailFrom: env.MAIL_FROM || null,
    contactEmail: env.CONTACT_EMAIL || null,
    rateLimits: bool(env.RATE_LIMITS, true),
  };
  if (!config.databaseUrl) throw new Error('DATABASE_URL is not set. See .env.example.');
  if (production && !env.PUBLIC_URL) throw new Error('PUBLIC_URL must be set in production, e.g. https://blazetv.example');
  return config;
}
