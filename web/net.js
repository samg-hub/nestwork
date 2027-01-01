// Nestwork — NetClient v2: WebSocket room connection (?room=CODE), presence, delta/quantized movement
// at an adaptive rate, chat (reply/react), collaboration-channel sync, knock/emote/sit/look/voice,
// WebRTC signaling, whiteboard and notice board. The v1 API is fully preserved.
// Reconnect: exponential backoff + jitter, re-join with look/title, and queue drain
// (same-channel syncs in the queue coalesce). Real ping is measured from the server pong.

const QUEUE_MAX = 200;
const SIGNAL_QUEUE_MAX = 32; // queued description/bye signals while disconnected
const SIGNAL_QUEUE_TTL_MS = 30000; // older than this a queued description is useless
const PING_INTERVAL_MS = 4000;   // real ping + keepalive
const PONG_TIMEOUT_MS = 15000;   // no pong means a half-open connection; reconnect
const QUANT = 64;                // coordinate quantization: 1/64-tile steps
const ROOM_RE = /^[a-z0-9-]{3,24}$/;
const SYNC_CHANNELS = new Set(["tasks", "poll", "timer", "calendar", "notes", "board2", "game", "music", "locks", "ux-ping", "ux-focus", "ux-typing", "ux-wave", "ux-beacon"]);

const nowMs = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
const quantize = (v) => Math.round(v * QUANT) / QUANT;
export const validRoom = (code) => typeof code === "string" && ROOM_RE.test(code.toLowerCase());

function pageParams() {
  try { return new URLSearchParams(location.search); } catch (_) { return new URLSearchParams(); }
}

function resolveWsUrl(room) {
  const q = pageParams();
  const given = q.get("ws");
  let base;
  if (given) base = given;
  else if (typeof location !== "undefined" && (location.protocol === "http:" || location.protocol === "https:")) {
    base = `${location.protocol === "https:" ? "wss:" : "ws:"}//${location.host}/ws`;
  } else base = "ws://localhost:8791/ws"; // file:// or Node, for local development/testing
  if (room && validRoom(room)) {
    try {
      const u = new URL(base);
      if (!u.searchParams.has("room")) u.searchParams.set("room", room.toLowerCase());
      return u.toString();
    } catch (_) { return base; }
  }
  return base;
}

function cleanTitle(title) {
  return typeof title === "string" ? title.slice(0, 32) : undefined;
}
// Mirror of LOOK_RANGES in web/gl/avatar.js (11 fields, wave100).
const LOOK_RANGES = { skin: 7, hairStyle: 12, hairColor: 14, body: 16, accessory: 10, extra: 6, facialHair: 4, expression: 7, outfitColor: 9, blush: 5, eyeColor: 5 };
function cleanLook(look) {
  if (!look || typeof look !== "object") return undefined;
  const out = {};
  for (const k of Object.keys(LOOK_RANGES)) {
    const v = Number(look[k]);
    if (Number.isFinite(v)) out[k] = Math.max(0, Math.min(LOOK_RANGES[k], Math.round(v)));
  }
  return Object.keys(out).length ? out : undefined;
}

export class NetClient {
  // Optional opts: { url, room } — in the browser, read from ?ws= and ?room=.
  constructor(opts = {}) {
    const q = pageParams();
    this.room = "main"; // one shared room; any legacy ?room= code is ignored
    this.baseUrl = opts.url || null;
    this.url = this.baseUrl ? resolveWsUrlWith(this.baseUrl, this.room) : resolveWsUrl(this.room);
    this.ws = null;
    this.state = "idle"; // idle | connecting | open | closed
    this.myId = null;
    this.turnToken = null; // short-lived /api/turn join token from welcome
    this.turnTokenExpiresAt = 0;
    this._turnTokenWaiters = [];
    this.joinPayload = null; // {name, avatar, look?, title?}
    this.handlers = new Map();
    this.queue = []; // messages waiting for a connection (except move/voice/ping)
    this.signalQueue = []; // description/bye signals waiting for a connection (bounded, coalesced)
    this.lastMoveSent = null;
    this.lastMoveAt = 0;
    this.pendingMove = null;
    this.moveTimer = null;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.backoffMs = 600;
    this.manualClose = false;
    this.everConnected = false;
    this.peerIds = new Set();
    this.lastStatus = undefined; // for session restore after reconnect
    this.lastSit = undefined;
    this.latencyMs = null;       // latest measured RTT
    this.latencyAvgMs = null;    // exponential average
    this._pingSentAt = 0;
    this._lastPongAt = 0;
    this._midSeq = 0;
    this.stats = { sent: 0, received: 0, sentBytes: 0, receivedBytes: 0, movesSent: 0, reconnects: 0, startedAt: Date.now() };
  }

  on(event, cb) {
    if (!this.handlers.has(event)) this.handlers.set(event, new Set());
    this.handlers.get(event).add(cb);
    return () => this.handlers.get(event)?.delete(cb);
  }

  emit(event, data) {
    const set = this.handlers.get(event);
    if (set) for (const cb of [...set]) { try { cb(data); } catch (_) { /* a broken listener must not break networking */ } }
  }

  get connected() { return this.state === "open" && this.ws?.readyState === 1; }
  get peerCount() { return this.peerIds.size; }
  get pingMs() { return this.latencyMs; }
  get queueLength() { return this.queue.length; }
  getStats() {
    return { ...this.stats, latencyMs: this.latencyMs, latencyAvgMs: this.latencyAvgMs,
             peers: this.peerCount, queue: this.queue.length,
             signalQueue: this.signalQueue.length, room: this.room, state: this.state };
  }

  // connect(name, avatar, {look, title, room}) — the v1 signature also works.
  connect(name, avatar, opts = {}) {
    if (opts && typeof opts === "object" && opts.room && validRoom(opts.room)
        && opts.room.toLowerCase() !== this.room) {
      this.setRoom(opts.room, /* reconnect later below */ false);
    }
    this.joinPayload = { name, avatar };
    const look = cleanLook(opts?.look);
    const title = cleanTitle(opts?.title);
    if (look) this.joinPayload.look = look;
    if (title !== undefined) this.joinPayload.title = title;
    this.manualClose = false;
    if (this.ws && (this.state === "open" || this.state === "connecting")) {
      if (this.connected) this.rawSend({ t: "join", ...this.joinPayload });
      return;
    }
    this.openSocket();
  }

  // Room switch: close the current connection and reconnect to the new room with the same identity.
  setRoom(code, reconnect = true) {
    const room = "main"; // room switching is retired: everyone shares one room
    if (room === this.room && this.ws) return true;
    this.room = room;
    this.url = this.baseUrl ? resolveWsUrlWith(this.baseUrl, room, true) : resolveWsUrl(room);
    this.signalQueue.length = 0; // peer ids belong to the old room
    this.peerIds.clear();
    this.myId = null;
    if (reconnect && this.joinPayload && !this.manualClose) {
      if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
      const old = this.ws;
      this.ws = null;
      if (old) { try { old.close(); } catch (_) {} }
      this.state = "closed";
      this.openSocket();
    }
    return true;
  }

  openSocket() {
    this.state = "connecting";
    this.emit("state", { state: this.state, reconnecting: this.everConnected, room: this.room });
    let ws;
    try { ws = new WebSocket(this.url); }
    catch (_) { this.scheduleReconnect(); return; }
    this.ws = ws;

    ws.addEventListener("open", () => {
      if (this.ws !== ws) return;
      this.state = "open";
      this.backoffMs = 600;
      const wasReconnect = this.everConnected;
      if (wasReconnect) this.stats.reconnects++;
      this.everConnected = true;
      this._lastPongAt = nowMs();
      // First join (session restore with look/title), then persistent states, then the queue
      if (this.joinPayload) this.rawSend({ t: "join", ...this.joinPayload });
      if (wasReconnect && this.lastStatus !== undefined) this.rawSend({ t: "status", status: this.lastStatus });
      if (wasReconnect && this.lastSit !== undefined) this.rawSend({ t: "sit", on: this.lastSit });
      const queued = this.queue.splice(0);
      for (const msg of queued) this.rawSend(msg);
      this.lastMoveSent = null; // the next move must be sent so our position refreshes
      this.startPing();
      this.emit("state", { state: "open", reconnecting: wasReconnect, room: this.room });
    });

    ws.addEventListener("message", (ev) => {
      const raw = typeof ev.data === "string" ? ev.data : "";
      this.stats.received++;
      this.stats.receivedBytes += raw.length;
      let msg;
      try { msg = JSON.parse(raw); } catch (_) { return; }
      if (!msg || typeof msg.t !== "string") return;
      if (msg.t === "pong") { this.onPong(msg); return; }
      if (msg.t === "welcome") {
        this.myId = msg.id;
        if (typeof msg.turnToken === "string") {
          this.turnToken = msg.turnToken;
          this.turnTokenExpiresAt = Number(msg.turnTokenExpiresAt) || 0;
        }
        if (msg.room) this.room = msg.room;
        this.peerIds = new Set((msg.peers || []).map((p) => p.id).filter((id) => id && id !== msg.id));
        // Joined (possibly with a fresh id after reconnect): now the queued
        // description/bye signals can go out; before welcome the server
        // would reject them as "not joined".
        this.flushSignalQueue();
      } else if (msg.t === "turn-token" && typeof msg.turnToken === "string") {
        this.turnToken = msg.turnToken;
        this.turnTokenExpiresAt = Number(msg.turnTokenExpiresAt) || 0;
        const waiters = this._turnTokenWaiters.splice(0);
        for (const resolve of waiters) resolve(this.turnToken);
      } else if (msg.t === "join" && msg.peer?.id) this.peerIds.add(msg.peer.id);
      else if (msg.t === "leave" && msg.id) this.peerIds.delete(msg.id);
      this.emit(msg.t, msg);
      this.emit("message", msg);
    });

    const onDown = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.state = "closed";
      this.stopPing();
      this.emit("state", { state: "closed", reconnecting: !this.manualClose, room: this.room });
      if (!this.manualClose) this.scheduleReconnect();
    };
    ws.addEventListener("close", onDown);
    ws.addEventListener("error", () => { try { ws.close(); } catch (_) {} });
  }

  scheduleReconnect() {
    if (this.manualClose || this.reconnectTimer) return;
    const delay = this.backoffMs + Math.random() * 250;
    this.backoffMs = Math.min(this.backoffMs * 1.8, 10000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (!this.manualClose) this.openSocket();
    }, delay);
  }

  close() {
    this.manualClose = true;
    if (this.reconnectTimer) { clearTimeout(this.reconnectTimer); this.reconnectTimer = null; }
    if (this.moveTimer) { clearTimeout(this.moveTimer); this.moveTimer = null; }
    this.stopPing();
    this.queue.length = 0;
    this.signalQueue.length = 0;
    this.pendingMove = null;
    if (this.ws) { try { this.ws.close(); } catch (_) {} this.ws = null; }
    this.state = "idle";
    this.myId = null;
    this.turnToken = null;
    this.turnTokenExpiresAt = 0;
    this.peerIds.clear();
  }

  // Current /api/turn join token, or null before welcome / after expiry.
  getTurnToken() {
    if (!this.turnToken) return null;
    if (this.turnTokenExpiresAt && Date.now() > this.turnTokenExpiresAt) return null;
    return this.turnToken;
  }

  // Ask the room to rotate the join token; resolves with the fresh token
  // or null (not connected / timeout). Used when /api/turn answers 401.
  requestTurnToken() {
    if (!this.connected) return Promise.resolve(null);
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        this._turnTokenWaiters = this._turnTokenWaiters.filter((w) => w !== done);
        resolve(null);
      }, 3000);
      const done = (token) => { clearTimeout(timer); resolve(token); };
      this._turnTokenWaiters.push(done);
      if (!this.rawSend({ t: "turn-token" })) {
        clearTimeout(timer);
        this._turnTokenWaiters = this._turnTokenWaiters.filter((w) => w !== done);
        resolve(null);
      }
    });
  }

  // --- Real ping: RTT from the server pong (echoed ts if present, else our send time) ---
  startPing() {
    this.stopPing();
    const tick = () => {
      if (!this.connected) return;
      if (nowMs() - this._lastPongAt > PONG_TIMEOUT_MS) {
        try { this.ws.close(); } catch (_) {} // dead connection; onDown reconnects
        return;
      }
      this._pingSentAt = nowMs();
      this.rawSend({ t: "ping", ts: Date.now() });
    };
    tick();
    this.pingTimer = setInterval(tick, PING_INTERVAL_MS);
  }
  stopPing() { if (this.pingTimer) { clearInterval(this.pingTimer); this.pingTimer = null; } }

  onPong(msg) {
    const t = nowMs();
    this._lastPongAt = t;
    if (!this._pingSentAt) return;
    const rtt = Math.max(0, Math.round(t - this._pingSentAt));
    this._pingSentAt = 0;
    const jitter = this.latencyMs == null ? 0 : Math.abs(rtt - this.latencyMs);
    this.latencyMs = rtt;
    this.latencyAvgMs = this.latencyAvgMs == null ? rtt
      : Math.round(this.latencyAvgMs * 0.7 + rtt * 0.3);
    this.emit("latency", { ms: rtt, rtt, avg: this.latencyAvgMs, jitter });
  }

  rawSend(obj) {
    if (!this.connected) return false;
    try {
      const s = JSON.stringify(obj);
      this.ws.send(s);
      this.stats.sent++;
      this.stats.sentBytes += s.length;
      if (obj.t === "move") this.stats.movesSent++;
      return true;
    } catch (_) { return false; }
  }

  // Important message: queued while disconnected (QUEUE_MAX cap; same-channel sync replaces the previous one)
  sendQueued(obj) {
    if (this.rawSend(obj)) return true;
    if (obj.t === "sync") {
      const i = this.queue.findIndex((m) => m.t === "sync" && m.channel === obj.channel);
      if (i >= 0) { this.queue[i] = obj; return false; }
    }
    if (this.queue.length >= QUEUE_MAX) this.queue.shift();
    this.queue.push(obj);
    return false;
  }

  // Adaptive movement rate: fast/direction-change up to 20Hz, slow 8Hz, less on high ping or large crowds.
  moveIntervalMs(speed, dirChanged) {
    let hz = dirChanged || speed > 2.2 ? 20 : speed > 0.6 ? 14 : 8;
    if (this.latencyAvgMs != null && this.latencyAvgMs > 300) hz = Math.min(hz, 8);
    else if (this.latencyAvgMs != null && this.latencyAvgMs > 180) hz = Math.min(hz, 12);
    if (this.peerCount > 30) hz = Math.min(hz, 10);
    return 1000 / hz;
  }

  // Delta + quantized movement: only meaningful changes (>= one 1/64-tile step, or direction/stop).
  // Stops are always sent immediately so peers do not keep moving us.
  move(x, y, dir, moving) {
    const next = { x: quantize(x), y: quantize(y), dir, moving: moving ? 1 : 0 };
    const last = this.lastMoveSent;
    if (last && last.x === next.x && last.y === next.y
        && last.dir === next.dir && last.moving === next.moving) {
      this.pendingMove = null;
      return;
    }
    const stopped = last && last.moving === 1 && next.moving === 0;
    const dirChanged = !!last && last.dir !== next.dir;
    const now = nowMs();
    const dt = Math.max(1, now - this.lastMoveAt) / 1000;
    const speed = last ? Math.hypot(next.x - last.x, next.y - last.y) / dt : 0;
    const wait = this.moveIntervalMs(speed, dirChanged) - (now - this.lastMoveAt);
    if (stopped || wait <= 0) {
      if (this.moveTimer) { clearTimeout(this.moveTimer); this.moveTimer = null; }
      this.flushMove(next);
    } else {
      this.pendingMove = next;
      if (!this.moveTimer) {
        this.moveTimer = setTimeout(() => {
          this.moveTimer = null;
          if (this.pendingMove) this.flushMove(this.pendingMove);
        }, wait);
      }
    }
  }

  flushMove(m) {
    this.pendingMove = null;
    this.lastMoveAt = nowMs();
    if (this.rawSend({ t: "move", ...m })) this.lastMoveSent = m;
    else this.lastMoveSent = null; // resent after reconnect
  }

  makeMid() {
    return `m${Date.now().toString(36)}${(++this._midSeq).toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  }

  // chat(scope, text, nearIds, {replyTo, mid}) — returns the generated mid.
  chat(scope, text, nearIds = [], opts = {}) {
    const mid = opts?.mid || this.makeMid();
    const msg = { t: "chat", scope, text, near: scope === "near" ? [...nearIds] : [], mid };
    if (opts?.replyTo) msg.replyTo = String(opts.replyTo);
    this.sendQueued(msg);
    return mid;
  }
  chatReact(mid, emoji) { return this.sendQueued({ t: "chat-react", mid: String(mid), emoji }); }
  dm(to, text, opts = {}) {
    const msg = { t: "dm", to, text, mid: opts?.mid || this.makeMid() };
    if (opts?.replyTo) msg.replyTo = String(opts.replyTo);
    this.sendQueued(msg);
    return msg.mid;
  }
  status(status) { this.lastStatus = status; return this.sendQueued({ t: "status", status }); }
  react(emoji) { return this.sendQueued({ t: "react", emoji }); }
  /**
   * WebRTC signaling. ICE candidates are momentary and never queued, but a
   * description (offer/answer) or bye lost to a socket drop kills the peer
   * silently (negotiationneeded does not refire), so those are queued while
   * disconnected — bounded, coalesced per peer, and flushed after the next
   * welcome. Returns true if sent now, false if queued/dropped.
   */
  signal(to, data) {
    const msg = { t: "signal", to, data };
    if (this.rawSend(msg)) return true;
    const important = !!(data && (data.description || data.bye));
    if (!important) return false;
    if (data.bye) {
      // A bye supersedes any queued description for the same peer.
      this.signalQueue = this.signalQueue.filter((m) => m.to !== to);
    } else {
      // Only the newest description per peer matters.
      const i = this.signalQueue.findIndex((m) => m.to === to && m.data?.description);
      if (i >= 0) this.signalQueue.splice(i, 1);
    }
    if (this.signalQueue.length >= SIGNAL_QUEUE_MAX) this.signalQueue.shift();
    this.signalQueue.push({ ...msg, _queuedAt: Date.now() });
    return false;
  }

  flushSignalQueue() {
    if (!this.signalQueue.length) return;
    const queued = this.signalQueue.splice(0);
    const now = Date.now();
    for (const msg of queued) {
      if (now - (msg._queuedAt || 0) > SIGNAL_QUEUE_TTL_MS) continue; // stale
      const { _queuedAt, ...clean } = msg;
      this.rawSend(clean);
    }
  }
  board(stroke) { return this.sendQueued({ t: "board", stroke }); }
  note(text) { return this.sendQueued({ t: "note", text }); }

  // --- v2 ---
  sync(channel, data) {
    if (!SYNC_CHANNELS.has(channel)) return false;
    return this.sendQueued({ t: "sync", channel, data });
  }
  knock(to) { return this.sendQueued({ t: "knock", to }); }
  emote(kind) { return this.sendQueued({ t: "emote", kind: Math.max(0, Math.min(3, Math.round(kind) || 0)) }); }
  feed(x, y) { return this.sendQueued({ t: "feed", x, y }); }
  sit(on) { this.lastSit = on ? 1 : 0; return this.sendQueued({ t: "sit", on: this.lastSit }); }
  look(look, title) {
    const clean = cleanLook(look);
    const t = cleanTitle(title);
    if (this.joinPayload) {
      if (clean) this.joinPayload.look = clean;
      if (t !== undefined) this.joinPayload.title = t;
    }
    const msg = { t: "look" };
    if (clean) msg.look = clean;
    if (t !== undefined) msg.title = t;
    return this.sendQueued(msg);
  }
  // Short voice message: not queued (large, momentary data).
  voice(scope, near, data) {
    return this.rawSend({ t: "voice", scope: scope === "all" ? "all" : "near",
                          near: scope === "all" ? [] : [...(near || [])], data });
  }
}

function resolveWsUrlWith(base, room, force = false) {
  try {
    const u = new URL(base);
    if (force || !u.searchParams.has("room")) u.searchParams.set("room", room);
    return u.toString();
  } catch (_) { return base; }
}

export default NetClient;
