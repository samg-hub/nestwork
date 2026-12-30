#!/usr/bin/env node
// Nestwork visual QA v2 — screenshots of zones and panels + a before/after comparison page.
// Usage: node tools/visual-qa.mjs [baseUrl] [outDir]
//   Defaults: http://127.0.0.1:8791 and work/qa2
// If the local server is not up on baseUrl, it starts tools/local-server.mjs itself
// and at the end closes only that one (an already-running server stays untouched).
// Joins with ?name&auto=1&notour=1&day=0 and teleports via the window.__office hook (tools/qa.mjs pattern).
// Resilient to the v2 UI under construction: every step has retry/wait; a missing step
// (e.g. a customizer panel that has not landed yet) is reported skipped/partial, not a crash.
// Output: table of files and dimensions on stdout + JSON summary at the end; logs on stderr.
// exit: 0=all core steps captured (a missing optional panel is fine),
//       1=a core step failed, 2=fatal error (browser/server did not come up).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch {
  puppeteer = require(path.join(os.homedir(), 'workspace/tools/shot/node_modules/puppeteer-core'));
}
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, '..');
const baseUrl = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/+$/, '');
const outDir = path.resolve((process.argv[3] || path.join(PROJECT, 'work/qa2')).replace(/^~(?=\/)/, os.homedir()));
const beforeDir = fs.existsSync(path.join(path.dirname(outDir), 'before'))
  ? path.join(path.dirname(outDir), 'before')
  : path.join(PROJECT, 'work/before');
// A separate room per run so it does not mix with real users/parallel QAs (v1 ignores this parameter).
const ROOM = `visual-qa-${Date.now().toString(36)}`.slice(0, 24);

// v2 map zones (contract: 64x44) — teleport point near the center of each zone.
const ZONES = [
  { id: 'desktop-lobby', label: 'Desktop — Lobby', x: 12, y: 36, before: 'desktop.png' },
  { id: 'meeting', label: 'Meeting room', x: 56, y: 6, before: 'meeting.png' },
  { id: 'cafe', label: 'Cafe', x: 43, y: 20 },
  { id: 'terrace', label: 'Terrace and yard', x: 37, y: 36 },
  { id: 'library', label: 'Library', x: 22, y: 6 },
  { id: 'game-room', label: 'Game room', x: 8, y: 20 },
];

const steps = [];        // {id, label, status: ok|partial|skipped|failed, file, width, height, bytes, note, me}
const consoleErrors = [];
const startedAt = Date.now();
const log = (...a) => console.error('[visual-qa]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeoutMs, pollMs = 300) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 <= timeoutMs) {
    try {
      const v = await fn();
      if (v) return { ok: true, value: v, waitedMs: Date.now() - t0 };
      last = v ?? last;
    } catch (e) { last = `error: ${e.message}`; }
    await sleep(pollMs);
  }
  return { ok: false, value: null, last, waitedMs: Date.now() - t0 };
}

// PNG dimensions from the IHDR header, no dependencies.
function pngInfo(file) {
  const buf = fs.readFileSync(file);
  const isPng = buf.length > 24 && buf.toString('hex', 0, 8) === '89504e470d0a1a0a';
  return {
    bytes: buf.length,
    width: isPng ? buf.readUInt32BE(16) : null,
    height: isPng ? buf.readUInt32BE(20) : null,
  };
}

function record(step) {
  steps.push(step);
  const dim = step.width ? `${step.width}×${step.height}` : '—';
  log(step.status.toUpperCase(), step.id, step.file || '', dim, step.bytes ? `${step.bytes}B` : '', step.note ? `— ${step.note}` : '');
  return step;
}

// ---------- local server ----------
async function serverUp() {
  try {
    const r = await fetch(baseUrl + '/', { signal: AbortSignal.timeout(1500) });
    return r.status < 500;
  } catch { return false; }
}
async function ensureServer() {
  if (await serverUp()) { log('server already up on', baseUrl, '; using it'); return null; }
  const u = new URL(baseUrl);
  if (!['127.0.0.1', 'localhost', '::1'].includes(u.hostname)) {
    throw new Error(`Server on ${baseUrl} is not up and is not local; not starting it myself`);
  }
  const port = u.port || '8791';
  log('server is not up; running tools/local-server.mjs on port', port);
  const child = spawn(process.execPath, [path.join(HERE, 'local-server.mjs')], {
    cwd: PROJECT, env: { ...process.env, PORT: port }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let tail = '';
  child.stdout.on('data', (d) => { tail = (tail + d).slice(-2000); });
  child.stderr.on('data', (d) => { tail = (tail + d).slice(-2000); });
  const up = await waitFor(serverUp, 12000, 400);
  if (!up.ok) {
    child.kill('SIGTERM');
    throw new Error(`Local server did not come up. Last output:\n${tail}`);
  }
  log('local server is up (pid', child.pid + ')');
  return child;
}

// ---------- __office hook and joining ----------
async function meOf(page) {
  return page.evaluate(async () => {
    const o = window.__office;
    if (!o || typeof o.me !== 'function') return null;
    try { return await o.me(); } catch { return null; }
  }).catch(() => null);
}
function normMe(me) {
  if (!me || typeof me !== 'object') return null;
  const x = Array.isArray(me) ? me[0] : (me.x ?? me.pos?.x);
  const y = Array.isArray(me) ? me[1] : (me.y ?? me.pos?.y);
  return Number.isFinite(x) && Number.isFinite(y) ? { x, y, zone: me.zone ?? null, name: me.name ?? null } : null;
}
async function waitJoined(page, timeoutMs = 20000) {
  return waitFor(async () => {
    const me = normMe(await meOf(page));
    return me || null;
  }, timeoutMs);
}
function watchConsole(page, label) {
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push({ page: label, text: msg.text().slice(0, 300) });
  });
  page.on('pageerror', (err) => consoleErrors.push({ page: label, text: String(err?.message || err).slice(0, 300) }));
}
async function newContext(browser) {
  return browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext();
}
async function grantMedia(context) {
  try { await context.overridePermissions(new URL(baseUrl).origin, ['camera', 'microphone']); } catch { /* fake headless is enough */ }
}
const joinUrl = (name, avatar) =>
  `${baseUrl}/?name=${encodeURIComponent(name)}&avatar=${avatar}&auto=1&notour=1&day=0&room=${ROOM}`;

// Join with one full retry (a UI under construction may be ready late).
async function joinPage(page, name, avatar) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.goto(joinUrl(name, avatar), { waitUntil: 'domcontentloaded', timeout: 30000 }).catch((e) => log('goto:', e.message));
    const joined = await waitJoined(page, attempt === 1 ? 20000 : 15000);
    if (joined.ok) return joined.value;
    log(`join ${name} attempt ${attempt} failed; last=${JSON.stringify(joined.last)}`);
  }
  return null;
}

// Teleport + position verification; if it does not reach the target (e.g. the v2 map is not active yet) returns a note.
async function teleportChecked(page, x, y) {
  let me = null;
  for (let attempt = 1; attempt <= 2; attempt++) {
    await page.evaluate(async (tx, ty) => { await window.__office.teleport(tx, ty); }, x, y).catch(() => {});
    await sleep(500);
    me = normMe(await meOf(page));
    if (me && Math.hypot(me.x - x, me.y - y) <= 2.5) return { me, reached: true };
  }
  return { me, reached: false };
}

async function shot(page, file) {
  const p = path.join(outDir, file);
  await page.screenshot({ path: p });
  return { file, ...pngInfo(p) };
}

// Finding a button by English text/aria (qa.mjs pattern, not fragile classes).
function findClickableInPage(keywords) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.innerText, el.textContent]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const els = [...document.querySelectorAll('button, [role="button"], a')].filter(visible);
  let best = null, bestScore = -1;
  for (const el of els) {
    const text = label(el);
    const low = text.toLowerCase();
    for (let i = 0; i < keywords.length; i++) {
      if (!low.includes(keywords[i].toLowerCase())) continue;
      let score = (keywords.length - i) * 100 - Math.min(text.length, 80);
      if (el.tagName === 'BUTTON') score += 10;
      if (score > bestScore) { bestScore = score; best = el; }
      break;
    }
  }
  return best;
}
async function clickByKeywords(page, keywords) {
  const handle = await page.evaluateHandle(findClickableInPage, keywords).catch(() => null);
  const el = handle?.asElement?.() || null;
  if (!el) { if (handle) await handle.dispose().catch(() => {}); return null; }
  const label = await el.evaluate((e) => (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || '')
    .replace(/\s+/g, ' ').trim().slice(0, 60)).catch(() => '');
  await el.click().catch(() => {});
  await sleep(800);
  return label || '(unlabeled)';
}
async function pageHasText(page, needles) {
  return page.evaluate((ns) => {
    const t = document.body?.innerText || '';
    return ns.filter((n) => t.toLowerCase().includes(n.toLowerCase()));
  }, needles).catch(() => []);
}
// A possible v2 hook on __office (e.g. openAvatar/openCollab) is called if it exists.
async function tryOfficeHook(page, names) {
  return page.evaluate(async (ns) => {
    const o = window.__office || {};
    for (const n of ns) {
      if (typeof o[n] === 'function') { try { await o[n](); return n; } catch { /* next */ } }
    }
    return null;
  }, names).catch(() => null);
}

// ---------- before/after comparison page ----------
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function relFromOut(abs) {
  return path.relative(outDir, abs).split(path.sep).join('/');
}
function buildCompare() {
  const beforeFiles = fs.existsSync(beforeDir)
    ? fs.readdirSync(beforeDir).filter((f) => /\.png$/i.test(f)).sort() : [];
  const beforeInfo = new Map(beforeFiles.map((f) => [f, { file: f, ...pngInfo(path.join(beforeDir, f)) }]));
  const byId = new Map(steps.map((s) => [s.id, s]));
  const pairs = [];
  const usedBefore = new Set();
  for (const z of [...ZONES, { id: 'mobile', label: 'Mobile', before: 'mobile.png' }]) {
    const after = byId.get(z.id);
    const before = z.before ? beforeInfo.get(z.before) : null;
    if (before) usedBefore.add(z.before);
    if (after?.file || before) pairs.push({ label: z.label, before, after: after?.file ? after : null, note: after?.note || '' });
  }
  const extraAfter = steps.filter((s) => s.file && !pairs.some((p) => p.after?.file === s.file));
  const extraBefore = beforeFiles.filter((f) => !usedBefore.has(f)).map((f) => beforeInfo.get(f));
  const fig = (info, src, caption) => info
    ? `<figure><figcaption>${esc(caption)} — ${esc(info.file)} (${info.width}x${info.height}, ${Math.round(info.bytes / 1024)}KB)</figcaption><a href="${esc(src)}"><img loading="lazy" src="${esc(src)}" alt="${esc(caption)}"></a></figure>`
    : `<figure class="missing"><figcaption>${esc(caption)}</figcaption><div>Not available</div></figure>`;
  const pairHtml = pairs.map((p) => `
  <section><h2>${esc(p.label)}</h2>${p.note ? `<p class="note">${esc(p.note)}</p>` : ''}
    <div class="pair">
      ${fig(p.before, p.before ? relFromOut(path.join(beforeDir, p.before.file)) : '', 'Before (v1)')}
      ${fig(p.after, p.after ? `./${p.after.file}` : '', 'After (v2)')}
    </div></section>`).join('\n');
  const gallery = (title, items, srcOf) => items.length ? `
  <section><h2>${esc(title)}</h2><div class="pair">${items.map((i) => fig(i, srcOf(i), i.label || i.file)).join('\n')}</div></section>` : '';
  const html = `<!doctype html>
<html lang="en" dir="ltr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Nestwork — visual before/after comparison v2</title>
<style>
 body{font-family:system-ui,Tahoma,sans-serif;background:#111827;color:#e5e7eb;margin:0;padding:24px}
 h1{font-size:22px} h2{font-size:17px;margin:28px 0 8px} .note{color:#fbbf24;font-size:13px}
 .pair{display:grid;grid-template-columns:1fr 1fr;gap:16px}
 @media(max-width:800px){.pair{grid-template-columns:1fr}}
 figure{margin:0;background:#1f2937;border:1px solid #374151;border-radius:12px;padding:10px}
 figcaption{font-size:13px;color:#9ca3af;margin-bottom:8px;text-align:left}
 img{width:100%;height:auto;display:block;border-radius:8px}
 .missing div{padding:48px;text-align:center;color:#6b7280}
</style></head><body>
<h1>Nestwork — visual comparison before (v1) / after (v2)</h1>
<p>Generated: ${esc(new Date(startedAt).toLocaleString('en-US'))} — source: ${esc(baseUrl)} — QA room: ${esc(ROOM)}<br>
Before is read from <code>${esc(relFromOut(beforeDir))}/</code> and after from this folder; click an image to see it full size.</p>
${pairHtml}
  ${gallery('Other v2 screenshots', extraAfter, (i) => `./${i.file}`)}
  ${gallery('Unpaired before', extraBefore, (i) => relFromOut(path.join(beforeDir, i.file)))}
</body></html>\n`;
  const file = path.join(outDir, 'compare.html');
  fs.writeFileSync(file, html);
  return { file: 'compare.html', bytes: fs.statSync(file).size, beforeFiles };
}

// ---------- scenario ----------
async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const server = await ensureServer();
  let browser;
  try {
    browser = await puppeteer.launch({
      executablePath: CHROME,
      headless: true,
      args: [
        '--no-sandbox', '--disable-dev-shm-usage',
        '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
        '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
        '--window-size=1440,900',
      ],
    });

    // ===== Desktop: zones via teleport =====
    const ctx = await newContext(browser); await grantMedia(ctx);
    const page = await ctx.newPage(); watchConsole(page, 'desktop');
    await page.setViewport({ width: 1440, height: 900 });
    const me0 = await joinPage(page, 'Alex', 1);
    if (!me0) {
      for (const z of ZONES) record({ id: z.id, label: z.label, status: 'failed', note: 'desktop join failed (__office.me never arrived)' });
    } else {
      await sleep(1200); // let rendering and textures settle
      for (const z of ZONES) {
        try {
          const { me, reached } = await teleportChecked(page, z.x, z.y);
          await sleep(900); // smooth camera transition/environment animation
          const info = await shot(page, `${z.id}.png`);
          record({
            id: z.id, label: z.label, ...info, me,
            status: reached ? 'ok' : 'partial',
            note: reached
              ? `position (${me.x.toFixed(1)},${me.y.toFixed(1)}) zone=${me.zone}`
              : `did not reach (${z.x},${z.y}); actual position (${me?.x?.toFixed(1)},${me?.y?.toFixed(1)}) zone=${me?.zone} — is the v2 map not active yet?`,
          });
        } catch (e) {
          record({ id: z.id, label: z.label, status: 'failed', note: e.message });
        }
      }
    }

    // ===== Avatar customizer (optional: may still be under construction) =====
    try {
      let how = me0 ? await tryOfficeHook(page, ['openAvatarCustomizer', 'openAvatar', 'openLook', 'customizeAvatar']) : null;
      if (!how && me0) {
        const label = await clickByKeywords(page, ['customize avatar', 'customize', 'my look', 'my avatar', 'change look', 'avatar']);
        if (label) how = `button "${label}"`;
      }
      await sleep(600);
      const found = await pageHasText(page, ['hair color', 'skin color', 'hair style', 'glasses', 'hat', 'headphones', 'bow tie', 'customize', 'preview']);
      if (how && found.length) {
        const info = await shot(page, 'avatar-customizer.png');
        record({ id: 'avatar-customizer', label: 'Avatar customizer', ...info, status: 'ok', note: `opened with ${how}; markers: ${found.join(', ')}` });
        await page.keyboard.press('Escape').catch(() => {});
        await sleep(400);
      } else {
        // fallback: login page (avatar choice) in a separate context — with an honest partial label.
        const ctxLogin = await newContext(browser);
        const login = await ctxLogin.newPage(); watchConsole(login, 'login');
        await login.setViewport({ width: 1440, height: 900 });
        await login.goto(baseUrl + '/', { waitUntil: 'domcontentloaded', timeout: 30000 }).catch(() => {});
        await sleep(1500);
        const label = await clickByKeywords(login, ['customize', 'change look']);
        await sleep(600);
        const foundLogin = await pageHasText(login, ['hair color', 'skin color', 'hair style', 'customize']);
        const info = await shot(login, 'avatar-customizer.png');
        record({
          id: 'avatar-customizer', label: 'Avatar customizer', ...info,
          status: foundLogin.length ? 'ok' : 'partial',
          note: foundLogin.length
            ? `opened on the login page${label ? ` with "${label}"` : ''}; markers: ${foundLogin.join(', ')}`
            : 'v2 customizer panel not found; screenshot is the current login/avatar-choice page',
        });
        await ctxLogin.close().catch(() => {});
      }
    } catch (e) {
      record({ id: 'avatar-customizer', label: 'Avatar customizer', status: 'skipped', note: e.message });
    }

    // ===== Collaboration/video: second user nearby in the studio + fake mic/camera + collaboration panel =====
    try {
      if (!me0) throw new Error('main user has not joined');
      const ctxB = await newContext(browser); await grantMedia(ctxB);
      const pageB = await ctxB.newPage(); watchConsole(pageB, 'userB');
      await pageB.setViewport({ width: 1280, height: 800 });
      const meB = await joinPage(pageB, 'Maya', 2);
      if (!meB) throw new Error('second user did not join');
      // v2 collaboration studio (49,13,14,14); if the map is old, both get a shared point so video forms.
      const a = await teleportChecked(page, 56, 20);
      const b = await teleportChecked(pageB, 57.5, 20);
      if (!a.reached || !b.reached) {
        await teleportChecked(page, 24, 26.5);
        await teleportChecked(pageB, 25.5, 26.5);
      }
      for (const p of [page, pageB]) {
        await clickByKeywords(p, ['microphone', 'mic']);
        await clickByKeywords(p, ['camera', 'video']);
      }
      const video = await waitFor(async () => page.evaluate(() => {
        const vs = [...document.querySelectorAll('video')].filter((v) => v.srcObject && v.videoWidth > 0);
        return vs.length ? vs.length : null;
      }).catch(() => null), 15000, 500);
      let how = await tryOfficeHook(page, ['openCollab', 'openWhiteboard', 'openBoard', 'openTasks']);
      if (!how) {
        const label = await clickByKeywords(page, ['collaboration', 'whiteboard', 'task board', 'tasks', 'collab']);
        if (label) how = `button "${label}"`;
      }
      await sleep(900);
      const found = await pageHasText(page, ['whiteboard', 'tasks', 'poll', 'pomodoro', 'meeting notes', 'collaboration']);
      const info = await shot(page, 'collab-video.png');
      const okPanel = !!how && found.length > 0;
      record({
        id: 'collab-video', label: 'Collaboration/video panel', ...info,
        status: okPanel && video.ok ? 'ok' : 'partial',
        note: [
          video.ok ? `${video.value} active videos` : 'no active video seen within 15 seconds (headless ICE?)',
          okPanel ? `panel opened with ${how}; markers: ${found.join(', ')}` : 'v2 collaboration panel not found/opened; screenshot is the video/office state',
        ].join('; '),
      });
      await ctxB.close().catch(() => {});
    } catch (e) {
      record({ id: 'collab-video', label: 'Collaboration/video panel', status: 'skipped', note: e.message });
    }
    await ctx.close().catch(() => {});

    // ===== Mobile 390x844 =====
    try {
      const ctxM = await newContext(browser); await grantMedia(ctxM);
      const mobile = await ctxM.newPage(); watchConsole(mobile, 'mobile');
      await mobile.emulate({
        viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      });
      const meM = await joinPage(mobile, 'Maya', 2);
      await sleep(1200);
      const info = await shot(mobile, 'mobile.png');
      const overflow = await mobile.evaluate(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0),
      })).catch(() => null);
      record({
        id: 'mobile', label: 'Mobile — Lobby', ...info, me: meM,
        status: meM ? 'ok' : 'partial',
        note: `${meM ? `joined (${meM.x.toFixed(1)},${meM.y.toFixed(1)})` : 'mobile join not confirmed'}; horizontal overflow: ${overflow ? `${overflow.scrollWidth}/${overflow.innerWidth}` : 'unknown'}`,
      });
      await ctxM.close().catch(() => {});
    } catch (e) {
      record({ id: 'mobile', label: 'Mobile — Lobby', status: 'failed', note: e.message });
    }
  } finally {
    await browser?.close().catch(() => {});
    if (server) { server.kill('SIGTERM'); log('local server started by the script was closed'); }
  }

  const compare = buildCompare();
  const coreFailed = steps.filter((s) => ['desktop-lobby', 'mobile', ...ZONES.slice(1).map((z) => z.id)].includes(s.id) && s.status === 'failed');

  console.log('\nGenerated files in ' + outDir + ':');
  for (const s of steps) {
    console.log(`  ${s.file || '(no file)'}  ${s.width ? `${s.width}x${s.height}` : '—'}  ${s.bytes ? Math.round(s.bytes / 1024) + 'KB' : ''}  [${s.status}] ${s.label}`);
  }
  console.log(`  ${compare.file}  —  ${Math.round(compare.bytes / 1024)}KB  [ok] before/after comparison (before: ${compare.beforeFiles.join(', ') || 'none'})`);
  if (consoleErrors.length) console.log(`Console errors: ${consoleErrors.length} (in the JSON below)`);
  console.log(JSON.stringify({
    baseUrl, outDir, beforeDir, room: ROOM,
    durationMs: Date.now() - startedAt,
    pass: coreFailed.length === 0,
    steps, compare, consoleErrors: consoleErrors.slice(0, 20),
  }, null, 2));
  process.exit(coreFailed.length === 0 ? 0 : 1);
}

main().catch((e) => {
  console.log(JSON.stringify({
    baseUrl, outDir, pass: false, fatal: e.message,
    hint: 'Check the headless browser, the local server (tools/local-server.mjs) and web/dist',
    steps, consoleErrors,
  }, null, 2));
  process.exit(2);
});
