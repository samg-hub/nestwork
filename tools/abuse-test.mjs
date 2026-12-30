#!/usr/bin/env node
// Nestwork — automated security / anti-abuse test for protocol v2 (CONTRACT-V2.md).
// Local server only (127.0.0.1:8791); if it is not up, the script starts
// `node tools/local-server.mjs` itself and closes it at the end (a pre-existing server is left alone).
// Usage: node tools/abuse-test.mjs
// Output: PASS/FAIL/SKIP per check + summary; exit codes: 0=all pass, 1=at least one fail, 2=fatal.

import os from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let WebSocket;
try {
  WebSocket = require(path.join(os.homedir(), "workspace/tools/shot/node_modules/ws"));
} catch {
  try {
    WebSocket = require("ws");
  } catch {
    console.log("FAIL loading ws — not found in ~/workspace/tools/shot/node_modules");
    process.exit(2);
  }
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const PROJECT = path.resolve(HERE, "..");
const HOST = "127.0.0.1"; // hard-coded on purpose: this test never attacks the live server
const PORT = 8791;
const HTTP_BASE = `http://${HOST}:${PORT}`;
const WS_BASE = `ws://${HOST}:${PORT}/ws`;
const RUN = Date.now().toString(36).slice(-6);
const roomCode = (tag) => `ab-${RUN}-${tag}`.slice(0, 24);

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const checks = [];
function check(name, pass, details = "") {
  checks.push({ name, status: pass ? "PASS" : "FAIL", details });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}${details ? ` — ${details}` : ""}`);
  return !!pass;
}
function skip(name, details = "") {
  checks.push({ name, status: "SKIP", details });
  console.log(`SKIP ${name}${details ? ` — ${details}` : ""}`);
}

// --- local server management -------------------------------------------------------
async function health() {
  try {
    const res = await fetch(`${HTTP_BASE}/health`, { signal: AbortSignal.timeout(1500) });
    if (!res.ok) return null;
    return await res.json().catch(() => ({ ok: true }));
  } catch {
    return null;
  }
}

async function ensureServer() {
  const existing = await health();
  if (existing) return { child: null, existing: true };
  const child = spawn(process.execPath, [path.join(HERE, "local-server.mjs")], {
    cwd: PROJECT,
    env: { ...process.env, PORT: String(PORT) },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let out = "";
  child.stdout.on("data", (d) => { out = (out + d).slice(-2000); });
  child.stderr.on("data", (d) => { out = (out + d).slice(-2000); });
  let exited = null;
  child.on("exit", (code) => { exited = code ?? -1; });
  const t0 = Date.now();
  while (Date.now() - t0 < 10000) {
    if (await health()) {
      // If our child died but the server answers, another agent started it concurrently; it is not ours.
      return exited === null ? { child, existing: false } : { child: null, existing: true };
    }
    if (exited !== null) break;
    await sleep(200);
  }
  try { child.kill("SIGKILL"); } catch { /* ignore */ }
  throw new Error(`local server did not come up (exit=${exited}): ${out.trim().slice(-500)}`);
}

async function stopServer(child) {
  if (!child) return;
  const done = new Promise((r) => child.once("exit", r));
  try { child.kill("SIGTERM"); } catch { /* ignore */ }
  const ok = await Promise.race([done.then(() => true), sleep(3000).then(() => false)]);
  if (!ok) {
    try { child.kill("SIGKILL"); } catch { /* ignore */ }
    await Promise.race([done, sleep(2000)]);
  }
}

// --- test client -------------------------------------------------------------
const ALL = new Set();
class Client {
  constructor(label, room) {
    this.label = label;
    this.room = room;
    this.msgs = []; // {msg, rawLen}
    this.errors = [];
    this.closed = null;
    this.id = null;
    this.welcome = null;
    const url = room === undefined ? WS_BASE : `${WS_BASE}?room=${encodeURIComponent(room)}`;
    this.ws = new WebSocket(url);
    ALL.add(this);
    this.ws.on("message", (data) => {
      const raw = data.toString();
      let msg = null;
      try { msg = JSON.parse(raw); } catch { /* non-JSON message from server */ }
      this.msgs.push({ msg, rawLen: raw.length });
    });
    this.ws.on("error", (e) => this.errors.push(String(e.message || e)));
    this.ws.on("close", (code, reason) => {
      this.closed = { code, reason: reason ? reason.toString() : "" };
    });
  }
  async waitOpen(timeout = 5000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      if (this.ws.readyState === 1) return true;
      if (this.closed || this.ws.readyState === 3) return false;
      await sleep(25);
    }
    return this.ws.readyState === 1;
  }
  send(obj) { return this.sendRaw(JSON.stringify(obj)); }
  sendRaw(raw) {
    if (this.ws.readyState !== 1) return false;
    try { this.ws.send(raw); return true; } catch { return false; }
  }
  clear() { this.msgs = []; }
  find(pred) { return this.msgs.map((m) => m.msg).filter(Boolean).find(pred) || null; }
  count(pred) { return this.msgs.map((m) => m.msg).filter(Boolean).filter(pred).length; }
  async waitMsg(pred, timeout = 3000) {
    const t0 = Date.now();
    while (Date.now() - t0 < timeout) {
      const hit = this.find(pred);
      if (hit) return hit;
      if (this.closed) return null;
      await sleep(25);
    }
    return this.find(pred);
  }
  async join(name, extra = {}, timeout = 3000) {
    if (!(await this.waitOpen())) return null;
    this.send({ t: "join", name, avatar: 1, ...extra });
    const w = await this.waitMsg((m) => m.t === "welcome", timeout);
    if (w) { this.welcome = w; this.id = w.id; }
    return w;
  }
  errorText() {
    const e = this.find((m) => m.t === "error");
    return e ? String(e.msg || "error") : (this.errors[0] || "");
  }
  close() {
    ALL.delete(this);
    try { this.ws.close(); } catch { /* ignore */ }
    const t = setTimeout(() => { try { this.ws.terminate(); } catch { /* ignore */ } }, 500);
    t.unref?.();
  }
}
function closeAll() { for (const c of [...ALL]) c.close(); }

async function joinedPair(tag, nameA = "Attacker", nameB = "Observer", extraA = {}) {
  const room = roomCode(tag);
  const b = new Client(`${tag}-B`, room);
  const wb = await b.join(nameB);
  const a = new Client(`${tag}-A`, room);
  const wa = await a.join(nameA, extraA);
  return { room, a, b, wa, wb };
}

// look/title validation per contract: skin0..5 hairStyle0..5 hairColor0..7 body0..9 accessory0..4
const LOOK_RANGES = { skin: 5, hairStyle: 5, hairColor: 7, body: 9, accessory: 4 };
function lookOk(look) {
  if (look === undefined || look === null) return false;
  if (typeof look === "number") return Number.isInteger(look) && look >= 0; // compact numeric code
  if (typeof look === "string") return /^\d{1,12}$/.test(look);
  if (typeof look !== "object" || Array.isArray(look)) return false;
  return Object.entries(LOOK_RANGES).every(([k, max]) =>
    look[k] === undefined || (Number.isInteger(look[k]) && look[k] >= 0 && look[k] <= max));
}
const titleOk = (t) => typeof t === "string" && [...t].length <= 32 && !/[<>]/.test(t);
const titleSanitized = (t) => t === undefined || t === "" || titleOk(t);
const VALID_LOOK = { skin: 1, hairStyle: 2, hairColor: 3, body: 4, accessory: 1 };
const BAD_LOOK = { skin: 999, hairStyle: -5, hairColor: "x", body: 1e9, accessory: null, evil: "<script>" };

// --- scenarios ---------------------------------------------------------------
let syncFeature = false;
let voiceFeature = false;
let knockFeature = false;

async function main() {
  const { child, existing } = await ensureServer();
  console.log(`local server ${HTTP_BASE} — ${existing ? "already running (will not be closed at the end)" : "started by this script (will be closed at the end)"}`);
  try {
    // 1) valid join + v2 welcome
    {
      const { room, a, b, wa } = await joinedPair("basic", "Amir", "Observer", { look: VALID_LOOK, title: "Engineer" });
      await sleep(300);
      const peer = b.find((m) => m.t === "join" && m.peer && m.peer.id === a.id)?.peer;
      const parts = {
        welcome: !!wa,
        room: wa?.room === room,
        sync: !!wa && typeof wa.sync === "object" && wa.sync !== null,
        locks: !!wa && wa.locks !== undefined,
        peerLook: !!peer && lookOk(peer.look),
        peerTitle: !!peer && peer.title === "Engineer",
      };
      check("valid join and v2 welcome (room/sync/locks/look/title)",
        Object.values(parts).every(Boolean),
        Object.entries(parts).map(([k, v]) => `${k}=${v}`).join(" "));
      closeAll(); await sleep(200);
    }

    // 2) giant message (2MB)
    {
      const { a, b } = await joinedPair("giant");
      const marker = `GIANT-${RUN}`;
      a.clear(); b.clear();
      a.send({ t: "chat", scope: "all", text: marker + "x".repeat(2 * 1024 * 1024) });
      await sleep(900);
      const relayed = b.count((m) => m.t === "chat" && String(m.text || "").includes(marker));
      b.clear(); b.send({ t: "ping" });
      const pong = await b.waitMsg((m) => m.t === "pong", 2000);
      const h = await health();
      check("giant 2MB message not relayed and server stayed alive",
        relayed === 0 && !!pong && !!h,
        `relayed=${relayed} pong=${!!pong} health=${!!h} senderError="${a.errorText()}" senderClosed=${a.closed ? a.closed.code : "no"}`);
      closeAll(); await sleep(200);
    }

    // 3) broken JSON / invalid types: no disconnect, works afterwards
    {
      const { a, b } = await joinedPair("badjson");
      a.clear(); b.clear();
      for (const raw of ["{oops", "[]", "42", '"str"', '{"t":123}', '{"t":"nope-unknown"}', ""]) a.sendRaw(raw);
      a.sendRaw(Buffer.from([0x00, 0x01, 0x02, 0xff]));
      await sleep(400);
      a.send({ t: "ping" });
      const pong = await a.waitMsg((m) => m.t === "pong", 2000);
      const marker = `after-bad-${RUN}`;
      a.send({ t: "chat", scope: "all", text: marker });
      const chat = await b.waitMsg((m) => m.t === "chat" && m.text === marker, 2000);
      check("broken JSON/binary: connection kept, ping+chat worked after",
        !a.closed && !!pong && !!chat,
        `closed=${a.closed ? a.closed.code : "no"} pong=${!!pong} chatRelayed=${!!chat} errors=${a.count((m) => m.t === "error")}`);
      closeAll(); await sleep(200);
    }

    // 4) abuse counter: disconnect after 50 bad messages
    {
      const room = roomCode("abuse50");
      const observer = new Client("abuse50-B", room);
      await observer.join("Observer");
      const c = new Client("abuse50-C", room);
      await c.join("Saboteur");
      let sent = 0;
      for (let i = 0; i < 70 && !c.closed; i++) {
        if (c.sendRaw("{bad json")) sent++;
        await sleep(15);
      }
      const t0 = Date.now();
      while (!c.closed && Date.now() - t0 < 3000) await sleep(50);
      observer.clear(); observer.send({ t: "ping" });
      const pong = await observer.waitMsg((m) => m.t === "pong", 2000);
      check("disconnect after 50+ bad messages (abuse counter)",
        !!c.closed && !!pong,
        `sent=${sent} closed=${c.closed ? `code=${c.closed.code}` : "no"} observerPong=${!!pong}`);
      closeAll(); await sleep(200);
    }

    // 5) pre-join messages and double join
    {
      const room = roomCode("prejoin");
      const b = new Client("pre-B", room);
      await b.join("Observer");
      const c = new Client("pre-C", room);
      await c.waitOpen();
      b.clear();
      const marker = `prejoin-${RUN}`;
      c.send({ t: "chat", scope: "all", text: marker });
      c.send({ t: "move", x: 10, y: 10, dir: 1 });
      c.send({ t: "sync", channel: "tasks", data: { marker } });
      c.send({ t: "knock", to: b.id });
      c.send({ t: "voice", scope: "all", data: Buffer.from(marker).toString("base64") });
      await sleep(700);
      const leaked = b.count((m) =>
        (m.t === "chat" && m.text === marker) || m.t === "sync" || m.t === "knock" || m.t === "voice" ||
        (m.t === "move" && m.id !== b.id));
      const w1 = await c.join("Latecomer");
      c.clear(); b.clear();
      c.send({ t: "join", name: "Again", avatar: 2 });
      await sleep(600);
      const secondWelcome = c.count((m) => m.t === "welcome");
      const dupJoinEvents = b.count((m) => m.t === "join" && m.peer && m.peer.id === c.id);
      check("pre-join messages not relayed and second join rejected",
        leaked === 0 && !!w1 && secondWelcome === 0 && dupJoinEvents === 0,
        `leaked=${leaked} firstWelcome=${!!w1} secondWelcome=${secondWelcome} dupJoinEvents=${dupJoinEvents} err="${c.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 6) chat rate: 20 instant messages
    {
      const { a, b } = await joinedPair("chatrate");
      b.clear();
      for (let i = 0; i < 20; i++) a.send({ t: "chat", scope: "all", text: `spam-${RUN}-${i}` });
      await sleep(1200);
      const got = b.count((m) => m.t === "chat" && String(m.text || "").startsWith(`spam-${RUN}-`));
      check("chat rate limit (20 instant sends)", got >= 1 && got <= 5, `received=${got}/20 (test ceiling: 5)`);
      closeAll(); await sleep(200);
    }

    // 7) move rate: 100 instant + 64x44 map clamp + invalid coords
    {
      const { a, b } = await joinedPair("moverate");
      b.clear();
      for (let i = 0; i < 100; i++) a.send({ t: "move", x: 10 + (i % 20) * 0.1, y: 20, dir: 2, moving: true });
      await sleep(1200);
      const got = b.count((m) => m.t === "move" && m.id === a.id);
      check("move rate limit (100 instant sends)", got >= 1 && got <= 25, `received=${got}/100 (test ceiling: 25, v1 contract: 20/s)`);
      await sleep(1100); // let the rate window reset
      b.clear();
      a.send({ t: "move", x: 60, y: 40, dir: 2 });
      const far = await b.waitMsg((m) => m.t === "move" && m.id === a.id, 2000);
      await sleep(300);
      b.clear();
      a.send({ t: "move", x: 9999, y: -50, dir: 9 });
      const clamped = await b.waitMsg((m) => m.t === "move" && m.id === a.id, 2000);
      b.clear();
      a.send({ t: "move", x: "abc", y: null, dir: "x" });
      a.sendRaw('{"t":"move","x":1e999,"y":5,"dir":1}');
      await sleep(600);
      const badRelayed = b.count((m) => m.t === "move" && m.id === a.id &&
        (!Number.isFinite(m.x) || !Number.isFinite(m.y)));
      const anyBad = b.count((m) => m.t === "move" && m.id === a.id);
      check("move clamped to 64x44 map and invalid coords rejected",
        !!far && far.x >= 59 && far.y >= 39 &&
        !!clamped && clamped.x <= 64 && clamped.x >= 0 && clamped.y >= 0 && clamped.y <= 44 &&
        badRelayed === 0,
        `move(60,40)->(${far?.x},${far?.y}) move(9999,-50)->(${clamped?.x},${clamped?.y}) badRelayed=${badRelayed} anyAfterBad=${anyBad}`);
      closeAll(); await sleep(200);
    }

    // 8) invalid names
    {
      const cases = [
        ["empty", "", "reject"],
        ["spaces-only", "   ", "reject"],
        ["number", 123, "reject"],
        ["null", null, "reject"],
        ["controls-only", "\u0000\u0001\u0002", "reject"],
        ["bidi override", "\u202eabc", "sanitize"],
      ];
      const results = [];
      for (let i = 0; i < cases.length; i++) {
        const [label, name, mode] = cases[i];
        const room = roomCode(`name${i}`);
        const b = new Client(`name${i}-B`, room);
        await b.join("Observer");
        const c = new Client(`name${i}-C`, room);
        await c.waitOpen();
        b.clear();
        c.send({ t: "join", name, avatar: 1 });
        await sleep(550);
        const welcomed = !!c.find((m) => m.t === "welcome");
        const peer = b.find((m) => m.t === "join")?.peer;
        const peerName = peer ? String(peer.name ?? "") : "";
        const clean = peerName.length > 0 && [...peerName].length <= 24 &&
          !/[\u0000-\u001f\u007f<>\u202a-\u202e\u2066-\u2069]/.test(peerName);
        const ok = mode === "reject" ? !welcomed : (!welcomed || clean);
        results.push(`${label}:${ok ? "ok" : `FAIL(welcomed=${welcomed},peerName=${JSON.stringify(peerName)})`}`);
        closeAll(); await sleep(120);
      }
      check("invalid names rejected or sanitized", results.every((r) => r.endsWith(":ok")), results.join(" "));
    }

    // 9) very long / HTML names
    {
      const cases = [["200 chars", "a".repeat(200)], ["script", "<script>alert(1)</script>"], ["mixed", "Amir<img src=x>"]];
      const results = [];
      for (let i = 0; i < cases.length; i++) {
        const [label, name] = cases[i];
        const room = roomCode(`bigname${i}`);
        const b = new Client(`bigname${i}-B`, room);
        await b.join("Observer");
        const c = new Client(`bigname${i}-C`, room);
        await c.waitOpen();
        b.clear();
        c.send({ t: "join", name, avatar: 1 });
        await sleep(550);
        const welcomed = !!c.find((m) => m.t === "welcome");
        const peerName = String(b.find((m) => m.t === "join")?.peer?.name ?? "");
        const ok = !welcomed || ([...peerName].length <= 24 && !/[<>]/.test(peerName));
        results.push(`${label}:${ok ? "ok" : "FAIL"}(welcomed=${welcomed},len=${[...peerName].length},name=${JSON.stringify(peerName.slice(0, 30))})`);
        closeAll(); await sleep(120);
      }
      check("long/HTML name truncated and relayed without <>", results.every((r) => r.includes(":ok")), results.join(" "));
    }

    // 10) invalid look/title on join
    {
      const cases = [
        ["look out of range + long title", { look: BAD_LOOK, title: "x".repeat(200) + "<b>" }],
        ["string look + numeric title", { look: "evil<script>", title: 12345 }],
      ];
      const results = [];
      for (let i = 0; i < cases.length; i++) {
        const [label, extra] = cases[i];
        const room = roomCode(`badlook${i}`);
        const b = new Client(`badlook${i}-B`, room);
        await b.join("Observer");
        const c = new Client(`badlook${i}-C`, room);
        await c.waitOpen();
        b.clear();
        c.send({ t: "join", name: "BadLook", avatar: 99, ...extra });
        await sleep(600);
        const welcomed = c.find((m) => m.t === "welcome");
        const peer = b.find((m) => m.t === "join")?.peer;
        const ok = !welcomed || (!!peer && lookOk(peer.look) && titleSanitized(peer.title));
        results.push(`${label}:${ok ? "ok" : "FAIL"}(welcomed=${!!welcomed},look=${JSON.stringify(peer?.look)},title=${JSON.stringify(String(peer?.title ?? "").slice(0, 40))})`);
        closeAll(); await sleep(120);
      }
      check("invalid look/title on join rejected or sanitized", results.every((r) => r.includes(":ok")), results.join(" | "));
    }

    // 11) invalid look message (after proving the feature with a valid look)
    {
      const { a, b } = await joinedPair("lookmsg", "Attacker", "Observer", { look: VALID_LOOK, title: "First" });
      b.clear();
      a.send({ t: "look", look: { ...VALID_LOOK, skin: 5 }, title: "Manager" });
      const validRelay = await b.waitMsg((m) => m.t === "look" && m.id === a.id, 1500);
      await sleep(1100);
      b.clear();
      a.send({ t: "look", look: BAD_LOOK, title: "y".repeat(200) + "<i>" });
      await sleep(700);
      const relays = b.msgs.map((m) => m.msg).filter((m) => m && m.t === "look");
      const sanitized = relays.every((m) => lookOk(m.look) && titleSanitized(m.title));
      check("valid look relayed; invalid look/title sanitized or dropped",
        !!validRelay && sanitized,
        `validRelay=${!!validRelay} invalidRelays=${relays.length} sanitized=${sanitized} err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 12) allowed sync channel: relay + persistence in next welcome
    {
      const { room, a, b } = await joinedPair("syncok");
      const marker = `sync-${RUN}`;
      b.clear();
      a.send({ t: "sync", channel: "tasks", data: { marker, items: [1, 2, 3] } });
      const relay = await b.waitMsg((m) => m.t === "sync" && m.channel === "tasks" &&
        JSON.stringify(m.data || {}).includes(marker), 2000);
      const c = new Client("syncok-C", room);
      const wc = await c.join("Newcomer");
      const persisted = !!wc && JSON.stringify(wc.sync?.tasks ?? null).includes(marker);
      syncFeature = !!relay;
      check("allowed sync channel relayed and persisted in welcome.sync",
        !!relay && persisted && wc?.room === room,
        `relay=${!!relay} persisted=${persisted} welcomeRoom=${wc?.room ?? "missing"} err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 13) unauthorized sync channel
    {
      const { a, b } = await joinedPair("syncevil");
      b.clear();
      for (const channel of ["evil", "../etc", "tasks/../x", "a".repeat(200), 123, null]) {
        a.send({ t: "sync", channel, data: { marker: `evil-${RUN}` } });
        await sleep(260); // stay under the 4/s rate cap so rate limiting cannot mask channel rejection
      }
      await sleep(600);
      const got = b.count((m) => m.t === "sync");
      check("unauthorized sync channel not relayed", syncFeature && got === 0,
        syncFeature ? `relayed=${got}` : `sync feature missing entirely (relayed=${got})`);
      closeAll(); await sleep(200);
    }

    // 14) sync data larger than 16KB
    {
      const { room, a, b } = await joinedPair("syncbig");
      b.clear();
      a.send({ t: "sync", channel: "notes", data: { blob: "x".repeat(64 * 1024) } });
      await sleep(800);
      const relays = b.msgs.filter((m) => m.msg && m.msg.t === "sync");
      const bigRelayed = relays.some((m) => m.rawLen > 17 * 1024);
      const c = new Client("syncbig-C", room);
      const wc = await c.join("Newcomer");
      const bigPersisted = JSON.stringify(wc?.sync?.notes ?? "").length > 17 * 1024;
      check("sync data >16KB rejected and not persisted",
        syncFeature && !bigRelayed && !bigPersisted,
        `syncFeature=${syncFeature} relays=${relays.length} bigRelayed=${bigRelayed} bigPersisted=${bigPersisted} err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 15) sync rate: 20 instant (contract cap 4/s)
    {
      const { a, b } = await joinedPair("syncrate");
      b.clear();
      for (let i = 0; i < 20; i++) a.send({ t: "sync", channel: "poll", data: { seq: i } });
      await sleep(1200);
      const got = b.count((m) => m.t === "sync" && m.channel === "poll");
      check("sync rate limit (20 instant sends, cap 4/s)", got >= 1 && got <= 6, `received=${got}/20`);
      closeAll(); await sleep(200);
    }

    // 16) valid voice + voice rate (1 per 3s)
    {
      const { a, b } = await joinedPair("voice");
      b.clear();
      for (let i = 0; i < 5; i++) {
        a.send({ t: "voice", scope: "all", data: Buffer.from(`voice-${RUN}-${i}`).toString("base64") });
      }
      await sleep(1000);
      const got = b.count((m) => m.t === "voice");
      voiceFeature = got >= 1;
      check("valid voice relayed", voiceFeature, `received=${got} err="${a.errorText()}"`);
      check("voice rate limit (5 instant sends, cap 1 per 3s)",
        voiceFeature && got <= 2, `received=${got}/5`);
      closeAll(); await sleep(200);
    }

    // 17) voice larger than 300KB
    {
      const { a, b } = await joinedPair("voicebig");
      b.clear();
      a.send({ t: "voice", scope: "all", data: "A".repeat(400 * 1024) });
      await sleep(900);
      const relays = b.msgs.filter((m) => m.msg && m.msg.t === "voice");
      const bigRelayed = relays.some((m) => String(m.msg.data || "").length > 300 * 1024);
      check("voice >300KB rejected", voiceFeature && !bigRelayed,
        `voiceFeature=${voiceFeature} relays=${relays.length} bigRelayed=${bigRelayed} err="${a.errorText()}" senderClosed=${a.closed ? a.closed.code : "no"}`);
      closeAll(); await sleep(200);
    }

    // 18) invalid room codes
    {
      const cases = ["ABC", "ab", "a".repeat(25), "bad_room", "a b", "../etc", "\u0627\u062a\u0627\u0642"];
      const results = [];
      for (const code of cases) {
        const c = new Client(`room-${code}`, code);
        const opened = await c.waitOpen(3000);
        if (opened) c.send({ t: "join", name: "Attacker", avatar: 1 });
        await sleep(500);
        const welcomed = !!c.find((m) => m.t === "welcome");
        results.push(`${JSON.stringify(code)}:${!welcomed ? "ok" : "FAIL"}(opened=${opened},closed=${c.closed ? c.closed.code : "no"},err="${c.errorText()}")`);
        closeAll(); await sleep(100);
      }
      check("invalid room codes rejected (regex ^[a-z0-9-]{3,24}$)",
        results.every((r) => r.includes(":ok")), results.join(" "));
    }

    // 19) room isolation
    {
      const room1 = roomCode("iso1");
      const room2 = roomCode("iso2");
      const a = new Client("iso-A", room1); const wa = await a.join("Alice");
      const c = new Client("iso-C", room1); await c.join("Carol");
      const b = new Client("iso-B", room2); const wb = await b.join("Bob");
      b.clear(); c.clear();
      const marker = `iso-${RUN}`;
      a.send({ t: "chat", scope: "all", text: marker });
      await sleep(800);
      const sameRoom = c.count((m) => m.t === "chat" && m.text === marker);
      const otherRoom = b.count((m) => m.t === "chat" && m.text === marker);
      check("room isolation (chat did not reach the other room)",
        sameRoom >= 1 && otherRoom === 0,
        `sameRoom=${sameRoom} otherRoom=${otherRoom} welcomeRooms=${wa?.room ?? "-"}/${wb?.room ?? "-"}`);
      closeAll(); await sleep(200);
    }

    // 20) signal: valid, to nonexistent user, giant
    {
      const { a, b } = await joinedPair("signal");
      b.clear();
      a.send({ t: "signal", to: b.id, data: { type: "offer", sdp: "v=0 fake" } });
      const valid = await b.waitMsg((m) => m.t === "signal" && m.from === a.id, 2000);
      b.clear(); a.clear();
      a.send({ t: "signal", to: "no-such-user-xyz", data: { type: "offer", sdp: "v=0 ghost" } });
      await sleep(600);
      const ghostRelayed = b.count((m) => m.t === "signal");
      a.send({ t: "ping" });
      const pong = await a.waitMsg((m) => m.t === "pong", 2000);
      check("signal to nonexistent user: no relay/crash, connection alive",
        !!valid && ghostRelayed === 0 && !!pong,
        `validRelay=${!!valid} ghostRelayed=${ghostRelayed} pong=${!!pong} err="${a.errorText()}"`);
      b.clear();
      a.send({ t: "signal", to: b.id, data: { type: "offer", sdp: "x".repeat(100 * 1024) } });
      await sleep(700);
      const big = b.msgs.filter((m) => m.msg && m.msg.t === "signal")
        .some((m) => JSON.stringify(m.msg.data || "").length > 32768);
      check("giant signal (>32KB) to a real user rejected", !!valid && !big,
        `bigRelayed=${big} err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 21) valid knock + to nonexistent, and knock spam
    {
      const { a, b } = await joinedPair("knock");
      b.clear();
      a.send({ t: "knock", to: b.id });
      const got = await b.waitMsg((m) => m.t === "knock" && (m.from === a.id || m.id === a.id), 2000);
      knockFeature = !!got;
      a.send({ t: "knock", to: "no-such-user-xyz" });
      await sleep(500);
      const total = b.count((m) => m.t === "knock");
      a.clear(); a.send({ t: "ping" });
      const pong = await a.waitMsg((m) => m.t === "pong", 2000);
      check("valid knock delivered; knock to nonexistent had no effect",
        knockFeature && total === 1 && !!pong,
        `received=${total} pong=${!!pong} err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }
    {
      const { a, b } = await joinedPair("knockspam");
      b.clear();
      for (let i = 0; i < 30; i++) a.send({ t: "knock", to: b.id });
      await sleep(1000);
      const got = b.count((m) => m.t === "knock");
      check("knock spam limited (30 instant sends)",
        knockFeature && got >= 1 && got <= 6,
        knockFeature ? `received=${got}/30 (test ceiling: 6)` : "knock feature missing entirely");
      closeAll(); await sleep(200);
    }

    // 22) invalid emote + sit
    {
      const { a, b } = await joinedPair("emote");
      b.clear();
      a.send({ t: "emote", kind: 2 });
      const valid = await b.waitMsg((m) => m.t === "emote" && m.id === a.id, 1500);
      await sleep(600);
      b.clear();
      for (const kind of [99, -1, "x", null]) {
        a.send({ t: "emote", kind });
        await sleep(300);
      }
      await sleep(500);
      const relays = b.msgs.map((m) => m.msg).filter((m) => m && m.t === "emote");
      const sanitized = relays.every((m) => Number.isInteger(m.kind) && m.kind >= 0 && m.kind <= 3);
      check("valid emote relayed; invalid kind sanitized or dropped",
        !!valid && valid.kind === 2 && sanitized,
        `valid=${valid ? `kind=${valid.kind}` : "no"} invalidRelays=${relays.length} kinds=${JSON.stringify(relays.map((m) => m.kind))}`);
      b.clear();
      a.send({ t: "sit", on: true });
      const sit = await b.waitMsg((m) => m.t === "sit" && m.id === a.id, 1500);
      check("sit relayed", !!sit && (sit.on === true || sit.on === 1),
        sit ? `on=${JSON.stringify(sit.on)}` : `not received err="${a.errorText()}"`);
      closeAll(); await sleep(200);
    }

    // 23) v2 chat: server-made mid, replyTo, chat-react
    {
      const { a, b } = await joinedPair("chatplus");
      b.clear();
      const marker = `mid-${RUN}`;
      a.send({ t: "chat", scope: "all", text: marker });
      const msg = await b.waitMsg((m) => m.t === "chat" && m.text === marker, 2000);
      const mid = msg && typeof msg.mid === "string" && msg.mid.length > 0 ? msg.mid : null;
      let reacted = null;
      if (mid) {
        a.clear();
        b.send({ t: "chat-react", mid, emoji: "👍" });
        reacted = await a.waitMsg((m) => m.t === "chat-react" && m.mid === mid, 2000);
      }
      await sleep(700); // chat rate window
      b.clear();
      const marker2 = `reply-${RUN}`;
      a.send({ t: "chat", scope: "all", text: marker2, replyTo: mid || "x" });
      const reply = await b.waitMsg((m) => m.t === "chat" && m.text === marker2, 2000);
      check("v2 chat: server-made mid, chat-react and replyTo",
        !!mid && !!reacted && !!reply && reply.replyTo === mid,
        `mid=${mid ?? "missing"} reactRelay=${!!reacted} replyTo=${reply?.replyTo ?? "missing"}`);
      closeAll(); await sleep(200);
    }

    // 24) 60-user room cap (only on a server we started)
    if (existing) {
      skip("60-user room cap", "server was pre-existing; skipped to avoid disturbing others");
    } else {
      closeAll(); await sleep(300);
      const room = roomCode("cap");
      const clients = [];
      for (let i = 0; i < 61; i++) clients.push(new Client(`cap-${i}`, room));
      await Promise.all(clients.map((c) => c.waitOpen(5000)));
      clients.forEach((c, i) => c.send({ t: "join", name: `User${i}`, avatar: i % 8 }));
      await sleep(2500);
      const welcomed = clients.filter((c) => c.find((m) => m.t === "welcome")).length;
      const rejected = clients.filter((c) => !c.find((m) => m.t === "welcome") &&
        (c.closed || c.find((m) => m.t === "error"))).length;
      check("60-user room cap (61st user rejected)",
        welcomed === 60 && rejected >= 1,
        `welcomed=${welcomed}/61 rejected=${rejected}`);
      closeAll(); await sleep(300);
    }

    // 25) server still healthy at the end
    {
      const h = await health();
      const c = new Client("final", roomCode("final"));
      await c.waitOpen();
      c.send({ t: "ping" });
      const pong = await c.waitMsg((m) => m.t === "pong", 2000);
      check("server still responsive after all attacks", !!h && !!pong,
        `health=${JSON.stringify(h)} pong=${!!pong}`);
      closeAll();
    }
  } finally {
    closeAll();
    await stopServer(child);
    if (child) console.log("Local server started by this script has been closed.");
  }

  const pass = checks.filter((c) => c.status === "PASS").length;
  const fail = checks.filter((c) => c.status === "FAIL").length;
  const skipped = checks.filter((c) => c.status === "SKIP").length;
  console.log(`SUMMARY pass=${pass} fail=${fail} skip=${skipped} total=${checks.length}`);
  if (fail) {
    console.log("Failed checks:");
    for (const c of checks.filter((x) => x.status === "FAIL")) console.log(`  - ${c.name} — ${c.details}`);
  }
  process.exit(fail ? 1 : 0);
}

main().catch((e) => {
  console.log(`FAIL fatal error — ${e.message}`);
  console.log(`SUMMARY pass=0 fail=1 skip=0 total=1 fatal=1`);
  process.exit(2);
});
