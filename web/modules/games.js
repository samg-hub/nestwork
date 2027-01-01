// Nestwork — in-office fun: multiplayer tic-tac-toe, Connect Four, Ludo
// (2-4 players, bots can fill seats) and Backgammon over the "game" sync
// channel (one table at a time, whole-state snapshots with seq numbers),
// a procedural WebAudio music corner over the "music" sync channel, and a
// wishing fountain. Ludo/Backgammon rules + boards live in ludo.js and
// backgammon.js (pure logic, tested by tools/games-test.mjs); their CSS is
// in games.css, linked below relative to this module.
// Winner logic mirrors Blood (office_ttt_winner / office_c4_winner): if the
// Blood functions are available they are first self-tested against known
// boards and only used on a full match; otherwise the equivalent JS below
// is authoritative.
// Connect Four encoding for Blood: three u32 words (lo, mid, hi) hold the
// 42 cells x 2 bits = 84 bits; cell index = col * 6 + row (row 0 at the
// bottom), cells 0..15 in lo, 16..31 in mid, 32..41 in hi.

import {
  LUDO_SEATS, createLudo, ludoSeatsFor, ludoLegalMoves, applyLudoRoll,
  applyLudoMove, applyLudoLeave, chooseLudoBotMove, sanitizeLudo,
  renderLudoBoard, describeLudoMove, ludoFinished, ludoProgressScore,
} from "./ludo.js";
import {
  BG_PLAYERS, createBackgammon, bgLegalMoves, applyBgRoll, applyBgMove,
  applyBgLeave, chooseBgBotSequence, sanitizeBackgammon, renderBgBoard,
  describeBgMove, bgPipCount,
} from "./backgammon.js";
import { PASUR_RULES_FA } from "./pasur.js";

export const TTT_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
];

// Tic-tac-toe board: array of 9, 0 empty, 1 first player (X), 2 second (O)
export function tttWinLine(board) {
  for (const line of TTT_LINES) {
    const v = board[line[0]];
    if (v && v === board[line[1]] && v === board[line[2]]) return { winner: v, line: [...line] };
  }
  return null;
}
// Same output as Blood: 0 none, 1 first player, 2 second player, 3 draw
export function tttWinner(board) {
  const w = tttWinLine(board);
  if (w) return w.winner;
  return board.every((v) => v) ? 3 : 0;
}

// Connect Four board: array of 42, index = row * 7 + col, row 0 at the top
export function c4WinLine(board) {
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < 6; r++) {
    for (let c = 0; c < 7; c++) {
      const v = board[r * 7 + c];
      if (!v) continue;
      for (const [dr, dc] of dirs) {
        const cells = [r * 7 + c];
        for (let k = 1; k < 4; k++) {
          const rr = r + dr * k, cc = c + dc * k;
          if (rr < 0 || rr > 5 || cc < 0 || cc > 6 || board[rr * 7 + cc] !== v) { cells.length = 0; break; }
          cells.push(rr * 7 + cc);
        }
        if (cells.length === 4) return { winner: v, line: cells };
      }
    }
  }
  return null;
}
export function c4Winner(board) {
  const w = c4WinLine(board);
  if (w) return w.winner;
  return board.every((v) => v) ? 3 : 0;
}
// Row a disc lands on in this column; -1 means the column is full
export function c4DropRow(board, col) {
  for (let r = 5; r >= 0; r--) if (!board[r * 7 + col]) return r;
  return -1;
}

// Blood encoding: 2 bits per cell
export function encodeTTT(board) {
  let n = 0;
  for (let i = 0; i < 9; i++) n |= (board[i] & 3) << (2 * i);
  return n >>> 0;
}
// Board here is row-major from the top (index = row * 7 + col, row 0 top);
// Blood wants column-major from the bottom (index = col * 6 + row, row 0
// bottom) split over three u32 words. Returns [lo, mid, hi].
export function encodeC4(board) {
  const words = [0, 0, 0];
  for (let rowTop = 0; rowTop < 6; rowTop++) {
    for (let col = 0; col < 7; col++) {
      const v = board[rowTop * 7 + col] & 3;
      if (!v) continue;
      const idx = col * 6 + (5 - rowTop);
      words[(idx / 16) | 0] |= v << (2 * (idx % 16));
    }
  }
  return words.map((w) => w >>> 0);
}

// ---------------- Bot ----------------
// Level: 0 easy, 1 medium, 2 hard
export function botTTTMove(board, bot = 2, level = 2, rng = Math.random) {
  const empty = [];
  for (let i = 0; i < 9; i++) if (!board[i]) empty.push(i);
  if (!empty.length) return -1;
  const human = bot === 1 ? 2 : 1;
  if (level <= 0 && rng() < 0.6) return empty[(rng() * empty.length) | 0];
  if (level === 1 && rng() < 0.3) return empty[(rng() * empty.length) | 0];

  function minimax(b, turn, depth) {
    const w = tttWinner(b);
    if (w === bot) return 10 - depth;
    if (w === human) return depth - 10;
    if (w === 3) return 0;
    let best = turn === bot ? -Infinity : Infinity;
    for (let i = 0; i < 9; i++) {
      if (b[i]) continue;
      b[i] = turn;
      const s = minimax(b, turn === 1 ? 2 : 1, depth + 1);
      b[i] = 0;
      best = turn === bot ? Math.max(best, s) : Math.min(best, s);
    }
    return best;
  }
  const b = [...board];
  let bestScore = -Infinity, bestMoves = [];
  for (const i of empty) {
    b[i] = bot;
    const s = minimax(b, human, 1);
    b[i] = 0;
    if (s > bestScore) { bestScore = s; bestMoves = [i]; }
    else if (s === bestScore) bestMoves.push(i);
  }
  return bestMoves[(rng() * bestMoves.length) | 0];
}

function c4WindowScore(win, bot, human) {
  let b = 0, h = 0, e = 0;
  for (const v of win) { if (v === bot) b++; else if (v === human) h++; else e++; }
  if (b === 4) return 100000;
  if (h === 4) return -100000;
  if (b === 3 && e === 1) return 120;
  if (h === 3 && e === 1) return -140; // defence slightly outweighs attack
  if (b === 2 && e === 2) return 14;
  if (h === 2 && e === 2) return -12;
  if (b === 1 && e === 3) return 2;
  return 0;
}
function c4Evaluate(board, bot, human) {
  let score = 0;
  for (let r = 0; r < 6; r++) if (board[r * 7 + 3] === bot) score += 6; // centre column
  const dirs = [[0, 1], [1, 0], [1, 1], [1, -1]];
  for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++) {
    for (const [dr, dc] of dirs) {
      const er = r + dr * 3, ec = c + dc * 3;
      if (er < 0 || er > 5 || ec < 0 || ec > 6) continue;
      const win = [0, 1, 2, 3].map((k) => board[(r + dr * k) * 7 + (c + dc * k)]);
      score += c4WindowScore(win, bot, human);
    }
  }
  return score;
}
const C4_ORDER = [3, 2, 4, 1, 5, 0, 6];
function c4Minimax(board, depth, alpha, beta, maximizing, bot, human) {
  const w = c4Winner(board);
  if (w === bot) return 1000000 + depth * 1000; // faster wins score higher
  if (w === human) return -1000000 - depth * 1000;
  if (w === 3 || depth === 0) return c4Evaluate(board, bot, human);
  const mark = maximizing ? bot : human;
  let best = maximizing ? -Infinity : Infinity;
  for (const col of C4_ORDER) {
    const row = c4DropRow(board, col);
    if (row < 0) continue;
    board[row * 7 + col] = mark;
    const s = c4Minimax(board, depth - 1, alpha, beta, !maximizing, bot, human);
    board[row * 7 + col] = 0;
    if (maximizing) { best = Math.max(best, s); alpha = Math.max(alpha, s); }
    else { best = Math.min(best, s); beta = Math.min(beta, s); }
    if (beta <= alpha) break;
  }
  return best;
}
// Returns a column 0..6, or -1 if the board is full
export function botC4Move(board, bot = 2, level = 2, rng = Math.random) {
  const valid = C4_ORDER.filter((c) => c4DropRow(board, c) >= 0);
  if (!valid.length) return -1;
  if (level <= 0 && rng() < 0.55) return valid[(rng() * valid.length) | 0];
  const human = bot === 1 ? 2 : 1;
  const depth = [1, 3, 6][Math.max(0, Math.min(2, level))];
  const b = [...board];
  const scored = valid.map((col) => {
    const row = c4DropRow(b, col);
    b[row * 7 + col] = bot;
    const s = c4Minimax(b, depth - 1, -Infinity, Infinity, false, bot, human);
    b[row * 7 + col] = 0;
    return { col, s };
  }).sort((a, z) => z.s - a.s);
  if (level === 1 && scored.length > 1 && rng() < 0.18) {
    // Medium sometimes takes the second-best move so it stays beatable
    return scored[1].col;
  }
  const top = scored.filter((x) => x.s === scored[0].s);
  return top[(rng() * top.length) | 0].col;
}

// ---------------- Procedural music: moods ----------------
// chords: [bass note, ...pad notes] as MIDI numbers; scale is relative to
// the first pad note. Melody choices are seeded, so synced clients hear the
// same sequence.
export const MUSIC_MOODS = [
  { id: "calm", icon: "🌿", name: "Calm", desc: "Soft pads, sparse melody", bpm: 72, wave: "triangle",
    pad: 0.5, melody: 0.34, hat: 0, bass: "half", swing: 0, scale: [0, 3, 5, 7, 10, 12, 15],
    chords: [[45, 57, 60, 64], [41, 53, 57, 60], [48, 55, 60, 64], [43, 55, 59, 62]] },
  { id: "focus", icon: "🎯", name: "Deep focus", desc: "Minimal arpeggio for deep work", bpm: 86, wave: "sine",
    pad: 0.22, melody: 0.5, hat: 0, bass: "half", swing: 0, arp: true, scale: [0, 2, 4, 7, 9, 12, 14],
    chords: [[36, 55, 59, 64], [33, 52, 55, 60], [41, 53, 57, 64], [43, 55, 59, 64]] },
  { id: "happy", icon: "☀️", name: "Bright & upbeat", desc: "Fast rhythm, sunny melody", bpm: 118, wave: "triangle",
    pad: 0.28, melody: 0.62, hat: 0.5, bass: "quarter", swing: 0, scale: [0, 2, 4, 7, 9, 12, 14, 16],
    chords: [[48, 60, 64, 67], [43, 59, 62, 67], [45, 57, 60, 64], [41, 57, 60, 65]] },
  { id: "cafe", icon: "☕", name: "Cafe jazz", desc: "Gentle swing, walking bass", bpm: 96, wave: "triangle",
    pad: 0.34, melody: 0.44, hat: 0.32, bass: "walk", swing: 0.16, scale: [0, 2, 3, 5, 7, 9, 10, 12],
    chords: [[38, 57, 60, 65], [43, 59, 62, 65], [36, 59, 64, 67], [33, 61, 64, 67]] },
  { id: "rain", icon: "🌧️", name: "Rain & piano", desc: "Rain noise, scattered notes", bpm: 64, wave: "sine",
    pad: 0.42, melody: 0.3, hat: 0, bass: "half", swing: 0, rain: true, scale: [0, 3, 5, 7, 10, 12],
    chords: [[45, 57, 60, 64], [40, 52, 55, 59], [41, 53, 57, 60], [43, 55, 59, 62]] },
];
export function hash01(seed, n) {
  let x = ((seed | 0) ^ Math.imul(n | 0, 2654435761)) >>> 0;
  x ^= x >>> 15; x = Math.imul(x, 2246822519); x ^= x >>> 13;
  return (x >>> 0) / 4294967296;
}

const FORTUNES = [
  "Your wish will find its way; take one small step today. 🌱",
  "Good news is on its way, from where you least expect it. ✨",
  "Be patient; what you are building is taking shape. 🧩",
  "Someone will be glad to hear from you today. Tell them. 💬",
  "Your coin sparkled at the bottom of the fountain; luck is with you. 🪙",
  "Look at an old idea again; this time it will work. 💡",
  "Rest is part of progress; the fountain owes you a coffee. ☕",
  "Your direction is right; just set the pace to your own. 🧭",
  "A new door will open, and the key is already in your hand. 🔑",
  "A lovely first is waiting for you this year. 🎈",
  "Your wish was heard. Now for a small, steady effort. 🐾",
  "Some wishes arrive late, but when they do, they stay. 🌙",
];

// ======================= Module setup =======================
export function init(ctx = {}) {
  if (typeof document === "undefined") return null;
  if (window.__nestworkGames) return window.__nestworkGames;

  const S = ctx.S || {};
  const net = ctx.net || {};
  const toast = (m) => { try { if (ctx.toast) ctx.toast(m); } catch (_) {} };
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const reducedMotion = () =>
    !!(ctx.settings && ctx.settings.reducedMotion) ||
    (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) {} },
  };

  function myId() {
    try { const m = ctx.me && ctx.me(); if (m && m.id != null) return m.id; } catch (_) {}
    return S.myId ?? net.myId ?? null;
  }
  function myName() {
    try { const m = ctx.me && ctx.me(); if (m && m.name) return m.name; } catch (_) {}
    return S.name || "Me";
  }
  function peersList() {
    let p = null;
    try { p = ctx.peers && ctx.peers(); } catch (_) {}
    if (!p && S.peers) p = S.peers;
    if (!p) return [];
    const arr = p instanceof Map ? [...p.values()]
      : Array.isArray(p) ? p
      : typeof p === "object" ? Object.values(p) : [];
    const me = myId();
    return arr.filter((x) => x && x.id != null && String(x.id) !== String(me));
  }
  function sendSync(channel, data) {
    try {
      if (typeof net.sync === "function") return net.sync(channel, data);
      if (typeof net.sendQueued === "function") return net.sendQueued({ t: "sync", channel, data });
      if (typeof net.rawSend === "function") return net.rawSend({ t: "sync", channel, data });
    } catch (_) {}
    return false;
  }

  // ---- Winner via Blood (after self-test) or equivalent JS ----
  let bloodChecked = false, bloodTTT = false, bloodC4 = false;
  function checkBlood() {
    if (bloodChecked) return;
    const w = S.wasm || ctx.wasm;
    if (!w) return; // not loaded yet; retry later
    bloodChecked = true;
    try {
      if (typeof w.office_ttt_winner === "function") {
        const draw = [1, 2, 1, 1, 2, 2, 2, 1, 1];
        bloodTTT =
          w.office_ttt_winner(0) === 0 &&
          w.office_ttt_winner(encodeTTT([1, 1, 1, 0, 2, 0, 2, 0, 0])) === 1 &&
          w.office_ttt_winner(encodeTTT([2, 1, 0, 2, 1, 0, 2, 0, 1])) === 2 &&
          w.office_ttt_winner(encodeTTT(draw)) === 3;
      }
    } catch (_) { bloodTTT = false; }
    try {
      if (typeof w.office_c4_winner === "function") {
        const bottom = new Array(42).fill(0);
        [35, 36, 37, 38].forEach((i) => { bottom[i] = 1; }); // win in the last cells
        const vert = new Array(42).fill(0);
        [20, 27, 34, 41].forEach((i) => { vert[i] = 2; });
        const draw = [];
        for (let r = 0; r < 6; r++) for (let c = 0; c < 7; c++)
          draw.push(((c >> 1) + r) % 2 ? 2 : 1);
        const call = (b) => { const [lo, mid, hi] = encodeC4(b); return w.office_c4_winner(lo, mid, hi); };
        bloodC4 = call(new Array(42).fill(0)) === 0 && call(bottom) === 1 &&
          call(vert) === 2 && call(draw) === 3 && c4Winner(draw) === 3;
      }
    } catch (_) { bloodC4 = false; }
  }
  function winnerOf(kind, board) {
    checkBlood();
    const js = kind === "ttt" ? tttWinner(board) : c4Winner(board);
    try {
      const w = S.wasm || ctx.wasm;
      if (kind === "ttt" && bloodTTT) {
        const bw = w.office_ttt_winner(encodeTTT(board));
        if (bw === js) return bw;
      }
      if (kind === "c4" && bloodC4) {
        const [lo, mid, hi] = encodeC4(board);
        const bw = w.office_c4_winner(lo, mid, hi);
        if (bw === js) return bw;
      }
    } catch (_) {}
    return js;
  }
  const winLineOf = (kind, board) =>
    (kind === "ttt" ? tttWinLine(board) : c4WinLine(board))?.line || [];

  // ---- State ----
  let G = null;               // multiplayer game (synced snapshot)
  let dismissedInvite = null; // open invite I dismissed locally
  let opponentLeft = false;
  let tab = "games", mode = "online", kindSel = "ttt", inviteToSel = "";
  let botLevel = Math.max(0, Math.min(2, store.get("nestwork-bot-level", 2) | 0));
  let B = null;               // bot game (local only)
  let botTimer = null, botToken = 0;
  let M = { playing: false, kind: "mood", mood: "calm", trackId: "", trackTitle: "",
    trackUrl: "", trackDuration: 0, paused: false, offset: 0,
    by: null, byName: "", startedAt: 0, seed: 1, seq: 0 };
  let selectedMood = "calm";
  const musicLocal = { listen: true, volume: store.get("nestwork-music-vol", 0.7), pending: false };
  let wishes = store.get("nestwork-wishes", []);
  if (!Array.isArray(wishes)) wishes = [];
  let lastFortune = -1, wishing = false, lastWish = "";
  const toastedKeys = new Set();
  const toastOnce = (key, msg) => { if (!toastedKeys.has(key)) { toastedKeys.add(key); toast(msg); } };

  const KIND_NAME = { ttt: "tic-tac-toe", c4: "Connect Four", ludo: "Ludo", bg: "Backgammon", pasur: "Pasur" };
  const isTableKind = (kind) => kind === "ludo" || kind === "bg";
  const emptyBoard = (kind) => new Array(kind === "ttt" ? 9 : 42).fill(0);
  // Ludo/Backgammon "table" (online snapshot in G, or solo-vs-bots in T).
  let T = null;               // solo table session (local only)
  let ludoBotCount = Math.max(1, Math.min(3, store.get("nestwork-ludo-bots", 3) | 0));
  let bgSelected = null;      // selected from-point in backgammon
  let bgUndoStack = [];       // snapshots of my sub-moves this turn
  let tableTimer = null, tableToken = 0;
  let lastAnimKey = "";       // seq of last animated table state
  let prevTableState = null;  // state before the latest one (slide animation)
  let prevTableKind = "";
  // Pasur (server-authoritative; see pasurHTML below)
  const P = { list: [], table: null, selCard: null, selCapture: new Set(),
    joinCode: "", rulesOpen: false, quickBots: false, lastSeq: -1, error: "" };
  const tableOf = () => (mode === "online" ? (G && isTableKind(G.kind) ? G : null)
    : (T && T.kind === kindSel ? T : null));
  const myTableIndex = (tbl) => !tbl || !Array.isArray(tbl.players) ? -1
    : tbl.players.findIndex((p) => String(p.id) === String(myId()) ||
        (tbl === T && p.id === "me"));
  const tableNames = (tbl) => (tbl?.players || []).map((p) => p.name);
  const myMark = () => (!G ? 0 : String(G.hostId) === String(myId()) ? 1
    : String(G.guestId) === String(myId()) ? 2 : 0);
  const inviteExpired = () => G && G.phase === "invite" && Date.now() - (G.ts || 0) > 10 * 60 * 1000;

  // ---- Injected styles ----
  const style = document.createElement("style");
  style.id = "hg-style";
  style.textContent = `
.hg-overlay{position:fixed;inset:0;z-index:70;display:grid;place-items:center;padding:14px;direction:ltr;
  background:rgba(18,38,32,.55);backdrop-filter:blur(3px)}
.hg-overlay[hidden]{display:none!important}
.hg-card{width:min(520px,100%);max-height:min(92dvh,860px);overflow:auto;border-radius:22px;text-align:left;
  background:var(--paper,#fffaf0);color:var(--ink,#22302b);box-shadow:0 24px 60px rgba(0,0,0,.35);
  padding:16px 16px 20px;font-family:var(--font,inherit);animation:hg-rise .28s cubic-bezier(.2,.9,.3,1.15)}
@keyframes hg-rise{from{opacity:0;transform:translateY(16px) scale(.98)}to{opacity:1;transform:none}}
.hg-head{display:flex;align-items:center;justify-content:space-between;gap:10px}
.hg-title{font-size:20px;font-weight:900;color:var(--teal,#173f35);margin:0}
.hg-close{width:38px;height:38px;border-radius:50%;background:var(--cream,#f7ecd9);font-size:16px;flex:none}
.hg-tabs{display:flex;gap:6px;margin:14px 0 4px;background:var(--cream,#f7ecd9);padding:5px;border-radius:999px}
.hg-tab{flex:1;padding:9px 4px;border-radius:999px;font-weight:800;font-size:14px;color:var(--ink-soft,#5a6b63)}
.hg-tab.on{background:var(--teal,#173f35);color:#fff7ea;box-shadow:0 4px 14px rgba(23,63,53,.35)}
.hg-seg{display:flex;gap:6px;margin:12px 0}
.hg-seg button{flex:1;padding:9px 4px;border-radius:12px;background:#fffdf7;border:2px solid #e3d5ba;font-weight:700;font-size:14px}
.hg-seg button.on{border-color:var(--mint,#2a9d8f);background:#e2f2ec;color:var(--teal,#173f35)}
.hg-status{text-align:center;font-weight:800;font-size:16px;margin:12px 0 4px;min-height:26px;color:var(--teal,#173f35)}
.hg-sub{text-align:center;color:var(--ink-soft,#5a6b63);font-size:13px;line-height:1.7;margin:2px 0 10px}
.hg-scores{display:flex;gap:8px;justify-content:center;margin:10px 0;flex-wrap:wrap}
.hg-chip{background:#fffdf7;border:2px solid #e3d5ba;border-radius:999px;padding:6px 14px;font-weight:800;font-size:14px}
.hg-chip.turn{border-color:var(--amber,#f4a259);box-shadow:0 0 0 3px rgba(244,162,89,.3)}
.hg-chip .hg-dot{display:inline-block;width:12px;height:12px;border-radius:50%;margin-right:6px;vertical-align:-1px}
.hg-board-ttt{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;width:min(340px,88vw);margin:12px auto}
.hg-cell-ttt{aspect-ratio:1;border-radius:18px;background:#fffdf7;border:3px solid #e3d5ba;
  font-size:clamp(38px,11vw,54px);font-weight:900;line-height:1;display:grid;place-items:center;transition:transform .12s}
.hg-cell-ttt:not(:disabled):hover{transform:scale(1.04);border-color:var(--mint,#2a9d8f)}
.hg-cell-ttt.x{color:var(--coral,#ef6461)} .hg-cell-ttt.o{color:var(--mint,#2a9d8f)}
.hg-cell-ttt.win{background:#fdf3d7;border-color:var(--gold,#e9c46a);animation:hg-pop .45s}
.hg-cell-ttt.last{box-shadow:inset 0 0 0 3px rgba(244,162,89,.55)}
@keyframes hg-pop{40%{transform:scale(1.12)}}
.hg-c4-wrap{width:min(420px,92vw);margin:8px auto 12px}
.hg-c4-cols{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;margin-bottom:6px}
.hg-c4-col{height:34px;border-radius:10px;background:var(--cream,#f7ecd9);font-size:16px;color:var(--teal,#173f35)}
.hg-c4-col:not(:disabled):hover{background:var(--gold,#e9c46a)}
.hg-board-c4{display:grid;grid-template-columns:repeat(7,1fr);gap:6px;background:linear-gradient(160deg,#1f5c4d,#173f35);
  padding:10px;border-radius:18px;box-shadow:inset 0 2px 10px rgba(0,0,0,.35)}
.hg-cell-c4{aspect-ratio:1;border-radius:50%;background:#fffaf0;box-shadow:inset 0 3px 6px rgba(0,0,0,.25);padding:0}
.hg-cell-c4.p1{background:radial-gradient(circle at 35% 30%,#ff9d9a,var(--coral,#ef6461) 65%)}
.hg-cell-c4.p2{background:radial-gradient(circle at 35% 30%,#ffe9a8,var(--gold,#e9c46a) 65%)}
.hg-cell-c4.win{outline:3px solid #fff;outline-offset:-3px;animation:hg-pop .45s}
.hg-cell-c4.drop{animation:hg-drop .38s cubic-bezier(.3,1.4,.6,1)}
.hg-cell-c4.ghost{box-shadow:inset 0 0 0 4px rgba(244,162,89,.85)}
@keyframes hg-drop{from{transform:translateY(-320%)}to{transform:none}}
.hg-actions{display:flex;gap:8px;flex-wrap:wrap;justify-content:center;margin-top:14px}
.hg-btn{padding:11px 18px;border-radius:14px;font-weight:800;font-size:15px;background:var(--cream,#f7ecd9);color:var(--teal,#173f35)}
.hg-btn.primary{background:linear-gradient(135deg,var(--mint,#2a9d8f),var(--teal-2,#1f5c4d));color:#fff;
  box-shadow:0 8px 20px rgba(31,92,77,.35)}
.hg-btn.warn{background:#fde8e7;color:#a52a26}
.hg-btn:disabled{opacity:.5;cursor:wait}
.hg-btn:active{transform:scale(.97)}
.hg-row{display:flex;gap:8px;align-items:center;justify-content:center;flex-wrap:wrap;margin:10px 0}
.hg-select,.hg-input{font-family:inherit;font-size:15px;padding:10px 12px;border-radius:12px;
  border:2px solid #e3d5ba;background:#fffdf7;color:var(--ink,#22302b);max-width:100%}
.hg-label{font-weight:700;font-size:14px;color:var(--teal,#173f35)}
.hg-moods{display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:10px;margin:12px 0}
.hg-mood{text-align:left;padding:14px;border-radius:16px;background:#fffdf7;border:3px solid #e3d5ba}
.hg-mood.on{border-color:var(--mint,#2a9d8f);background:#e2f2ec}
.hg-mood .hg-mood-icon{font-size:26px}
.hg-mood b{display:block;margin:6px 0 2px;color:var(--teal,#173f35)}
.hg-mood span{font-size:12.5px;color:var(--ink-soft,#5a6b63);line-height:1.5}
.hg-eq{display:inline-flex;gap:3px;align-items:flex-end;height:18px;vertical-align:-3px;margin-left:8px}
.hg-eq i{width:4px;border-radius:2px;background:var(--mint,#2a9d8f);animation:hg-eq .7s ease-in-out infinite alternate}
.hg-eq i:nth-child(2){animation-delay:.18s}.hg-eq i:nth-child(3){animation-delay:.36s}.hg-eq i:nth-child(4){animation-delay:.1s}
@keyframes hg-eq{from{height:5px}to{height:18px}}
.hg-range{width:min(220px,60vw);accent-color:var(--mint,#2a9d8f)}
.hg-lib-title{margin:20px 0 4px;font-size:16px;font-weight:900;color:var(--teal,#173f35)}
.hg-lib-error{margin:8px 0;padding:10px 14px;border-radius:12px;background:#fde8e7;color:#a52a26;
  font-size:13.5px;font-weight:700;line-height:1.6}
.hg-tracks{display:flex;flex-direction:column;gap:8px;margin:10px 0}
.hg-track{display:flex;align-items:center;gap:8px;padding:10px 12px;border-radius:14px;
  background:#fffdf7;border:2px solid #e3d5ba;flex-wrap:wrap}
.hg-track.on{border-color:var(--mint,#2a9d8f);background:#e2f2ec}
.hg-track-main{flex:1 1 160px;min-width:0;display:flex;flex-direction:column}
.hg-track-main b{color:var(--teal,#173f35);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hg-track-main span{font-size:12px;color:var(--ink-soft,#5a6b63)}
.hg-track-btn{padding:8px 12px;font-size:13px}
.hg-upload-label{cursor:pointer;display:inline-block}
.hg-upload-bar{height:8px;border-radius:999px;background:rgba(23,63,53,.14);overflow:hidden;margin:6px 0 10px}
.hg-upload-bar i{display:block;height:100%;background:var(--mint,#2a9d8f);transition:width .2s}
.hg-fountain{position:relative;text-align:center;padding:10px 0 2px;overflow:hidden}
.hg-fountain-art{font-size:92px;line-height:1.15;filter:drop-shadow(0 10px 16px rgba(31,92,77,.3))}
.hg-coin{position:absolute;left:50%;top:6px;font-size:30px;opacity:0;pointer-events:none}
.hg-wishing .hg-coin{animation:hg-coin 1.25s cubic-bezier(.3,.7,.5,1) forwards}
@keyframes hg-coin{0%{opacity:0;transform:translate(-160px,-6px) rotate(0)}
  18%{opacity:1}55%{transform:translate(-16px,-52px) rotate(320deg)}
  82%{opacity:1;transform:translate(-14px,58px) rotate(620deg) scale(.8)}
  100%{opacity:0;transform:translate(-14px,74px) rotate(700deg) scale(.55)}}
.hg-ripple{position:absolute;left:50%;top:104px;width:14px;height:6px;margin-left:-7px;border-radius:50%;
  border:3px solid rgba(42,157,143,.75);opacity:0;pointer-events:none}
.hg-wishing .hg-ripple{animation:hg-ripple 1.1s ease-out .78s forwards}
.hg-wishing .hg-ripple.r2{animation-delay:.95s}
@keyframes hg-ripple{0%{opacity:.9;transform:scale(.4)}100%{opacity:0;transform:scale(9,4.5)}}
.hg-spark{position:absolute;font-size:20px;opacity:0;pointer-events:none}
.hg-wishing .hg-spark{animation:hg-spark 1.1s ease-out .8s forwards}
@keyframes hg-spark{0%{opacity:0;transform:translateY(8px) scale(.5)}
  35%{opacity:1}100%{opacity:0;transform:translateY(-42px) scale(1.25)}}
.hg-fortune{background:linear-gradient(150deg,#fdf3d7,#f7ecd9);border:2px dashed var(--gold,#e9c46a);
  border-radius:16px;padding:14px 16px;text-align:center;font-weight:700;line-height:1.8;margin:14px 0 4px;
  animation:hg-rise .4s}
.hg-wish-list{font-size:13.5px;color:var(--ink-soft,#5a6b63);line-height:1.8;margin-top:12px}
.hg-wish-list b{color:var(--teal,#173f35)}
.hg-badge{position:absolute;top:-4px;right:-4px;min-width:20px;height:20px;border-radius:999px;
  background:var(--coral,#ef6461);color:#fff;font-size:12px;font-weight:900;display:grid;place-items:center;padding:0 5px}
.hg-fallback-dock{position:fixed;bottom:104px;left:14px;z-index:46;width:56px;height:56px;
  border-radius:50%;background:var(--glass-dark,rgba(23,63,53,.9));color:#fff7ea;font-size:24px;
  box-shadow:0 10px 26px rgba(0,0,0,.35)}
@media (max-width:560px){
  .hg-overlay{place-items:end center;padding:0}
  .hg-card{border-radius:24px 24px 0 0;max-height:94dvh;padding-bottom:calc(20px + env(safe-area-inset-bottom))}
  .hg-btn{padding:12px 16px}
}
@media (prefers-reduced-motion:reduce){
  .hg-card,.hg-cell-ttt.win,.hg-cell-c4.win,.hg-cell-c4.drop,.hg-eq i{animation:none!important}
}`;
  document.head.appendChild(style);
  // Ludo/Backgammon board styles live in games.css next to this module
  // (build-web.sh copies web/modules wholesale, so no index.html edit).
  if (!document.getElementById("hg-games-css")) {
    const link = document.createElement("link");
    link.id = "hg-games-css";
    link.rel = "stylesheet";
    try { link.href = new URL("./games.css", import.meta.url).href; }
    catch (_) { link.href = "modules/games.css"; }
    document.head.appendChild(link);
  }

  // ---- Panel skeleton ----
  const overlay = document.createElement("div");
  overlay.className = "hg-overlay";
  overlay.hidden = true;
  overlay.innerHTML = `
  <div class="hg-card" role="dialog" aria-modal="true" aria-label="Games, music and wishing fountain">
    <div class="hg-head">
      <h2 class="hg-title">🎲 Nestwork game corner</h2>
      <button class="hg-close" data-act="close" aria-label="Close">✕</button>
    </div>
    <div class="hg-tabs" role="tablist">
      <button class="hg-tab" data-act="tab" data-tab="games" role="tab">🎮 Games</button>
      <button class="hg-tab" data-act="tab" data-tab="music" role="tab">🎵 Music</button>
      <button class="hg-tab" data-act="tab" data-tab="fountain" role="tab">⛲ Wishing fountain</button>
    </div>
    <section data-pane="games"></section>
    <section data-pane="music" hidden></section>
    <section data-pane="fountain" hidden></section>
  </div>`;
  document.body.appendChild(overlay);
  const pane = (name) => overlay.querySelector(`[data-pane="${name}"]`);
  let lastFocus = null;

  function open(which = "games") {
    tab = which;
    lastFocus = document.activeElement;
    overlay.hidden = false;
    if (tab === "games") { pasurReclaim(); pasurSend("list"); }
    renderAll();
    const closeBtn = overlay.querySelector(".hg-close");
    if (closeBtn) closeBtn.focus();
  }
  function close() {
    overlay.hidden = true;
    if (lastFocus && lastFocus.focus) try { lastFocus.focus(); } catch (_) {}
  }
  const isOpen = () => !overlay.hidden;
  function setTab(which) { tab = which; renderAll(); }
  function renderAll() {
    overlay.querySelectorAll(".hg-tab").forEach((el) =>
      el.classList.toggle("on", el.dataset.tab === tab));
    ["games", "music", "fountain"].forEach((name) => { pane(name).hidden = name !== tab; });
    if (tab === "games") renderGames();
    if (tab === "music") renderMusic();
    if (tab === "fountain") renderFountain();
    updateBadge();
  }

  // ---- Board rendering ----
  function boardHTML(kind, board, opts = {}) {
    const win = new Set(opts.winLine || []);
    const interactive = !!opts.interactive;
    if (kind === "ttt") {
      const cells = board.map((v, i) => {
        const cls = ["hg-cell-ttt", v === 1 ? "x" : v === 2 ? "o" : "",
          win.has(i) ? "win" : "", opts.lastMove === i ? "last" : ""].join(" ");
        const mark = v === 1 ? "✕" : v === 2 ? "○" : "";
        return `<button class="${cls}" data-cell="${i}" ${!interactive || v ? "disabled" : ""}
          aria-label="Cell ${i + 1}${v ? (v === 1 ? ", X" : ", O") : ""}">${mark}</button>`;
      }).join("");
      const line = opts.winLine && opts.winLine.length === 3 ? opts.winLine : null;
      const strike = line ? `<span class="hg-ttt-strike s${line.join("")}" aria-hidden="true"></span>` : "";
      return `<div class="hg-board-ttt" role="grid" aria-label="Tic-tac-toe board">${cells}${strike}</div>`;
    }
    const cols = Array.from({ length: 7 }, (_, c) =>
      `<button class="hg-c4-col" data-col="${c}" ${!interactive || c4DropRow(board, c) < 0 ? "disabled" : ""}
        aria-label="Drop a disc in column ${c + 1}">▼</button>`).join("");
    const cells = board.map((v, i) => {
      const cls = ["hg-cell-c4", v === 1 ? "p1" : v === 2 ? "p2" : "",
        win.has(i) ? "win" : "", opts.lastMove === i ? "drop" : ""].join(" ");
      return `<button class="${cls}" data-col="${i % 7}" ${!interactive ? "disabled" : ""}
        aria-label="Column ${(i % 7) + 1}${v ? (v === 1 ? ", red disc" : ", yellow disc") : ""}"></button>`;
    }).join("");
    const nums = Array.from({ length: 7 }, (_, c) => `<span>${c + 1}</span>`).join("");
    return `<div class="hg-c4-wrap"><div class="hg-c4-cols">${cols}</div>
      <div class="hg-board-c4" role="grid" aria-label="Connect Four board">${cells}</div>
      <div class="hg-c4-nums" aria-hidden="true">${nums}</div></div>`;
  }
  const chipHTML = (name, score, color, isTurn, markLabel) =>
    `<span class="hg-chip${isTurn ? " turn" : ""}"><span class="hg-dot" style="background:${color}"></span>${esc(name)}${markLabel ? ` (${markLabel})` : ""}: ${score}</span>`;

  function applyMove(board, kind, mark, cellOrCol) {
    if (kind === "ttt") {
      if (cellOrCol < 0 || cellOrCol > 8 || board[cellOrCol]) return -1;
      board[cellOrCol] = mark;
      return cellOrCol;
    }
    const row = c4DropRow(board, cellOrCol);
    if (row < 0) return -1;
    board[row * 7 + cellOrCol] = mark;
    return row * 7 + cellOrCol;
  }

  // ---- Games pane ----
  function renderGames() {
    const el = pane("games");
    const tbl = tableOf();
    const card = overlay.querySelector(".hg-card");
    if (card) card.classList.toggle("hg-wide",
      isTableKind(kindSel) || kindSel === "pasur" || !!(G && isTableKind(G.kind) && mode === "online"));
    const seg = `<div class="hg-seg" role="tablist" aria-label="Opponent type">
      <button data-act="mode" data-mode="online" class="${mode === "online" ? "on" : ""}">👥 With teammates</button>
      <button data-act="mode" data-mode="bot" class="${mode === "bot" ? "on" : ""}">🤖 Solo vs bots</button>
    </div>`;
    el.innerHTML = kindSel === "pasur" ? pasurHTML()
      : seg + (tbl && tbl.phase !== "idle" ? tableHTML(tbl)
      : mode === "online" ? onlineHTML() : botHTML());
    scheduleTableBots();
  }
  const KIND_CARDS = [
    { kind: "ludo", icon: "🎲", name: "Ludo", desc: "Race 4 tokens home. Capture rivals, hide on safe stars.", meta: "2-4 players · bots can fill seats" },
    { kind: "bg", icon: "♟️", name: "Backgammon", desc: "Roll, hit blots, build primes, bear off first.", meta: "2 players · gammon counts double" },
    { kind: "pasur", icon: "🃏", name: "Pasur · پاسور", desc: "بازی پاسور چهارنفرهٔ تیمی؛ کارت بگیر، سور بزن، تا ۶۲ امتیاز.", meta: "4 players · 2 teams · bots can fill seats" },
    { kind: "ttt", icon: "✕○", name: "Tic-tac-toe", desc: "Three in a row wins. A one-minute classic.", meta: "2 players" },
    { kind: "c4", icon: "🔴🟡", name: "Connect Four", desc: "Drop discs, connect four before your rival.", meta: "2 players" },
  ];
  function kindSeg() {
    return `<div class="hg-kind-grid" role="radiogroup" aria-label="Choose a game">
      ${KIND_CARDS.map((c) => `<button class="hg-kind-card k-${c.kind}${kindSel === c.kind ? " on" : ""}"
        data-act="kind" data-kind="${c.kind}" role="radio" aria-checked="${kindSel === c.kind}">
        <span class="hg-kind-art" aria-hidden="true"><span class="hg-kind-icon">${c.icon}</span>${kindSel === c.kind ? '<span class="hg-kind-check">✓</span>' : ""}</span><b>${c.name}</b>
        <span>${c.desc}</span><span class="hg-kind-meta">${c.meta}</span></button>`).join("")}
    </div>`;
  }
  const HOWTO = {
    ludo: `<ul>
      <li>Roll a <b>6</b> to bring a token out of your yard onto the track.</li>
      <li>Race around the board, up your colored home column, and land
        <b>exactly</b> on the center to finish a token. First to finish all 4 wins.</li>
      <li>Land on a rival token to <b>capture</b> it back to its yard — unless it sits
        on a ★ safe square or a colored start square.</li>
      <li>Rolling a 6, capturing, or bringing a token home grants an <b>extra roll</b>.
        Three 6s in a row forfeits the turn.</li>
      <li>Tap a glowing token, or use the move buttons under the board.</li></ul>`,
    bg: `<ul>
      <li>Move your 15 checkers around the board toward your home (bottom-right),
        then bear them off. First to bear off all 15 wins.</li>
      <li>Each die is a separate move; <b>doubles</b> give four moves. You must use
        both dice when you can (the higher one if only one fits).</li>
      <li>A point with 2+ opposing checkers is blocked. Land on a single opposing
        checker (a blot) to <b>hit</b> it onto the bar; it must re-enter before
        anything else moves.</li>
      <li>Bear off only when all your checkers are home; exact roll, or higher
        only from your highest occupied point.</li>
      <li>Win with the loser having borne off none = <b>gammon</b> (2 points);
        loser still on the bar or in your home = <b>backgammon</b> (3 points).</li>
      <li>Tap a glowing checker, then a highlighted point — or use the move buttons.
        Undo works within your turn.</li></ul>`,
    ttt: `<ul><li>Take turns placing ✕ and ○. First to make a row, column or
      diagonal of three wins.</li></ul>`,
    c4: `<ul><li>Drop discs into columns. First to connect four discs horizontally,
      vertically or diagonally wins.</li></ul>`,
  };
  const howtoHTML = (kind) =>
    `<details class="hg-howto"><summary>📖 How to play ${KIND_NAME[kind]}</summary>${HOWTO[kind]}</details>`;
  function confettiHTML() {
    if (reducedMotion()) return "";
    const colors = ["#ef6461", "#f4a259", "#e9c46a", "#2a9d8f", "#3e7bfa"];
    const bits = Array.from({ length: 46 }, (_, i) =>
      `<i class="${i % 5 === 4 ? "star" : i % 3 === 2 ? "ribbon" : ""}" style="left:${(hash01(99, i) * 96).toFixed(1)}%;background:${colors[i % colors.length]};
        animation-delay:${(hash01(7, i) * 0.7).toFixed(2)}s"></i>`).join("");
    return `<div class="hg-confetti" aria-hidden="true">${bits}</div>`;
  }
  const winHeroHTML = (title, sub = "") =>
    `<div class="hg-win-hero" role="status"><span class="hg-win-trophy" aria-hidden="true">🏆</span>
      <b>${title}</b>${sub ? `<span>${sub}</span>` : ""}</div>`;
  // 18: classify a move-button label for its colored badge/stripe.
  const moveKind = (txt) => /capture|hit!/i.test(txt) ? "hit"
    : /home|off 🏁/i.test(txt) ? "home" : /safe|enters/i.test(txt) ? "safe" : "move";
  const DIE_PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8],
    5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
  function dieHTML(value, cls = "") {
    const pips = DIE_PIPS[value] || [];
    const cells = Array.from({ length: 9 }, (_, i) =>
      `<i class="${pips.includes(i) ? `on${value === 1 ? " red" : ""}` : ""}"></i>`).join("");
    return `<span class="hg-die ${cls}${value === 6 ? " six" : ""}" role="img" aria-label="Die showing ${value || "nothing yet"}">${cells}</span>`;
  }
  function createFormHTML(note = "") {
    if (isTableKind(kindSel)) {
      const offline = myId() == null;
      const peers = peersList();
      return `${note ? `<p class="hg-sub">${note}</p>` : ""}
        ${kindSeg()}
        <div class="hg-actions">
          <button class="hg-btn primary" data-act="create-table" ${offline ? "disabled" : ""}>
            ${kindSel === "ludo" ? "🎲 Open a Ludo table (2-4 players)" : "♟️ Open a Backgammon table"}</button>
        </div>
        <p class="hg-sub">${offline
          ? "You need to be connected to the office for table games; try solo vs bots meanwhile 🤖"
          : kindSel === "ludo"
            ? `Teammates join your table from the 🎲 dock button; you start when 2-4 are seated${peers.length ? "" : " (nobody else is online — bots can fill the seats)"}.`
            : `One teammate joins your table from the 🎲 dock button, then you start.${peers.length ? "" : " Nobody else is online — you can add a bot instead."}`}</p>
        ${howtoHTML(kindSel)}`;
    }
    const peers = peersList();
    if (inviteToSel && !peers.some((p) => String(p.id) === String(inviteToSel))) inviteToSel = "";
    const opts = [`<option value="">🌐 Open invite (anyone can join)</option>`]
      .concat(peers.map((p) =>
        `<option value="${esc(p.id)}" ${String(p.id) === String(inviteToSel) ? "selected" : ""}>👤 ${esc(p.name || "Teammate")}</option>`))
      .join("");
    const offline = myId() == null;
    return `${note ? `<p class="hg-sub">${note}</p>` : ""}
      ${kindSeg()}
      <div class="hg-row">
        <label class="hg-label" for="hg-invite-to">Invite:</label>
        <select class="hg-select" id="hg-invite-to" data-field="inviteTo">${opts}</select>
      </div>
      <div class="hg-actions">
        <button class="hg-btn primary" data-act="create-invite" ${offline ? "disabled" : ""}>📩 Send ${KIND_NAME[kindSel]} invite</button>
      </div>
      <p class="hg-sub">${offline
        ? "You need to be connected to the office for two-player games; try the bot meanwhile 🤖"
        : peers.length
          ? "Send the invite; your teammate accepts it from the 🎲 dock button or the game table."
          : "Nobody else is online right now; leave an open invite or warm up against the bot 🤖"}</p>
      ${howtoHTML(kindSel)}`;
  }
  function onlineHTML() {
    const me = myId(), mark = myMark();
    if (!G || G.phase === "idle") {
      return createFormHTML(G && G.msg ? esc(G.msg) : "");
    }
    const kindName = KIND_NAME[G.kind];
    if (G.phase === "invite") {
      const expired = inviteExpired();
      const mine = String(G.hostId) === String(me);
      const targetedToMe = G.inviteTo != null && String(G.inviteTo) === String(me);
      const eligible = !expired && !mine && me != null && (G.inviteTo == null || targetedToMe);
      if (expired) {
        return `<p class="hg-status">⏰ That ${kindName} invite expired</p>` + createFormHTML();
      }
      if (mine) {
        return `<p class="hg-status">📩 ${kindName} invite sent…</p>
          <p class="hg-sub">${G.inviteToName ? `Waiting for ${esc(G.inviteToName)}` : "Waiting for someone to accept"};
          you can close this panel, we will let you know when they join.</p>
          <div class="hg-actions"><button class="hg-btn warn" data-act="end-game">Cancel invite</button></div>`;
      }
      if (eligible && dismissedInvite !== G.gameId) {
        return `<p class="hg-status">🎮 ${esc(G.hostName)} invited you to ${kindName}!</p>
          <p class="hg-sub">${targetedToMe ? "This invite is just for you." : "It is an open invite; the first to accept starts the game."}</p>
          <div class="hg-actions">
            <button class="hg-btn primary" data-act="accept-invite">✅ Accept and play</button>
            <button class="hg-btn" data-act="decline-invite">Decline</button>
          </div>`;
      }
      if (eligible && dismissedInvite === G.gameId) {
        return `<p class="hg-status">You declined ${esc(G.hostName)}'s invite</p>
          <div class="hg-actions"><button class="hg-btn" data-act="undismiss-invite">Show it again</button></div>`;
      }
      return `<p class="hg-status">📩 ${esc(G.hostName)} is waiting for a ${kindName} opponent</p>
        <p class="hg-sub">${G.inviteToName ? `The invite was sent to ${esc(G.inviteToName)}.` : ""}
        While it is open you cannot start another game; try the bot or hang tight.</p>`;
    }
    // playing / done
    const hostTurn = G.phase === "playing" && G.turn === 1;
    const guestTurn = G.phase === "playing" && G.turn === 2;
    const scores = `<div class="hg-scores">
      ${chipHTML(G.hostName, G.scores[1] || 0, "#ef6461", hostTurn, G.kind === "ttt" ? "✕" : "red")}
      ${chipHTML(G.guestName || "Opponent", G.scores[2] || 0, "#e9c46a", guestTurn, G.kind === "ttt" ? "○" : "yellow")}
      <span class="hg-chip">🤝 Draws: ${G.scores.draw || 0}</span>
      <span class="hg-chip">Round ${G.round || 1}</span>
    </div>`;
    let status = "";
    if (G.phase === "done") {
      if (G.winner === 3) status = "🤝 It's a draw! What a close game";
      else {
        const wName = G.winner === 1 ? G.hostName : G.guestName;
        status = mark && G.winner === mark ? "🎉 You win! Well played" : `🏆 ${esc(wName)} wins`;
      }
    } else if (opponentLeft && mark) status = "⚠️ Your opponent left the office";
    else if (mark && G.turn === mark) status = "🫵 Your turn";
    else if (mark) status = `⏳ ${esc(G.turn === 1 ? G.hostName : G.guestName)}'s turn`;
    else status = `👀 Watching ${esc(G.hostName)} vs ${esc(G.guestName)}; ${esc(G.turn === 1 ? G.hostName : G.guestName)} to move`;
    const interactive = G.phase === "playing" && mark && G.turn === mark && !opponentLeft;
    let actions = "";
    if (mark && G.phase === "done") {
      actions = `<button class="hg-btn primary" data-act="rematch">🔁 Play again (round ${(G.round || 1) + 1})</button>
        <button class="hg-btn" data-act="end-game">End game</button>`;
    } else if (mark && G.phase === "playing") {
      if (opponentLeft) {
        actions = `<button class="hg-btn primary" data-act="continue-bot">🤖 Finish this game vs the bot</button>
          <button class="hg-btn" data-act="end-game">End game</button>`;
      } else if (G.rematchReq && String(G.rematchReq) !== String(me)) {
        actions = `<span class="hg-label">Your opponent wants a restart:</span>
          <button class="hg-btn primary" data-act="rematch">Accept and restart</button>
          <button class="hg-btn" data-act="end-game">End game</button>`;
      } else {
        actions = `<button class="hg-btn" data-act="rematch-req" ${G.rematchReq ? "disabled" : ""}>
            ${G.rematchReq ? "Restart request sent…" : "🔁 Request restart"}</button>
          <button class="hg-btn" data-act="continue-bot">🤖 Continue vs bot</button>
          <button class="hg-btn warn" data-act="end-game">End game</button>`;
      }
    }
    return `${G.phase === "done" && mark && G.winner === mark ? confettiHTML() : ""}
      ${G.phase === "done" ? winHeroHTML(status, `Final score ${G.scores[1] || 0} – ${G.scores[2] || 0} · round ${G.round || 1}`)
        : `<p class="hg-status" aria-live="polite">${status}</p>`}${scores}
      ${boardHTML(G.kind, G.board, { winLine: G.winLine, lastMove: G.lastMove, interactive })}
      ${actions ? `<div class="hg-actions">${actions}</div>` : ""}
      ${!mark ? `<p class="hg-sub">A two-player game is in progress; you can send an invite once it ends.</p>` : ""}`;
  }
  function botHTML() {
    if (isTableKind(kindSel)) {
      const botSeg = kindSel === "ludo" ? `<div class="hg-row"><span class="hg-label">Bot opponents:</span>
        <div class="hg-seg" style="flex:1;margin:0">
          ${[1, 2, 3].map((n) => `<button data-act="ludo-bots" data-n="${n}"
            class="${ludoBotCount === n ? "on" : ""}">${n} bot${n > 1 ? "s" : ""}</button>`).join("")}
        </div></div>` : "";
      return `${kindSeg()}${botSeg}
        <div class="hg-actions"><button class="hg-btn primary" data-act="table-solo-start">
          ${kindSel === "ludo" ? "🎲 Play Ludo vs bots" : "♟️ Play Backgammon vs the bot"}</button></div>
        <p class="hg-sub">Solo friendly, no connection needed. Scores carry across rounds.</p>
        ${howtoHTML(kindSel)}`;
    }
    const levelSeg = `<div class="hg-row"><span class="hg-label">Bot level:</span>
      <div class="hg-seg" style="flex:1;margin:0">
        ${["Easy 🌱", "Medium ⚖️", "Hard 🔥"].map((n, i) =>
          `<button data-act="bot-level" data-level="${i}" class="${botLevel === i ? "on" : ""}">${n}</button>`).join("")}
      </div></div>`;
    if (!B) {
      return `${kindSeg()}${levelSeg}
        <div class="hg-actions"><button class="hg-btn primary" data-act="bot-start">🤖 Play against the bot</button></div>
        <p class="hg-sub">Solo friendly; scores carry across rounds and the starting player alternates.</p>`;
    }
    const myTurn = !B.winner && B.turn === B.myMark && !B.thinking;
    let status;
    if (B.winner === 3) status = "🤝 It's a draw!";
    else if (B.winner === B.myMark) status = "🎉 You beat the bot! Well played";
    else if (B.winner === B.botMark) status = "🤖 The bot wins; one more round?";
    else if (B.thinking) status = "🤖 The bot is thinking…";
    else status = myTurn ? "🫵 Your turn" : "⏳ Bot's turn";
    return `${B.winner === B.myMark ? confettiHTML() : ""}
      ${B.winner ? winHeroHTML(status, `You ${B.scores.me} – ${B.scores.bot} Bot · round ${B.round}`)
        : `<p class="hg-status" aria-live="polite">${status}</p>`}
      <div class="hg-scores">
        ${chipHTML(myName(), B.scores.me, B.myMark === 1 ? "#ef6461" : "#e9c46a", myTurn, B.kind === "ttt" ? (B.myMark === 1 ? "✕" : "○") : (B.myMark === 1 ? "red" : "yellow"))}
        ${chipHTML("Bot", B.scores.bot, B.botMark === 1 ? "#ef6461" : "#e9c46a", !B.winner && B.turn === B.botMark, B.kind === "ttt" ? (B.botMark === 1 ? "✕" : "○") : (B.botMark === 1 ? "red" : "yellow"))}
        <span class="hg-chip">🤝 Draws: ${B.scores.draw}</span>
        <span class="hg-chip">Round ${B.round}</span>
      </div>
      ${boardHTML(B.kind, B.board, { winLine: B.winLine, lastMove: B.lastMove, interactive: myTurn })}
      ${levelSeg}
      <div class="hg-actions">
        <button class="hg-btn primary" data-act="bot-rematch">🔁 Play again</button>
        <button class="hg-btn" data-act="bot-new">New game</button>
      </div>`;
  }

  // ---- Multiplayer actions ----
  function pushGame(patch) {
    G = { ...G, ...patch, seq: (G.seq || 0) + 1, ts: Date.now() };
    sendSync("game", G);
    if (isOpen() && tab === "games") renderGames();
    updateBadge();
  }
  function createInvite() {
    if (myId() == null) { toast("You need to be connected for two-player games; try the bot 🤖"); return; }
    const target = peersList().find((p) => String(p.id) === String(inviteToSel));
    G = {
      v: 1, gameId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      kind: kindSel, phase: "invite",
      hostId: myId(), hostName: myName(), guestId: null, guestName: "",
      inviteTo: target ? target.id : null, inviteToName: target ? (target.name || "") : "",
      turn: 1, starter: 1, board: emptyBoard(kindSel), winner: 0, winLine: [], lastMove: -1,
      scores: { 1: 0, 2: 0, draw: 0 }, round: 1, rematchReq: null, msg: "",
      seq: 1, ts: Date.now(),
    };
    opponentLeft = false;
    sendSync("game", G);
    sfx("ding");
    toast(target ? `📩 ${KIND_NAME[kindSel]} invite sent to ${target.name || "your teammate"}`
      : `📩 Open ${KIND_NAME[kindSel]} invite posted`);
    if (isOpen() && tab === "games") renderGames();
  }
  function acceptInvite() {
    if (!G || G.phase !== "invite" || inviteExpired()) return;
    opponentLeft = false;
    pushGame({ guestId: myId(), guestName: myName(), phase: "playing",
      board: emptyBoard(G.kind), turn: G.starter || 1, winner: 0, winLine: [], lastMove: -1 });
    sfx("ding");
    toast(`🎮 ${KIND_NAME[G.kind]} with ${G.hostName} has started`);
  }
  function declineInvite() {
    if (!G || G.phase !== "invite") return;
    if (G.inviteTo != null && String(G.inviteTo) === String(myId())) {
      pushGame({ phase: "idle", msg: `${myName()} declined the ${KIND_NAME[G.kind]} invite.` });
    } else {
      dismissedInvite = G.gameId;
      if (isOpen() && tab === "games") renderGames();
      updateBadge();
    }
  }
  function endGame(msg) {
    if (!G) return;
    pushGame({ phase: "idle", rematchReq: null,
      msg: msg || `The ${KIND_NAME[G.kind]} game has ended.` });
    opponentLeft = false;
  }
  function moveOnline(cellOrCol) {
    const mark = myMark();
    if (!G || G.phase !== "playing" || !mark || G.turn !== mark || opponentLeft) return;
    const board = [...G.board];
    const idx = applyMove(board, G.kind, mark, cellOrCol);
    if (idx < 0) return;
    const winner = winnerOf(G.kind, board);
    const scores = { ...G.scores };
    if (winner === 1 || winner === 2) scores[winner] = (scores[winner] || 0) + 1;
    if (winner === 3) scores.draw = (scores.draw || 0) + 1;
    pushGame({ board, lastMove: idx, winner,
      winLine: winner === 1 || winner === 2 ? winLineOf(G.kind, board) : [],
      phase: winner ? "done" : "playing",
      turn: winner ? G.turn : (mark === 1 ? 2 : 1), rematchReq: null, scores });
    sfx(winner === mark ? "win" : winner === 3 ? "draw" : "move");
    if (winner === mark) toast("🎉 You win! Score saved");
  }
  function rematchOnline() {
    if (!G || !myMark()) return;
    const starter = (G.starter || 1) === 1 ? 2 : 1;
    opponentLeft = false;
    pushGame({ phase: "playing", board: emptyBoard(G.kind), winner: 0, winLine: [],
      lastMove: -1, round: (G.round || 1) + 1, starter, turn: starter, rematchReq: null });
    sfx("ding");
  }
  function continueWithBot() {
    const mark = myMark();
    if (!G || !mark || G.phase !== "playing") return;
    B = { kind: G.kind, board: [...G.board], myMark: mark, botMark: mark === 1 ? 2 : 1,
      turn: G.turn, winner: 0, winLine: [], lastMove: G.lastMove,
      scores: { me: G.scores[mark] || 0, bot: G.scores[mark === 1 ? 2 : 1] || 0, draw: G.scores.draw || 0 },
      round: G.round || 1, starter: G.starter || 1, thinking: false };
    endGame(`${myName()} continued the game against the bot 🤖`);
    mode = "bot";
    renderGames();
    maybeBotMove();
  }

  // ---- Ludo / Backgammon tables ----
  // One table at a time on the "game" sync channel, same whole-snapshot
  // pattern as tic-tac-toe: {kind, phase: invite(lobby)|playing|done|idle,
  // players:[{id,name,bot,seat,left}], state, scores:[], round, hostId}.
  // Solo-vs-bots tables (T) use the identical shape locally. The host's
  // client drives bot turns online; everyone else just renders snapshots.
  const TABLE_MAX = { ludo: 4, bg: 2 };
  const BOT_NAMES = ["Bot Ruby", "Bot Sage", "Bot Amber", "Bot Sky"];
  const cloneJSON = (v) => JSON.parse(JSON.stringify(v));
  const tableExpired = (tbl) => tbl && tbl.phase === "invite" &&
    Date.now() - (tbl.ts || 0) > 10 * 60 * 1000;
  const isOnlineTable = (tbl) => !!tbl && tbl !== T && !!G && tbl.gameId === G.gameId;
  const canDriveTable = (tbl) => tbl === T || String(tbl.hostId) === String(myId());

  function commitTable(tbl, patch = {}) {
    // Score a finished game exactly once.
    const st = tbl.state;
    if (tbl.phase === "playing" && st && st.phase === "done" && st.winner >= 0 && !tbl.scored) {
      tbl.phase = "done";
      tbl.scored = true;
      const points = tbl.kind === "bg"
        ? { win: 1, gammon: 2, backgammon: 3, forfeit: 1 }[st.result] || 1 : 1;
      tbl.scores = [...(tbl.scores || [])];
      tbl.scores[st.winner] = (tbl.scores[st.winner] || 0) + points;
      patch = { ...patch, phase: "done", scored: true, scores: tbl.scores };
      const mine = myTableIndex(tbl) === st.winner;
      sfx(mine ? "win" : "lose");
      if (isOnlineTable(tbl)) {
        toast(mine ? `🎉 You win at ${KIND_NAME[tbl.kind]}!`
          : `🏆 ${tableNames(tbl)[st.winner]} wins at ${KIND_NAME[tbl.kind]}`);
      }
    }
    if (isOnlineTable(tbl)) {
      pushGame({ state: tbl.state, players: tbl.players, ...patch });
    } else {
      T = { ...tbl, ...patch, seq: (tbl.seq || 0) + 1, ts: Date.now() };
      if (isOpen() && tab === "games") renderGames();
    }
    scheduleTableBots();
  }
  function snapshotPrev(tbl) {
    prevTableState = tbl.state ? cloneJSON(tbl.state) : null;
    prevTableKind = tbl.kind;
  }

  function createTable() {
    if (myId() == null) { toast("You need to be connected for table games; try solo vs bots 🤖"); return; }
    G = {
      v: 1, gameId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
      kind: kindSel, phase: "invite",
      hostId: myId(), hostName: myName(), guestId: null, guestName: "",
      inviteTo: null, inviteToName: "",
      players: [{ id: myId(), name: myName(), bot: false, seat: 0, left: false }],
      state: null, scores: [0], round: 1, scored: false,
      turn: 1, starter: 1, board: [], winner: 0, winLine: [], lastMove: -1,
      rematchReq: null, msg: "", seq: 1, ts: Date.now(),
    };
    opponentLeft = false;
    sendSync("game", G);
    sfx("ding");
    toast(kindSel === "ludo"
      ? "🎲 Ludo table open — teammates can join from the 🎲 dock button"
      : "♟️ Backgammon table open — a teammate can join from the 🎲 dock button");
    if (isOpen() && tab === "games") renderGames();
    updateBadge();
  }
  function joinTable() {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "invite" || tableExpired(tbl) || myId() == null) return;
    if (tbl.players.length >= TABLE_MAX[tbl.kind]) { toast("That table is full"); return; }
    if (myTableIndex(tbl) >= 0) return;
    tbl.players = [...tbl.players,
      { id: myId(), name: myName(), bot: false, seat: tbl.players.length, left: false }];
    tbl.scores = [...(tbl.scores || []), 0];
    sfx("ding");
    commitTable(tbl, { players: tbl.players, scores: tbl.scores });
    toast(`🪑 You took a seat at the ${KIND_NAME[tbl.kind]} table`);
  }
  function addTableBot() {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "invite" || !canDriveTable(tbl)) return;
    if (tbl.players.length >= TABLE_MAX[tbl.kind]) return;
    const botIdx = tbl.players.filter((p) => p.bot).length;
    tbl.players = [...tbl.players, { id: `bot-${tbl.gameId || "solo"}-${botIdx}`,
      name: BOT_NAMES[botIdx % BOT_NAMES.length], bot: true,
      seat: tbl.players.length, left: false }];
    tbl.scores = [...(tbl.scores || []), 0];
    commitTable(tbl, { players: tbl.players, scores: tbl.scores });
  }
  function leaveSeat() {
    const tbl = tableOf();
    const me = myTableIndex(tbl);
    if (!tbl || me < 0 || tbl.phase !== "invite") return;
    if (String(tbl.hostId) === String(myId())) { endTable(); return; }
    tbl.players = tbl.players.filter((_, i) => i !== me);
    tbl.scores = (tbl.scores || []).filter((_, i) => i !== me);
    commitTable(tbl, { players: tbl.players, scores: tbl.scores });
  }
  function startTable(force = false) {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "invite" || (!force && !canDriveTable(tbl))) return;
    if (tbl.players.length < 2) { toast("You need at least 2 players to start"); return; }
    if (tbl.kind === "ludo") {
      const seats = ludoSeatsFor(tbl.players.length);
      tbl.players = tbl.players.map((p, i) => ({ ...p, seat: seats[i], left: false }));
      tbl.state = createLudo(tbl.players.length);
    } else {
      tbl.players = tbl.players.map((p, i) => ({ ...p, seat: i, left: false }));
      tbl.state = createBackgammon(0);
    }
    tbl.phase = "playing";
    tbl.scored = false;
    bgSelected = null; bgUndoStack = [];
    prevTableState = null;
    sfx("ding");
    commitTable(tbl, { phase: "playing", players: tbl.players, state: tbl.state, scored: false });
    toast(`🎮 ${KIND_NAME[tbl.kind]} started — ${tableNames(tbl)[tbl.state.turn]} rolls first`);
  }
  function soloStartTable() {
    const players = [{ id: "me", name: myName(), bot: false, seat: 0, left: false }];
    const bots = kindSel === "ludo" ? ludoBotCount : 1;
    for (let i = 0; i < bots; i++) {
      players.push({ id: `bot-${i}`, name: BOT_NAMES[i % BOT_NAMES.length],
        bot: true, seat: i + 1, left: false });
    }
    T = { v: 1, gameId: `solo-${Date.now().toString(36)}`, kind: kindSel,
      phase: "invite", hostId: "me", players, state: null,
      scores: players.map(() => 0), round: 1, scored: false, seq: 1, ts: Date.now() };
    startTable();
  }
  function endTable(msg) {
    const tbl = tableOf();
    if (!tbl) return;
    tableToken++;
    if (mode === "bot") { T = null; renderGames(); return; }
    pushGame({ phase: "idle", state: null, players: [], rematchReq: null,
      msg: msg || `The ${KIND_NAME[tbl.kind]} table has closed.` });
  }
  function rematchTable() {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "done" || myTableIndex(tbl) < 0) return;
    let players = tbl.players.filter((p) => !p.left);
    const scores = (tbl.scores || []).filter((_, i) => !tbl.players[i].left);
    // Refill empty seats with bots so a rematch is always possible.
    while (players.length < 2) {
      const botIdx = players.filter((p) => p.bot).length;
      players.push({ id: `bot-${tbl.gameId}-${botIdx}-${tbl.round}`,
        name: BOT_NAMES[botIdx % BOT_NAMES.length], bot: true, seat: players.length, left: false });
      scores.push(0);
    }
    tbl.players = players;
    tbl.scores = scores;
    tbl.round = (tbl.round || 1) + 1;
    if (mode === "online" && !players.some((p) => String(p.id) === String(tbl.hostId))) {
      tbl.hostId = myId(); tbl.hostName = myName();
    }
    tbl.phase = "invite";
    startTable(true); // any seated player may start the rematch
    // Rotate who rolls first each round.
    const first = (tbl.round - 1) % tbl.players.length;
    if (first !== 0 && tbl.state) {
      tbl.state.turn = tbl.kind === "bg" ? first % 2 : first;
      commitTable(tbl, { state: tbl.state, round: tbl.round, hostId: tbl.hostId });
    } else {
      commitTable(tbl, { round: tbl.round, hostId: tbl.hostId });
    }
  }
  function leaveTable() {
    const tbl = tableOf();
    const me = myTableIndex(tbl);
    if (!tbl || me < 0) return;
    if (tbl.phase === "invite") { leaveSeat(); return; }
    if (tbl.phase !== "playing") return;
    snapshotPrev(tbl);
    tbl.players = tbl.players.map((p, i) => i === me ? { ...p, left: true } : p);
    if (tbl.kind === "ludo") applyLudoLeave(tbl.state, me);
    else applyBgLeave(tbl.state, me);
    commitTable(tbl, { players: tbl.players });
    toast("👋 You left the table; you can keep watching");
  }
  function skipTableTurn() {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "playing" || !canDriveTable(tbl)) return;
    const st = tbl.state;
    if (tbl.players[st.turn]?.bot) return;
    snapshotPrev(tbl);
    if (tbl.kind === "ludo") {
      st.phase = "roll"; st.dice = 0; st.sixStreak = 0; st.lastEvent = "skipped";
      for (let k = 1; k <= st.players.length; k++) {
        const i = (st.turn + k) % st.players.length;
        if (!st.players[i].left) { st.turn = i; break; }
      }
    } else {
      st.phase = "roll"; st.diceLeft = []; st.lastEvent = "skipped";
      st.turn = 1 - st.turn;
    }
    bgSelected = null; bgUndoStack = [];
    commitTable(tbl, {});
  }

  const rollDie = () => 1 + ((Math.random() * 6) | 0);
  function rollTable() {
    const tbl = tableOf();
    if (!tbl || tbl.phase !== "playing") return;
    const st = tbl.state;
    if (st.phase !== "roll" || myTableIndex(tbl) !== st.turn) return;
    snapshotPrev(tbl);
    bgSelected = null; bgUndoStack = [];
    if (tbl.kind === "ludo") applyLudoRoll(st, rollDie());
    else applyBgRoll(st, rollDie(), rollDie());
    sfx("dice");
    if (st.lastEvent === "no-move" || st.lastEvent === "three-sixes") sfx("lose");
    commitTable(tbl, {});
  }
  function ludoMoveTable(tokenIdx) {
    const tbl = tableOf();
    if (!tbl || tbl.kind !== "ludo" || tbl.phase !== "playing") return;
    if (myTableIndex(tbl) !== tbl.state.turn) return;
    snapshotPrev(tbl);
    const res = applyLudoMove(tbl.state, tokenIdx);
    if (!res.ok) return;
    sfx(res.captured?.length ? "capture" : res.to === 56 ? "win"
      : res.from === -1 ? "enter" : "move");
    commitTable(tbl, {});
  }
  function bgMoveTable(move) {
    const tbl = tableOf();
    if (!tbl || tbl.kind !== "bg" || tbl.phase !== "playing") return;
    if (myTableIndex(tbl) !== tbl.state.turn) return;
    snapshotPrev(tbl);
    bgUndoStack.push(cloneJSON(tbl.state));
    const res = applyBgMove(tbl.state, move);
    if (!res.ok) { bgUndoStack.pop(); return; }
    bgSelected = null;
    sfx(res.hit ? "capture" : move.to === 24 ? "enter" : "move");
    if (tbl.state.phase === "roll" || tbl.state.phase === "done") bgUndoStack = [];
    commitTable(tbl, {});
  }
  function bgSelectPoint(point) {
    const tbl = tableOf();
    if (!tbl || tbl.kind !== "bg" || tbl.phase !== "playing") return;
    const st = tbl.state;
    if (st.phase !== "move" || myTableIndex(tbl) !== st.turn) return;
    const legal = bgLegalMoves(st);
    // Tapping a destination completes the move; tapping a source selects it.
    if (bgSelected != null) {
      const dest = legal.filter((m) => m.from === bgSelected && m.to === point);
      if (dest.length) { bgMoveTable(dest[0]); return; }
    }
    if (legal.some((m) => m.from === point)) {
      bgSelected = bgSelected === point ? null : point;
      // One legal destination: play it straight away.
      const dests = legal.filter((m) => m.from === point);
      if (bgSelected != null && new Set(dests.map((m) => m.to)).size === 1) {
        bgMoveTable(dests[0]); return;
      }
      renderGames();
    }
  }
  function undoBgMove() {
    const tbl = tableOf();
    if (!tbl || tbl.kind !== "bg" || !bgUndoStack.length) return;
    if (myTableIndex(tbl) !== tbl.state.turn) return;
    snapshotPrev(tbl);
    tbl.state = bgUndoStack.pop();
    bgSelected = null;
    sfx("move2");
    commitTable(tbl, { state: tbl.state });
  }

  // Bot driver: one visible step at a time so spectators can follow.
  function scheduleTableBots() {
    clearTimeout(tableTimer);
    const candidates = [G && isTableKind(G.kind) ? G : null, T].filter(Boolean);
    const tbl = candidates.find((c) => c.phase === "playing" && c.state &&
      c.state.phase !== "done" && canDriveTable(c) && c.players[c.state.turn]?.bot);
    if (!tbl) return;
    const current = tbl.players[tbl.state.turn];
    if (!current || !current.bot) return;
    const token = ++tableToken;
    const gameId = tbl.gameId;
    tableTimer = setTimeout(() => {
      if (token !== tableToken) return;
      const live = tbl === T ? T : G;
      if (!live || live.gameId !== gameId || live.phase !== "playing") return;
      const st = live.state;
      if (!live.players[st.turn]?.bot) return;
      snapshotPrev(live);
      if (live.kind === "ludo") {
        if (st.phase === "roll") { applyLudoRoll(st, rollDie()); sfx("dice"); }
        else {
          const pick = chooseLudoBotMove(st, st.turn, st.dice);
          const res = applyLudoMove(st, pick);
          if (res.ok) sfx(res.captured?.length ? "capture" : "move2");
        }
      } else {
        if (st.phase === "roll") { applyBgRoll(st, rollDie(), rollDie()); sfx("dice"); }
        else {
          const seq = chooseBgBotSequence(st);
          if (seq.length) {
            const res = applyBgMove(st, seq[0]);
            if (res.ok) sfx(res.hit ? "capture" : "move2");
          }
        }
      }
      commitTable(live, {});
    }, reducedMotion() ? 300 : 780);
  }

  function tableEventText(tbl) {
    const st = tbl.state;
    if (!st || !st.lastEvent) return "";
    const names = tableNames(tbl);
    const lm = st.lastMove;
    if (tbl.kind === "ludo") {
      switch (st.lastEvent) {
        case "capture": return `⚔️ ${names[lm.player]} captured ${lm.captured.map((c) => names[c.player]).join(", ")} — extra roll!`;
        case "extra-turn": return `✨ ${names[lm.player]} rolls again`;
        case "three-sixes": return `🚫 Three 6s in a row — ${names[(st.turn + st.players.length - 1) % st.players.length]} forfeits the turn`;
        case "no-move": return `😬 No legal move — turn passes`;
        case "no-move-six": return `😬 No legal move, but a 6 earns another roll`;
        case "left": return `👋 A player left the table`;
        case "skipped": return `⏭️ Turn skipped by the host`;
        case "win": return `🏆 ${names[st.winner]} brought all four tokens home!`;
        case "win-forfeit": return `🏆 ${names[st.winner]} wins — everyone else left`;
        default: return "";
      }
    }
    switch (st.lastEvent) {
      case "hit": return `⚔️ ${names[lm.player]} hit a blot — it's on the bar!`;
      case "doubles": return `🎲 Doubles! ${names[st.turn]} gets four moves`;
      case "no-move": return `😬 No legal move — turn passes`;
      case "skipped": return `⏭️ Turn skipped by the host`;
      case "gammon": return `🏆 Gammon! ${names[st.winner]} wins 2 points`;
      case "backgammon": return `🏆 Backgammon! ${names[st.winner]} wins 3 points`;
      case "win": return `🏆 ${names[st.winner]} bore off all 15 checkers!`;
      case "forfeit": return `🏆 ${names[st.winner]} wins by forfeit`;
      default: return "";
    }
  }

  function tablePlayersHTML(tbl) {
    const st = tbl.state;
    const me = myTableIndex(tbl);
    return `<div class="hg-players">${tbl.players.map((p, i) => {
      const isTurn = tbl.phase === "playing" && st && st.turn === i;
      let dot, small;
      if (tbl.kind === "ludo") {
        const seat = LUDO_SEATS[p.seat ?? i] || LUDO_SEATS[0];
        dot = seat.color;
        const sp = st?.players[i];
        small = sp ? `🏠 ${ludoFinished(sp)}/4 home · ⚔️ ${sp.captures} · ★ ${tbl.scores?.[i] || 0}` : `★ ${tbl.scores?.[i] || 0}`;
        const pct = sp ? Math.round((ludoProgressScore(sp) / 224) * 100) : 0;
        return `<span class="hg-player${isTurn ? " turn" : ""}${p.left ? " left" : ""}" style="--seat:${dot}">
          ${isTurn ? '<span class="hg-turn-tag">TURN</span>' : ""}
          <span class="hg-dot" style="background:${dot}"></span>${esc(p.name)}${i === me ? " (you)" : ""}${p.left ? " 👋" : ""}
          <small>${small}</small>
          <span class="hg-progress"><i style="width:${pct}%;background:${dot}"></i></span></span>`;
      }
      dot = BG_PLAYERS[i].color;
      small = st ? `🏁 ${st.off[i]}/15 off · bar ${st.bar[i]} · ${bgPipCount(st, i)} pips · ★ ${tbl.scores?.[i] || 0}`
        : `★ ${tbl.scores?.[i] || 0}`;
      const pct = st ? Math.max(0, Math.min(100, Math.round((1 - bgPipCount(st, i) / 167) * 100))) : 0;
      return `<span class="hg-player${isTurn ? " turn" : ""}${p.left ? " left" : ""}" style="--seat:${dot === "#f7ecd9" ? "#b98d4f" : dot}">
        ${isTurn ? '<span class="hg-turn-tag">TURN</span>' : ""}
        <span class="hg-dot" style="background:${dot}"></span>${esc(p.name)}${i === me ? " (you)" : ""}${p.left ? " 👋" : ""}
        <small>${small}</small>
        <span class="hg-progress"><i style="width:${pct}%;background:${dot === "#f7ecd9" ? "#b98d4f" : dot}"></i></span></span>`;
    }).join("")}</div>`;
  }

  function tableLobbyHTML(tbl) {
    const me = myTableIndex(tbl);
    const max = TABLE_MAX[tbl.kind];
    const seatsPreview = tbl.kind === "ludo" ? ludoSeatsFor(max) : [0, 1];
    const expired = tableExpired(tbl);
    const rows = Array.from({ length: max }, (_, i) => {
      const p = tbl.players[i];
      const color = tbl.kind === "ludo"
        ? LUDO_SEATS[seatsPreview[i] ?? i].color : BG_PLAYERS[i].color;
      if (!p) return `<div class="hg-lobby-seat empty" style="--seat:${color}"><span class="hg-dot" style="background:${color}"></span>
        Empty seat<span class="hg-seat-tag">waiting<span class="hg-wait-dots"><i>.</i><i>.</i><i>.</i></span></span></div>`;
      const tag = String(p.id) === String(tbl.hostId) ? "👑 host" : p.bot ? "🤖 bot" : "🪑 player";
      return `<div class="hg-lobby-seat" style="--seat:${color}"><span class="hg-dot" style="background:${color}"></span>
        ${esc(p.name)}${i === me ? " (you)" : ""}
        <span class="hg-seat-tag">${tag}</span></div>`;
    }).join("");
    let actions = "";
    if (expired) {
      actions = `<p class="hg-turn-banner">⏰ This table invite expired</p>
        <div class="hg-actions">
          ${me >= 0 ? `<button class="hg-btn warn" data-act="table-end">Close table</button>` : ""}
          <button class="hg-btn primary" data-act="create-table">Open a new ${KIND_NAME[tbl.kind]} table</button>
        </div>`;
    } else if (canDriveTable(tbl) && mode === "online") {
      const ready = tbl.players.length >= 2;
      actions = `<div class="hg-actions">
          <button class="hg-btn primary" data-act="table-start" ${ready ? "" : "disabled"}>
            ▶ Start ${KIND_NAME[tbl.kind]} (${tbl.players.length}/${max} seated)</button>
          ${tbl.players.length < max ? `<button class="hg-btn" data-act="table-add-bot">🤖 Add a bot</button>` : ""}
          <button class="hg-btn warn" data-act="table-end">Close table</button>
        </div>
        <p class="hg-sub">${ready ? "Everyone seated? Start when ready — latecomers can spectate."
          : "Waiting for teammates to join from the 🎲 dock button, or add bots to fill seats."}</p>`;
    } else if (me >= 0) {
      actions = `<p class="hg-sub">You're seated. ${esc(tbl.hostName || "The host")} starts the game.</p>
        <div class="hg-actions"><button class="hg-btn" data-act="table-leave-seat">Leave seat</button></div>`;
    } else if (tbl.players.length < max) {
      actions = `<div class="hg-actions">
          <button class="hg-btn primary" data-act="table-join">🪑 Take a seat</button></div>
        <p class="hg-sub">${esc(tbl.hostName || "A teammate")} opened this table; join before it starts.</p>`;
    } else {
      actions = `<p class="hg-sub">This table is full; you can spectate once it starts.</p>`;
    }
    return `<p class="hg-turn-banner">${tbl.kind === "ludo" ? "🎲" : "♟️"} ${KIND_NAME[tbl.kind]} table · round ${tbl.round || 1}</p>
      <div class="hg-ready-meter" role="img" aria-label="${tbl.players.length} of ${max} seats filled">
        <i style="width:${Math.round((tbl.players.length / max) * 100)}%"></i>
        <span>${tbl.players.length}/${max} seated</span></div>
      <div class="hg-lobby-list">${rows}</div>${actions}${howtoHTML(tbl.kind)}`;
  }

  function tableHTML(tbl) {
    if (tbl.phase === "invite") return tableLobbyHTML(tbl);
    const st = tbl.state;
    const names = tableNames(tbl);
    const me = myTableIndex(tbl);
    const myTurn = tbl.phase === "playing" && me === st.turn;
    const animKey = `${tbl.gameId}:${tbl.seq || 0}:${tbl.phase}`;
    const animate = animKey !== lastAnimKey;
    const prev = animate && prevTableKind === tbl.kind ? prevTableState : null;
    lastAnimKey = animKey;

    let banner = "";
    if (tbl.phase === "done") {
      banner = me === st.winner ? "🎉 You win! Well played"
        : `🏆 ${esc(names[st.winner])} wins${tbl.kind === "bg" && st.result === "gammon" ? " a gammon" : tbl.kind === "bg" && st.result === "backgammon" ? " a backgammon" : ""}`;
    } else if (myTurn) {
      banner = st.phase === "roll" ? "🫵 Your turn — roll the dice" : "🫵 Your move";
    } else if (tbl.players[st.turn]?.bot) {
      banner = `🤖 ${esc(names[st.turn])} is playing…`;
    } else if (me >= 0) {
      banner = `⏳ ${esc(names[st.turn])}'s turn`;
    } else {
      banner = `👀 Spectating — ${esc(names[st.turn])} to move`;
    }
    const event = tableEventText(tbl);

    let board = "", controls = "";
    if (tbl.kind === "ludo") {
      const legal = myTurn && st.phase === "move"
        ? new Set(ludoLegalMoves(st, st.turn, st.dice)) : new Set();
      board = renderLudoBoard(st, { legal, myTurn, prev, dice: st.dice });
      const diceNote = st.dice === 6 ? "Six! Extra roll 🎉"
        : st.phase === "move" ? `Rolled ${st.dice} — tap a glowing token or its ghost ring`
        : st.dice ? `Rolled ${st.dice}` : "Your roll";
      const diceRow = `<div class="hg-dice-row hg-dice-tray">${st.dice ? dieHTML(st.dice, animate ? "tumble" : "") : ""}
        <span class="hg-dice-note">${diceNote}</span>
        ${myTurn && st.phase === "roll"
          ? `<button class="hg-btn primary hg-roll-btn" data-act="table-roll"><span class="hg-roll-die">🎲</span> Roll</button>` : ""}</div>`;
      const moveList = myTurn && st.phase === "move"
        ? `<div class="hg-move-list">${[...legal].map((ti) => {
            const txt = describeLudoMove(st, st.turn, ti, st.dice, names);
            return `<button class="hg-move-btn mk-${moveKind(txt)}" data-act="ludo-move" data-token="${ti}">
              <span class="hg-move-num">${ti + 1}</span>${esc(txt)}</button>`; }).join("")}</div>`
        : "";
      controls = diceRow + moveList;
    } else {
      const legal = myTurn && st.phase === "move" ? bgLegalMoves(st) : [];
      board = renderBgBoard(st, { flip: me === 1, legal, selected: bgSelected, myTurn, prev });
      let diceRow = "";
      if (st.dice[0]) {
        const total = st.dice[0] === st.dice[1] ? 4 : 2;
        const left = [...st.diceLeft];
        const faces = Array.from({ length: total }, () => st.dice[0] === st.dice[1] ? st.dice[0] : null);
        if (total === 2) { faces[0] = st.dice[0]; faces[1] = st.dice[1]; }
        const diceNote = st.dice[0] === st.dice[1] ? `Doubles ${st.dice[0]}s — four moves! 🎉`
          : st.phase === "move" ? `${st.diceLeft.length} move${st.diceLeft.length === 1 ? "" : "s"} left — tap a glowing checker`
          : `Rolled ${st.dice[0]} + ${st.dice[1]}`;
        diceRow = `<div class="hg-dice-row hg-dice-tray"><span class="hg-dice">${faces.map((f) => {
          const idx = left.indexOf(f);
          const spent = idx < 0;
          if (!spent) left.splice(idx, 1);
          return dieHTML(f, `${animate ? "tumble" : ""}${spent ? " spent" : ""}`);
        }).join("")}</span><span class="hg-dice-note">${diceNote}</span>
        ${myTurn && st.phase === "roll"
          ? `<button class="hg-btn primary hg-roll-btn" data-act="table-roll"><span class="hg-roll-die">🎲</span> Roll dice</button>` : ""}</div>`;
      } else if (myTurn && st.phase === "roll") {
        diceRow = `<div class="hg-dice-row hg-dice-tray"><span class="hg-dice-note">Your roll</span>
          <button class="hg-btn primary hg-roll-btn" data-act="table-roll"><span class="hg-roll-die">🎲</span> Roll dice</button></div>`;
      }
      const moveList = myTurn && st.phase === "move"
        ? `<div class="hg-move-list">${legal
            .filter((m) => bgSelected == null || m.from === bgSelected)
            .map((m) => { const txt = describeBgMove(st, m);
              return `<button class="hg-move-btn mk-${moveKind(txt)}" data-act="bg-move"
              data-from="${m.from}" data-to="${m.to}" data-die="${m.die}">
              <span class="hg-move-num">${m.die}</span>${esc(txt)}</button>`; }).join("")}</div>`
        : "";
      controls = diceRow + moveList;
    }

    let actions = "";
    if (tbl.phase === "done") {
      actions = `<div class="hg-actions">
        ${me >= 0 ? `<button class="hg-btn primary hg-rematch-btn" data-act="table-rematch">🔁 Play again (round ${(tbl.round || 1) + 1})</button>` : ""}
        ${mode === "bot"
          ? `<button class="hg-btn" data-act="table-solo-clear">Change opponents</button>`
          : me >= 0 ? `<button class="hg-btn" data-act="table-end">Close table</button>` : ""}
      </div>
      ${tbl.kind === "ludo" && st.places?.length
        ? `<div class="hg-podium">${st.places.map((pi, i) =>
            `<span class="hg-podium-step p${i + 1}"><b>${["🥇", "🥈", "🥉", "4th"][i] || `${i + 1}th`}</b>${esc(names[pi])}<small>★ ${tbl.scores?.[pi] || 0}</small></span>`).join("")}</div>` : ""}`;
    } else {
      const bits = [];
      if (tbl.kind === "bg" && myTurn && bgUndoStack.length) {
        bits.push(`<button class="hg-btn" data-act="bg-undo">↩ Undo move</button>`);
      }
      if (mode === "online" && canDriveTable(tbl) && !tbl.players[st.turn]?.bot &&
          st.turn !== me) {
        bits.push(`<button class="hg-btn" data-act="table-skip">⏭️ Skip ${esc(names[st.turn])}'s turn</button>`);
      }
      if (me >= 0 && !tbl.players[me].left) {
        bits.push(`<button class="hg-btn warn" data-act="table-leave">Leave table</button>`);
      }
      if (mode === "bot") bits.push(`<button class="hg-btn" data-act="table-solo-clear">Quit game</button>`);
      if (bits.length) actions = `<div class="hg-actions">${bits.join("")}</div>`;
    }
    const turnColor = tbl.kind === "ludo"
      ? LUDO_SEATS[tbl.players[st.turn]?.seat ?? st.turn]?.color
      : (st.turn === 0 ? "#b98d4f" : "#5b3a29");
    const bannerHTML = tbl.phase === "done"
      ? winHeroHTML(banner, tbl.kind === "bg"
          ? `${names[0]} ${st.off[0]}/15 off · ${names[1]} ${st.off[1]}/15 off`
          : `Round ${tbl.round || 1} complete`)
      : `<p class="hg-turn-banner hg-banner-pill${myTurn ? " mine" : ""}" aria-live="polite" style="--seat:${turnColor}">
          <span class="hg-banner-dot"></span>${banner}${tbl.players[st.turn]?.bot && tbl.phase === "playing" ? '<span class="hg-wait-dots"><i>.</i><i>.</i><i>.</i></span>' : ""}</p>`;
    const eventCls = /capture|hit/i.test(st.lastEvent || "") ? " hit"
      : /win|gammon/i.test(st.lastEvent || "") ? " win" : "";
    let meter = "";
    if (tbl.phase !== "done" && tbl.kind === "ludo") {
      meter = `<div class="hg-race" role="img" aria-label="Race progress">${tbl.players.map((pl, i) => {
        const sp = st.players[i]; if (!sp) return "";
        const pct = Math.round((ludoProgressScore(sp) / 224) * 100);
        const col = LUDO_SEATS[pl.seat ?? i].color;
        return `<span class="hg-race-dot" style="left:${pct}%;background:${col}" title="${esc(pl.name)} ${pct}%"></span>`;
      }).join("")}<span class="hg-race-flag">🏁</span></div>`;
    } else if (tbl.phase !== "done" && tbl.kind === "bg") {
      const p0 = bgPipCount(st, 0), p1 = bgPipCount(st, 1);
      const share = Math.round((p1 / Math.max(1, p0 + p1)) * 100);
      const leader = p0 === p1 ? "Dead even" : p0 < p1 ? `${names[0]} leads by ${p1 - p0} pips` : `${names[1]} leads by ${p0 - p1} pips`;
      meter = `<div class="hg-pip-meter" role="img" aria-label="Pip race: ${esc(leader)}">
        <span class="hg-pip-fill" style="width:${share}%"></span>
        <span class="hg-pip-label">🏁 ${esc(leader)} · ${p0} vs ${p1} pips</span></div>`;
    }
    return `${tbl.phase === "done" && me === st.winner ? confettiHTML() : ""}
      ${bannerHTML}
      ${event && tbl.phase !== "done" ? `<p class="hg-event hg-event-pill${eventCls}">${esc(event)}</p>` : ""}
      ${tablePlayersHTML(tbl)}${meter}${board}
      <div class="hg-controls">${controls}${actions}</div>
      <p class="hg-sub">${tbl.kind === "ludo"
        ? "★ safe squares · capture sends rivals back to their yard · exact roll to finish"
        : "Your home board is bottom-right · hit blots to the bar · bear off all 15 to win"}</p>
      ${howtoHTML(tbl.kind)}`;
  }

  // ---- Bot actions ----
  function startBot() {
    botToken++;
    B = { kind: kindSel, board: emptyBoard(kindSel), myMark: 1, botMark: 2, turn: 1,
      winner: 0, winLine: [], lastMove: -1, scores: { me: 0, bot: 0, draw: 0 },
      round: 1, starter: 1, thinking: false };
    sfx("ding");
    renderGames();
  }
  function botRematch() {
    if (!B) return startBot();
    botToken++;
    const starter = B.starter === 1 ? 2 : 1;
    B = { ...B, board: emptyBoard(B.kind), winner: 0, winLine: [], lastMove: -1,
      round: B.round + 1, starter, turn: starter, thinking: false };
    renderGames();
    maybeBotMove();
  }
  function finishBotTurn() {
    const winner = winnerOf(B.kind, B.board);
    B.winner = winner;
    B.winLine = winner === 1 || winner === 2 ? winLineOf(B.kind, B.board) : [];
    if (winner === B.myMark) B.scores.me++;
    else if (winner === B.botMark) B.scores.bot++;
    else if (winner === 3) B.scores.draw++;
    return winner;
  }
  function moveBotGame(cellOrCol) {
    if (!B || B.winner || B.thinking || B.turn !== B.myMark) return;
    const idx = applyMove(B.board, B.kind, B.myMark, cellOrCol);
    if (idx < 0) return;
    B.lastMove = idx;
    const winner = finishBotTurn();
    sfx(winner === B.myMark ? "win" : winner === 3 ? "draw" : "move");
    if (!winner) { B.turn = B.botMark; }
    renderGames();
    maybeBotMove();
  }
  function maybeBotMove() {
    if (!B || B.winner || B.turn !== B.botMark) return;
    B.thinking = true;
    if (isOpen() && tab === "games" && mode === "bot") renderGames();
    const token = ++botToken;
    clearTimeout(botTimer);
    botTimer = setTimeout(() => {
      if (token !== botToken || !B || B.winner || B.turn !== B.botMark) return;
      const move = B.kind === "ttt"
        ? botTTTMove(B.board, B.botMark, botLevel)
        : botC4Move(B.board, B.botMark, botLevel);
      const idx = move >= 0 ? applyMove(B.board, B.kind, B.botMark, move) : -1;
      if (idx >= 0) B.lastMove = idx;
      const winner = finishBotTurn();
      B.thinking = false;
      if (!winner) B.turn = B.myMark;
      sfx(winner === B.botMark ? "lose" : winner === 3 ? "draw" : "move2");
      if (isOpen() && tab === "games" && mode === "bot") renderGames();
    }, reducedMotion() ? 120 : 420 + Math.random() * 320);
  }

  // ---- Receiving game sync ----
  function sanitizeGame(d) {
    if (!d || typeof d !== "object" || d.v !== 1) return null;
    if (!["ttt", "c4", "ludo", "bg"].includes(d.kind)) return null;
    if (!["invite", "playing", "done", "idle"].includes(d.phase)) return null;
    const num = (v, dflt = 0) => (Number.isFinite(+v) ? +v : dflt);
    if (isTableKind(d.kind)) {
      const players = (Array.isArray(d.players) ? d.players : []).slice(0, 4)
        .filter((p) => p && p.id != null)
        .map((p) => ({ id: p.id, name: String(p.name || "Teammate").slice(0, 32),
          bot: !!p.bot, seat: [0, 1, 2, 3].includes(p.seat) ? p.seat : 0, left: !!p.left }));
      let state = null;
      if (d.state != null) {
        state = d.kind === "ludo" ? sanitizeLudo(d.state) : sanitizeBackgammon(d.state);
        if (!state && d.phase !== "idle") return null; // impossible board: ignore
      }
      return { ...d, players, state, board: [],
        hostName: String(d.hostName || "Teammate").slice(0, 32),
        guestName: "", inviteToName: "",
        msg: String(d.msg || "").slice(0, 120),
        scores: Array.isArray(d.scores)
          ? d.scores.slice(0, 4).map((v) => Math.max(0, num(v))) : players.map(() => 0),
        round: Math.max(1, num(d.round, 1)), scored: !!d.scored,
        turn: 1, starter: 1, winner: 0, winLine: [], lastMove: -1,
        seq: num(d.seq), ts: num(d.ts) };
    }
    const len = d.kind === "ttt" ? 9 : 42;
    const board = Array.from({ length: len }, (_, i) => {
      const v = Array.isArray(d.board) ? d.board[i] : 0;
      return v === 1 || v === 2 ? v : 0;
    });
    return { ...d, board,
      hostName: String(d.hostName || "Teammate").slice(0, 32),
      guestName: String(d.guestName || "").slice(0, 32),
      inviteToName: String(d.inviteToName || "").slice(0, 32),
      msg: String(d.msg || "").slice(0, 120),
      turn: d.turn === 2 ? 2 : 1, starter: d.starter === 2 ? 2 : 1,
      winner: [0, 1, 2, 3].includes(d.winner) ? d.winner : 0,
      winLine: Array.isArray(d.winLine) ? d.winLine.filter((i) => Number.isInteger(i) && i >= 0 && i < len) : [],
      lastMove: Number.isInteger(d.lastMove) ? d.lastMove : -1,
      scores: { 1: num(d.scores?.[1]), 2: num(d.scores?.[2]), draw: num(d.scores?.draw) },
      round: Math.max(1, num(d.round, 1)), seq: num(d.seq), ts: num(d.ts) };
  }
  function onGameSync(data) {
    const incoming = sanitizeGame(data);
    if (!incoming) return;
    if (G && incoming.gameId === G.gameId && incoming.seq <= (G.seq || 0)) return; // duplicate/stale
    if (G && incoming.gameId !== G.gameId && G.phase === "playing" &&
        incoming.ts < (G.ts || 0)) return; // stale welcome state must not cover a live game
    const prev = G;
    if (prev && incoming.gameId === prev.gameId && prev.state) {
      prevTableState = cloneJSON(prev.state);
      prevTableKind = prev.kind;
    }
    G = incoming;
    const mark = myMark();
    if (isTableKind(G.kind)) {
      const meIdx = G.players.findIndex((p) => String(p.id) === String(myId()));
      if (G.phase === "invite" && !tableExpired(G) && meIdx < 0 &&
          G.players.length < TABLE_MAX[G.kind]) {
        toastOnce(`table-invite:${G.gameId}`,
          `${G.kind === "ludo" ? "🎲" : "♟️"} ${G.hostName} opened a ${KIND_NAME[G.kind]} table — take a seat from the 🎲 dock button`);
        sfx("ding");
      }
      if (prev && prev.phase === "invite" && G.phase === "invite" &&
          String(G.hostId) === String(myId()) && G.players.length > (prev.players?.length || 0)) {
        const joined = G.players[G.players.length - 1];
        toastOnce(`table-join:${G.gameId}:${G.players.length}`,
          `🪑 ${joined.name} joined your ${KIND_NAME[G.kind]} table (${G.players.length}/${TABLE_MAX[G.kind]})`);
        sfx("ding");
      }
      if (G.phase === "playing" && meIdx >= 0 && G.state?.turn === meIdx &&
          prev?.state?.turn !== meIdx && (!isOpen() || tab !== "games")) {
        toastOnce(`table-turn:${G.gameId}:${G.seq}`,
          `🫵 Your turn at the ${KIND_NAME[G.kind]} table`);
        sfx("ding");
      }
      if (prev && prev.phase === "playing" && G.phase === "done" && meIdx >= 0 &&
          (!isOpen() || tab !== "games")) {
        toast(G.state?.winner === meIdx ? `🎉 You win at ${KIND_NAME[G.kind]}!`
          : `🏆 ${G.players[G.state?.winner]?.name || "Someone"} wins at ${KIND_NAME[G.kind]}`);
      }
      scheduleTableBots();
      if (G.kind === "bg" && G.state?.turn !== meIdx) { bgSelected = null; bgUndoStack = []; }
    }
    if (mark) opponentLeft = false;
    if (!isTableKind(G.kind) && G.phase === "invite" && !inviteExpired() && String(G.hostId) !== String(myId()) &&
        (G.inviteTo == null || String(G.inviteTo) === String(myId()))) {
      toastOnce(`invite:${G.gameId}`,
        `🎮 ${G.hostName} invited you to ${KIND_NAME[G.kind]}; accept it from the 🎲 dock button`);
      sfx("ding");
    }
    if (!isTableKind(G.kind) && prev && prev.phase === "invite" && G.phase === "playing" &&
        String(G.hostId) === String(myId())) {
      toastOnce(`accept:${G.gameId}`, `✅ ${G.guestName} accepted your invite; game on!`);
      sfx("ding");
    }
    if (prev && prev.phase === "playing" && G.phase === "done" && mark &&
        (!isOpen() || tab !== "games")) {
      toast(G.winner === 3 ? "🤝 The game is a draw" :
        G.winner === mark ? "🎉 You win!" : `🏆 ${G.winner === 1 ? G.hostName : G.guestName} won the game`);
    }
    if (prev && prev.phase !== "idle" && G.phase === "idle" && G.msg && mark) {
      toastOnce(`idle:${G.gameId}:${G.seq}`, G.msg);
    }
    if (isOpen() && tab === "games") renderGames();
    updateBadge();
  }

  // ---- Audio engine (music + sound effects share one context) ----
  let AC = null, master = null, noiseBuf = null;
  let schedTimer = null, nextStep = 0, nextTime = 0, rainNodes = null;
  function ensureAudio() {
    if (!AC) {
      const Ctor = window.AudioContext || window.webkitAudioContext;
      if (!Ctor) return null;
      AC = new Ctor();
      master = AC.createGain();
      const comp = AC.createDynamicsCompressor();
      master.connect(comp); comp.connect(AC.destination);
      applyVolume();
      noiseBuf = AC.createBuffer(1, AC.sampleRate * 2, AC.sampleRate);
      const data = noiseBuf.getChannelData(0);
      let last = 0;
      for (let i = 0; i < data.length; i++) { // softened noise, nicer for rain
        const white = Math.random() * 2 - 1;
        last = (last + 0.04 * white) / 1.04;
        data[i] = last * 3.2;
      }
    }
    if (AC.state === "suspended") {
      try { const p = AC.resume(); if (p && p.catch) p.catch(() => {}); } catch (_) {}
    }
    return AC;
  }
  function applyVolume() {
    if (master) master.gain.value = Math.pow(Math.max(0, Math.min(1, musicLocal.volume)), 1.5) * 0.9;
  }
  const midiHz = (m) => 440 * Math.pow(2, (m - 69) / 12);
  function tone({ midi, time, dur, type = "sine", gain = 0.12, attack = 0.01, filter = 4200 }) {
    if (!AC) return;
    const osc = AC.createOscillator(), g = AC.createGain(), f = AC.createBiquadFilter();
    osc.type = type; osc.frequency.value = midiHz(midi);
    f.type = "lowpass"; f.frequency.value = filter;
    g.gain.setValueAtTime(0.0001, time);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), time + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    osc.connect(f); f.connect(g); g.connect(master);
    osc.start(time); osc.stop(time + dur + 0.05);
  }
  function noiseBurst(time, dur, gain, filterType, freq) {
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource(); src.buffer = noiseBuf;
    src.loop = true;
    const f = AC.createBiquadFilter(); f.type = filterType; f.frequency.value = freq;
    const g = AC.createGain();
    g.gain.setValueAtTime(gain, time);
    g.gain.exponentialRampToValueAtTime(0.0001, time + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(time, Math.random()); src.stop(time + dur + 0.05);
  }
  function sfx(name) {
    if (!AC || AC.state !== "running") return; // never create audio without a gesture
    const t = AC.currentTime + 0.01;
    const seq = (notes, step = 0.11, type = "triangle", gain = 0.1) =>
      notes.forEach((m, i) => tone({ midi: m, time: t + i * step, dur: 0.32, type, gain }));
    if (name === "move") tone({ midi: 72, time: t, dur: 0.12, type: "triangle", gain: 0.09 });
    else if (name === "move2") tone({ midi: 67, time: t, dur: 0.12, type: "triangle", gain: 0.09 });
    else if (name === "ding") seq([81, 88], 0.09, "sine", 0.08);
    else if (name === "win") seq([72, 76, 79, 84], 0.12, "triangle", 0.11);
    else if (name === "lose") seq([67, 64, 60], 0.14, "triangle", 0.09);
    else if (name === "draw") seq([69, 69], 0.16, "sine", 0.08);
    else if (name === "dice") {
      noiseBurst(t, 0.07, 0.1, "bandpass", 2400);
      noiseBurst(t + 0.09, 0.07, 0.09, "bandpass", 1900);
      noiseBurst(t + 0.19, 0.1, 0.11, "bandpass", 2600);
    }
    else if (name === "capture") seq([76, 69, 57], 0.09, "square", 0.055);
    else if (name === "enter") seq([64, 72, 79], 0.08, "triangle", 0.09);
    else if (name === "splash") {
      noiseBurst(t, 0.55, 0.12, "lowpass", 1100);
      seq([88, 93], 0.13, "sine", 0.06);
    }
  }

  // ---- Procedural music scheduler (seeded, so everyone hears the same) ----
  const moodById = (id) => MUSIC_MOODS.find((m) => m.id === id) || MUSIC_MOODS[0];
  function playStep(step, time) {
    const mood = moodById(M.mood);
    const stepDur = 60 / mood.bpm / 4;
    const bar = (step / 16) | 0, s = step % 16;
    const chord = mood.chords[bar % mood.chords.length];
    let t = time;
    if (mood.swing && s % 4 === 2) t += mood.swing * stepDur;
    if (s === 0 && mood.pad > 0) {
      chord.slice(1).forEach((n) => tone({ midi: n, time: t, dur: stepDur * 17,
        type: mood.wave, gain: 0.05 * mood.pad, attack: 0.45, filter: 1700 }));
    }
    if (mood.bass === "half" && (s === 0 || s === 8)) {
      tone({ midi: chord[0] + (s === 8 ? 7 : 0), time: t, dur: stepDur * 7,
        type: "sine", gain: 0.15, attack: 0.02, filter: 900 });
    } else if ((mood.bass === "quarter" || mood.bass === "walk") && s % 4 === 0) {
      const offsets = mood.bass === "walk" ? [0, 4, 7, 11] : [0, 0, 7, 12];
      tone({ midi: chord[0] + offsets[s / 4], time: t, dur: stepDur * 3.4,
        type: "triangle", gain: 0.13, attack: 0.01, filter: 1100 });
    }
    if (mood.arp) {
      if (s % 2 === 0 && hash01(M.seed, step) < 0.85) {
        const pattern = [1, 2, 3, 2];
        const note = chord[pattern[((step / 2) | 0) % 4]] + 12;
        tone({ midi: note, time: t, dur: 0.4, type: "sine", gain: 0.055, filter: 3000 });
      }
    } else if (s % 2 === 0 && hash01(M.seed, step) < mood.melody) {
      const idx = (hash01(M.seed ^ 0x9e3779b9, step) * mood.scale.length) | 0;
      tone({ midi: chord[1] + mood.scale[idx], time: t, dur: 0.55,
        type: "triangle", gain: 0.075, attack: 0.008, filter: 3200 });
    }
    if (mood.hat > 0 && s % 4 === 2) noiseBurst(t, 0.05, 0.035 * mood.hat, "highpass", 7200);
    if (mood.hat > 0.4 && s % 8 === 0) noiseBurst(t, 0.09, 0.03, "bandpass", 1800);
  }
  function startRain() {
    stopRain();
    if (!AC || !noiseBuf) return;
    const src = AC.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
    const f = AC.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = 850;
    const g = AC.createGain(); g.gain.value = 0.055;
    const lfo = AC.createOscillator(); lfo.frequency.value = 0.07;
    const lfoGain = AC.createGain(); lfoGain.gain.value = 0.016;
    lfo.connect(lfoGain); lfoGain.connect(g.gain);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(); lfo.start();
    rainNodes = { src, lfo, g };
  }
  function stopRain() {
    if (!rainNodes) return;
    try { rainNodes.src.stop(); rainNodes.lfo.stop(); rainNodes.g.disconnect(); } catch (_) {}
    rainNodes = null;
  }
  function startScheduler() {
    if (!ensureAudio()) return;
    stopScheduler();
    const mood = moodById(M.mood);
    const stepDur = 60 / mood.bpm / 4;
    const elapsed = Math.max(0, (Date.now() - (M.startedAt || Date.now())) / 1000);
    const pos = elapsed / stepDur;
    nextStep = Math.ceil(pos);
    nextTime = AC.currentTime + Math.max(0.05, (nextStep - pos) * stepDur);
    const tick = () => {
      while (nextTime < AC.currentTime + 0.35) {
        playStep(nextStep, nextTime);
        nextStep++;
        nextTime += 60 / moodById(M.mood).bpm / 4;
      }
    };
    schedTimer = setInterval(tick, 90);
    tick();
    if (mood.rain) startRain();
  }
  function stopScheduler() {
    if (schedTimer) clearInterval(schedTimer);
    schedTimer = null;
    stopRain();
  }
  function tryStartMusicAudio() {
    if (M.kind === "track") { stopScheduler(); applyTrackPlayback(); return; }
    if (!M.playing || !musicLocal.listen) { stopScheduler(); return; }
    if (!ensureAudio()) return;
    if (AC.state === "running") {
      musicLocal.pending = false;
      startScheduler();
    } else {
      // Autoplay policy: a remote start needs one local gesture first
      musicLocal.pending = true;
      try {
        const p = AC.resume();
        if (p && p.then) p.then(() => {
          if (AC.state === "running" && M.playing && musicLocal.listen) {
            musicLocal.pending = false;
            startScheduler();
            if (isOpen() && tab === "music") renderMusic();
          }
        }).catch(() => {});
      } catch (_) {}
    }
  }

  // ---- Personal music library -------------------------------------------
  // Your uploads belong to this browser profile: an unguessable token is
  // generated once and kept in localStorage; the server stores only its
  // hash. Nobody else can list, delete or mint playback links for your
  // tracks. Playing one shares a signed, expiring URL with the room.
  const lib = { tracks: null, loading: false, error: "", uploading: "", progress: 0, busyId: "" };
  let trackAudio = null;
  function profileToken() {
    let token = store.get("nestwork-music-profile", "");
    if (!/^[A-Za-z0-9_-]{32,128}$/.test(token || "")) {
      const bytes = new Uint8Array(32);
      (window.crypto || {}).getRandomValues?.(bytes);
      token = [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
      store.set("nestwork-music-profile", token);
    }
    return token;
  }
  async function musicApi(path, opts = {}) {
    const join = net.getTurnToken?.() || await net.requestTurnToken?.().catch(() => null);
    const headers = { ...(opts.headers || {}), "X-Profile-Token": profileToken() };
    if (join) headers.Authorization = `Bearer ${join}`;
    const res = await fetch(path, { ...opts, headers });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.ok) {
      throw new Error(data?.error || `request failed (${res.status})`);
    }
    return data;
  }
  async function loadLibrary(force = false) {
    if (lib.loading || (lib.tracks && !force)) return;
    lib.loading = true; lib.error = "";
    try {
      const data = await musicApi("/api/music/list");
      const listed = data.tracks || [];
      const fresh = (lib.tracks || []).filter((x) =>
        Date.now() - (x.createdAt || 0) < 120000 && !listed.some((y) => y.id === x.id));
      lib.tracks = [...fresh, ...listed];
    } catch (err) {
      lib.error = String(err?.message || err);
      if (!lib.tracks) lib.tracks = [];
    } finally {
      lib.loading = false;
      if (isOpen() && tab === "music") renderMusic();
    }
  }
  function trackDuration(file) {
    return new Promise((resolve) => {
      try {
        const url = URL.createObjectURL(file);
        const probe = new Audio();
        probe.preload = "metadata";
        probe.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(Math.round(probe.duration) || 0); };
        probe.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
        probe.src = url;
      } catch (_) { resolve(0); }
    });
  }
  async function uploadTrack(file) {
    if (!file || lib.uploading) return;
    const AUDIO_RE = /\.(mp3|m4a|ogg|wav|webm)$/i;
    if (!/^audio\//.test(file.type || "") && !AUDIO_RE.test(file.name || "")) {
      lib.error = "only audio files are allowed (mp3, m4a, ogg, wav, webm)";
      renderMusic(); return;
    }
    if (file.size > 15 * 1024 * 1024) {
      lib.error = "file is larger than 15 MB";
      renderMusic(); return;
    }
    lib.error = ""; lib.uploading = file.name || "track"; lib.progress = 0;
    renderMusic();
    try {
      const duration = await trackDuration(file);
      const title = (file.name || "Untitled track").replace(/\.[^.]+$/, "").slice(0, 80);
      const join = net.getTurnToken?.() || await net.requestTurnToken?.().catch(() => null);
      const type = /^audio\//.test(file.type || "") ? file.type
        : /\.m4a$/i.test(file.name) ? "audio/mp4"
        : /\.ogg$/i.test(file.name) ? "audio/ogg"
        : /\.wav$/i.test(file.name) ? "audio/wav"
        : /\.webm$/i.test(file.name) ? "audio/webm" : "audio/mpeg";
      await new Promise((resolve, reject) => {
        const xhr = new XMLHttpRequest();
        xhr.open("POST", `/api/music/upload?title=${encodeURIComponent(title)}&duration=${duration}`);
        xhr.setRequestHeader("Content-Type", type);
        xhr.setRequestHeader("X-Profile-Token", profileToken());
        if (join) xhr.setRequestHeader("Authorization", `Bearer ${join}`);
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) {
            lib.progress = Math.round((e.loaded / e.total) * 100);
            const bar = overlay.querySelector(".hg-upload-bar i");
            if (bar) bar.style.width = `${lib.progress}%`;
            const pct = overlay.querySelector(".hg-upload-pct");
            if (pct) pct.textContent = `${lib.progress}%`;
          }
        };
        xhr.onload = () => {
          let data = null;
          try { data = JSON.parse(xhr.responseText); } catch (_) {}
          if (xhr.status >= 200 && xhr.status < 300 && data?.ok) resolve(data);
          else reject(new Error(data?.error || `upload failed (${xhr.status})`));
        };
        xhr.onerror = () => reject(new Error("upload failed; check your connection"));
        xhr.send(file);
      });
      lib.uploading = "";
      // KV list reads are eventually consistent; show the new track at once.
      if (data.track) {
        lib.tracks = [data.track, ...(lib.tracks || []).filter((x) => x.id !== data.track.id)];
        renderMusic();
      }
      loadLibrary(true);
    } catch (err) {
      lib.uploading = "";
      lib.error = String(err?.message || err);
      renderMusic();
    }
  }
  async function deleteTrack(id) {
    if (lib.busyId) return;
    lib.busyId = id; lib.error = ""; renderMusic();
    try {
      await musicApi(`/api/music/track/${id}`, { method: "DELETE" });
      lib.tracks = (lib.tracks || []).filter((t) => t.id !== id);
      if (M.kind === "track" && M.trackId === id && M.playing) stopMusic();
    } catch (err) {
      lib.error = String(err?.message || err);
    } finally {
      lib.busyId = "";
      renderMusic();
    }
  }
  async function playTrack(id) {
    if (lib.busyId) return;
    lib.busyId = id; lib.error = ""; renderMusic();
    try {
      let data = null;
      for (let attempt = 0; attempt < 6; attempt++) {
        try {
          data = await musicApi("/api/music/play-token", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ trackId: id }),
          });
          break;
        } catch (err) {
          // A just-uploaded track may need a few seconds to become readable.
          if (!/not found/.test(String(err?.message || err)) || attempt === 5) throw err;
          await new Promise((r) => setTimeout(r, 3000));
        }
      }
      M = { playing: true, kind: "track", mood: selectedMood,
        trackId: id, trackTitle: data.title, trackUrl: data.url,
        trackDuration: data.duration || 0, paused: false, offset: 0,
        by: myId(), byName: myName(), startedAt: Date.now(),
        seed: (Math.random() * 1e9) | 0,
        seq: Math.max(Date.now(), (M.seq || 0) + 1) };
      sendSync("music", M);
      musicLocal.listen = true;
      stopScheduler();
      applyTrackPlayback();
    } catch (err) {
      lib.error = String(err?.message || err);
    } finally {
      lib.busyId = "";
      renderMusic();
    }
  }
  function pauseTrack() {
    if (M.kind !== "track" || !M.playing || M.paused) return;
    const offset = Math.max(0, (Date.now() - M.startedAt) / 1000 + (M.offset || 0));
    M = { ...M, paused: true, offset, by: myId(), byName: myName(),
      seq: Math.max(Date.now(), (M.seq || 0) + 1) };
    sendSync("music", M);
    applyTrackPlayback();
    renderMusic();
  }
  function resumeTrack() {
    if (M.kind !== "track" || !M.playing || !M.paused) return;
    M = { ...M, paused: false, startedAt: Date.now(), by: myId(), byName: myName(),
      seq: Math.max(Date.now(), (M.seq || 0) + 1) };
    sendSync("music", M);
    musicLocal.listen = true;
    applyTrackPlayback();
    renderMusic();
  }
  function trackPosition() {
    if (M.kind !== "track" || !M.playing) return 0;
    if (M.paused) return M.offset || 0;
    return Math.max(0, (Date.now() - M.startedAt) / 1000 + (M.offset || 0));
  }
  function applyTrackPlayback() {
    const active = M.kind === "track" && M.playing && M.trackUrl;
    if (!active) {
      if (trackAudio) { try { trackAudio.pause(); } catch (_) {} }
      return;
    }
    if (M.trackDuration && trackPosition() >= M.trackDuration + 2) {
      // Already over (late joiner / owner left): stay quiet.
      if (trackAudio) { try { trackAudio.pause(); } catch (_) {} }
      return;
    }
    if (!trackAudio) {
      trackAudio = new Audio();
      trackAudio.preload = "auto";
      trackAudio.addEventListener("ended", () => {
        if (M.kind === "track" && M.playing && String(M.by) === String(myId())) stopMusic();
        else if (isOpen() && tab === "music") renderMusic();
      });
      trackAudio.addEventListener("error", () => {
        if (isOpen() && tab === "music") renderMusic();
      });
    }
    trackAudio.volume = musicLocal.listen ? Math.pow(musicLocal.volume, 1.5) * 0.9 : 0;
    const url = new URL(M.trackUrl, location.href).href;
    if (trackAudio.src !== url) trackAudio.src = url;
    const pos = trackPosition();
    const seek = () => {
      try {
        if (Math.abs((trackAudio.currentTime || 0) - pos) > 1.5) trackAudio.currentTime = pos;
      } catch (_) {}
    };
    if (trackAudio.readyState >= 1) seek();
    else trackAudio.addEventListener("loadedmetadata", seek, { once: true });
    if (M.paused || !musicLocal.listen) {
      try { trackAudio.pause(); } catch (_) {}
      musicLocal.pending = false;
      return;
    }
    const p = trackAudio.play();
    if (p && p.catch) {
      p.then(() => { musicLocal.pending = false; })
        .catch(() => {
          // Autoplay policy: one local tap starts it (button in the tab).
          musicLocal.pending = true;
          if (isOpen() && tab === "music") renderMusic();
        });
    }
  }
  const fmtSize = (n) => n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB`
    : n >= 1024 ? `${Math.round(n / 1024)} KB` : `${n || 0} B`;
  const fmtDur = (s) => s > 0
    ? `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}` : "";
  function libraryHtml() {
    let body;
    if (lib.loading && !lib.tracks) body = `<p class="hg-sub">Loading your library...</p>`;
    else if (!lib.tracks?.length) {
      body = `<p class="hg-sub">No uploads yet. Add a song and play it for the whole office.
        Only you can see your library.</p>`;
    } else {
      body = `<div class="hg-tracks">${lib.tracks.map((t) => `
        <div class="hg-track${M.kind === "track" && M.trackId === t.id && M.playing ? " on" : ""}">
          <span class="hg-track-main"><b>${esc(t.title)}</b>
            <span>${[fmtDur(t.duration), fmtSize(t.size)].filter(Boolean).join(" - ")}</span></span>
          <button class="hg-btn hg-track-btn" data-act="music-track-play" data-id="${t.id}"
            ${lib.busyId ? "disabled" : ""}>${lib.busyId === t.id ? "..." : "▶ Play for everyone"}</button>
          <button class="hg-btn warn hg-track-btn" data-act="music-track-delete" data-id="${t.id}"
            ${lib.busyId ? "disabled" : ""} aria-label="Delete ${esc(t.title)}">Delete</button>
        </div>`).join("")}</div>`;
    }
    return `
      <h3 class="hg-lib-title">🎧 My music library</h3>
      <p class="hg-sub">Upload audio (mp3, m4a, ogg, wav, webm - up to 15 MB each).
        Your library is private to this browser profile; nobody else sees your list.
        Playing a track shares it with the whole office.</p>
      ${lib.error ? `<p class="hg-lib-error" role="alert">${esc(lib.error)}</p>` : ""}
      ${lib.uploading ? `<p class="hg-sub">Uploading ${esc(lib.uploading)}
        <span class="hg-upload-pct">${lib.progress}%</span></p>
        <div class="hg-upload-bar"><i style="width:${lib.progress}%"></i></div>` : ""}
      ${body}
      <div class="hg-actions">
        <label class="hg-btn primary hg-upload-label">
          ⬆ Upload music
          <input type="file" data-field="music-upload" accept="audio/*,.mp3,.m4a,.ogg,.wav,.webm" hidden>
        </label>
      </div>`;
  }

  function playMusic(moodId) {
    selectedMood = moodId;
    M = { playing: true, kind: "mood", mood: moodId, trackId: "", trackTitle: "",
      trackUrl: "", trackDuration: 0, paused: false, offset: 0,
      by: myId(), byName: myName(),
      startedAt: Date.now(), seed: (Math.random() * 1e9) | 0,
      seq: Math.max(Date.now(), (M.seq || 0) + 1) };
    applyTrackPlayback();
    sendSync("music", M);
    musicLocal.listen = true;
    ensureAudio(); // called from a click, so this unlocks audio
    tryStartMusicAudio();
    toast(`🎵 ${moodById(moodId).name} is now playing for everyone`);
    if (isOpen() && tab === "music") renderMusic();
  }
  function stopMusic() {
    M = { ...M, playing: false, by: myId(), byName: myName(),
      seq: Math.max(Date.now(), (M.seq || 0) + 1) };
    sendSync("music", M);
    stopScheduler();
    applyTrackPlayback();
    if (isOpen() && tab === "music") renderMusic();
  }
  function onMusicSync(data) {
    if (!data || typeof data !== "object") return;
    const seq = Number.isFinite(+data.seq) ? +data.seq : 0;
    if (seq && M.seq && seq <= M.seq) return; // duplicate/stale
    const wasPlaying = M.playing;
    M = { playing: !!data.playing,
      kind: data.kind === "track" ? "track" : "mood",
      mood: MUSIC_MOODS.some((m) => m.id === data.mood) ? data.mood : "calm",
      trackId: String(data.trackId || "").slice(0, 64),
      trackTitle: String(data.trackTitle || "Uploaded track").slice(0, 80),
      trackUrl: typeof data.trackUrl === "string" && data.trackUrl.startsWith("/api/music/play/")
        ? data.trackUrl.slice(0, 512) : "",
      trackDuration: Number.isFinite(+data.trackDuration) ? +data.trackDuration : 0,
      paused: !!data.paused,
      offset: Number.isFinite(+data.offset) ? Math.max(0, +data.offset) : 0,
      by: data.by ?? null, byName: String(data.byName || "A teammate").slice(0, 32),
      startedAt: Number.isFinite(+data.startedAt) ? +data.startedAt : Date.now(),
      seed: data.seed | 0, seq };
    selectedMood = M.mood;
    const mine = String(M.by) === String(myId());
    if (M.playing && M.kind === "track") {
      stopScheduler();
      applyTrackPlayback();
    } else if (M.playing) {
      applyTrackPlayback();
      tryStartMusicAudio();
      if (musicLocal.pending && musicLocal.listen && !mine) {
        toastOnce(`music-pending:${seq}`,
          "🔊 Tap anywhere (or open the music tab) to hear the office music");
      }
    } else {
      stopScheduler();
      applyTrackPlayback();
    }
    if (isOpen() && tab === "music") renderMusic();
  }
  function renderMusic() {
    const mood = moodById(M.playing ? M.mood : selectedMood);
    const eq = M.playing && musicLocal.listen && !musicLocal.pending
      ? `<span class="hg-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>` : "";
    let status;
    if (M.playing && M.kind === "track") {
      status = `🎵 Now playing: ${esc(M.trackTitle || "Uploaded track")}${M.paused ? " (paused)" : eq}`;
    } else if (M.playing) {
      status = `🎵 Now playing: ${mood.icon} ${mood.name}${eq}`;
    } else status = "🔇 The music corner is quiet";
    const sub = M.playing
      ? `Started by ${esc(String(M.by) === String(myId()) ? "you" : M.byName)}. ` +
        (musicLocal.pending && musicLocal.listen
          ? "Your browser needs one tap before sound can start."
          : musicLocal.listen ? "Everyone in the office hears the same track, in sync."
          : "Muted for you only; everyone else still hears it.")
      : "Pick a mood and play it for the whole office. The music is generated live, no files needed.";
    pane("music").innerHTML = `
      <p class="hg-status" aria-live="polite">${status}</p>
      <p class="hg-sub">${sub}</p>
      <div class="hg-moods">
        ${MUSIC_MOODS.map((m) => `
          <button class="hg-mood${(M.playing ? M.mood : selectedMood) === m.id ? " on" : ""}"
            data-act="music-mood" data-mood="${m.id}" aria-pressed="${(M.playing ? M.mood : selectedMood) === m.id}">
            <span class="hg-mood-icon">${m.icon}</span><b>${m.name}</b><span>${m.desc}</span>
          </button>`).join("")}
      </div>
      <div class="hg-actions">
        ${M.playing && musicLocal.pending && musicLocal.listen
          ? `<button class="hg-btn primary" data-act="music-listen-on">🔊 Tap to listen</button>` : ""}
        <button class="hg-btn primary" data-act="music-play">▶ Play ${moodById(selectedMood).name} for everyone</button>
        ${M.playing && M.kind === "track" && !M.paused ? `<button class="hg-btn" data-act="music-pause">⏸ Pause for everyone</button>` : ""}
        ${M.playing && M.kind === "track" && M.paused ? `<button class="hg-btn primary" data-act="music-resume">▶ Resume for everyone</button>` : ""}
        ${M.playing ? `<button class="hg-btn warn" data-act="music-stop">⏹ Stop for everyone</button>` : ""}
        <button class="hg-btn" data-act="music-listen">${musicLocal.listen ? "🔇 Mute for me" : "🔊 Unmute for me"}</button>
      </div>
      <div class="hg-row">
        <label class="hg-label" for="hg-volume">My volume</label>
        <input class="hg-range" id="hg-volume" data-field="volume" type="range" min="0" max="100"
          value="${Math.round(musicLocal.volume * 100)}" aria-label="My volume">
      </div>
      <p class="hg-sub">Volume and mute are personal; play and stop are shared with the whole office.
      Game sounds use the same volume.</p>
      ${libraryHtml()}`;
    loadLibrary();
  }

  // ---- Wishing fountain ----
  let draftWish = "", fortuneText = "", wishShared = false;
  function renderFountain() {
    const history = wishes.slice(0, 5).map((w) => {
      const when = w.ts ? new Date(w.ts).toLocaleDateString("en-GB",
        { day: "numeric", month: "short" }) : "";
      return `<div>🪙 ${esc(w.text)} <span>(${when})</span></div>`;
    }).join("");
    pane("fountain").innerHTML = `
      <div class="hg-fountain" id="hg-fountain-stage">
        <span class="hg-coin" aria-hidden="true">🪙</span>
        <span class="hg-ripple" aria-hidden="true"></span>
        <span class="hg-ripple r2" aria-hidden="true"></span>
        <span class="hg-spark" style="left:38%;top:84px" aria-hidden="true">✨</span>
        <span class="hg-spark" style="left:56%;top:78px" aria-hidden="true">⭐</span>
        <div class="hg-fountain-art" aria-hidden="true">⛲</div>
      </div>
      <p class="hg-status">Make a wish at the fountain</p>
      <p class="hg-sub">Toss a coin, make a wish, and see what the fountain says back.</p>
      <div class="hg-row">
        <input class="hg-input" id="hg-wish-text" data-field="wish" maxlength="140"
          placeholder="Your wish (optional)…" value="${esc(draftWish)}"
          aria-label="Your wish" style="flex:1;min-width:min(320px,80vw)">
      </div>
      <div class="hg-actions">
        <button class="hg-btn primary" data-act="wish-make" ${wishing ? "disabled" : ""}>
          ${wishing ? "🪙 The coin is flying…" : "🪙 Toss a coin and wish"}</button>
        ${lastWish && !wishShared
          ? `<button class="hg-btn" data-act="wish-share">💬 Tell the office</button>` : ""}
      </div>
      ${fortuneText ? `<div class="hg-fortune" role="status">${esc(fortuneText)}</div>` : ""}
      ${wishes.length ? `<div class="hg-wish-list"><b>Your wishes here (${wishes.length}):</b>${history}
        <div><button class="hg-btn" data-act="wish-clear" style="padding:6px 12px;font-size:13px">Clear history</button></div></div>` : ""}`;
  }
  function makeWish() {
    if (wishing) return;
    wishing = true;
    wishShared = false;
    lastWish = draftWish.trim();
    ensureAudio();
    const stage = overlay.querySelector("#hg-fountain-stage");
    if (stage && !reducedMotion()) {
      stage.classList.remove("hg-wishing");
      void stage.offsetWidth; // restart the animation
      stage.classList.add("hg-wishing");
    }
    const btn = overlay.querySelector('[data-act="wish-make"]');
    if (btn) { btn.disabled = true; btn.textContent = "🪙 The coin is flying…"; }
    setTimeout(() => sfx("splash"), reducedMotion() ? 60 : 820);
    setTimeout(() => {
      wishing = false;
      let idx = (Math.random() * FORTUNES.length) | 0;
      if (idx === lastFortune) idx = (idx + 1) % FORTUNES.length;
      lastFortune = idx;
      fortuneText = FORTUNES[idx];
      wishes.unshift({ text: lastWish || "(a silent wish)", ts: Date.now() });
      wishes = wishes.slice(0, 30);
      store.set("nestwork-wishes", wishes);
      draftWish = "";
      try { if (ctx.react) ctx.react("✨"); } catch (_) {}
      toast("🪙 Wish made at the fountain");
      if (isOpen() && tab === "fountain") renderFountain();
    }, reducedMotion() ? 250 : 1500);
  }
  function shareWish() {
    if (!lastWish) return;
    try {
      if (ctx.sendChat) {
        ctx.sendChat(`🪙 I made a wish at the Nestwork fountain: "${lastWish}"`, "all");
        wishShared = true;
        toast("💬 Your wish was shared with the office");
        if (isOpen() && tab === "fountain") renderFountain();
        return;
      }
    } catch (_) {}
    toast("Chat is not available right now");
  }

  // ---- Pasur (پاسور): server-authoritative 4-player team game ----
  // Protocol: client {t:"pasur", action, ...}; server replies
  // pasur-list / pasur-state (per-player projection: only myHand is mine) /
  // pasur-error / pasur-seat. net.js emits every incoming msg.t, so we
  // subscribe with net.on("pasur-state") etc. and send via net.sendQueued.
  const faNum = (n) => String(n ?? 0).replace(/\d/g, (d) => "۰۱۲۳۴۵۶۷۸۹"[d]);
  const PASUR_SUITS = { c: ["♣", "گشنیز"], d: ["♦", "خشت"], h: ["♥", "دل"], s: ["♠", "پیک"] };
  const pasurRank = (id) => parseInt(String(id), 10) || 0;
  const pasurSuit = (id) => String(id).slice(-1);
  const pasurRankFa = (r) => r === 1 ? "آس" : r === 11 ? "سرباز" : r === 12 ? "بی‌بی"
    : r === 13 ? "شاه" : faNum(r);
  const pasurCardFa = (id) => `${pasurRankFa(pasurRank(id))} ${PASUR_SUITS[pasurSuit(id)]?.[1] || ""}`;
  const PASUR_RULES_FALLBACK = [
    "چهار نفر در دو تیم دونفره بازی می‌کنند؛ هم‌تیمی‌ها روبه‌روی هم می‌نشینند.",
    "به هر بازیکن ۴ کارت و روی زمین ۴ کارت داده می‌شود؛ وقتی کارت‌های دست تمام شد، دوباره ۴ کارت پخش می‌شود تا دسته تمام شود.",
    "کارت عددی (آس = ۱) کارت یا ترکیب کارت‌های عددی زمین را می‌گیرد که جمعشان با آن ۱۱ شود. اگر کارت انتخابی امکان گرفتن دارد، گرفتن اجباری است ولی انتخاب ترکیب با بازیکن است.",
    "سرباز همهٔ کارت‌های عددی و سربازهای زمین را می‌گیرد؛ بی‌بی همهٔ بی‌بی‌ها و شاه همهٔ شاه‌های زمین را می‌گیرد.",
    "خالی‌کردن کامل زمین با کارت غیرسرباز «سور» است و ۵ امتیاز دارد؛ در پخش آخر و برای تیم ۵۰+ سور حساب نمی‌شود و سور یک تیم، سور تیم مقابل را خنثی می‌کند.",
    "کارت‌های باقی‌ماندهٔ زمین در پایان دست به تیمی می‌رسد که آخرین گرفتن را انجام داده است.",
    "امتیاز دست: اکثریت گشنیز ۷، ۲ گشنیز ۲، ۱۰ خشت ۳، هر سرباز ۱، هر آس ۱ و هر سور خالص ۵. اولین تیمی که به ۶۲ برسد برندهٔ مسابقه است.",
  ];
  function pasurSend(action, extra = {}) {
    const msg = { t: "pasur", action, ...extra };
    try {
      if (typeof net.sendQueued === "function") return net.sendQueued(msg);
      if (typeof net.rawSend === "function") return net.rawSend(msg);
    } catch (_) {}
    toast("اتصال برقرار نیست؛ کمی صبر کن و دوباره تلاش کن");
    return false;
  }
  function pasurStoredSeat() {
    const v = store.get("nestwork-pasur-seat", null);
    return v && v.code && v.seatToken ? v : null;
  }
  function pasurReclaim() {
    const saved = pasurStoredSeat();
    if (saved && !P.table) pasurSend("reclaim", { code: saved.code, seatToken: saved.seatToken });
  }
  // All legal capture sets for a card against the floor (mirrors engine rules).
  function pasurLegalCaptures(cardId, floor) {
    const r = pasurRank(cardId);
    const cards = (floor || []).filter(Boolean);
    if (r === 11) {
      const set = cards.filter((c) => pasurRank(c) <= 11);
      return set.length ? [set] : [];
    }
    if (r === 12 || r === 13) {
      const set = cards.filter((c) => pasurRank(c) === r);
      return set.length ? [set] : [];
    }
    if (r < 1 || r > 10) return [];
    const numeric = cards.filter((c) => pasurRank(c) >= 1 && pasurRank(c) <= 10);
    const need = 11 - r, out = [];
    const walk = (i, sum, picked) => {
      if (sum === need && picked.length) { out.push([...picked]); return; }
      if (i >= numeric.length || sum > need) return;
      picked.push(numeric[i]); walk(i + 1, sum + pasurRank(numeric[i]), picked); picked.pop();
      walk(i + 1, sum, picked);
    };
    walk(0, 0, []);
    return out;
  }
  const pasurPhase = (tbl) => {
    const ph = String(tbl?.phase || "lobby");
    if (["lobby", "invite", "waiting"].includes(ph)) return "lobby";
    if (["playing", "play"].includes(ph)) return "playing";
    if (["handEnd", "hand-end", "roundEnd"].includes(ph)) return "handEnd";
    if (["matchEnd", "match-end", "finished", "done", "ended"].includes(ph)) return "matchEnd";
    return ph;
  };
  const pasurSeats = (tbl) => Array.from({ length: 4 }, (_, i) => tbl?.seats?.[i] || null);
  const pasurIsHost = (tbl) => tbl && String(tbl.hostId) === String(myId());
  const pasurSeated = (tbl) => tbl && Number.isInteger(tbl.mySeat) && tbl.mySeat >= 0 && tbl.mySeat <= 3;
  const pasurMyTurn = (tbl) => tbl && pasurPhase(tbl) === "playing" &&
    pasurSeated(tbl) && Number(tbl.turn) === Number(tbl.mySeat);
  function pasurCardHTML(id, opts = {}) {
    const r = pasurRank(id), suit = PASUR_SUITS[pasurSuit(id)] || ["?", ""];
    const red = pasurSuit(id) === "d" || pasurSuit(id) === "h";
    const cls = ["hg-pasur-card", red ? "red" : "black", opts.sel ? "sel" : "",
      opts.pickable ? "pickable" : "", opts.small ? "small" : ""].join(" ");
    const inner = `<span class="hg-pasur-card-corner">${pasurRankFa(r)}<i>${suit[0]}</i></span>
      <span class="hg-pasur-card-suit" aria-hidden="true">${suit[0]}</span>
      <span class="hg-pasur-card-name">${suit[1]}</span>`;
    if (opts.act) return `<button type="button" class="${cls}" data-act="${opts.act}" data-card="${esc(id)}"
      ${opts.disabled ? "disabled" : ""} aria-pressed="${!!opts.sel}"
      aria-label="${esc(pasurCardFa(id))}">${inner}</button>`;
    return `<span class="${cls}" role="img" aria-label="${esc(pasurCardFa(id))}">${inner}</span>`;
  }
  function pasurRulesHTML() {
    const rules = Array.isArray(PASUR_RULES_FA) && PASUR_RULES_FA.length
      ? PASUR_RULES_FA : PASUR_RULES_FALLBACK;
    return `<div class="hg-pasur-rules">
      <button type="button" class="hg-btn hg-pasur-rules-btn" data-act="pasur-rules"
        aria-expanded="${P.rulesOpen}">📖 قوانین پاسور ${P.rulesOpen ? "▴" : "▾"}</button>
      ${P.rulesOpen ? `<ul>${rules.map((r) => `<li>${esc(r)}</li>`).join("")}</ul>` : ""}
    </div>`;
  }
  function pasurSeatHTML(tbl, i) {
    const seat = pasurSeats(tbl)[i];
    const team = i % 2;
    const handCount = Array.isArray(tbl.handCounts) && tbl.handCounts.length === 4
      ? tbl.handCounts[i] : null;
    const capCount = Array.isArray(tbl.capturedCounts) && tbl.capturedCounts.length === 4
      ? tbl.capturedCounts[i] : null;
    const isTurn = pasurPhase(tbl) === "playing" && Number(tbl.turn) === i;
    const tags = [];
    if (Number(tbl.dealer) === i && pasurPhase(tbl) !== "lobby") tags.push("🂠 پخش‌کننده");
    if (seat && String(seat.id) === String(tbl.hostId)) tags.push("👑 میزبان");
    if (tbl.mySeat === i) tags.push("شما");
    if (seat?.bot) tags.push("🤖 ربات");
    if (seat && seat.connected === false) tags.push("🔌 قطع");
    if (pasurPhase(tbl) === "lobby" && seat) tags.push(seat.ready || seat.bot ? "✅ آماده" : "⏳ آماده نیست");
    return `<div class="hg-pasur-seat team${team}${isTurn ? " turn" : ""}${seat ? "" : " empty"}">
      <b>${seat ? esc(seat.name || "بازیکن") : "صندلی خالی"}</b>
      <small>تیم ${faNum(team + 1)}${handCount != null && pasurPhase(tbl) !== "lobby" ? ` · 🂠 ${faNum(handCount)} کارت` : ""}${capCount != null && pasurPhase(tbl) !== "lobby" ? ` · گرفته: ${faNum(capCount)}` : ""}</small>
      ${tags.length ? `<small class="hg-pasur-tags">${tags.join(" · ")}</small>` : ""}
      ${pasurPhase(tbl) === "lobby" && seat?.bot && pasurIsHost(tbl)
        ? `<button type="button" class="hg-btn warn hg-pasur-mini" data-act="pasur-remove-bot" data-seat="${i}">حذف ربات</button>` : ""}
    </div>`;
  }
  function pasurScoreHTML(tbl) {
    const scores = Array.isArray(tbl.scores) ? tbl.scores : [0, 0];
    const sur = Array.isArray(tbl.surNet) ? tbl.surNet
      : typeof tbl.surNet === "number" ? [Math.max(0, tbl.surNet), Math.max(0, -tbl.surNet)] : [0, 0];
    const capTeam = Array.isArray(tbl.capturedCounts) && tbl.capturedCounts.length === 2
      ? tbl.capturedCounts : null;
    return `<div class="hg-pasur-scores" role="status">
      ${[0, 1].map((team) => `<div class="hg-pasur-score team${team}">
        <b>تیم ${faNum(team + 1)}: ${faNum(scores[team] || 0)}</b>
        <small>${sur[team] ? `⭐ سور: ${faNum(sur[team])}` : "بدون سور"}${capTeam ? ` · کارت گرفته: ${faNum(capTeam[team] || 0)}` : ""}</small>
      </div>`).join("")}
      <div class="hg-pasur-score meta"><b>هدف: ${faNum(62)}</b>
        <small>دست ${faNum(tbl.handNumber || 1)} · پخش ${faNum((tbl.dealIndex ?? 0) + 1)} از ${faNum(3)} · دسته: ${faNum(tbl.deckCount ?? 0)}</small></div>
    </div>`;
  }
  function pasurLastPlayHTML(tbl) {
    const lp = tbl.lastPlay;
    if (!lp || !lp.card) return "";
    const seat = pasurSeats(tbl)[lp.seat];
    const captured = Array.isArray(lp.captured) ? lp.captured : [];
    return `<p class="hg-pasur-last" role="status">${esc(seat?.name || "بازیکن")} ${esc(pasurCardFa(lp.card))} را بازی کرد${captured.length ? ` و ${faNum(captured.length)} کارت گرفت` : " و روی زمین گذاشت"}${lp.sur ? " · ⭐ سور!" : ""}</p>`;
  }
  function pasurHandScoreHTML(tbl) {
    const hs = tbl.lastHandScore;
    if (hs == null) return "";
    let rows = "";
    if (Array.isArray(hs)) {
      rows = hs.map((v, team) => `<li>تیم ${faNum(team + 1)}: ${faNum(typeof v === "object" ? (v.total ?? v.points ?? 0) : v)} امتیاز</li>`).join("");
    } else if (typeof hs === "object") {
      const labels = { clubs: "اکثریت گشنیز", twoClubs: "۲ گشنیز", tenDiamonds: "۱۰ خشت",
        jacks: "سربازها", aces: "آس‌ها", surs: "سور", sur: "سور", total: "جمع دست" };
      rows = Object.entries(hs).filter(([, v]) => typeof v === "number" ||
        (Array.isArray(v) && v.every((x) => typeof x === "number")))
        .map(([k, v]) => `<li>${esc(labels[k] || k)}: ${Array.isArray(v) ? v.map(faNum).join(" / ") : faNum(v)}</li>`).join("");
    }
    return rows ? `<div class="hg-pasur-breakdown"><b>امتیاز این دست</b><ul>${rows}</ul></div>` : "";
  }
  function pasurLobbyHTML() {
    const offline = myId() == null;
    const list = (P.list || []).map((t) => `<div class="hg-pasur-table-row">
        <span><b dir="ltr">${esc(t.code)}</b><small>میزبان: ${esc(t.hostName || "—")} · ${faNum(t.seated ?? 0)}/${faNum(4)} بازیکن${t.spectators ? ` · ${faNum(t.spectators)} تماشاگر` : ""} · ${pasurPhase(t) === "lobby" ? "در انتظار شروع" : "در حال بازی"}</small></span>
        <span class="hg-pasur-row-btns">
          <button type="button" class="hg-btn primary hg-pasur-mini" data-act="pasur-join" data-code="${esc(t.code)}" ${offline ? "disabled" : ""}>نشستن</button>
          <button type="button" class="hg-btn hg-pasur-mini" data-act="pasur-spectate" data-code="${esc(t.code)}" ${offline ? "disabled" : ""}>تماشا</button>
        </span></div>`).join("");
    return `<div class="hg-pasur" dir="rtl" lang="fa">
      ${kindSeg()}
      <p class="hg-pasur-title">🃏 پاسور چهارنفرهٔ تیمی</p>
      <p class="hg-pasur-sub">${offline ? "برای بازی پاسور باید به دفتر وصل باشی." :
        "میز بساز و کدش را به هم‌تیمی‌ها بده، یا با کد وارد میز شو. صندلی خالی را ربات پر می‌کند."}</p>
      ${P.error ? `<p class="hg-pasur-error" role="alert">${esc(P.error)}</p>` : ""}
      <div class="hg-actions">
        <button type="button" class="hg-btn primary" data-act="pasur-create" ${offline ? "disabled" : ""}>➕ ساخت میز</button>
        <button type="button" class="hg-btn" data-act="pasur-quick-bots" ${offline ? "disabled" : ""}>🤖 بازی با ربات‌ها</button>
        <button type="button" class="hg-btn" data-act="pasur-refresh" ${offline ? "disabled" : ""}>🔄 تازه‌سازی فهرست</button>
      </div>
      <div class="hg-pasur-join">
        <label for="hg-pasur-code">کد میز:</label>
        <input class="hg-input" id="hg-pasur-code" data-field="pasur-code" dir="ltr"
          inputmode="text" autocomplete="off" maxlength="12" placeholder="CODE"
          value="${esc(P.joinCode)}">
        <button type="button" class="hg-btn primary" data-act="pasur-join-code" ${offline ? "disabled" : ""}>ورود</button>
        <button type="button" class="hg-btn" data-act="pasur-spectate-code" ${offline ? "disabled" : ""}>تماشا</button>
      </div>
      <div class="hg-pasur-list">${list || `<p class="hg-pasur-sub">فعلاً میز بازی نیست؛ اولین میز را تو بساز.</p>`}</div>
      ${pasurRulesHTML()}
    </div>`;
  }
  function pasurTableHTML(tbl) {
    const phase = pasurPhase(tbl);
    const seats = pasurSeats(tbl);
    const seated = seats.filter(Boolean).length;
    const mine = pasurSeated(tbl) ? seats[tbl.mySeat] : null;
    const spectating = !pasurSeated(tbl);
    const allReady = seated === 4 && seats.every((s) => s && (s.ready || s.bot));
    const myTurn = pasurMyTurn(tbl);
    const legal = P.selCard ? pasurLegalCaptures(P.selCard, tbl.floor || []) : [];
    const pickable = new Set(legal.flat());
    const captureValid = P.selCard && (legal.length === 0
      ? P.selCapture.size === 0
      : legal.some((set) => set.length === P.selCapture.size &&
          set.every((c) => P.selCapture.has(c))));
    let status = "";
    if (phase === "lobby") status = spectating ? "👀 داری تماشا می‌کنی؛ بازی هنوز شروع نشده"
      : seated < 4 ? `منتظر بازیکن‌ها (${faNum(seated)} از ${faNum(4)})`
      : allReady ? "همه آماده‌اند؛ میزبان می‌تواند شروع کند" : "همه باید آماده شوند";
    else if (phase === "playing") status = spectating
      ? `👀 تماشاگر · نوبت ${esc(seats[tbl.turn]?.name || "بازیکن")} است`
      : myTurn ? "نوبت توست؛ یک کارت انتخاب کن"
      : `نوبت ${esc(seats[tbl.turn]?.name || "بازیکن")} است`;
    else if (phase === "handEnd") status = "دست تمام شد";
    else if (phase === "matchEnd") status = tbl.winnerTeam != null
      ? `🏆 تیم ${faNum(tbl.winnerTeam + 1)} برندهٔ مسابقه شد` : "مسابقه تمام شد";
    const floorCards = (tbl.floor || []).map((id) => pasurCardHTML(id, {
      act: myTurn && P.selCard ? "pasur-floor-card" : null,
      sel: P.selCapture.has(id), pickable: pickable.has(id),
      disabled: !(myTurn && P.selCard && pickable.has(id)),
    })).join("");
    const handCards = (tbl.myHand || []).map((id) => pasurCardHTML(id, {
      act: "pasur-hand-card", sel: P.selCard === id, disabled: !myTurn,
    })).join("");
    let hint = "";
    if (myTurn && P.selCard) {
      hint = legal.length === 0
        ? `${pasurCardFa(P.selCard)} چیزی نمی‌گیرد و روی زمین می‌ماند.`
        : legal.length === 1
          ? `گرفتن اجباری است؛ ${faNum(legal[0].length)} کارت زمین انتخاب شد.`
          : `چند ترکیب ممکن است؛ کارت‌های زمین را طوری انتخاب کن که جمعشان با ${pasurCardFa(P.selCard)} شود ۱۱.`;
    }
    return `<div class="hg-pasur" dir="rtl" lang="fa">
      ${kindSeg()}
      <div class="hg-pasur-head">
        <span>میز <b dir="ltr">${esc(tbl.code || "")}</b></span>
        <button type="button" class="hg-btn hg-pasur-mini" data-act="pasur-copy">📋 کپی کد</button>
        ${spectating ? `<span class="hg-pasur-badge">👀 تماشاگر</span>` : ""}
        ${tbl.spectatorCount ? `<span class="hg-pasur-badge">${faNum(tbl.spectatorCount)} تماشاگر</span>` : ""}
      </div>
      ${P.error ? `<p class="hg-pasur-error" role="alert">${esc(P.error)}</p>` : ""}
      <p class="hg-pasur-status" role="status">${status}</p>
      ${pasurScoreHTML(tbl)}
      <div class="hg-pasur-seats">${[0, 1, 2, 3].map((i) => pasurSeatHTML(tbl, i)).join("")}</div>
      ${pasurLastPlayHTML(tbl)}
      ${phase !== "lobby" ? `<div class="hg-pasur-floor" aria-label="کارت‌های زمین">
          <span class="hg-pasur-zone-label">زمین</span>
          <div class="hg-pasur-cards">${floorCards || `<span class="hg-pasur-empty">زمین خالی است</span>`}</div>
        </div>` : ""}
      ${phase === "handEnd" || phase === "matchEnd" ? pasurHandScoreHTML(tbl) : ""}
      ${!spectating && phase !== "lobby" ? `<div class="hg-pasur-hand" aria-label="کارت‌های دست شما">
          <span class="hg-pasur-zone-label">دست شما${mine ? ` · تیم ${faNum((tbl.mySeat % 2) + 1)}` : ""}</span>
          <div class="hg-pasur-cards">${handCards || `<span class="hg-pasur-empty">کارتی در دست نداری</span>`}</div>
          ${hint ? `<p class="hg-pasur-hint" role="status">${esc(hint)}</p>` : ""}
        </div>` : ""}
      <div class="hg-actions hg-pasur-actions">
        ${phase === "lobby" && !spectating ? `
          <button type="button" class="hg-btn ${mine?.ready ? "" : "primary"}" data-act="pasur-ready">
            ${mine?.ready ? "↩️ آماده نیستم" : "✅ آماده‌ام"}</button>
          ${pasurIsHost(tbl) && seated < 4 ? `<button type="button" class="hg-btn" data-act="pasur-add-bot">🤖 افزودن ربات</button>` : ""}
          ${pasurIsHost(tbl) ? `<button type="button" class="hg-btn primary" data-act="pasur-start" ${allReady ? "" : "disabled"}>▶️ شروع بازی</button>` : ""}
        ` : ""}
        ${phase === "playing" && !spectating ? `
          <button type="button" class="hg-btn primary" data-act="pasur-play" ${myTurn && captureValid ? "" : "disabled"}>
            ${P.selCard ? (legal.length ? "گرفتن و بازی‌کردن" : "بازی‌کردن روی زمین") : "اول کارت انتخاب کن"}</button>
          ${P.selCard ? `<button type="button" class="hg-btn" data-act="pasur-clear-sel">لغو انتخاب</button>` : ""}
        ` : ""}
        ${phase === "handEnd" && pasurIsHost(tbl) ? `<button type="button" class="hg-btn primary" data-act="pasur-rematch">▶️ دست بعد</button>` : ""}
        ${phase === "matchEnd" && pasurIsHost(tbl) ? `<button type="button" class="hg-btn primary" data-act="pasur-rematch">🔁 بازی دوباره</button>` : ""}
        ${(phase === "handEnd" || phase === "matchEnd") && !pasurIsHost(tbl) && !spectating ? `<span class="hg-pasur-badge">منتظر میزبان برای ادامه</span>` : ""}
        <button type="button" class="hg-btn warn" data-act="pasur-leave">${spectating ? "پایان تماشا" : "ترک میز"}</button>
      </div>
      ${pasurRulesHTML()}
    </div>`;
  }
  function pasurHTML() {
    return P.table ? pasurTableHTML(P.table) : pasurLobbyHTML();
  }
  function pasurRerender() {
    if (isOpen() && tab === "games" && kindSel === "pasur") renderGames();
    updateBadge();
  }
  function onPasurList(msg) {
    P.list = Array.isArray(msg?.tables) ? msg.tables : [];
    pasurRerender();
  }
  function onPasurSeat(msg) {
    if (msg?.code && msg?.seatToken) {
      store.set("nestwork-pasur-seat", { code: msg.code, seat: msg.seat, seatToken: msg.seatToken });
    }
  }
  function onPasurError(msg) {
    P.error = String(msg?.message || "خطایی پیش آمد؛ دوباره تلاش کن");
    if (/صندلی شما پیدا نشد|چنین میزی پیدا نشد/.test(P.error)) {
      try { localStorage.removeItem("nestwork-pasur-seat"); } catch (_) {}
      P.error = "";
      pasurRerender();
      return;
    }
    P.quickBots = false;
    toast(P.error);
    pasurRerender();
  }
  function onPasurState(msg) {
    const tbl = msg?.table || null;
    if (!tbl) { P.table = null; P.selCard = null; P.selCapture.clear(); pasurRerender(); return; }
    if (typeof tbl.seq === "number" && tbl.seq < P.lastSeq && P.table?.code === tbl.code) return;
    if (typeof tbl.seq === "number") P.lastSeq = tbl.seq;
    const prevTurn = P.table && pasurMyTurn(P.table);
    P.table = tbl;
    P.error = "";
    if (!pasurMyTurn(tbl) || !(tbl.myHand || []).includes(P.selCard)) {
      P.selCard = null; P.selCapture.clear();
    }
    if (!prevTurn && pasurMyTurn(tbl)) toast("🃏 نوبت توست در پاسور");
    // Quick-bots automation: fill seats, ready up, start.
    if (P.quickBots && pasurPhase(tbl) === "lobby" && pasurIsHost(tbl)) {
      const seats = pasurSeats(tbl);
      const seated = seats.filter(Boolean).length;
      if (seated < 4) pasurSend("addBot", { code: tbl.code });
      else {
        const mine = pasurSeated(tbl) ? seats[tbl.mySeat] : null;
        if (mine && !mine.ready) pasurSend("ready", { code: tbl.code, ready: true });
        else if (seats.every((s) => s && (s.ready || s.bot))) {
          P.quickBots = false;
          pasurSend("start", { code: tbl.code });
        }
      }
    } else if (pasurPhase(tbl) !== "lobby") P.quickBots = false;
    pasurRerender();
  }
  function pasurSelectHandCard(cardId) {
    const tbl = P.table;
    if (!pasurMyTurn(tbl)) return;
    if (P.selCard === cardId) { P.selCard = null; P.selCapture.clear(); }
    else {
      P.selCard = cardId;
      const legal = pasurLegalCaptures(cardId, tbl.floor || []);
      P.selCapture = new Set(legal.length === 1 ? legal[0] : []);
    }
    pasurRerender();
  }
  function pasurToggleFloorCard(cardId) {
    const tbl = P.table;
    if (!pasurMyTurn(tbl) || !P.selCard) return;
    const legal = pasurLegalCaptures(P.selCard, tbl.floor || []);
    if (!legal.flat().includes(cardId)) return;
    if (P.selCapture.has(cardId)) P.selCapture.delete(cardId);
    else P.selCapture.add(cardId);
    pasurRerender();
  }
  function pasurPlay() {
    const tbl = P.table;
    if (!pasurMyTurn(tbl) || !P.selCard) return;
    const legal = pasurLegalCaptures(P.selCard, tbl.floor || []);
    const valid = legal.length === 0 ? P.selCapture.size === 0
      : legal.some((set) => set.length === P.selCapture.size &&
          set.every((c) => P.selCapture.has(c)));
    if (!valid) { toast("ترکیب انتخابی درست نیست؛ جمع کارت‌ها باید ۱۱ شود"); return; }
    pasurSend("play", { code: tbl.code, card: P.selCard, capture: [...P.selCapture] });
    P.selCard = null; P.selCapture.clear();
    pasurRerender();
  }
  function onPasurLeft() {
    try { localStorage.removeItem("nestwork-pasur-seat"); } catch (_) {}
    P.table = null; P.selCard = null; P.selCapture.clear(); P.quickBots = false; P.lastSeq = -1;
    pasurRerender();
  }
  function pasurLeave() {
    if (P.table) pasurSend("leave", { code: P.table.code });
    try { localStorage.removeItem("nestwork-pasur-seat"); } catch (_) {}
    P.table = null; P.selCard = null; P.selCapture.clear(); P.quickBots = false; P.lastSeq = -1;
    pasurSend("list");
    pasurRerender();
  }

  // ---- Dock button + invite badge ----
  let badgeEl = null;
  function updateBadge() {
    if (!badgeEl) return;
    let show = false;
    if (P.table && pasurMyTurn(P.table)) show = true;
    else if (G && isTableKind(G.kind)) {
      const meIdx = G.players.findIndex((p) => String(p.id) === String(myId()));
      show = (G.phase === "invite" && !tableExpired(G) && meIdx < 0 &&
          G.players.length < TABLE_MAX[G.kind]) ||
        (G.phase === "playing" && meIdx >= 0 && G.state?.turn === meIdx);
    } else {
      show = G && G.phase === "invite" && !inviteExpired() &&
        String(G.hostId) !== String(myId()) &&
        (G.inviteTo == null || String(G.inviteTo) === String(myId())) &&
        dismissedInvite !== G.gameId;
    }
    badgeEl.style.display = show ? "grid" : "none";
  }
  let dockOk = false;
  try {
    if (typeof ctx.addDockButton === "function") {
      const el = ctx.addDockButton({ id: "games", icon: "🎲", label: "Games & music",
        onClick: () => open("games") });
      dockOk = true;
      if (el && el.appendChild) {
        if (window.getComputedStyle && getComputedStyle(el).position === "static") {
          el.style.position = "relative";
        }
        badgeEl = document.createElement("span");
        badgeEl.className = "hg-badge";
        badgeEl.textContent = "!";
        badgeEl.style.display = "none";
        el.appendChild(badgeEl);
      }
    }
  } catch (_) { dockOk = false; }
  if (!dockOk) {
    const btn = document.createElement("button");
    btn.className = "hg-fallback-dock";
    btn.textContent = "🎲";
    btn.setAttribute("aria-label", "Games and music");
    btn.addEventListener("click", () => open("games"));
    badgeEl = document.createElement("span");
    badgeEl.className = "hg-badge";
    badgeEl.textContent = "!";
    badgeEl.style.display = "none";
    btn.appendChild(badgeEl);
    document.body.appendChild(btn);
  }

  // Connect Four ghost-disc preview: hovering/focusing a column shows
  // where the disc would land.
  overlay.addEventListener("mouseover", (e) => {
    const colBtn = e.target.closest(".hg-c4-col, .hg-cell-c4");
    overlay.querySelectorAll(".hg-cell-c4.ghost").forEach((el) => el.classList.remove("ghost"));
    if (!colBtn || colBtn.disabled) return;
    const col = +colBtn.dataset.col;
    const cells = overlay.querySelectorAll(".hg-cell-c4");
    for (let r = 5; r >= 0; r--) {
      const cellEl = cells[r * 7 + col];
      if (cellEl && !cellEl.classList.contains("p1") && !cellEl.classList.contains("p2")) {
        cellEl.classList.add("ghost");
        break;
      }
    }
  });

  // ---- Panel events ----
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) { close(); return; }
    ensureAudio(); // any click inside the panel unlocks audio for effects
    const cell = e.target.closest("[data-cell]");
    const col = e.target.closest("[data-col]");
    const ludoToken = e.target.closest("[data-ludo-token]");
    if (ludoToken && !ludoToken.disabled) { ludoMoveTable(+ludoToken.dataset.ludoToken); return; }
    const bgPoint = e.target.closest("[data-bg-point]");
    if (bgPoint && !bgPoint.closest("[data-act]")) {
      bgSelectPoint(+bgPoint.dataset.bgPoint); return;
    }
    if (cell && !cell.disabled) {
      if (mode === "online") moveOnline(+cell.dataset.cell); else moveBotGame(+cell.dataset.cell);
      return;
    }
    if (col && !col.disabled) {
      if (mode === "online") moveOnline(+col.dataset.col); else moveBotGame(+col.dataset.col);
      return;
    }
    const btn = e.target.closest("[data-act]");
    if (!btn || btn.disabled) return;
    const act = btn.dataset.act;
    if (act === "close") close();
    else if (act === "tab") setTab(btn.dataset.tab);
    else if (act === "mode") { mode = btn.dataset.mode; renderGames(); }
    else if (act === "kind") { kindSel = btn.dataset.kind; if (kindSel === "pasur") { pasurReclaim(); pasurSend("list"); } renderGames(); }
    else if (act === "create-invite") createInvite();
    else if (act === "create-table") createTable();
    else if (act === "table-join") joinTable();
    else if (act === "table-add-bot") addTableBot();
    else if (act === "table-start") startTable();
    else if (act === "table-leave-seat") leaveSeat();
    else if (act === "table-leave") leaveTable();
    else if (act === "table-end") endTable();
    else if (act === "table-rematch") rematchTable();
    else if (act === "table-roll") rollTable();
    else if (act === "table-skip") skipTableTurn();
    else if (act === "table-solo-start") soloStartTable();
    else if (act === "table-solo-clear") { tableToken++; T = null; renderGames(); }
    else if (act === "ludo-bots") {
      ludoBotCount = Math.max(1, Math.min(3, +btn.dataset.n || 3));
      store.set("nestwork-ludo-bots", ludoBotCount);
      renderGames();
    }
    else if (act === "ludo-move") ludoMoveTable(+btn.dataset.token);
    else if (act === "bg-move") bgMoveTable({
      from: +btn.dataset.from, to: +btn.dataset.to, die: +btn.dataset.die });
    else if (act === "bg-undo") undoBgMove();
    else if (act === "accept-invite") acceptInvite();
    else if (act === "decline-invite") declineInvite();
    else if (act === "undismiss-invite") { dismissedInvite = null; renderGames(); updateBadge(); }
    else if (act === "end-game") endGame();
    else if (act === "rematch") rematchOnline();
    else if (act === "rematch-req") { if (G) pushGame({ rematchReq: myId() }); }
    else if (act === "continue-bot") continueWithBot();
    else if (act === "bot-start") startBot();
    else if (act === "bot-rematch") botRematch();
    else if (act === "bot-new") { botToken++; B = null; renderGames(); }
    else if (act === "bot-level") {
      botLevel = Math.max(0, Math.min(2, +btn.dataset.level || 0));
      store.set("nestwork-bot-level", botLevel);
      renderGames();
    }
    else if (act === "pasur-create") { P.error = ""; pasurSend("create"); }
    else if (act === "pasur-quick-bots") { P.error = ""; P.quickBots = true; pasurSend("create"); }
    else if (act === "pasur-refresh") pasurSend("list");
    else if (act === "pasur-join") pasurSend("join", { code: btn.dataset.code });
    else if (act === "pasur-spectate") pasurSend("spectate", { code: btn.dataset.code });
    else if (act === "pasur-join-code") {
      const code = (P.joinCode || "").trim().toUpperCase();
      if (code) pasurSend("join", { code }); else toast("کد میز را وارد کن");
    }
    else if (act === "pasur-spectate-code") {
      const code = (P.joinCode || "").trim().toUpperCase();
      if (code) pasurSend("spectate", { code }); else toast("کد میز را وارد کن");
    }
    else if (act === "pasur-ready") {
      const mine = pasurSeated(P.table) ? pasurSeats(P.table)[P.table.mySeat] : null;
      pasurSend("ready", { code: P.table?.code, ready: !mine?.ready });
    }
    else if (act === "pasur-add-bot") pasurSend("addBot", { code: P.table?.code });
    else if (act === "pasur-remove-bot") pasurSend("removeBot", { code: P.table?.code, seat: +btn.dataset.seat });
    else if (act === "pasur-start") pasurSend("start", { code: P.table?.code });
    else if (act === "pasur-rematch") pasurSend("rematch", { code: P.table?.code });
    else if (act === "pasur-leave") pasurLeave();
    else if (act === "pasur-hand-card") pasurSelectHandCard(btn.dataset.card);
    else if (act === "pasur-floor-card") pasurToggleFloorCard(btn.dataset.card);
    else if (act === "pasur-play") pasurPlay();
    else if (act === "pasur-clear-sel") { P.selCard = null; P.selCapture.clear(); pasurRerender(); }
    else if (act === "pasur-rules") { P.rulesOpen = !P.rulesOpen; pasurRerender(); }
    else if (act === "pasur-copy") {
      const code = P.table?.code || "";
      try {
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(code);
        toast(`کد میز کپی شد: ${code}`);
      } catch (_) { toast(`کد میز: ${code}`); }
    }
    else if (act === "music-mood") {
      // Picking a mood while music plays switches it for everyone
      if (M.playing) playMusic(btn.dataset.mood);
      else { selectedMood = btn.dataset.mood; renderMusic(); }
    }
    else if (act === "music-play") playMusic(selectedMood);
    else if (act === "music-stop") stopMusic();
    else if (act === "music-pause") pauseTrack();
    else if (act === "music-resume") resumeTrack();
    else if (act === "music-track-play") playTrack(btn.dataset.id);
    else if (act === "music-track-delete") deleteTrack(btn.dataset.id);
    else if (act === "music-listen") {
      musicLocal.listen = !musicLocal.listen;
      if (musicLocal.listen) tryStartMusicAudio();
      else { stopScheduler(); applyTrackPlayback(); }
      renderMusic();
    }
    else if (act === "music-listen-on") {
      musicLocal.listen = true;
      ensureAudio();
      tryStartMusicAudio();
      renderMusic();
    }
    else if (act === "wish-make") makeWish();
    else if (act === "wish-share") shareWish();
    else if (act === "wish-clear") {
      wishes = []; store.set("nestwork-wishes", wishes); renderFountain();
    }
  });
  overlay.addEventListener("input", (e) => {
    const field = e.target.dataset && e.target.dataset.field;
    if (field === "volume") {
      musicLocal.volume = Math.max(0, Math.min(1, (+e.target.value || 0) / 100));
      store.set("nestwork-music-vol", musicLocal.volume);
      applyVolume();
      if (trackAudio) trackAudio.volume = musicLocal.listen ? Math.pow(musicLocal.volume, 1.5) * 0.9 : 0;
    } else if (field === "pasur-code") {
      P.joinCode = e.target.value.toUpperCase();
    } else if (field === "wish") {
      draftWish = e.target.value;
    }
  });
  overlay.addEventListener("change", (e) => {
    if (e.target.dataset && e.target.dataset.field === "inviteTo") {
      inviteToSel = e.target.value;
    }
    if (e.target.dataset && e.target.dataset.field === "music-upload") {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (file) uploadTrack(file);
    }
  });
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Enter" && e.target.dataset && e.target.dataset.field === "wish") makeWish();
    if (e.key === "Enter" && e.target.dataset && e.target.dataset.field === "pasur-code") {
      const code = (P.joinCode || "").trim().toUpperCase();
      if (code) pasurSend("join", { code });
    }
  });
  document.addEventListener("pointerdown", () => {
    if (musicLocal.pending && M.playing && musicLocal.listen) tryStartMusicAudio();
  });
  // Expose playback state for QA/diagnostics (read-only).
  window.__nestworkMusic = () => ({
    playing: M.playing, kind: M.kind, paused: M.paused, title: M.trackTitle,
    position: trackPosition(),
    audioTime: trackAudio ? trackAudio.currentTime : null,
    audioPaused: trackAudio ? trackAudio.paused : null,
    libraryCount: lib.tracks ? lib.tracks.length : null,
  });

  // ---- Context wiring: sync, interact, presence ----
  function unwrapSyncValue(val) {
    if (val && typeof val === "object" && "data" in val &&
        !("v" in val) && !("playing" in val)) return val.data;
    return val;
  }
  function handleSync(channel, data) {
    if (channel === "game") onGameSync(data);
    else if (channel === "music") onMusicSync(data);
  }
  function handleSyncPayload(p) {
    if (!p || typeof p !== "object") return;
    if (p.channel && p.data !== undefined) handleSync(p.channel, p.data);
    if (p.sync && typeof p.sync === "object") {
      for (const [channel, val] of Object.entries(p.sync)) {
        handleSync(channel, unwrapSyncValue(val));
      }
    }
  }
  function onInteract(payload) {
    const id = typeof payload === "number" ? payload
      : payload && (payload.id ?? payload.interact);
    if (id === 6) open("games");
    else if (id === 7) open("music");
    else if (id === 12) open("fountain");
  }
  function onPeerLeave(payload) {
    const id = payload && typeof payload === "object" ? payload.id : payload;
    if (id == null || !G) return;
    if (isTableKind(G.kind)) {
      const idx = G.players.findIndex((p) => String(p.id) === String(id));
      if (idx < 0 || G.players[idx].left) return;
      const meIdx = G.players.findIndex((p) => String(p.id) === String(myId()));
      if (meIdx < 0) return; // spectators don't rewrite the table
      // The host marks departures; if the host left, the earliest remaining
      // human takes over hosting (and bot driving).
      const hostLeft = String(G.hostId) === String(id);
      const successor = G.players.findIndex((p, i) => i !== idx && !p.bot && !p.left);
      if (!hostLeft && String(G.hostId) !== String(myId())) return;
      if (hostLeft && successor !== meIdx) return;
      const tbl = G;
      if (tbl.phase === "invite") {
        if (hostLeft) {
          pushGame({ phase: "idle", state: null, players: [],
            msg: `${tbl.hostName} left, so the ${KIND_NAME[tbl.kind]} table closed.` });
        } else {
          tbl.players = tbl.players.filter((_, i) => i !== idx);
          tbl.scores = (tbl.scores || []).filter((_, i) => i !== idx);
          commitTable(tbl, { players: tbl.players, scores: tbl.scores });
        }
        return;
      }
      if (tbl.phase !== "playing") return;
      snapshotPrev(tbl);
      const name = tbl.players[idx].name;
      tbl.players = tbl.players.map((p, i) => i === idx ? { ...p, left: true } : p);
      if (hostLeft) { tbl.hostId = myId(); tbl.hostName = myName(); }
      if (tbl.kind === "ludo") applyLudoLeave(tbl.state, idx);
      else applyBgLeave(tbl.state, idx);
      commitTable(tbl, { players: tbl.players, hostId: tbl.hostId, hostName: tbl.hostName });
      toast(`⚠️ ${name} left the ${KIND_NAME[tbl.kind]} table`);
      return;
    }
    const isHost = String(G.hostId) === String(id);
    const isGuest = String(G.guestId) === String(id);
    if (!isHost && !isGuest) return;
    if (G.phase === "playing" && myMark()) {
      opponentLeft = true;
      toast("⚠️ Your opponent left the office; you can finish the game against the bot");
      if (isOpen() && tab === "games") renderGames();
    } else if (G.phase === "invite" && isHost && String(G.hostId) !== String(myId())) {
      G = { ...G, phase: "idle", msg: `${G.hostName} left, so the invite was cancelled.` };
      if (isOpen() && tab === "games") renderGames();
      updateBadge();
    }
  }
  if (typeof ctx.on === "function") {
    ctx.on("sync", handleSyncPayload);
    ctx.on("join", handleSyncPayload);
    ctx.on("interact", onInteract);
    ctx.on("peer-leave", onPeerLeave);
    ctx.on("peer-join", () => {
      if (isOpen() && tab === "games" && mode === "online") renderGames();
    });
  }
  if (typeof net.on === "function") {
    net.on("sync", handleSyncPayload);
    net.on("welcome", handleSyncPayload);
    // Pasur is server-authoritative over dedicated message types (net.js
    // emits every incoming msg.t); reconnect reclaims the seat by token.
    net.on("pasur-list", onPasurList);
    net.on("pasur-state", onPasurState);
    net.on("pasur-error", onPasurError);
    net.on("pasur-seat", onPasurSeat);
    net.on("pasur-left", onPasurLeft);
    net.on("welcome", () => { pasurReclaim(); if (kindSel === "pasur") pasurSend("list"); });
  }

  const handle = {
    open, close,
    openGames: () => open("games"),
    openMusic: () => open("music"),
    openFountain: () => open("fountain"),
    state: () => ({ game: G, music: M, bot: B, pasur: P.table, pasurList: P.list }),
  };
  window.__nestworkGames = handle;
  return handle;
}
