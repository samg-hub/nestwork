// Nestwork — OfficeRoom Durable Object (WebSocket hibernation), protocol v2.
// One DO instance per room code (/ws?room=CODE, default "main"; routing in
// web/_worker.js). All v1 messages preserved; v2 adds look/title, sync
// channels with last-state memory, knock/emote/sit/look, voice notes,
// chat mid/replyTo + chat-react, abuse counter. No persistent storage:
// board/note/sync live in DO memory only; per-socket state lives in the
// hibernation attachment. Keep in sync with tools/local-server.mjs.

const MAP_W = 64;
const MAP_H = 50;
const SPAWN = { x: 12, y: 45.2, dir: 1 }; // lobby, facing north
const MAX_USERS = 60;
const MAX_NAME = 24;
const MAX_TITLE = 32;
const MAX_CHAT = 500;
const MAX_NOTE = 300;
const MAX_BOARD_STROKES = 400;
const MAX_MESSAGE_BYTES = 340 * 1024; // headroom for a 300KB voice note
const MAX_SIGNAL_BYTES = 32768;
const MAX_STROKE_BYTES = 8192;
const MAX_SYNC_BYTES = 16 * 1024;
const MAX_VOICE_CHARS = 300 * 1024; // base64 payload cap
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
const VOICE_INTERVAL_MS = 3000; // 1 voice note / 3s
const MOVE_PER_SECOND = 20;
const SIGNAL_PER_10S = 600; // ICE candidates come in bursts (8 peers renegotiating); still capped
const TURN_TTL_SECONDS = 7200; // Cloudflare TURN credential lifetime requested (2h)
const TURN_CACHE_MS = 30 * 60 * 1000; // DO-side cache of the issued iceServers
const TURN_NEGATIVE_CACHE_MS = 60 * 1000; // upstream failure: do not hammer Cloudflare
const TURN_TOKEN_TTL_MS = 2 * 60 * 60 * 1000; // join token that unlocks /api/turn
const TURN_PER_10MIN = 20; // credential fetches per joined user
const TURN_GLOBAL_PER_MIN = 600; // credential fetches per room, all users
const MUSIC_MAX_BYTES = 15 * 1024 * 1024; // per uploaded track
const MUSIC_QUOTA_BYTES = 60 * 1024 * 1024; // per profile library
const MUSIC_MAX_TRACKS = 30; // per profile library
const MUSIC_PLAY_TTL_MS = 6 * 60 * 60 * 1000; // signed playback URL lifetime
const TURN_TOKEN_INTERVAL_MS = 10000; // min gap between token rotations
const BOARD_PER_SECOND = 45;
const SYNC_PER_SECOND = 4;
const PING_PER_SECOND = 20;
const GLOBAL_PER_SECOND = 240; // hard flood ceiling; excess counts as abuse
const ABUSE_LIMIT = 50; // disconnect after this many bad messages
const ROOM_RE = /^[a-z0-9-]{3,24}$/;
const SYNC_CHANNELS = new Set([
  "tasks", "poll", "timer", "calendar", "notes", "board2", "game", "music", "locks", "ux-ping", "ux-focus", "ux-typing", "ux-wave", "ux-beacon",
]);
// look field ranges (avatar-customizer contract)
const LOOK_RANGES = { skin: 7, hairStyle: 12, hairColor: 14, body: 16, accessory: 10, extra: 6, facialHair: 4, expression: 7, outfitColor: 9, blush: 5, eyeColor: 5 }; // mirror of web/gl/avatar.js
const LOOK_FIELDS = Object.keys(LOOK_RANGES);
const encoder = new TextEncoder();
const byteLen = (s) => encoder.encode(s).length;

// TURN join tokens: 32 random bytes, base64url. Only the SHA-256 hash is
// kept in the socket attachment, so a state dump never reveals a token.
function newTurnToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function timingSafeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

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

// Title / status text: like name, no angle brackets, capped.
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

// Sanitize look: plain object or field array in LOOK_RANGES order (11 fields).
// Invalid/missing fields fall back to defaults (body defaults to avatar).
function cleanLook(raw, avatar) {
  const defaults = { skin: 1, hairStyle: 0, hairColor: 0, body: clamp(avatar | 0, 0, 16), accessory: 0, extra: 0, facialHair: 0, expression: 0, outfitColor: 0, blush: 0, eyeColor: 0 };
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

function cleanMid(raw) {
  return typeof raw === "string" && /^[A-Za-z0-9_-]{1,64}$/.test(raw) ? raw : null;
}

function peerOf(state) {
  return {
    id: state.id,
    name: state.name,
    avatar: state.avatar,
    look: state.look,
    title: state.title,
    x: state.x,
    y: state.y,
    dir: state.dir,
    status: state.status,
    statusText: state.statusText,
    sitting: !!state.sitting,
    emote: state.emote | 0,
  };
}

function roomCodeOf(request) {
  // One shared room for everyone. Legacy ?room= codes are ignored so old
  // invite links land in the main room instead of spawning a private one.
  return "main";
}

// === PASUR BEGIN ==========================================================
// Authoritative Pasur (پاسور) tables. The full state (deck + every hand)
// lives only here on the server; each client receives an individualized
// projection containing only its own hand. web/modules/pasur.js is the
// client/test mirror of these rules — keep the two in sync.
// Rules: 4 players, teams are seats 0+2 vs 1+3. Each player 4 cards, 4 on
// the floor, redeal 4 each until the deck is gone. Numeric cards (Ace=1)
// capture floor combinations summing with the played card to 11; capture is
// mandatory when the played card can capture, the player chooses the set.
// Jack takes all numeric cards and Jacks on the floor (never Queen/King);
// Queen takes ALL Queens, King takes ALL Kings. Clearing the floor with a
// non-Jack is a sur (5 pts), except in the final deal or for a team that
// started the hand on 50+; a sur cancels one opponent sur first. An initial
// floor Jack is buried under the deck and replaced. Leftover floor cards go
// to the team that captured last. Scoring: 7+ clubs 7, 2♣ 2, 10♦ 3, each
// Jack 1, each Ace 1, each net sur 5. Match target 62; a tie at 62+ plays
// another hand. Leaving/disconnecting mid-game hands the seat to a bot
// until the owner reclaims it with the private seatToken; rematch after a
// hand starts the next hand, after a match it resets scores to the lobby.
const PASUR_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const PASUR_CARD_RE = /^(1[0-3]|[1-9])[cdhs]$/;
const pasurRank = (card) => parseInt(card, 10);
const pasurSuit = (card) => card[card.length - 1];

function pasurDeck(rng) {
  const deck = [];
  for (const suit of ["c", "d", "h", "s"])
    for (let rank = 1; rank <= 13; rank++) deck.push(rank + suit);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function createPasurMatch() {
  return {
    phase: "lobby", scores: [0, 0], handNumber: 0, dealer: 0, turn: 0,
    dealIndex: 0, deck: [], hands: [[], [], [], []], floor: [],
    captured: [[], []], surNet: [0, 0], lastCaptureTeam: -1,
    lastPlay: null, lastHandScore: null, winnerTeam: -1,
    handStartScores: [0, 0],
  };
}

function startPasurHand(state, rng = Math.random) {
  if (state.handNumber > 0) state.dealer = (state.dealer + 1) % 4;
  state.deck = pasurDeck(rng);
  state.floor = [];
  while (state.floor.length < 4) {
    const card = state.deck.pop();
    if (pasurRank(card) === 11) { state.deck.unshift(card); continue; }
    state.floor.push(card);
  }
  state.hands = [[], [], [], []];
  for (let seat = 0; seat < 4; seat++)
    for (let i = 0; i < 4; i++) state.hands[seat].push(state.deck.pop());
  state.captured = [[], []];
  state.surNet = [0, 0];
  state.lastCaptureTeam = -1;
  state.lastPlay = null;
  state.lastHandScore = null;
  state.winnerTeam = -1;
  state.handStartScores = [...state.scores];
  state.dealIndex = 0;
  state.handNumber += 1;
  state.turn = (state.dealer + 1) % 4;
  state.phase = "playing";
  return state;
}

function legalPasurCaptures(state, seat, card) {
  if (!state.hands[seat] || !state.hands[seat].includes(card)) return [];
  const rank = pasurRank(card);
  if (rank === 11) {
    const take = state.floor.filter((c) => pasurRank(c) <= 11);
    return take.length ? [take] : [];
  }
  if (rank === 12 || rank === 13) {
    const take = state.floor.filter((c) => pasurRank(c) === rank);
    return take.length ? [take] : [];
  }
  const target = 11 - rank;
  const pool = state.floor.filter((c) => pasurRank(c) <= 10);
  const out = [];
  const walk = (idx, sum, chosen) => {
    if (sum === target) { out.push([...chosen]); return; }
    if (idx >= pool.length || sum > target) return;
    chosen.push(pool[idx]);
    walk(idx + 1, sum + pasurRank(pool[idx]), chosen);
    chosen.pop();
    walk(idx + 1, sum, chosen);
  };
  walk(0, 0, []);
  return out;
}

function scorePasurHand(captured, surNet) {
  return [0, 1].map((team) => {
    const cards = captured[team];
    let score = surNet[team] * 5;
    if (cards.filter((c) => pasurSuit(c) === "c").length >= 7) score += 7;
    for (const card of cards) {
      if (card === "2c") score += 2;
      else if (card === "10d") score += 3;
      else if (pasurRank(card) === 11) score += 1;
      else if (pasurRank(card) === 1) score += 1;
    }
    return score;
  });
}

function pasurEndHand(state) {
  if (state.floor.length && state.lastCaptureTeam >= 0) {
    state.captured[state.lastCaptureTeam].push(...state.floor);
  }
  state.floor = [];
  state.lastHandScore = scorePasurHand(state.captured, state.surNet);
  state.scores = [
    state.scores[0] + state.lastHandScore[0],
    state.scores[1] + state.lastHandScore[1],
  ];
  const [a, b] = state.scores;
  if ((a >= 62 || b >= 62) && a !== b) {
    state.phase = "matchEnd";
    state.winnerTeam = a > b ? 0 : 1;
  } else {
    state.phase = "handEnd";
    state.winnerTeam = -1;
  }
}

function applyPasurPlay(state, seat, card, captureIds) {
  const fail = (error) => ({ ok: false, error });
  if (state.phase !== "playing") return fail("not-playing");
  if (state.turn !== seat) return fail("not-your-turn");
  if (!state.hands[seat] || !state.hands[seat].includes(card)) return fail("card-not-in-hand");
  const capture = Array.isArray(captureIds) ? captureIds : [];
  if (new Set(capture).size !== capture.length) return fail("bad-capture");
  if (!capture.every((c) => state.floor.includes(c))) return fail("bad-capture");
  const legal = legalPasurCaptures(state, seat, card);
  if (legal.length) {
    const wanted = [...capture].sort().join(",");
    if (!legal.some((set) => [...set].sort().join(",") === wanted)) return fail("must-capture");
  } else if (capture.length) return fail("bad-capture");

  const team = seat % 2;
  state.hands[seat] = state.hands[seat].filter((c) => c !== card);
  let sur = false;
  if (capture.length) {
    state.floor = state.floor.filter((c) => !capture.includes(c));
    state.captured[team].push(card, ...capture);
    state.lastCaptureTeam = team;
    if (
      state.floor.length === 0 && pasurRank(card) !== 11 &&
      state.dealIndex < 2 && state.handStartScores[team] < 50
    ) {
      if (state.surNet[1 - team] > 0) state.surNet[1 - team] -= 1;
      else state.surNet[team] += 1;
      sur = true;
    }
  } else {
    state.floor.push(card);
  }
  state.lastPlay = { seat, card, captured: [...capture], sur };

  if (state.hands.every((hand) => hand.length === 0)) {
    if (state.deck.length >= 16) {
      for (let s = 0; s < 4; s++)
        for (let i = 0; i < 4; i++) state.hands[s].push(state.deck.pop());
      state.dealIndex += 1;
    } else {
      pasurEndHand(state);
      return { ok: true, captured: capture, sur };
    }
  }
  state.turn = (seat + 1) % 4;
  return { ok: true, captured: capture, sur };
}

function choosePasurBotMove(state, seat, rng = Math.random) {
  const value = (card) =>
    card === "2c" ? 2 : card === "10d" ? 3 :
    pasurRank(card) === 11 || pasurRank(card) === 1 ? 1 :
    pasurSuit(card) === "c" ? 0.55 : 0.1;
  let best = null;
  for (const card of state.hands[seat]) {
    const legal = legalPasurCaptures(state, seat, card);
    const options = legal.length ? legal : [[]];
    for (const capture of options) {
      let score = capture.reduce((sum, c) => sum + value(c), 0);
      if (capture.length) score += value(card) + 0.2;
      const clears = capture.length && capture.length === state.floor.length;
      if (clears && pasurRank(card) !== 11 && state.dealIndex < 2) score += 5;
      if (!capture.length && pasurRank(card) === 11) score -= 1.5; // keep the jack
      if (!capture.length) score -= value(card) * 0.4; // don't gift scoring cards
      score += rng() * 0.05;
      if (!best || score > best.score) best = { card, capture, score };
    }
  }
  return best ? { card: best.card, capture: best.capture } : null;
}

function pasurProjection(state, mySeat) {
  return {
    phase: state.phase, scores: [...state.scores],
    handNumber: state.handNumber, dealer: state.dealer, turn: state.turn,
    dealIndex: state.dealIndex, deckCount: state.deck.length,
    floor: [...state.floor],
    handCounts: state.hands.map((hand) => hand.length),
    capturedCounts: state.captured.map((cards) => cards.length),
    surNet: [...state.surNet], lastCaptureTeam: state.lastCaptureTeam,
    lastPlay: state.lastPlay, lastHandScore: state.lastHandScore,
    winnerTeam: state.winnerTeam, mySeat,
    myHand: mySeat >= 0 ? [...state.hands[mySeat]] : [],
  };
}

// Table manager. host = { sendTo(id, obj), broadcast(obj) }.
function createPasurManager(host) {
  const tables = new Map();
  const BOT_NAMES = ["ربات آوا", "ربات سام", "ربات نیلو", "ربات کیان"];
  const newToken = () =>
    (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, "");
  const err = (id, message) => host.sendTo(id, { t: "pasur-error", message });

  function expire(now) {
    for (const [code, table] of tables) {
      const idle = now - table.updatedAt;
      const limit = table.engine.phase === "lobby" ? 30 * 60 * 1000 : 10 * 60 * 1000;
      const anyHuman = table.seats.some((s) => s && !s.bot && s.connected);
      if (idle > limit && !anyHuman) tables.delete(code);
    }
  }
  const list = () => [...tables.values()].map((table) => ({
    code: table.code,
    hostName: table.seats[table.hostSeat]?.name || "",
    phase: table.engine.phase,
    seated: table.seats.filter(Boolean).length,
    spectators: table.spectators.size,
    scores: [...table.engine.scores],
  }));
  const broadcastList = () => host.broadcast({ t: "pasur-list", tables: list() });

  function projection(table, mySeat) {
    return {
      ...pasurProjection(table.engine, mySeat),
      code: table.code,
      hostId: table.seats[table.hostSeat]?.id || null,
      hostSeat: table.hostSeat,
      seats: table.seats.map((seat, i) => seat && {
        id: seat.id, name: seat.name, bot: seat.bot, ready: seat.ready,
        connected: seat.connected, left: !!seat.left, team: i % 2,
      }),
      spectatorCount: table.spectators.size,
      spectatorNames: [...table.spectators.values()],
      seq: table.seq,
    };
  }
  function sendState(table) {
    table.seq += 1;
    table.updatedAt = Date.now();
    table.seats.forEach((seat, i) => {
      if (seat && !seat.bot && seat.connected)
        host.sendTo(seat.id, { t: "pasur-state", table: projection(table, i) });
    });
    for (const id of table.spectators.keys())
      host.sendTo(id, { t: "pasur-state", table: projection(table, -1) });
  }
  const seatIndexOf = (table, id) => table.seats.findIndex((s) => s && !s.bot && s.id === id);
  function tableOf(id) {
    for (const table of tables.values())
      if (seatIndexOf(table, id) >= 0 || table.spectators.has(id)) return table;
    return null;
  }
  function newSeat(id, name, bot) {
    return {
      id, name, bot, ready: bot, connected: true, left: false,
      botCover: false, token: bot ? "" : newToken(),
    };
  }
  function sendSeat(table, seatIdx) {
    const seat = table.seats[seatIdx];
    host.sendTo(seat.id, {
      t: "pasur-seat", code: table.code, seat: seatIdx, seatToken: seat.token,
    });
  }
  function scheduleBot(table) {
    if (table.botTimer || table.engine.phase !== "playing") return;
    const seatIdx = table.engine.turn;
    const seat = table.seats[seatIdx];
    if (!seat || !(seat.bot || seat.botCover || !seat.connected)) return;
    table.botTimer = setTimeout(() => {
      table.botTimer = null;
      if (!tables.has(table.code) || table.engine.phase !== "playing") return;
      if (table.engine.turn !== seatIdx) { scheduleBot(table); return; }
      const move = choosePasurBotMove(table.engine, seatIdx);
      if (move) applyPasurPlay(table.engine, seatIdx, move.card, move.capture);
      sendState(table);
      if (table.engine.phase !== "playing") broadcastList();
      scheduleBot(table);
    }, seat.bot || seat.left ? 650 : 8000); // reconnect grace before bot covers a dropped player
  }
  function closeIfEmpty(table) {
    const humans = table.seats.some((s) => s && !s.bot);
    if (!humans && table.spectators.size === 0) {
      if (table.botTimer) clearTimeout(table.botTimer);
      tables.delete(table.code);
      return true;
    }
    return false;
  }
  function transferHost(table) {
    const hostSeat = table.seats[table.hostSeat];
    if (hostSeat && !hostSeat.bot && !hostSeat.left && hostSeat.connected) return;
    const next = table.seats.findIndex(
      (s) => s && !s.bot && !s.left && s.connected);
    if (next >= 0) table.hostSeat = next;
  }

  function handle(id, name, msg, now = Date.now()) {
    expire(now);
    const action = msg.action;
    if (action === "list") {
      host.sendTo(id, { t: "pasur-list", tables: list() });
      return;
    }
    if (action === "create") {
      if (tableOf(id)) return err(id, "اول از میز قبلی خارج شوید.");
      if (tables.size >= 20) return err(id, "میزها پر هستند؛ کمی بعد دوباره تلاش کنید.");
      let code = "";
      do {
        code = Array.from({ length: 5 }, () =>
          PASUR_CODE_ALPHABET[Math.floor(Math.random() * PASUR_CODE_ALPHABET.length)]).join("");
      } while (tables.has(code));
      const table = {
        code, hostSeat: 0, seq: 0, botTimer: null, updatedAt: now,
        seats: [newSeat(id, name, false), null, null, null],
        spectators: new Map(), engine: createPasurMatch(),
      };
      tables.set(code, table);
      sendSeat(table, 0);
      sendState(table);
      broadcastList();
      return;
    }
    let code = typeof msg.code === "string" ? msg.code.trim().toUpperCase() : "";
    if (!code) code = tableOf(id)?.code || "";
    if (!/^[A-Z2-9]{5}$/.test(code)) return err(id, "کد میز درست نیست.");
    const table = tables.get(code);
    if (!table) return err(id, "چنین میزی پیدا نشد.");
    const mySeat = seatIndexOf(table, id);

    if (action === "join") {
      if (mySeat >= 0) { sendState(table); return; }
      const other = tableOf(id);
      if (other && other !== table) return err(id, "اول از میز قبلی خارج شوید.");
      if (table.engine.phase !== "lobby")
        return err(id, "بازی شروع شده است؛ می‌توانید تماشا کنید.");
      let seatIdx = Number.isInteger(msg.seat) ? msg.seat : -1;
      if (seatIdx < 0 || seatIdx > 3 || table.seats[seatIdx])
        seatIdx = table.seats.findIndex((s) => !s);
      if (seatIdx < 0) return err(id, "میز پر است؛ می‌توانید تماشا کنید.");
      table.spectators.delete(id);
      table.seats[seatIdx] = newSeat(id, name, false);
      sendSeat(table, seatIdx);
      sendState(table);
      broadcastList();
      return;
    }
    if (action === "spectate") {
      if (mySeat >= 0) { sendState(table); return; }
      const other = tableOf(id);
      if (other && other !== table) return err(id, "اول از میز قبلی خارج شوید.");
      table.spectators.set(id, name);
      sendState(table);
      broadcastList();
      return;
    }
    if (action === "reclaim") {
      const token = typeof msg.seatToken === "string" ? msg.seatToken : "";
      const seatIdx = table.seats.findIndex(
        (s) => s && !s.bot && s.token && s.token === token);
      if (seatIdx < 0) return err(id, "صندلی شما پیدا نشد.");
      const seat = table.seats[seatIdx];
      seat.id = id; seat.name = name; seat.connected = true;
      seat.left = false; seat.botCover = false;
      table.spectators.delete(id);
      sendSeat(table, seatIdx);
      sendState(table);
      broadcastList();
      return;
    }
    if (action === "leave") {
      if (table.spectators.delete(id)) {
        host.sendTo(id, { t: "pasur-left", code });
        if (!closeIfEmpty(table)) sendState(table);
        broadcastList();
        return;
      }
      if (mySeat < 0) return err(id, "در این میز نیستید.");
      const seat = table.seats[mySeat];
      host.sendTo(id, { t: "pasur-left", code });
      if (table.engine.phase === "lobby") {
        table.seats[mySeat] = null;
        transferHost(table);
        if (!closeIfEmpty(table)) sendState(table);
      } else {
        seat.left = true; seat.connected = false; seat.botCover = true;
        transferHost(table);
        sendState(table);
        scheduleBot(table);
      }
      broadcastList();
      return;
    }
    if (mySeat < 0) return err(id, "در این میز صندلی ندارید.");
    const isHost = mySeat === table.hostSeat;

    if (action === "ready") {
      table.seats[mySeat].ready = !!msg.ready;
      sendState(table);
      return;
    }
    if (action === "addBot" || action === "removeBot") {
      if (!isHost) return err(id, "فقط میزبان می‌تواند ربات اضافه یا حذف کند.");
      if (table.engine.phase !== "lobby") return err(id, "ربات فقط پیش از شروع بازی تغییر می‌کند.");
      if (action === "addBot") {
        const seatIdx = table.seats.findIndex((s) => !s);
        if (seatIdx < 0) return err(id, "میز پر است.");
        table.seats[seatIdx] = newSeat(
          `bot:${code}:${seatIdx}`, BOT_NAMES[seatIdx], true);
      } else {
        const seatIdx = Number.isInteger(msg.seat) ? msg.seat : -1;
        if (!table.seats[seatIdx]?.bot) return err(id, "در این صندلی رباتی نیست.");
        table.seats[seatIdx] = null;
      }
      sendState(table);
      broadcastList();
      return;
    }
    if (action === "start") {
      if (!isHost) return err(id, "فقط میزبان می‌تواند بازی را شروع کند.");
      if (table.engine.phase !== "lobby") return err(id, "بازی قبلاً شروع شده است.");
      if (table.seats.some((s) => !s)) return err(id, "هر چهار صندلی باید پر باشد.");
      if (table.seats.some((s) => !s.bot && !s.ready))
        return err(id, "همهٔ بازیکن‌ها باید آماده باشند.");
      startPasurHand(table.engine);
      sendState(table);
      broadcastList();
      scheduleBot(table);
      return;
    }
    if (action === "play") {
      const card = typeof msg.card === "string" ? msg.card : "";
      const capture = Array.isArray(msg.capture) ? msg.capture : null;
      if (!PASUR_CARD_RE.test(card) || !capture || capture.length > 12 ||
          !capture.every((c) => typeof c === "string" && PASUR_CARD_RE.test(c)))
        return err(id, "حرکت درست نیست.");
      const result = applyPasurPlay(table.engine, mySeat, card, capture);
      if (!result.ok)
        return err(id, result.error === "not-your-turn"
          ? "الان نوبت شما نیست." : "این حرکت مجاز نیست.");
      sendState(table);
      if (table.engine.phase !== "playing") broadcastList();
      scheduleBot(table);
      return;
    }
    if (action === "rematch") {
      if (!isHost) return err(id, "فقط میزبان می‌تواند دست یا بازی بعدی را شروع کند.");
      if (table.engine.phase === "handEnd") {
        startPasurHand(table.engine);
      } else if (table.engine.phase === "matchEnd") {
        table.engine = createPasurMatch();
        table.seats = table.seats.map((seat) => {
          if (!seat) return null;
          if (seat.bot) return seat;
          if (seat.left) return null;
          seat.ready = false;
          return seat;
        });
        transferHost(table);
      } else return err(id, "بازی هنوز تمام نشده است.");
      sendState(table);
      broadcastList();
      scheduleBot(table);
      return;
    }
    return err(id, "درخواست شناخته نشد.");
  }

  function disconnect(id) {
    const table = tableOf(id);
    if (!table) return;
    if (table.spectators.delete(id)) {
      if (!closeIfEmpty(table)) sendState(table);
      broadcastList();
      return;
    }
    const seatIdx = seatIndexOf(table, id);
    if (seatIdx < 0) return;
    const seat = table.seats[seatIdx];
    seat.connected = false;
    if (table.engine.phase !== "lobby") seat.botCover = true;
    transferHost(table);
    sendState(table);
    broadcastList();
    scheduleBot(table);
  }

  return { handle, disconnect, list, tables };
}
// === PASUR END ============================================================

export class OfficeRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.board = []; // strokes, memory only, capped at MAX_BOARD_STROKES
    this.note = ""; // notice-board text, memory only
    this.sync = {}; // channel -> last data, memory only
    this.turnCache = null; // {expiresAt, payload} | {expiresAt, error:true}
    this.pasur = createPasurManager({
      sendTo: (id, obj) => { const e = this.findById(id); if (e) this.send(e.ws, obj); },
      broadcast: (obj) => this.broadcast(obj),
    });
    this.turnGlobalWin = 0;
    this.turnGlobalCount = 0;
  }

  // Issue (or rotate) the short-lived token that unlocks GET /api/turn.
  // The raw token is returned once, to this socket only; the attachment
  // keeps just its hash and expiry. The token dies with the socket: the
  // endpoint only honours tokens of sockets still joined to this room.
  async issueTurnToken(state, now) {
    const token = newTurnToken();
    state.turnTokenHash = await sha256Hex(token);
    state.turnTokenExp = now + TURN_TOKEN_TTL_MS;
    state.lastTurnToken = now;
    return { turnToken: token, turnTokenExpiresAt: state.turnTokenExp };
  }

  // GET /api/turn — short-lived Cloudflare TURN credentials for joined
  // room members only: the caller must present the join token issued in
  // its welcome (Authorization: Bearer <token>). Anonymous visitors and
  // cross-site requests are rejected before any credential is minted.
  // Without TURN_KEY_ID + TURN_KEY_API_TOKEN secrets this is a clean
  // {configured:false} and clients stay STUN-only.
  async turnCredentials(request) {
    if (request.headers.get("sec-fetch-site") === "cross-site") {
      return Response.json({ ok: false, error: "cross-site" }, { status: 403 });
    }
    const now = Date.now();
    const auth = request.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) {
      return Response.json(
        { ok: false, error: "join the room first" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    const hash = await sha256Hex(token);
    const member = this.joinedSockets().find(
      (e) => e.state.turnTokenExp > now && timingSafeEqual(e.state.turnTokenHash || "", hash),
    );
    if (!member) {
      return Response.json(
        { ok: false, error: "join the room first" },
        { status: 401, headers: { "Cache-Control": "no-store" } },
      );
    }
    if (!this.rateOk(member.state, "turnWin", "turnCount", TURN_PER_10MIN, 10 * 60 * 1000, now)) {
      this.save(member.ws, member.state);
      return Response.json(
        { ok: false, error: "turn rate limited" },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }
    this.save(member.ws, member.state);
    if (now - this.turnGlobalWin >= 60 * 1000) {
      this.turnGlobalWin = now;
      this.turnGlobalCount = 0;
    }
    this.turnGlobalCount += 1;
    if (this.turnGlobalCount > TURN_GLOBAL_PER_MIN) {
      return Response.json(
        { ok: false, error: "turn rate limited" },
        { status: 429, headers: { "Cache-Control": "no-store" } },
      );
    }
    const keyId = this.env?.TURN_KEY_ID;
    const apiToken = this.env?.TURN_KEY_API_TOKEN;
    if (!keyId || !apiToken) {
      return Response.json(
        { configured: false },
        { headers: { "Cache-Control": "no-store" } },
      );
    }
    if (this.turnCache && this.turnCache.expiresAt > now) {
      if (this.turnCache.error) {
        return Response.json(
          { configured: true, error: "turn unavailable" },
          { status: 502, headers: { "Cache-Control": "no-store" } },
        );
      }
      return Response.json(this.turnCache.payload, {
        headers: { "Cache-Control": "no-store" },
      });
    }
    try {
      const res = await fetch(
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
      const data = res.ok ? await res.json().catch(() => null) : null;
      if (!data || !Array.isArray(data.iceServers) || !data.iceServers.length) {
        throw new Error("turn upstream");
      }
      const payload = {
        configured: true,
        iceServers: data.iceServers,
        ttl: TURN_TTL_SECONDS,
        expiresAt: now + TURN_TTL_SECONDS * 1000,
      };
      this.turnCache = { expiresAt: now + TURN_CACHE_MS, payload };
      return Response.json(payload, { headers: { "Cache-Control": "no-store" } });
    } catch {
      this.turnCache = { expiresAt: now + TURN_NEGATIVE_CACHE_MS, error: true };
      return Response.json(
        { configured: true, error: "turn unavailable" },
        { status: 502, headers: { "Cache-Control": "no-store" } },
      );
    }
  }

  // ---- Personal music library (upload / list / delete / play) ----------
  // Each profile owns a private library in KV (MUSIC_KV). Identity is an
  // unguessable profile token generated in the browser and kept there;
  // the server only ever sees and stores its SHA-256 hash, so a display
  // name alone can never list or delete someone else's tracks. Every
  // endpoint except signed playback also requires the in-room join token
  // (same check as /api/turn). Playback URLs are HMAC-signed and expire,
  // so the library is not enumerable; anyone holding a live signed URL
  // (shared through the room's music sync while a track plays) can hear
  // that one track until the signature expires.
  async musicMember(request) {
    if (request.headers.get("sec-fetch-site") === "cross-site") return { error: 403 };
    const now = Date.now();
    const auth = request.headers.get("authorization") || "";
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token)) return { error: 401 };
    const hash = await sha256Hex(token);
    const member = this.joinedSockets().find(
      (e) => e.state.turnTokenExp > now && timingSafeEqual(e.state.turnTokenHash || "", hash),
    );
    return member ? { member, now } : { error: 401 };
  }

  async musicProfileHash(request) {
    const profile = request.headers.get("x-profile-token") || "";
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(profile)) return null;
    return sha256Hex("nestwork-music-profile:" + profile);
  }

  async musicSecret() {
    if (this._musicSecret) return this._musicSecret;
    let secret = null;
    try { secret = await this.ctx.storage.get("music-signing-secret"); } catch (_) {}
    if (!secret) {
      secret = newTurnToken() + newTurnToken();
      try { await this.ctx.storage.put("music-signing-secret", secret); } catch (_) {}
    }
    this._musicSecret = secret;
    return secret;
  }

  async musicSign(profileHash, trackId, exp) {
    const secret = await this.musicSecret();
    const key = await crypto.subtle.importKey(
      "raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
    );
    const sig = await crypto.subtle.sign(
      "HMAC", key, encoder.encode(`${profileHash}.${trackId}.${exp}`),
    );
    return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  }

  musicJson(status, obj) {
    return Response.json(obj, { status, headers: { "Cache-Control": "no-store" } });
  }

  async musicApi(request, url) {
    const kv = this.env?.MUSIC_KV;
    const path = url.pathname;
    // Signed playback: no join token (an <audio> element cannot send one),
    // the HMAC signature + expiry is the credential.
    if (path.startsWith("/api/music/play/")) {
      if (request.method !== "GET" && request.method !== "HEAD") {
        return this.musicJson(405, { ok: false, error: "method not allowed" });
      }
      if (!kv) return this.musicJson(503, { ok: false, error: "music storage is not configured" });
      const trackId = path.slice("/api/music/play/".length);
      const profileHash = url.searchParams.get("p") || "";
      const exp = Number(url.searchParams.get("exp")) || 0;
      const sig = url.searchParams.get("sig") || "";
      if (!/^[a-f0-9]{32}$/.test(trackId) || !/^[a-f0-9]{64}$/.test(profileHash)
          || exp < Date.now() || !/^[a-f0-9]{64}$/.test(sig)) {
        return this.musicJson(403, { ok: false, error: "playback link expired" });
      }
      const expected = await this.musicSign(profileHash, trackId, exp);
      if (!timingSafeEqual(expected, sig)) {
        return this.musicJson(403, { ok: false, error: "playback link expired" });
      }
      const { value, metadata } = await kv.getWithMetadata(
        `music:${profileHash}:${trackId}`, { type: "arrayBuffer" },
      );
      if (!value) return this.musicJson(404, { ok: false, error: "track not found" });
      const total = value.byteLength;
      const type = metadata?.type || "audio/mpeg";
      const range = request.headers.get("range") || "";
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      if (m && (m[1] !== "" || m[2] !== "")) {
        let start = m[1] === "" ? Math.max(0, total - Number(m[2])) : Number(m[1]);
        let end = m[1] === "" || m[2] === "" ? total - 1 : Math.min(Number(m[2]), total - 1);
        if (start > end || start >= total) {
          return new Response(null, {
            status: 416, headers: { "Content-Range": `bytes */${total}` },
          });
        }
        return new Response(request.method === "HEAD" ? null : value.slice(start, end + 1), {
          status: 206,
          headers: {
            "Content-Type": type, "Accept-Ranges": "bytes",
            "Content-Range": `bytes ${start}-${end}/${total}`,
            "Content-Length": String(end - start + 1),
            "Cache-Control": "private, max-age=3600",
          },
        });
      }
      return new Response(request.method === "HEAD" ? null : value, {
        headers: {
          "Content-Type": type, "Accept-Ranges": "bytes",
          "Content-Length": String(total),
          "Cache-Control": "private, max-age=3600",
        },
      });
    }

    const auth = await this.musicMember(request);
    if (auth.error) {
      return this.musicJson(auth.error, {
        ok: false, error: auth.error === 403 ? "cross-site" : "join the room first",
      });
    }
    if (!kv) return this.musicJson(503, { ok: false, error: "music storage is not configured" });
    const profileHash = await this.musicProfileHash(request);
    if (!profileHash) return this.musicJson(400, { ok: false, error: "missing profile token" });
    const prefix = `music:${profileHash}:`;
    const { member, now } = auth;

    if (path === "/api/music/list" && request.method === "GET") {
      const listed = await kv.list({ prefix, limit: 100 });
      const tracks = listed.keys.map((k) => ({
        id: k.name.slice(prefix.length),
        title: k.metadata?.title || "Untitled track",
        size: k.metadata?.size || 0,
        type: k.metadata?.type || "",
        duration: k.metadata?.duration || 0,
        createdAt: k.metadata?.createdAt || 0,
      })).sort((a, b) => b.createdAt - a.createdAt);
      return this.musicJson(200, { ok: true, tracks });
    }

    if (path === "/api/music/upload" && request.method === "POST") {
      if (!this.rateOk(member.state, "musicUpWin", "musicUpCount", 10, 10 * 60 * 1000, now)) {
        this.save(member.ws, member.state);
        return this.musicJson(429, { ok: false, error: "too many uploads; wait a few minutes" });
      }
      this.save(member.ws, member.state);
      const type = (request.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      const AUDIO_TYPES = new Set([
        "audio/mpeg", "audio/mp3", "audio/mp4", "audio/x-m4a", "audio/m4a",
        "audio/ogg", "audio/wav", "audio/x-wav", "audio/wave", "audio/webm",
      ]);
      if (!AUDIO_TYPES.has(type)) {
        return this.musicJson(415, {
          ok: false, error: "only audio files are allowed (mp3, m4a, ogg, wav, webm)",
        });
      }
      const declared = Number(request.headers.get("content-length")) || 0;
      if (declared > MUSIC_MAX_BYTES) {
        return this.musicJson(413, { ok: false, error: "file is larger than 15 MB" });
      }
      const listed = await kv.list({ prefix, limit: 100 });
      const used = listed.keys.reduce((sum, k) => sum + (k.metadata?.size || 0), 0);
      if (listed.keys.length >= MUSIC_MAX_TRACKS) {
        return this.musicJson(409, {
          ok: false, error: `your library is full (${MUSIC_MAX_TRACKS} tracks); delete one first`,
        });
      }
      const body = await request.arrayBuffer();
      if (!body.byteLength) return this.musicJson(400, { ok: false, error: "empty file" });
      if (body.byteLength > MUSIC_MAX_BYTES) {
        return this.musicJson(413, { ok: false, error: "file is larger than 15 MB" });
      }
      if (used + body.byteLength > MUSIC_QUOTA_BYTES) {
        return this.musicJson(409, {
          ok: false, error: "your library quota (60 MB) is full; delete a track first",
        });
      }
      const title = cleanLabel(url.searchParams.get("title") || "", 80) || "Untitled track";
      const duration = clamp(Math.round(Number(url.searchParams.get("duration")) || 0), 0, 6 * 3600);
      const trackId = [...crypto.getRandomValues(new Uint8Array(16))]
        .map((b) => b.toString(16).padStart(2, "0")).join("");
      const metadata = { title, size: body.byteLength, type, duration, createdAt: now };
      await kv.put(prefix + trackId, body, { metadata });
      return this.musicJson(200, { ok: true, track: { id: trackId, ...metadata } });
    }

    if (path === "/api/music/play-token" && request.method === "POST") {
      const data = await request.json().catch(() => null);
      const trackId = String(data?.trackId || "");
      if (!/^[a-f0-9]{32}$/.test(trackId)) {
        return this.musicJson(400, { ok: false, error: "invalid track" });
      }
      // Only the owner can mint a playback link for their own track.
      const { value, metadata } = await kv.getWithMetadata(prefix + trackId, { type: "arrayBuffer" });
      if (!value) return this.musicJson(404, { ok: false, error: "track not found in your library" });
      const exp = now + MUSIC_PLAY_TTL_MS;
      const sig = await this.musicSign(profileHash, trackId, exp);
      return this.musicJson(200, {
        ok: true,
        url: `/api/music/play/${trackId}?p=${profileHash}&exp=${exp}&sig=${sig}`,
        title: metadata?.title || "Untitled track",
        duration: metadata?.duration || 0,
        expiresAt: exp,
      });
    }

    if (path.startsWith("/api/music/track/") && request.method === "DELETE") {
      const trackId = path.slice("/api/music/track/".length);
      if (!/^[a-f0-9]{32}$/.test(trackId)) {
        return this.musicJson(400, { ok: false, error: "invalid track" });
      }
      // The key is scoped to the caller's profile hash: deleting someone
      // else's track is impossible, it simply is not under this prefix.
      await kv.delete(prefix + trackId);
      return this.musicJson(200, { ok: true });
    }

    return this.musicJson(404, { ok: false, error: "not found" });
  }


  // ---- Map editor (/edit-map) ------------------------------------------
  // Password is checked server-side (only its SHA-256 is kept here);
  // the session is an HMAC-signed HttpOnly cookie. Draft + published
  // maps live in DO storage; GET /api/map serves the published map to
  // every player, who feeds it to the Blood core via office_set_objects.
  async mapSecret() {
    if (this._mapSecret) return this._mapSecret;
    let secret = null;
    try { secret = await this.ctx.storage.get("map-editor-secret"); } catch (_) {}
    if (!secret) {
      secret = newTurnToken() + newTurnToken();
      try { await this.ctx.storage.put("map-editor-secret", secret); } catch (_) {}
    }
    this._mapSecret = secret;
    return secret;
  }
  async mapSessionOk(request) {
    const cookie = request.headers.get("cookie") || "";
    const m = cookie.match(/(?:^|;\s*)nestwork_map_session=([A-Za-z0-9._-]+)/);
    const auth = request.headers.get("authorization") || "";
    const token = m ? m[1] : (auth.startsWith("Bearer ") ? auth.slice(7) : "");
    const dot = token.lastIndexOf(".");
    if (dot < 1) return false;
    const exp = Number(token.slice(0, dot));
    if (!exp || exp < Date.now()) return false;
    const sig = await sha256Hex((await this.mapSecret()) + ":" + exp);
    return timingSafeEqual(sig, token.slice(dot + 1));
  }
  cleanMapObjects(raw) {
    if (!Array.isArray(raw) || raw.length > 900) return null;
    const out = [];
    for (const o of raw) {
      if (!o || typeof o !== "object") return null;
      const type = Math.round(Number(o.type)), x = Number(o.x), y = Number(o.y);
      const w = Number(o.w), h = Number(o.h);
      if (![type, x, y, w, h].every(Number.isFinite)) return null;
      if (type < 0 || type > 34 || w <= 0 || h <= 0 || w > 64 || h > 50) return null;
      out.push({
        type, x: clamp(x, -2, 64), y: clamp(y, -2, 50), w, h,
        solid: o.solid ? 1 : 0,
        interact: clamp(Math.round(Number(o.interact) || 0), 0, 13),
        ...(typeof o.color === "string" && /^#[0-9a-fA-F]{6}$/.test(o.color) ? { color: o.color } : {}),
        ...(o.flip ? { flip: 1 } : {}),
      });
    }
    return out;
  }
  async mapApi(request, url) {
    const json = (status, obj, extra = {}) => Response.json(obj, {
      status, headers: { "Cache-Control": "no-store", ...extra },
    });
    const path = url.pathname;
    if (path === "/api/map" && request.method === "GET") {
      let published = null;
      try { published = await this.ctx.storage.get("map-published"); } catch (_) {}
      return json(200, { ok: true, objects: published?.objects || null, publishedAt: published?.at || null });
    }
    if (path === "/api/edit-map/login" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const hash = await sha256Hex(String(body?.password || ""));
      if (!timingSafeEqual(hash, "41e5653fc7aeb894026d6bb7b2db7f65902b454945fa8fd65a6327047b5277fb")) {
        return json(401, { ok: false, error: "wrong password" });
      }
      const exp = Date.now() + 12 * 60 * 60 * 1000;
      const sig = await sha256Hex((await this.mapSecret()) + ":" + exp);
      return json(200, { ok: true }, {
        "Set-Cookie": `nestwork_map_session=${exp}.${sig}; HttpOnly; SameSite=Lax; Path=/; Max-Age=43200`,
      });
    }
    if (!(await this.mapSessionOk(request))) return json(401, { ok: false, error: "login required" });
    if (path === "/api/edit-map/logout" && request.method === "POST") {
      return json(200, { ok: true }, { "Set-Cookie": "nestwork_map_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0" });
    }
    if (path === "/api/edit-map/state" && request.method === "GET") {
      let draft = null, published = null;
      try {
        draft = await this.ctx.storage.get("map-draft");
        published = await this.ctx.storage.get("map-published");
      } catch (_) {}
      return json(200, { ok: true, draft: draft || null, published: published || null });
    }
    if ((path === "/api/edit-map/draft" || path === "/api/edit-map/publish") && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const objects = this.cleanMapObjects(body?.objects);
      if (!objects) return json(400, { ok: false, error: "invalid map objects" });
      const record = { objects, at: Date.now() };
      try {
        await this.ctx.storage.put(path.endsWith("publish") ? "map-published" : "map-draft", record);
        if (path.endsWith("publish")) await this.ctx.storage.put("map-draft", record);
      } catch (_) { return json(503, { ok: false, error: "storage unavailable" }); }
      return json(200, { ok: true, count: objects.length, at: record.at });
    }
    if (path === "/api/edit-map/revert" && request.method === "POST") {
      try {
        await this.ctx.storage.delete("map-published");
        await this.ctx.storage.delete("map-draft");
      } catch (_) {}
      return json(200, { ok: true });
    }
    return json(404, { ok: false, error: "not found" });
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === "/api/map" || url.pathname.startsWith("/api/edit-map/")) {
      return this.mapApi(request, url);
    }
    if (url.pathname.startsWith("/api/music/")) {
      return this.musicApi(request, url);
    }
    if (url.pathname === "/api/turn") {
      if (request.method !== "GET") {
        return Response.json({ ok: false, error: "method not allowed" }, { status: 405 });
      }
      return this.turnCredentials(request);
    }
    const room = roomCodeOf(request);
    if (room === null) {
      return Response.json({ ok: false, error: "invalid room" }, { status: 400 });
    }
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return Response.json({ ok: true, service: "hamneshin-room", room });
    }
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({
      joined: false,
      left: false,
      room,
      id: "",
      name: "",
      avatar: 0,
      look: cleanLook(null, 0),
      title: "",
      x: SPAWN.x,
      y: SPAWN.y,
      dir: SPAWN.dir,
      status: 0,
      statusText: "",
      sitting: false,
      emote: 0,
      abuse: 0,
      lastBad: 0,
      lastChat: 0,
      lastDm: 0,
      lastNote: 0,
      lastReact: 0,
      lastKnock: 0,
      lastEmote: 0,
        lastFeed: 0,
      lastFeed: 0,
      lastSit: 0,
      lastLook: 0,
      lastStatus: 0,
      lastVoice: 0,
      moveWin: 0, moveCount: 0,
      sigWin: 0, sigCount: 0,
      boardWin: 0, boardCount: 0,
      syncWin: 0, syncCount: 0,
      pingWin: 0, pingCount: 0,
      globalWin: 0, globalCount: 0,
      turnTokenHash: "", turnTokenExp: 0, lastTurnToken: 0,
      turnWin: 0, turnCount: 0,
      musicUpWin: 0, musicUpCount: 0,
      pasurWin: 0, pasurCount: 0,
    });
    return new Response(null, { status: 101, webSocket: client });
  }

  // --- helpers -----------------------------------------------------------

  stateOf(ws) {
    try {
      return ws.deserializeAttachment() || null;
    } catch {
      return null;
    }
  }

  save(ws, state) {
    try {
      ws.serializeAttachment(state);
    } catch {
      /* attachment too large / socket gone: state still used for this msg */
    }
  }

  send(ws, obj) {
    try {
      if (ws.readyState === 1) ws.send(JSON.stringify(obj));
    } catch {
      /* socket already gone; close handler will clean up */
    }
  }

  joinedSockets() {
    const out = [];
    for (const ws of this.ctx.getWebSockets()) {
      const state = this.stateOf(ws);
      if (state && state.joined && !state.left) out.push({ ws, state });
    }
    return out;
  }

  broadcast(obj, exceptWs = null) {
    for (const { ws } of this.joinedSockets()) {
      if (ws !== exceptWs) this.send(ws, obj);
    }
  }

  findById(id) {
    if (typeof id !== "string" || !id) return null;
    for (const entry of this.joinedSockets()) {
      if (entry.state.id === id) return entry;
    }
    return null;
  }

  newId() {
    const taken = new Set(this.joinedSockets().map((e) => e.state.id));
    for (let attempt = 0; attempt < 50; attempt++) {
      const bytes = crypto.getRandomValues(new Uint8Array(6));
      let id = "";
      for (const b of bytes) id += b.toString(36).padStart(2, "0");
      id = id.slice(0, 8);
      if (!taken.has(id)) return id;
    }
    return crypto.randomUUID().replace(/-/g, "").slice(0, 12);
  }

  newMid() {
    const bytes = crypto.getRandomValues(new Uint8Array(6));
    let s = "";
    for (const b of bytes) s += b.toString(36).padStart(2, "0");
    return "m" + Date.now().toString(36) + s.slice(0, 8);
  }

  error(ws, msg) {
    this.send(ws, { t: "error", msg });
  }

  // Fixed-window rate counter stored in the attachment.
  rateOk(state, winKey, countKey, limit, windowMs, now) {
    if (now - state[winKey] >= windowMs) {
      state[winKey] = now;
      state[countKey] = 0;
    }
    state[countKey] += 1;
    return state[countKey] <= limit;
  }

  // Count a bad message (invalid/oversize/unknown/flood). Counter decays
  // 1 per 5s of good behaviour so rare client glitches never add up;
  // a fast flooder still hits ABUSE_LIMIT and is disconnected.
  // Returns true when the socket was closed and handling must stop.
  noteBad(ws, state, now, errMsg = null) {
    if (state.lastBad) {
      const decay = Math.floor((now - state.lastBad) / 5000);
      if (decay > 0) state.abuse = Math.max(0, (state.abuse | 0) - decay);
    }
    state.abuse = (state.abuse | 0) + 1;
    state.lastBad = now;
    this.save(ws, state);
    if (errMsg) this.error(ws, errMsg);
    if (state.abuse >= ABUSE_LIMIT) {
      try {
        ws.close(1008, "abuse limit");
      } catch {
        /* already gone */
      }
      this.cleanup(ws);
      return true;
    }
    return false;
  }

  nearSet(raw, selfId) {
    const near = new Set(
      (Array.isArray(raw) ? raw : [])
        .filter((id) => typeof id === "string" && id.length <= 32)
        .slice(0, MAX_USERS),
    );
    if (selfId) near.add(selfId);
    return near;
  }

  // --- hibernation handlers ----------------------------------------------

  async webSocketMessage(ws, message) {
    const state = this.stateOf(ws);
    if (!state || state.left) return;
    const now = Date.now();
    if (typeof message !== "string") {
      this.noteBad(ws, state, now, "binary not supported");
      return;
    }
    if (byteLen(message) > MAX_MESSAGE_BYTES) {
      this.noteBad(ws, state, now, "message too large");
      return;
    }
    let msg;
    try {
      msg = JSON.parse(message);
    } catch {
      this.noteBad(ws, state, now, "invalid json");
      return;
    }
    if (!msg || typeof msg !== "object" || Array.isArray(msg) || typeof msg.t !== "string") {
      this.noteBad(ws, state, now, "invalid message");
      return;
    }
    // Hard flood ceiling across all types (per-type limits below just drop).
    if (!this.rateOk(state, "globalWin", "globalCount", GLOBAL_PER_SECOND, 1000, now)) {
      this.noteBad(ws, state, now);
      return;
    }

    if (msg.t === "ping") {
      if (!this.rateOk(state, "pingWin", "pingCount", PING_PER_SECOND, 1000, now)) {
        this.noteBad(ws, state, now);
        return;
      }
      this.save(ws, state);
      this.send(ws, { t: "pong", ts: Number.isFinite(msg.ts) ? msg.ts : now });
      return;
    }

    if (msg.t === "join") {
      await this.handleJoin(ws, state, msg, now);
      return;
    }

    if (!state.joined) {
      this.noteBad(ws, state, now, "not joined");
      return;
    }

    switch (msg.t) {
      case "move": {
        if (!this.rateOk(state, "moveWin", "moveCount", MOVE_PER_SECOND, 1000, now)) {
          this.save(ws, state);
          return; // excess moves are dropped
        }
        const x = Number(msg.x);
        const y = Number(msg.y);
        if (!Number.isFinite(x) || !Number.isFinite(y)) {
          this.noteBad(ws, state, now);
          return;
        }
        state.x = clamp(x, 0, MAP_W);
        state.y = clamp(y, 0, MAP_H);
        state.dir = cleanDir(msg.dir, state.dir);
        this.save(ws, state);
        this.broadcast(
          { t: "move", id: state.id, x: state.x, y: state.y, dir: state.dir, moving: !!msg.moving },
          ws,
        );
        return;
      }

      case "chat": {
        if (now - state.lastChat < CHAT_INTERVAL_MS) return; // dropped
        const text = cleanText(msg.text, MAX_CHAT);
        if (!text) {
          this.noteBad(ws, state, now);
          return;
        }
        state.lastChat = now;
        this.save(ws, state);
        const scope = msg.scope === "near" ? "near" : "all";
        const out = {
          t: "chat",
          mid: cleanMid(msg.mid) || this.newMid(),
          replyTo: cleanMid(msg.replyTo),
          from: state.id,
          name: state.name,
          scope,
          text,
          ts: now,
        };
        if (scope === "all") {
          this.broadcast(out);
        } else {
          const near = this.nearSet(msg.near, state.id);
          for (const entry of this.joinedSockets()) {
            if (near.has(entry.state.id)) this.send(entry.ws, out);
          }
        }
        return;
      }

      case "chat-react": {
        if (now - state.lastReact < REACT_INTERVAL_MS) return;
        const mid = cleanMid(msg.mid);
        const emoji = cleanText(msg.emoji, 32);
        if (!mid || !emoji) {
          this.noteBad(ws, state, now, "invalid chat-react");
          return;
        }
        state.lastReact = now;
        this.save(ws, state);
        this.broadcast(
          { t: "chat-react", mid, emoji, from: state.id, name: state.name, ts: now },
          ws,
        );
        return;
      }

      case "dm": {
        if (now - state.lastDm < DM_INTERVAL_MS) return;
        const text = cleanText(msg.text, MAX_CHAT);
        if (!text) {
          this.noteBad(ws, state, now);
          return;
        }
        const target = this.findById(msg.to);
        if (!target) {
          this.error(ws, "user not found");
          return;
        }
        state.lastDm = now;
        this.save(ws, state);
        this.send(target.ws, {
          t: "dm",
          mid: cleanMid(msg.mid) || this.newMid(),
          replyTo: cleanMid(msg.replyTo),
          from: state.id,
          name: state.name,
          text,
          ts: now,
        });
        return;
      }

      case "status": {
        if (now - state.lastStatus < STATUS_INTERVAL_MS) return;
        state.lastStatus = now;
        state.status = cleanStatus(msg.status);
        if (msg.statusText !== undefined) state.statusText = cleanLabel(msg.statusText, 48);
        this.save(ws, state);
        this.broadcast(
          { t: "status", id: state.id, status: state.status, statusText: state.statusText },
          ws,
        );
        return;
      }

      case "react": {
        if (now - state.lastReact < REACT_INTERVAL_MS) return;
        const emoji = cleanText(msg.emoji, 32);
        if (!emoji) {
          this.noteBad(ws, state, now);
          return;
        }
        state.lastReact = now;
        this.save(ws, state);
        this.broadcast({ t: "react", id: state.id, emoji }, ws);
        return;
      }

      case "knock": {
        if (now - state.lastKnock < KNOCK_INTERVAL_MS) return;
        const target = this.findById(msg.to);
        if (!target || target.ws === ws) {
          this.error(ws, "user not found");
          return;
        }
        state.lastKnock = now;
        this.save(ws, state);
        this.send(target.ws, { t: "knock", from: state.id, name: state.name, ts: now });
        return;
      }

      case "emote": {
        if (now - state.lastEmote < EMOTE_INTERVAL_MS) return;
        const kind = cleanInt(msg.kind, -1, 3, -1);
        if (kind < 0 || Number(msg.kind) !== kind) {
          this.noteBad(ws, state, now, "invalid emote");
          return;
        }
        state.lastEmote = now;
        state.emote = kind;
        this.save(ws, state);
        this.broadcast({ t: "emote", id: state.id, kind, ts: now }, ws);
        return;
      }

      case "feed": {
        // Feed the terrace koi: broadcast pellet point so every
        // client gathers the fish at the same spot. Pond rect is
        // x32..39 y36..40; accept a small margin, reject the rest.
        if (now - state.lastFeed < FEED_INTERVAL_MS) return;
        const fx = Number(msg.x), fy = Number(msg.y);
        if (!Number.isFinite(fx) || !Number.isFinite(fy) ||
            fx < 31.5 || fx > 39.5 || fy < 35.5 || fy > 40.5) {
          this.noteBad(ws, state, now, "invalid feed");
          return;
        }
        state.lastFeed = now;
        this.save(ws, state);
        this.broadcast({ t: "feed", id: state.id, x: fx, y: fy, ts: now }, ws);
        return;
      }

      case "sit": {
        if (now - state.lastSit < SIT_INTERVAL_MS) return;
        state.lastSit = now;
        state.sitting = !!msg.on;
        this.save(ws, state);
        this.broadcast({ t: "sit", id: state.id, on: state.sitting }, ws);
        return;
      }

      case "look": {
        if (now - state.lastLook < LOOK_INTERVAL_MS) return;
        if (msg.look !== undefined &&
            !(Array.isArray(msg.look) || (msg.look && typeof msg.look === "object"))) {
          this.noteBad(ws, state, now, "invalid look");
          return;
        }
        state.lastLook = now;
        if (msg.look !== undefined) state.look = cleanLook(msg.look, state.avatar);
        if (msg.title !== undefined) state.title = cleanLabel(msg.title, MAX_TITLE);
        this.save(ws, state);
        this.broadcast(
          { t: "look", id: state.id, look: state.look, title: state.title },
          ws,
        );
        return;
      }

      case "sync": {
        if (!SYNC_CHANNELS.has(msg.channel) || !("data" in msg)) {
          this.noteBad(ws, state, now, "invalid sync channel");
          return;
        }
        if (!this.rateOk(state, "syncWin", "syncCount", SYNC_PER_SECOND, 1000, now)) {
          this.save(ws, state);
          return; // excess sync dropped; client throttles to 4/s
        }
        let size = 0;
        try {
          size = byteLen(JSON.stringify(msg.data ?? null));
        } catch {
          this.noteBad(ws, state, now, "invalid sync data");
          return;
        }
        if (size > MAX_SYNC_BYTES) {
          this.noteBad(ws, state, now, "sync data too large");
          return;
        }
        this.save(ws, state);
        this.sync[msg.channel] = msg.data ?? null;
        this.broadcast(
          { t: "sync", channel: msg.channel, data: this.sync[msg.channel], from: state.id, name: state.name, ts: now },
          ws,
        );
        return;
      }

      case "voice": {
        if (now - state.lastVoice < VOICE_INTERVAL_MS) {
          this.error(ws, "voice rate limited");
          return;
        }
        const data = msg.data;
        if (typeof data !== "string" || !data || data.length > MAX_VOICE_CHARS ||
            !/^[A-Za-z0-9+/=_-]+$/.test(data)) {
          this.noteBad(ws, state, now, "invalid voice data");
          return;
        }
        state.lastVoice = now;
        this.save(ws, state);
        const scope = msg.scope === "near" ? "near" : "all";
        const out = {
          t: "voice",
          from: state.id,
          name: state.name,
          scope,
          data,
          mime: cleanLabel(msg.mime, 64) || "audio/webm",
          dur: clamp(Number(msg.dur) || 0, 0, 20),
          ts: now,
        };
        if (scope === "all") {
          this.broadcast(out, ws);
        } else {
          const near = this.nearSet(msg.near, null);
          near.delete(state.id);
          for (const entry of this.joinedSockets()) {
            if (near.has(entry.state.id)) this.send(entry.ws, out);
          }
        }
        return;
      }

      case "signal": {
        if (!this.rateOk(state, "sigWin", "sigCount", SIGNAL_PER_10S, 10000, now)) {
          this.save(ws, state);
          // Candidates may drop silently, but a lost offer/answer/bye kills
          // the peer with no trace: tell the sender so it can retry/recover.
          if (msg.data && (msg.data.description || msg.data.bye)) {
            this.error(ws, "signal rate limited");
          }
          return;
        }
        this.save(ws, state);
        const target = this.findById(msg.to);
        if (!target) return; // peer already left; drop silently (RTC teardown race)
        let size = 0;
        try {
          size = byteLen(JSON.stringify(msg.data ?? null));
        } catch {
          this.noteBad(ws, state, now);
          return;
        }
        if (size > MAX_SIGNAL_BYTES) {
          this.noteBad(ws, state, now, "signal too large");
          return;
        }
        this.send(target.ws, { t: "signal", from: state.id, data: msg.data ?? null });
        return;
      }

      case "board": {
        if (!this.rateOk(state, "boardWin", "boardCount", BOARD_PER_SECOND, 1000, now)) {
          this.save(ws, state);
          return;
        }
        this.save(ws, state);
        const stroke = msg.stroke;
        if (!stroke || typeof stroke !== "object" || Array.isArray(stroke)) {
          this.noteBad(ws, state, now);
          return;
        }
        let size = 0;
        try {
          size = byteLen(JSON.stringify(stroke));
        } catch {
          this.noteBad(ws, state, now);
          return;
        }
        if (size > MAX_STROKE_BYTES) {
          this.noteBad(ws, state, now, "stroke too large");
          return;
        }
        if (stroke.clear) {
          this.board = [];
          this.broadcast({ t: "board", stroke: { clear: 1 } }, ws);
          return;
        }
        this.board.push(stroke);
        if (this.board.length > MAX_BOARD_STROKES) {
          this.board.splice(0, this.board.length - MAX_BOARD_STROKES);
        }
        this.broadcast({ t: "board", stroke }, ws);
        return;
      }

      case "note": {
        if (now - state.lastNote < NOTE_INTERVAL_MS) return;
        const text = cleanText(msg.text, MAX_NOTE);
        state.lastNote = now;
        this.save(ws, state);
        this.note = text;
        this.broadcast({ t: "note", text, from: state.id, name: state.name }, ws);
        return;
      }

      case "turn-token": {
        // Rotate the /api/turn join token (e.g. it expired mid-session).
        if (now - (state.lastTurnToken || 0) < TURN_TOKEN_INTERVAL_MS) return;
        const issued = await this.issueTurnToken(state, now);
        this.save(ws, state);
        this.send(ws, { t: "turn-token", ...issued });
        return;
      }

      case "pasur": {
        if (!this.rateOk(state, "pasurWin", "pasurCount", 40, 10000, now)) {
          this.save(ws, state);
          return;
        }
        this.save(ws, state);
        this.pasur.handle(state.id, state.name, msg, now);
        return;
      }

      default:
        this.noteBad(ws, state, now, "unknown message type");
    }
  }

  async handleJoin(ws, state, msg, now) {
    if (state.joined) {
      this.noteBad(ws, state, now, "already joined");
      return;
    }
    const name = cleanName(msg.name);
    if (!name) {
      this.noteBad(ws, state, now, "invalid name");
      return;
    }
    const peers = this.joinedSockets();
    if (peers.length >= MAX_USERS) {
      this.error(ws, "room full");
      try {
        ws.close(1013, "room full");
      } catch {
        /* ignore */
      }
      return;
    }
    state.joined = true;
    state.left = false;
    state.id = this.newId();
    state.name = name;
    state.avatar = cleanAvatar(msg.avatar);
    state.look = cleanLook(msg.look, state.avatar);
    state.title = cleanLabel(msg.title, MAX_TITLE);
    state.x = SPAWN.x;
    state.y = SPAWN.y;
    state.dir = SPAWN.dir;
    state.status = 0;
    state.statusText = "";
    state.sitting = false;
    state.emote = 0;
    const issued = await this.issueTurnToken(state, now);
    this.save(ws, state);
    this.send(ws, {
      t: "welcome",
      ...issued,
      id: state.id,
      room: state.room || "main",
      me: peerOf(state),
      peers: peers.map((e) => peerOf(e.state)),
      board: this.board,
      note: this.note,
      sync: { ...this.sync },
      locks: this.sync.locks ?? {},
      map: { w: MAP_W, h: MAP_H },
    });
    this.broadcast({ t: "join", peer: peerOf(state) }, ws);
    this.send(ws, { t: "pasur-list", tables: this.pasur.list() });
  }

  cleanup(ws) {
    const state = this.stateOf(ws);
    if (!state || !state.joined || state.left) return;
    state.left = true;
    state.joined = false;
    this.save(ws, state);
    if (state.id) this.pasur.disconnect(state.id);
    this.broadcast({ t: "leave", id: state.id }, ws);
  }

  async webSocketClose(ws, code, reason, wasClean) {
    this.cleanup(ws);
    try {
      ws.close(code, reason);
    } catch {
      /* already closed */
    }
  }

  async webSocketError(ws, error) {
    this.cleanup(ws);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/" || url.pathname === "/health") {
      return Response.json({ ok: true, service: "hamneshin-room" });
    }
    if (url.pathname === "/ws" || url.pathname === "/api/turn") {
      const room = roomCodeOf(request);
      if (room === null) {
        return Response.json({ ok: false, error: "invalid room" }, { status: 400 });
      }
      if (!env || !env.ROOM) {
        return new Response("room binding missing", { status: 503 });
      }
      return env.ROOM.get(env.ROOM.idFromName(room)).fetch(request);
    }
    return new Response("not found", { status: 404 });
  },
};
