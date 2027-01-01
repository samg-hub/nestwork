#!/usr/bin/env node
// Nestwork games test suite: Ludo + Backgammon rules, full-game simulation,
// and regression checks for tic-tac-toe / Connect Four + their bots.
// Usage: node tools/games-test.mjs   (exit 0 = all pass)
import {
  createLudo, ludoLegalMoves, ludoCapturesAt, applyLudoRoll, applyLudoMove,
  applyLudoLeave, chooseLudoBotMove, simulateLudo, sanitizeLudo,
  ludoAbs, LUDO_SAFE, LUDO_TRACK, LUDO_FINISH,
} from "../web/modules/ludo.js";
import {
  createBackgammon, bgLegalMoves, bgMoveSequences, applyBgRoll, applyBgMove,
  applyBgLeave, chooseBgBotSequence, simulateBackgammon, sanitizeBackgammon,
  bgPipCount, bgAllHome, bgCheckerCount,
} from "../web/modules/backgammon.js";
import {
  tttWinner, c4Winner, c4DropRow, botTTTMove, botC4Move,
} from "../web/modules/games.js";

let passed = 0, failed = 0;
const failures = [];
function ok(cond, name) {
  if (cond) passed++;
  else { failed++; failures.push(name); console.error("FAIL:", name); }
}
function eq(a, b, name) { ok(JSON.stringify(a) === JSON.stringify(b), `${name} (got ${JSON.stringify(a)}, want ${JSON.stringify(b)})`); }
// Deterministic RNG (mulberry32) so failures reproduce.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ============================ LUDO ============================
eq(LUDO_TRACK.length, 52, "ludo track has 52 squares");
eq(new Set(LUDO_TRACK.map((p) => p.join(","))).size, 52, "ludo track squares unique");
eq([0, 13, 26, 39].map((i) => LUDO_TRACK[i]), [[1, 6], [8, 1], [13, 8], [6, 13]], "ludo start squares");
{
  const s = createLudo(2);
  eq(s.players.map((p) => p.seat), [0, 2], "2-player ludo seats opposite");
  eq(createLudo(3).players.map((p) => p.seat), [0, 1, 2], "3-player ludo seats");
  eq(ludoLegalMoves(s, 0, 5), [], "no entry without a six");
  eq(ludoLegalMoves(s, 0, 6), [0, 1, 2, 3], "six lets any yard token enter");
  const r = applyLudoRoll(s, 6);
  eq(r.event, "rolled", "roll six -> move phase");
  const m = applyLudoMove(s, 0);
  eq(s.players[0].tokens[0], 0, "token enters at progress 0");
  eq(m.extra, true, "rolling six grants extra turn");
  eq(s.turn, 0, "extra turn keeps the turn");
  applyLudoRoll(s, 3);
  applyLudoMove(s, 0);
  eq(s.players[0].tokens[0], 3, "token advances by die");
  eq(s.turn, 1, "turn passes after normal move");
}
{ // capture + safe square + capture extra turn
  const s = createLudo(2);
  s.players[0].tokens = [10, -1, -1, -1];       // abs 10
  s.players[1].tokens = [36, -1, -1, -1];       // seat2: abs (26+36)%52=10 -> same square setup below
  s.players[1].tokens[0] = 38;                  // abs 12
  s.turn = 0;
  applyLudoRoll(s, 2);                          // 10 -> 12 captures
  eq(ludoCapturesAt(s, 0, 0, 2).length, 1, "capture detected");
  const m = applyLudoMove(s, 0);
  eq(s.players[1].tokens[0], -1, "captured token returns to yard");
  eq(m.extra, true, "capture grants extra turn");
  eq(s.players[0].captures, 1, "capture counted");
  // safe: yellow on star abs 8 => progress (8-26+52)=34; red 6 -> +2 = 8
  const s2 = createLudo(2);
  s2.players[0].tokens = [6, -1, -1, -1];
  s2.players[1].tokens = [34, -1, -1, -1];
  ok(LUDO_SAFE.has(8), "abs 8 is a safe star");
  eq(ludoCapturesAt(s2, 0, 0, 2), [], "no capture on safe square");
  applyLudoRoll(s2, 2); applyLudoMove(s2, 0);
  eq(s2.players[1].tokens[0], 34, "safe token survives");
  eq(ludoAbs(0, 8), 8, "both share the safe square");
}
{ // home column, exact finish, overshoot illegal, finish extra turn, win
  const s = createLudo(2);
  s.players[0].tokens = [50, 56, 56, 55];
  applyLudoRoll(s, 1);
  eq(ludoLegalMoves(s, 0, 1).sort(), [0, 3], "overshoot token excluded, exact-finish included");
  const m = applyLudoMove(s, 3);
  eq(s.players[0].tokens[3], LUDO_FINISH, "exact roll finishes token");
  eq(m.extra, true, "bringing a token home grants extra turn");
  applyLudoRoll(s, 6);
  applyLudoMove(s, 0); // 50 -> 56 exact
  eq(s.phase, "done", "all four home ends the game");
  eq(s.winner, 0, "winner recorded");
  eq(s.places[0], 0, "places list winner first");
  const s2 = createLudo(2);
  s2.players[0].tokens = [54, 56, 56, 56];
  eq(ludoLegalMoves(s2, 0, 3), [], "overshoot past finish is illegal");
  const r = applyLudoRoll(s2, 3);
  eq(r.event, "no-move", "no legal move passes");
  eq(s2.turn, 1, "turn passed on no-move");
}
{ // three consecutive sixes forfeit
  const s = createLudo(2);
  s.players[0].tokens = [0, -1, -1, -1];
  applyLudoRoll(s, 6); applyLudoMove(s, 0);
  applyLudoRoll(s, 6); applyLudoMove(s, 0);
  const r = applyLudoRoll(s, 6);
  eq(r.event, "three-sixes", "third six forfeits");
  eq(s.turn, 1, "forfeit passes turn");
  eq(s.players[0].tokens[0], 12, "third six does not move");
}
{ // leave / forfeit win / turn skip
  const s = createLudo(4);
  s.turn = 1;
  applyLudoLeave(s, 1);
  eq(s.turn, 2, "leaving current player passes turn");
  applyLudoLeave(s, 2);
  applyLudoLeave(s, 3);
  eq(s.phase, "done", "last player standing wins");
  eq(s.winner, 0, "forfeit winner");
  ok(sanitizeLudo(JSON.parse(JSON.stringify(s))), "ludo state survives sync round-trip");
  eq(sanitizeLudo({ players: [{ seat: 0, tokens: [99, 0, 0, 0] }, { seat: 0, tokens: [0, 0, 0, 0] }] }),
    null, "sanitize rejects duplicate seats");
  eq(sanitizeLudo(null), null, "sanitize rejects null");
}
{ // full-game simulation: bots and random movers, 2/3/4 players
  let totalRolls = 0, games = 0;
  for (const players of [2, 3, 4]) {
    for (let g = 0; g < 40; g++) {
      const s = simulateLudo({ players, rng: rng(1000 + players * 100 + g), bot: g % 2 === 0 });
      ok(s.phase === "done" && s.winner >= 0, `ludo sim ${players}p game ${g} completes`);
      ok(s.players[s.winner].tokens.every((t) => t === LUDO_FINISH), "ludo winner has all tokens home");
      totalRolls += s.rolls; games++;
    }
  }
  console.log(`ludo: ${games} simulated games, avg ${(totalRolls / games).toFixed(0)} rolls/game`);
  // bot prefers a capture
  const s = createLudo(2);
  s.players[0].tokens = [10, 20, -1, -1];
  s.players[1].tokens = [38, -1, -1, -1]; // abs 12
  eq(chooseLudoBotMove(s, 0, 2, rng(7)), 0, "ludo bot takes the capture");
}

// ========================= BACKGAMMON =========================
{
  const s = createBackgammon(0);
  eq(bgCheckerCount(s, 0), 15, "cream starts with 15");
  eq(bgCheckerCount(s, 1), 15, "walnut starts with 15");
  eq(bgPipCount(s, 0), 167, "opening pip count cream = 167");
  eq(bgPipCount(s, 1), 167, "opening pip count walnut = 167");
  ok(!bgAllHome(s, 0), "not all home at start");
  const r = applyBgRoll(s, 3, 1);
  ok(r.legal.length > 0, "opening roll has moves");
  // illegal move rejected
  eq(applyBgMove(s, { from: 23, to: 10 }).ok, false, "illegal move rejected");
  // play both dice
  const seq = chooseBgBotSequence(s, 0, rng(3));
  eq(seq.length, 2, "bot sequence uses both dice");
  for (const mv of seq) ok(applyBgMove(s, mv).ok, "bot move applies");
  eq(s.turn, 1, "turn passes after dice used");
  eq(s.phase, "roll", "back to roll phase");
}
{ // doubles = four moves
  const s = createBackgammon(0);
  const r = applyBgRoll(s, 6, 6);
  eq(s.diceLeft, [6, 6, 6, 6], "doubles give four dice");
  const seq = chooseBgBotSequence(s, 0, rng(5));
  eq(seq.length, 4, "opening 6-6 can play all four");
  for (const mv of seq) applyBgMove(s, mv);
  eq(bgCheckerCount(s, 0), 15, "checkers conserved after doubles");
  eq(s.turn, 1, "turn passes after doubles");
}
{ // hitting a blot sends it to the bar; bar entry forced first
  const s = createBackgammon(0);
  s.points = new Array(24).fill(0);
  s.points[10] = 1; s.points[7] = -1; s.points[5] = 14; s.off = [0, 14];
  applyBgRoll(s, 3, 2);
  const hit = bgLegalMoves(s).find((m) => m.from === 10 && m.to === 7);
  ok(hit, "hit move is legal");
  const res = applyBgMove(s, hit);
  eq(res.hit, true, "blot hit");
  eq(s.bar[1], 1, "hit checker on the bar");
  eq(s.hits[0], 1, "hit counted");
  // finish cream turn, then walnut must enter from bar
  while (s.phase === "move") applyBgMove(s, bgLegalMoves(s)[0]);
  applyBgRoll(s, 4, 4);
  const legal = bgLegalMoves(s);
  ok(legal.length && legal.every((m) => m.from === -1), "bar entry forced before other moves");
  applyBgMove(s, legal[0]);
  eq(s.bar[1], 0, "entered from bar");
}
{ // blocked entry = no move, turn passes
  const s = createBackgammon(0);
  s.points = new Array(24).fill(0);
  s.bar = [1, 0]; s.off = [14, 0];
  s.points[20] = -2; s.points[21] = -2; s.points[22] = -2; // block 3,2,1 entries... die 4->20? 24-4=20
  s.points[18] = -5; s.points[16] = -3; s.points[11] = -1;
  const r = applyBgRoll(s, 4, 2); // entry points 20 and 22 both blocked
  eq(r.event, "no-move", "blocked bar entry passes");
  eq(s.turn, 1, "turn passed");
}
{ // bear-off rules: exact, overshoot only from highest point, all-home gate
  const s = createBackgammon(0);
  s.points = new Array(24).fill(0);
  s.points[5] = 1; s.points[2] = 1; s.off = [13, 15 - 0]; s.off[1] = 0;
  s.points[23] = -15;
  ok(bgAllHome(s, 0), "all home detected");
  applyBgRoll(s, 6, 3);
  const legal = bgLegalMoves(s);
  ok(legal.some((m) => m.from === 5 && m.to === 24 && m.die === 6), "exact bear-off from 6-point");
  ok(!legal.some((m) => m.from === 2 && m.to === 24 && m.die === 6),
    "overshoot bear-off blocked while higher point occupied");
  ok(legal.some((m) => m.from === 2 && m.to === 24 && m.die === 3), "exact bear-off from 3-point");
  // not all home: no bear-off
  const s2 = createBackgammon(0);
  s2.points = new Array(24).fill(0);
  s2.points[2] = 1; s2.points[10] = 1; s2.off = [13, 0]; s2.points[23] = -15;
  applyBgRoll(s2, 3, 1);
  ok(!bgLegalMoves(s2).some((m) => m.to === 24), "no bear-off until all home");
}
{ // must use both dice / higher die rule
  const s = createBackgammon(0);
  s.points = new Array(24).fill(0);
  // Cream: one checker on 8 (index 7). Walnut blocks index 4 (2+) and 1.
  // Roll 3-1: 7->4 blocked, 7->6 ok then 6->3 ok => only die-1-first works.
  s.points[7] = 1; s.off = [14, 0];
  s.points[4] = -2; s.points[1] = -2; s.points[23] = -11;
  applyBgRoll(s, 3, 1);
  const seqs = bgMoveSequences(s);
  ok(seqs.every((q) => q.length === 2), "both dice must be used when possible");
  ok(seqs.every((q) => q[0].die === 1), "only the playable order is offered");
  // Higher die: checker on 7, blocks at 6 and 3: die1 7->6 blocked,
  // die3 7->4 ok, then die1 4->3 blocked => only one die playable = higher.
  const s2 = createBackgammon(0);
  s2.points = new Array(24).fill(0);
  s2.points[7] = 1; s2.off = [14, 0];
  s2.points[6] = -2; s2.points[3] = -2; s2.points[23] = -11;
  applyBgRoll(s2, 3, 1);
  const seqs2 = bgMoveSequences(s2);
  ok(seqs2.length >= 1 && seqs2.every((q) => q.length === 1 && q[0].die === 3),
    "higher die must be played when only one fits");
}
{ // win / gammon / backgammon / forfeit
  const mk = (loserSetup) => {
    const s = createBackgammon(0);
    s.points = new Array(24).fill(0);
    s.points[0] = 1; s.off = [14, 0];
    loserSetup(s);
    applyBgRoll(s, 1, 1);
    applyBgMove(s, { from: 0, to: 24, die: 1 });
    return s;
  };
  let s = mk((st) => { st.off[1] = 3; st.points[23] = -12; });
  eq([s.phase, s.winner, s.result], ["done", 0, "win"], "plain win");
  s = mk((st) => { st.points[23] = -15; });
  eq(s.result, "gammon", "gammon when loser bore none off");
  s = mk((st) => { st.points[23] = -14; st.bar[1] = 1; });
  eq(s.result, "backgammon", "backgammon when loser on bar");
  s = mk((st) => { st.points[23] = -14; st.points[3] = -1; });
  eq(s.result, "backgammon", "backgammon when loser in winner home");
  const f = createBackgammon(0);
  applyBgLeave(f, 1);
  eq([f.winner, f.result], [0, "forfeit"], "leave = forfeit win");
  ok(sanitizeBackgammon(JSON.parse(JSON.stringify(createBackgammon(0)))),
    "backgammon state survives sync round-trip");
  const bad = createBackgammon(0); bad.points[0] = -5;
  eq(sanitizeBackgammon(bad), null, "sanitize rejects impossible checker count");
}
{ // full-game simulation: bot vs bot and random vs random
  let rolls = 0, games = 0, gammons = 0;
  for (let g = 0; g < 60; g++) {
    const s = simulateBackgammon({ rng: rng(5000 + g), bot: g % 3 === 2 ? [false, false] : [true, true] });
    ok(s.phase === "done" && s.winner >= 0, `backgammon sim ${g} completes`);
    eq(s.off[s.winner], 15, "winner bore off all 15");
    eq(bgCheckerCount(s, 0) + bgCheckerCount(s, 1), 30, "all 30 checkers accounted for");
    if (s.result !== "win") gammons++;
    rolls += s.rolls; games++;
  }
  console.log(`backgammon: ${games} simulated games, avg ${(rolls / games).toFixed(0)} rolls/game, ${gammons} gammon/backgammon`);
  // bot hits a blot when offered a free hit
  const s = createBackgammon(0);
  s.points = new Array(24).fill(0);
  s.points[10] = 1; s.points[5] = 5; s.points[7] = -1; s.points[18] = -5;
  s.off = [9, 9];
  applyBgRoll(s, 3, 1);
  const seq = chooseBgBotSequence(s, 0, rng(11));
  ok(seq.some((m) => m.from === 10 && m.to === 7), "backgammon bot takes the hit");
}

// ===================== TIC-TAC-TOE / CONNECT FOUR =====================
eq(tttWinner([1, 1, 1, 0, 2, 0, 2, 0, 0]), 1, "ttt X wins");
eq(tttWinner([1, 2, 1, 1, 2, 2, 2, 1, 1]), 3, "ttt draw");
eq(botTTTMove([1, 1, 0, 0, 2, 0, 0, 0, 0], 2, 2, rng(1)), 2, "ttt bot blocks");
{
  const b = new Array(42).fill(0);
  [35, 36, 37].forEach((i) => { b[i] = 1; });
  eq(c4DropRow(b, 3), 5, "c4 drop row");
  eq(botC4Move(b, 2, 2, rng(1)), 3, "c4 bot blocks the four");
  b[38] = 1;
  eq(c4Winner(b), 1, "c4 horizontal win");
}

console.log(`\n${passed} passed, ${failed} failed`);
if (failed) { console.error("Failures:\n- " + failures.join("\n- ")); process.exit(1); }
