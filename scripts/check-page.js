#!/usr/bin/env node
/**
 * Opens a page in a real browser and fails if the app crashes or shows nothing. scripts/deploy.sh uses it.
 *
 *   node scripts/check-page.js https://your-site   checks that page
 *   node scripts/check-page.js                     only checks that the browser is installed and starts
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';

const stop = (why) => { console.error(why); process.exit(1); };
const HOW = 'Install it with: npm install -g playwright, then: playwright install --with-deps chromium';

let chromium, browser;
try {
  const root = execFileSync('npm', ['root', '-g'], { encoding: 'utf8' }).trim();
  ({ chromium } = createRequire(import.meta.url)(path.join(root, 'playwright')));      // installed on the machine, not in the project
} catch {
  stop(`Playwright is not installed, so nobody can check that the page really shows. ${HOW}`);
}
try {
  browser = await chromium.launch();
} catch (err) {
  stop(`The browser that checks the page did not start. ${HOW}\n${err.message}`);
}

const url = process.argv[2];
if (url) {
  const page = await browser.newPage();
  page.setDefaultTimeout(Number(process.env.PAGE_WAIT_SECONDS || 15) * 1000);
  const crashes = [];
  let crashed;
  const crash = new Promise((ok) => { crashed = (why) => { crashes.push(why); ok(); }; });
  page.on('pageerror', (e) => crashed(e.message));
  // React Router catches a crash, shows "This page didn't load" and logs the error, so words on the screen are not enough.
  page.on('console', (m) => { if (m.type() === 'error' && m.args().some((a) => a.toString().match(/^\w*Error\b/))) crashed(m.text()); });
  let shown = '';                                      // words in the page itself: a menu above nothing is still a blank page
  try {
    await page.goto(url);
    await Promise.race([crash, page.waitForFunction(() => document.querySelector('#root main')?.innerText.trim())]);
    await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});     // a crash can come with the first answers
    if (!crashes.length) shown = (await page.locator('#root main').innerText()).trim();
  } catch (err) {
    if (err.name !== 'TimeoutError') crashes.push(err.message);
  }
  await browser.close();
  if (crashes.length) stop(`The app crashed in the browser: ${crashes[0].split('\n')[0]}`);
  if (!shown) stop('The page is blank in the browser.');
} else {
  await browser.close();
}
