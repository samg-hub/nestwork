#!/usr/bin/env node
// QA: fullscreen loading screen — mid-progress, error/retry, exit into game.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(ROOT, 'work/loader'));
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' — ' + x : '')); if (!ok) fails++; };
const port = 8825;
const base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
  { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) {
  try { const r = await fetch(base + '/health'); if (r.ok) break; } catch (_) {}
  await sleep(200);
}
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio'] });
async function page(vp, tag) {
  const ctx = await browser.createBrowserContext();
  const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' ' + m.text()); });
  p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  await p.setViewport(vp);
  return { ctx, p };
}
try {
  for (const [tag, vp] of [['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true }],
                           ['desktop', { width: 1440, height: 900 }]]) {
    const { ctx, p } = await page(vp, tag);
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__bootLoader, { timeout: 20000 });
    await sleep(900); // boot loader exits to login on its own
    const loginVisible = await p.evaluate(() =>
      !document.getElementById('login').hidden && document.getElementById('boot-loader').hidden);
    check(tag + ' loader exits to login (no artificial delay)', loginVisible);
    await p.evaluate(() => { window.__bootLoader.show('Placing furniture and seats');
      window.__bootLoader.set(62, 'Placing furniture and seats'); });
    await sleep(650);
    const st = await p.evaluate(() => window.__bootLoader.state());
    check(tag + ' loader mid-progress 62%', st.visible && st.pct === 62, JSON.stringify(st));
    await p.screenshot({ path: path.join(out, `loader-${tag}.png`) });
    if (tag === 'mobile') {
      await p.evaluate(() => window.__bootLoader.error(
        'The office core failed to download. Check your connection and try again.', () => {}));
      await sleep(400);
      const err = await p.evaluate(() => ({
        visible: !document.getElementById('boot-error').hidden,
        retry: !document.getElementById('boot-actions').hidden,
      }));
      check('mobile loader error + retry state', err.visible && err.retry);
      await p.screenshot({ path: path.join(out, 'loader-error-mobile.png') });
    }
    await ctx.close();
  }
  { // real join: loader exits into the game
    const { ctx, p } = await page({ width: 390, height: 844, isMobile: true, hasTouch: true }, 'join');
    await p.goto(base + '/?name=LoaderQA&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
    await p.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
    await sleep(1100);
    const st = await p.evaluate(() => ({
      loaderHidden: document.getElementById('boot-loader').hidden,
      officeVisible: !document.getElementById('office').hidden,
    }));
    check('loader exits into game after welcome', st.loaderHidden && st.officeVisible);
    await p.screenshot({ path: path.join(out, 'loader-transition-mobile.png') });
    await ctx.close();
  }
  check('zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server.kill('SIGTERM');
}
console.log(fails ? `LOADER QA: ${fails} FAIL` : 'LOADER QA: ALL PASS');
process.exit(fails ? 1 : 0);
