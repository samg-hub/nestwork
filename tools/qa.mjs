#!/usr/bin/env node
// Nestwork automated QA — mandatory contract scenario with real asserts.
// Usage: node tools/qa.mjs [baseUrl] [outDir]
// Output: JSON summary on stdout (logs on stderr), exit code: 0=all pass, 1=assert failure, 2=fatal error (e.g. server is down).
// Selectors are resilient: first the window.__office hook and English button text, not fragile classes.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let puppeteer;
try {
  puppeteer = require('puppeteer-core');
} catch {
  puppeteer = require(path.join(os.homedir(), 'workspace/tools/shot/node_modules/puppeteer-core'));
}
const CHROME = process.env.CHROME_PATH
  || path.join(os.homedir(), 'workspace/tools/shot/chrome-headless-shell/linux-159.0.8154.112/chrome-headless-shell-linux64/chrome-headless-shell');

const baseUrl = (process.argv[2] || 'http://127.0.0.1:8791').replace(/\/+$/, '');
const outDir = path.resolve((process.argv[3] || path.join(os.homedir(), 'workspace/projects/gather-blood/work/qa')).replace(/^~(?=\/)/, os.homedir()));

// ---------- assert framework ----------
const checks = [];
const metrics = {};
const screenshots = {};
const consoleErrors = [];   // any error = fail
const webglWarnings = [];   // known software-WebGL warnings — reported separately, not failures
const otherWarnings = [];
let loginFallback = false;  // set if the login selector was not found and we fell back to ?auto=1
const startedAt = Date.now();

function log(...a) { console.error('[qa]', ...a); }
function check(name, cond, details = '') {
  const pass = !!cond;
  checks.push({ name, pass, details: String(details ?? '') });
  log(pass ? 'PASS' : 'FAIL', name, details ? `— ${details}` : '');
  return pass;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Waits for a condition; fn returning truthy means it holds. The last value is kept for reporting.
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

// ---------- reading and normalizing the __office hook (do not assume exact output shapes) ----------
async function office(page) {
  return page.evaluate(async () => {
    const o = window.__office;
    if (!o) return null;
    const grab = async (fn) => { try { return typeof fn === 'function' ? await fn.call(o) : undefined; } catch (e) { return { __error: String(e && e.message || e) }; } };
    return {
      ready: await grab(o.ready),
      me: await grab(o.me),
      peers: await grab(o.peers),
      nearIds: await grab(o.nearIds),
      rtcStates: await grab(o.rtcStates),
      chatLog: await grab(o.chatLog),
      fps: await grab(o.fps),
    };
  }).catch((e) => ({ __pageError: e.message }));
}
function normMe(me) {
  if (!me || typeof me !== 'object') return null;
  if (Array.isArray(me)) return Number.isFinite(me[0]) && Number.isFinite(me[1]) ? { x: me[0], y: me[1] } : null;
  const x = me.x ?? me.pos?.x ?? me.position?.x;
  const y = me.y ?? me.pos?.y ?? me.position?.y;
  return Number.isFinite(x) && Number.isFinite(y) ? { ...me, x, y } : null;
}
function normPeers(peers) {
  const arr = Array.isArray(peers) ? peers : (peers && typeof peers === 'object' ? Object.entries(peers).map(([id, v]) => ({ id, ...(v || {}) })) : []);
  return arr.filter((p) => p && typeof p === 'object').map((p) => ({
    id: p.id ?? p.peerId ?? p.slot ?? null,
    name: p.name ?? null,
    x: Number.isFinite(p.x) ? p.x : (Number.isFinite(p.pos?.x) ? p.pos.x : null),
    y: Number.isFinite(p.y) ? p.y : (Number.isFinite(p.pos?.y) ? p.pos.y : null),
    raw: p,
  }));
}
function normIds(ids) {
  if (!Array.isArray(ids)) return [];
  return ids.map((i) => (i && typeof i === 'object' ? String(i.id ?? i.peerId ?? '') : String(i))).filter(Boolean);
}
function normRtc(raw) {
  const entries = Array.isArray(raw)
    ? raw.map((v) => [v?.id ?? v?.peerId ?? v?.remoteId ?? null, v])
    : (raw && typeof raw === 'object' ? Object.entries(raw) : []);
  return entries.map(([id, v]) => {
    if (typeof v === 'string') return { id: String(id), state: v, ice: null, hasRemote: undefined, raw: v };
    v = v || {};
    const state = v.connectionState ?? v.state ?? v.pcState ?? null;
    const ice = v.iceConnectionState ?? v.iceState ?? null;
    let hasRemote = v.hasRemoteTrack ?? v.hasRemoteTracks ?? v.hasRemoteVideo ?? v.hasRemoteAudio;
    if (hasRemote === undefined && Array.isArray(v.remoteTracks)) hasRemote = v.remoteTracks.length > 0;
    if (hasRemote === undefined && typeof v.remoteTrackCount === 'number') hasRemote = v.remoteTrackCount > 0;
    if (hasRemote === undefined && v.remoteTrack) hasRemote = true;
    if (hasRemote === undefined && v.remoteStream) hasRemote = true;
    return { id: String(v.id ?? v.peerId ?? v.remoteId ?? id), state, ice, hasRemote, raw: v };
  });
}
const rtcConnected = (r) => ['connected', 'completed'].includes(r.state) || ['connected', 'completed'].includes(r.ice);
const rtcGone = (list) => list.length === 0 || list.every((r) => r.state === 'closed' || r.ice === 'closed');
function chatTexts(chatLog) {
  if (!Array.isArray(chatLog)) return [];
  return chatLog.map((c) => (typeof c === 'string' ? c : String(c?.text ?? c?.message ?? '')));
}
// DOM videos: evidence of a remote track when rtcStates does not report it.
async function domVideos(page) {
  return page.evaluate(() => [...document.querySelectorAll('video')].map((v) => ({
    w: v.videoWidth, h: v.videoHeight, readyState: v.readyState, muted: v.muted,
    hasStream: !!v.srcObject,
    tracks: v.srcObject?.getTracks ? v.srcObject.getTracks().map((t) => `${t.kind}:${t.readyState}`) : [],
  }))).catch(() => []);
}
const hasRemoteVideoEvidence = (videos) =>
  videos.some((v) => v.hasStream && !v.muted && v.tracks.some((t) => t.endsWith(':live')))
  || videos.filter((v) => v.hasStream && v.w > 0).length >= 2; // local + remote

async function waitJoined(page, timeoutMs = 20000) {
  return waitFor(async () => {
    const o = await office(page);
    const me = o && normMe(o.me);
    return me ? { office: o, me } : null;
  }, timeoutMs);
}
async function teleport(page, x, y) {
  await page.evaluate(async (tx, ty) => { await window.__office.teleport(tx, ty); }, x, y);
  await sleep(400);
}

// ---------- finding UI elements by English text (not fragile classes) ----------
// In-page function: returns visible clickable candidates scored by text/aria-label match.
function findClickableInPage(keywords) {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden';
  };
  const label = (el) => [el.getAttribute('aria-label'), el.getAttribute('title'), el.innerText, el.textContent]
    .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim();
  const els = [...document.querySelectorAll('button, [role="button"], a, input[type="submit"], input[type="button"]')].filter(visible);
  let best = null, bestScore = -1;
  for (const el of els) {
    const text = label(el);
    const low = text.toLowerCase();
    for (let i = 0; i < keywords.length; i++) {
      if (!low.includes(keywords[i].toLowerCase())) continue;
      // Earlier keyword = more precise; shorter label = main button, not help text; aria-pressed means a stateful media button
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
async function describeEl(el) {
  if (!el) return null;
  return el.evaluate((e) => ({
    tag: e.tagName,
    label: (e.getAttribute('aria-label') || e.getAttribute('title') || e.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 60),
    pressed: e.getAttribute('aria-pressed'),
    className: String(e.className || '').slice(0, 60),
  })).catch(() => null);
}

// Login via the real UI: type name, pick avatar, click join. Returns false if a selector is not found so we can fall back.
async function loginViaUi(page, name) {
  const inputHandle = await page.evaluateHandle(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; };
    const inputs = [...document.querySelectorAll('input')].filter((i) => visible(i) && !['checkbox', 'radio', 'hidden', 'submit', 'button', 'file'].includes((i.type || 'text').toLowerCase()));
    const hint = (i) => [i.placeholder, i.getAttribute('aria-label'), i.name, i.id].filter(Boolean).join(' ');
    return inputs.find((i) => /name/i.test(hint(i))) || inputs[0] || null;
  }).catch(() => null);
  const input = inputHandle?.asElement?.() || null;
  if (!input) { log('login: name input not found'); return false; }
  await input.click();
  await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
  await page.keyboard.press('Backspace');
  await page.keyboard.type(name, { delay: 40 });

  // Avatar choice: [data-avatar] or an element with avatar in aria/class; otherwise login-form buttons (except the join button)
  const avatarHandle = await page.evaluateHandle(() => {
    const visible = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden'; };
    const byData = [...document.querySelectorAll('[data-avatar]')].filter(visible);
    if (byData.length) return byData[1] || byData[0];
    const byHint = [...document.querySelectorAll('button, [role="button"], [role="radio"], label')].filter(visible)
      .filter((el) => /avatar/i.test([el.getAttribute('aria-label'), el.getAttribute('title'), el.className].filter(Boolean).join(' ')));
    if (byHint.length) return byHint[1] || byHint[0];
    return null;
  }).catch(() => null);
  const avatarEl = avatarHandle?.asElement?.() || null;
  if (avatarEl) {
    await avatarEl.click().catch(() => {});
    log('login: avatar selected', JSON.stringify(await describeEl(avatarEl)));
  } else {
    log('login: avatar selector not found (continuing with default avatar)');
  }

  const joinBtn = await findClickable(page, ['join office', 'join', 'enter office', 'enter', 'start']);
  if (!joinBtn) { log('login: join button not found'); return false; }
  log('login: join button', JSON.stringify(await describeEl(joinBtn)));
  await joinBtn.click();
  return true;
}

// Turning mic/camera on via the UI; if already on (aria-pressed=true) does not click again so it does not turn off.
async function enableMediaViaUi(page, label) {
  const out = {};
  const targets = [
    ['mic', ['microphone', 'mic', 'sound']],
    ['camera', ['camera', 'video', 'picture']],
  ];
  for (const [kind, keywords] of targets) {
    const btn = await findClickable(page, keywords);
    if (!btn) { out[kind] = { found: false }; continue; }
    const before = await describeEl(btn);
    if (before?.pressed === 'true') {
      out[kind] = { found: true, alreadyOn: true, ...before };
    } else {
      await btn.click().catch((e) => log(`${label} ${kind} click error`, e.message));
      await sleep(700);
      out[kind] = { found: true, clicked: true, before, after: await describeEl(btn) };
    }
    log(`${label} media ${kind}:`, JSON.stringify(out[kind]));
  }
  return out;
}

// ---------- collecting console errors ----------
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
async function newContext(browser) {
  return browser.createBrowserContext ? browser.createBrowserContext() : browser.createIncognitoBrowserContext();
}
async function grantMedia(context) {
  try { await context.overridePermissions(new URL(baseUrl).origin, ['camera', 'microphone']); } catch (e) { log('overridePermissions:', e.message); }
}
async function goto(page, url) {
  await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30000 });
  const hook = await waitFor(async () => page.evaluate(() => !!window.__office).catch(() => false), 15000);
  if (!hook.ok) log('warning: window.__office not found within 15s at', url);
  return hook.ok;
}

// ---------- scenario ----------
async function main() {
  fs.mkdirSync(outDir, { recursive: true });
  const browser = await puppeteer.launch({
    executablePath: CHROME,
    headless: true,
    args: [
      '--no-sandbox', '--disable-dev-shm-usage',
      '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream',
      '--autoplay-policy=no-user-gesture-required',
      // software WebGL allowed (headless without GPU)
      '--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader',
      '--window-size=1440,900',
    ],
  });

  try {
    // ===== 1) Desktop 1440x900: "Alex" logs in via the real UI, moves with W, FPS =====
    try {
      const ctx = await newContext(browser); await grantMedia(ctx);
      const page = await ctx.newPage(); watchConsole(page, 'desktop');
      await page.setViewport({ width: 1440, height: 900 });
      await goto(page, baseUrl + '/');
      let viaUi = await loginViaUi(page, 'Alex').catch((e) => { log('loginViaUi error', e.message); return false; });
      let joined = viaUi ? await waitJoined(page, 15000) : { ok: false };
      if (!joined.ok) {
        loginFallback = true;
        log('login UI failed/not found -> fallback ?auto=1');
        await goto(page, `${baseUrl}/?name=${encodeURIComponent('Alex')}&avatar=1&auto=1`);
        joined = await waitJoined(page, 20000);
        viaUi = false;
      }
      check('Desktop: Alex joins and __office.me() is ready', joined.ok,
        joined.ok ? `viaUi=${viaUi} fallback=${loginFallback} me=${JSON.stringify(joined.value.me)}` : `me never arrived; last=${JSON.stringify(joined.last)}`);
      if (joined.ok) {
        await sleep(1000);
        const bytes = await shot(page, 'desktop.png');
        check('Desktop: screenshot desktop.png', bytes > 0, `${bytes} bytes`);

        // Remove focus from the chat/name input so W moves instead of typing
        await page.evaluate(() => { document.activeElement?.blur?.(); }).catch(() => {});
        const before = normMe((await office(page)).me);
        await page.keyboard.down('w');
        await sleep(1200);
        await page.keyboard.up('w');
        await sleep(400);
        const after = normMe((await office(page)).me);
        const dist = before && after ? Math.hypot(after.x - before.x, after.y - before.y) : 0;
        metrics.desktopMove = { before, after, dist: +dist.toFixed(3) };
        check('Desktop: holding W changes the coordinates', dist > 0.2,
          `before=${JSON.stringify(before)} after=${JSON.stringify(after)} dist=${dist.toFixed(2)} tile`);

        await sleep(3000);
        const fps = (await office(page)).fps;
        metrics.fps = fps;
        check('Desktop: FPS is read after 3 seconds', Number.isFinite(fps) && fps > 10,
          `fps=${fps}${Number.isFinite(fps) && fps < 50 ? ' (warning: below the contract target of 50 on headless)' : ''}`);
      }
      await ctx.close().catch(() => {});
      await sleep(800); // let the server register the leave so the two-user scenario starts clean
    } catch (e) {
      check('Desktop: scenario runs without a fatal error', false, e.message);
    }

    // ===== 2) Mobile 390x844: "Maya" joins with auto, no horizontal overflow =====
    try {
      const ctx = await newContext(browser); await grantMedia(ctx);
      const page = await ctx.newPage(); watchConsole(page, 'mobile');
      await page.emulate({
        viewport: { width: 390, height: 844, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
        userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
      });
      await goto(page, `${baseUrl}/?name=${encodeURIComponent('Maya')}&avatar=2&auto=1`);
      const joined = await waitJoined(page, 20000);
      check('Mobile: Maya joins with ?name&avatar&auto=1', joined.ok,
        joined.ok ? `me=${JSON.stringify(joined.value.me)}` : `last=${JSON.stringify(joined.last)}`);
      await sleep(1000);
      const bytes = await shot(page, 'mobile.png');
      check('Mobile: screenshot mobile.png', bytes > 0, `${bytes} bytes`);
      const overflow = await page.evaluate(() => ({
        innerWidth: window.innerWidth,
        scrollWidth: Math.max(document.documentElement.scrollWidth, document.body?.scrollWidth || 0),
      }));
      metrics.mobileOverflow = overflow;
      check('Mobile: no horizontal overflow (scrollWidth<=innerWidth+1)',
        overflow.scrollWidth <= overflow.innerWidth + 1, JSON.stringify(overflow));
      await ctx.close().catch(() => {});
      await sleep(800);
    } catch (e) {
      check('Mobile: scenario runs without a fatal error', false, e.message);
    }

    // ===== 3+4) Two simultaneous users: presence, movement, chat, proximity audio/video and privacy =====
    let pageA, pageB, ctxA, ctxB;
    try {
      ctxA = await newContext(browser); ctxB = await newContext(browser);
      await grantMedia(ctxA); await grantMedia(ctxB);
      pageA = await ctxA.newPage(); watchConsole(pageA, 'userA-Alex');
      pageB = await ctxB.newPage(); watchConsole(pageB, 'userB-Maya');
      await pageA.setViewport({ width: 1280, height: 800 });
      await pageB.setViewport({ width: 1280, height: 800 });
      await goto(pageA, `${baseUrl}/?name=${encodeURIComponent('Alex')}&avatar=1&auto=1`);
      await goto(pageB, `${baseUrl}/?name=${encodeURIComponent('Maya')}&avatar=2&auto=1`);
      const [jA, jB] = await Promise.all([waitJoined(pageA), waitJoined(pageB)]);
      check('Two users: both joined', jA.ok && jB.ok, `A=${jA.ok} B=${jB.ok}`);

      const seen = await waitFor(async () => {
        const [oA, oB] = await Promise.all([office(pageA), office(pageB)]);
        const pA = normPeers(oA.peers), pB = normPeers(oB.peers);
        const aSeesB = pA.some((p) => p.name === 'Maya') || pA.length >= 1;
        const bSeesA = pB.some((p) => p.name === 'Alex') || pB.length >= 1;
        return aSeesB && bSeesA ? { pA, pB } : null;
      }, 15000);
      check('Two users: both see each other in peers()', seen.ok,
        seen.ok ? `A.peers=${JSON.stringify(seen.value.pA.map((p) => p.name))} B.peers=${JSON.stringify(seen.value.pB.map((p) => p.name))}`
          : `last=${JSON.stringify(seen.last)}`);

      // Close together in the lobby (proximity radius 5 tiles)
      await teleport(pageA, 24, 26.5);
      await teleport(pageB, 25.5, 26.5);
      const near = await waitFor(async () => {
        const [oA, oB] = await Promise.all([office(pageA), office(pageB)]);
        const nA = normIds(oA.nearIds), nB = normIds(oB.nearIds);
        const peerB = normPeers(oA.peers).find((p) => p.name === 'Maya') || normPeers(oA.peers)[0];
        const coordsOk = peerB && peerB.x !== null && Math.abs(peerB.x - 25.5) < 1.0 && Math.abs(peerB.y - 26.5) < 1.0;
        return nA.length && nB.length && coordsOk ? { nA, nB, peerB } : null;
      }, 10000);
      check('Two users: teleport close together => both nearIds filled and peer coordinates correct', near.ok,
        near.ok ? `nearA=${JSON.stringify(near.value.nA)} nearB=${JSON.stringify(near.value.nB)} peerB=${JSON.stringify(near.value.peerB)}`
          : `last=${JSON.stringify(near.last)}`);

      // One moving is seen by the other
      const bViewBefore = normPeers((await office(pageB)).peers).find((p) => p.name === 'Alex') || normPeers((await office(pageB)).peers)[0];
      await teleport(pageA, 22, 26.5); // still within Maya proximity radius (distance 3.5)
      const moved = await waitFor(async () => {
        const p = normPeers((await office(pageB)).peers).find((x) => x.name === 'Alex') || normPeers((await office(pageB)).peers)[0];
        return p && p.x !== null && bViewBefore?.x != null && Math.abs(p.x - bViewBefore.x) > 1 ? p : null;
      }, 10000);
      check("Two users: Alex's movement is seen on Maya's page", moved.ok,
        `before=${JSON.stringify(bViewBefore)} after=${JSON.stringify(moved.value)}`);
      await teleport(pageA, 24, 26.5);
      await waitFor(async () => normIds((await office(pageA)).nearIds).length > 0, 8000);

      // All-chat
      const allText = `hello everyone ${Date.now()}`;
      await pageA.evaluate(async (t) => { await window.__office.sendChat(t, 'all'); }, allText);
      const chatAll = await waitFor(async () => {
        const oB = await office(pageB);
        if (chatTexts(oB.chatLog).some((t) => t.includes(allText))) return 'chatLog';
        const inDom = await pageB.evaluate((t) => document.body.innerText.includes(t), allText).catch(() => false);
        return inDom ? 'DOM' : null;
      }, 10000);
      check('Chat: all message reaches the other user (chatLog/DOM)', chatAll.ok, `via=${chatAll.value} text="${allText}"`);

      // Near chat (both are close together)
      const nearText = `hello nearby ${Date.now()}`;
      await pageB.evaluate(async (t) => { await window.__office.sendChat(t, 'near'); }, nearText);
      const chatNear = await waitFor(async () => {
        const oA = await office(pageA);
        if (chatTexts(oA.chatLog).some((t) => t.includes(nearText))) return 'chatLog';
        const inDom = await pageA.evaluate((t) => document.body.innerText.includes(t), nearText).catch(() => false);
        return inDom ? 'DOM' : null;
      }, 10000);
      check('Chat: near message arrives while close together', chatNear.ok, `via=${chatNear.value} text="${nearText}"`);

      // ===== 4) Proximity audio/video =====
      const mediaA = await enableMediaViaUi(pageA, 'A');
      const mediaB = await enableMediaViaUi(pageB, 'B');
      metrics.mediaButtons = { A: mediaA, B: mediaB };
      check('Media: mic and camera buttons found and turned on in the UI of both users',
        mediaA.mic.found && mediaA.camera.found && mediaB.mic.found && mediaB.camera.found,
        `A.mic=${mediaA.mic.found} A.cam=${mediaA.camera.found} B.mic=${mediaB.mic.found} B.cam=${mediaB.camera.found}`);

      const waitRtcConnected = async (timeoutMs) => waitFor(async () => {
        const [oA, oB, vA, vB] = await Promise.all([office(pageA), office(pageB), domVideos(pageA), domVideos(pageB)]);
        const rA = normRtc(oA.rtcStates), rB = normRtc(oB.rtcStates);
        const okA = rA.some((r) => rtcConnected(r) && (r.hasRemote === true || (r.hasRemote === undefined && hasRemoteVideoEvidence(vA))));
        const okB = rB.some((r) => rtcConnected(r) && (r.hasRemote === true || (r.hasRemote === undefined && hasRemoteVideoEvidence(vB))));
        return okA && okB ? { rA, rB, vA, vB } : null;
      }, timeoutMs, 500);
      const waitRtcGone = async (timeoutMs) => waitFor(async () => {
        const [oA, oB] = await Promise.all([office(pageA), office(pageB)]);
        const rA = normRtc(oA.rtcStates), rB = normRtc(oB.rtcStates);
        return rtcGone(rA) && rtcGone(rB) ? { rA, rB } : null;
      }, timeoutMs, 500);
      const rtcSummary = (r) => JSON.stringify((r || []).map(({ id, state, ice, hasRemote }) => ({ id, state, ice, hasRemote })));

      const rtc1 = await waitRtcConnected(20000);
      metrics.rtcNear = rtc1.ok ? { A: rtc1.value.rA, B: rtc1.value.rB } : { last: rtc1.last };
      check('RTC: close together => connected/completed + remote track (max 20 seconds)', rtc1.ok,
        rtc1.ok ? `A=${rtcSummary(rtc1.value.rA)} B=${rtcSummary(rtc1.value.rB)} videosA=${JSON.stringify(rtc1.value.vA)}`
          : `did not connect within 20 seconds; last=${JSON.stringify(rtc1.last)}`);
      await sleep(1000);
      const bytesTwo = await shot(pageA, 'two-users.png');
      check('Screenshot two-users.png (close together with video)', bytesTwo > 0, `${bytesTwo} bytes`);

      // Moving apart in a public space (cafe, far away) => connection closes/is removed
      await teleport(pageB, 44, 26);
      const rtcFar = await waitRtcGone(15000);
      check('RTC: moving apart => connection closes/is removed', rtcFar.ok,
        rtcFar.ok ? `A=${rtcSummary(rtcFar.value.rA)} B=${rtcSummary(rtcFar.value.rB)}` : `last=${JSON.stringify(rtcFar.last)}`);

      // Inside the meeting room (private zone 1: 34,1,13,10) => reconnect
      await teleport(pageA, 40, 5);
      await teleport(pageB, 42, 5);
      const rtcMeeting = await waitRtcConnected(20000);
      check('RTC: both inside the meeting room (40,5 and 42,5) => connection re-established', rtcMeeting.ok,
        rtcMeeting.ok ? `A=${rtcSummary(rtcMeeting.value.rA)} B=${rtcSummary(rtcMeeting.value.rB)}`
          : `did not connect within 20 seconds; last=${JSON.stringify(rtcMeeting.last)}`);
      await sleep(1000);
      const bytesMeeting = await shot(pageA, 'meeting.png');
      check('Screenshot meeting.png', bytesMeeting > 0, `${bytesMeeting} bytes`);

      // Privacy: one leaves the meeting room (30,5) => disconnect
      await teleport(pageB, 30, 5);
      const rtcPrivacy = await waitRtcGone(15000);
      const nearAfterExit = normIds((await office(pageA)).nearIds);
      check('RTC privacy: one leaving the meeting room to (30,5) => connection cut and near empty', rtcPrivacy.ok && nearAfterExit.length === 0,
        `rtcGone=${rtcPrivacy.ok} nearA=${JSON.stringify(nearAfterExit)}${rtcPrivacy.ok ? '' : ` last=${JSON.stringify(rtcPrivacy.last)}`}`);
    } catch (e) {
      check('Two users/RTC: scenario runs without a fatal error', false, e.message);
    } finally {
      await ctxA?.close().catch(() => {});
      await ctxB?.close().catch(() => {});
    }
  } finally {
    await browser.close().catch(() => {});
  }

  // ===== 5) Console errors: any error = fail (software WebGL separate) =====
  check('Console: no console error/pageerror on any page', consoleErrors.length === 0,
    consoleErrors.length ? JSON.stringify(consoleErrors.slice(0, 10)) : `0 error (${webglWarnings.length} software-WebGL warnings reported separately)`);

  const passed = checks.filter((c) => c.pass).length;
  const summary = {
    baseUrl, outDir,
    startedAt: new Date(startedAt).toISOString(),
    durationMs: Date.now() - startedAt,
    pass: passed === checks.length,
    total: checks.length, passed, failed: checks.length - passed,
    loginFallback,
    metrics, screenshots, checks,
    consoleErrors, webglWarnings, otherWarnings,
  };
  console.log(JSON.stringify(summary, null, 2));
  process.exit(summary.pass ? 0 : 1);
}

main().catch((e) => {
  console.log(JSON.stringify({
    baseUrl, outDir, pass: false, fatal: e.message,
    hint: 'Is the local server up? (node tools/local-server.mjs on port 8791) and is dist built?',
    checks, consoleErrors, webglWarnings,
  }, null, 2));
  process.exit(2);
});
