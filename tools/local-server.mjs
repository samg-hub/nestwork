// Nestwork — local dev/test server: static web/dist + WebSocket rooms on
// /ws?room=CODE (default "main", each code an isolated room like a DO).
// Exactly the same protocol and validation as worker/room-worker.js (keep
// in sync); per-socket state is kept in a plain object here instead of a
// hibernation attachment. Port 8791 (override with PORT), dist ../web/dist
// (override with HAMNESHIN_DIST). Rooms work even when dist does not exist.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import crypto from "node:crypto";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let WebSocketServer;
try {
  ({ WebSocketServer } = require(
    path.join(os.homedir(), "workspace/tools/shot/node_modules/ws"),
  ));
} catch {
  ({ WebSocketServer } = require("ws"));
}

const HERE = path.dirname(fileURLToPath(import.meta.url));
const DIST = process.env.HAMNESHIN_DIST
  ? path.resolve(process.env.HAMNESHIN_DIST)
  : path.resolve(HERE, "../web/dist");
const PORT = Number(process.env.PORT) || 8791;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".wasm": "application/wasm",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".webp": "image/webp",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".ttf": "font/ttf",
  ".txt": "text/plain; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".map": "application/json; charset=utf-8",
  ".mp3": "audio/mpeg",
  ".ogg": "audio/ogg",
  ".webm": "video/webm",
};

// --- protocol constants/helpers: mirror worker/room-worker.js --------------
const MAP_W = 64;
const MAP_H = 50;
const SPAWN = { x: 12, y: 45.2, dir: 1 };
const MAX_USERS = 60;
const MAX_NAME = 24;
const MAX_TITLE = 32;
const MAX_CHAT = 500;
const MAX_NOTE = 300;
const MAX_BOARD_STROKES = 400;
const MAX_MESSAGE_BYTES = 340 * 1024;
const MAX_SIGNAL_BYTES = 32768;
const MAX_STROKE_BYTES = 8192;
const MAX_SYNC_BYTES = 16 * 1024;
const MAX_VOICE_CHARS = 300 * 1024;
const CHAT_INTERVAL_MS = 500;
const DM_INTERVAL_MS = 250;
const NOTE_INTERVAL_MS = 500;
const REACT_INTERVAL_MS = 250;
const KNOCK_INTERVAL_MS = 1500;
const EMOTE_INTERVAL_MS = 400;
const FEED_INTERVAL_MS = 6000;
const SIT_INTERVAL_MS = 150;
const LOOK_INTERVAL_MS = 250;
const STATUS_INTERVAL_MS = 200;
const VOICE_INTERVAL_MS = 3000;
const MOVE_PER_SECOND = 20;
const SIGNAL_PER_10S = 600;
const TURN_TTL_SECONDS = 7200;
const TURN_CACHE_MS = 30 * 60 * 1000;
const TURN_NEGATIVE_CACHE_MS = 60 * 1000;
const TURN_TOKEN_TTL_MS = 2 * 60 * 60 * 1000;
const TURN_PER_10MIN = 20;
const TURN_GLOBAL_PER_MIN = 600;
const TURN_TOKEN_INTERVAL_MS = 10000;
const BOARD_PER_SECOND = 45;
const SYNC_PER_SECOND = 4;
const PING_PER_SECOND = 20;
const GLOBAL_PER_SECOND = 240;
const ABUSE_LIMIT = 50;
const ROOM_RE = /^[a-z0-9-]{3,24}$/;
const SYNC_CHANNELS = new Set([
  "tasks", "poll", "timer", "calendar", "notes", "board2", "game", "music", "locks", "ux-ping", "ux-focus", "ux-typing", "ux-wave", "ux-beacon",
]);
const LOOK_RANGES = { skin: 7, hairStyle: 9, hairColor: 11, body: 13, accessory: 8, extra: 5, facialHair: 4, expression: 4, outfitColor: 6, blush: 3 }; // mirror of web/gl/avatar.js
const LOOK_FIELDS = Object.keys(LOOK_RANGES);
const byteLen = (s) => Buffer.byteLength(s, "utf8");

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

function cleanName(raw) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...cleaned].slice(0, MAX_NAME).join("").trim();
}

function cleanText(raw, max) {
  if (typeof raw !== "string") return "";
  const cleaned = raw.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
  return [...cleaned].slice(0, max).join("");
}

function cleanLabel(raw, max) {
  if (typeof raw !== "string") return "";
  const cleaned = raw
    .replace(/[\u0000-\u001f\u007f<>\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return [...cleaned].slice(0, max).join("").trim();
}

function cleanInt(raw, lo, hi, fallback) {
  if (typeof raw !== "number" && typeof raw !== "string") return fallback;
  const n = Number(raw);
  return Number.isFinite(n) ? clamp(Math.trunc(n), lo, hi) : fallback;
}

const cleanAvatar = (raw) => cleanInt(raw, 0, 7, 0);
const cleanStatus = (raw) => cleanInt(raw, 0, 5, 0);
const cleanDir = (raw, fallback) => cleanInt(raw, 0, 3, fallback);

function cleanLook(raw, avatar) {
  const defaults = { skin: 1, hairStyle: 0, hairColor: 0, body: clamp(avatar | 0, 0, 13), accessory: 0, extra: 0, facialHair: 0, expression: 0, outfitColor: 0, blush: 0 };
  let src = null;
  if (Array.isArray(raw)) {
    src = {};
    LOOK_FIELDS.forEach((f, i) => { src[f] = raw[i]; });
  } else if (raw && typeof raw === "object") {
    src = raw;
  }
  const out = {};
  for (const f of LOOK_FIELDS) {
    out[f] = src ? cleanInt(src[f], 0, LOOK_RANGES[f], defaults[f]) : defaults[f];
  }
  return out;
}

const cleanMid = (raw) =>
  typeof raw === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;

// Mirror of the worker TURN join tokens: only the SHA-256 hash is kept.
const newTurnToken = () => crypto.randomBytes(32).toString("base64url");
const sha256Hex = (text) => crypto.createHash("sha256").update(text).digest("hex");
function issueTurnToken(state, now) {
  const token = newTurnToken();
  state.turnTokenHash = sha256Hex(token);
  state.turnTokenExp = now + TURN_TOKEN_TTL_MS;
  state.lastTurnToken = now;
  return { turnToken: token, turnTokenExpiresAt: state.turnTokenExp };
}

const peerOf = (s) => ({
  id: s.id, name: s.name, avatar: s.avatar, look: s.look, title: s.title,
  x: s.x, y: s.y, dir: s.dir, status: s.status, statusText: s.statusText,
  sitting: !!s.sitting, emote: s.emote | 0,
});

// --- rooms ------------------------------------------------------------------
// code -> { code, clients:Set, board:[], note:"", sync:{} } (memory only,
// like a DO; empty rooms keep their sync/board until process restart).
const rooms = new Map();

function roomOf(code) {
  let room = rooms.get(code);
  if (!room) {
    if (rooms.size >= 512) {
      for (const [c, r] of rooms) if (r.clients.size === 0) rooms.delete(c);
    }
    room = { code, clients: new Set(), board: [], note: "", sync: {} };
    rooms.set(code, room);
  }
  return room;
}

function send(client, obj) {
  try {
    if (client.ws.readyState === 1) client.ws.send(JSON.stringify(obj));
  } catch {
    /* gone; close handler cleans up */
  }
}

const joinedClients = (room) =>
  [...room.clients].filter((c) => c.state.joined && !c.state.left);

function broadcast(room, obj, except = null) {
  for (const c of joinedClients(room)) if (c !== except) send(c, obj);
}

function findById(room, id) {
  if (typeof id !== "string" || !id) return null;
  return joinedClients(room).find((c) => c.state.id === id) || null;
}

function newId(room) {
  const taken = new Set(joinedClients(room).map((c) => c.state.id));
  for (let attempt = 0; attempt < 50; attempt++) {
    let id = "";
    for (const b of crypto.randomBytes(6)) id += b.toString(36).padStart(2, "0");
    id = id.slice(0, 8);
    if (!taken.has(id)) return id;
  }
  return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
}

function newMid() {
  let s = "";
  for (const b of crypto.randomBytes(6)) s += b.toString(36).padStart(2, "0");
  return "m" + Date.now().toString(36) + s.slice(0, 8);
}

const error = (client, msg) => send(client, { t: "error", msg });

function rateOk(state, winKey, countKey, limit, windowMs, now) {
  if (now - state[winKey] >= windowMs) {
    state[winKey] = now;
    state[countKey] = 0;
  }
  state[countKey] += 1;
  return state[countKey] <= limit;
}

// Mirror of OfficeRoom.noteBad: decay 1/5s, disconnect at ABUSE_LIMIT.
function noteBad(client, now, errMsg = null) {
  const state = client.state;
  if (state.lastBad) {
    const decay = Math.floor((now - state.lastBad) / 5000);
    if (decay > 0) state.abuse = Math.max(0, (state.abuse | 0) - decay);
  }
  state.abuse = (state.abuse | 0) + 1;
  state.lastBad = now;
  if (errMsg) error(client, errMsg);
  if (state.abuse >= ABUSE_LIMIT) {
    try { client.ws.close(1008, "abuse limit"); } catch { /* already gone */ }
    cleanup(client);
    return true;
  }
  return false;
}

function nearSet(raw, selfId) {
  const near = new Set(
    (Array.isArray(raw) ? raw : [])
      .filter((id) => typeof id === "string" && id.length <= 32)
      .slice(0, MAX_USERS),
  );
  if (selfId) near.add(selfId);
  return near;
}

function handleJoin(client, msg, now) {
  const { room, state } = client;
  if (state.joined) return noteBad(client, now, "already joined");
  const name = cleanName(msg.name);
  if (!name) return noteBad(client, now, "invalid name");
  const peers = joinedClients(room);
  if (peers.length >= MAX_USERS) {
    error(client, "room full");
    try { client.ws.close(1013, "room full"); } catch { /* ignore */ }
    return;
  }
  Object.assign(state, {
    joined: true, left: false, id: newId(room), name,
    avatar: cleanAvatar(msg.avatar),
    title: cleanLabel(msg.title, MAX_TITLE),
    x: SPAWN.x, y: SPAWN.y, dir: SPAWN.dir, status: 0, statusText: "",
    sitting: false, emote: 0,
  });
  state.look = cleanLook(msg.look, state.avatar);
  const issued = issueTurnToken(state, now);
  send(client, {
    t: "welcome",
    ...issued,
    id: state.id,
    room: room.code,
    me: peerOf(state),
    peers: peers.map((c) => peerOf(c.state)),
    board: room.board,
    note: room.note,
    sync: { ...room.sync },
    locks: room.sync.locks ?? {},
    map: { w: MAP_W, h: MAP_H },
  });
  broadcast(room, { t: "join", peer: peerOf(state) }, client);
}

function handleMessage(client, raw, isBinary) {
  const { room, state } = client;
  if (state.left) return;
  const now = Date.now();
  if (isBinary) return noteBad(client, now, "binary not supported");
  const message = raw.toString();
  if (byteLen(message) > MAX_MESSAGE_BYTES) return noteBad(client, now, "message too large");
  let msg;
  try {
    msg = JSON.parse(message);
  } catch {
    return noteBad(client, now, "invalid json");
  }
  if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.t !== "string") {
    return noteBad(client, now, "invalid message");
  }
  if (!rateOk(state, "globalWin", "globalCount", GLOBAL_PER_SECOND, 1000, now)) {
    return noteBad(client, now);
  }
  if (msg.t === "ping") {
    if (!rateOk(state, "pingWin", "pingCount", PING_PER_SECOND, 1000, now)) {
      return noteBad(client, now);
    }
    return send(client, { t: "pong", ts: Number.isFinite(msg.ts) ? msg.ts : now });
  }
  if (msg.t === "join") return handleJoin(client, msg, now);
  if (!state.joined) return noteBad(client, now, "not joined");

  switch (msg.t) {
    case "move": {
      if (!rateOk(state, "moveWin", "moveCount", MOVE_PER_SECOND, 1000, now)) return;
      const x = Number(msg.x);
      const y = Number(msg.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return noteBad(client, now);
      state.x = clamp(x, 0, MAP_W);
      state.y = clamp(y, 0, MAP_H);
      state.dir = cleanDir(msg.dir, state.dir);
      broadcast(room,
        { t: "move", id: state.id, x: state.x, y: state.y, dir: state.dir, moving: !!msg.moving },
        client);
      return;
    }
    case "chat": {
      if (now - state.lastChat < CHAT_INTERVAL_MS) return;
      const text = cleanText(msg.text, MAX_CHAT);
      if (!text) return noteBad(client, now);
      state.lastChat = now;
      const scope = msg.scope === "near" ? "near" : "all";
      const out = {
        t: "chat",
        mid: cleanMid(msg.mid) || newMid(),
        replyTo: cleanMid(msg.replyTo),
        from: state.id, name: state.name, scope, text, ts: now,
      };
      if (scope === "all") {
        broadcast(room, out);
      } else {
        const near = nearSet(msg.near, state.id);
        for (const c of joinedClients(room)) if (near.has(c.state.id)) send(c, out);
      }
      return;
    }
    case "chat-react": {
      if (now - state.lastReact < REACT_INTERVAL_MS) return;
      const mid = cleanMid(msg.mid);
      const emoji = cleanText(msg.emoji, 32);
      if (!mid || !emoji) return noteBad(client, now, "invalid chat-react");
      state.lastReact = now;
      broadcast(room,
        { t: "chat-react", mid, emoji, from: state.id, name: state.name, ts: now },
        client);
      return;
    }
    case "dm": {
      if (now - state.lastDm < DM_INTERVAL_MS) return;
      const text = cleanText(msg.text, MAX_CHAT);
      if (!text) return noteBad(client, now);
      const target = findById(room, msg.to);
      if (!target) return error(client, "user not found");
      state.lastDm = now;
      send(target, {
        t: "dm",
        mid: cleanMid(msg.mid) || newMid(),
        replyTo: cleanMid(msg.replyTo),
        from: state.id, name: state.name, text, ts: now,
      });
      return;
    }
    case "status": {
      if (now - state.lastStatus < STATUS_INTERVAL_MS) return;
      state.lastStatus = now;
      state.status = cleanStatus(msg.status);
      if (msg.statusText !== undefined) state.statusText = cleanLabel(msg.statusText, 48);
      broadcast(room,
        { t: "status", id: state.id, status: state.status, statusText: state.statusText },
        client);
      return;
    }
    case "react": {
      if (now - state.lastReact < REACT_INTERVAL_MS) return;
      const emoji = cleanText(msg.emoji, 32);
      if (!emoji) return noteBad(client, now);
      state.lastReact = now;
      broadcast(room, { t: "react", id: state.id, emoji }, client);
      return;
    }
    case "knock": {
      if (now - state.lastKnock < KNOCK_INTERVAL_MS) return;
      const target = findById(room, msg.to);
      if (!target || target === client) return error(client, "user not found");
      state.lastKnock = now;
      send(target, { t: "knock", from: state.id, name: state.name, ts: now });
      return;
    }
    case "emote": {
      if (now - state.lastEmote < EMOTE_INTERVAL_MS) return;
      const kind = cleanInt(msg.kind, -1, 3, -1);
      if (kind < 0 || Number(msg.kind) !== kind) return noteBad(client, now, "invalid emote");
      state.lastEmote = now;
      state.emote = kind;
      broadcast(room, { t: "emote", id: state.id, kind, ts: now }, client);
      return;
    }
    case "feed": {
      if (now - state.lastFeed < FEED_INTERVAL_MS) return;
      const fx = Number(msg.x), fy = Number(msg.y);
      if (!Number.isFinite(fx) || !Number.isFinite(fy) ||
          fx < 31.5 || fx > 39.5 || fy < 35.5 || fy > 40.5)
        return noteBad(client, now, "invalid feed");
      state.lastFeed = now;
      broadcast(room, { t: "feed", id: state.id, x: fx, y: fy, ts: now }, client);
      return;
    }
    case "sit": {
      if (now - state.lastSit < SIT_INTERVAL_MS) return;
      state.lastSit = now;
      state.sitting = !!msg.on;
      broadcast(room, { t: "sit", id: state.id, on: state.sitting }, client);
      return;
    }
    case "look": {
      if (now - state.lastLook < LOOK_INTERVAL_MS) return;
      if (msg.look !== undefined &&
          !(Array.isArray(msg.look) || (msg.look && typeof msg.look === "object"))) {
        return noteBad(client, now, "invalid look");
      }
      state.lastLook = now;
      if (msg.look !== undefined) state.look = cleanLook(msg.look, state.avatar);
      if (msg.title !== undefined) state.title = cleanLabel(msg.title, MAX_TITLE);
      broadcast(room,
        { t: "look", id: state.id, look: state.look, title: state.title },
        client);
      return;
    }
    case "sync": {
      if (!SYNC_CHANNELS.has(msg.channel) || !("data" in msg)) {
        return noteBad(client, now, "invalid sync channel");
      }
      if (!rateOk(state, "syncWin", "syncCount", SYNC_PER_SECOND, 1000, now)) return;
      let size = 0;
      try {
        size = byteLen(JSON.stringify(msg.data ?? null));
      } catch {
        return noteBad(client, now, "invalid sync data");
      }
      if (size > MAX_SYNC_BYTES) return noteBad(client, now, "sync data too large");
      room.sync[msg.channel] = msg.data ?? null;
      broadcast(room,
        { t: "sync", channel: msg.channel, data: room.sync[msg.channel], from: state.id, name: state.name, ts: now },
        client);
      return;
    }
    case "voice": {
      if (now - state.lastVoice < VOICE_INTERVAL_MS) {
        return error(client, "voice rate limited");
      }
      const data = msg.data;
      if (typeof data !== "string" || !data || data.length > MAX_VOICE_CHARS ||
          !/^[A-Za-z0-9+/=_-]+$/.test(data)) {
        return noteBad(client, now, "invalid voice data");
      }
      state.lastVoice = now;
      const scope = msg.scope === "near" ? "near" : "all";
      const out = {
        t: "voice", from: state.id, name: state.name, scope, data,
        mime: cleanLabel(msg.mime, 64) || "audio/webm",
        dur: clamp(Number(msg.dur) || 0, 0, 20),
        ts: now,
      };
      if (scope === "all") {
        broadcast(room, out, client);
      } else {
        const near = nearSet(msg.near, null);
        near.delete(state.id);
        for (const c of joinedClients(room)) if (near.has(c.state.id)) send(c, out);
      }
      return;
    }
    case "signal": {
      if (!rateOk(state, "sigWin", "sigCount", SIGNAL_PER_10S, 10000, now)) {
        // Mirror worker: description/bye drops are reported, candidates silent.
        if (msg.data && (msg.data.description || msg.data.bye)) {
          return error(client, "signal rate limited");
        }
        return;
      }
      const target = findById(room, msg.to);
      if (!target) return;
      let size = 0;
      try {
        size = byteLen(JSON.stringify(msg.data ?? null));
      } catch {
        return noteBad(client, now);
      }
      if (size > MAX_SIGNAL_BYTES) return noteBad(client, now, "signal too large");
      send(target, { t: "signal", from: state.id, data: msg.data ?? null });
      return;
    }
    case "board": {
      if (!rateOk(state, "boardWin", "boardCount", BOARD_PER_SECOND, 1000, now)) return;
      const stroke = msg.stroke;
      if (!stroke || typeof stroke !== "object" || Array.isArray(stroke)) {
        return noteBad(client, now);
      }
      let size = 0;
      try {
        size = byteLen(JSON.stringify(stroke));
      } catch {
        return noteBad(client, now);
      }
      if (size > MAX_STROKE_BYTES) return noteBad(client, now, "stroke too large");
      if (stroke.clear) {
        room.board = [];
        broadcast(room, { t: "board", stroke: { clear: 1 } }, client);
        return;
      }
      room.board.push(stroke);
      if (room.board.length > MAX_BOARD_STROKES) {
        room.board.splice(0, room.board.length - MAX_BOARD_STROKES);
      }
      broadcast(room, { t: "board", stroke }, client);
      return;
    }
    case "note": {
      if (now - state.lastNote < NOTE_INTERVAL_MS) return;
      const text = cleanText(msg.text, MAX_NOTE);
      state.lastNote = now;
      room.note = text;
      broadcast(room, { t: "note", text, from: state.id, name: state.name }, client);
      return;
    }
    case "turn-token": {
      if (now - (state.lastTurnToken || 0) < TURN_TOKEN_INTERVAL_MS) return;
      send(client, { t: "turn-token", ...issueTurnToken(state, now) });
      return;
    }
    default:
      noteBad(client, now, "unknown message type");
  }
}

function cleanup(client) {
  const { room, state } = client;
  room.clients.delete(client);
  if (!state.joined || state.left) return;
  state.left = true;
  state.joined = false;
  broadcast(room, { t: "leave", id: state.id }, client);
}

// --- TURN credentials (mirror of worker GET /api/turn) -----------------------
// Joined room members only (join token in Authorization: Bearer), and only
// when TURN_KEY_ID + TURN_KEY_API_TOKEN are set in this process's env;
// otherwise {configured:false} and clients stay STUN-only. No secret in code.
let turnCache = null; // {expiresAt, payload} | {expiresAt, error:true}
let turnGlobalWin = 0;
let turnGlobalCount = 0;
async function handleTurn(req, res, roomCode) {
  const json = (status, obj) => {
    res.writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    });
    res.end(JSON.stringify(obj));
  };
  if (req.headers["sec-fetch-site"] === "cross-site") {
    return json(403, { ok: false, error: "cross-site" });
  }
  const now = Date.now();
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
    return json(401, { ok: false, error: "join the room first" });
  }
  const hash = Buffer.from(sha256Hex(token));
  const room = rooms.get(roomCode || "main");
  const member = room
    ? joinedClients(room).find((c) => {
        const stored = Buffer.from(c.state.turnTokenHash || "");
        return c.state.turnTokenExp > now && stored.length === hash.length &&
          crypto.timingSafeEqual(stored, hash);
      })
    : null;
  if (!member) return json(401, { ok: false, error: "join the room first" });
  if (!rateOk(member.state, "turnWin", "turnCount", TURN_PER_10MIN, 10 * 60 * 1000, now)) {
    return json(429, { ok: false, error: "turn rate limited" });
  }
  if (now - turnGlobalWin >= 60 * 1000) {
    turnGlobalWin = now;
    turnGlobalCount = 0;
  }
  turnGlobalCount += 1;
  if (turnGlobalCount > TURN_GLOBAL_PER_MIN) {
    return json(429, { ok: false, error: "turn rate limited" });
  }
  const keyId = process.env.TURN_KEY_ID;
  const apiToken = process.env.TURN_KEY_API_TOKEN;
  if (!keyId || !apiToken) return json(200, { configured: false });
  if (turnCache && turnCache.expiresAt > now) {
    return turnCache.error
      ? json(502, { configured: true, error: "turn unavailable" })
      : json(200, turnCache.payload);
  }
  try {
    const upstream = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ ttl: TURN_TTL_SECONDS }),
      },
    );
    const data = upstream.ok ? await upstream.json().catch(() => null) : null;
    if (!data || !Array.isArray(data.iceServers) || !data.iceServers.length) {
      throw new Error("turn upstream");
    }
    const payload = {
      configured: true,
      iceServers: data.iceServers,
      ttl: TURN_TTL_SECONDS,
      expiresAt: now + TURN_TTL_SECONDS * 1000,
    };
    turnCache = { expiresAt: now + TURN_CACHE_MS, payload };
    return json(200, payload);
  } catch {
    turnCache = { expiresAt: now + TURN_NEGATIVE_CACHE_MS, error: true };
    return json(502, { configured: true, error: "turn unavailable" });
  }
}


// --- Personal music library (mirror of worker /api/music/*) ------------------
// In-memory store for local dev/QA; production uses the MUSIC_KV namespace.
// Same auth, limits, privacy scoping and signed playback as the worker.
const MUSIC_MAX_BYTES = 15 * 1024 * 1024;
const MUSIC_QUOTA_BYTES = 60 * 1024 * 1024;
const MUSIC_MAX_TRACKS = 30;
const MUSIC_PLAY_TTL_MS = 6 * 60 * 60 * 1000;
const musicStore = new Map(); // key -> {body:Buffer, metadata}
const musicSecret = crypto.randomBytes(32).toString("hex");
const musicSign = (profileHash, trackId, exp) =>
  crypto.createHmac("sha256", musicSecret).update(`${profileHash}.${trackId}.${exp}`).digest("hex");

async function handleMusic(req, res, url) {
  const json = (status, obj) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    res.end(JSON.stringify(obj));
  };
  const pathName = url.pathname;
  if (pathName.startsWith("/api/music/play/")) {
    const trackId = pathName.slice("/api/music/play/".length);
    const profileHash = url.searchParams.get("p") || "";
    const exp = Number(url.searchParams.get("exp")) || 0;
    const sig = url.searchParams.get("sig") || "";
    if (!/^[a-f0-9]{32}$/.test(trackId) || !/^[a-f0-9]{64}$/.test(profileHash)
        || exp < Date.now() || sig !== musicSign(profileHash, trackId, exp)) {
      return json(403, { ok: false, error: "playback link expired" });
    }
    const entry = musicStore.get(`music:${profileHash}:${trackId}`);
    if (!entry) return json(404, { ok: false, error: "track not found" });
    const total = entry.body.length;
    const type = entry.metadata.type || "audio/mpeg";
    const m = /^bytes=(\d*)-(\d*)$/.exec((req.headers.range || "").trim());
    if (m && (m[1] !== "" || m[2] !== "")) {
      const start = m[1] === "" ? Math.max(0, total - Number(m[2])) : Number(m[1]);
      const end = m[1] === "" || m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
      if (start > end || start >= total) {
        res.writeHead(416, { "Content-Range": `bytes */${total}` });
        return res.end();
      }
      res.writeHead(206, {
        "Content-Type": type, "Accept-Ranges": "bytes",
        "Content-Range": `bytes ${start}-${end}/${total}`,
        "Content-Length": String(end - start + 1),
        "Cache-Control": "private, max-age=3600",
      });
      return res.end(req.method === "HEAD" ? undefined : entry.body.subarray(start, end + 1));
    }
    res.writeHead(200, {
      "Content-Type": type, "Accept-Ranges": "bytes",
      "Content-Length": String(total), "Cache-Control": "private, max-age=3600",
    });
    return res.end(req.method === "HEAD" ? undefined : entry.body);
  }
  if (req.headers["sec-fetch-site"] === "cross-site") return json(403, { ok: false, error: "cross-site" });
  const now = Date.now();
  const auth = req.headers.authorization || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return json(401, { ok: false, error: "join the room first" });
  const hash = Buffer.from(sha256Hex(token));
  const room = rooms.get("main");
  const member = room ? joinedClients(room).find((c) => {
    const stored = Buffer.from(c.state.turnTokenHash || "");
    return c.state.turnTokenExp > now && stored.length === hash.length &&
      crypto.timingSafeEqual(stored, hash);
  }) : null;
  if (!member) return json(401, { ok: false, error: "join the room first" });
  const profile = req.headers["x-profile-token"] || "";
  if (!/^[A-Za-z0-9_-]{32,128}$/.test(profile)) return json(400, { ok: false, error: "missing profile token" });
  const profileHash = sha256Hex("nestwork-music-profile:" + profile);
  const prefix = `music:${profileHash}:`;
  const own = () => [...musicStore.entries()].filter(([k]) => k.startsWith(prefix));

  if (pathName === "/api/music/list" && req.method === "GET") {
    const tracks = own().map(([k, v]) => ({ id: k.slice(prefix.length), ...v.metadata }))
      .sort((a, b) => b.createdAt - a.createdAt);
    return json(200, { ok: true, tracks });
  }
  if (pathName === "/api/music/upload" && req.method === "POST") {
    if (!rateOk(member.state, "musicUpWin", "musicUpCount", 10, 10 * 60 * 1000, now)) {
      return json(429, { ok: false, error: "too many uploads; wait a few minutes" });
    }
    const type = (req.headers["content-type"] || "").split(";")[0].trim().toLowerCase();
    const AUDIO_TYPES = new Set(["audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a",
      "audio/m4a", "audio/ogg", "audio/wav", "audio/x-wav", "audio/wave", "audio/webm"]);
    if (!AUDIO_TYPES.has(type)) {
      return json(415, { ok: false, error: "only audio files are allowed (mp3, m4a, ogg, wav, webm)" });
    }
    const chunks = [];
    let size = 0;
    for await (const chunk of req) {
      size += chunk.length;
      if (size > MUSIC_MAX_BYTES) return json(413, { ok: false, error: "file is larger than 15 MB" });
      chunks.push(chunk);
    }
    const body = Buffer.concat(chunks);
    if (!body.length) return json(400, { ok: false, error: "empty file" });
    const mine = own();
    if (mine.length >= MUSIC_MAX_TRACKS) {
      return json(409, { ok: false, error: `your library is full (${MUSIC_MAX_TRACKS} tracks); delete one first` });
    }
    const used = mine.reduce((s, [, v]) => s + (v.metadata.size || 0), 0);
    if (used + body.length > MUSIC_QUOTA_BYTES) {
      return json(409, { ok: false, error: "your library quota (60 MB) is full; delete a track first" });
    }
    const title = cleanLabel(url.searchParams.get("title") || "", 80) || "Untitled track";
    const duration = Math.max(0, Math.min(6 * 3600, Math.round(Number(url.searchParams.get("duration")) || 0)));
    const trackId = crypto.randomBytes(16).toString("hex");
    const metadata = { title, size: body.length, type, duration, createdAt: now };
    musicStore.set(prefix + trackId, { body, metadata });
    return json(200, { ok: true, track: { id: trackId, ...metadata } });
  }
  if (pathName === "/api/music/play-token" && req.method === "POST") {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    let data = null;
    try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch (_) {}
    const trackId = String(data?.trackId || "");
    if (!/^[a-f0-9]{32}$/.test(trackId)) return json(400, { ok: false, error: "invalid track" });
    const entry = musicStore.get(prefix + trackId);
    if (!entry) return json(404, { ok: false, error: "track not found in your library" });
    const exp = now + MUSIC_PLAY_TTL_MS;
    return json(200, {
      ok: true,
      url: `/api/music/play/${trackId}?p=${profileHash}&exp=${exp}&sig=${musicSign(profileHash, trackId, exp)}`,
      title: entry.metadata.title, duration: entry.metadata.duration, expiresAt: exp,
    });
  }
  if (pathName.startsWith("/api/music/track/") && req.method === "DELETE") {
    const trackId = pathName.slice("/api/music/track/".length);
    if (!/^[a-f0-9]{32}$/.test(trackId)) return json(400, { ok: false, error: "invalid track" });
    musicStore.delete(prefix + trackId);
    return json(200, { ok: true });
  }
  return json(404, { ok: false, error: "not found" });
}

// --- http static + ws upgrade ------------------------------------------------

// --- Map editor mirror (/api/map + /api/edit-map/*) ----------------------
let mapDraft = null, mapPublished = null;
const MAP_PW_HASH = "41e5653fc7aeb894026d6bb7b2db7f65902b454945fa8fd65a6327047b5277fb";
const mapSecret = crypto.randomBytes(24).toString("hex");
const mapSig = (exp) => crypto.createHash("sha256").update(mapSecret + ":" + exp).digest("hex");
function mapSessionOk(req) {
  const m = (req.headers.cookie || "").match(/(?:^|;\s*)nestwork_map_session=([A-Za-z0-9._-]+)/);
  if (!m) return false;
  const dot = m[1].lastIndexOf(".");
  const exp = Number(m[1].slice(0, dot));
  return exp > Date.now() && m[1].slice(dot + 1) === mapSig(exp);
}
async function handleMap(req, res, url) {
  const json = (status, obj, extra = {}) => {
    res.writeHead(status, { "Content-Type": "application/json", "Cache-Control": "no-store", ...extra });
    res.end(JSON.stringify(obj));
  };
  const body = () => new Promise((resolve) => {
    let d = ""; req.on("data", (c) => { d += c; if (d.length > 2e6) req.destroy(); });
    req.on("end", () => { try { resolve(JSON.parse(d)); } catch { resolve(null); } });
  });
  if (url.pathname === "/api/map" && req.method === "GET")
    return json(200, { ok: true, objects: mapPublished?.objects || null, publishedAt: mapPublished?.at || null });
  if (url.pathname === "/api/edit-map/login" && req.method === "POST") {
    const b = await body();
    const hash = crypto.createHash("sha256").update(String(b?.password || "")).digest("hex");
    if (hash !== MAP_PW_HASH) return json(401, { ok: false, error: "wrong password" });
    const exp = Date.now() + 12 * 3600 * 1000;
    return json(200, { ok: true }, { "Set-Cookie": `nestwork_map_session=${exp}.${mapSig(exp)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200` });
  }
  if (!mapSessionOk(req)) return json(401, { ok: false, error: "login required" });
  if (url.pathname === "/api/edit-map/state") return json(200, { ok: true, draft: mapDraft, published: mapPublished });
  if (url.pathname === "/api/edit-map/draft" || url.pathname === "/api/edit-map/publish") {
    const b = await body();
    if (!Array.isArray(b?.objects) || b.objects.length > 900) return json(400, { ok: false, error: "invalid map objects" });
    const record = { objects: b.objects, at: Date.now() };
    if (url.pathname.endsWith("publish")) { mapPublished = record; mapDraft = record; } else mapDraft = record;
    return json(200, { ok: true, count: record.objects.length, at: record.at });
  }
  if (url.pathname === "/api/edit-map/revert") { mapDraft = null; mapPublished = null; return json(200, { ok: true }); }
  if (url.pathname === "/api/edit-map/logout")
    return json(200, { ok: true }, { "Set-Cookie": "nestwork_map_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
  return json(404, { ok: false, error: "not found" });
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent(new URL(req.url, "http://localhost").pathname);
  } catch {
    res.writeHead(400, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("bad request");
  }
  if (urlPath === "/ws") {
    res.writeHead(426, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("websocket upgrade required");
  }
  if (urlPath === "/api/turn") {
    if (req.method !== "GET") {
      res.writeHead(405, { "Content-Type": "application/json" });
      return res.end(JSON.stringify({ ok: false, error: "method not allowed" }));
    }
    // one shared room; legacy codes land here
    handleTurn(req, res, "main").catch(() => {
      if (!res.headersSent) {
        res.writeHead(502, { "Content-Type": "application/json" });
      }
      res.end(JSON.stringify({ configured: true, error: "turn unavailable" }));
    });
    return;
  }
  if (urlPath === "/api/map" || urlPath.startsWith("/api/edit-map/")) {
    handleMap(req, res, new URL(req.url, "http://localhost")).catch(() => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "map unavailable" }));
    });
    return;
  }
  if (urlPath.startsWith("/api/music/")) {
    handleMusic(req, res, new URL(req.url, "http://localhost")).catch(() => {
      if (!res.headersSent) res.writeHead(502, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: "music unavailable" }));
    });
    return;
  }
  if (urlPath === "/health") {
    const roomCounts = {};
    let users = 0;
    for (const [code, room] of rooms) {
      const n = joinedClients(room).length;
      if (n > 0) roomCounts[code] = n;
      users += n;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({
      ok: true, service: "hamneshin-local", users, rooms: roomCounts,
    }));
  }
  const rel = urlPath === "/" ? "index.html" : urlPath === "/edit-map" ? "map-editor.html" : urlPath.replace(/^\/+/, "");
  const full = path.resolve(DIST, rel);
  if (full !== DIST && !full.startsWith(DIST + path.sep)) {
    res.writeHead(403, { "Content-Type": "text/plain; charset=utf-8" });
    return res.end("forbidden");
  }
  fs.stat(full, (err, st) => {
    const file = !err && st.isDirectory() ? path.join(full, "index.html") : full;
    fs.readFile(file, (err2, data) => {
      if (err2) {
        res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
        return res.end("not found");
      }
      res.writeHead(200, {
        "Content-Type": MIME[path.extname(file).toLowerCase()] || "application/octet-stream",
        "Cache-Control": "no-store",
      });
      res.end(req.method === "HEAD" ? undefined : data);
    });
  });
});

// maxPayload is a hard DoS ceiling above the protocol cap: messages between
// MAX_MESSAGE_BYTES and 1MB get an error + abuse count without disconnect.
const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 * 1024 });
server.on("upgrade", (req, socket, head) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname !== "/ws") {
    socket.write("HTTP/1.1 404 Not Found\r\n\r\n");
    socket.destroy();
    return;
  }
  const code = "main"; // one shared room; legacy ?room= codes land here too
  const room = roomOf(code);
  wss.handleUpgrade(req, socket, head, (ws) => {
    const client = {
      ws,
      room,
      state: {
        joined: false, left: false, id: "", name: "", avatar: 0,
        look: cleanLook(null, 0), title: "",
        x: SPAWN.x, y: SPAWN.y, dir: SPAWN.dir, status: 0, statusText: "",
        sitting: false, emote: 0, abuse: 0, lastBad: 0,
        lastChat: 0, lastDm: 0, lastNote: 0, lastReact: 0,
        lastKnock: 0, lastEmote: 0, lastFeed: 0, lastSit: 0, lastLook: 0,
        lastStatus: 0, lastVoice: 0,
        moveWin: 0, moveCount: 0, sigWin: 0, sigCount: 0,
        boardWin: 0, boardCount: 0, syncWin: 0, syncCount: 0,
        pingWin: 0, pingCount: 0, globalWin: 0, globalCount: 0,
        turnTokenHash: "", turnTokenExp: 0, lastTurnToken: 0,
        turnWin: 0, turnCount: 0,
      musicUpWin: 0, musicUpCount: 0,
      },
    };
    room.clients.add(client);
    ws.on("message", (data, isBinary) => handleMessage(client, data, isBinary));
    ws.on("close", () => cleanup(client));
    ws.on("error", () => cleanup(client));
  });
});

server.listen(PORT, () => {
  console.log(`Nestwork local server http://localhost:${PORT}  dist=${DIST}  ws=ws://localhost:${PORT}/ws?room=main`);
});
