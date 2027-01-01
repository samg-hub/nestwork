// Nestwork Ludo: pure rules + procedural SVG board. No DOM access in the
// logic half, so tools/games-test.mjs can simulate whole games in Node.
//
// Token progress (per player, relative to their own start square):
//   -1      in the yard (needs a 6 to enter)
//   0..50   on the shared 52-square track
//   51..55  in the private home column (safe)
//   56      finished (exact roll required; overshoot is not a legal move)
// Seats: 0 red (top-left), 1 green (top-right), 2 yellow (bottom-right),
// 3 blue (bottom-left). Seat s enters the track at absolute square s*13.
// Safe squares (no capture): the four start squares and the four stars.

export const LUDO_SEATS = [
  { id: "red", name: "Red", color: "#e5484d", dark: "#b4232a", soft: "#fde3e4" },
  { id: "green", name: "Green", color: "#30a46c", dark: "#1e7a4c", soft: "#dcf2e4" },
  { id: "yellow", name: "Yellow", color: "#f5b301", dark: "#b57f00", soft: "#fdf0cd" },
  { id: "blue", name: "Blue", color: "#3e7bfa", dark: "#2456b8", soft: "#dfe9fd" },
];
export const LUDO_SAFE = new Set([0, 8, 13, 21, 26, 34, 39, 47]);
export const LUDO_FINISH = 56;

// Seat assignment by player count: two players sit opposite each other.
export function ludoSeatsFor(count) {
  if (count === 2) return [0, 2];
  if (count === 3) return [0, 1, 2];
  return [0, 1, 2, 3];
}

export function createLudo(playerCount = 4) {
  const seats = ludoSeatsFor(Math.max(2, Math.min(4, playerCount | 0)));
  return {
    players: seats.map((seat) => ({
      seat, tokens: [-1, -1, -1, -1], left: false, captures: 0,
    })),
    turn: 0,            // index into players
    phase: "roll",      // roll | move | done
    dice: 0,
    sixStreak: 0,
    winner: -1,         // player index
    places: [],         // player indexes in finishing order (winner first)
    rolls: 0,
    lastMove: null,     // {player, token, from, to, captured:[{player,token}], extra, note}
    lastEvent: "",
  };
}

export const ludoAbs = (seat, progress) =>
  progress >= 0 && progress <= 50 ? (seat * 13 + progress) % 52 : -1;
export const ludoFinished = (p) => p.tokens.filter((t) => t === LUDO_FINISH).length;
export const ludoProgressScore = (p) =>
  p.tokens.reduce((sum, t) => sum + Math.max(0, t), 0);

// Legal token indexes for `playerIdx` with the given die value.
export function ludoLegalMoves(state, playerIdx, dice) {
  const p = state.players[playerIdx];
  if (!p || p.left || dice < 1 || dice > 6) return [];
  const out = [];
  p.tokens.forEach((t, i) => {
    if (t === LUDO_FINISH) return;
    if (t === -1) { if (dice === 6) out.push(i); return; }
    if (t + dice <= LUDO_FINISH) out.push(i);
  });
  return out;
}

// Would moving this token capture, and whom? Returns [{player, token}].
export function ludoCapturesAt(state, playerIdx, tokenIdx, dice) {
  const p = state.players[playerIdx];
  const t = p.tokens[tokenIdx];
  const to = t === -1 ? 0 : t + dice;
  const abs = ludoAbs(p.seat, to);
  if (abs < 0 || LUDO_SAFE.has(abs)) return [];
  const victims = [];
  state.players.forEach((q, qi) => {
    if (qi === playerIdx || q.left) return;
    q.tokens.forEach((qt, qti) => {
      if (ludoAbs(q.seat, qt) === abs) victims.push({ player: qi, token: qti });
    });
  });
  return victims;
}

function nextTurn(state, from) {
  const n = state.players.length;
  for (let k = 1; k <= n; k++) {
    const i = (from + k) % n;
    if (!state.players[i].left && ludoFinished(state.players[i]) < 4) return i;
  }
  return from;
}
function activeCount(state) {
  return state.players.filter((p) => !p.left).length;
}
// If only one active player remains (others left), they win by forfeit.
function checkForfeit(state) {
  if (state.phase === "done") return true;
  const alive = state.players.map((p, i) => (p.left ? -1 : i)).filter((i) => i >= 0);
  if (alive.length === 1 && state.players.length > 1) {
    state.winner = alive[0];
    state.places = [alive[0],
      ...state.players.map((_, i) => i).filter((i) => i !== alive[0])
        .sort((a, b) => ludoProgressScore(state.players[b]) - ludoProgressScore(state.players[a]))];
    state.phase = "done";
    state.lastEvent = "win-forfeit";
    return true;
  }
  return false;
}

// Roll the die for the current player. Mutates state; returns an event
// descriptor. Handles: three consecutive sixes forfeit the turn, no legal
// move passes (a six still grants another roll).
export function applyLudoRoll(state, dice) {
  if (state.phase !== "roll") return { ok: false, reason: "not-roll-phase" };
  const me = state.turn;
  state.dice = dice;
  state.rolls++;
  if (dice === 6) state.sixStreak++; else state.sixStreak = 0;
  if (state.sixStreak >= 3) {
    state.sixStreak = 0;
    state.lastMove = null;
    state.lastEvent = "three-sixes";
    state.turn = nextTurn(state, me);
    return { ok: true, event: "three-sixes", player: me, dice };
  }
  const legal = ludoLegalMoves(state, me, dice);
  if (!legal.length) {
    state.lastEvent = dice === 6 ? "no-move-six" : "no-move";
    if (dice !== 6) state.turn = nextTurn(state, me);
    return { ok: true, event: state.lastEvent, player: me, dice, legal };
  }
  state.phase = "move";
  state.lastEvent = "rolled";
  return { ok: true, event: "rolled", player: me, dice, legal };
}

// Move one token of the current player with the rolled die. Extra turn on:
// rolling a 6, capturing, or bringing a token home. Returns event info.
export function applyLudoMove(state, tokenIdx) {
  if (state.phase !== "move") return { ok: false, reason: "not-move-phase" };
  const me = state.turn;
  const p = state.players[me];
  const dice = state.dice;
  if (!ludoLegalMoves(state, me, dice).includes(tokenIdx)) {
    return { ok: false, reason: "illegal" };
  }
  const from = p.tokens[tokenIdx];
  const to = from === -1 ? 0 : from + dice;
  const captured = ludoCapturesAt(state, me, tokenIdx, dice);
  p.tokens[tokenIdx] = to;
  for (const v of captured) {
    state.players[v.player].tokens[v.token] = -1;
    p.captures++;
  }
  const broughtHome = to === LUDO_FINISH;
  const extra = dice === 6 || captured.length > 0 || broughtHome;
  state.lastMove = { player: me, token: tokenIdx, from, to, captured, extra,
    note: captured.length ? "capture" : broughtHome ? "home" : from === -1 ? "enter" : "" };
  state.phase = "roll";
  if (ludoFinished(p) === 4) {
    state.winner = me;
    state.places = [me,
      ...state.players.map((_, i) => i).filter((i) => i !== me)
        .sort((a, b) => (ludoFinished(state.players[b]) - ludoFinished(state.players[a])) ||
          (ludoProgressScore(state.players[b]) - ludoProgressScore(state.players[a])))];
    state.phase = "done";
    state.lastEvent = "win";
    return { ok: true, event: "win", player: me, token: tokenIdx, from, to, captured };
  }
  state.lastEvent = captured.length ? "capture" : extra ? "extra-turn" : "moved";
  if (!extra) { state.turn = nextTurn(state, me); state.sixStreak = 0; }
  return { ok: true, event: state.lastEvent, player: me, token: tokenIdx, from, to, captured, extra };
}

// A player leaves: their tokens leave the board; turn passes if needed.
export function applyLudoLeave(state, playerIdx) {
  const p = state.players[playerIdx];
  if (!p || p.left || state.phase === "done") return { ok: false };
  p.left = true;
  p.tokens = [-1, -1, -1, -1];
  if (checkForfeit(state)) return { ok: true, event: "win-forfeit" };
  if (state.turn === playerIdx) {
    state.phase = "roll";
    state.dice = 0;
    state.sixStreak = 0;
    state.turn = nextTurn(state, playerIdx);
  }
  state.lastEvent = "left";
  return { ok: true, event: "left" };
}

// Danger check for the bot: could an opponent capture a token landing here?
function ludoDanger(state, playerIdx, abs) {
  if (abs < 0 || LUDO_SAFE.has(abs)) return false;
  return state.players.some((q, qi) => {
    if (qi === playerIdx || q.left) return false;
    return q.tokens.some((qt) => {
      if (qt < 0 || qt > 50) return false;
      const dist = (abs - ludoAbs(q.seat, qt) + 52) % 52;
      return dist >= 1 && dist <= 6 && qt + dist <= 50;
    });
  });
}

// Bot heuristic: capture > enter > finish > safe square > escape danger >
// advance the leader, with a small random tie-break.
export function chooseLudoBotMove(state, playerIdx, dice, rng = Math.random) {
  const legal = ludoLegalMoves(state, playerIdx, dice);
  if (!legal.length) return -1;
  const p = state.players[playerIdx];
  let best = legal[0], bestScore = -Infinity;
  for (const i of legal) {
    const t = p.tokens[i];
    const to = t === -1 ? 0 : t + dice;
    const abs = ludoAbs(p.seat, to);
    let s = rng() * 2;
    s += ludoCapturesAt(state, playerIdx, i, dice).length * 60;
    if (t === -1) s += 34;
    if (to === LUDO_FINISH) s += 44;
    else if (to >= 51) s += 16;
    if (abs >= 0 && LUDO_SAFE.has(abs)) s += 13;
    if (t >= 0 && ludoDanger(state, playerIdx, ludoAbs(p.seat, t))) s += 15;
    if (ludoDanger(state, playerIdx, abs)) s -= 12;
    s += to * 0.22;
    if (s > bestScore) { bestScore = s; best = i; }
  }
  return best;
}

// Play a whole game with bots/random movers. Used by tests; also a proof
// the state machine always terminates.
export function simulateLudo({ players = 4, rng = Math.random, bot = true, maxRolls = 20000 } = {}) {
  const state = createLudo(players);
  while (state.phase !== "done" && state.rolls < maxRolls) {
    const dice = 1 + ((rng() * 6) | 0);
    const r = applyLudoRoll(state, dice);
    if (state.phase === "move") {
      const legal = r.legal;
      const pick = bot
        ? chooseLudoBotMove(state, state.turn, dice, rng)
        : legal[(rng() * legal.length) | 0];
      applyLudoMove(state, pick);
    }
  }
  return state;
}

// Validate/sanitize a state arriving over sync. Returns null if unusable.
export function sanitizeLudo(d) {
  if (!d || !Array.isArray(d.players) || d.players.length < 2 || d.players.length > 4) return null;
  const players = d.players.map((p) => {
    if (!p || !Array.isArray(p.tokens) || p.tokens.length !== 4) return null;
    const seat = [0, 1, 2, 3].includes(p.seat) ? p.seat : 0;
    const tokens = p.tokens.map((t) =>
      Number.isInteger(t) && t >= -1 && t <= LUDO_FINISH ? t : -1);
    return { seat, tokens, left: !!p.left,
      captures: Number.isFinite(+p.captures) ? Math.max(0, +p.captures) : 0 };
  });
  if (players.some((p) => !p)) return null;
  if (new Set(players.map((p) => p.seat)).size !== players.length) return null;
  return {
    players,
    turn: Math.max(0, Math.min(players.length - 1, d.turn | 0)),
    phase: ["roll", "move", "done"].includes(d.phase) ? d.phase : "roll",
    dice: d.dice >= 1 && d.dice <= 6 ? d.dice | 0 : 0,
    sixStreak: Math.max(0, Math.min(2, d.sixStreak | 0)),
    winner: Number.isInteger(d.winner) ? d.winner : -1,
    places: Array.isArray(d.places) ? d.places.filter((i) => Number.isInteger(i)) : [],
    rolls: Number.isFinite(+d.rolls) ? +d.rolls : 0,
    lastMove: d.lastMove && typeof d.lastMove === "object" ? {
      player: d.lastMove.player | 0, token: d.lastMove.token | 0,
      from: d.lastMove.from | 0, to: d.lastMove.to | 0,
      captured: Array.isArray(d.lastMove.captured)
        ? d.lastMove.captured.slice(0, 12).map((c) => ({ player: c.player | 0, token: c.token | 0 })) : [],
      extra: !!d.lastMove.extra, note: String(d.lastMove.note || "").slice(0, 16),
    } : null,
    lastEvent: String(d.lastEvent || "").slice(0, 24),
  };
}

// ---------------- Board geometry (15x15 grid) ----------------
// Track squares as [col,row], absolute index 0 = red start, clockwise.
export const LUDO_TRACK = (() => {
  const pts = [];
  const run = (c0, r0, dc, dr, n) => { for (let i = 0; i < n; i++) pts.push([c0 + dc * i, r0 + dr * i]); };
  run(1, 6, 1, 0, 5);    // 0-4    red start row
  run(6, 5, 0, -1, 6);   // 5-10   up to the top
  pts.push([7, 0]);      // 11
  run(8, 0, 0, 1, 6);    // 12-17  green start at 13
  run(9, 6, 1, 0, 6);    // 18-23  to the right edge
  pts.push([14, 7]);     // 24
  run(14, 8, -1, 0, 6);  // 25-30  yellow start at 26
  run(8, 9, 0, 1, 6);    // 31-36  down to the bottom
  pts.push([7, 14]);     // 37
  run(6, 14, 0, -1, 6);  // 38-43  blue start at 39
  run(5, 8, -1, 0, 6);   // 44-49  to the left edge
  pts.push([0, 7]);      // 50
  pts.push([0, 6]);      // 51
  return pts;
})();
export const LUDO_HOME_COL = [
  [[1, 7], [2, 7], [3, 7], [4, 7], [5, 7]],
  [[7, 1], [7, 2], [7, 3], [7, 4], [7, 5]],
  [[13, 7], [12, 7], [11, 7], [10, 7], [9, 7]],
  [[7, 13], [7, 12], [7, 11], [7, 10], [7, 9]],
];
const LUDO_YARD = [ // yard token slots [col,row] in cell units (centers)
  [[1.7, 1.7], [4.3, 1.7], [1.7, 4.3], [4.3, 4.3]],
  [[10.7, 1.7], [13.3, 1.7], [10.7, 4.3], [13.3, 4.3]],
  [[10.7, 10.7], [13.3, 10.7], [10.7, 13.3], [13.3, 13.3]],
  [[1.7, 10.7], [4.3, 10.7], [1.7, 13.3], [4.3, 13.3]],
];
// Center finish slots, one wedge per seat.
const LUDO_CENTER = [[6.55, 7.5], [7.5, 6.55], [8.45, 7.5], [7.5, 8.45]];

// Cell-center coordinates (in 15-grid units) for a token.
export function ludoTokenXY(seat, tokenIdx, progress) {
  if (progress === -1) return LUDO_YARD[seat][tokenIdx];
  if (progress === LUDO_FINISH) {
    const [cx, cy] = LUDO_CENTER[seat];
    const off = [[-0.22, -0.22], [0.22, -0.22], [-0.22, 0.22], [0.22, 0.22]][tokenIdx];
    return [cx + off[0], cy + off[1]];
  }
  if (progress >= 51) {
    const [c, r] = LUDO_HOME_COL[seat][progress - 51];
    return [c + 0.5, r + 0.5];
  }
  const [c, r] = LUDO_TRACK[ludoAbs(seat, progress)];
  return [c + 0.5, r + 0.5];
}

function ludoBoardSVG() {
  const cell = (c, r, fill, extra = "") =>
    `<rect x="${c * 40 + 1}" y="${r * 40 + 1}" width="38" height="38" rx="6" fill="${fill}" ${extra}/>`;
  let s = `<svg class="hg-ludo-svg" viewBox="0 0 600 600" aria-hidden="true">`;
  s += `<rect x="0" y="0" width="600" height="600" rx="26" fill="#fffdf7"/>`;
  // Yards
  const yardXY = [[0, 0], [360, 0], [360, 360], [0, 360]];
  LUDO_SEATS.forEach((seat, i) => {
    const [x, y] = yardXY[i];
    s += `<rect x="${x + 8}" y="${y + 8}" width="224" height="224" rx="22" fill="${seat.soft}"/>`;
    s += `<rect x="${x + 34}" y="${y + 34}" width="172" height="172" rx="18" fill="#fffdf7" stroke="${seat.color}" stroke-width="3"/>`;
    LUDO_YARD[i].forEach(([cx, cy]) => {
      s += `<circle cx="${cx * 40}" cy="${cy * 40}" r="27" fill="${seat.soft}" stroke="${seat.color}" stroke-width="3"/>`;
      s += `<circle cx="${cx * 40}" cy="${cy * 40}" r="19" fill="none" stroke="${seat.color}" stroke-width="1.6" stroke-dasharray="4 5" opacity=".65"/>`;
    });
    s += `<text x="${x + 120}" y="${y + 26}" text-anchor="middle" font-size="17" font-weight="900" letter-spacing="3" fill="${seat.dark}">${seat.name.toUpperCase()}</text>`;
  });
  // Track
  LUDO_TRACK.forEach(([c, r], abs) => {
    const startSeat = abs % 13 === 0 ? abs / 13 : -1;
    const fill = startSeat >= 0 ? LUDO_SEATS[startSeat].color : "#ffffff";
    s += cell(c, r, fill, `stroke="#e3d5ba" stroke-width="1.5"`);
    if (LUDO_SAFE.has(abs) && startSeat < 0) {
      s += `<circle cx="${c * 40 + 20}" cy="${r * 40 + 20}" r="14.5" fill="#fdf3d7" stroke="#e9c46a" stroke-width="2.5"/>`;
      s += `<text x="${c * 40 + 20}" y="${r * 40 + 27}" text-anchor="middle" font-size="19" fill="#c9a227">★</text>`;
    }
    if (startSeat >= 0) {
      s += `<text x="${c * 40 + 20}" y="${r * 40 + 27}" text-anchor="middle" font-size="19" fill="#ffffff">➤</text>`;
    }
  });
  // Home columns + entry arrows
  LUDO_HOME_COL.forEach((col, seat) => {
    col.forEach(([c, r], i) => {
      s += cell(c, r, LUDO_SEATS[seat].color, `opacity="${0.45 + i * 0.13}"`);
    });
  });
  // Center wedges
  const wedges = [
    "M240,240 L300,300 L240,360 Z", "M240,240 L360,240 L300,300 Z",
    "M360,240 L360,360 L300,300 Z", "M240,360 L360,360 L300,300 Z",
  ];
  // wedge order above is left/top/right/bottom = seats 0/1/2/3
  wedges.forEach((d, i) => {
    s += `<path d="${d}" fill="${LUDO_SEATS[i].color}" stroke="#fffdf7" stroke-width="3"/>`;
  });
  s += `<circle cx="300" cy="300" r="24" fill="#fdf3d7" stroke="#e9c46a" stroke-width="3.5"/>`;
  s += `<circle cx="300" cy="300" r="17" fill="#fffdf7"/><text x="300" y="308" text-anchor="middle" font-size="19">🏆</text>`;
  s += `</svg>`;
  return s;
}
let cachedSVG = null;

// Full board HTML. opts: {legal:Set tokenIdx for current player,
// myTurn:bool, prev:previous state for slide animation, names:[...]}
export function renderLudoBoard(state, opts = {}) {
  if (!cachedSVG) cachedSVG = ludoBoardSVG();
  const legal = opts.legal || new Set();
  // Stacking: group tokens sharing a cell.
  const groups = new Map();
  const placed = [];
  state.players.forEach((p, pi) => {
    if (p.left) return;
    p.tokens.forEach((t, ti) => {
      const [x, y] = ludoTokenXY(p.seat, ti, t);
      const key = `${x.toFixed(2)},${y.toFixed(2)}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(placed.length);
      placed.push({ pi, ti, seat: p.seat, t, x, y, key });
    });
  });
  const prevXY = new Map();
  if (opts.prev) {
    opts.prev.players.forEach((p, pi) => {
      p.tokens.forEach((t, ti) => prevXY.set(`${pi}:${ti}`, ludoTokenXY(p.seat, ti, t)));
    });
  }
  const tokens = placed.map((tk) => {
    const group = groups.get(tk.key);
    const idxInGroup = group.indexOf(placed.indexOf(tk));
    const n = group.length;
    const shrink = tk.t === -1 || tk.t === LUDO_FINISH ? 1 : n > 1 ? 0.72 : 1;
    let ox = 0, oy = 0;
    if (n > 1 && tk.t !== -1 && tk.t !== LUDO_FINISH) {
      const cols = n <= 2 ? 2 : 2;
      ox = ((idxInGroup % cols) - (cols - 1) / 2) * 0.34;
      oy = (Math.floor(idxInGroup / cols) - (Math.ceil(n / cols) - 1) / 2) * 0.34;
    }
    const left = ((tk.x + ox) / 15) * 100;
    const top = ((tk.y + oy) / 15) * 100;
    const isLegal = opts.myTurn && state.turn === tk.pi && legal.has(tk.ti);
    const isLast = state.lastMove && state.lastMove.player === tk.pi && state.lastMove.token === tk.ti;
    let slide = "";
    const prev = prevXY.get(`${tk.pi}:${tk.ti}`);
    if (isLast && prev && (Math.abs(prev[0] - tk.x) > 0.01 || Math.abs(prev[1] - tk.y) > 0.01)) {
      const dx = ((prev[0] - tk.x) / 15) * 100;
      const dy = ((prev[1] - tk.y) / 15) * 100;
      slide = ` style="left:${left}%;top:${top}%;--dx:${dx}cqw;--dy:${dy}cqw"`;
    } else {
      slide = ` style="left:${left}%;top:${top}%"`;
    }
    const seat = LUDO_SEATS[tk.seat];
    const label = `${seat.name} token ${tk.ti + 1}${tk.t === -1 ? ", in yard" :
      tk.t === LUDO_FINISH ? ", finished" : tk.t >= 51 ? ", in home column" : ""}${isLegal ? ", tap to move" : ""}`;
    return `<button type="button" class="hg-ludo-token${isLegal ? " legal" : ""}${isLast ? " last" : ""}${tk.t === LUDO_FINISH ? " finished" : ""}"
      data-ludo-token="${tk.ti}" data-ludo-player="${tk.pi}" ${isLegal ? "" : "disabled"}
      aria-label="${label}"${slide}>
      <span class="hg-ludo-pawn" style="background:radial-gradient(circle at 35% 28%,#ffffffcc,transparent 42%),${seat.color};border-color:${seat.dark};transform:scale(${shrink})"></span>
      ${tk.t === LUDO_FINISH ? '<span class="hg-crown" aria-hidden="true">👑</span>' : ""}
    </button>`;
  }).join("");
  // Destination ghost rings for every legal token (where it would land).
  let ghosts = "";
  if (opts.myTurn && opts.dice && state.phase === "move") {
    const me = state.players[state.turn];
    for (const ti of legal) {
      const from = me.tokens[ti];
      const to = from === -1 ? 0 : from + opts.dice;
      const [gx, gy] = ludoTokenXY(me.seat, ti, to);
      const caps = ludoCapturesAt(state, state.turn, ti, opts.dice).length;
      const kind = caps ? "capture" : to === LUDO_FINISH ? "home" : from === -1 ? "enter" : "";
      ghosts += `<span class="hg-ghost ${kind}" aria-hidden="true"
        style="left:${(gx / 15) * 100}%;top:${(gy / 15) * 100}%"><b>${caps ? "⚔" : ti + 1}</b></span>`;
    }
  }
  // Capture burst at the square where the last capture landed.
  let burst = "";
  const lm = state.lastMove;
  if (lm && lm.captured && lm.captured.length && state.players[lm.player]) {
    const seat = state.players[lm.player].seat;
    const [bx, by] = ludoTokenXY(seat, lm.token, lm.to);
    burst = `<span class="hg-burst" aria-hidden="true" style="left:${(bx / 15) * 100}%;top:${(by / 15) * 100}%">
      <i></i><i></i><b>⚔️</b></span>`;
  }
  return `<div class="hg-ludo-board" role="group" aria-label="Ludo board">${cachedSVG}${ghosts}${tokens}${burst}</div>`;
}

// Human-readable description of a legal move, for the move-button list.
export function describeLudoMove(state, playerIdx, tokenIdx, dice, names = []) {
  const p = state.players[playerIdx];
  const t = p.tokens[tokenIdx];
  const to = t === -1 ? 0 : t + dice;
  const caps = ludoCapturesAt(state, playerIdx, tokenIdx, dice);
  let what = `Token ${tokenIdx + 1}`;
  if (t === -1) what += " enters the track";
  else if (to === LUDO_FINISH) what += " reaches home 🏆";
  else if (to >= 51 && t < 51) what += " enters the home column";
  else if (to >= 51) what += ` advances in the home column (${to - 50}/6)`;
  else what += ` moves ${dice}`;
  if (caps.length) {
    const victims = caps.map((c) => names[c.player] || LUDO_SEATS[state.players[c.player].seat].name);
    what += ` and captures ${[...new Set(victims)].join(", ")} ⚔️`;
  } else if (to >= 0 && to <= 50 && LUDO_SAFE.has(ludoAbs(p.seat, to))) {
    what += " onto a safe square ★";
  }
  return what;
}
