#!/usr/bin/env node
// Hokm authoritative-table tests: extracts the HOKM section from
// worker/room-worker.js and drives it with simulated clients, so the exact
// code that ships in the Durable Object is what gets tested.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const worker = fs.readFileSync(path.join(HERE, "../worker/room-worker.js"), "utf8");
const begin = worker.indexOf("// === HOKM BEGIN");
const end = worker.indexOf("// === HOKM END");
if (begin < 0 || end < 0) throw new Error("HOKM section not found in worker");
if (/pasur/i.test(worker)) throw new Error("Pasur still present in worker");
const chunk = worker.slice(begin, end);
const api = new Function(
  chunk +
    "\nreturn { createHokmManager, createHokmMatch, startHokmHand," +
    " chooseHokmTrump, legalHokmCards, applyHokmPlay," +
    " chooseHokmBotTrump, chooseHokmBotCard, hokmProjection };",
)();

let passed = 0;
const check = (name, cond) => {
  if (!cond) throw new Error("FAIL: " + name);
  passed++;
  console.log("ok -", name);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const seeded = (seed) => () =>
  ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);

// --- engine: hakem draw, trump choice, deal ---------------------------------
{
  const m = api.startHokmHand(api.createHokmMatch(), seeded(7));
  const draw = m.hakemDraw;
  check("hakem draw ends on an ace for the hakem",
    draw.length >= 1 && parseInt(draw[draw.length - 1].card, 10) === 14 &&
    draw[draw.length - 1].seat === m.hakem &&
    draw.every((d, i) => d.seat === i % 4));
  check("trumpChoice: only hakem has 5 cards, deck holds the rest",
    m.phase === "trumpChoice" && m.hands[m.hakem].length === 5 &&
    m.hands.every((h, s) => s === m.hakem || h.length === 0) &&
    m.deck.length === 47 && m.turn === m.hakem);
  check("projection: others and spectator see no cards in trumpChoice",
    [0, 1, 2, 3].every((s) =>
      api.hokmProjection(m, s).myHand.length === (s === m.hakem ? 5 : 0)) &&
    api.hokmProjection(m, -1).myHand.length === 0);
  check("wrong-seat trump rejected",
    api.chooseHokmTrump(m, (m.hakem + 1) % 4, "s").ok === false &&
    m.phase === "trumpChoice");
  check("bad trump suit rejected",
    api.chooseHokmTrump(m, m.hakem, "x").ok === false);
  check("hakem trump completes deal to 13 each, 52 unique",
    api.chooseHokmTrump(m, m.hakem, "h").ok === true &&
    m.phase === "playing" && m.trump === "h" && m.deck.length === 0 &&
    m.hands.every((h) => h.length === 13) &&
    new Set(m.hands.flat()).size === 52 && m.turn === m.hakem);
}

// --- engine: follow suit, trick winner --------------------------------------
{
  const m = api.createHokmMatch();
  m.phase = "playing"; m.hakem = 0; m.trump = "s"; m.leader = 0; m.turn = 1;
  m.trick = [{ seat: 0, card: "14h" }];
  m.hands = [[], ["2h", "14s"], ["3h"], ["4h"]];
  check("legal cards must follow led suit",
    JSON.stringify(api.legalHokmCards(m, 1)) === JSON.stringify(["2h"]));
  check("follow-suit violation rejected without mutation",
    api.applyHokmPlay(m, 1, "14s").error === "must-follow-suit" &&
    m.hands[1].length === 2 && m.trick.length === 1);
  check("wrong turn rejected", api.applyHokmPlay(m, 2, "3h").ok === false);
  check("card not in hand rejected", api.applyHokmPlay(m, 1, "9d").ok === false);
  m.hands[1] = ["14s", "2d"]; // void in hearts: trump optional
  check("void player may trump or discard",
    api.legalHokmCards(m, 1).length === 2);
  api.applyHokmPlay(m, 1, "14s");
  api.applyHokmPlay(m, 2, "3h");
  const res = api.applyHokmPlay(m, 3, "4h");
  check("highest trump beats led ace; winner leads next",
    res.trickWinner === 1 && m.leader === 1 && m.turn === 1 &&
    m.tricksWon[1] === 1 && m.lastTrick.winnerSeat === 1);
}

// --- engine: hand end, kot, hakem-kot, match end, hakem retention -----------
{
  const rig = ({ hakem, tricksWon, scores, leader, trick, turn, hand }) => {
    const m = api.createHokmMatch();
    m.phase = "playing"; m.hakem = hakem; m.trump = "s";
    m.tricksWon = [...tricksWon]; m.scores = [...scores];
    m.leader = leader; m.trick = trick; m.turn = turn;
    m.hands = [[], [], [], []]; m.hands[turn] = hand;
    return m;
  };
  let m = rig({ hakem: 0, tricksWon: [6, 1], scores: [0, 0], leader: 0,
    trick: [{ seat: 0, card: "14h" }, { seat: 1, card: "13h" }, { seat: 2, card: "12h" }],
    turn: 3, hand: ["2h"] });
  api.applyHokmPlay(m, 3, "2h");
  check("hand ends at 7 tricks for 1 point",
    m.phase === "handEnd" && m.scores.join() === "1,0" &&
    m.lastHand.points === 1 && !m.lastHand.kot);
  api.startHokmHand(m, seeded(3));
  check("hakem stays after his team wins", m.hakem === 0 && m.phase === "trumpChoice");

  m = rig({ hakem: 0, tricksWon: [6, 0], scores: [0, 0], leader: 0,
    trick: [{ seat: 0, card: "14h" }, { seat: 1, card: "13h" }, { seat: 2, card: "12h" }],
    turn: 3, hand: ["2h"] });
  api.applyHokmPlay(m, 3, "2h");
  check("kot by hakem team scores 2",
    m.scores.join() === "2,0" && m.lastHand.kot && !m.lastHand.hakemKot);

  m = rig({ hakem: 0, tricksWon: [0, 6], scores: [0, 0], leader: 1,
    trick: [{ seat: 1, card: "14h" }, { seat: 2, card: "13h" }, { seat: 3, card: "12h" }],
    turn: 0, hand: ["2h"] });
  api.applyHokmPlay(m, 0, "2h");
  check("hakem-kot against hakem scores 3",
    m.scores.join() === "0,3" && m.lastHand.hakemKot);
  api.startHokmHand(m, seeded(5));
  check("hakem passes to next seat after losing", m.hakem === 1);

  m = rig({ hakem: 0, tricksWon: [6, 2], scores: [6, 0], leader: 0,
    trick: [{ seat: 0, card: "14h" }, { seat: 1, card: "13h" }, { seat: 2, card: "12h" }],
    turn: 3, hand: ["2h"] });
  api.applyHokmPlay(m, 3, "2h");
  check("match ends at 7 points",
    m.phase === "matchEnd" && m.winnerTeam === 0 && m.scores[0] === 7);
}

// --- engine: bots -------------------------------------------------------------
{
  const m = api.createHokmMatch();
  m.phase = "trumpChoice"; m.hakem = 0;
  m.hands = [["14s", "13s", "2s", "14h", "2d"], [], [], []];
  check("bot trump picks longest/strongest suit",
    api.chooseHokmBotTrump(m, 0) === "s");
  const game = api.startHokmHand(api.createHokmMatch(), seeded(11));
  api.chooseHokmTrump(game, game.hakem, api.chooseHokmBotTrump(game, game.hakem));
  let guard = 0;
  while (game.phase === "playing" && guard++ < 100) {
    const card = api.chooseHokmBotCard(game, game.turn);
    const res = api.applyHokmPlay(game, game.turn, card);
    if (!res.ok) throw new Error("bot illegal card: " + res.error);
  }
  check("bot full hand completes at 7 tricks",
    (game.phase === "handEnd" || game.phase === "matchEnd") &&
    Math.max(...game.tricksWon) === 7);
}

// --- authoritative table protocol with simulated clients ---------------------
const clients = new Map();
const host = {
  sendTo(id, obj) {
    if (!clients.has(id)) clients.set(id, []);
    clients.get(id).push(obj);
  },
  broadcast(obj) {
    for (const id of clients.keys()) host.sendTo(id, obj);
  },
};
const mgr = api.createHokmManager(host);
const act = (id, name, msg) => mgr.handle(id, name, { t: "hokm", ...msg });
const last = (id, type) => [...(clients.get(id) || [])].reverse().find((m) => m.t === type);
const stateOf = (id) => last(id, "hokm-state")?.table;
const ids = ["A", "B", "C", "D"];
const names = { A: "آوا", B: "سام", C: "نیلو", D: "کیان" };

act("A", names.A, { action: "create" });
const code = last("A", "hokm-seat")?.code;
check("create returns 5-char unambiguous code", /^[A-Z2-9]{5}$/.test(code || ""));
check("host seated at seat 0 with token",
  last("A", "hokm-seat").seat === 0 && last("A", "hokm-seat").seatToken.length >= 16);
act("B", names.B, { action: "join", code });
act("C", names.C, { action: "join", code });
act("D", names.D, { action: "join", code });
act("E", "تماشاگر", { action: "spectate", code });
check("seats and teams assigned",
  [0, 1, 2, 3].every((i) => stateOf("A").seats[i]) &&
  stateOf("A").seats.map((s) => s.team).join() === "0,1,0,1");
check("spectator sees table without a hand",
  stateOf("E").mySeat === -1 && stateOf("E").myHand.length === 0);

act("A", names.A, { action: "start" });
check("start gated on ready", last("A", "hokm-error")?.message.includes("آماده"));
for (const id of ids) act(id, names[id], { action: "ready", ready: true });
act("B", names.B, { action: "start" });
check("start gated on host", !!last("B", "hokm-error"));
act("A", names.A, { action: "start" });
{
  const table = mgr.tables.get(code);
  const hakem = table.engine.hakem;
  check("trumpChoice: only hakem sees 5 cards",
    stateOf("A").phase === "trumpChoice" &&
    ids.every((id, seat) => stateOf(id).myHand.length === (seat === hakem ? 5 : 0)) &&
    stateOf("E").myHand.length === 0 &&
    stateOf("A").handCounts.filter((n) => n === 5).length === 1);
  const other = ids[(hakem + 1) % 4];
  act(other, names[other], { action: "trump", suit: "s" });
  check("wrong-seat trump rejected over protocol",
    !!last(other, "hokm-error") && table.engine.phase === "trumpChoice");
  act(ids[hakem], names[ids[hakem]], { action: "trump", suit: "h" });
  check("hakem trump deals 13 each",
    stateOf("A").phase === "playing" && stateOf("A").trump === "h" &&
    ids.every((id) => stateOf(id).myHand.length === 13) &&
    stateOf("A").deckCount === 0 && stateOf("A").turn === hakem);
  let hidden = true;
  for (const [id, seat] of [["A", 0], ["B", 1], ["C", 2], ["D", 3], ["E", -1]]) {
    const view = { ...stateOf(id), hakemDraw: [], trick: [], lastTrick: null };
    const payload = JSON.stringify(view);
    if ("deck" in view) hidden = false;
    table.engine.hands.forEach((hand, s) => {
      if (s === seat) return;
      for (const card of hand)
        if (payload.includes(`"${card}"`)) hidden = false;
    });
  }
  check("hidden hands and deck never sent to any client", hidden);
}
{
  const table = mgr.tables.get(code);
  // deterministic position: seat0 led ace of hearts, seat1 must follow
  table.engine.phase = "playing"; table.engine.trump = "s";
  table.engine.leader = 0; table.engine.turn = 1;
  table.engine.trick = [{ seat: 0, card: "14h" }];
  table.engine.hands[0] = ["3d"];
  table.engine.hands[1] = ["2h", "14s"];
  table.engine.hands[2] = ["3h", "5d"];
  table.engine.hands[3] = ["4h", "6d"];
  const seqBefore = stateOf("A").seq;
  act("C", names.C, { action: "play", card: "3h" });
  check("wrong-turn move rejected", !!last("C", "hokm-error"));
  act("B", names.B, { action: "play", card: "9d" });
  check("card-not-in-hand rejected", !!last("B", "hokm-error"));
  act("B", names.B, { action: "play", card: "14s" });
  check("follow-suit violation rejected over protocol",
    last("B", "hokm-error")?.message.includes("خال"));
  act("B", names.B, { action: "play", card: "2h" });
  check("legal play syncs to all 4 players and spectator",
    [...ids, "E"].every((id) => stateOf(id).seq > seqBefore) &&
    stateOf("E").trick.length === 2 && stateOf("B").myHand.join() === "14s" &&
    stateOf("A").turn === 2);
  act("C", names.C, { action: "play", card: "3h" });
  act("D", names.D, { action: "play", card: "4h" });
  check("trick winner leads next trick",
    stateOf("A").lastTrick.winnerSeat === 0 && stateOf("A").turn === 0 &&
    stateOf("A").tricksWon[0] >= 1);
}
{
  // leave during play -> bot covers the seat; reclaim restores it
  const table = mgr.tables.get(code);
  table.engine.turn = 3; table.engine.leader = 3; table.engine.trick = [];
  table.engine.hands[3] = ["9d", "8s"];
  act("D", names.D, { action: "leave", code });
  check("leave acknowledged", last("D", "hokm-left")?.code === code);
  await sleep(900);
  check("bot covers left seat's turn",
    table.engine.trick.some((p) => p.seat === 3) && table.engine.turn === 0);
  const dToken = last("D", "hokm-seat").seatToken;
  act("D2", names.D, { action: "reclaim", code, seatToken: "wrong-token" });
  check("reclaim with wrong token rejected", !!last("D2", "hokm-error"));
  act("D2", names.D, { action: "reclaim", code, seatToken: dToken });
  check("reclaim with seatToken restores seat and hand",
    last("D2", "hokm-seat")?.seat === 3 && stateOf("D2").myHand.length === 1);
}
{
  const cToken = last("C", "hokm-seat").seatToken;
  const cHand = [...stateOf("C").myHand];
  mgr.disconnect("C");
  check("disconnect marks seat disconnected",
    stateOf("A").seats[2].connected === false);
  act("C2", names.C, { action: "reclaim", code, seatToken: cToken });
  check("reconnect reclaim restores hand",
    JSON.stringify(stateOf("C2").myHand) === JSON.stringify(cHand));
}
{
  // bot fill + bot trump/move
  act("F", "میزبان", { action: "create" });
  const code2 = last("F", "hokm-seat").code;
  act("F", "میزبان", { action: "addBot", code: code2 });
  act("F", "میزبان", { action: "addBot", code: code2 });
  act("F", "میزبان", { action: "addBot", code: code2 });
  check("bots fill empty seats",
    stateOf("F").seats.filter((s) => s?.bot).length === 3);
  act("F", "میزبان", { action: "ready", code: code2, ready: true });
  act("F", "میزبان", { action: "start", code: code2 });
  const table2 = mgr.tables.get(code2);
  check("bot table reaches trumpChoice", table2.engine.phase === "trumpChoice");
  if (table2.engine.hakem === 0) {
    act("F", "میزبان", { action: "trump", code: code2, suit: "s" });
    act("F", "میزبان", {
      action: "play", code: code2, card: stateOf("F").myHand[0],
    });
  }
  await sleep(1600); // bot trump (if bot hakem) + bot lead/follow
  check("bot chooses trump and makes a legal move",
    table2.engine.phase === "playing" && table2.engine.trump !== null &&
    (table2.engine.trick.some((p) => p.seat !== 0) ||
      table2.engine.lastTrick !== null));
  act("F", "میزبان", { action: "list" });
  check("table list includes both tables",
    last("F", "hokm-list").tables.length === 2);
}

console.log(`PASS hokm-worker (${passed} checks)`);
