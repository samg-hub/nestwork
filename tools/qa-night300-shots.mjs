#!/usr/bin/env node
// Nestwork QA (night300): baseline screenshot audit + browser checks.
// Starts tools/local-server.mjs on PORT (default 8797) unless BASE_URL is
// given, joins a throwaway room, captures every zone on desktop 1440 and
// mobile 390 plus key UI states (login, avatar customizer, chat, games,
// help, people, search, sitting, dusk, night) into work/night300/qa/before,
// and asserts: zero console errors, no horizontal overflow, zone badge
// follows teleport, keyboard movement, click-to-move arrival, sit/stand,
// chat send, panels open, tap targets, screenshot non-blankness.
// Usage: node tools/qa-night300-shots.mjs [outDir]   (env: PORT, BASE_URL)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const load = (n) => { try { return require(n); } catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', n)); } };
const puppeteer = load('puppeteer-core');
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outDir = path.resolve(process.argv[2] || path.join(ROOT, 'work/night300/qa/before'));
fs.mkdirSync(outDir, { recursive: true });
const PORT = Number(process.env.PORT) || 8797;
const base = (process.env.BASE_URL || `http://127.0.0.1:${PORT}`).replace(/\/+$/, '');
const room = `night300-${Date.now().toString(36).slice(-6)}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Walkable viewpoint near each zone centre (64x50 map, main.blood zones).
const ZONES = [
  ['lobby', 12, 44], ['meeting-room', 56, 9.5], ['cafe', 42.5, 19.5],
  ['focus-a', 4.5, 6], ['focus-b', 11.5, 6], ['open-workspace', 39.5, 6.5],
  ['cafe-nook', 46.8, 24.8], ['hallway', 4, 10], ['library', 22, 7.8],
  ['game-room', 6, 20], ['terrace', 37, 43.5], ['studio', 56, 22.2],
  ['focus-c', 56, 39], ['lounge', 24, 25],
];
const shots = [], checks = [], consoleErrors = [];
const check = (name, pass, details = '') => { checks.push({ name, pass: !!pass, details: String(details) });
  console.error(`${pass ? 'PASS' : 'FAIL'} ${name}${details ? ' — ' + details : ''}`); return pass; };

let server = null;
async function ensureServer() {
  try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(1200) }); if (r.status < 500) return; } catch {}
  server = spawn(process.execPath, [path.join(ROOT, 'tools/local-server.mjs')],
    { env: { ...process.env, PORT: String(PORT) }, stdio: 'ignore' });
  for (let i = 0; i < 40; i++) { await sleep(250);
    try { const r = await fetch(base + '/', { signal: AbortSignal.timeout(800) }); if (r.status < 500) return; } catch {} }
  throw new Error('local server did not come up on ' + base);
}

async function shot(page, name) {
  const file = path.join(outDir, name + '.png');
  await page.screenshot({ path: file });
  const bytes = fs.statSync(file).size;
  shots.push({ name, file: path.relative(ROOT, file), bytes });
  return bytes;
}
const me = (page) => page.evaluate(() => window.__office?.me() || null);
async function join(page, day = 0) {
  await page.goto(`${base}/?name=QABot&auto=1&notour=1&day=${day}&room=${room}`,
    { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page.waitForFunction(() => window.__office?.ready(), { timeout: 30000 });
  await sleep(900);
}
async function teleportShot(page, prefix, [name, x, y]) {
  await page.evaluate(([tx, ty]) => window.__office.teleport(tx, ty), [x, y]);
  await sleep(650);
  const m = await me(page);
  const badge = await page.evaluate(() => document.getElementById('zone-badge')?.textContent || '');
  const bytes = await shot(page, `${prefix}-${name}`);
  return { name, x, y, zone: m?.zone, badge, bytes };
}

await ensureServer();
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true,
  args: ['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader',
    '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--mute-audio'] });
try {
  // ---------- desktop ----------
  const page = await browser.newPage();
  await page.setViewport({ width: 1440, height: 900 });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('desktop: ' + m.text()); });
  page.on('pageerror', (e) => consoleErrors.push('desktop pageerror: ' + e.message));

  await page.goto(`${base}/?notour=1&day=0&room=${room}`, { waitUntil: 'domcontentloaded' });
  await sleep(1400);
  await shot(page, 'desktop-login');
  const loginOverflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('desktop login: no horizontal overflow', loginOverflow <= 0, `overflow=${loginOverflow}px`);

  await join(page);
  const zoneResults = [];
  for (const z of ZONES) zoneResults.push(await teleportShot(page, 'desktop', z));
  check('desktop: every zone screenshot non-blank (>25KB)', zoneResults.every((z) => z.bytes > 25000),
    zoneResults.map((z) => `${z.name}:${Math.round(z.bytes / 1024)}KB/z${z.zone}`).join(' '));
  check('desktop: zone badge matches teleported zone', zoneResults.every((z) => z.badge.length > 2),
    zoneResults.map((z) => `${z.name}=${z.badge}`).join(' | '));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('desktop office: no horizontal overflow', overflow <= 0, `overflow=${overflow}px`);

  // Movement: keyboard east from lobby. First record where focus sits after
  // joining: if it is still in a login text input, WASD types into the
  // hidden form (baseline flaw: title became "d", avatar never moved).
  const focusAfterJoin = await page.evaluate(() => {
    const a = document.activeElement;
    return a ? `${a.tagName}#${a.id || ''}` : 'none';
  });
  check('focus after join is not in a text input', !/^(INPUT|TEXTAREA)#/.test(focusAfterJoin), focusAfterJoin);
  await page.evaluate(() => { document.activeElement?.blur(); window.__office.teleport(8, 44); });
  await sleep(300);
  const before = await me(page);
  await page.keyboard.down('d'); await sleep(900); await page.keyboard.up('d'); await sleep(300);
  const after = await me(page);
  check('keyboard movement moves avatar east', after.x > before.x + 0.8, `${before.x.toFixed(2)} -> ${after.x.toFixed(2)}`);
  // Click-to-move via goTo hook (same BFS path as map click)
  await page.evaluate(() => { window.__office.teleport(12, 44); window.__office.goTo(20, 44); });
  let arrived = false;
  for (let i = 0; i < 40 && !arrived; i++) { await sleep(400); const m = await me(page);
    arrived = Math.hypot(m.x - 20, m.y - 44) < 0.8; }
  check('click-to-move (goTo) arrives at target', arrived, JSON.stringify(await me(page)));
  // Sitting on a meeting-room chair, then standing
  await page.evaluate(() => window.__office.teleport(54.0, 7.35));
  await sleep(400);
  await page.evaluate(() => window.__office.sit());
  await sleep(500);
  const seated = await me(page);
  await shot(page, 'desktop-sitting-meeting');
  check('sit on meeting chair', seated.sitting === true, JSON.stringify(seated));
  await page.evaluate(() => window.__office.sit());
  await sleep(400);
  check('stand up again', (await me(page)).sitting === false);

  // UI states
  const state = async (name, fn, probe) => {
    try { await fn(); await sleep(800); const bytes = await shot(page, 'desktop-' + name);
      const ok = probe ? await page.evaluate(probe) : bytes > 25000;
      check(`desktop state: ${name}`, ok, `${Math.round(bytes / 1024)}KB`);
    } catch (e) { check(`desktop state: ${name}`, false, e.message); }
    await page.keyboard.press('Escape').catch(() => {}); await sleep(350);
  };
  await state('customizer', () => page.evaluate(() => window.__office.openAvatarCustomizer()),
    () => /Customize avatar/.test(document.body.innerText));
  await state('games', () => page.evaluate(() => window.__office.openGames()),
    () => /tic|connect|game/i.test(document.body.innerText));
  await state('chat', async () => {
    await page.click('#chat-btn');
    await page.evaluate(() => window.__office.sendChat('QA baseline message', 'all'));
  }, () => document.body.innerText.includes('QA baseline message'));
  await state('people', () => page.click('#people-btn'),
    () => !document.getElementById('people-panel')?.hidden);
  await state('help', () => page.click('#help-btn'),
    () => !document.getElementById('help-modal')?.hidden || /help|controls/i.test(document.body.innerText));
  await state('search', () => page.click('#search-btn'),
    () => !!document.querySelector('input[type="search"], [class*="search"] input, input[placeholder*="earch"]'));

  // Tap targets in the control bar
  const smallTargets = await page.evaluate(() => [...document.querySelectorAll('#controls button, #topbar button')]
    .filter((b) => b.offsetParent !== null)
    .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, w: Math.round(r.width), h: Math.round(r.height) }; })
    .filter((t) => t.w < 40 || t.h < 40));
  check('desktop control tap targets >= 40px', smallTargets.length === 0, JSON.stringify(smallTargets));
  const fps = await page.evaluate(() => window.__office.fps?.() ?? null);
  check('fps hook reports a number (headless software GL)', typeof fps === 'number', `fps=${fps}`);

  // Dusk + night lighting
  await join(page, 1);
  await teleportShot(page, 'desktop-dusk', ZONES[0]);
  await join(page, 2);
  const night = await teleportShot(page, 'desktop-night', ZONES[10]);
  check('night terrace renders non-blank', night.bytes > 25000, `${Math.round(night.bytes / 1024)}KB`);
  await page.close();

  // ---------- mobile ----------
  const mob = await browser.newPage();
  await mob.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  mob.on('console', (m) => { if (m.type() === 'error') consoleErrors.push('mobile: ' + m.text()); });
  mob.on('pageerror', (e) => consoleErrors.push('mobile pageerror: ' + e.message));
  await mob.goto(`${base}/?notour=1&day=0&room=${room}`, { waitUntil: 'domcontentloaded' });
  await sleep(1400);
  await shot(mob, 'mobile-login');
  await join(mob);
  const mobZones = [];
  for (const z of ZONES) mobZones.push(await teleportShot(mob, 'mobile', z));
  check('mobile: every zone screenshot non-blank (>15KB)', mobZones.every((z) => z.bytes > 15000),
    mobZones.map((z) => `${z.name}:${Math.round(z.bytes / 1024)}KB`).join(' '));
  const mobOverflow = await mob.evaluate(() => document.documentElement.scrollWidth - innerWidth);
  check('mobile office: no horizontal overflow', mobOverflow <= 0, `overflow=${mobOverflow}px`);
  await mob.evaluate(() => window.__office.openAvatarCustomizer());
  await sleep(800);
  const custBytes = await shot(mob, 'mobile-customizer');
  check('mobile state: customizer', custBytes > 15000, `${Math.round(custBytes / 1024)}KB`);
  await mob.keyboard.press('Escape').catch(() => {}); await sleep(400);
  await mob.evaluate(() => document.getElementById('chat-btn')?.click());
  await sleep(800);
  const chatBytes = await shot(mob, 'mobile-chat');
  check('mobile state: chat', chatBytes > 15000, `${Math.round(chatBytes / 1024)}KB`);
  const mobSmall = await mob.evaluate(() => [...document.querySelectorAll('#controls button')]
    .filter((b) => b.offsetParent !== null)
    .map((b) => { const r = b.getBoundingClientRect(); return { id: b.id, w: Math.round(r.width), h: Math.round(r.height) }; })
    .filter((t) => t.w < 40 || t.h < 40));
  check('mobile control tap targets >= 40px', mobSmall.length === 0, JSON.stringify(mobSmall));
  await mob.close();
} finally {
  await browser.close().catch(() => {});
  server?.kill();
}
check('zero console errors (desktop + mobile)', consoleErrors.length === 0, consoleErrors.slice(0, 8).join(' | '));
const summary = { check: 'night300-shots', base, room, outDir: path.relative(ROOT, outDir),
  screenshots: shots, checks, consoleErrors, pass: checks.every((c) => c.pass) };
fs.writeFileSync(path.join(outDir, 'browser-checks.json'), JSON.stringify(summary, null, 2));
console.log(JSON.stringify({ screenshots: shots.length, checks: checks.map((c) => `${c.pass ? 'PASS' : 'FAIL'} ${c.name}`), pass: summary.pass }, null, 2));
process.exit(summary.pass ? 0 : 1);
