#!/usr/bin/env node
// QA: zoom pill lives compact at the TOP (never centre screen), Voice
// tools pill and the big USE button are gone, floating overlays keep
// out of the play centre. Usage: node tools/qa-zoom-top.mjs [outDir]
// [--report-only]  (report-only: screenshots+measurements, exit 0)
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const reportOnly = process.argv.includes('--report-only');
const out = path.resolve(process.argv.find((a) => !a.startsWith('--') && a.endsWith('.mjs') === false && a !== process.argv[0] && a !== process.argv[1]) || path.join(ROOT, 'work/zoom-top'));
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (name, ok, extra = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra ? ' — ' + extra : '')); if (!ok) fails++; };

const port = 8821;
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

async function openOffice(vp, tag) {
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' ' + m.text()); });
  page.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  await page.setViewport(vp);
  await page.evaluateOnNewDocument(() => {
    try { localStorage.setItem('nestwork-ux-nav-zoom', '1.34'); } catch (_) {}
  });
  await page.goto(base + '/?name=ZoomQA&auto=1&notour=1&day=0', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__office?.ready(), { timeout: 40000 });
  await page.waitForSelector('.ux-nav-cam', { timeout: 20000 }).catch(() => {});
  await sleep(1200);
  return { ctx, page };
}
const measure = (page) => page.evaluate(() => {
  const rect = (sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    return { x: r.x, y: r.y, w: r.width, h: r.height, right: r.right, bottom: r.bottom,
      display: cs.display, visibility: cs.visibility, text: (el.textContent || '').trim().slice(0, 60) };
  };
  return {
    vw: innerWidth, vh: innerHeight,
    cam: rect('.ux-nav-cam'), topbar: rect('#topbar'),
    hide: rect('.ux-nav-top-toggle'), dock: rect('#dock'),
    useBtn: rect('#interact-btn'), voice: rect('.ux-av-toolbar'),
    prompt: rect('#interact-prompt'), feed: rect('#feed-btn'),
    roster: rect('.ux-av-roster'), controls: rect('#controls'),
    zoomText: document.querySelector('.ux-nav-zoom-pct')?.textContent || '',
  };
});
const overlaps = (a, b) => !!a && !!b && a.display !== 'none' && b.display !== 'none' &&
  a.x < b.right - 2 && b.x < a.right - 2 && a.y < b.bottom - 2 && b.y < a.bottom - 2;
const visible = (r) => !!r && r.display !== 'none' && r.visibility !== 'hidden' && r.w > 0 && r.h > 0;

try {
  // ---- mobile 390 (Amir's screenshot class) ----
  {
    const { ctx, page } = await openOffice(
      { width: 390, height: 844, isMobile: true, hasTouch: true }, 'mobile');
    // Open the Map/Hide toggle like Amir's screenshot.
    await page.evaluate(() => document.querySelector('.ux-nav-top-toggle')?.click());
    await sleep(500);
    let m = await measure(page);
    console.log('mobile measure', JSON.stringify(m));
    check('mobile zoom pill visible at 134%', visible(m.cam) && m.zoomText === '134%', m.zoomText);
    check('mobile zoom pill at top (y<130, not centre)', m.cam && m.cam.y < 130 && m.cam.bottom < m.vh * 0.25,
      m.cam ? `y=${Math.round(m.cam.y)} h=${Math.round(m.cam.h)}` : 'missing');
    check('mobile zoom pill compact (w<=196,h<=54)', m.cam && m.cam.w <= 196 && m.cam.h <= 54,
      m.cam ? `${Math.round(m.cam.w)}x${Math.round(m.cam.h)}` : 'missing');
    check('mobile zoom clear of topbar/Hide/TOOLS dock',
      !overlaps(m.cam, m.topbar) && !overlaps(m.cam, m.hide) && !overlaps(m.cam, m.dock));
    check('mobile USE button absent', !visible(m.useBtn));
    check('mobile Voice tools absent', !visible(m.voice));
    check('mobile hear roster clear of zoom pill', !overlaps(m.cam, m.roster));
    await page.screenshot({ path: path.join(out, 'mobile-zoom-top.png') });
    // Buttons actually work: + then - then % reset.
    const clickBtn = (label) => page.evaluate((l) => {
      const b = [...document.querySelectorAll('.ux-nav-cam button')]
        .find((x) => (x.getAttribute('aria-label') || x.title || x.textContent).includes(l));
      b?.click();
    }, label);
    await clickBtn('Zoom in'); await sleep(250);
    m = await measure(page);
    check('mobile zoom-in raises %', parseInt(m.zoomText) > 134, m.zoomText);
    await clickBtn('Zoom out'); await sleep(250);
    m = await measure(page);
    check('mobile zoom-out lowers %', parseInt(m.zoomText) <= 134, m.zoomText);
    await clickBtn('Reset zoom'); await sleep(250);
    m = await measure(page);
    check('mobile % resets to 100%', m.zoomText === '100%', m.zoomText);
    // Interaction prompt + feed forced visible: neither may sit centre.
    await page.evaluate(() => {
      const p = document.getElementById('interact-prompt');
      if (p) { p.textContent = 'Notice board'; p.hidden = false; }
      const f = document.getElementById('feed-btn');
      if (f) f.hidden = false;
    });
    await sleep(300);
    m = await measure(page);
    const centreBlock = (r) => visible(r) && r.x < m.vw * 0.62 && r.right > m.vw * 0.38 &&
      r.y > m.vh * 0.3 && r.bottom < m.vh * 0.82;
    check('mobile interact prompt out of play centre', !centreBlock(m.prompt),
      m.prompt ? `x=${Math.round(m.prompt.x)} y=${Math.round(m.prompt.y)}` : 'missing');
    check('mobile feed button out of play centre', !centreBlock(m.feed),
      m.feed ? `x=${Math.round(m.feed.x)} y=${Math.round(m.feed.y)}` : 'missing');
    await page.screenshot({ path: path.join(out, 'mobile-overlays.png') });
    await ctx.close();
  }
  // ---- mobile 360 narrow ----
  {
    const { ctx, page } = await openOffice(
      { width: 360, height: 740, isMobile: true, hasTouch: true }, 'mobile360');
    await page.evaluate(() => document.querySelector('.ux-nav-top-toggle')?.click());
    await sleep(500);
    const m = await measure(page);
    check('360px zoom pill top+compact+clear of Hide/TOOLS',
      visible(m.cam) && m.cam.y < 130 && m.cam.w <= 196 &&
      !overlaps(m.cam, m.hide) && !overlaps(m.cam, m.dock) && !overlaps(m.cam, m.topbar),
      m.cam ? `${Math.round(m.cam.x)},${Math.round(m.cam.y)} ${Math.round(m.cam.w)}x${Math.round(m.cam.h)}` : 'missing');
    check('360px USE/Voice absent', !visible(m.useBtn) && !visible(m.voice));
    await page.screenshot({ path: path.join(out, 'mobile360-zoom-top.png') });
    await ctx.close();
  }
  // ---- desktop ----
  {
    const { ctx, page } = await openOffice({ width: 1440, height: 900 }, 'desktop');
    const m = await measure(page);
    console.log('desktop measure', JSON.stringify(m));
    check('desktop zoom pill visible at top', visible(m.cam) && m.cam.y < 140 && m.cam.bottom < m.vh * 0.25,
      m.cam ? `y=${Math.round(m.cam.y)} ${Math.round(m.cam.w)}x${Math.round(m.cam.h)}` : 'missing');
    check('desktop zoom clear of topbar/dock/roster',
      !overlaps(m.cam, m.topbar) && !overlaps(m.cam, m.dock) && !overlaps(m.cam, m.roster));
    check('desktop USE button absent', !visible(m.useBtn));
    check('desktop Voice tools absent', !visible(m.voice));
    await page.screenshot({ path: path.join(out, 'desktop-zoom-top.png') });
    await ctx.close();
  }
  check('zero console errors', errors.length === 0, errors.slice(0, 3).join(' | '));
} finally {
  await browser.close();
  server?.kill('SIGTERM');
}
console.log(fails ? `ZOOM-TOP QA: ${fails} FAIL` : 'ZOOM-TOP QA: ALL PASS');
process.exit(reportOnly ? 0 : (fails ? 1 : 0));
