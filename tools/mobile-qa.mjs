#!/usr/bin/env node
// Nestwork mobile QA: login scroll, dock reachability, chat coverage,
// bottom control bar, camera/mic toggles with a second peer, console errors.
//
// Usage:
//   node tools/mobile-qa.mjs [outDir] [--base http://127.0.0.1:8791] [--dist]
//
// Default: spawns tools/local-server.mjs on a free port serving a snapshot
// copy of web/ source plus web/dist/hamneshin.wasm (so un-built source edits
// are what gets tested). --dist serves web/dist instead. --base uses an
// already-running server and spawns nothing.
// Default outDir: work/mobile-fix/qa-before (relative to the project root).
// Exit code 0 only when every check passes. Prints a numeric summary and
// writes summary.json plus screenshots into outDir.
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

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const argv = process.argv.slice(2);
let baseArg = null;
let useDist = false;
let outArg = null;
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === '--base') baseArg = argv[++i];
  else if (argv[i] === '--dist') useDist = true;
  else if (!argv[i].startsWith('--')) outArg = argv[i];
}
const out = outArg ? path.resolve(outArg) : path.join(ROOT, 'work/mobile-fix/qa-before');
fs.mkdirSync(out, { recursive: true });

const VIEWPORTS = [
  { tag: '360x740', w: 360, h: 740 },
  { tag: '390x844', w: 390, h: 844 },
  { tag: '412x915', w: 412, h: 915 },
  { tag: '844x390', w: 844, h: 390 },
];
const AV_TAG = '390x844';

const checks = [];
const consoleErrors = [];
const screenshots = [];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (vp, name, pass, details = '') => {
  checks.push({ viewport: vp, name, pass: !!pass, details: String(details) });
  console.error(`[mobile-qa] ${pass ? 'PASS' : 'FAIL'} ${vp} ${name} ${details}`);
};

// ---------- local server ----------
async function startServer() {
  if (baseArg) return { base: baseArg.replace(/\/+$/, ''), stop: async () => {} };
  let distDir;
  let tmpDir = null;
  if (useDist) {
    distDir = path.join(ROOT, 'web/dist');
  } else {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'nestwork-mobile-qa-'));
    fs.cpSync(path.join(ROOT, 'web'), tmpDir, {
      recursive: true,
      filter: (src) => {
        const rel = path.relative(path.join(ROOT, 'web'), src);
        return rel !== 'dist' && !rel.startsWith(`dist${path.sep}`) && rel !== 'blood' && !rel.startsWith(`blood${path.sep}`);
      },
    });
    const wasm = path.join(ROOT, 'web/dist/hamneshin.wasm');
    if (fs.existsSync(wasm)) fs.copyFileSync(wasm, path.join(tmpDir, 'hamneshin.wasm'));
    distDir = tmpDir;
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    const port = 18000 + Math.floor(Math.random() * 9000);
    const child = spawn(process.execPath, [path.join(HERE, 'local-server.mjs')], {
      env: { ...process.env, PORT: String(port), HAMNESHIN_DIST: distDir },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let log = '';
    child.stdout.on('data', (d) => { log += d; });
    child.stderr.on('data', (d) => { log += d; });
    const base = `http://127.0.0.1:${port}`;
    const t0 = Date.now();
    let ok = false;
    while (Date.now() - t0 < 15000) {
      if (child.exitCode !== null) break;
      try {
        const res = await fetch(`${base}/health`);
        if (res.ok) { ok = true; break; }
      } catch { /* not up yet */ }
      await sleep(250);
    }
    if (ok) {
      return {
        base,
        stop: async () => {
          child.kill('SIGTERM');
          await sleep(300);
          if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
        },
      };
    }
    child.kill('SIGKILL');
    if (attempt === 5) throw new Error(`local server failed to start: ${log.slice(-500)}`);
  }
  throw new Error('unreachable');
}

// ---------- page helpers ----------
async function newPage(browser, vp, label) {
  const context = browser.createBrowserContext
    ? await browser.createBrowserContext()
    : await browser.createIncognitoBrowserContext();
  const page = await context.newPage();
  await page.setViewport({ width: vp.w, height: vp.h, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
  page.on('console', (m) => { if (m.type() === 'error') consoleErrors.push(`${label}: ${m.text()}`); });
  page.on('pageerror', (e) => consoleErrors.push(`${label}: ${String(e)}`));
  // Test-only media observability: remember every getUserMedia track and
  // every RTCPeerConnection so readyState / receiver state can be asserted.
  await page.evaluateOnNewDocument(() => {
    window.__qaMedia = { gumTracks: [], pcs: [] };
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) {
      const orig = md.getUserMedia.bind(md);
      md.getUserMedia = async (constraints) => {
        const stream = await orig(constraints);
        stream.getTracks().forEach((t) => window.__qaMedia.gumTracks.push(t));
        return stream;
      };
    }
    const OrigPC = window.RTCPeerConnection;
    if (OrigPC) {
      const Wrapped = function (...args) {
        const pc = new OrigPC(...args);
        window.__qaMedia.pcs.push(pc);
        return pc;
      };
      Wrapped.prototype = OrigPC.prototype;
      window.RTCPeerConnection = Wrapped;
    }
  });
  return { context, page };
}

const cdpSessions = new WeakMap();
async function swipe(page, x, y, dx, dy, steps = 14) {
  let session = cdpSessions.get(page);
  if (!session) { session = await page.createCDPSession(); cdpSessions.set(page, session); }
  const pt = (px, py) => [{ x: Math.round(px), y: Math.round(py), id: 1 }];
  await session.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: pt(x, y) });
  for (let i = 1; i <= steps; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: pt(x + (dx * i) / steps, y + (dy * i) / steps),
    });
    await sleep(24);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await sleep(420);
}

async function tapCenter(page, selector) {
  const box = await page.evaluate((sel) => {
    const el = document.querySelector(sel);
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height };
  }, selector);
  if (!box || box.w === 0 || box.h === 0) return false;
  await page.touchscreen.tap(box.x, box.y);
  await sleep(500);
  return true;
}

// Geometry + hit-test probe for one element.
const probe = (page, selector) => page.evaluate((sel) => {
  const el = document.querySelector(sel);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  const cs = getComputedStyle(el);
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  const hit = (cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight)
    ? document.elementFromPoint(cx, cy) : null;
  return {
    rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height },
    display: cs.display, visibility: cs.visibility,
    opacity: Number(cs.opacity), pointerEvents: cs.pointerEvents,
    className: String(el.className || ''),
    hitSelf: !!hit && (hit === el || el.contains(hit)),
    hitDesc: hit ? `${hit.tagName.toLowerCase()}${hit.id ? `#${hit.id}` : ''}.${String(hit.className || '').split(' ')[0]}` : 'none',
    vw: innerWidth, vh: innerHeight,
  };
}, selector);

const fullyInViewport = (p, tol = 1) => !!p && p.display !== 'none' && p.visibility !== 'hidden'
  && p.rect.left >= -tol && p.rect.top >= -tol
  && p.rect.right <= p.vw + tol && p.rect.bottom <= p.vh + tol
  && p.rect.width > 0 && p.rect.height > 0;

const joined = async (page, ms = 45000) => {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const ok = await page.evaluate(() => !!(window.__office && window.__office.ready && window.__office.ready())).catch(() => false);
    if (ok) return true;
    await sleep(400);
  }
  return false;
};

async function waitFor(page, fn, ms = 10000) {
  const t0 = Date.now();
  let last = null;
  while (Date.now() - t0 < ms) {
    last = await page.evaluate(fn).catch(() => null);
    if (last && last.ok) return last;
    await sleep(350);
  }
  return last || { ok: false };
}

const shot = async (page, name) => {
  const file = path.join(out, name);
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await page.screenshot({ path: file });
      const bytes = fs.statSync(file).size;
      screenshots.push({ file: name, bytes });
      return bytes;
    } catch { await sleep(800); }
  }
  screenshots.push({ file: name, bytes: 0 });
  return 0;
};

// Join with one reload retry: headless boxes under parallel load can starve
// the first wasm boot; a product join failure fails both attempts.
async function joinWithRetry(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
  if (await joined(page)) return true;
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 }).catch(() => {});
  return joined(page);
}

const overflowProbe = (page) => page.evaluate(() => {
  const bars = {};
  for (const sel of ['#topbar', '#controls', '#dock', '#video-bar']) {
    const el = document.querySelector(sel);
    if (!el) { bars[sel] = null; continue; }
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    bars[sel] = cs.display === 'none' || r.width === 0
      ? null
      : { left: Math.round(r.left), right: Math.round(r.right) };
  }
  return {
    vw: innerWidth,
    scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0),
    bars,
  };
});
const overflowOk = (o) => o.scrollWidth <= o.vw + 1
  && Object.values(o.bars).every((b) => !b || (b.left >= -1 && b.right <= o.vw + 1));

// ---------- login checks ----------
async function loginChecks(browser, base, vp) {
  let context = null;
  try {
    const made = await newPage(browser, vp, `${vp.tag}-login`);
    context = made.context;
    const page = made.page;
    await page.goto(`${base}/?notour=1&day=0`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await sleep(2200);
    await shot(page, `login-${vp.tag}-top.png`);
    const metrics = () => page.evaluate(() => {
      const login = document.getElementById('login');
      const card = document.querySelector('.login-card');
      return {
        scrollTop: login ? Math.round(login.scrollTop) : -1,
        scrollHeight: login ? login.scrollHeight : -1,
        clientHeight: login ? login.clientHeight : -1,
        cardH: card ? Math.round(card.getBoundingClientRect().height) : -1,
        coarse: matchMedia('(pointer: coarse)').matches,
      };
    });
    // Scroll to the very top first: the card top must be reachable, not
    // clipped above the scroll area.
    for (let i = 0; i < 3; i++) await swipe(page, vp.w / 2, vp.h * 0.35, 0, vp.h * 0.5);
    const cardTop = await probe(page, '.login-card');
    const topReachable = !!cardTop && cardTop.rect.top >= -2;
    // Then swipe up until the Enter button is fully visible and tappable.
    let join = await probe(page, '#join-btn');
    let swipes = 0;
    while (!(fullyInViewport(join) && join.hitSelf) && swipes < 8) {
      await swipe(page, vp.w / 2, vp.h * 0.72, 0, -vp.h * 0.55);
      swipes++;
      join = await probe(page, '#join-btn');
    }
    const joinReachable = fullyInViewport(join) && join.hitSelf;
    await shot(page, `login-${vp.tag}-bottom.png`);
    const m = await metrics();
    check(vp.tag, 'login: card top and Enter button reachable by touch scroll',
      topReachable && joinReachable,
      `cardH=${m.cardH} vh=${vp.h} scrollH=${m.scrollHeight} clientH=${m.clientHeight} cardTopAtTop=${cardTop ? Math.round(cardTop.rect.top) : 'n/a'} joinRect=${join ? `${Math.round(join.rect.top)}..${Math.round(join.rect.bottom)}` : 'n/a'} joinHit=${join?.hitSelf} hit=${join?.hitDesc} upSwipes=${swipes}`);
    const ov = await overflowProbe(page);
    check(vp.tag, 'login: no horizontal overflow', overflowOk(ov), JSON.stringify(ov));
  } catch (e) {
    check(vp.tag, 'login scenario completes', false, e.message);
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

// ---------- dock reachability ----------
async function dockCheck(page, vp) {
  const dockState = () => page.evaluate(() => {
    const dock = document.getElementById('dock');
    if (!dock) return null;
    const dr = dock.getBoundingClientRect();
    const btns = [...dock.querySelectorAll('.dock-btn')].map((b, i) => {
      const r = b.getBoundingClientRect();
      const cs = getComputedStyle(b);
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const hit = (cx >= 0 && cy >= 0 && cx < innerWidth && cy < innerHeight)
        ? document.elementFromPoint(cx, cy) : null;
      return {
        i,
        label: b.getAttribute('aria-label') || b.title || '',
        display: cs.display,
        rect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
        hitSelf: !!hit && (hit === b || b.contains(hit)),
      };
    });
    return {
      rect: { left: dr.left, top: dr.top, right: dr.right, bottom: dr.bottom, width: dr.width, height: dr.height },
      scrollTop: Math.round(dock.scrollTop), scrollLeft: Math.round(dock.scrollLeft),
      scrollHeight: dock.scrollHeight, clientHeight: dock.clientHeight,
      scrollWidth: dock.scrollWidth, clientWidth: dock.clientWidth,
      collapsed: dock.classList.contains('ux-mobile-collapsed'),
      hasToggle: !!dock.querySelector('.ux-mobile-dock-toggle'),
      vw: innerWidth, vh: innerHeight, btns,
    };
  });
  let st = await dockState();
  if (!st || st.btns.length === 0) {
    check(vp.tag, 'dock: all icons reachable by touch scroll', false, 'dock or buttons missing');
    return;
  }
  if (st.collapsed || st.btns.every((b) => b.display === 'none')) {
    await tapCenter(page, '.ux-mobile-dock-toggle');
    await sleep(600);
    st = await dockState();
  }
  const total = st.btns.length;
  const dockInViewport = st.rect.top >= -1 && st.rect.bottom <= st.vh + 1
    && st.rect.left >= -1 && st.rect.right <= st.vw + 1;
  const reachable = new Set();
  const collect = (s) => {
    for (const b of s.btns) {
      const insideDock = b.rect.top >= s.rect.top - 1 && b.rect.bottom <= s.rect.bottom + 1
        && b.rect.left >= s.rect.left - 1 && b.rect.right <= s.rect.right + 1;
      const insideVp = b.rect.top >= -1 && b.rect.bottom <= s.vh + 1
        && b.rect.left >= -1 && b.rect.right <= s.vw + 1;
      if (b.display !== 'none' && insideDock && insideVp && b.hitSelf) reachable.add(b.i);
    }
  };
  collect(st);
  const startScroll = { top: st.scrollTop, left: st.scrollLeft };
  let maxScrollTop = st.scrollTop;
  let maxScrollLeft = st.scrollLeft;
  let staleRounds = 0;
  for (let round = 0; round < 12 && reachable.size < total; round++) {
    const before = reachable.size;
    const d = (await dockState()).rect;
    const sx = Math.max(4, d.left + 3);
    const sy = d.top + d.height / 2;
    // Vertical first (column dock), then horizontal (row dock): either
    // orientation the fix chooses must scroll under a real touch drag.
    await swipe(page, sx, Math.min(vp.h - 6, sy + Math.min(130, d.height / 3)), 0, -Math.min(260, Math.max(90, d.height * 0.7)));
    // A drag that did not scroll may land as a click and open a panel;
    // close it so it cannot cover the dock for the next round.
    await page.keyboard.press('Escape').catch(() => {});
    await page.evaluate(() => {
      const close = document.querySelector('#panel-root .module-panel .panel-close');
      if (close) close.click();
    }).catch(() => {});
    await sleep(250);
    st = await dockState();
    collect(st);
    maxScrollTop = Math.max(maxScrollTop, st.scrollTop);
    if (reachable.size < total) {
      const d2 = st.rect;
      await swipe(page, Math.min(vp.w - 6, d2.left + d2.width * 0.8), d2.top + d2.height / 2,
        -Math.min(260, Math.max(90, d2.width * 0.7)), 0);
      await page.keyboard.press('Escape').catch(() => {});
      await sleep(250);
      st = await dockState();
      collect(st);
      maxScrollLeft = Math.max(maxScrollLeft, st.scrollLeft);
    }
    staleRounds = reachable.size === before ? staleRounds + 1 : 0;
    if (staleRounds >= 3) break;
  }
  await shot(page, `office-${vp.tag}-dock-end.png`);
  const missing = st.btns.filter((b) => !reachable.has(b.i)).map((b) => b.label || `#${b.i}`);
  check(vp.tag, 'dock: all icons reachable by touch scroll',
    reachable.size === total && dockInViewport,
    `reachable=${reachable.size}/${total} missing=[${missing.join(', ')}] dockRect=${Math.round(st.rect.left)},${Math.round(st.rect.top)}..${Math.round(st.rect.right)},${Math.round(st.rect.bottom)} dockInViewport=${dockInViewport} scrollH=${st.scrollHeight}/${st.clientHeight} scrollW=${st.scrollWidth}/${st.clientWidth} scrollTop ${startScroll.top}->max ${maxScrollTop} scrollLeft ${startScroll.left}->max ${maxScrollLeft} collapsed=${st.collapsed}`);
  // Scroll back to the start so later checks see the resting layout.
  for (let i = 0; i < 4; i++) {
    const d = (await dockState()).rect;
    await swipe(page, Math.max(4, d.left + 3), d.top + d.height / 2 - Math.min(100, d.height / 4), 0, Math.min(260, Math.max(90, d.height * 0.7)));
  }
  await page.keyboard.press('Escape').catch(() => {});
}

// ---------- chat coverage ----------
const chatVisible = (p) => !!p && p.display !== 'none' && p.visibility !== 'hidden'
  && p.opacity > 0.5 && p.pointerEvents !== 'none' && p.rect.width > 0;

async function chatChecks(page, vp) {
  const initial = await probe(page, '#chat-panel');
  const centerCovered = await page.evaluate(() => {
    const el = document.elementFromPoint(innerWidth / 2, innerHeight / 2);
    const chat = document.getElementById('chat-panel');
    return !!el && !!chat && (el === chat || chat.contains(el));
  });
  const areaFrac = initial ? (initial.rect.width * initial.rect.height) / (vp.w * vp.h) : 0;
  const mic = await probe(page, '#mic-btn');
  const initialOk = !centerCovered && (!chatVisible(initial) || areaFrac <= 0.45) && !!mic?.hitSelf;
  check(vp.tag, 'chat: does not cover screen centre on entry', initialOk,
    `visible=${chatVisible(initial)} openClass=${/\bopen\b/.test(initial?.className || '')} rect=${initial ? `${Math.round(initial.rect.left)},${Math.round(initial.rect.top)}..${Math.round(initial.rect.right)},${Math.round(initial.rect.bottom)}` : 'n/a'} areaFrac=${areaFrac.toFixed(2)} centreCovered=${centerCovered} micHit=${mic?.hitSelf}`);

  // Open via the chat button, verify controls stay usable, close again.
  if (chatVisible(initial)) {
    await tapCenter(page, '#chat-panel .panel-close');
    await sleep(600);
  }
  const tapped = await tapCenter(page, '#chat-btn');
  await waitFor(page, () => {
    const el = document.getElementById('chat-panel');
    if (!el) return { ok: false };
    const cs = getComputedStyle(el);
    return { ok: cs.display !== 'none' && Number(cs.opacity) > 0.9 && cs.pointerEvents !== 'none' };
  }, 8000);
  const open = await probe(page, '#chat-panel');
  const micWhileOpen = await probe(page, '#mic-btn');
  const closeBtn = await probe(page, '#chat-panel .panel-close');
  const input = await probe(page, '#chat-input');
  await shot(page, `office-${vp.tag}-chat-open.png`);
  const openOk = tapped && chatVisible(open) && fullyInViewport(open)
    && !!micWhileOpen?.hitSelf && !!closeBtn?.hitSelf && fullyInViewport(input);
  await tapCenter(page, '#chat-panel .panel-close');
  await waitFor(page, () => {
    const el = document.getElementById('chat-panel');
    if (!el) return { ok: true };
    const cs = getComputedStyle(el);
    return { ok: cs.display === 'none' || Number(cs.opacity) < 0.1 || cs.pointerEvents === 'none' };
  }, 8000);
  const closed = await probe(page, '#chat-panel');
  const closedOk = !chatVisible(closed);
  check(vp.tag, 'chat: opens from chat button, keeps bottom bar usable, closes',
    openOk && closedOk,
    `tapped=${tapped} openVisible=${chatVisible(open)} openRect=${open ? `${Math.round(open.rect.left)},${Math.round(open.rect.top)}..${Math.round(open.rect.right)},${Math.round(open.rect.bottom)}` : 'n/a'} micHitWhileOpen=${micWhileOpen?.hitSelf} closeHit=${closeBtn?.hitSelf} inputInViewport=${fullyInViewport(input)} closedAfter=${closedOk}`);
}

// ---------- bottom bar ----------
async function bottomBarCheck(page, vp) {
  const controls = await probe(page, '#controls');
  const mic = await probe(page, '#mic-btn');
  const cam = await probe(page, '#cam-btn');
  const chatBtn = await probe(page, '#chat-btn');
  const chatShown = !!chatBtn && chatBtn.display !== 'none' && chatBtn.rect.width > 0;
  const ok = fullyInViewport(controls)
    && fullyInViewport(mic) && mic.hitSelf
    && fullyInViewport(cam) && cam.hitSelf
    && (!chatShown || (fullyInViewport(chatBtn) && chatBtn.hitSelf));
  const fmt = (p) => (p ? `${Math.round(p.rect.left)},${Math.round(p.rect.top)}..${Math.round(p.rect.right)},${Math.round(p.rect.bottom)} hit=${p.hitSelf}(${p.hitDesc})` : 'n/a');
  const scroll = await page.evaluate(() => {
    const c = document.getElementById('controls');
    return c ? { scrollWidth: c.scrollWidth, clientWidth: c.clientWidth, scrollLeft: Math.round(c.scrollLeft) } : null;
  });
  check(vp.tag, 'bottom bar: fully visible, mic/camera/chat tappable', ok,
    `controls=${fmt(controls)} vh=${vp.h} vw=${vp.w} controlsScroll=${JSON.stringify(scroll)} mic=${fmt(mic)} cam=${fmt(cam)} chatBtnShown=${chatShown} chatBtn=${fmt(chatBtn)}`);
}

// ---------- camera / mic with a second peer ----------
const mediaProbe = () => {
  const qa = window.__qaMedia || { gumTracks: [], pcs: [] };
  const gum = qa.gumTracks.map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
  const tiles = [...document.querySelectorAll('#video-bar .tile')].map((tile) => {
    const video = tile.querySelector('video');
    const stream = video?.srcObject || null;
    return {
      name: tile.querySelector('.tile-name')?.textContent || '',
      me: tile.classList.contains('me'),
      status: tile.querySelector('.tile-status')?.className || '',
      tracks: stream ? stream.getTracks().map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, muted: t.muted })) : [],
    };
  });
  const receivers = qa.pcs.flatMap((pc) => {
    try {
      return pc.getReceivers().map((r) => r.track
        ? { kind: r.track.kind, readyState: r.track.readyState, muted: r.track.muted }
        : null).filter(Boolean);
    } catch { return []; }
  });
  let rtc = {};
  try { rtc = window.__office?.rtcStates?.() || {}; } catch { rtc = {}; }
  return {
    gum, tiles, receivers,
    rtcTracks: Object.values(rtc).flatMap((s) => s.tracks || []),
    rtcStates: Object.values(rtc).map((s) => `${s.connection}/${s.ice}`),
    micClass: document.getElementById('mic-btn')?.className || '',
    camClass: document.getElementById('cam-btn')?.className || '',
  };
};
const liveEnabled = (tracks, kind) => tracks.filter((t) => t.kind === kind && t.readyState === 'live' && t.enabled);
const remoteVideo = (m) => m.tiles.filter((t) => !t.me)
  .flatMap((t) => t.tracks.filter((x) => x.kind === 'video'));

async function avChecks(browser, base, vp, pageA, room) {
  let context = null;
  try {
    const made = await newPage(browser, vp, `${vp.tag}-peer`);
    context = made.context;
    const pageB = made.page;
    const bJoined = await joinWithRetry(pageB,
      `${base}/?notour=1&day=0&room=${room}&name=PeerQA&avatar=2&auto=1`);
    await pageA.evaluate(() => window.__office?.teleport?.(12, 38)).catch(() => {});
    await pageB.evaluate(() => window.__office?.teleport?.(13, 38)).catch(() => {});
    const near = await waitFor(pageA, () => ({
      ok: (window.__office?.peers?.() || []).length >= 1,
      peers: (window.__office?.peers?.() || []).map((p) => `${p.name}@${p.dist}`),
    }), 15000);
    check(vp.tag, 'av: second peer joins nearby', bJoined && near.ok,
      `bJoined=${bJoined} peers=${JSON.stringify(near.peers || [])}`);
    await sleep(1500);
    await pageA.keyboard.press('Escape').catch(() => {});
    await sleep(400);

    // Camera on.
    await tapCenter(pageA, '#cam-btn');
    const camOn = await waitFor(pageA, () => {
      const m = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const live = m.filter((t) => t.kind === 'video' && t.readyState === 'live' && t.enabled);
      return { ok: live.length >= 1 && /\bon\b/.test(document.getElementById('cam-btn')?.className || ''), live, gum: m };
    }, 25000);
    const firstCamId = camOn.live?.[0]?.id || null;
    const peerSeesCam = await waitFor(pageB, () => {
      const tiles = [...document.querySelectorAll('#video-bar .tile:not(.me)')];
      const vids = tiles.flatMap((tile) => {
        const s = tile.querySelector('video')?.srcObject;
        return s ? s.getTracks().filter((t) => t.kind === 'video')
          .map((t) => ({ readyState: t.readyState, muted: t.muted })) : [];
      });
      let rtcTracks = [];
      try { rtcTracks = Object.values(window.__office?.rtcStates?.() || {}).flatMap((s) => s.tracks || []); } catch { /* ignore */ }
      return { ok: vids.some((t) => t.readyState === 'live') || rtcTracks.includes('video'), vids, rtcTracks, tileCount: tiles.length };
    }, 18000);
    const aOn = await pageA.evaluate(mediaProbe);
    const bOn = await pageB.evaluate(mediaProbe);
    await shot(pageA, `av-${vp.tag}-cam-on.png`);
    check(vp.tag, 'camera on: live enabled track, button on, peer receives video',
      camOn.ok && peerSeesCam.ok,
      `localLive=${JSON.stringify(liveEnabled(aOn.gum, 'video'))} camClass=${aOn.camClass} peerVideo=${JSON.stringify(remoteVideo(bOn))} peerRtc=${JSON.stringify(bOn.rtcStates)} peerRtcTracks=${JSON.stringify(bOn.rtcTracks)}`);

    // Camera off: the track must actually end, not just disable.
    await tapCenter(pageA, '#cam-btn');
    const camOff = await waitFor(pageA, () => {
      const gum = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const vids = gum.filter((t) => t.kind === 'video');
      return {
        ok: vids.length >= 1 && vids.every((t) => t.readyState === 'ended')
          && /\boff\b/.test(document.getElementById('cam-btn')?.className || ''),
        vids,
      };
    }, 8000);
    const peerCamOff = await waitFor(pageB, () => {
      const tiles = [...document.querySelectorAll('#video-bar .tile:not(.me)')];
      const vids = tiles.flatMap((tile) => {
        const s = tile.querySelector('video')?.srcObject;
        return s ? s.getTracks().filter((t) => t.kind === 'video')
          .map((t) => ({ readyState: t.readyState, muted: t.muted, enabled: t.enabled })) : [];
      });
      const statusOff = tiles.some((tile) => /is-camera-off/.test(tile.querySelector('.tile-status')?.className || ''));
      const flowing = vids.some((t) => t.readyState === 'live' && !t.muted && t.enabled);
      return { ok: !flowing || statusOff, vids, statusOff };
    }, 10000);
    const aOff = await pageA.evaluate(mediaProbe);
    const bOff = await pageB.evaluate(mediaProbe);
    await shot(pageA, `av-${vp.tag}-cam-off.png`);
    await shot(pageB, `av-${vp.tag}-peer-cam-off.png`);
    check(vp.tag, 'camera off: track readyState ended, button off, peer sees camera off',
      camOff.ok && peerCamOff.ok,
      `localVideo=${JSON.stringify(aOff.gum.filter((t) => t.kind === 'video'))} camClass=${aOff.camClass} peerVideo=${JSON.stringify(remoteVideo(bOff))} peerTiles=${JSON.stringify(bOff.tiles.filter((t) => !t.me).map((t) => t.status))}`);

    // Camera on again: a fresh live track.
    await tapCenter(pageA, '#cam-btn');
    const camOn2 = await waitFor(pageA, () => {
      const gum = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const live = gum.filter((t) => t.kind === 'video' && t.readyState === 'live' && t.enabled);
      return { ok: live.length >= 1 && /\bon\b/.test(document.getElementById('cam-btn')?.className || ''), live, gum };
    }, 25000);
    const secondCamId = camOn2.live?.[0]?.id || null;
    const peerSeesCam2 = await waitFor(pageB, () => {
      const tiles = [...document.querySelectorAll('#video-bar .tile:not(.me)')];
      const vids = tiles.flatMap((tile) => {
        const s = tile.querySelector('video')?.srcObject;
        return s ? s.getTracks().filter((t) => t.kind === 'video')
          .map((t) => ({ readyState: t.readyState, muted: t.muted })) : [];
      });
      let rtcTracks = [];
      try { rtcTracks = Object.values(window.__office?.rtcStates?.() || {}).flatMap((s) => s.tracks || []); } catch { /* ignore */ }
      return { ok: vids.some((t) => t.readyState === 'live') || rtcTracks.includes('video'), vids, rtcTracks };
    }, 18000);
    check(vp.tag, 'camera on again: fresh live track, peer receives video again',
      camOn2.ok && peerSeesCam2.ok && !!secondCamId && secondCamId !== firstCamId,
      `firstTrack=${firstCamId} secondTrack=${secondCamId} peerVideo=${JSON.stringify(peerSeesCam2.vids || [])}`);
    await tapCenter(pageA, '#cam-btn'); // leave camera off
    await sleep(800);

    // Mic on -> off -> on. Off may be a stopped track or a disabled
    // (muted) live track; either must read as off in the UI.
    await tapCenter(pageA, '#mic-btn');
    const micOn = await waitFor(pageA, () => {
      const gum = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const live = gum.filter((t) => t.kind === 'audio' && t.readyState === 'live' && t.enabled);
      return { ok: live.length >= 1 && /\bon\b/.test(document.getElementById('mic-btn')?.className || ''), live, gum };
    }, 25000);
    await tapCenter(pageA, '#mic-btn');
    const micOff = await waitFor(pageA, () => {
      const gum = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const auds = gum.filter((t) => t.kind === 'audio');
      const flowing = auds.some((t) => t.readyState === 'live' && t.enabled);
      return { ok: !flowing && /\boff\b/.test(document.getElementById('mic-btn')?.className || ''), auds };
    }, 8000);
    await tapCenter(pageA, '#mic-btn');
    const micOn2 = await waitFor(pageA, () => {
      const gum = (window.__qaMedia?.gumTracks || []).map((t) => ({ kind: t.kind, readyState: t.readyState, enabled: t.enabled, id: t.id }));
      const live = gum.filter((t) => t.kind === 'audio' && t.readyState === 'live' && t.enabled);
      return { ok: live.length >= 1 && /\bon\b/.test(document.getElementById('mic-btn')?.className || ''), live, gum };
    }, 25000);
    await shot(pageA, `av-${vp.tag}-mic-on.png`);
    check(vp.tag, 'mic on/off/on: track and button follow each tap',
      micOn.ok && micOff.ok && micOn2.ok,
      `on=${JSON.stringify(micOn.live || [])} off=${JSON.stringify(micOff.auds || [])} onAgain=${JSON.stringify(micOn2.live || [])}`);
    await tapCenter(pageA, '#mic-btn');
    await sleep(500);
  } catch (e) {
    check(vp.tag, 'av scenario completes', false, e.message);
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

// ---------- office checks per viewport ----------
async function officeChecks(browser, base, vp) {
  const room = `mqa-${vp.tag.replace('x', '-')}-${Date.now().toString(36).slice(-5)}`;
  let context = null;
  try {
    const made = await newPage(browser, vp, `${vp.tag}-office`);
    context = made.context;
    const page = made.page;
    const ok = await joinWithRetry(page,
      `${base}/?notour=1&day=0&room=${room}&name=MobileQA&avatar=1&auto=1`);
    const joinDiag = ok ? '' : await page.evaluate(() => JSON.stringify({
      hasOffice: !!window.__office,
      ready: (() => { try { return window.__office?.ready?.(); } catch { return 'err'; } })(),
      loginVisible: !document.getElementById('login')?.hidden,
      officeVisible: !document.getElementById('office')?.hidden,
      banner: document.getElementById('banner')?.textContent || '',
      conn: document.getElementById('conn-badge')?.textContent || '',
    })).catch((e) => `diag failed: ${e.message}`);
    check(vp.tag, 'office: joins', ok, `room=${room} ${joinDiag}`);
    if (!ok) return;
    await sleep(2800); // modules + dock buttons settle
    await shot(page, `office-${vp.tag}.png`);
    const ov = await overflowProbe(page);
    check(vp.tag, 'office: no horizontal overflow', overflowOk(ov), JSON.stringify(ov));
    await bottomBarCheck(page, vp);
    await chatChecks(page, vp);
    await dockCheck(page, vp);
    if (vp.tag === AV_TAG) await avChecks(browser, base, vp, page, room);
  } catch (e) {
    check(vp.tag, 'office scenario completes', false, e.message);
  } finally {
    if (context) await context.close().catch(() => {});
  }
}

// ---------- main ----------
const server = await startServer();
console.error(`[mobile-qa] base=${server.base} out=${out} mode=${baseArg ? 'external' : useDist ? 'dist' : 'source-snapshot'}`);
try {
  for (const vp of VIEWPORTS) {
    const browser = await puppeteer.launch({
      executablePath: CHROME, headless: true, protocolTimeout: 180000,
      args: ['--no-sandbox', '--disable-dev-shm-usage', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
        '--autoplay-policy=no-user-gesture-required', '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
    try {
      const ctx = browser.defaultBrowserContext();
      await ctx.overridePermissions(server.base, ['camera', 'microphone']).catch(() => {});
      await loginChecks(browser, server.base, vp);
      await officeChecks(browser, server.base, vp);
    } catch (e) {
      check(vp.tag, 'viewport scenario completes', false, e.message);
    } finally {
      await browser.close().catch(() => {});
    }
  }
} catch (e) {
  check('all', 'scenario completes', false, e.message);
} finally {
  await server.stop().catch(() => {});
}
check('all', 'console: zero errors', consoleErrors.length === 0,
  consoleErrors.slice(0, 6).join(' | ') || 'none');

const passed = checks.filter((c) => c.pass).length;
const byViewport = {};
for (const c of checks) {
  byViewport[c.viewport] = byViewport[c.viewport] || { total: 0, passed: 0, failed: 0 };
  byViewport[c.viewport].total++;
  if (c.pass) byViewport[c.viewport].passed++; else byViewport[c.viewport].failed++;
}
const summary = {
  base: server.base,
  mode: baseArg ? 'external' : useDist ? 'dist' : 'source-snapshot',
  total: checks.length, passed, failed: checks.length - passed,
  byViewport, checks, consoleErrors, screenshots,
};
fs.writeFileSync(path.join(out, 'summary.json'), JSON.stringify(summary, null, 2));
console.log(`MOBILE-QA total=${summary.total} passed=${passed} failed=${summary.failed}`);
for (const [vp, s] of Object.entries(byViewport)) {
  console.log(`MOBILE-QA ${vp} total=${s.total} passed=${s.passed} failed=${s.failed}`);
}
console.log(JSON.stringify(summary, null, 2));
process.exit(summary.failed === 0 ? 0 : 1);
