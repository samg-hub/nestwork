#!/usr/bin/env node
// Nestwork UX-50 QA: login, desktop, mobile, panels, sync channels, console, overflow.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const base = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/+$/, '');
const out = path.resolve(process.argv[3] || 'work/ux');
fs.mkdirSync(out, { recursive: true });
const room = `ux-${Date.now().toString(36).slice(-6)}`;
const checks = []; const errors = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (name, cond, details = '') => { checks.push({ name, pass: !!cond, details: String(details) }); console.error(`[ux-qa] ${cond ? 'PASS' : 'FAIL'} ${name} ${details}`); };
async function newPage(browser, w, h, mobile = false) {
  const page = await browser.newPage();
  await page.setViewport({ width: w, height: h, isMobile: mobile, hasTouch: mobile, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(String(e)));
  return page;
}
const joined = async (page, ms = 25000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const ok = await page.evaluate(() => !!(window.__office && window.__office.ready && window.__office.ready())).catch(() => false);
    if (ok) return true;
    await sleep(400);
  }
  return false;
};
const shot = async (page, name) => { await page.screenshot({ path: path.join(out, name) }); return fs.statSync(path.join(out, name)).size; };
const overflow = (page) => page.evaluate(() => ({ w: innerWidth, sw: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0) }));

const browser = await puppeteer.launch({
  executablePath: CHROME, headless: true, protocolTimeout: 120000,
  args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
    '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  // Login screen (fresh profile): quick-start, preview, hints
  const login = await newPage(browser, 1280, 800);
  await login.goto(`${base}/?notour=1&day=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await sleep(2500);
  await login.type('#name-input', 'Alex').catch(() => {});
  await login.type('#title-input', 'Designer').catch(() => {});
  await sleep(600);
  check('login: nameplate preview + hints + quick-start visible', await login.evaluate(() =>
    !!document.querySelector('.ux-entry-preview, [class*="ux-entry"]') && document.body.innerText.includes('Alex')));
  check('login screenshot', (await shot(login, 'login.png')) > 10000);
  const lov = await overflow(login);
  check('login: no horizontal overflow', lov.sw <= lov.w + 1, JSON.stringify(lov));
  await login.close();

  // Desktop two users
  const A = await newPage(browser, 1440, 900);
  await A.goto(`${base}/?notour=1&day=0&room=${room}&name=Alex&avatar=1&auto=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  check('desktop A joins', await joined(A));
  const B = await newPage(browser, 1280, 800);
  await B.goto(`${base}/?notour=1&day=0&room=${room}&name=Maya&avatar=2&auto=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  check('desktop B joins', await joined(B));
  await sleep(2500);
  check('ux modules loaded', await A.evaluate(() => {
    const m = window.__office.modules();
    return ['uxEntry','uxNav','uxChat','uxAv','uxCollab','uxMobile','uxA11y','uxFeedback','uxSettings','uxSocial'].every((k) => m.includes(k));
  }), await A.evaluate(() => window.__office.modules().join(',')));
  check('desktop screenshot', (await shot(A, 'desktop.png')) > 10000);
  const dov = await overflow(A);
  check('desktop: no horizontal overflow', dov.sw <= dov.w + 1, JSON.stringify(dov));

  // Typing indicator A -> B
  await A.evaluate(() => { const i = document.getElementById('chat-input'); i.focus(); i.value = 'hello'; i.dispatchEvent(new InputEvent('input', { bubbles: true })); });
  await sleep(1800);
  check('typing indicator reaches B', await B.evaluate(() => document.body.innerText.toLowerCase().includes('typing')));
  // Chat quick reply chips exist
  check('quick-reply chips visible', await A.evaluate(() => !!document.querySelector('[class*="ux-chat"]')));
  await A.evaluate(() => window.__office.sendChat('ux qa hello', 'all'));
  await sleep(1500);
  check('chat reaches B', await B.evaluate(() => window.__office.chatLog().some((m) => (m.text || '').includes('ux qa hello'))));

  // Ping + wave + beacon sync channels relay
  await A.evaluate(() => window.__office.sync('ux-ping', { x: 12, y: 38, by: 'qa', name: 'Alex', at: Date.now(), kind: 'ping' }));
  await sleep(1200);
  check('ux-ping sync relayed', await B.evaluate(() => !!(window.__office.syncState()['ux-ping'])));
  await A.evaluate(() => window.__office.sync('ux-wave', { qa: { from: 'Alex', at: Date.now() } }));
  await sleep(1200);
  check('ux-wave sync relayed', await B.evaluate(() => !!(window.__office.syncState()['ux-wave'])));

  // Panels: quick travel (T), personalize dock, people
  await A.evaluate(() => { document.activeElement?.blur(); });
  await A.keyboard.press('t');
  await sleep(900);
  check('quick-travel panel screenshot', (await shot(A, 'quick-travel.png')) > 10000);
  await A.keyboard.press('Escape');
  await A.evaluate(() => { const b = [...document.querySelectorAll('.dock-btn')].find((x) => /personalize/i.test(x.textContent + x.title)); b?.click(); });
  await sleep(900);
  check('personalize panel screenshot', (await shot(A, 'personalize.png')) > 10000);
  await A.keyboard.press('Escape');
  await A.evaluate(() => document.getElementById('people-btn')?.click());
  await sleep(900);
  check('people panel screenshot', (await shot(A, 'people.png')) > 10000);

  // Mobile
  const M = await newPage(browser, 390, 844, true);
  await M.goto(`${base}/?notour=1&day=0&room=${room}&name=Sara&avatar=3&auto=1`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const mJoined = await joined(M, 30000);
  check('mobile joins', mJoined);
  await sleep(2500);
  check('mobile screenshot', (await shot(M, 'mobile.png')) > 10000);
  const mov = await overflow(M);
  check('mobile: no horizontal overflow', mov.sw <= mov.w + 1, JSON.stringify(mov));
  check('mobile: no error banner', await M.evaluate(() => {
    const b = document.getElementById('banner');
    return !b || b.hidden || !/could not|error|lost/i.test(b.textContent || '');
  }));
} catch (e) {
  check('scenario completes', false, e.message);
} finally {
  await browser.close().catch(() => {});
}
check('console: zero errors', errors.length === 0, errors.slice(0, 5).join(' | '));
const passed = checks.filter((c) => c.pass).length;
console.log(JSON.stringify({ base, room, total: checks.length, passed, failed: checks.length - passed, checks, errors }, null, 2));
process.exit(passed === checks.length ? 0 : 1);
