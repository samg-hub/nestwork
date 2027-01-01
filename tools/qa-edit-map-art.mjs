#!/usr/bin/env node
// Map editor REAL-ART QA: every component drawn with its in-game
// sprite (same atlas + map-art resolution as the game), palette
// thumbnails, zoomed rooms, editor-vs-game same area, draw timing.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const base = (process.env.BASE_URL || 'http://127.0.0.1:8799').replace(/\/+$/, '');
const out = path.resolve(process.argv[2] || 'work/edit-map-art'); fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (name, ok) => { console.log((ok ? 'PASS ' : 'FAIL ') + name); if (!ok) fails++; };
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
try {
  const page = await browser.newPage();
  page.on('console', (m) => { if (m.type() === 'error' && !m.text().includes('401')) errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('dialog', async (d) => { await d.accept(); });
  await page.setViewport({ width: 1440, height: 900 });
  await page.goto(base + '/edit-map', { waitUntil: 'domcontentloaded' });
  await page.waitForSelector('#pw');
  await page.type('#pw', 'admin12345');
  await page.click('#loginForm button');
  await page.waitForFunction(() => document.getElementById('status').textContent.includes('components'), { timeout: 20000 });
  await sleep(600);
  const audit = await page.evaluate(() => window.__editor.audit());
  console.log('audit:', JSON.stringify({ total: audit.total, types: audit.types.length, missingTypes: audit.missingTypes, drawMs: audit.drawMs }));
  check('380 components loaded', audit.total === 380);
  check('every component resolves to real sprite art', audit.spriteNames.every(Boolean));
  check('no type without art', audit.missingTypes.length === 0);
  const distinct = [...new Set(audit.spriteNames.flatMap((s) => s.split('+')))];
  console.log('distinct sprites used:', distinct.length, distinct.join(','));
  check('rich sprite variety (>40 distinct)', distinct.length > 40);
  const thumbs = await page.evaluate(() => [...document.querySelectorAll('#palette .palThumb')].length);
  check('palette has real thumbnails for all 34 types', thumbs === 34);
  await page.screenshot({ path: path.join(out, 'editor-desktop-fit.png') });
  // zoomed rooms: lobby, cafe+fireplace lounge, library/workspace, terrace pond
  const shots = [
    ['editor-lobby.png', 12, 39, 34],
    ['editor-cafe-lounge.png', 40, 19, 34],
    ['editor-library-workspace.png', 30, 6, 34],
    ['editor-terrace-pond.png', 36, 39, 34],
    ['editor-game-room.png', 7, 20, 38],
  ];
  for (const [file, x, y, s] of shots) {
    await page.evaluate(([x, y, s]) => window.__editor.setCam(x, y, s), [x, y, s]);
    await sleep(250);
    await page.screenshot({ path: path.join(out, file) });
  }
  // selection overlay does not hide the picture
  await page.evaluate(() => { const i = window.__editor.objects().findIndex((o) => o.type === 4 && o.x > 5 && o.y > 30); window.__editor.select(i); window.__editor.setCam(12, 39, 40); });
  await sleep(250);
  await page.screenshot({ path: path.join(out, 'editor-selected-sofa.png') });
  // draw timing at fit + zoomed (pan/zoom smoothness budget)
  const timing = await page.evaluate(() => {
    const res = {};
    for (const [k, x, y, s] of [['fit', 32, 25, 14], ['zoom', 12, 39, 40]]) {
      window.__editor.setCam(x, y, s);
      const t0 = performance.now();
      for (let i = 0; i < 20; i++) window.__editor.draw();
      res[k] = +((performance.now() - t0) / 20).toFixed(1);
    }
    return res;
  });
  console.log('draw ms/frame:', JSON.stringify(timing));
  check('fit-view draw < 50ms', timing.fit < 50);
  check('zoomed draw < 33ms', timing.zoom < 33);
  // mobile
  await page.setViewport({ width: 390, height: 844 });
  await page.evaluate(() => window.__editor.setCam(12, 39, 30));
  await sleep(500);
  await page.screenshot({ path: path.join(out, 'editor-mobile-lobby.png') });
  await page.evaluate(() => window.__editor.setCam(32, 25, 11));
  await sleep(300);
  await page.screenshot({ path: path.join(out, 'editor-mobile-fit.png') });
  // game same area (lobby) for visual comparison
  const game = await browser.newPage();
  game.on('pageerror', (e) => errors.push('game ' + e.message));
  await game.setViewport({ width: 1440, height: 900 });
  await game.goto(base + '/?name=QABot&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
  await game.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
  await game.evaluate(() => window.__office.teleport(12, 42));
  await sleep(900);
  await game.screenshot({ path: path.join(out, 'game-lobby-compare.png') });
} finally { await browser.close(); }
console.log('console errors:', errors.length, errors.slice(0, 3).join(' | '));
process.exit(fails || errors.length ? 1 : 0);
