#!/usr/bin/env node
// Nestwork QA: furniture scale vs avatar (Amir 2027-01-01: giant armchair).
// Usage: node tools/qa-furniture-scale.mjs [outDir]
// Screenshots the oversized-seat spots + every room, desktop + mobile.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'work/furniture-scale/after'));
fs.mkdirSync(outDir, { recursive: true });
const PORT = Number(process.env.PORT) || 8799;
const base = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
const room = `furn-${Date.now().toString(36).slice(-6)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// [name, x, y] stand near the furniture being judged
const VIEWS = [
  ['armchair-spot-library-sofa', 18.5, 9.5],   // vertical sofa 15.9,8.2 (giant armchair bug)
  ['armchair-spot-cafenook-sofa', 45.5, 16.5], // vertical sofa 47.7,15.1
  ['armchair-spot-cafe-sofa', 44.5, 24],       // vertical sofa 42,22.8
  ['armchair-spot-studio-sofa', 52, 25],       // vertical sofa 49.6,23.9
  ['armchairs-lounge', 21, 21],
  ['lobby', 12, 37], ['meeting', 56, 6], ['cafe', 43, 18],
  ['focusA', 3.5, 5], ['focusB', 10.5, 5], ['workspace', 39, 6],
  ['library', 21, 6], ['game', 7, 20], ['terrace', 37, 38],
  ['studio', 56, 20], ['focusC', 56, 39], ['lounge', 25, 20],
  ['whiteboard-meeting', 56, 3.5], ['whiteboard-studio', 51.5, 15.5],
  ['notice-lounge', 19, 18.5], ['fireplace-lounge', 33, 15.5],
  ['fireplace-game', 7.5, 15.5], ['clock-lounge', 34.7, 15],
  ['door-library-workspace', 27.5, 10], ['taskboard-studio', 60, 18],
];
let server = null;
async function ensureServer() {
  try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(1200) }); if (r.status < 500) return; } catch {}
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')], { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await sleep(250);
    try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(800) }); if (r.status < 500) return; } catch {} }
  throw new Error('local server did not come up');
}
const errors = [];
await ensureServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio'] });
try {
  for (const [label, w, h, views] of [['desktop', 1440, 900, VIEWS], ['mobile', 390, 844, VIEWS]]) {
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h });
    page.on('console', (m) => { if (m.type() === 'error') errors.push(label + ': ' + m.text()); });
    page.on('pageerror', (e) => errors.push(label + ' pageerror: ' + e.message));
    await page.goto(`${base}/?name=QABot&auto=1&notour=1&day=0&room=${room}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
    await page.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
    await sleep(900);
    for (const [name, x, y] of views) {
      await page.evaluate(([tx, ty]) => window.__office.teleport(tx, ty), [x, y]);
      await sleep(600);
      await page.screenshot({ path: path.join(outDir, `${label}-${name}.png`) });
    }
    await page.close();
  }
} finally { await browser.close(); if (server) server.kill(); }
console.log('shots in', outDir, 'console errors:', errors.length);
errors.forEach((e) => console.log('ERR', e));
process.exit(errors.length ? 1 : 0);
