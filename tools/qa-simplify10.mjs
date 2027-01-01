#!/usr/bin/env node
// Capture the states used for the 10-step simplification before/after
// pairs: login, mobile office (Map open), mobile chat, desktop office.
// Usage: node tools/qa-simplify10.mjs <outDir>
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'work/simplify10/after'));
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = [];
const port = 8823;
const base = (process.env.BASE_URL || `http://127.0.0.1:${port}`).replace(/\/+$/, '');
let server = null;
if (!process.env.BASE_URL) {
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
    { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 50; i++) {
    try { const r = await fetch(base + '/health'); if (r.ok) break; } catch (_) {}
    await sleep(200);
  }
}
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
async function page(vp, tag) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' ' + m.text()); });
  p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  await p.setViewport(vp);
  await p.evaluateOnNewDocument(() => {
    try { localStorage.setItem('nestwork-ux-nav-zoom', '1.34'); } catch (_) {}
  });
  return { ctx, p };
}
try {
  { // login (mobile)
    const { ctx, p } = await page({ width: 390, height: 844, isMobile: true, hasTouch: true }, 'login');
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await sleep(1500);
    await p.screenshot({ path: path.join(out, 'login-mobile.png') });
    await ctx.close();
  }
  { // mobile office + chat
    const { ctx, p } = await page({ width: 390, height: 844, isMobile: true, hasTouch: true }, 'mobile');
    await p.goto(base + '/?name=ZoomQA&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
    await p.waitForSelector('.ux-nav-cam', { timeout: 20000 }).catch(() => {});
    await sleep(1200);
    await p.evaluate(() => document.querySelector('.ux-nav-top-toggle')?.click());
    await sleep(500);
    await p.screenshot({ path: path.join(out, 'office-mobile.png') });
    await p.evaluate(() => document.getElementById('chat-btn')?.click());
    await sleep(700);
    await p.screenshot({ path: path.join(out, 'chat-mobile.png') });
    const state = await p.evaluate(() => ({
      cam: document.querySelector('.ux-nav-cam')?.getBoundingClientRect().toJSON(),
      use: !!document.getElementById('interact-btn'),
      voice: !!document.querySelector('.ux-av-toolbar'),
      topGear: !!document.querySelector('.ux-social-settings-btn'),
      dockVisible: [...document.querySelectorAll('#dock .dock-btn')]
        .filter((b) => b.getBoundingClientRect().width > 0).length,
      edgeHint: !!document.querySelector('.ux-mobile-edge-hint:not(.ux-mobile-hidden)'),
      quickVisible: (() => { const q = document.querySelector('.ux-chat-quick');
        return !!q && q.getBoundingClientRect().height > 0; })(),
    }));
    console.log('mobile state', JSON.stringify(state));
    await ctx.close();
  }
  { // desktop office
    const { ctx, p } = await page({ width: 1440, height: 900 }, 'desktop');
    await p.goto(base + '/?name=ZoomQA&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
    await p.waitForSelector('.ux-nav-cam', { timeout: 20000 }).catch(() => {});
    await sleep(1200);
    await p.screenshot({ path: path.join(out, 'office-desktop.png') });
    const state = await p.evaluate(() => ({
      dockVisible: [...document.querySelectorAll('#dock .dock-btn')]
        .filter((b) => b.getBoundingClientRect().width > 0).length,
      dockToggle: !!document.querySelector('.ux-mobile-dock-toggle'),
    }));
    console.log('desktop state', JSON.stringify(state));
    await ctx.close();
  }
  console.log(errors.length ? 'console errors: ' + errors.slice(0, 3).join(' | ') : 'zero console errors');
} finally {
  await browser.close();
  server?.kill('SIGTERM');
}
