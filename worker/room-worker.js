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

// === HOKM BEGIN ===========================================================
// Authoritative Hokm (حکم) tables. The full state (deck + every hand)
// lives only here on the server; each client receives an individualized
// projection containing only its own hand. web/modules/hokm.js is the
// client/test mirror of these rules — keep the two in sync.
// Rules (common Iranian version): 4 players, teams are seats 0+2 vs 1+3,
// 52 cards ranked A K Q J 10..2 (ids are rank 2..14 + suit s/h/d/c, so
// "14s" is the ace of spades). The first hakem is found by dealing face up
// until someone receives an ace. Only the hakem is dealt 5 cards and names
// the trump suit (hokm) from those five; then the deal completes to 13
// cards each. The hakem leads the first trick; play passes seat by seat,
// everyone must follow the led suit if able, otherwise any card may be
// played (trumping is optional). The highest trump wins the trick, else
// the highest card of the led suit; the trick winner leads next. The hand
// ends as soon as a team has 7 tricks. Scoring: hand 1 point, kot (7-0 by
// the hakem's team) 2 points, hakem-kot (7-0 against the hakem's team) 3
// points. First team to 7 points wins the match. The hakem stays while
// their team keeps winning hands; on a loss the hakem passes to the next
// seat. Leaving/disconnecting mid-game hands the seat to a bot until the
// owner reclaims it with the private seatToken; rematch after a hand
// starts the next hand, after a match it resets scores to the lobby.
const HOKM_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const HOKM_CARD_RE = /^(1[0-4]|[2-9])[shdc]$/;
const HOKM_SUITS = ["s", "h", "d", "c"];
const hokmRank = (card) => parseInt(card, 10);
const hokmSuit = (card) => card[card.length - 1];
const hokmTeam = (seat) => seat % 2;

function hokmDeck(rng) {
  const deck = [];
  for (const suit of HOKM_SUITS)
    for (let rank = 2; rank <= 14; rank++) deck.push(rank + suit);
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

function createHokmMatch() {
  return {
    phase: "lobby", scores: [0, 0], handNumber: 0, hakem: -1, dealer: -1,
    trump: null, turn: 0, leader: 0, deck: [], hands: [[], [], [], []],
    trick: [], tricksWon: [0, 0], lastTrick: null, lastHand: null,
    winnerTeam: -1, hakemDraw: [], nextHakem: -1,
  };
}

function sortHokmHand(hand) {
  const order = { s: 0, h: 1, d: 2, c: 3 };
  return hand.sort((a, b) =>
    order[hokmSuit(a)] - order[hokmSuit(b)] || hokmRank(b) - hokmRank(a));
}

function startHokmHand(state, rng = Math.random) {
  if (state.hakem < 0) {
    // First hakem: deal face up seat by seat until someone gets an ace.
    const drawDeck = hokmDeck(rng);
    state.hakemDraw = [];
    for (let i = 0; ; i++) {
      const seat = i % 4;
      const card = drawDeck.pop();
      state.hakemDraw.push({ seat, card });
      if (hokmRank(card) === 14) { state.hakem = seat; break; }
    }
  } else if (state.nextHakem >= 0) {
    state.hakem = state.nextHakem;
  }
  state.nextHakem = -1;
  state.dealer = (state.hakem + 3) % 4;
  state.deck = hokmDeck(rng);
  state.hands = [[], [], [], []];
  for (let i = 0; i < 5; i++) state.hands[state.hakem].push(state.deck.pop());
  sortHokmHand(state.hands[state.hakem]);
  state.trump = null;
  state.trick = [];
  state.tricksWon = [0, 0];
  state.lastTrick = null;
  state.lastHand = null;
  state.winnerTeam = -1;
  state.handNumber += 1;
  state.leader = state.hakem;
  state.turn = state.hakem;
  state.phase = "trumpChoice";
  return state;
}

function chooseHokmTrump(state, seat, suit) {
  const fail = (error) => ({ ok: false, error });
  if (state.phase !== "trumpChoice") return fail("not-trump-choice");
  if (seat !== state.hakem) return fail("not-hakem");
  if (!HOKM_SUITS.includes(suit)) return fail("bad-suit");
  state.trump = suit;
  // Complete the deal: 5 each for the others, then 4 and 4 for everyone.
  for (let k = 1; k < 4; k++) {
    const s = (state.hakem + k) % 4;
    for (let i = 0; i < 5; i++) state.hands[s].push(state.deck.pop());
  }
  for (const packet of [4, 4])
    for (let k = 0; k < 4; k++) {
      const s = (state.hakem + k) % 4;
      for (let i = 0; i < packet; i++) state.hands[s].push(state.deck.pop());
    }
  state.hands.forEach(sortHokmHand);
  state.leader = state.hakem;
  state.turn = state.hakem;
  state.phase = "playing";
  return { ok: true };
}

function legalHokmCards(state, seat) {
  if (state.phase !== "playing" || state.turn !== seat) return [];
  const hand = state.hands[seat] || [];
  if (!state.trick.length) return [...hand];
  const led = hokmSuit(state.trick[0].card);
  const follow = hand.filter((c) => hokmSuit(c) === led);
  return follow.length ? follow : [...hand];
}

function hokmTrickWinner(state) {
  let best = state.trick[0];
  for (const play of state.trick.slice(1)) {
    const suit = hokmSuit(play.card);
    const bestSuit = hokmSuit(best.card);
    if (suit === state.trump && bestSuit !== state.trump) best = play;
    else if (suit === bestSuit && hokmRank(play.card) > hokmRank(best.card)) best = play;
  }
  return best.seat;
}

function applyHokmPlay(state, seat, card) {
  const fail = (error) => ({ ok: false, error });
  if (state.phase !== "playing") return fail("not-playing");
  if (state.turn !== seat) return fail("not-your-turn");
  if (!state.hands[seat] || !state.hands[seat].includes(card))
    return fail("card-not-in-hand");
  if (!legalHokmCards(state, seat).includes(card))
    return fail("must-follow-suit");
  state.hands[seat] = state.hands[seat].filter((c) => c !== card);
  state.trick.push({ seat, card });
  if (state.trick.length < 4) {
    state.turn = (seat + 1) % 4;
    return { ok: true, trickWinner: -1 };
  }
  const winner = hokmTrickWinner(state);
  const team = hokmTeam(winner);
  state.tricksWon[team] += 1;
  state.lastTrick = { plays: [...state.trick], winnerSeat: winner };
  state.trick = [];
  state.leader = winner;
  state.turn = winner;
  if (state.tricksWon[team] >= 7) {
    const other = 1 - team;
    const kot = state.tricksWon[other] === 0;
    const hakemTeam = hokmTeam(state.hakem);
    const points = kot ? (team === hakemTeam ? 2 : 3) : 1;
    state.scores[team] += points;
    state.lastHand = {
      winnerTeam: team, tricksWon: [...state.tricksWon], points,
      kot, hakemKot: kot && team !== hakemTeam, hakem: state.hakem,
      trump: state.trump,
    };
    if (team !== hakemTeam) state.hakem = (state.hakem + 1) % 4;
    if (state.scores[team] >= 7) {
      state.phase = "matchEnd";
      state.winnerTeam = team;
    } else {
      state.phase = "handEnd";
      state.winnerTeam = -1;
    }
  }
  return { ok: true, trickWinner: winner };
}

function chooseHokmBotTrump(state, seat) {
  const hand = state.hands[seat] || [];
  let best = "s", bestScore = -1;
  for (const suit of HOKM_SUITS) {
    const cards = hand.filter((c) => hokmSuit(c) === suit);
    const score = cards.length * 3 +
      cards.reduce((sum, c) => sum + Math.max(0, hokmRank(c) - 10), 0);
    if (score > bestScore) { bestScore = score; best = suit; }
  }
  return best;
}

function chooseHokmBotCard(state, seat, rng = Math.random) {
  const legal = legalHokmCards(state, seat);
  if (!legal.length) return null;
  const low = (cards) => cards.reduce((a, b) =>
    hokmRank(a) <= hokmRank(b) ? a : b);
  const high = (cards) => cards.reduce((a, b) =>
    hokmRank(a) >= hokmRank(b) ? a : b);
  if (!state.trick.length) {
    // Lead: cash a side ace, else lead a high trump, else a low card.
    const sideAces = legal.filter(
      (c) => hokmRank(c) === 14 && hokmSuit(c) !== state.trump);
    if (sideAces.length) return sideAces[0];
    const trumps = legal.filter((c) => hokmSuit(c) === state.trump);
    if (trumps.length && rng() < 0.6) return high(trumps);
    const plain = legal.filter((c) => hokmSuit(c) !== state.trump);
    return low(plain.length ? plain : legal);
  }
  const winner = hokmTrickWinner(state);
  const partnerWinning = hokmTeam(winner) === hokmTeam(seat);
  if (partnerWinning) {
    const plain = legal.filter((c) => hokmSuit(c) !== state.trump);
    return low(plain.length ? plain : legal);
  }
  // Try to win as cheaply as possible.
  const led = hokmSuit(state.trick[0].card);
  const winning = legal.filter((card) => {
    const probe = { ...state, trick: [...state.trick, { seat, card }] };
    return hokmTrickWinner(probe) === seat;
  });
  if (winning.length) {
    const followWin = winning.filter((c) => hokmSuit(c) === led);
    return low(followWin.length ? followWin : winning);
  }
  const plain = legal.filter((c) => hokmSuit(c) !== state.trump);
  return low(plain.length ? plain : legal);
}

function hokmProjection(state, mySeat) {
  return {
    phase: state.phase, scores: [...state.scores],
    handNumber: state.handNumber, hakem: state.hakem, dealer: state.dealer,
    trump: state.trump, turn: state.turn, leader: state.leader,
    deckCount: state.deck.length,
    handCounts: state.hands.map((hand) => hand.length),
    trick: state.trick.map((p) => ({ ...p })),
    tricksWon: [...state.tricksWon], lastTrick: state.lastTrick,
    lastHand: state.lastHand, winnerTeam: state.winnerTeam,
    hakemDraw: state.hakemDraw.map((d) => ({ ...d })),
    mySeat, myHand: mySeat >= 0 ? [...state.hands[mySeat]] : [],
  };
}

// Table manager. host = { sendTo(id, obj), broadcast(obj) }.
function createHokmManager(host) {
  const tables = new Map();
  const BOT_NAMES = ["ربات آوا", "ربات سام", "ربات نیلو", "ربات کیان"];
  const newToken = () =>
    (crypto.randomUUID ? crypto.randomUUID() : String(Math.random())).replace(/-/g, "");
  const err = (id, message) => host.sendTo(id, { t: "hokm-error", message });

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
  const broadcastList = () => host.broadcast({ t: "hokm-list", tables: list() });

  function projection(table, mySeat) {
    return {
      ...hokmProjection(table.engine, mySeat),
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
        host.sendTo(seat.id, { t: "hokm-state", table: projection(table, i) });
    });
    for (const id of table.spectators.keys())
      host.sendTo(id, { t: "hokm-state", table: projection(table, -1) });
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
      t: "hokm-seat", code: table.code, seat: seatIdx, seatToken: seat.token,
    });
  }
  const botDrives = (seat) => seat && (seat.bot || (seat.botCover && Date.now() >= (seat.graceUntil || 0)));
  function scheduleBot(table) {
    if (table.botTimer) return;
    const engine = table.engine;
    let seatIdx = -1;
    if (engine.phase === "trumpChoice") seatIdx = engine.hakem;
    else if (engine.phase === "playing") seatIdx = engine.turn;
    else return;
    if (!botDrives(table.seats[seatIdx])) return;
    table.botTimer = setTimeout(() => {
      table.botTimer = null;
      if (!tables.has(table.code)) return;
      const eng = table.engine;
      if (eng.phase === "trumpChoice" && eng.hakem === seatIdx &&
          botDrives(table.seats[seatIdx])) {
        chooseHokmTrump(eng, seatIdx, chooseHokmBotTrump(eng, seatIdx));
      } else if (eng.phase === "playing" && eng.turn === seatIdx &&
          botDrives(table.seats[seatIdx])) {
        const card = chooseHokmBotCard(eng, seatIdx);
        if (card) applyHokmPlay(eng, seatIdx, card);
      } else {
        scheduleBot(table);
        return;
      }
      sendState(table);
      if (eng.phase !== "playing" && eng.phase !== "trumpChoice") broadcastList();
      scheduleBot(table);
    }, Math.max(650, (table.seats[seatIdx]?.graceUntil || 0) - Date.now() + 50));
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
      host.sendTo(id, { t: "hokm-list", tables: list() });
      return;
    }
    if (action === "create") {
      if (tableOf(id)) return err(id, "اول از میز قبلی خارج شوید.");
      if (tables.size >= 20) return err(id, "میزها پر هستند؛ کمی بعد دوباره تلاش کنید.");
      let code = "";
      do {
        code = Array.from({ length: 5 }, () =>
          HOKM_CODE_ALPHABET[Math.floor(Math.random() * HOKM_CODE_ALPHABET.length)]).join("");
      } while (tables.has(code));
      const table = {
        code, hostSeat: 0, seq: 0, botTimer: null, updatedAt: now,
        seats: [newSeat(id, name, false), null, null, null],
        spectators: new Map(), engine: createHokmMatch(),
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
      seat.left = false; seat.botCover = false; seat.graceUntil = 0;
      table.spectators.delete(id);
      sendSeat(table, seatIdx);
      sendState(table);
      broadcastList();
      return;
    }
    if (action === "leave") {
      if (table.spectators.delete(id)) {
        host.sendTo(id, { t: "hokm-left", code });
        if (!closeIfEmpty(table)) sendState(table);
        broadcastList();
        return;
      }
      if (mySeat < 0) return err(id, "در این میز نیستید.");
      const seat = table.seats[mySeat];
      host.sendTo(id, { t: "hokm-left", code });
      if (table.engine.phase === "lobby") {
        table.seats[mySeat] = null;
        transferHost(table);
        if (!closeIfEmpty(table)) sendState(table);
      } else {
        seat.left = true; seat.connected = false; seat.botCover = true; seat.graceUntil = 0;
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
      startHokmHand(table.engine);
      sendState(table);
      broadcastList();
      scheduleBot(table);
      return;
    }
    if (action === "trump") {
      const suit = typeof msg.suit === "string" ? msg.suit : "";
      if (!HOKM_SUITS.includes(suit)) return err(id, "خال حکم درست نیست.");
      const result = chooseHokmTrump(table.engine, mySeat, suit);
      if (!result.ok)
        return err(id, result.error === "not-hakem"
          ? "فقط حاکم حکم را انتخاب می‌کند." : "الان زمان انتخاب حکم نیست.");
      sendState(table);
      broadcastList();
      scheduleBot(table);
      return;
    }
    if (action === "play") {
      const card = typeof msg.card === "string" ? msg.card : "";
      if (!HOKM_CARD_RE.test(card)) return err(id, "حرکت درست نیست.");
      const result = applyHokmPlay(table.engine, mySeat, card);
      if (!result.ok)
        return err(id, result.error === "not-your-turn"
          ? "الان نوبت شما نیست."
          : result.error === "must-follow-suit"
            ? "باید خال شروع‌شده را بازی کنید."
            : "این حرکت مجاز نیست.");
      sendState(table);
      if (table.engine.phase !== "playing") broadcastList();
      scheduleBot(table);
      return;
    }
    if (action === "rematch") {
      if (!isHost) return err(id, "فقط میزبان می‌تواند دست یا بازی بعدی را شروع کند.");
      if (table.engine.phase === "handEnd") {
        startHokmHand(table.engine);
      } else if (table.engine.phase === "matchEnd") {
        table.engine = createHokmMatch();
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
    if (table.engine.phase !== "lobby") { seat.botCover = true; seat.graceUntil = Date.now() + 8000; }
    transferHost(table);
    sendState(table);
    broadcastList();
    scheduleBot(table);
  }

  return { handle, disconnect, list, tables };
}
// === HOKM END ==============================================================

export class OfficeRoom {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.board = []; // strokes, memory only, capped at MAX_BOARD_STROKES
    this.note = ""; // notice-board text, memory only
    this.sync = {}; // channel -> last data, memory only
    this.turnCache = null; // {expiresAt, payload} | {expiresAt, error:true}
    this.hokm = createHokmManager({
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
      hokmWin: 0, hokmCount: 0,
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

      case "hokm": {
        if (!this.rateOk(state, "hokmWin", "hokmCount", 40, 10000, now)) {
          this.save(ws, state);
          return;
        }
        this.save(ws, state);
        this.hokm.handle(state.id, state.name, msg, now);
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
    this.send(ws, { t: "hokm-list", tables: this.hokm.list() });
  }

  cleanup(ws) {
    const state = this.stateOf(ws);
    if (!state || !state.joined || state.left) return;
    state.left = true;
    state.joined = false;
    this.save(ws, state);
    if (state.id) this.hokm.disconnect(state.id);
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
