#!/usr/bin/env node
// Nestwork automated QA v2 — pattern of tools/qa.mjs: headless, fake media, window.__office hook.
// Usage: node tools/qa2.mjs [baseUrl] [outDir]   (defaults http://127.0.0.1:8791 and work/qa2)
// Output: JSON summary on stdout (logs on stderr), exit: 0=all pass, 1=assert failure, 2=fatal error.
// Coverage: two users joining by name, invite room creation/join with ?notour=1&day=0&room=CODE and other-room isolation,
// seeing each other and movement, chat + reply (replyTo) + reaction (chat-react), private space and knock,
// whiteboard/task/poll/game sync (board2/tasks/poll/game) + welcome.sync for a latecomer,
// fake mic/camera and proximity RTC, disconnect on moving away, mobile and desktop, zero console errors, no horizontal overflow.
//
// Evidence method: first the __office hook and DOM; for v2 protocol messages whose hook API is not in the contract
// (sync/knock/chat-react) the real socket of that same joined user in the page is used
// (WebSocket sniffing with evaluateOnNewDocument) and arrival at the other user socket is asserted.
// If a same-named hook method exists (knock/chatReact/sync) that is preferred.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const loadFromShot = (name) => {
  try { return require(name); }
  catch { return require(path.join(os.homedir(), 'workspace/tools/shot/node_modules', name)); }
};
const puppeteer = loadFromShot('puppeteer-core');
const WebSocket = loadFromShot('ws');
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('usage: node tools/qa2.mjs [baseUrl=http://127.0.0.1:8791] [outDir=work/qa2]');
  process.exit(0);
}
const baseUrl = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/+$/, '');
const outDir = path.resolve((process.argv[3]
  || path.join(os.homedir(), 'workspace/projects/gather-blood/work/qa2')).replace(/^~(?=\/)/, os.homedir()));
const roomCode = `qa2-${Date.now().toString(36).slice(-6)}`;       // ^[a-z0-9-]{3,24}$
const otherRoom = `qa2-other-${Date.now().toString(36).slice(-4)}`;

// v2 map coordinates (64x44, contract): lobby (1,29,24,14) spawn (12,38);
// private meeting room (49,1,14,11); open workspace (30,1,18,11); terrace (26,29,22,14).
const POS = {
  lobbyA: [12, 38], lobbyB: [14, 38], lobbyA2: [10, 38],
  meetingIn: [50, 6], meetingIn2: [52, 6], meetingOut: [47, 6], // outside the door, distance 3 but private
  far: [35, 38],
};

const checks = [];
const metrics = { roomCode, otherRoom };
const screenshots = {};
const consoleErrors = [];
const webglWarnings = [];
const otherWarnings = [];
let loginFallback = false;
const startedAt = Date.now();

const log = (...a) => console.error('[qa2]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, cond, details = '') {
  const pass = !!cond;
  checks.push({ name, pass, details: String(details ?? '') });
  log(pass ? 'PASS' : 'FAIL', name, details ? `— ${details}` : '');
  return pass;
}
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

// ---------- __office hook (do not assume the output shape; like qa.mjs) ----------
async function office(page) {
  return page.evaluate(async () => {
    const o = window.__office;
    if (!o) return null;
    const grab = async (fn) => { try { return typeof fn === 'function' ? await fn.call(o) : undefined; } catch (e) { return { __error: String(e?.message || e) }; } };
    return {
      keys: Object.keys(o),
      ready: await grab(o.ready), me: await grab(o.me), peers: await grab(o.peers),
      nearIds: await grab(o.nearIds), rtcStates: await grab(o.rtcStates),
      chatLog: await grab(o.chatLog), fps: await grab(o.fps),
      room: await grab(o.room),
    };
  }).catch((e) => ({ __pageError: e.message }));
}
const normMe = (me) => {
  if (!me || typeof me !== 'object' || Array.isArray(me)) return null;
  const x = me.x ?? me.pos?.x, y = me.y ?? me.pos?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? { ...me, x, y } : null;
};
const normPeers = (peers) => {
  const arr = Array.isArray(peers) ? peers
    : (peers && typeof peers === 'object' ? Object.entries(peers).map(([id, v]) => ({ id, ...(v || {}) })) : []);
  return arr.filter((p) => p && typeof p === 'object').map((p) => ({
    id: p.id ?? p.peerId ?? null, name: p.name ?? null,
    x: Number.isFinite(p.x) ? p.x : null, y: Number.isFinite(p.y) ? p.y : null, raw: p,
  }));
};
const normIds = (ids) => (Array.isArray(ids)
  ? ids.map((i) => (i && typeof i === 'object' ? String(i.id ?? i.peerId ?? '') : String(i))).filter(Boolean) : []);
const normRtc = (raw) => {
  const entries = Array.isArray(raw) ? raw.map((v) => [v?.id ?? v?.peerId ?? null, v])
    : (raw && typeof raw === 'object' ? Object.entries(raw) : []);
  return entries.map(([id, v]) => {
    if (typeof v === 'string') return { id: String(id), state: v, ice: null, hasRemote: undefined };
    v = v || {};
    let hasRemote = v.hasRemoteTrack ?? v.hasRemoteTracks ?? v.hasRemoteVideo ?? v.hasRemoteAudio;
    if (hasRemote === undefined && Array.isArray(v.remoteTracks)) hasRemote = v.remoteTracks.length > 0;
    if (hasRemote === undefined && typeof v.remoteTrackCount === 'number') hasRemote = v.remoteTrackCount > 0;
    if (hasRemote === undefined && (v.remoteTrack || v.remoteStream)) hasRemote = true;
    return {
      id: String(v.id ?? v.peerId ?? id),
      state: v.connectionState ?? v.state ?? v.pcState ?? null,
      ice: v.iceConnectionState ?? v.iceState ?? null, hasRemote,
    };
  });
};
const rtcConnected = (r) => ['connected', 'completed'].includes(r.state) || ['connected', 'completed'].includes(r.ice);
const rtcGone = (list) => list.length === 0 || list.every((r) => r.state === 'closed' || r.ice === 'closed');
const chatTexts = (logArr) => (Array.isArray(logArr)
  ? logArr.map((c) => (typeof c === 'string' ? c : String(c?.text ?? c?.message ?? ''))) : []);
async function domVideos(page) {
  return page.evaluate(() => [...document.querySelectorAll('video')].map((v) => ({
    w: v.videoWidth, h: v.videoHeight, muted: v.muted, hasStream: !!v.srcObject,
    tracks: v.srcObject?.getTracks ? v.srcObject.getTracks().map((t) => `${t.kind}:${t.readyState}`) : [],
  }))).catch(() => []);
}
const hasRemoteVideoEvidence = (videos) =>
  videos.some((v) => v.hasStream && !v.muted && v.tracks.some((t) => t.endsWith(':live')))
  || videos.filter((v) => v.hasStream && v.w > 0).length >= 2;
const domHas = (page, text) => page.evaluate((t) => document.body.innerText.includes(t), text).catch(() => false);

// ---------- sniffing and sending on the real page socket ----------
const WS_TAP = () => {
  window.__qa2ws = [];
  window.__qa2sockets = [];
  const Orig = window.WebSocket;
  function Wrapped(...args) {
    const ws = new Orig(...args);
    window.__qa2sockets.push(ws);
    ws.addEventListener('message', (e) => {
      try {
        const msg = JSON.parse(e.data);
        if (msg && typeof msg.t === 'string' && msg.t !== 'move') {
          window.__qa2ws.push({ at: Date.now(), msg });
          if (window.__qa2ws.length > 600) window.__qa2ws.splice(0, 200);
        }
      } catch { /* not JSON */ }
    });
    return ws;
  }
  Wrapped.prototype = Orig.prototype;
  Object.assign(Wrapped, { CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3 });
  window.WebSocket = Wrapped;
};
async function wsMsgs(page, types) {
  return page.evaluate((ts) => (window.__qa2ws || [])
    .filter((e) => !ts || ts.includes(e.msg.t)).map((e) => e.msg), types || null).catch(() => []);
}
async function pageSend(page, obj) {
  return page.evaluate((o) => {
    const ws = (window.__qa2sockets || []).filter((s) => s.readyState === 1).pop();
    if (!ws) return false;
    ws.send(JSON.stringify(o));
    return true;
  }, obj).catch(() => false);
}
// Hook method if present, otherwise raw protocol on the same user socket
async function hookOrSend(page, method, args, wireObj) {
  const viaHook = await page.evaluate(async (m, a) => {
    const fn = window.__office?.[m];
    if (typeof fn !== 'function') return false;
    await fn(...a);
    return true;
  }, method, args).catch(() => false);
  if (viaHook) return `hook:${method}`;
  return (await pageSend(page, wireObj)) ? 'wire' : 'none';
}

// ---------- raw Node client (latecomer / other room) ----------
function rawClient(room, name) {
  const wsUrl = `${baseUrl.replace(/^http/, 'ws')}/ws?room=${encodeURIComponent(room)}`;
  const ws = new WebSocket(wsUrl);
  const msgs = [];
  ws.on('message', (d) => { try { msgs.push(JSON.parse(d.toString())); } catch { /* ignore */ } });
  const ready = new Promise((resolve, reject) => {
    const to = setTimeout(() => reject(new Error('raw welcome timeout')), 10000);
    ws.on('open', () => ws.send(JSON.stringify({
      t: 'join', name, avatar: 1,
      look: { skin: 1, hairStyle: 1, hairColor: 1, body: 1, accessory: 0 }, title: 'qa2',
    })));
    ws.on('message', (d) => {
      try {
        const m = JSON.parse(d.toString());
        if (m.t === 'welcome') { clearTimeout(to); resolve(m); }
      } catch { /* ignore */ }
    });
    ws.on('error', (e) => { clearTimeout(to); reject(e); });
  });
  return { ws, msgs, ready, send: (o) => ws.send(JSON.stringify(o)), close: () => { try { ws.close(); } catch { /* */ } } };
}

// ---------- UI by English text (like qa.mjs) ----------
function findClickableInPage(keywords) {
  const visible = (el) => {
    const r = el.getBoundingClientRect(); const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.innerText, el.textContent]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const els = [...document.querySelectorAll('button, [role="button"], a, input[type="submit"]')].filter(visible);
  let best = null; let bestScore = -1;
  for (const el of els) {
    const text = label(el); const low = text.toLowerCase();
    for (let i = 0; i < keywords.length; i++) {
      if (!low.includes(keywords[i].toLowerCase())) continue;
      let score = (keywords.length - i) * 100 - Math.min(text.length, 80);
      if (el.hasAttribute('aria-pressed')) score += 30;
      if (el.tagName === 'BUTTON') score += 10;
      if (score > bestScore) { bestScore = score; best = el; }
      break;
    }
  }
  return best;
}
async function findClickable(page, keywords) {
  const handle = await page.evaluateHandle(findClickableInPage, keywords).catch(() => null);
  const el = handle?.asElement?.() || null;
  if (!el && handle) await handle.dispose().catch(() => {});
  return el;
}
const describeEl = (el) => (el ? el.evaluate((e) => ({
  label: (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
  pressed: e.getAttribute('aria-pressed'),
})).catch(() => null) : null);

async function loginViaUi(page, name) {
  const inputHandle = await page.evaluateHandle(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; };
    const inputs = [...document.querySelectorAll('input')].filter((i) => visible(i)
      && !['checkbox', 'radio', 'hidden', 'submit', 'button', 'file'].includes((i.type || 'text').toLowerCase()));
    const hint = (i) => [i.placeholder, i.getAttribute('aria-label'), i.name, i.id].filter(Boolean).join(' ');
    return inputs.find((i) => /name/i.test(hint(i))) || inputs[0] || null;
  }).catch(() => null);
  const input = inputHandle?.asElement?.() || null;
  if (!input) { log('login: name input not found'); return false; }
  await input.click();
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(name, { delay: 40 });
  const joinBtn = await findClickable(page, ['join office', 'join', 'enter office', 'enter', 'start']);
  if (!joinBtn) { log('login: join button not found'); return false; }
  log('login: join button', JSON.stringify(await describeEl(joinBtn)));
  await joinBtn.click();
  return true;
}
async function enableMediaViaUi(page, label) {
  const out = {};
  for (const [kind, keywords] of [
    ['mic', ['microphone', 'mic']],
    ['camera', ['camera', 'video']],
  ]) {
    const btn = await findClickable(page, keywords);
    if (!btn) { out[kind] = { found: false }; continue; }
    const before = await describeEl(btn);
    if (before?.pressed === 'true') out[kind] = { found: true, alreadyOn: true, ...before };
    else {
      await btn.click().catch((e) => log(`${label} ${kind} click error`, e.message));
      await sleep(700);
      out[kind] = { found: true, clicked: true, before, after: await describeEl(btn) };
    }
    log(`${label} media ${kind}:`, JSON.stringify(out[kind]));
  }
  return out;
}

// ---------- console ----------
const WEBGL_SOFTWARE_RE = /swiftshader|software\s*(webgl|rendering|gl)|webgl.*(software|fallback)|automatic fallback to software|gl driver message|gpu stall|readpixels|powerpreference|webgl.*deprecated|angle.*software/i;
function watchConsole(page, label) {
  page.on('console', (msg) => {
    const text = msg.text();
    const entry = { page: label, type: msg.type(), text: text.slice(0, 500) };
    if (WEBGL_SOFTWARE_RE.test(text)) { webglWarnings.push(entry); return; }
    if (msg.type() === 'error') consoleErrors.push(entry);
    else if (msg.type() === 'warning') otherWarnings.push(entry);
  });
  page.on('pageerror', (err) => {
    const text = String(err?.message || err);
    const entry = { page: label, type: 'pageerror', text: text.slice(0, 500) };
    if (WEBGL_SOFTWARE_RE.test(text)) webglWarnings.push(entry);
    else consoleErrors.push(entry);
  });
}
async function shot(page, file) {
  const p = path.join(outDir, file);
  await page.screenshot({ path: p });
  const size = fs.statSync(p).size;
  screenshots[file] = { path: p, bytes: size };
  return size;
}
const newContext = (browser) => (browser.createBrowserContext
  ? browser.createBrowserContext() : browser.createIncognitoBrowserContext());
async function grantMedia(context) {
  try { await context.overridePermissions(new URL(baseUrl).origin, ['camera', 'microphone']); }
  catch (e) { log('overridePermissions:', e.message); }
}
async function newPage(browser, label, viewport) {
  const ctx = await newContext(browser);
  await grantMedia(ctx);
  const page = await ctx.newPage();
  watchConsole(page, label);
  await page.evaluateOnNewDocument(WS_TAP);
  if (viewport) await page.setViewport(viewport);
  return { ctx, page };
}
async function goto(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const hook = await waitFor(async () => page.evaluate(() => !!window.__office).catch(() => false), 15000);
  if (!hook.ok) log('warning: window.__office not found within 15s at', url);
  return hook.ok;
}
const waitJoined = (page, timeoutMs = 20000) => waitFor(async () => {
  const o = await office(page);
  const me = o && normMe(o.me);
  return me && me.id ? { office: o, me } : null;
}, timeoutMs);
async function teleport(page, [x, y]) {
  await page.evaluate(async (tx, ty) => { await window.__office.teleport(tx, ty); }, x, y);
  await sleep(400);
}
const overflowOf = (page) => page.evaluate(() => ({
  innerWidth: window.innerWidth,
  scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0),
})).catch(() => null);
const inviteUrl = (name, avatar) => `${baseUrl}/?notour=1&day=0&room=${roomCode}&name=${encodeURIComponent(name)}&avatar=${avatar}&auto=1&notour=1&day=0`;

async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await puppeteer.launch({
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
  let A; let B; let late = null; let outsider = null;
  try {
    // ===== 1) Desktop: "Alex" creates the invite room with ?notour=1&day=0&room= and joins via the UI =====
    A = await newPage(browser, 'userA-Alex', { width: 1440, height: 900 });
    await goto(A.page, `${baseUrl}/?notour=1&day=0&room=${roomCode}`);
    let viaUi = await loginViaUi(A.page, 'Alex').catch((e) => { log('loginViaUi error', e.message); return false; });
    let joinedA = viaUi ? await waitJoined(A.page, 15000) : { ok: false };
    if (!joinedA.ok) {
      loginFallback = true;
      log('login UI failed/not found -> fallback invite link ?auto=1');
      await goto(A.page, inviteUrl('Alex', 1));
      joinedA = await waitJoined(A.page, 20000);
      viaUi = false;
    }
    check('Invite room: Alex joins by name in ?notour=1&day=0&room=CODE', joinedA.ok,
      joinedA.ok ? `room=${roomCode} viaUi=${viaUi} fallback=${loginFallback} me=${JSON.stringify(joinedA.value.me)}`
        : `me never arrived; last=${JSON.stringify(joinedA.last)}`);
    if (!joinedA.ok) throw new Error('user A never joined; cannot continue the scenario');
    const idA = joinedA.value.me.id;
    const welcomeA = (await wsMsgs(A.page, ['welcome'])).pop();
    metrics.welcomeA = welcomeA ? { room: welcomeA.room ?? null, hasSync: 'sync' in welcomeA, peers: welcomeA.peers?.length } : null;
    check('Invite room: welcome returns the room (room + sync)',
      !!welcomeA && welcomeA.room === roomCode && 'sync' in welcomeA,
      `welcome=${JSON.stringify(metrics.welcomeA)}${welcomeA && !('room' in welcomeA) ? ' — is the server still v1?' : ''}`);

    await sleep(1000);
    check('Desktop: screenshot desktop.png', (await shot(A.page, 'desktop.png')) > 0, screenshots['desktop.png']?.bytes + ' bytes');
    const ovD = await overflowOf(A.page);
    metrics.desktopOverflow = ovD;
    check('Desktop: no horizontal overflow', !!ovD && ovD.scrollWidth <= ovD.innerWidth + 1, JSON.stringify(ovD));

    // Keyboard movement (whichever direction is open)
    await A.page.evaluate(() => { document.activeElement?.blur?.(); }).catch(() => {});
    let movedKey = null; let moveDist = 0;
    for (const key of ['w', 'a', 's', 'd']) {
      const before = normMe((await office(A.page)).me);
      await A.page.keyboard.down(key); await sleep(1000); await A.page.keyboard.up(key); await sleep(350);
      const after = normMe((await office(A.page)).me);
      moveDist = before && after ? Math.hypot(after.x - before.x, after.y - before.y) : 0;
      if (moveDist > 0.2) { movedKey = key; metrics.desktopMove = { key, before, after, dist: +moveDist.toFixed(3) }; break; }
    }
    check('Desktop: keyboard movement changes the coordinates', !!movedKey,
      movedKey ? `key=${movedKey} dist=${moveDist.toFixed(2)} tile` : 'no direction moved');
    await sleep(2000);
    const fps = (await office(A.page)).fps;
    metrics.fps = fps;
    check('Desktop: FPS is read', Number.isFinite(fps) && fps > 0,
      `fps=${fps}${Number.isFinite(fps) && fps < 30 ? ' (warning: software headless)' : ''}`);

    // ===== 2) "Maya" joins the same room via the invite link; seeing, proximity and peer movement =====
    B = await newPage(browser, 'userB-Maya', { width: 1280, height: 800 });
    await goto(B.page, inviteUrl('Maya', 2));
    const joinedB = await waitJoined(B.page, 20000);
    check('Invite room: Maya joins via the invite link (?notour=1&day=0&room=&name=&auto=1&notour=1&day=0)', joinedB.ok,
      joinedB.ok ? `me=${JSON.stringify(joinedB.value.me)}` : `last=${JSON.stringify(joinedB.last)}`);
    if (!joinedB.ok) throw new Error('user B never joined');
    const idB = joinedB.value.me.id;
    metrics.ids = { A: idA, B: idB };

    const seen = await waitFor(async () => {
      const [oA, oB] = await Promise.all([office(A.page), office(B.page)]);
      const pA = normPeers(oA.peers); const pB = normPeers(oB.peers);
      return pA.some((p) => p.name === 'Maya') && pB.some((p) => p.name === 'Alex') ? { pA, pB } : null;
    }, 15000);
    check('Two users: both see each other in peers()', seen.ok,
      seen.ok ? `A.peers=${JSON.stringify(seen.value.pA.map((p) => p.name))} B.peers=${JSON.stringify(seen.value.pB.map((p) => p.name))}`
        : `last=${JSON.stringify(seen.last)}`);

    await teleport(A.page, POS.lobbyA);
    await teleport(B.page, POS.lobbyB);
    const near = await waitFor(async () => {
      const [oA, oB] = await Promise.all([office(A.page), office(B.page)]);
      const nA = normIds(oA.nearIds); const nB = normIds(oB.nearIds);
      const peerB = normPeers(oA.peers).find((p) => p.name === 'Maya');
      const coordsOk = peerB && peerB.x !== null && Math.abs(peerB.x - POS.lobbyB[0]) < 1 && Math.abs(peerB.y - POS.lobbyB[1]) < 1;
      return nA.length && nB.length && coordsOk ? { nA, nB, peerB } : null;
    }, 10000);
    check('Two users: close together in the lobby => both nearIds filled and peer coordinates correct', near.ok,
      near.ok ? `nearA=${JSON.stringify(near.value.nA)} nearB=${JSON.stringify(near.value.nB)}` : `last=${JSON.stringify(near.last)}`);
    await sleep(800);
    check('Screenshot two-users.png', (await shot(A.page, 'two-users.png')) > 0, screenshots['two-users.png']?.bytes + ' bytes');

    const bViewBefore = normPeers((await office(B.page)).peers).find((p) => p.name === 'Alex');
    await teleport(A.page, POS.lobbyA2);
    const peerMoved = await waitFor(async () => {
      const p = normPeers((await office(B.page)).peers).find((x) => x.name === 'Alex');
      return p && p.x !== null && bViewBefore?.x != null && Math.abs(p.x - bViewBefore.x) > 1 ? p : null;
    }, 10000);
    check("Two users: Alex's movement is seen on Maya's page", peerMoved.ok,
      `before=${JSON.stringify(bViewBefore)} after=${JSON.stringify(peerMoved.value)}`);
    await teleport(A.page, POS.lobbyA);
    await waitFor(async () => normIds((await office(A.page)).nearIds).length > 0, 8000);

    // ===== 3) Chat + reply + reaction =====
    const stamp = Date.now();
    const allText = `hello everyone ${stamp}`;
    await A.page.evaluate(async (t) => { await window.__office.sendChat(t, 'all'); }, allText);
    const chatAll = await waitFor(async () => {
      const oB = await office(B.page);
      if (chatTexts(oB.chatLog).some((t) => t.includes(allText))) return 'chatLog';
      if (await domHas(B.page, allText)) return 'DOM';
      const wire = (await wsMsgs(B.page, ['chat'])).find((m) => String(m.text || '').includes(allText));
      return wire ? `wire mid=${wire.mid ?? '—'}` : null;
    }, 10000);
    check('Chat: all message reaches the other user', chatAll.ok, `via=${chatAll.value} text="${allText}"`);
    const midOfAll = (await wsMsgs(B.page, ['chat'])).find((m) => String(m.text || '').includes(allText))?.mid
      || (Array.isArray((await office(B.page)).chatLog)
        ? (await office(B.page)).chatLog.find((c) => String(c?.text || '').includes(allText))?.mid : null);

    const replyText = `Maya reply ${stamp}`;
    const replyVia = await hookOrSend(B.page, 'sendChatReply', [replyText, midOfAll],
      { t: 'chat', scope: 'all', text: replyText, replyTo: midOfAll || 'qa2-no-mid', mid: `qa2-reply-${stamp}` });
    const replySeen = await waitFor(async () => {
      const wire = (await wsMsgs(A.page, ['chat'])).find((m) => String(m.text || '').includes(replyText));
      if (wire) return `wire replyTo=${wire.replyTo ?? '—'}`;
      if (chatTexts((await office(A.page)).chatLog).some((t) => t.includes(replyText))) return 'chatLog';
      return (await domHas(A.page, replyText)) ? 'DOM' : null;
    }, 10000);
    check('Chat: reply (replyTo) reaches the original sender', replySeen.ok && !!midOfAll,
      `via=${replyVia}/${replySeen.value} mid=${midOfAll ?? 'server made no mid'}`);

    const reactVia = await hookOrSend(B.page, 'chatReact', [midOfAll, '👍'],
      { t: 'chat-react', mid: midOfAll || 'qa2-no-mid', emoji: '👍' });
    const reactSeen = await waitFor(async () => {
      const wire = (await wsMsgs(A.page, ['chat-react'])).find((m) => m.mid === midOfAll && String(m.emoji || '').includes('👍'));
      if (wire) return 'wire';
      return (await domHas(A.page, '👍')) ? 'DOM' : null;
    }, 8000);
    check('Chat: thumbs-up reaction to the message (chat-react) reaches the other side', reactSeen.ok,
      `via=${reactVia}/${reactSeen.value} mid=${midOfAll ?? '—'}`);

    // Emote/sit (v2 relay) — one combined check
    const emoteVia = await hookOrSend(B.page, 'emote', [1], { t: 'emote', kind: 1 });
    const emoteSeen = await waitFor(async () =>
      ((await wsMsgs(A.page, ['emote'])).some((m) => m.kind === 1) ? 'wire' : null), 6000);
    check('Emote: emote relayed to the peer', emoteSeen.ok, `via=${emoteVia}/${emoteSeen.value}`);

    // Ping/pong (agent 12 coordination): the client sends {t:"ping",ts} every 4 seconds and
    // wants {t:"pong",ts} with the same ts; 15 seconds without pong = dead connection and reconnect.
    const pingTs = Date.now();
    const pingSentAt = Date.now();
    await pageSend(A.page, { t: 'ping', ts: pingTs });
    const pongSeen = await waitFor(async () => {
      const pong = (await wsMsgs(A.page, ['pong'])).find((m) => m.ts === pingTs);
      return pong ? { rttMs: Date.now() - pingSentAt } : null;
    }, 5000);
    metrics.pingPong = { ts: pingTs, ok: pongSeen.ok, rttMs: pongSeen.value?.rttMs ?? null };
    check('Ping: server answers {t:"ping",ts} with {t:"pong",ts} and the same ts', pongSeen.ok,
      pongSeen.ok ? `rtt~${pongSeen.value.rttMs}ms` : 'no pong with the same ts arrived (worker/local-server must implement it; otherwise the client reconnects every 15 seconds)');

    // ===== 4) sync: whiteboard/tasks/poll/game + latecomer =====
    const syncCases = [
      ['board2', { qa2: stamp, strokes: [{ x: 0.1, y: 0.2, c: '#000' }] }],
      ['tasks', { qa2: stamp, items: [{ id: 'qa2-t1', title: 'Test task', done: false }] }],
      ['poll', { qa2: stamp, q: 'Coffee or tea?', options: ['Coffee', 'Tea'], votes: {} }],
      ['game', { qa2: stamp, kind: 'ttt', board: [1, 0, 0, 0, 2, 0, 0, 0, 0], turn: 1 }],
    ];
    const syncVia = [];
    for (const [channel, data] of syncCases) {
      syncVia.push(`${channel}:${await hookOrSend(A.page, 'sync', [channel, data], { t: 'sync', channel, data })}`);
      await sleep(350); // contract sync rate cap: 4/sec/user
    }
    const syncRelay = await waitFor(async () => {
      const got = (await wsMsgs(B.page, ['sync']))
        .filter((m) => m.data && m.data.qa2 === stamp).map((m) => m.channel);
      return syncCases.every(([c]) => got.includes(c)) ? got : null;
    }, 10000);
    check('sync: all four channels board2/tasks/poll/game are relayed to the other user', syncRelay.ok,
      `via=${syncVia.join(' ')} got=${JSON.stringify(syncRelay.value)}`);

    late = rawClient(roomCode, 'Latecomer');
    const lateWelcome = await late.ready.catch((e) => ({ __error: e.message }));
    const lateSync = lateWelcome.sync || {};
    const lateOk = syncCases.every(([c]) => lateSync[c] && lateSync[c].qa2 === stamp);
    check('sync: latecomer gets the latest state of all four channels in welcome.sync', lateOk,
      `welcome.room=${lateWelcome.room ?? '—'} syncKeys=${JSON.stringify(Object.keys(lateSync))}${lateWelcome.__error ? ` error=${lateWelcome.__error}` : ''}`);
    late.close(); late = null;
    await sleep(600);

    // Collaboration/game panels in the UI (dock buttons) — click and screenshot whatever is found
    const panelCats = [
      ['whiteboard', ['whiteboard', 'collaboration', 'collab']],
      ['tasks', ['tasks', 'task']],
      ['poll', ['poll']],
      ['game', ['game', 'tic-tac-toe']],
    ];
    const panelsFound = [];
    for (const [cat, keywords] of panelCats) {
      const btn = await findClickable(A.page, keywords);
      if (btn) {
        panelsFound.push(`${cat}:${(await describeEl(btn))?.label || ''}`);
        await btn.click().catch(() => {});
        await sleep(700);
      }
    }
    metrics.panelsFound = panelsFound;
    check('UI: a collaboration/game panel button is found and opens', panelsFound.length >= 1,
      panelsFound.length ? panelsFound.join(' | ') : 'no button found with whiteboard/tasks/poll/game/collaboration keywords');
    check('Screenshot collab.png', (await shot(A.page, 'collab.png')) > 0, screenshots['collab.png']?.bytes + ' bytes');
    await A.page.keyboard.press('Escape').catch(() => {});
    await sleep(400);

    // ===== 5) Private space + knock =====
    await teleport(A.page, POS.meetingIn);
    await teleport(B.page, POS.meetingOut); // 3 tiles away but outside the private room
    await sleep(1500);
    const [oPrivA, oPrivB] = await Promise.all([office(A.page), office(B.page)]);
    const privOk = !normIds(oPrivA.nearIds).includes(String(idB))
      && !normIds(oPrivB.nearIds).includes(String(idA));
    check('Private: outside the meeting room at 3 tiles is not in the inside nearIds', privOk,
      `nearA=${JSON.stringify(normIds(oPrivA.nearIds))} nearB=${JSON.stringify(normIds(oPrivB.nearIds))} zoneA=${oPrivA.me?.zone}`);

    const knockVia = await hookOrSend(B.page, 'knock', [idA], { t: 'knock', to: idA });
    const knockSeen = await waitFor(async () => {
      const wire = (await wsMsgs(A.page, ['knock'])).find((m) => !m.to || m.to === idA);
      if (wire) return `wire from=${wire.from ?? '—'}`;
      const dom = await A.page.evaluate(() => /knocked|knocking|knock/i.test(document.body.innerText)).catch(() => false);
      return dom ? 'DOM' : null;
    }, 8000);
    check('Knock: Maya knock reaches Alex inside the private room', knockSeen.ok,
      `via=${knockVia}/${knockSeen.value}`);
    check('Screenshot private.png', (await shot(A.page, 'private.png')) > 0, screenshots['private.png']?.bytes + ' bytes');

    await teleport(B.page, POS.meetingIn2);
    const nearIn = await waitFor(async () => {
      const [oA, oB] = await Promise.all([office(A.page), office(B.page)]);
      return normIds(oA.nearIds).length && normIds(oB.nearIds).length ? true : null;
    }, 10000);
    check('Private: Maya entering the meeting room => both near', nearIn.ok, `waited=${nearIn.waitedMs}ms`);

    // ===== 6) Fake mic/camera + proximity RTC + disconnect on moving away =====
    const mediaA = await enableMediaViaUi(A.page, 'A');
    const mediaB = await enableMediaViaUi(B.page, 'B');
    metrics.mediaButtons = { A: mediaA, B: mediaB };
    check('Media: mic and camera buttons of both users found and turned on',
      mediaA.mic.found && mediaA.camera.found && mediaB.mic.found && mediaB.camera.found,
      `A.mic=${mediaA.mic.found} A.cam=${mediaA.camera.found} B.mic=${mediaB.mic.found} B.cam=${mediaB.camera.found}`);
    await sleep(1200);
    const [vA0, vB0] = await Promise.all([domVideos(A.page), domVideos(B.page)]);
    const localLive = (vs) => vs.some((v) => v.hasStream && v.tracks.some((t) => t.endsWith(':live')));
    check('Media: live local stream (fake mic/camera) on both pages', localLive(vA0) && localLive(vB0),
      `videosA=${JSON.stringify(vA0)} videosB=${JSON.stringify(vB0)}`);

    const rtcSummary = (r) => JSON.stringify((r || []).map(({ id, state, ice, hasRemote }) => ({ id, state, ice, hasRemote })));
    const rtcEntry = await waitFor(async () => {
      const [oA, oB] = await Promise.all([office(A.page), office(B.page)]);
      const rA = normRtc(oA.rtcStates); const rB = normRtc(oB.rtcStates);
      return rA.length && rB.length ? { rA, rB } : null;
    }, 15000, 500);
    check('RTC: proximity creates a peer connection entry on both sides (signaling)', rtcEntry.ok,
      rtcEntry.ok ? `A=${rtcSummary(rtcEntry.value.rA)} B=${rtcSummary(rtcEntry.value.rB)}` : `last=${JSON.stringify(rtcEntry.last)}`);

    const rtcConn = await waitFor(async () => {
      const [oA, oB, vA, vB] = await Promise.all([office(A.page), office(B.page), domVideos(A.page), domVideos(B.page)]);
      const rA = normRtc(oA.rtcStates); const rB = normRtc(oB.rtcStates);
      const okA = rA.some((r) => rtcConnected(r) && (r.hasRemote === true || (r.hasRemote === undefined && hasRemoteVideoEvidence(vA))));
      const okB = rB.some((r) => rtcConnected(r) && (r.hasRemote === true || (r.hasRemote === undefined && hasRemoteVideoEvidence(vB))));
      return okA && okB ? { rA, rB } : null;
    }, 20000, 500);
    metrics.rtcConnected = rtcConn.ok;
    check('RTC: close together => connected/completed + remote track (max 20 seconds)', rtcConn.ok,
      rtcConn.ok ? `A=${rtcSummary(rtcConn.value.rA)} B=${rtcSummary(rtcConn.value.rB)}`
        : 'did not connect within 20 seconds (UDP is blocked in the headless sandbox; re-measure on a real network)');

    await teleport(B.page, POS.far);
    const rtcFar = await waitFor(async () => {
      const [oA, oB] = await Promise.all([office(A.page), office(B.page)]);
      const rA = normRtc(oA.rtcStates); const rB = normRtc(oB.rtcStates);
      return rtcGone(rA) && rtcGone(rB) && normIds(oA.nearIds).length === 0 ? { rA, rB } : null;
    }, 15000, 500);
    check('RTC: Maya moving away => connection closed/removed and near empty', rtcFar.ok && rtcEntry.ok,
      rtcFar.ok ? `A=${rtcSummary(rtcFar.value.rA)} B=${rtcSummary(rtcFar.value.rB)}` : `last=${JSON.stringify(rtcFar.last)}`);

    // ===== 7) Other-room isolation =====
    outsider = rawClient(otherRoom, 'Outsider');
    const outWelcome = await outsider.ready.catch((e) => ({ __error: e.message }));
    const outText = `other room message ${stamp}`;
    if (!outWelcome.__error) outsider.send({ t: 'chat', scope: 'all', text: outText });
    await sleep(1200);
    const [wireA, wireB, oIsoA] = await Promise.all([
      wsMsgs(A.page, ['chat']), wsMsgs(B.page, ['chat']), office(A.page),
    ]);
    const leaked = [...wireA, ...wireB].some((m) => String(m.text || '').includes(outText))
      || normPeers(oIsoA.peers).some((p) => p.name === 'Outsider');
    check('Room isolation: the other-room user is not seen and their chat does not arrive',
      !outWelcome.__error && !leaked && outWelcome.room === otherRoom,
      `outsiderWelcome.room=${outWelcome.room ?? '—'} leaked=${leaked}${outWelcome.__error ? ` error=${outWelcome.__error}` : ''}`);
    outsider.close(); outsider = null;

    // ===== 8) Mobile 390x844 in the same invite room =====
    const M = await newPage(browser, 'mobile-Mobile', null);
    try {
      await M.page.emulate({
        viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      });
      await goto(M.page, inviteUrl('Mobile', 3));
      const joinedM = await waitJoined(M.page, 20000);
      check('Mobile: joins via the invite link at 390x844', joinedM.ok,
        joinedM.ok ? `me=${JSON.stringify(joinedM.value.me)}` : `last=${JSON.stringify(joinedM.last)}`);
      await sleep(1000);
      check('Mobile: screenshot mobile.png', (await shot(M.page, 'mobile.png')) > 0, screenshots['mobile.png']?.bytes + ' bytes');
      const ovM = await overflowOf(M.page);
      metrics.mobileOverflow = ovM;
      check('Mobile: no horizontal overflow (scrollWidth<=innerWidth+1)',
        !!ovM && ovM.scrollWidth <= ovM.innerWidth + 1, JSON.stringify(ovM));
    } finally {
      await M.ctx.close().catch(() => {});
    }
  } catch (e) {
    check('Scenario runs without a fatal error', false, e.message);
  } finally {
    late?.close(); outsider?.close();
    await A?.ctx.close().catch(() => {});
    await B?.ctx.close().catch(() => {});
    await browser.close().catch(() => {});
  }

  check('Console: no console error/pageerror on any page', consoleErrors.length === 0,
    consoleErrors.length ? JSON.stringify(consoleErrors.slice(0, 10))
      : `0 error (${webglWarnings.length} software-WebGL warnings reported separately)`);

  const passed = checks.filter((c) => c.pass).length;
  const summary = {
    baseUrl, outDir, roomCode,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    pass: passed === checks.length,
    total: checks.length, passed, failed: checks.length - passed,
    loginFallback, metrics, screenshots, checks,
    consoleErrors, webglWarnings, otherWarnings,
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.pass ? 0 : 1);
}

main().catch((e) => {
  console.log(JSON.stringify({
    baseUrl, outDir, roomCode, pass: false, fatal: e.message,
    hint: 'Is the local server up? (node tools/local-server.mjs on port 8791) and is dist built?',
    checks, consoleErrors, webglWarnings,
  }, null, 2));
  process.exit(2);
});
