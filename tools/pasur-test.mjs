#!/usr/bin/env node
// Nestwork Pasur rules tests. Usage: node tools/pasur-test.mjs
import assert from "node:assert/strict";
import {
  PASUR_TARGET,
  PASUR_RULES_FA,
  cardRank,
  cardSuit,
  teamOfSeat,
  createPasurMatch,
  startPasurHand,
  legalPasurCaptures,
  applyPasurPlay,
  scorePasurHand,
  choosePasurBotMove,
  pasurProjection,
} from "../web/modules/pasur.js";

let passed = 0;
const test = (name, fn) => {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
};
const mulberry32 = (seed) => () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
// A playing state with filler cards in the other hands so a single
// play does not accidentally end the hand or trigger a redeal.
const setup = (over = {}) => {
  const s = createPasurMatch();
  s.phase = "playing";
  s.handNumber = 1;
  s.turn = 0;
  s.hands = [["6d"], ["2s"], ["3s"], ["4s"]];
  s.floor = ["5c"];
  Object.assign(s, over);
  return s;
};
const sorted = (a) => [...a].sort();

test("helpers and Persian rules text", () => {
  assert.equal(PASUR_TARGET, 62);
  assert.equal(cardRank("10d"), 10);
  assert.equal(cardRank("1c"), 1);
  assert.equal(cardSuit("11s"), "s");
  assert.deepEqual([0, 1, 2, 3].map(teamOfSeat), [0, 1, 0, 1]);
  assert.ok(PASUR_RULES_FA.length >= 8);
  assert.ok(PASUR_RULES_FA.join(" ").includes("۶۲"));
});

test("deal counts, unique cards, no Jack on initial floor (200 seeds)", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const s = startPasurHand(createPasurMatch(), mulberry32(seed));
    assert.equal(s.floor.length, 4);
    assert.deepEqual(s.hands.map((h) => h.length), [4, 4, 4, 4]);
    assert.equal(s.deck.length, 32);
    assert.equal(s.dealIndex, 0);
    assert.ok(s.floor.every((id) => cardRank(id) !== 11));
    const all = [...s.floor, ...s.hands.flat(), ...s.deck];
    assert.equal(new Set(all).size, 52);
    assert.equal(s.turn, (s.dealer + 1) % 4);
  }
});

test("initial floor Jack is buried at deck bottom and replaced", () => {
  // rng ~1 makes Fisher-Yates the identity, so the floor pops
  // 13s 12s 11s 10s and the Jack must be buried and replaced by 9s.
  const s = startPasurHand(createPasurMatch(), () => 0.999999);
  assert.ok(s.floor.every((id) => cardRank(id) !== 11));
  assert.ok(s.floor.includes("9s"));
  assert.equal(s.deck[0], "11s");
  assert.equal(new Set([...s.floor, ...s.hands.flat(), ...s.deck]).size, 52);
});

test("dealer rotates each hand", () => {
  const s = createPasurMatch();
  const dealers = [];
  for (let i = 0; i < 5; i++) {
    startPasurHand(s, mulberry32(i + 7));
    dealers.push(s.dealer);
    s.phase = "handEnd";
  }
  assert.deepEqual(dealers, [0, 1, 2, 3, 0]);
});

test("sum-to-11 single, multi-card and ace+10 captures", () => {
  let s = setup({ floor: ["7c", "9d"] });
  assert.deepEqual(legalPasurCaptures(s, 0, "4h"), [["7c"]]);
  s = setup({ floor: ["2c", "3d", "5h", "9s"] });
  const sets = legalPasurCaptures(s, 0, "6d").map(sorted).sort();
  assert.deepEqual(sets, [["2c", "3d"], ["5h"]]);
  s = setup({ floor: ["10d", "3c"], hands: [["1h"], ["2s"], ["3s"], ["4s"]] });
  assert.deepEqual(legalPasurCaptures(s, 0, "1h"), [["10d"]]);
  const r = applyPasurPlay(s, 0, "1h", ["10d"]);
  assert.equal(r.ok, true);
});

test("face cards never join numeric sums", () => {
  const s = setup({ floor: ["11c", "12d", "13h"] });
  assert.deepEqual(legalPasurCaptures(s, 0, "1s"), []);
  assert.deepEqual(legalPasurCaptures(s, 0, "10s"), []);
});

test("mandatory capture, illegal set, wrong turn, card not in hand", () => {
  const s = setup({ floor: ["5c", "9d"] });
  const before = JSON.stringify(s);
  assert.equal(applyPasurPlay(s, 0, "6d", []).error, "capture-required");
  assert.equal(applyPasurPlay(s, 0, "6d", ["9d"]).error, "illegal-capture");
  assert.equal(applyPasurPlay(s, 0, "6d", ["5c", "5c"]).error, "bad-capture");
  assert.equal(applyPasurPlay(s, 1, "2s", []).error, "not-your-turn");
  assert.equal(applyPasurPlay(s, 0, "13c", []).error, "card-not-in-hand");
  assert.equal(JSON.stringify(s), before); // no mutation on error
  const r = applyPasurPlay(s, 0, "6d", ["5c"]);
  assert.equal(r.ok, true);
  assert.deepEqual(sorted(s.captured[0]), ["5c", "6d"]);
  assert.equal(s.turn, 1);
});

test("discard stays on floor when no capture exists", () => {
  const s = setup({ floor: ["13c"], hands: [["6d"], ["2s"], ["3s"], ["4s"]] });
  const r = applyPasurPlay(s, 0, "6d", []);
  assert.equal(r.ok, true);
  assert.deepEqual(sorted(s.floor), ["13c", "6d"]);
  assert.equal(applyPasurPlay(setup(), 0, "6d", ["5c", "9d"]).ok, false);
});

test("jack sweeps numeric cards and Jacks, leaves queen/king", () => {
  const s = setup({
    floor: ["3c", "11d", "12s", "13h", "5d"],
    hands: [["11c"], ["2s"], ["3s"], ["4s"]],
  });
  assert.deepEqual(sorted(legalPasurCaptures(s, 0, "11c")[0]), ["11d", "3c", "5d"]);
  const r = applyPasurPlay(s, 0, "11c", ["3c", "11d", "5d"]);
  assert.equal(r.ok, true);
  assert.equal(r.sur, false);
  assert.deepEqual(sorted(s.floor), ["12s", "13h"]);
  assert.ok(s.captured[0].includes("11c"));
});

test("jack on empty floor stays", () => {
  const s = setup({ floor: [], hands: [["11c"], ["2s"], ["3s"], ["4s"]] });
  assert.deepEqual(legalPasurCaptures(s, 0, "11c"), []);
  assert.equal(applyPasurPlay(s, 0, "11c", []).ok, true);
  assert.deepEqual(s.floor, ["11c"]);
});

test("jack on only queen/king floor stays", () => {
  const s = setup({
    floor: ["12s", "13h"],
    hands: [["11c"], ["2s"], ["3s"], ["4s"]],
  });
  assert.deepEqual(legalPasurCaptures(s, 0, "11c"), []);
  assert.equal(applyPasurPlay(s, 0, "11c", []).ok, true);
  assert.deepEqual(sorted(s.floor), ["11c", "12s", "13h"]);
});

test("queen takes ALL queens, king takes ALL kings", () => {
  let s = setup({
    floor: ["12c", "12d", "13h", "4s"],
    hands: [["12s"], ["2s"], ["3s"], ["4d"]],
  });
  assert.deepEqual(sorted(legalPasurCaptures(s, 0, "12s")[0]), ["12c", "12d"]);
  assert.equal(applyPasurPlay(s, 0, "12s", ["12c"]).ok, false); // must take all
  assert.equal(applyPasurPlay(s, 0, "12s", ["12d", "12c"]).ok, true);
  assert.deepEqual(sorted(s.floor), ["13h", "4s"]);
  s = setup({
    floor: ["13c", "13d", "13h", "12s"],
    hands: [["13s"], ["2s"], ["3s"], ["4d"]],
  });
  assert.equal(applyPasurPlay(s, 0, "13s", ["13c", "13d", "13h"]).ok, true);
  assert.deepEqual(s.floor, ["12s"]);
});

test("sur is scored when a non-jack clears the floor", () => {
  const s = setup({ floor: ["5c"] });
  const r = applyPasurPlay(s, 0, "6d", ["5c"]);
  assert.equal(r.sur, true);
  assert.deepEqual(s.surNet, [1, 0]);
});

test("sur cancels an opponent sur", () => {
  const s = setup({ floor: ["5c"], surNet: [0, 2] });
  const r = applyPasurPlay(s, 0, "6d", ["5c"]);
  assert.equal(r.sur, true);
  assert.deepEqual(s.surNet, [0, 1]);
});

test("no sur in the final deal", () => {
  const s = setup({ floor: ["5c"], dealIndex: 2 });
  const r = applyPasurPlay(s, 0, "6d", ["5c"]);
  assert.equal(r.ok, true);
  assert.equal(r.sur, false);
  assert.deepEqual(s.surNet, [0, 0]);
});

test("no sur and no cancellation for a 50+ team", () => {
  const s = setup({
    floor: ["5c"],
    scores: [50, 30],
    scoresBeforeHand: [50, 30],
    surNet: [0, 1],
  });
  const r = applyPasurPlay(s, 0, "6d", ["5c"]);
  assert.equal(r.sur, false);
  assert.deepEqual(s.surNet, [0, 1]);
});

test("jack clearing the floor is never a sur", () => {
  const s = setup({
    floor: ["3c", "11d"],
    hands: [["11c"], ["2s"], ["3s"], ["4s"]],
  });
  const r = applyPasurPlay(s, 0, "11c", ["3c", "11d"]);
  assert.equal(r.sur, false);
  assert.deepEqual(s.floor, []);
  assert.deepEqual(s.surNet, [0, 0]);
});

test("redeal 4 each when hands empty and deck remains", () => {
  const deck = ["1c","2c","3c","4c","5c","6c","7c","8c",
                "9c","10c","12c","13c","1d","2d","3d","4d"];
  const s = setup({
    floor: ["5h"],
    hands: [["6d"], [], [], []],
    deck: [...deck],
    dealIndex: 0,
  });
  assert.equal(applyPasurPlay(s, 0, "6d", ["5h"]).ok, true);
  assert.equal(s.dealIndex, 1);
  assert.deepEqual(s.hands.map((h) => h.length), [4, 4, 4, 4]);
  assert.equal(s.deck.length, 0);
  assert.equal(s.phase, "playing");
  assert.equal(s.turn, 1);
});

test("remaining floor cards go to the last capturer at hand end", () => {
  const s = setup({
    floor: ["5c", "13s"],
    hands: [["6d"], [], [], []],
    deck: [],
    dealIndex: 2,
  });
  assert.equal(applyPasurPlay(s, 0, "6d", ["5c"]).ok, true);
  assert.equal(s.phase, "handEnd");
  assert.deepEqual(s.floor, []);
  assert.ok(s.captured[0].includes("13s"));
});

test("scoring: clubs, 2c, 10d, jacks, aces, net surs", () => {
  const captured = [
    ["1c", "2c", "3c", "4c", "5c", "6c", "7c", "10d", "11s"],
    ["1d", "1h", "11d"],
  ];
  // team0: clubs 7 + 2c 2 + 10d 3 + jack 1 + ace 1 + 2 surs 10 = 24
  // team1: 2 aces + 1 jack = 3
  assert.deepEqual(scorePasurHand(captured, [2, 0]), [24, 3]);
  // six clubs is not a majority
  assert.deepEqual(
    scorePasurHand([["3c", "4c", "5c", "6c", "7c", "8c"], []], [0, 0]),
    [0, 0],
  );
});

test("match ends at 62; tie at 62+ plays another hand", () => {
  let s = setup({
    floor: ["13s"],
    hands: [["6d"], [], [], []],
    deck: [],
    dealIndex: 2,
    scores: [61, 50],
    scoresBeforeHand: [61, 50],
    captured: [["1c"], []],
    lastCaptureTeam: 0,
  });
  // discard 6d; remaining floor to last capturer (team0); ace = 1 point
  assert.equal(applyPasurPlay(s, 0, "6d", []).ok, true);
  assert.equal(s.phase, "matchEnd");
  assert.equal(s.winnerTeam, 0);
  assert.ok(s.scores[0] >= 62);

  s = setup({
    floor: ["13s"],
    hands: [["6d"], [], [], []],
    deck: [],
    dealIndex: 2,
    scores: [61, 61],
    scoresBeforeHand: [61, 61],
    captured: [["1c"], ["1d"]],
    lastCaptureTeam: 0,
  });
  assert.equal(applyPasurPlay(s, 0, "6d", []).ok, true);
  assert.deepEqual(s.scores, [62, 62]);
  assert.equal(s.phase, "handEnd");
  assert.equal(s.winnerTeam, -1);
});

test("projection hides other hands and the deck", () => {
  const s = setup({
    floor: ["5c"],
    hands: [["6d", "9h"], ["13c"], ["12d"], ["11h"]],
    deck: ["8s", "7d"],
  });
  const p = pasurProjection(s, 0);
  assert.deepEqual(p.myHand, ["6d", "9h"]);
  assert.deepEqual(p.handCounts, [2, 1, 1, 1]);
  assert.equal(p.deckCount, 2);
  const json = JSON.stringify(p);
  for (const hidden of ["13c", "12d", "11h", "8s", "7d"])
    assert.ok(!json.includes(`"${hidden}"`), `leaked ${hidden}`);
  const spectator = pasurProjection(s, -1);
  assert.deepEqual(spectator.myHand, []);
  assert.ok(!JSON.stringify(spectator).includes('"6d"'));
});

test("bot move is always legal", () => {
  const rng = mulberry32(42);
  const s = startPasurHand(createPasurMatch(), rng);
  for (let i = 0; i < 16 && s.phase === "playing"; i++) {
    const move = choosePasurBotMove(s, s.turn, rng);
    assert.ok(move && s.hands[s.turn].includes(move.card));
    assert.equal(applyPasurPlay(s, s.turn, move.card, move.capture).ok, true);
  }
});

test("bot full-hand simulation: all 52 cards captured, hand scored", () => {
  const rng = mulberry32(1234);
  const s = startPasurHand(createPasurMatch(), rng);
  let guard = 0;
  while (s.phase === "playing" && guard++ < 200) {
    const move = choosePasurBotMove(s, s.turn, rng);
    const r = applyPasurPlay(s, s.turn, move.card, move.capture);
    assert.equal(r.ok, true, JSON.stringify({ move, r }));
  }
  assert.ok(guard < 200);
  assert.ok(["handEnd", "matchEnd"].includes(s.phase));
  assert.equal(s.captured[0].length + s.captured[1].length, 52);
  assert.equal(
    s.lastHandScore[0] + s.lastHandScore[1],
    20 + 5 * (s.surNet[0] + s.surNet[1]),
  );
});

test("bot full-match simulation terminates at 62+", () => {
  const rng = mulberry32(98765);
  const s = createPasurMatch();
  let hands = 0;
  while (s.phase !== "matchEnd" && hands++ < 100) {
    startPasurHand(s, rng);
    let guard = 0;
    while (s.phase === "playing" && guard++ < 200) {
      const move = choosePasurBotMove(s, s.turn, rng);
      assert.equal(applyPasurPlay(s, s.turn, move.card, move.capture).ok, true);
    }
    assert.ok(guard < 200);
  }
  assert.equal(s.phase, "matchEnd");
  assert.ok(Math.max(...s.scores) >= PASUR_TARGET);
  assert.notEqual(s.scores[0], s.scores[1]);
  assert.equal(s.winnerTeam, s.scores[0] > s.scores[1] ? 0 : 1);
});

console.log(`PASS pasur: ${passed} tests`);
