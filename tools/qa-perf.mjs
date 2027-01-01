#!/usr/bin/env node
// Nestwork perf snapshot: atlas build ms, editor draw ms, game fps/frameMs
// at desktop + mobile viewports (headless SwiftShader: relative numbers).
// Usage: node tools/qa-perf.mjs [baseUrl]  (starts local-server if needed)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const base = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let server = null;
try { await fetch(base + '/'); } catch {
  server = spawn('node', [path.join(ROOT, 'tools/local-server.mjs')], { stdio: 'ignore', env: { ...process.env, PORT: new URL(base).port || '8791' } });
  await sleep(1200);
}
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
const out = {};
for (const [name, vp] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true }]]) {
  const page = await browser.newPage();
  await page.setViewport(vp);
  const t0 = Date.now();
  await page.goto(`${base}/?name=Perf&auto=1&notour=1&day=0`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__office && window.__office.me && window.__office.me(), { timeout: 30000 }).catch(() => {});
  await sleep(3500);
  out[name] = await page.evaluate(() => ({
    fps: window.__office?.fps?.(), frameMs: Math.round((window.__office?.frameMs?.() || 0) * 100) / 100,
  }));
  out[name].loadMs = Date.now() - t0;
  await page.close();
}
const page = await browser.newPage();
await page.setViewport({ width: 1440, height: 900 });
await page.goto(base + '/edit-map', { waitUntil: 'domcontentloaded' });
await page.waitForSelector('#pw');
await page.type('#pw', 'admin12345');
await page.click('#loginForm button');
await page.waitForFunction(() => document.getElementById('status').textContent.includes('components'), { timeout: 20000 });
await sleep(500);
out.editor = await page.evaluate(() => { const a = window.__editor.audit(); return { total: a.total, drawMs: Math.round(a.drawMs * 100) / 100 }; });
console.log(JSON.stringify(out, null, 2));
await browser.close();
if (server) server.kill();
