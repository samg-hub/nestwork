#!/usr/bin/env node
// Pasur authoritative-table tests: extracts the PASUR section from
// worker/room-worker.js and drives it with simulated clients, so the exact
// code that ships in the Durable Object is what gets tested.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const worker = fs.readFileSync(path.join(HERE, "../worker/room-worker.js"), "utf8");
const begin = worker.indexOf("// === PASUR BEGIN");
const end = worker.indexOf("// === PASUR END");
if (begin < 0 || end < 0) throw new Error("PASUR section not found in worker");
const chunk = worker.slice(begin, end);
const api = new Function(
  chunk +
    "\nreturn { createPasurManager, createPasurMatch, startPasurHand," +
    " legalPasurCaptures, applyPasurPlay, scorePasurHand, choosePasurBotMove };",
)();

let passed = 0;
const check = (name, cond) => {
  if (!cond) throw new Error("FAIL: " + name);
  passed++;
  console.log("ok -", name);
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- engine rule edges -------------------------------------------------------
{
  const m = api.createPasurMatch();
  m.phase = "playing"; m.turn = 0; m.dealIndex = 0;
  m.hands = [["11s", "12h", "13d", "4c"], [], [], []];
  m.floor = ["3c", "11d", "12c", "12s", "13h", "13c", "7d"];
  check("jack captures numeric+jacks, leaves Q/K",
    JSON.stringify(api.legalPasurCaptures(m, 0, "11s")[0].sort()) ===
      JSON.stringify(["11d", "3c", "7d"]));
  check("queen captures ALL queens",
    api.legalPasurCaptures(m, 0, "12h")[0].length === 2);
  check("king captures ALL kings",
    api.legalPasurCaptures(m, 0, "13d")[0].length === 2);
  check("numeric sum-11 capture",
    JSON.stringify(api.legalPasurCaptures(m, 0, "4c")) === JSON.stringify([["7d"]]));
  check("mandatory capture enforced",
    api.applyPasurPlay(m, 0, "4c", []).ok === false);
}
{
  // sur, cancellation, final-deal and 50+ exceptions
  const setup = (dealIndex, scores, surNet) => {
    const m = api.createPasurMatch();
    m.phase = "playing"; m.turn = 0; m.dealIndex = dealIndex;
    m.scores = [...scores]; m.handStartScores = [...scores];
    m.surNet = [...surNet];
    m.hands = [["4c", "9s"], ["2s"], ["3s"], ["5s"]];
    m.floor = ["7d"]; m.deck = Array(20).fill("6s");
    return m;
  };
  let m = setup(0, [0, 0], [0, 0]);
  check("sur scores", api.applyPasurPlay(m, 0, "4c", ["7d"]).sur === true && m.surNet[0] === 1);
  m = setup(0, [0, 0], [0, 1]);
  api.applyPasurPlay(m, 0, "4c", ["7d"]);
  check("sur cancels opponent sur", m.surNet[0] === 0 && m.surNet[1] === 0);
  m = setup(2, [0, 0], [0, 0]);
  check("no sur in final deal", api.applyPasurPlay(m, 0, "4c", ["7d"]).sur === false);
  m = setup(0, [50, 0], [0, 0]);
  check("no sur for 50+ team", api.applyPasurPlay(m, 0, "4c", ["7d"]).sur === false);
}
{
  let seed = 42;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
  let noFloorJack = true;
  for (let i = 0; i < 200; i++) {
    const m = api.startPasurHand(api.createPasurMatch(), rng);
    if (m.floor.some((c) => parseInt(c, 10) === 11)) noFloorJack = false;
    if (m.hands.some((h) => h.length !== 4) || m.floor.length !== 4) noFloorJack = false;
  }
  check("initial floor has 4 cards and never a jack; hands of 4", noFloorJack);
  check("scoring clubs/2c/10d/ace/jack/sur",
    JSON.stringify(api.scorePasurHand(
      [["1c", "2c", "3c", "4c", "5c", "6c", "7c", "10d", "11s"], ["1d", "11h"]],
      [1, 0])) === JSON.stringify([7 + 2 + 3 + 1 + 1 + 5, 1 + 1]));
}
{
  // full bot hand simulation
  const m = api.startPasurHand(api.createPasurMatch());
  let guard = 0;
  while (m.phase === "playing" && guard++ < 500) {
    const move = api.choosePasurBotMove(m, m.turn);
    const res = api.applyPasurPlay(m, m.turn, move.card, move.capture);
    if (!res.ok) throw new Error("bot illegal move: " + res.error);
  }
  check("full bot hand completes", m.phase === "handEnd" || m.phase === "matchEnd");
  check("all 52 cards captured by hand end",
    m.captured[0].length + m.captured[1].length === 52);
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
const mgr = api.createPasurManager(host);
const act = (id, name, msg) => mgr.handle(id, name, { t: "pasur", ...msg });
const last = (id, type) => [...(clients.get(id) || [])].reverse().find((m) => m.t === type);
const stateOf = (id) => last(id, "pasur-state")?.table;

act("A", "آوا", { action: "create" });
const code = last("A", "pasur-seat")?.code;
check("create returns 5-char unambiguous code", /^[A-Z2-9]{5}$/.test(code || ""));
check("host seated at seat 0 with token",
  last("A", "pasur-seat").seat === 0 && last("A", "pasur-seat").seatToken.length >= 16);
act("B", "سام", { action: "join", code });
act("C", "نیلو", { action: "join", code });
act("D", "کیان", { action: "join", code });
act("E", "تماشاگر", { action: "spectate", code });
check("seats and teams assigned",
  [0, 1, 2, 3].every((i) => stateOf("A").seats[i]) &&
  stateOf("A").seats.map((s) => s.team).join() === "0,1,0,1");
check("spectator sees table without a hand",
  stateOf("E").mySeat === -1 && stateOf("E").myHand.length === 0);

act("A", "آوا", { action: "start" });
check("start gated on ready", last("A", "pasur-error")?.message.includes("آماده"));
for (const [id, name] of [["A", "آوا"], ["B", "سام"], ["C", "نیلو"], ["D", "کیان"]])
  act(id, name, { action: "ready", ready: true });
act("B", "سام", { action: "start" });
check("start gated on host", !!last("B", "pasur-error"));
act("A", "آوا", { action: "start" });
check("game started, 4 cards each, floor 4",
  stateOf("A").phase === "playing" && stateOf("A").myHand.length === 4 &&
  stateOf("A").floor.length === 4 && stateOf("A").deckCount === 32);
{
  const table = mgr.tables.get(code);
  let hidden = true;
  for (const [id, seat] of [["A", 0], ["B", 1], ["C", 2], ["D", 3], ["E", -1]]) {
    const payload = JSON.stringify(stateOf(id));
    table.engine.hands.forEach((hand, s) => {
      if (s === seat) return;
      for (const card of hand)
        if (payload.includes(`"${card}"`)) hidden = false;
    });
    for (const card of table.engine.deck)
      if (payload.includes(`"${card}"`)) hidden = false;
  }
  check("hidden hands and deck never sent to any client", hidden);
}
{
  const table = mgr.tables.get(code);
  const turn = table.engine.turn;
  const ids = ["A", "B", "C", "D"];
  const wrong = ids[(turn + 1) % 4];
  act(wrong, "x", { action: "play", card: table.engine.hands[(turn + 1) % 4][0], capture: [] });
  check("wrong-turn move rejected", !!last(wrong, "pasur-error"));
  const notMine = table.engine.hands[(turn + 1) % 4][0];
  act(ids[turn], "x", { action: "play", card: notMine, capture: [] });
  check("card-not-in-hand rejected", !!last(ids[turn], "pasur-error"));

  // deterministic position: seat1 must capture 7c with 4h
  table.engine.turn = 1;
  table.engine.floor = ["7c", "2d"];
  table.engine.hands[1] = ["4h", "9s"];
  const seqBefore = stateOf("A").seq;
  act("B", "سام", { action: "play", card: "4h", capture: ["2d"] });
  check("illegal capture set rejected", !!last("B", "pasur-error"));
  act("B", "سام", { action: "play", card: "4h", capture: ["7c"] });
  check("legal play syncs to all 4 players and spectator",
    ["A", "B", "C", "D", "E"].every((id) => stateOf(id).seq > seqBefore) &&
    stateOf("E").floor.join() === "2d" && stateOf("B").myHand.join() === "9s" &&
    stateOf("A").turn === 2);
}
{
  // leave during play -> bot covers the seat
  const table = mgr.tables.get(code);
  table.engine.turn = 3;
  table.engine.floor = [];
  table.engine.hands[3] = ["9d", "8s"];
  act("D", "کیان", { action: "leave", code });
  check("leave acknowledged", last("D", "pasur-left")?.code === code);
  await sleep(900);
  check("bot covers left seat's turn",
    table.engine.lastPlay?.seat === 3 && table.engine.turn === 0);
  const dToken = last("D", "pasur-seat").seatToken;
  act("D2", "کیان", { action: "reclaim", code, seatToken: "wrong-token" });
  check("reclaim with wrong token rejected", !!last("D2", "pasur-error"));
  act("D2", "کیان", { action: "reclaim", code, seatToken: dToken });
  check("reclaim with seatToken restores seat and hand",
    last("D2", "pasur-seat")?.seat === 3 && stateOf("D2").myHand.length === 1);
}
{
  // disconnect marks seat and keeps it for reclaim
  const cToken = last("C", "pasur-seat").seatToken;
  const cHand = [...stateOf("C").myHand];
  mgr.disconnect("C");
  check("disconnect marks seat disconnected",
    stateOf("A").seats[2].connected === false);
  act("C2", "نیلو", { action: "reclaim", code, seatToken: cToken });
  check("reconnect reclaim restores hand",
    JSON.stringify(stateOf("C2").myHand) === JSON.stringify(cHand));
}
{
  // bot fill + bot move
  act("F", "میزبان", { action: "create" });
  const code2 = last("F", "pasur-seat").code;
  act("F", "میزبان", { action: "addBot", code: code2 });
  act("F", "میزبان", { action: "addBot", code: code2 });
  act("F", "میزبان", { action: "addBot", code: code2 });
  check("bots fill empty seats",
    stateOf("F").seats.filter((s) => s?.bot).length === 3);
  act("F", "میزبان", { action: "ready", code: code2, ready: true });
  act("F", "میزبان", { action: "start", code: code2 });
  check("bot table starts", stateOf("F").phase === "playing");
  await sleep(900); // turn 1 is a bot
  check("bot makes a legal move", mgr.tables.get(code2).engine.lastPlay?.seat === 1);
  act("F", "میزبان", { action: "list" });
  check("table list includes both tables",
    last("F", "pasur-list").tables.length === 2);
}

console.log(`PASS pasur-worker (${passed} checks)`);
