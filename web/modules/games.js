// Nestwork — in-office fun (agent 10): multiplayer tic-tac-toe and Connect Four
// over the "game" sync channel, a procedural WebAudio music corner over the
// "music" sync channel, and a wishing fountain.
// Winner logic mirrors Blood (office_ttt_winner / office_c4_winner): if the
// Blood functions are available they are first self-tested against known
// boards and only used on a full match; otherwise the equivalent JS below
// is authoritative.
// Connect Four encoding for Blood: three u32 words (lo, mid, hi) hold the
// 42 cells x 2 bits = 84 bits; cell index = col * 6 + row (row 0 at the
// bottom), cells 0..15 in lo, 16..31 in mid, 32..41 in hi.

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
  let M = { playing: false, mood: "calm", by: null, byName: "", startedAt: 0, seed: 1, seq: 0 };
  let selectedMood = "calm";
  const musicLocal = { listen: true, volume: store.get("nestwork-music-vol", 0.7), pending: false };
  let wishes = store.get("nestwork-wishes", []);
  if (!Array.isArray(wishes)) wishes = [];
  let lastFortune = -1, wishing = false, lastWish = "";
  const toastedKeys = new Set();
  const toastOnce = (key, msg) => { if (!toastedKeys.has(key)) { toastedKeys.add(key); toast(msg); } };

  const KIND_NAME = { ttt: "tic-tac-toe", c4: "Connect Four" };
  const emptyBoard = (kind) => new Array(kind === "ttt" ? 9 : 42).fill(0);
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
      return `<div class="hg-board-ttt" role="grid" aria-label="Tic-tac-toe board">${cells}</div>`;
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
    return `<div class="hg-c4-wrap"><div class="hg-c4-cols">${cols}</div>
      <div class="hg-board-c4" role="grid" aria-label="Connect Four board">${cells}</div></div>`;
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
    const seg = `<div class="hg-seg" role="tablist" aria-label="Opponent type">
      <button data-act="mode" data-mode="online" class="${mode === "online" ? "on" : ""}">👥 Two players</button>
      <button data-act="mode" data-mode="bot" class="${mode === "bot" ? "on" : ""}">🤖 Solo vs bot</button>
    </div>`;
    el.innerHTML = seg + (mode === "online" ? onlineHTML() : botHTML());
  }
  function kindSeg() {
    return `<div class="hg-seg" aria-label="Choose a game">
      <button data-act="kind" data-kind="ttt" class="${kindSel === "ttt" ? "on" : ""}">✕○ Tic-tac-toe</button>
      <button data-act="kind" data-kind="c4" class="${kindSel === "c4" ? "on" : ""}">🔴🟡 Connect Four</button>
    </div>`;
  }
  function createFormHTML(note = "") {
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
          : "Nobody else is online right now; leave an open invite or warm up against the bot 🤖"}</p>`;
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
    return `<p class="hg-status">${status}</p>${scores}
      ${boardHTML(G.kind, G.board, { winLine: G.winLine, lastMove: G.lastMove, interactive })}
      ${actions ? `<div class="hg-actions">${actions}</div>` : ""}
      ${!mark ? `<p class="hg-sub">A two-player game is in progress; you can send an invite once it ends.</p>` : ""}`;
  }
  function botHTML() {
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
    return `<p class="hg-status">${status}</p>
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
    if (!["ttt", "c4"].includes(d.kind)) return null;
    if (!["invite", "playing", "done", "idle"].includes(d.phase)) return null;
    const len = d.kind === "ttt" ? 9 : 42;
    const board = Array.from({ length: len }, (_, i) => {
      const v = Array.isArray(d.board) ? d.board[i] : 0;
      return v === 1 || v === 2 ? v : 0;
    });
    const num = (v, dflt = 0) => (Number.isFinite(+v) ? +v : dflt);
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
    G = incoming;
    const mark = myMark();
    if (mark) opponentLeft = false;
    if (G.phase === "invite" && !inviteExpired() && String(G.hostId) !== String(myId()) &&
        (G.inviteTo == null || String(G.inviteTo) === String(myId()))) {
      toastOnce(`invite:${G.gameId}`,
        `🎮 ${G.hostName} invited you to ${KIND_NAME[G.kind]}; accept it from the 🎲 dock button`);
      sfx("ding");
    }
    if (prev && prev.phase === "invite" && G.phase === "playing" &&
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
  function playMusic(moodId) {
    selectedMood = moodId;
    M = { playing: true, mood: moodId, by: myId(), byName: myName(),
      startedAt: Date.now(), seed: (Math.random() * 1e9) | 0,
      seq: Math.max(Date.now(), (M.seq || 0) + 1) };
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
    toast("⏹ Music stopped for everyone");
    if (isOpen() && tab === "music") renderMusic();
  }
  function onMusicSync(data) {
    if (!data || typeof data !== "object") return;
    const seq = Number.isFinite(+data.seq) ? +data.seq : 0;
    if (seq && M.seq && seq <= M.seq) return; // duplicate/stale
    const wasPlaying = M.playing;
    M = { playing: !!data.playing,
      mood: MUSIC_MOODS.some((m) => m.id === data.mood) ? data.mood : "calm",
      by: data.by ?? null, byName: String(data.byName || "A teammate").slice(0, 32),
      startedAt: Number.isFinite(+data.startedAt) ? +data.startedAt : Date.now(),
      seed: data.seed | 0, seq };
    selectedMood = M.mood;
    const mine = String(M.by) === String(myId());
    if (M.playing) {
      if (!mine) {
        toastOnce(`music:${seq}`, `🎵 ${M.byName} started ${moodById(M.mood).name} music`);
      }
      tryStartMusicAudio();
      if (musicLocal.pending && musicLocal.listen && !mine) {
        toastOnce(`music-pending:${seq}`,
          "🔊 Tap anywhere (or open the music tab) to hear the office music");
      }
    } else {
      stopScheduler();
      if (wasPlaying && !mine) toast("⏹ The office music stopped");
    }
    if (isOpen() && tab === "music") renderMusic();
  }
  function renderMusic() {
    const mood = moodById(M.playing ? M.mood : selectedMood);
    const eq = M.playing && musicLocal.listen && !musicLocal.pending
      ? `<span class="hg-eq" aria-hidden="true"><i></i><i></i><i></i><i></i></span>` : "";
    let status;
    if (M.playing) {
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
      <p class="hg-status">${status}</p>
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
        ${M.playing ? `<button class="hg-btn warn" data-act="music-stop">⏹ Stop for everyone</button>` : ""}
        <button class="hg-btn" data-act="music-listen">${musicLocal.listen ? "🔇 Mute for me" : "🔊 Unmute for me"}</button>
      </div>
      <div class="hg-row">
        <label class="hg-label" for="hg-volume">My volume</label>
        <input class="hg-range" id="hg-volume" data-field="volume" type="range" min="0" max="100"
          value="${Math.round(musicLocal.volume * 100)}" aria-label="My volume">
      </div>
      <p class="hg-sub">Volume and mute are personal; play and stop are shared with the whole office.
      Game sounds use the same volume.</p>`;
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

  // ---- Dock button + invite badge ----
  let badgeEl = null;
  function updateBadge() {
    if (!badgeEl) return;
    const show = G && G.phase === "invite" && !inviteExpired() &&
      String(G.hostId) !== String(myId()) &&
      (G.inviteTo == null || String(G.inviteTo) === String(myId())) &&
      dismissedInvite !== G.gameId;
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

  // ---- Panel events ----
  overlay.addEventListener("click", (e) => {
    if (e.target === overlay) { close(); return; }
    ensureAudio(); // any click inside the panel unlocks audio for effects
    const cell = e.target.closest("[data-cell]");
    const col = e.target.closest("[data-col]");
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
    else if (act === "kind") { kindSel = btn.dataset.kind; renderGames(); }
    else if (act === "create-invite") createInvite();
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
    else if (act === "music-mood") {
      // Picking a mood while music plays switches it for everyone
      if (M.playing) playMusic(btn.dataset.mood);
      else { selectedMood = btn.dataset.mood; renderMusic(); }
    }
    else if (act === "music-play") playMusic(selectedMood);
    else if (act === "music-stop") stopMusic();
    else if (act === "music-listen") {
      musicLocal.listen = !musicLocal.listen;
      if (musicLocal.listen) tryStartMusicAudio(); else stopScheduler();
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
    } else if (field === "wish") {
      draftWish = e.target.value;
    }
  });
  overlay.addEventListener("change", (e) => {
    if (e.target.dataset && e.target.dataset.field === "inviteTo") {
      inviteToSel = e.target.value;
    }
  });
  overlay.addEventListener("keydown", (e) => {
    if (e.key === "Escape") close();
    if (e.key === "Enter" && e.target.dataset && e.target.dataset.field === "wish") makeWish();
  });
  document.addEventListener("pointerdown", () => {
    if (musicLocal.pending && M.playing && musicLocal.listen) tryStartMusicAudio();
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
  }

  const handle = {
    open, close,
    openGames: () => open("games"),
    openMusic: () => open("music"),
    openFountain: () => open("fountain"),
    state: () => ({ game: G, music: M, bot: B }),
  };
  window.__nestworkGames = handle;
  return handle;
}
