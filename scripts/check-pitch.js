#!/usr/bin/env node
/**
 * Checks that every sentence of the pitch carries proof. docs/pitch/claims.json maps each exact sentence to one of:
 *   { type: 'test',   file, name }          a test in this repo that passes
 *   { type: 'number', key }                 a field of GET /api/numbers, shown as {{key}} and never typed by hand
 *   { type: 'plan' }                        a plan or an ask, worded as one
 *     with until: { key, reaches }          when it runs out at a live number, such as "the first 10 artists"; --fill stops then
 *   { type: 'source', url, checked, says }  an outside fact, with what the source says
 *
 *   node scripts/check-pitch.js                   runs the named tests, then checks
 *   node scripts/check-pitch.js --results r.tap   uses a finished `node --test --test-reporter=tap` run instead
 *   node scripts/check-pitch.js --fill https://…  checks, then writes the pitch with the live site's numbers in it
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values: opt } = parseArgs({ options: {
  dir: { type: 'string', default: path.join(root, 'docs/pitch') },
  results: { type: 'string' },
  fill: { type: 'string' },
  out: { type: 'string' },
} });

const PAGES = ['one-pager.md', 'crowdfund.md', 'artist-invite.md'];
// The fields of GET /api/numbers a sentence may show (docs/ARCHITECTURE.md).
const KEYS = [
  ...['viewers', 'players', 'returningPlayers', 'returnRate', 'tipClicks'].map((k) => `week.${k}`),
  ...['artists', 'videos', 'views', 'players', 'rounds', 'tipClicks', 'shares'].map((k) => `total.${k}`),
];
// Figures the founder has chosen: the two raises, the reward prices, the first 10 artists, 90 days of numbers.
// Any other figure in a plan is an invented forecast.
const CHOSEN = ['$1.5 million', '$50,000', '$250,000', '$25', '$100', '$1,000', '10', '90'];
const PLAN = /\b(we|I) (plan|hope|want|aim|ask|are asking|are raising|are looking for|would like)\b/i;
// Headings that only name a section. Every other heading says something, however short, and needs proof like any sentence.
const LABELS = ['BlazeTV', 'The problem', 'What works today', 'Where we are', 'How it makes money', 'The ask', 'What could go wrong',
  'How it was built', 'What we are asking for', 'The numbers so far', 'What the money is for', 'Rewards', 'How AI was used'];
const CROWD = /\b(hundreds|thousands|millions|dozens|countless)\b|\b(hundred|thousand|million|billion)\b/i;

const problems = [];
const problem = (where, text, why) => problems.push(`${where}\n    "${text}"\n    ${why}`);

/** The words a reader sees, one sentence at a time, headings and list items included. */
function sentences(markdown) {
  const blocks = [];
  let open = null;
  for (const line of markdown.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const heading = line.match(/^#{1,6}\s+(.*)/);
    if (heading) {
      open = null;
      if (!LABELS.includes(heading[1].trim())) blocks.push(heading[1]);
    } else if (!line.trim()) {
      open = null;
    } else {
      const item = line.match(/^\s*(?:[-*+]|\d+\.)\s+(.*)/);
      if (item || open === null) open = blocks.push('') - 1;
      blocks[open] += ` ${item ? item[1] : line.replace(/^>\s?/, '').trim()}`;
    }
  }
  return blocks.flatMap((b) => b.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/\*\*|__|`/g, '').trim()
    .split(/(?<=[.!?]["”)]?)\s+(?=["“(]?[A-Z0-9${])/)).filter(Boolean);
}

const placeholders = (s) => [...s.matchAll(/\{\{([^}]+)\}\}/g)].map((m) => m[1]);
const figures = (s) => s.replace(/\{\{[^}]+\}\}/g, '').match(/\d[\d,.]*\d|\d/g) ?? [];

/** Names of the tests that passed and failed in a TAP report. */
function readTap(tap) {
  const passed = new Set(), failed = new Set();
  for (const line of tap.split('\n')) {
    const m = line.match(/^\s*(not )?ok \d+ - (.*?)(?<!\\)(?: # (SKIP|TODO)\b.*)?$/);
    if (!m) continue;
    const name = m[2].replace(/\\(.)/g, '$1');
    (m[1] || m[3] ? failed : passed).add(name);
  }
  return { ran: (name) => passed.has(name) || failed.has(name), ok: (name) => passed.has(name) && !failed.has(name) };
}

const reports = new Map();
function report(file) {
  if (opt.results) file = '*';
  if (!reports.has(file)) {
    let tap;
    if (opt.results) {
      tap = fs.readFileSync(opt.results, 'utf8');
    } else {
      const env = { ...process.env };
      delete env.NODE_TEST_CONTEXT;            // set when this script itself runs inside a test
      console.log(`running ${file}`);
      tap = spawnSync(process.execPath, ['--test', '--test-reporter=tap', file], { cwd: root, env, encoding: 'utf8', maxBuffer: 1 << 28 }).stdout;
    }
    reports.set(file, readTap(tap));
  }
  return reports.get(file);
}

const rules = {
  test(where, s, { file, name }) {
    if (CROWD.test(s)) return problem(where, s, 'Talks about large numbers, which a test cannot prove. Show a live number instead.');
    const full = path.resolve(root, file ?? '');
    if (!file || !name || !full.startsWith(path.join(root, 'tests') + path.sep) || !fs.existsSync(full)) {
      return problem(where, s, `The test file ${file} does not exist.`);
    }
    const source = fs.readFileSync(full, 'utf8');
    for (const n of figures(s)) {
      if (!source.includes(n)) return problem(where, s, `The number ${n} is typed by hand and the named test never mentions it.`);
    }
    const r = report(file);
    if (!r.ran(name)) return problem(where, s, `There is no test called "${name}" in ${file}.`);
    if (!r.ok(name)) problem(where, s, `The test "${name}" in ${file} does not pass.`);
  },
  number(where, s, { key }) {
    if (!KEYS.includes(key)) return problem(where, s, `"${key}" is not a field of /api/numbers.`);
    const shown = placeholders(s);
    if (!shown.length || shown.some((k) => k !== key)) return problem(where, s, `Must show {{${key}}} and no other number.`);
    if (figures(s).length || CROWD.test(s)) problem(where, s, 'A number is typed by hand next to a live one.');
  },
  plan(where, s) {
    if (!PLAN.test(s)) return problem(where, s, 'Is marked as a plan but not worded as one. Say "We plan to…", "We are raising…" or "We ask…".');
    for (const n of s.match(/\$?\d[\d,.]*(?<![,.])%?(?: (?:thousand|million|billion)\b)?/g) ?? []) {
      if (!CHOSEN.includes(n)) problem(where, s, `${n} is not a figure the founder has chosen, so it is a forecast with nothing behind it.`);
    }
    if (CROWD.test(s.replaceAll('$1.5 million', ''))) problem(where, s, 'Large numbers in a plan are a forecast with nothing behind it.');
  },
  source(where, s, { url, checked, says }) {
    if (!/^https:\/\/[^/]+\.[^/]+/.test(url ?? '') || !/^\d{4}-\d\d-\d\d$/.test(checked ?? '') || !says) {
      return problem(where, s, 'A source needs an https url, the date it was checked, and what it says.');
    }
    for (const n of figures(s)) if (!says.includes(n)) problem(where, s, `The number ${n} is not in what the source says.`);
  },
};

const claims = JSON.parse(fs.readFileSync(path.join(opt.dir, 'claims.json'), 'utf8'));
const seen = new Set();
const counts = {};
for (const page of PAGES) {
  for (const s of sentences(fs.readFileSync(path.join(opt.dir, page), 'utf8'))) {
    seen.add(s);
    const claim = Object.hasOwn(claims, s) ? claims[s] : null;
    if (!claim) { problem(page, s, 'Has no proof in claims.json.'); continue; }
    if (!Object.hasOwn(rules, claim.type)) { problem(page, s, `"${claim.type}" is not a kind of proof.`); continue; }
    if (claim.type !== 'number' && placeholders(s).length) { problem(page, s, 'Shows a live number, so its proof must be of type "number".'); continue; }
    counts[claim.type] = (counts[claim.type] ?? 0) + 1;
    rules[claim.type](page, s, claim);
  }
}
for (const s of Object.keys(claims)) if (!seen.has(s)) problem('claims.json', s, 'Is not in any pitch page. Remove it, or fix the wording.');

if (problems.length) {
  console.error(`\n${problems.length} sentence${problems.length === 1 ? '' : 's'} can't be backed up:\n\n${problems.join('\n\n')}`);
  process.exit(1);
}
console.log(`Every sentence has proof: ${Object.entries(counts).map(([k, n]) => `${n} ${k}`).join(', ')}.`);

if (opt.fill) {
  const site = opt.fill.replace(/\/$/, '');
  const res = await fetch(`${site}/api/numbers`);
  if (!res.ok) throw new Error(`${site}/api/numbers answered ${res.status}`);
  const live = await res.json();
  const number = (key) => {
    const v = key.split('.').reduce((o, k) => o?.[k], live);
    if (!Number.isFinite(v)) throw new Error(`${site}/api/numbers has no number called ${key}`);
    return v;
  };
  const value = (key) => (key === 'week.returnRate' ? `${Math.round(number(key) * 100)}%` : number(key).toLocaleString('en-US'));
  for (const [s, c] of Object.entries(claims)) {
    if (c.until && number(c.until.key) >= c.until.reaches) {
      console.error(`\nThis is out of date, because ${c.until.key} is now ${value(c.until.key)}. Rewrite it:\n    "${s}"`);
      process.exit(1);
    }
  }
  const out = opt.out ?? path.join(opt.dir, 'filled');
  fs.mkdirSync(out, { recursive: true });
  for (const page of PAGES) {
    let text = fs.readFileSync(path.join(opt.dir, page), 'utf8').replace(/\{\{([^}]+)\}\}/g, (_, key) => value(key));
    const sources = Object.entries(claims).filter(([s, c]) => c.type === 'source' && text.replace(/\s+/g, ' ').includes(s));
    if (sources.length) text += `\n## Sources\n\n${sources.map(([s, c]) => `- "${s}" ${c.url} (checked ${c.checked})`).join('\n')}\n`;
    if (page !== 'artist-invite.md') text += `\nNumbers read from ${site} at ${live.updatedAt}.\n`;
    fs.writeFileSync(path.join(out, page), text);
  }
  console.log(`Filled pages are in ${path.relative(process.cwd(), out)}/`);
}
