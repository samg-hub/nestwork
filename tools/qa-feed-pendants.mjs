#!/usr/bin/env node
// Nestwork QA: feed-the-fish button + koi gathering, and rooms with
// ceiling pendants removed (day + night). Two pages in one room also
// prove the feed broadcast reaches the other user.
// Usage: node tools/qa-feed-pendants.mjs [outDir]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'work/wall-gaps/after'));
fs.mkdirSync(outDir, { recursive: true });
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const PORT = Number(process.env.PORT) || 8801;
const base = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
const room = `feed-${Date.now().toString(36)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];

let server = null;
try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(1200) }); if (r.status >= 500) throw 0; }
catch {
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
    { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await sleep(250);
    try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(800) }); if (r.status < 500) break; } catch {} }
}

async function join(browser, label, w, h, mobile, day, name) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile });
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(label + ': ' + msg.text()); });
  page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
  await page.goto(`${base}/?name=${name}&auto=1&notour=1&day=${day}&room=${room}`,
    { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
  await sleep(900);
  return page;
}
async function shot(page, name) {
  const file = path.join(outDir, name + '.png');
  await page.screenshot({ path: file });
  console.log(`shot ${name}: ${Math.round(fs.statSync(file).size / 1024)}KB`);
}
async function teleport(page, x, y) {
  await page.evaluate(([tx, ty]) => window.__office.teleport(tx, ty), [x, y]);
  await sleep(650);
}

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio'] });
try {
  // Desktop feeder + second user watching the same pond.
  const a = await join(browser, 'desktop-a', 1440, 900, false, 0, 'Feeder');
  const b = await join(browser, 'desktop-b', 1100, 800, false, 0, 'Watcher');
  await teleport(a, 35.5, 41.6);           // south bench side of pond
  await teleport(b, 35.5, 34.6);           // north side
  const btn = await a.evaluate(() => {
    const el = document.getElementById('feed-btn');
    const r = el.getBoundingClientRect();
    return { hidden: el.hidden, disabled: el.disabled, w: r.width, h: r.height,
             label: el.getAttribute('aria-label') };
  });
  console.log('feed button near pond:', JSON.stringify(btn));
  if (btn.hidden || btn.w < 44 || btn.h < 44) throw new Error('feed button not visible/44px near pond');
  await shot(a, 'desktop-feed-button');
  await a.click('#feed-btn');
  await sleep(2600);                        // pellets + koi gathered
  const feedA = await a.evaluate(() => window.__office.feedState());
  const feedB = await b.evaluate(() => window.__office.feedState());
  console.log('feed state feeder:', JSON.stringify(feedA));
  console.log('feed state watcher (broadcast):', JSON.stringify(feedB));
  if (!feedA || !feedB) throw new Error('feed broadcast did not reach second user');
  await shot(a, 'desktop-fish-gathering');
  await shot(b, 'desktop-fish-gathering-watcher');
  const btnAfter = await a.evaluate(() => document.getElementById('feed-btn').disabled);
  console.log('feed button cooldown disabled:', btnAfter);
  // Button hides away from the pond.
  await teleport(a, 12, 42);
  const hiddenAway = await a.evaluate(() => document.getElementById('feed-btn').hidden);
  console.log('feed button hidden away from pond:', hiddenAway);
  if (!hiddenAway) throw new Error('feed button should hide away from pond');
  await a.close(); await b.close();

  // Mobile feed flow.
  const m = await join(browser, 'mobile', 390, 844, true, 0, 'MobileFeeder');
  await teleport(m, 35.5, 41.6);
  await shot(m, 'mobile-feed-button');
  await m.tap('#feed-btn');
  await sleep(2600);
  await shot(m, 'mobile-fish-gathering');
  await m.close();

  // Rooms day + night: no ceiling pendants anywhere.
  const ROOMS = [
    ['lobby', 12, 42], ['workspace', 39, 6], ['cafe', 43, 19],
    ['library', 22, 6], ['game', 7.5, 20], ['lounge', 26, 20],
    ['meeting', 56, 6], ['studio', 56, 20], ['focusc', 56, 38],
    ['terrace', 36, 38],
  ];
  for (const [day, label] of [[0, 'day'], [2, 'night']]) {
    const page = await join(browser, label, 1440, 900, false, day, 'Rooms' + label);
    for (const [name, x, y] of ROOMS) {
      await teleport(page, x, y);
      await shot(page, `${label}-no-pendant-${name}`);
    }
    await page.close();
  }
} finally {
  await browser.close();
  if (server) server.kill();
}
console.log(errors.length ? `CONSOLE ERRORS:\n${errors.join('\n')}` : 'console clean');
process.exit(errors.length ? 1 : 0);
