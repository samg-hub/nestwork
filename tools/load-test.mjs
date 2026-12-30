#!/usr/bin/env node
// Nestwork load test — 30 simulated clients against the local server (local only; never the live link).
// Usage: node tools/load-test.mjs [clients=30] [durationSec=15] [port=auto]
// Starts the local server (tools/local-server.mjs) itself on a free port and closes it at the end.
// Each client: joins with name/look/title in room load-xxxx, random movement 4/sec, all-chat
// every ~2 sec (with mid and sometimes replyTo), tasks-channel sync every ~1 sec, ping with ts every 1 sec.
// Measures: join time, ping/pong RTT (ts must come back unchanged — contract with agent 12 net.js),
// chat and sync relay latency (ts inside the message, same machine clock), message rates, errors and disconnects.
// Output: JSON on stdout (logs on stderr), exit: 0=pass, 1=criteria failed, 2=fatal error.
// If the server is still v1 (no room/sync/pong-ts) the report says so explicitly and those parts
// count as "unsupported", not load errors; the other numbers are real.

import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
let WebSocket;
try { WebSocket = require('ws'); }
catch { WebSocket = require(path.join(os.homedir(), 'workspace/tools/shot/node_modules/ws')); }

if (process.argv.includes('--help') || process.argv.includes('-h')) {
  console.log('usage: node tools/load-test.mjs [clients=30] [durationSec=15] [port=auto-free]');
  process.exit(0);
}
const CLIENTS = Math.max(1, Math.min(60, parseInt(process.argv[2] || '30', 10) || 30));
const DURATION_MS = Math.max(3, parseInt(process.argv[3] || '15', 10) || 15) * 1000;
const HERE = path.dirname(fileURLToPath(import.meta.url));
const SERVER_FILE = path.join(HERE, 'local-server.mjs');
const room = `load-${Date.now().toString(36).slice(-6)}`;

const log = (...a) => console.error('[load]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = () => Date.now();
function stats(arr) {
  if (!arr.length) return { n: 0, avg: null, p50: null, p95: null, p99: null, max: null };
  const s = [...arr].sort((a, b) => a - b);
  const q = (p) => s[Math.min(s.length - 1, Math.floor(p * s.length))];
  return {
    n: s.length,
    avg: +(s.reduce((a, b) => a + b, 0) / s.length).toFixed(2),
    p50: q(0.5), p95: q(0.95), p99: q(0.99), max: s[s.length - 1],
  };
}
function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const { port } = srv.address();
      srv.close(() => resolve(port));
    });
  });
}
async function waitHealth(port, timeoutMs = 15000) {
  const t0 = now();
  while (now() - t0 < timeoutMs) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/health`);
      if (res.ok) return await res.json().catch(() => ({ ok: true }));
    } catch { /* not up yet */ }
    await sleep(250);
  }
  return null;
}

// ---------- one simulated client ----------
function makeClient(i, port, agg) {
  const c = {
    i, name: `load-${i}`, id: null, ws: null, joined: false, closed: false,
    x: 4 + (i % 20), y: 32 + (i % 8), seq: 0, lastChatMid: null,
    timers: [], pendingPings: [],
  };
  const url = `ws://127.0.0.1:${port}/ws?room=${room}`;
  const connectAt = now();
  const ws = new WebSocket(url);
  c.ws = ws;
  const send = (obj) => {
    if (ws.readyState !== WebSocket.OPEN) return false;
    try { ws.send(JSON.stringify(obj)); agg.sent[obj.t] = (agg.sent[obj.t] || 0) + 1; return true; }
    catch { agg.sendErrors += 1; return false; }
  };
  c.send = send;

  c.ready = new Promise((resolve) => {
    const to = setTimeout(() => { agg.joinTimeouts += 1; resolve(false); }, 15000);
    ws.on('open', () => send({
      t: 'join', name: c.name, avatar: i % 8,
      look: { skin: i % 6, hairStyle: i % 6, hairColor: i % 8, body: i % 10, accessory: i % 5 },
      title: 'load-test',
    }));
    ws.on('message', (data) => {
      let m;
      try { m = JSON.parse(data.toString()); } catch { agg.badMessages += 1; return; }
      if (!m || typeof m.t !== 'string') { agg.badMessages += 1; return; }
      agg.received[m.t] = (agg.received[m.t] || 0) + 1;
      const t = now();
      switch (m.t) {
        case 'welcome':
          c.id = m.id; c.joined = true;
          agg.joinMs.push(t - connectAt);
          if (m.room === room) agg.welcomeRoomOk += 1;
          if ('sync' in m) agg.welcomeSyncOk += 1;
          clearTimeout(to); resolve(true);
          break;
        case 'pong': {
          // Agent 12 contract: pong must echo the same ping ts, not the server clock.
          const sentTs = c.pendingPings.shift();
          if (sentTs) agg.pingRttMs.push(t - sentTs);
          if (typeof m.ts === 'number' && m.ts === sentTs) agg.pongEchoTs += 1;
          else if (typeof m.ts === 'number') agg.pongTsMismatch += 1; // e.g. server ts=now
          else agg.pongWithoutTs += 1;
          break;
        }
        case 'chat': {
          // Text: lt|<sender>|<seq>|<ts> — relay latency from the same machine clock
          const parts = String(m.text || '').split('|');
          if (parts[0] === 'lt' && Number(parts[3])) agg.chatRelayMs.push(t - Number(parts[3]));
          if (m.mid) { agg.chatWithMid += 1; c.lastChatMid = m.mid; }
          if (m.replyTo) agg.chatWithReplyTo += 1;
          break;
        }
        case 'sync':
          if (m.data && typeof m.data.ts === 'number') agg.syncRelayMs.push(t - m.data.ts);
          break;
        case 'error':
          agg.errorMessages[String(m.msg || 'error').slice(0, 60)] =
            (agg.errorMessages[String(m.msg || 'error').slice(0, 60)] || 0) + 1;
          break;
        default:
          break; // move/join/leave/react/... were only counted
      }
    });
    ws.on('error', (e) => { agg.wsErrors += 1; log(`client ${i} ws error:`, e.message); });
    ws.on('close', (code) => {
      c.closed = true;
      if (!agg.stopping) { agg.unexpectedCloses += 1; log(`client ${i} closed unexpectedly code=${code}`); }
    });
  });

  c.startLoad = () => {
    // Movement: random step in lobby/terrace, 4/sec (server cap 20/sec)
    c.timers.push(setInterval(() => {
      c.x = Math.max(1, Math.min(62, c.x + (Math.random() - 0.5) * 1.6));
      c.y = Math.max(29, Math.min(42, c.y + (Math.random() - 0.5) * 1.2));
      send({ t: 'move', x: +c.x.toFixed(2), y: +c.y.toFixed(2), dir: Math.floor(Math.random() * 4), moving: 1 });
    }, 250));
    // All-chat every ~2 sec with our own mid and sometimes replyTo the last seen message
    const chatTimer = setInterval(() => {
      c.seq += 1;
      const msg = { t: 'chat', scope: 'all', text: `lt|${i}|${c.seq}|${now()}`, mid: `lt-${i}-${c.seq}` };
      if (c.lastChatMid && c.seq % 3 === 0) msg.replyTo = c.lastChatMid;
      send(msg);
    }, 2000);
    c.timers.push(chatTimer);
    // React to a message every ~4 sec (if we have seen a mid)
    c.timers.push(setInterval(() => {
      if (c.lastChatMid) send({ t: 'chat-react', mid: c.lastChatMid, emoji: '👍' });
    }, 4000));
    // Task sync every ~1 sec (contract cap 4/sec/user)
    c.timers.push(setInterval(() => {
      send({ t: 'sync', channel: 'tasks', data: { ts: now(), by: i, items: [{ id: `t${i}`, title: 'Load', done: false }] } });
    }, 1000));
    // Ping with ts every 1 sec — pong must echo the same ts (agent 12 net.js)
    c.timers.push(setInterval(() => {
      const ts = now();
      c.pendingPings.push(ts);
      if (c.pendingPings.length > 10) c.pendingPings.shift();
      send({ t: 'ping', ts });
    }, 1000));
    // Stagger timer starts so they are not all in phase
    for (const t of c.timers) if (t.unref) t.unref();
  };
  c.stop = () => {
    for (const t of c.timers) clearInterval(t);
    try { ws.close(); } catch { /* */ }
  };
  return c;
}

async function main() {
  if (!fs.existsSync(SERVER_FILE)) throw new Error(`local-server not found: ${SERVER_FILE}`);
  const port = parseInt(process.argv[4] || '0', 10) || await freePort();
  log(`starting local server on 127.0.0.1:${port} (room=${room}, clients=${CLIENTS}, duration=${DURATION_MS / 1000}s)`);
  const server = spawn(process.execPath, [SERVER_FILE], {
    env: { ...process.env, PORT: String(port) },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let serverLog = '';
  server.stdout.on('data', (d) => { serverLog += d; });
  server.stderr.on('data', (d) => { serverLog += d; });
  let serverExited = null;
  server.on('exit', (code, signal) => { serverExited = { code, signal }; });

  const agg = {
    sent: {}, received: {}, joinMs: [], pingRttMs: [], chatRelayMs: [], syncRelayMs: [],
    welcomeRoomOk: 0, welcomeSyncOk: 0, pongEchoTs: 0, pongTsMismatch: 0, pongWithoutTs: 0,
    chatWithMid: 0, chatWithReplyTo: 0, errorMessages: {},
    wsErrors: 0, sendErrors: 0, badMessages: 0, joinTimeouts: 0,
    unexpectedCloses: 0, stopping: false,
  };
  const clients = [];
  try {
    const health0 = await waitHealth(port);
    if (!health0) throw new Error(`Local server did not come up on ${port}. Server log: ${serverLog.slice(-800)}`);
    log('server health:', JSON.stringify(health0));

    const joinStart = now();
    for (let i = 0; i < CLIENTS; i++) {
      clients.push(makeClient(i, port, agg));
      await sleep(30); // staggered joins, like a real join wave
    }
    const joinedFlags = await Promise.all(clients.map((c) => c.ready));
    const joined = joinedFlags.filter(Boolean).length;
    const joinWallMs = now() - joinStart;
    log(`joined ${joined}/${CLIENTS} in ${joinWallMs}ms`);

    const loadStart = now();
    clients.forEach((c, idx) => { if (c.joined) setTimeout(() => c.startLoad(), (idx * 37) % 900); });
    await sleep(DURATION_MS);
    const loadMs = now() - loadStart;
    const healthMid = await waitHealth(port, 3000);
    agg.stopping = true;
    for (const c of clients) c.stop();
    await sleep(600);

    const sentTotal = Object.values(agg.sent).reduce((a, b) => a + b, 0);
    const receivedTotal = Object.values(agg.received).reduce((a, b) => a + b, 0);
    const errorTotal = Object.values(agg.errorMessages).reduce((a, b) => a + b, 0);
    const v2 = {
      roomInWelcome: agg.welcomeRoomOk === joined && joined > 0,
      syncInWelcome: agg.welcomeSyncOk === joined && joined > 0,
      syncRelayed: (agg.received.sync || 0) > 0,
      pongEchoesTs: agg.pongEchoTs > 0 && agg.pongTsMismatch === 0 && agg.pongWithoutTs === 0,
      chatMidPreserved: agg.chatWithMid > 0,
      chatReplyToPreserved: agg.chatWithReplyTo > 0,
      chatReactRelayed: (agg.received['chat-react'] || 0) > 0,
    };
    // "unknown message type" errors on a v1 server mean sync/chat-react do not exist yet;
    // reported separately and not counted as load errors. Other errors are real.
    const unknownTypeErrors = Object.entries(agg.errorMessages)
      .filter(([k]) => /unknown/i.test(k)).reduce((a, [, v]) => a + v, 0);
    const realErrors = errorTotal - unknownTypeErrors + agg.wsErrors + agg.sendErrors + agg.badMessages;

    const ping = stats(agg.pingRttMs);
    const criteria = {
      allJoined: joined === CLIENTS,
      noUnexpectedCloses: agg.unexpectedCloses === 0,
      errorRateUnder1Pct: sentTotal > 0 && realErrors / sentTotal < 0.01,
      pingP95Under500ms: ping.p95 !== null && ping.p95 < 500,
      chatRelayed: agg.chatRelayMs.length > 0,
      moveRelayed: (agg.received.move || 0) > 0,
    };
    const pass = Object.values(criteria).every(Boolean);
    const summary = {
      pass, criteria,
      config: { clients: CLIENTS, durationSec: DURATION_MS / 1000, port, room, serverFile: SERVER_FILE },
      joined, joinWallMs, joinMs: stats(agg.joinMs),
      loadMs,
      messages: {
        sentTotal, receivedTotal,
        sentPerSec: +(sentTotal / (loadMs / 1000)).toFixed(1),
        receivedPerSec: +(receivedTotal / (loadMs / 1000)).toFixed(1),
        sentByType: agg.sent, receivedByType: agg.received,
      },
      latencyMs: {
        pingRtt: ping,
        chatRelay: stats(agg.chatRelayMs),
        syncRelay: stats(agg.syncRelayMs),
      },
      protocolV2: { ...v2, pongCounts: { echo: agg.pongEchoTs, mismatch: agg.pongTsMismatch, withoutTs: agg.pongWithoutTs } },
      errors: {
        realErrors, unknownTypeErrors, errorMessages: agg.errorMessages,
        wsErrors: agg.wsErrors, sendErrors: agg.sendErrors,
        badMessages: agg.badMessages, joinTimeouts: agg.joinTimeouts,
        unexpectedCloses: agg.unexpectedCloses,
      },
      healthDuringLoad: healthMid,
      notes: [
        ...(v2.roomInWelcome ? [] : ['welcome has no room field / it differs — server is not v2 yet (agent 5)']),
        ...(v2.syncRelayed ? [] : ['sync was not relayed — server has no sync channel yet (agent 5)']),
        ...(v2.pongEchoesTs ? [] : [`pong does not echo the ping ts (echo=${agg.pongEchoTs} mismatch=${agg.pongTsMismatch} no-ts=${agg.pongWithoutTs}) — agent 12 net.js reconnects after 15 sec; worker/local-server (agent 5) must send {t:"pong",ts:msg.ts}, not a server-clock ts`]),
        ...(v2.chatMidPreserved ? [] : ['relayed chat has no mid — mid/replyTo must be preserved in the relay']),
        ...(v2.chatReactRelayed ? [] : ['chat-react was not relayed']),
      ],
    };
    console.log(JSON.stringify(summary, null, 2));
    process.exitCode = pass ? 0 : 1;
  } finally {
    agg.stopping = true;
    for (const c of clients) c.stop();
    if (!serverExited) {
      server.kill('SIGTERM');
      const t0 = now();
      while (!serverExited && now() - t0 < 3000) await sleep(100);
      if (!serverExited) server.kill('SIGKILL');
    }
    log('local server stopped', JSON.stringify(serverExited));
  }
}

main().catch((e) => {
  console.log(JSON.stringify({ pass: false, fatal: e.message }, null, 2));
  process.exit(2);
});
