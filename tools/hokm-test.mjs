#!/usr/bin/env node
// Nestwork Hokm engine tests: node tools/hokm-test.mjs
import assert from "node:assert/strict";
import {
  HOKM_TARGET,
  HOKM_RULES_FA,
  cardRank,
  cardSuit,
  teamOfSeat,
  createHokmMatch,
  startHokmHand,
  chooseHokmTrump,
  legalHokmCards,
  applyHokmPlay,
  chooseHokmBotTrump,
  chooseHokmBotCard,
  hokmProjection,
} from "../web/modules/hokm.js";

let passed = 0;
function test(name, fn) {
  fn();
  passed += 1;
  console.log(`ok ${passed} - ${name}`);
}

// Deterministic RNG for reproducible deals/simulations.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function playingMatch(seed = 42) {
  const state = createHokmMatch();
  startHokmHand(state, mulberry32(seed));
  const suit = chooseHokmBotTrump(state, state.hakem);
  assert.equal(chooseHokmTrump(state, state.hakem, suit).ok, true);
  return state;
}

// Hand-crafted playing state for trick/scoring edges.
function crafted({ hands, trump = "s", turn = 0, leader = 0, hakem = 0, tricksWon = [0, 0], scores = [0, 0], trick = [] }) {
  const state = createHokmMatch({ scores });
  state.phase = "playing";
  state.handNumber = 1;
  state.hakem = hakem;
  state.dealer = (hakem + 3) % 4;
  state.trump = trump;
  state.hands = hands.map((h) => [...h]);
  state.turn = turn;
  state.leader = leader;
  state.tricksWon = [...tricksWon];
  state.trick = trick.map((p) => ({ ...p }));
  return state;
}

test("helpers and Persian rules text", () => {
  assert.equal(HOKM_TARGET, 7);
  assert.equal(cardRank("14s"), 14);
  assert.equal(cardSuit("14s"), "s");
  assert.equal(cardRank("2c"), 2);
  assert.equal(teamOfSeat(0), teamOfSeat(2));
  assert.equal(teamOfSeat(1), teamOfSeat(3));
  assert.notEqual(teamOfSeat(0), teamOfSeat(1));
  assert.ok(HOKM_RULES_FA.length >= 6);
  assert.ok(HOKM_RULES_FA.every((s) => /[\u0600-\u06FF]/.test(s)));
});

test("ace draw chooses hakem (200 seeds)", () => {
  for (let seed = 1; seed <= 200; seed++) {
    const state = createHokmMatch();
    startHokmHand(state, mulberry32(seed));
    assert.ok(state.hakemDraw.length >= 1);
    state.hakemDraw.forEach((d, i) => assert.equal(d.seat, i % 4));
    const last = state.hakemDraw[state.hakemDraw.length - 1];
    assert.equal(cardRank(last.card), 14, "draw ends on an ace");
    assert.equal(state.hakem, last.seat);
    assert.ok(
      state.hakemDraw.slice(0, -1).every((d) => cardRank(d.card) !== 14),
      "first ace wins",
    );
    assert.equal(state.dealer, (state.hakem + 3) % 4);
  }
});

test("only hakem has 5 cards before trump; projection hides them", () => {
  const state = createHokmMatch();
  startHokmHand(state, mulberry32(7));
  assert.equal(state.phase, "trumpChoice");
  assert.equal(state.turn, state.hakem);
  state.hands.forEach((hand, seat) =>
    assert.equal(hand.length, seat === state.hakem ? 5 : 0),
  );
  assert.equal(state.deck.length, 47);
  const hakemView = hokmProjection(state, state.hakem);
  assert.deepEqual(hakemView.myHand, state.hands[state.hakem]);
  for (let seat = 0; seat < 4; seat++) {
    if (seat === state.hakem) continue;
    assert.deepEqual(hokmProjection(state, seat).myHand, []);
  }
  assert.deepEqual(hokmProjection(state, -1).myHand, []);
});

test("trump choice validation, no mutation on error", () => {
  const state = createHokmMatch();
  startHokmHand(state, mulberry32(11));
  const before = JSON.stringify(state);
  assert.equal(chooseHokmTrump(state, (state.hakem + 1) % 4, "s").ok, false);
  assert.equal(chooseHokmTrump(state, state.hakem, "x").ok, false);
  assert.equal(JSON.stringify(state), before);
  assert.equal(chooseHokmTrump(state, state.hakem, "h").ok, true);
  assert.equal(chooseHokmTrump(state, state.hakem, "s").ok, false, "wrong phase");
  assert.equal(state.trump, "h");
});

test("deal completes to 13 unique cards each, hakem leads", () => {
  const state = playingMatch(99);
  assert.equal(state.phase, "playing");
  assert.equal(state.deck.length, 0);
  const all = state.hands.flat();
  assert.equal(all.length, 52);
  assert.equal(new Set(all).size, 52);
  state.hands.forEach((h) => assert.equal(h.length, 13));
  assert.equal(state.leader, state.hakem);
  assert.equal(state.turn, state.hakem);
});

test("follow suit enforced; wrong turn and foreign card rejected", () => {
  const state = crafted({
    hands: [["14h", "2s"], ["5h", "14s"], ["9h"], ["3h"]],
    trump: "s",
    turn: 0,
  });
  assert.equal(applyHokmPlay(state, 1, "5h").ok, false, "wrong turn");
  assert.equal(applyHokmPlay(state, 0, "5h").ok, false, "card not in hand");
  assert.equal(applyHokmPlay(state, 0, "14h").ok, true);
  assert.deepEqual(legalHokmCards(state, 1), ["5h"]);
  const before = JSON.stringify(state);
  assert.equal(applyHokmPlay(state, 1, "14s").ok, false, "must follow suit");
  assert.equal(JSON.stringify(state), before, "no mutation on error");
});

test("void player may trump or discard", () => {
  const mk = () =>
    crafted({
      hands: [["14h"], ["2s", "3d"], ["9h"], ["3h"]],
      trump: "s",
      turn: 0,
    });
  let state = mk();
  applyHokmPlay(state, 0, "14h");
  assert.deepEqual(new Set(legalHokmCards(state, 1)), new Set(["2s", "3d"]));
  assert.equal(applyHokmPlay(state, 1, "2s").ok, true, "trump in");
  state = mk();
  applyHokmPlay(state, 0, "14h");
  assert.equal(applyHokmPlay(state, 1, "3d").ok, true, "discard");
});

test("trick winner: highest of led suit, winner leads next", () => {
  const state = crafted({
    hands: [["10h"], ["14h"], ["12h"], ["3d"]],
    trump: "s",
    turn: 0,
  });
  applyHokmPlay(state, 0, "10h");
  applyHokmPlay(state, 1, "14h");
  applyHokmPlay(state, 2, "12h");
  const res = applyHokmPlay(state, 3, "3d");
  assert.equal(res.trickWinner, 1);
  assert.deepEqual(state.tricksWon, [0, 1]);
  assert.equal(state.leader, 1);
  assert.equal(state.turn, 1);
  assert.equal(state.lastTrick.winnerSeat, 1);
  assert.equal(state.trick.length, 0);
});

test("trick winner: highest trump beats led suit", () => {
  const state = crafted({
    hands: [["14h"], ["2s"], ["13s"], ["12h"]],
    trump: "s",
    turn: 0,
  });
  applyHokmPlay(state, 0, "14h");
  applyHokmPlay(state, 1, "2s");
  applyHokmPlay(state, 2, "13s");
  const res = applyHokmPlay(state, 3, "12h");
  assert.equal(res.trickWinner, 2);
  assert.deepEqual(state.tricksWon, [1, 0]);
  assert.equal(state.turn, 2);
});

test("hand ends at 7 tricks with cards remaining, 1 point, hakem stays", () => {
  const state = crafted({
    hands: [["14h", "2d"], ["5h", "3d"], ["9h", "4d"], ["3h", "6d"]],
    trump: "s",
    turn: 0,
    hakem: 0,
    tricksWon: [6, 2],
  });
  applyHokmPlay(state, 0, "14h");
  applyHokmPlay(state, 1, "5h");
  applyHokmPlay(state, 2, "9h");
  applyHokmPlay(state, 3, "3h");
  assert.equal(state.phase, "handEnd");
  assert.deepEqual(state.scores, [1, 0]);
  assert.equal(state.lastHand.points, 1);
  assert.equal(state.lastHand.kot, false);
  assert.ok(state.hands.flat().length > 0, "remaining cards unplayed");
  assert.equal(state.hakem, 0, "hakem team won, hakem stays");
});

test("kot: hakem team sweeps 7-0 for 2 points", () => {
  const state = crafted({
    hands: [["14h"], ["5h"], ["9h"], ["3h"]],
    trump: "s",
    turn: 0,
    hakem: 2,
    tricksWon: [6, 0],
  });
  applyHokmPlay(state, 0, "14h");
  applyHokmPlay(state, 1, "5h");
  applyHokmPlay(state, 2, "9h");
  applyHokmPlay(state, 3, "3h");
  assert.deepEqual(state.scores, [2, 0]);
  assert.equal(state.lastHand.kot, true);
  assert.equal(state.lastHand.hakemKot, false);
  assert.equal(state.hakem, 2);
});

test("hakem-kot: opponents sweep 7-0 for 3 points, hakem passes", () => {
  const state = crafted({
    hands: [["10h"], ["14h"], ["9h"], ["3h"]],
    trump: "s",
    turn: 0,
    hakem: 0,
    tricksWon: [0, 6],
  });
  applyHokmPlay(state, 0, "10h");
  applyHokmPlay(state, 1, "14h");
  applyHokmPlay(state, 2, "9h");
  applyHokmPlay(state, 3, "3h");
  assert.deepEqual(state.scores, [0, 3]);
  assert.equal(state.lastHand.kot, true);
  assert.equal(state.lastHand.hakemKot, true);
  assert.equal(state.hakem, 1, "hakem passes to next seat / other team");
});

test("hakem passes on a plain hand loss too", () => {
  const state = crafted({
    hands: [["10h"], ["14h"], ["9h"], ["3h"]],
    trump: "s",
    turn: 0,
    hakem: 0,
    tricksWon: [2, 6],
  });
  applyHokmPlay(state, 0, "10h");
  applyHokmPlay(state, 1, "14h");
  applyHokmPlay(state, 2, "9h");
  applyHokmPlay(state, 3, "3h");
  assert.deepEqual(state.scores, [0, 1]);
  assert.equal(state.hakem, 1);
});

test("match ends at 7 points", () => {
  const state = crafted({
    hands: [["14h"], ["5h"], ["9h"], ["3h"]],
    trump: "s",
    turn: 0,
    hakem: 0,
    tricksWon: [6, 3],
    scores: [6, 4],
  });
  applyHokmPlay(state, 0, "14h");
  applyHokmPlay(state, 1, "5h");
  applyHokmPlay(state, 2, "9h");
  applyHokmPlay(state, 3, "3h");
  assert.equal(state.phase, "matchEnd");
  assert.equal(state.winnerTeam, 0);
  assert.deepEqual(state.scores, [7, 4]);
});

test("projection hides other hands and deck, incl. spectator", () => {
  const state = playingMatch(1234);
  for (let seat = 0; seat < 4; seat++) {
    const view = hokmProjection(state, seat);
    assert.deepEqual(view.myHand, state.hands[seat]);
    assert.equal(view.deck, undefined);
    assert.equal(view.hands, undefined);
    const others = state.hands
      .filter((_, s) => s !== seat)
      .flat();
    for (const card of others) assert.ok(!view.myHand.includes(card));
    assert.deepEqual(view.handCounts, [13, 13, 13, 13]);
  }
  const spec = hokmProjection(state, -1);
  assert.equal(spec.mySeat, -1);
  assert.deepEqual(spec.myHand, []);
});

test("bot trump and card choices are legal", () => {
  for (let seed = 1; seed <= 50; seed++) {
    const state = createHokmMatch();
    const rng = mulberry32(seed * 31);
    startHokmHand(state, rng);
    const suit = chooseHokmBotTrump(state, state.hakem);
    assert.ok(["s", "h", "d", "c"].includes(suit));
    assert.equal(chooseHokmTrump(state, state.hakem, suit).ok, true);
    let guard = 0;
    while (state.phase === "playing" && guard++ < 100) {
      const card = chooseHokmBotCard(state, state.turn, rng);
      assert.ok(legalHokmCards(state, state.turn).includes(card));
      assert.equal(applyHokmPlay(state, state.turn, card).ok, true);
    }
    assert.ok(["handEnd", "matchEnd"].includes(state.phase));
  }
});

test("bot full-hand simulation ends at 7 tricks", () => {
  const state = playingMatch(2027);
  const rng = mulberry32(5);
  let plays = 0;
  while (state.phase === "playing" && plays++ < 60) {
    const card = chooseHokmBotCard(state, state.turn, rng);
    assert.equal(applyHokmPlay(state, state.turn, card).ok, true);
  }
  assert.ok(Math.max(...state.tricksWon) === 7);
  assert.ok(Math.min(...state.tricksWon) <= 6);
  assert.equal(plays, (state.tricksWon[0] + state.tricksWon[1]) * 4);
});

test("bot full-match simulation terminates at 7+ points", () => {
  const state = createHokmMatch();
  const rng = mulberry32(777);
  let hands = 0;
  while (state.phase !== "matchEnd" && hands++ < 100) {
    startHokmHand(state, rng);
    const suit = chooseHokmBotTrump(state, state.hakem);
    assert.equal(chooseHokmTrump(state, state.hakem, suit).ok, true);
    let guard = 0;
    while (state.phase === "playing" && guard++ < 60) {
      const card = chooseHokmBotCard(state, state.turn, rng);
      assert.equal(applyHokmPlay(state, state.turn, card).ok, true);
    }
  }
  assert.equal(state.phase, "matchEnd");
  assert.ok(state.scores[state.winnerTeam] >= HOKM_TARGET);
  assert.ok(hands >= 3 && hands <= 13, `hands=${hands}`);
});

console.log(`PASS hokm: ${passed} tests`);
