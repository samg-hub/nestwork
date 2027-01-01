// QA: simple entry (logo, name, title, Enter — no character picker) and
// in-game customization (Tools -> Customize), look persistence, returning
// user keeps saved avatar/look, new user gets defaults.
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(ROOT, 'work/entry-simple/after'); fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const errors = []; let fails = 0;
const check = (n, ok, x = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (x ? ' — ' + x : '')); if (!ok) fails++; };

const port = 8831, base = `http://127.0.0.1:${port}`;
const server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
  { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
for (let i = 0; i < 50; i++) { try { const r = await fetch(base + '/health'); if (r.ok) break; } catch (_) {} await sleep(200); }

const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--mute-audio', '--force-device-scale-factor=1'] });

async function entryAudit(p, tag) {
  return p.evaluate(() => {
    const vis = (el) => !!el && !el.hidden && el.getClientRects().length > 0 &&
      getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden';
    const login = document.querySelector('#login');
    const text = login ? login.innerText : '';
    const card = document.querySelector('.login-card')?.getBoundingClientRect();
    return {
      logo: document.querySelector('#login img.entry-logo')?.getAttribute('src') || '',
      name: vis(document.querySelector('#name-input')),
      title: vis(document.querySelector('#title-input')),
      enter: vis(document.querySelector('#join-btn')),
      picker: !!document.querySelector('#avatar-picker, .avatar-opt, #avatar-label'),
      shuffle: /shuffle/i.test(text),
      preview: !!document.querySelector('.ux-entry-preview, .ux-entry-plate'),
      clutter: !!document.querySelector('.ux-entry-chip, .ux-entry-quick, .ux-entry-tour, .ux-entry-ready, .login-decor, .login-hint'),
      pickText: /pick your avatar/i.test(text),
      cardFits: !!card && card.top >= -1 && card.bottom <= innerHeight + 1,
      nameValue: document.querySelector('#name-input')?.value || '',
      titleValue: document.querySelector('#title-input')?.value || '',
    };
  }).then((a) => {
    check(tag + ' entry logo PNG', a.logo.endsWith('logo-mark.png'), a.logo);
    check(tag + ' entry name/title/enter visible', a.name && a.title && a.enter, JSON.stringify(a));
    check(tag + ' entry has no character picker', !a.picker && !a.pickText);
    check(tag + ' entry has no shuffle/preview/clutter', !a.shuffle && !a.preview && !a.clutter);
    check(tag + ' entry card fits viewport', a.cardFits);
    return a;
  });
}

for (const [tag, vp] of [['mobile', { width: 390, height: 844, isMobile: true, hasTouch: true }],
                         ['desktop', { width: 1440, height: 900 }]]) {
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
  p.on('console', (m) => { if (m.type() === 'error') errors.push(tag + ' ' + m.text()); });
  p.on('pageerror', (e) => errors.push(tag + ' ' + e.message));
  await p.setViewport(vp);
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await p.waitForFunction(() => window.__bootLoader, { timeout: 20000 });
  await sleep(1400);
  await entryAudit(p, tag);
  await p.screenshot({ path: path.join(out, `entry-${tag}.png`) });

  if (tag === 'mobile') {
    // New user: join with defaults, customize inside the game.
    await p.type('#name-input', 'Entry QA');
    await p.type('#title-input', 'Tester');
    await p.click('#join-btn');
    await p.waitForFunction(() => window.__office?.ready?.(), { timeout: 30000 });
    await sleep(1200);
    const before = await p.evaluate(() => ({ me: window.__office.me(), look: window.__office.look() }));
    check('new user default avatar', before.me?.avatar === 0, JSON.stringify(before.me?.avatar));
    // Tools -> Customize (easily accessible inside the game)
    await p.evaluate(() => document.querySelector('.ux-mobile-dock-toggle')?.click());
    await sleep(500);
    const dockBtn = await p.evaluate(() => {
      const b = document.querySelector('[data-dock="avatar-customizer"]');
      return b ? { label: b.getAttribute('aria-label'), visible: b.getClientRects().length > 0 } : null;
    });
    check('in-game Customize in Tools', !!dockBtn && dockBtn.visible, JSON.stringify(dockBtn));
    await p.evaluate(() => document.querySelector('[data-dock="avatar-customizer"]')?.click());
    await sleep(900);
    const open = await p.evaluate(() => document.querySelector('.hac-backdrop')?.classList.contains('hac-open'));
    check('customizer opens in game (mobile)', !!open);
    await p.screenshot({ path: path.join(out, 'customizer-mobile.png') });
    // Change look via a preset, then Done.
    await p.evaluate(() => document.querySelectorAll('.hac-preset')[2]?.click());
    await sleep(600);
    await p.evaluate(() => document.querySelector('.hac-done')?.click());
    await sleep(600);
    const saved = await p.evaluate(() => ({
      look: window.__office.look(),
      stored: JSON.parse(localStorage.getItem('hamneshin-look') || 'null'),
    }));
    check('look change saved', !!saved.stored && JSON.stringify(saved.look) ===
      JSON.stringify(Object.fromEntries(Object.entries(saved.stored).filter(([k]) => k !== 'title'))),
      JSON.stringify(saved.stored));
    // Reload: entry is simple again, name/title prefilled, look persists on rejoin.
    await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
    await sleep(1400);
    const back = await entryAudit(p, 'returning');
    check('returning name/title prefilled', back.nameValue === 'Entry QA' && back.titleValue === 'Tester',
      back.nameValue + '/' + back.titleValue);
    await p.click('#join-btn');
    await p.waitForFunction(() => window.__office?.ready?.(), { timeout: 30000 });
    await sleep(800);
    const after = await p.evaluate(() => window.__office.look());
    check('returning look persists', JSON.stringify(after) === JSON.stringify(saved.look),
      JSON.stringify(after));
  }
  await ctx.close();
}

// Returning user with a previously picked base avatar keeps it.
{
  const ctx = await browser.createBrowserContext(); const p = await ctx.newPage();
  p.on('pageerror', (e) => errors.push('returning-avatar ' + e.message));
  await p.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await p.evaluate(() => {
    localStorage.setItem('hamneshin-name', 'Old Timer');
    localStorage.setItem('hamneshin-avatar', '5');
  });
  await p.goto(base + '/', { waitUntil: 'domcontentloaded' });
  await sleep(1400);
  await p.click('#join-btn');
  await p.waitForFunction(() => window.__office?.ready?.(), { timeout: 30000 });
  const me = await p.evaluate(() => window.__office.me());
  check('returning base avatar kept', me?.avatar === 5, JSON.stringify(me?.avatar));
  await ctx.close();
}

check('zero console errors', errors.length === 0, errors.join(' | '));
await browser.close(); server.kill();
console.log(fails ? `FAILURES ${fails}` : 'ALL PASS');
process.exit(fails ? 1 : 0);
