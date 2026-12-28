import { execFileSync } from 'node:child_process';
import fs from 'node:fs/promises';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { build } from 'vite';
import { startTestServer } from '../helpers.js';

const root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
const { chromium } = createRequire(import.meta.url)(path.join(root, 'playwright'));     // installed on the machine, not in the project

export const PHONE = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true };
export const SMALL_PHONE = { viewport: { width: 320, height: 640 }, hasTouch: true, isMobile: true };
export const LAPTOP = { viewport: { width: 1440, height: 900 } };

/** The real web app, freshly built, on a real server, opened in a real browser. */
export async function openSite(t) {
  const buildDir = await fs.mkdtemp(path.join(os.tmpdir(), 'blaze-web-'));
  t.after(() => fs.rm(buildDir, { recursive: true, force: true }));
  await build({ logLevel: 'error', build: { outDir: buildDir, emptyOutDir: true } });
  const mails = [];
  const server = await startTestServer({ env: { BUILD_DIR: buildDir, TRANSCODE_THREADS: '2', CONTACT_EMAIL: 'hello@example.test' }, mailer: { sendMail: async (m) => { mails.push(m); } } });
  t.after(() => server.stop());
  // Tests must never reach a real site, such as the one a tip link opens: everything but our server goes to a proxy that isn't there.
  const browser = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'], proxy: { server: 'http://127.0.0.1:9', bypass: '127.0.0.1' } });
  t.after(() => browser.close());

  return {
    server, mails,
    /** A new person with their own browser. Anything that goes wrong in their page is kept in `faults`. */
    async visitor({ device = PHONE, as } = {}) {
      const context = await browser.newContext({ ...device, baseURL: server.base, permissions: ['clipboard-read', 'clipboard-write'] });
      if (as) await context.addCookies([...as.cookies].map(([name, value]) => ({ name, value, url: server.base })));
      const page = await context.newPage();
      page.setDefaultTimeout(15_000);
      page.faults = [];
      page.on('pageerror', (e) => page.faults.push(e.message));
      page.on('console', (m) => { if (m.type() === 'error') page.faults.push(m.text()); });
      return page;
    },
  };
}

export const button = (page, name) => page.getByRole('button', { name });
export const link = (page, name) => page.getByRole('link', { name });
export const heading = (page, name) => page.getByRole('heading', { name });

export async function signUp(page, handle) {
  await page.getByLabel('Email').fill(`${handle}@example.test`);
  await page.getByLabel('Pick a name').fill(handle);
  await page.getByLabel('Password', { exact: true }).fill('purple kettle train');
  await page.getByLabel(/13 or older/).check();
  await button(page, 'Sign up').click();
}
