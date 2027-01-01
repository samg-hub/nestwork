// Nestwork Backgammon: pure rules + procedural board. No DOM access in the
// logic half, so tools/games-test.mjs can simulate whole games in Node.
//
// Board: points[24], signed counts. Positive = player 0 (cream), negative =
// player 1 (walnut). Player 0 moves 23 -> 0 and bears off past point 0;
// home board 0..5. Player 1 moves 0 -> 23 and bears off past point 23;
// home board 18..23. bar[2] / off[2] count checkers per player.
// A move is {from, to, die}: from = -1 means the bar, to = 24 means borne
// off (either direction; the die/direction disambiguates).
// Rules enforced: bar entry first, blocked points (2+ opposing), hitting
// blots, doubles = four moves, must use both dice when possible (and the
// higher die when only one can be played), bear-off exact or higher only
// when no checker sits on a higher home point, win / gammon / backgammon.

export const BG_PLAYERS = [
  { id: "cream", name: "Cream", color: "#f7ecd9", edge: "#b98d4f", dark: "#8a6435" },
  { id: "walnut", name: "Walnut", color: "#5b3a29", edge: "#2e1c12", dark: "#2e1c12" },
];

export function createBackgammon(firstTurn = 0) {
  const points = new Array(24).fill(0);
  // Classic setup, mirrored for both players.
  points[23] = 2; points[12] = 5; points[7] = 3; points[5] = 5;   // player 0
  points[0] = -2; points[11] = -5; points[16] = -3; points[18] = -5; // player 1
  return {
    points, bar: [0, 0], off: [0, 0],
    turn: firstTurn === 1 ? 1 : 0,
    phase: "roll",        // roll | move | done
    dice: [0, 0],
    diceLeft: [],         // dice still to play this turn
    winner: -1,
    result: "",           // win | gammon | backgammon
    rolls: 0,
    hits: [0, 0],
    lastMove: null,       // {player, from, to, die, hit}
    lastEvent: "",
    left: [false, false],
  };
}

const sign = (player) => (player === 0 ? 1 : -1);
const dir = (player) => (player === 0 ? -1 : 1);
export const bgHomeRange = (player) => (player === 0 ? [0, 5] : [18, 23]);
// Distance a checker still has to travel (pip count contribution).
export function bgPipCount(state, player) {
  let pips = state.bar[player] * 25;
  for (let i = 0; i < 24; i++) {
    const n = state.points[i] * sign(player);
    if (n > 0) pips += n * (player === 0 ? i + 1 : 24 - i);
  }
  return pips;
}
export function bgAllHome(state, player) {
  if (state.bar[player] > 0) return false;
  const [lo, hi] = bgHomeRange(player);
  for (let i = 0; i < 24; i++) {
    if (i >= lo && i <= hi) continue;
    if (state.points[i] * sign(player) > 0) return false;
  }
  return true;
}
export const bgCheckerCount = (state, player) =>
  state.bar[player] + state.off[player] +
  state.points.reduce((s, v) => s + Math.max(0, v * sign(player)), 0);

// Single-die moves ignoring the "use both dice" obligation.
function rawMoves(state, player, die) {
  const moves = [];
  const s = sign(player), d = dir(player);
  const blocked = (i) => state.points[i] * s <= -2;
  if (state.bar[player] > 0) {
    const to = player === 0 ? 24 - die : die - 1;
    if (!blocked(to)) moves.push({ from: -1, to, die });
    return moves;
  }
  const canBear = bgAllHome(state, player);
  for (let i = 0; i < 24; i++) {
    if (state.points[i] * s <= 0) continue;
    const to = i + d * die;
    if (to >= 0 && to <= 23) {
      if (!blocked(to)) moves.push({ from: i, to, die });
    } else if (canBear) {
      // Exact bear-off always ok; overshoot only from the highest occupied
      // home point (farthest from the exit).
      const dist = player === 0 ? i + 1 : 24 - i;
      if (die === dist) moves.push({ from: i, to: 24, die });
      else if (die > dist) {
        const [lo, hi] = bgHomeRange(player);
        let higherOccupied = false;
        for (let j = lo; j <= hi; j++) {
          const jd = player === 0 ? j + 1 : 24 - j;
          if (jd > dist && state.points[j] * s > 0) { higherOccupied = true; break; }
        }
        if (!higherOccupied) moves.push({ from: i, to: 24, die });
      }
    }
  }
  return moves;
}

function cloneBg(state) {
  return { ...state, points: [...state.points], bar: [...state.bar],
    off: [...state.off], dice: [...state.dice], diceLeft: [...state.diceLeft],
    hits: [...state.hits], left: [...state.left] };
}

// Apply a move assumed legal; returns hit info. Mutates the given state.
function applyRaw(state, player, move) {
  const s = sign(player);
  if (move.from === -1) state.bar[player]--;
  else state.points[move.from] -= s;
  let hit = false;
  if (move.to === 24) state.off[player]++;
  else {
    if (state.points[move.to] === -s) { // opposing blot
      hit = true;
      state.points[move.to] = 0;
      state.bar[1 - player]++;
      state.hits[player]++;
    }
    state.points[move.to] += s;
  }
  return hit;
}

// All maximal move sequences for the remaining dice (respecting the
// use-both-dice / higher-die obligations). Each sequence is a move list.
export function bgMoveSequences(state, player = state.turn, diceLeft = state.diceLeft) {
  if (!diceLeft.length) return [[]];
  const uniqueDice = [...new Set(diceLeft)];
  let best = [], bestLen = 0;
  const record = (seq) => {
    if (seq.length > bestLen) { bestLen = seq.length; best = [seq]; }
    else if (seq.length === bestLen && seq.length) best.push(seq);
  };
  const walk = (st, left, seq) => {
    if (!left.length) { record(seq); return; }
    let moved = false;
    for (const die of [...new Set(left)]) {
      for (const mv of rawMoves(st, player, die)) {
        moved = true;
        const next = cloneBg(st);
        applyRaw(next, player, mv);
        const rest = [...left];
        rest.splice(rest.indexOf(die), 1);
        walk(next, rest, [...seq, mv]);
      }
    }
    if (!moved) record(seq);
  };
  walk(state, [...diceLeft], []);
  // Higher-die rule: if only one die can be played and both dice are
  // individually playable, the higher one must be used.
  if (best.length && best[0].length === 1 && uniqueDice.length === 2) {
    const higher = Math.max(...uniqueDice);
    const withHigher = best.filter((seq) => seq[0].die === higher);
    if (withHigher.length) best = withHigher;
  }
  return best.filter((seq) => seq.length > 0);
}

// Legal first moves right now (deduplicated by from/to/die).
export function bgLegalMoves(state, player = state.turn) {
  const seen = new Set();
  const out = [];
  for (const seq of bgMoveSequences(state, player)) {
    const m = seq[0];
    const key = `${m.from}>${m.to}:${m.die}`;
    if (!seen.has(key)) { seen.add(key); out.push(m); }
  }
  return out;
}

export function applyBgRoll(state, d1, d2) {
  if (state.phase !== "roll") return { ok: false, reason: "not-roll-phase" };
  state.dice = [d1, d2];
  state.diceLeft = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  state.rolls++;
  const legal = bgLegalMoves(state);
  if (!legal.length) {
    state.lastEvent = "no-move";
    state.diceLeft = [];
    state.turn = 1 - state.turn;
    return { ok: true, event: "no-move", dice: [d1, d2], legal };
  }
  state.phase = "move";
  state.lastEvent = d1 === d2 ? "doubles" : "rolled";
  return { ok: true, event: state.lastEvent, dice: [d1, d2], legal };
}

function bgResult(state, winner) {
  const loser = 1 - winner;
  if (state.off[loser] > 0) return "win";
  const [lo, hi] = bgHomeRange(winner);
  let inWinnerHome = state.bar[loser] > 0;
  for (let i = lo; i <= hi && !inWinnerHome; i++) {
    if (state.points[i] * sign(loser) > 0) inWinnerHome = true;
  }
  return inWinnerHome ? "backgammon" : "gammon";
}

// Play one sub-move. Turn passes when the dice run out (or no move remains
// for the dice left). Returns event info; illegal moves are rejected.
export function applyBgMove(state, move) {
  if (state.phase !== "move") return { ok: false, reason: "not-move-phase" };
  const player = state.turn;
  const legal = bgLegalMoves(state, player);
  const match = legal.find((m) => m.from === move.from && m.to === move.to &&
    (move.die == null || m.die === move.die));
  if (!match) return { ok: false, reason: "illegal" };
  const hit = applyRaw(state, player, match);
  state.diceLeft.splice(state.diceLeft.indexOf(match.die), 1);
  state.lastMove = { player, from: match.from, to: match.to, die: match.die, hit };
  if (state.off[player] === 15) {
    state.winner = player;
    state.result = bgResult(state, player);
    state.phase = "done";
    state.lastEvent = state.result;
    state.diceLeft = [];
    return { ok: true, event: state.result, move: match, hit };
  }
  if (!state.diceLeft.length || !bgLegalMoves(state, player).length) {
    state.diceLeft = [];
    state.phase = "roll";
    state.turn = 1 - player;
    state.lastEvent = hit ? "hit" : "moved";
  } else {
    state.lastEvent = hit ? "hit" : "moved";
  }
  return { ok: true, event: state.lastEvent, move: match, hit,
    turnOver: state.phase === "roll" };
}

export function applyBgLeave(state, player) {
  if (state.phase === "done" || state.left[player]) return { ok: false };
  state.left[player] = true;
  state.winner = 1 - player;
  state.result = "forfeit";
  state.phase = "done";
  state.lastEvent = "forfeit";
  return { ok: true, event: "forfeit" };
}

// --- Bot: evaluate final boards of every maximal sequence ---
function bgEvaluate(state, player) {
  const opp = 1 - player;
  if (state.off[player] === 15) return 100000;
  let score = 0;
  score += (bgPipCount(state, opp) - bgPipCount(state, player)) * 1.0;
  score += state.off[player] * 14 - state.off[opp] * 14;
  score += state.bar[opp] * 26 - state.bar[player] * 30;
  const [lo, hi] = bgHomeRange(player);
  for (let i = 0; i < 24; i++) {
    const mine = state.points[i] * sign(player);
    const theirs = state.points[i] * sign(opp);
    if (mine >= 2) {
      score += 7;                                   // made point
      if (i >= lo && i <= hi) score += 5;           // home-board point
      if (mine > 5) score -= (mine - 5) * 1.6;      // stacked waste
    } else if (mine === 1) {
      // Blot exposure: opposing checkers 1..6 pips behind it.
      let danger = 0;
      for (let d = 1; d <= 6; d++) {
        const j = i + (player === 0 ? d : -d);
        if (j >= 0 && j <= 23 && state.points[j] * sign(opp) > 0) danger++;
      }
      if (state.bar[opp] > 0) {
        const entry = opp === 0 ? 24 - (24 - i) : i + 1;
        if (entry >= 1 && entry <= 6) danger += 1.5;
      }
      score -= 2.5 + danger * 2.2;
    }
    if (theirs >= 2) score -= 4;
  }
  // Anchor in the opponent's home board is valuable while behind.
  const [olo, ohi] = bgHomeRange(opp);
  for (let i = olo; i <= ohi; i++) {
    if (state.points[i] * sign(player) >= 2) score += 9;
  }
  return score;
}

// Best full sequence for the bot's remaining dice (array of moves).
export function chooseBgBotSequence(state, player = state.turn, rng = Math.random) {
  const sequences = bgMoveSequences(state, player);
  if (!sequences.length) return [];
  const seen = new Map();
  let best = sequences[0], bestScore = -Infinity;
  for (const seq of sequences) {
    const st = cloneBg(state);
    for (const mv of seq) applyRaw(st, player, mv);
    const key = st.points.join(",") + "|" + st.bar.join(",") + "|" + st.off.join(",");
    let s = seen.get(key);
    if (s === undefined) { s = bgEvaluate(st, player) + rng() * 0.6; seen.set(key, s); }
    if (s > bestScore) { bestScore = s; best = seq; }
  }
  return best;
}

export function simulateBackgammon({ rng = Math.random, bot = [true, true], maxRolls = 4000 } = {}) {
  const state = createBackgammon(rng() < 0.5 ? 0 : 1);
  while (state.phase !== "done" && state.rolls < maxRolls) {
    const d1 = 1 + ((rng() * 6) | 0), d2 = 1 + ((rng() * 6) | 0);
    applyBgRoll(state, d1, d2);
    if (state.phase !== "move") continue;
    if (bot[state.turn]) {
      for (const mv of chooseBgBotSequence(state)) {
        if (state.phase !== "move") break;
        applyBgMove(state, mv);
      }
    } else {
      while (state.phase === "move") {
        const legal = bgLegalMoves(state);
        if (!legal.length) break;
        applyBgMove(state, legal[(rng() * legal.length) | 0]);
      }
    }
  }
  return state;
}

export function sanitizeBackgammon(d) {
  if (!d || !Array.isArray(d.points) || d.points.length !== 24) return null;
  const points = d.points.map((v) =>
    Number.isInteger(v) && v >= -15 && v <= 15 ? v : 0);
  const pair = (a) => [0, 1].map((i) =>
    Array.isArray(a) && Number.isInteger(a[i]) ? Math.max(0, Math.min(15, a[i])) : 0);
  const state = {
    points, bar: pair(d.bar), off: pair(d.off),
    turn: d.turn === 1 ? 1 : 0,
    phase: ["roll", "move", "done"].includes(d.phase) ? d.phase : "roll",
    dice: Array.isArray(d.dice) ? [0, 1].map((i) =>
      d.dice[i] >= 1 && d.dice[i] <= 6 ? d.dice[i] | 0 : 0) : [0, 0],
    diceLeft: Array.isArray(d.diceLeft)
      ? d.diceLeft.filter((v) => v >= 1 && v <= 6).slice(0, 4) : [],
    winner: [-1, 0, 1].includes(d.winner) ? d.winner : -1,
    result: ["", "win", "gammon", "backgammon", "forfeit"].includes(d.result) ? d.result : "",
    rolls: Number.isFinite(+d.rolls) ? +d.rolls : 0,
    hits: pair(d.hits),
    lastMove: d.lastMove && typeof d.lastMove === "object" ? {
      player: d.lastMove.player === 1 ? 1 : 0,
      from: Number.isInteger(d.lastMove.from) ? d.lastMove.from : -1,
      to: Number.isInteger(d.lastMove.to) ? d.lastMove.to : 24,
      die: d.lastMove.die >= 1 && d.lastMove.die <= 6 ? d.lastMove.die | 0 : 0,
      hit: !!d.lastMove.hit,
    } : null,
    lastEvent: String(d.lastEvent || "").slice(0, 24),
    left: [!!d.left?.[0], !!d.left?.[1]],
  };
  // Checker conservation: reject impossible boards.
  if (bgCheckerCount(state, 0) !== 15 || bgCheckerCount(state, 1) !== 15) return null;
  return state;
}

// ---------------- Board rendering ----------------
// Display layout (player 0 view): top row points 12..17 | bar | 18..23,
// bottom row 11..6 | bar | 5..0. Player 1 view flips 180 degrees so their
// home board is bottom-right too. Coordinates in % of the board box.
const BG_COLS = 13; // 12 point columns + bar
function bgDisplayPoint(point, flip) { return flip ? 23 - point : point; }
export function bgPointXY(point, flip = false) {
  const p = bgDisplayPoint(point, flip);
  let col, top;
  if (p >= 12 && p <= 17) { col = p - 12; top = true; }
  else if (p >= 18) { col = p - 18 + 7; top = true; }
  else if (p >= 6 && p <= 11) { col = 11 - p; top = false; }
  else { col = 5 - p + 7; top = false; }
  return { x: ((col + 0.5) / BG_COLS) * 100, top, col };
}
const BG_ROW_H = 46; // % of board height per half
function checkerXY(point, stackIdx, count, flip) {
  const { x, top } = bgPointXY(point, flip);
  const shown = Math.min(count, 5);
  const step = shown > 1 ? Math.min(8.6, (BG_ROW_H - 9) / (shown - 1 || 1)) : 0;
  const y = top ? 5.2 + stackIdx * step : 100 - 5.2 - stackIdx * step;
  return { x, y };
}

// opts: {flip, legal:[moves], selected:from|null, myTurn, prev:state}
export function renderBgBoard(state, opts = {}) {
  const flip = !!opts.flip;
  const legal = opts.legal || [];
  const legalFrom = new Set(legal.map((m) => m.from));
  const legalTo = new Set(
    legal.filter((m) => opts.selected == null || m.from === opts.selected).map((m) => m.to));
  // Point triangles + labels
  let points = "";
  for (let point = 0; point < 24; point++) {
    const { x, top } = bgPointXY(point, flip);
    const w = 100 / BG_COLS;
    const dark = (point % 2 === 0) === (point >= 12);
    const isHome0 = point <= 5, isHome1 = point >= 18;
    const cls = ["hg-bg-point", top ? "top" : "bottom", dark ? "dark" : "light",
      legalTo.has(point) ? "dest" : "", legalFrom.has(point) ? "src" : "",
      opts.selected === point ? "sel" : ""].join(" ");
    const destDice = [...new Set(legal.filter((m) =>
      (opts.selected == null || m.from === opts.selected) && m.to === point).map((m) => m.die))];
    points += `<button type="button" class="${cls}" data-bg-point="${point}"
      style="left:${x - w / 2}%;width:${w}%"
      aria-label="Point ${point + 1}${isHome0 ? " (cream home)" : isHome1 ? " (walnut home)" : ""}${destDice.length ? `, move here with die ${destDice.join(" or ")}` : ""}">
      <span class="hg-bg-tri"></span><span class="hg-bg-num">${point + 1}</span>
      ${destDice.length ? `<span class="hg-bg-dest-badge">${destDice.join("/")}</span>` : ""}</button>`;
  }
  // Checkers
  let checkers = "";
  const last = state.lastMove;
  for (let point = 0; point < 24; point++) {
    const v = state.points[point];
    if (!v) continue;
    const player = v > 0 ? 0 : 1;
    const count = Math.abs(v);
    const shown = Math.min(count, 5);
    for (let i = 0; i < shown; i++) {
      const { x, y } = checkerXY(point, i, count, flip);
      const isTop = i === shown - 1;
      const isLast = last && last.to === point && isTop && last.player === player;
      let slide = "";
      if (isLast && opts.prev?.points && last.from >= 0 && last.from <= 23) {
        const prevCount = Math.abs(opts.prev.points[last.from] || 1);
        const from = checkerXY(last.from, Math.min(prevCount, 5) - 1, prevCount, flip);
        slide = `--dx:${(from.x - x).toFixed(2)}cqw;--dy:${((from.y - y) * 0.78).toFixed(2)}cqw;`;
      }
      checkers += `<span class="hg-bg-checker p${player}${isLast ? " last" : ""}${opts.selected === point && player === state.turn ? " sel" : ""}${legalFrom.has(point) && opts.myTurn && player === state.turn ? " movable" : ""}"
        style="left:${x}%;top:${y}%;${slide}" aria-hidden="true">${isTop && count > 5 ? `<b>${count}</b>` : ""}</span>`;
    }
  }
  // Bar checkers (stacked toward each player's side)
  let bar = "";
  [0, 1].forEach((player) => {
    const n = state.bar[player];
    const mine = (player === 0) !== flip; // cream at bottom in own view
    for (let i = 0; i < Math.min(n, 5); i++) {
      const y = mine ? 88 - i * 8.6 : 12 + i * 8.6;
      bar += `<span class="hg-bg-checker p${player}${legalFrom.has(-1) && opts.myTurn && player === state.turn ? " movable" : ""}"
        style="left:${(6.5 / BG_COLS) * 100}%;top:${y}%" aria-hidden="true">${i === Math.min(n, 5) - 1 && n > 5 ? `<b>${n}</b>` : ""}</span>`;
    }
  });
  const barBtn = `<button type="button" class="hg-bg-bar${legalFrom.has(-1) ? " src" : ""}${opts.selected === -1 ? " sel" : ""}${state.bar[0] || state.bar[1] ? " has-bar" : ""}"
    data-bg-point="-1" style="left:${(6 / BG_COLS) * 100}%;width:${100 / BG_COLS}%"
    aria-label="Bar: cream ${state.bar[0]}, walnut ${state.bar[1]}"><span>BAR</span></button>`;
  // Borne-off trays on the right edge, one per player.
  const tray = (player) => {
    const mine = (player === 0) !== flip;
    const n = state.off[player];
    const canOff = legalTo.has(24) && state.turn === player;
    const pips = Array.from({ length: 15 }, (_, i) =>
      `<i class="${i < n ? "on" : ""}"></i>`).join("");
    return `<button type="button" class="hg-bg-tray ${mine ? "bottom" : "top"} p${player}${canOff ? " dest" : ""}"
      data-bg-point="24" data-bg-player="${player}"
      aria-label="${BG_PLAYERS[player].name} borne off: ${n} of 15${canOff ? ", tap to bear off" : ""}">
      <span class="hg-bg-tray-pips">${pips}</span><b>${n}/15</b></button>`;
  };
  let burst = "";
  if (last && last.hit && last.to >= 0 && last.to <= 23) {
    const { x, y } = checkerXY(last.to, Math.min(Math.abs(state.points[last.to]) || 1, 5) - 1,
      Math.abs(state.points[last.to]) || 1, flip);
    burst = `<span class="hg-burst" aria-hidden="true" style="left:${x}%;top:${y}%"><i></i><i></i><b>⚔️</b></span>`;
  }
  const labels = `<span class="hg-bg-quad q-tl">OUTER</span><span class="hg-bg-quad q-tr">HOME</span>
    <span class="hg-bg-quad q-bl">OUTER</span><span class="hg-bg-quad q-br">HOME 🏁</span>`;
  return `<div class="hg-bg-board" role="group" aria-label="Backgammon board">
    <div class="hg-bg-field">${points}${labels}${barBtn}${bar}${checkers}${burst}</div>
    <div class="hg-bg-trays">${tray(flip ? 0 : 1)}${tray(flip ? 1 : 0)}</div>
  </div>`;
}

export function describeBgMove(state, move) {
  const from = move.from === -1 ? "Bar" : `${move.from + 1}`;
  const to = move.to === 24 ? "off 🏁" : `${move.to + 1}`;
  const hit = move.to !== 24 && state.points[move.to] === -sign(state.turn);
  return `${from} → ${to}${hit ? " (hit! ⚔️)" : ""} · die ${move.die}`;
}
