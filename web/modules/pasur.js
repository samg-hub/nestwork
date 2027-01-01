// Nestwork Pasur (پاسور): pure rules engine. No DOM access, so
// tools/pasur-test.mjs can simulate whole matches in Node and the
// authoritative server can reuse the exact same logic.
//
// Four players in two teams: seats 0 & 2 against seats 1 & 3.
// Card ids are rank (1..13) + suit (c/d/h/s): "1c" ace of clubs,
// "10d" ten of diamonds, "11s" jack, "12h" queen, "13d" king.
// Ace counts as 1. Match target is 62 points.

export const PASUR_TARGET = 62;
export const PASUR_SUR_POINTS = 5;
export const PASUR_SUITS = ["c", "d", "h", "s"];

export const cardRank = (id) => parseInt(String(id), 10);
export const cardSuit = (id) => String(id).slice(-1);
export const teamOfSeat = (seat) => ((seat % 2) + 2) % 2;

export const PASUR_RULES_FA = [
  "پاسور چهارنفرهٔ تیمی است؛ بازیکنان روبه‌روی هم یک تیم‌اند و مسابقه تا ۶۲ امتیاز ادامه دارد.",
  "به هر بازیکن ۴ کارت و روی زمین هم ۴ کارت داده می‌شود؛ بعد از تمام‌شدن کارت‌های دست، دوباره ۴ کارت پخش می‌شود تا دسته تمام شود.",
  "آس ۱ حساب می‌شود. کارت عددی، کارت یا ترکیب کارت‌های عددی زمین را می‌گیرد که جمعشان با کارت بازی‌شده ۱۱ شود.",
  "سرباز همهٔ کارت‌های عددی و سربازهای زمین را می‌گیرد، ولی بی‌بی و شاه را نمی‌گیرد؛ اگر زمین خالی باشد یا فقط بی‌بی و شاه داشته باشد، سرباز روی زمین می‌ماند.",
  "بی‌بی همهٔ بی‌بی‌های زمین و شاه همهٔ شاه‌های زمین را می‌گیرد.",
  "اگر کارت بازی‌شده بتواند بگیرد، گرفتن اجباری است و انتخاب ترکیب با بازیکن است.",
  "سور یعنی خالی‌کردن کامل زمین با کارتی غیر از سرباز و ۵ امتیاز دارد؛ در پخش آخر دست سور نیست، تیمی که پیش از دست ۵۰ امتیاز یا بیشتر دارد سور نمی‌گیرد و سور حریف را هم خنثی نمی‌کند و سور هر تیم یک سور تیم مقابل را خنثی می‌کند.",
  "کارت‌های باقی‌ماندهٔ زمین در پایان دست به تیمی می‌رسد که آخرین گرفتن را انجام داده است.",
  "امتیازها: اکثریت کارت‌های گشنیز (۷ کارت یا بیشتر) ۷ امتیاز، ۲ گشنیز ۲ امتیاز، ۱۰ خشت ۳ امتیاز، هر سرباز ۱ امتیاز، هر آس ۱ امتیاز و هر سور خالص ۵ امتیاز.",
];

export function createPasurDeck() {
  const deck = [];
  for (const suit of PASUR_SUITS)
    for (let rank = 1; rank <= 13; rank++) deck.push(`${rank}${suit}`);
  return deck;
}

function shuffle(deck, rng) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

export function createPasurMatch(opts = {}) {
  return {
    phase: "lobby", // lobby | playing | handEnd | matchEnd
    scores: Array.isArray(opts.scores) ? [...opts.scores] : [0, 0],
    handNumber: 0,
    dealer: Number.isInteger(opts.dealer) ? ((opts.dealer % 4) + 4) % 4 : 0,
    turn: 0,
    dealIndex: 0, // 0, 1, 2 = first/second/final deal of the hand
    deck: [],
    hands: [[], [], [], []],
    floor: [],
    captured: [[], []], // per team
    surNet: [0, 0],
    scoresBeforeHand: [0, 0],
    lastCaptureTeam: -1,
    lastPlay: null, // {seat, team, card, captured:[ids], sur}
    lastHandScore: null, // [team0, team1] points of the finished hand
    winnerTeam: -1,
  };
}

// Deal a new hand. The dealer set on the match deals the first hand;
// every later hand rotates the dealer one seat forward.
export function startPasurHand(state, rng = Math.random) {
  if (state.handNumber > 0) state.dealer = (state.dealer + 1) % 4;
  state.handNumber += 1;
  state.scoresBeforeHand = [...state.scores];
  state.surNet = [0, 0];
  state.captured = [[], []];
  state.lastCaptureTeam = -1;
  state.lastPlay = null;
  state.lastHandScore = null;
  state.winnerTeam = -1;
  state.dealIndex = 0;
  state.deck = shuffle(createPasurDeck(), rng);
  // Four face-up on the floor; a Jack there is buried at the bottom of
  // the deck and replaced until the initial floor has no Jack.
  state.floor = [];
  for (let i = 0; i < 4; i++) state.floor.push(state.deck.pop());
  for (;;) {
    const jackAt = state.floor.findIndex((id) => cardRank(id) === 11);
    if (jackAt < 0) break;
    const [jack] = state.floor.splice(jackAt, 1);
    state.deck.unshift(jack); // bottom of the deck (draws pop the top)
    state.floor.push(state.deck.pop());
  }
  state.hands = [[], [], [], []];
  for (let seat = 0; seat < 4; seat++)
    for (let i = 0; i < 4; i++) state.hands[seat].push(state.deck.pop());
  state.turn = (state.dealer + 1) % 4;
  state.phase = "playing";
  return state;
}

// All capture sets `cardId` may legally take from the floor right now.
// Each set is an array of floor card ids. [] means no capture possible.
export function legalPasurCaptures(state, seat, cardId) {
  const rank = cardRank(cardId);
  if (!Number.isInteger(rank) || rank < 1 || rank > 13) return [];
  const floor = state.floor || [];
  if (rank === 11) {
    // Jack sweeps every numeric card and every Jack; Q/K stay.
    const set = floor.filter((id) => cardRank(id) <= 11);
    return set.length ? [set] : [];
  }
  if (rank === 12 || rank === 13) {
    const set = floor.filter((id) => cardRank(id) === rank);
    return set.length ? [set] : [];
  }
  const need = 11 - rank;
  const numeric = floor.filter((id) => cardRank(id) <= 10);
  const out = [];
  const walk = (start, sum, picked) => {
    if (sum === need) {
      if (picked.length) out.push([...picked]);
      return;
    }
    if (sum > need) return;
    for (let i = start; i < numeric.length; i++) {
      picked.push(numeric[i]);
      walk(i + 1, sum + cardRank(numeric[i]), picked);
      picked.pop();
    }
  };
  walk(0, 0, []);
  return out;
}

export function scorePasurHandBreakdown(captured, surNet) {
  const parts = [0, 1].map((team) => {
    const cards = captured[team] || [];
    const clubs = cards.filter((id) => cardSuit(id) === "c").length;
    return {
      clubs,
      clubsPoints: clubs >= 7 ? 7 : 0,
      twoClubs: cards.includes("2c") ? 2 : 0,
      tenDiamonds: cards.includes("10d") ? 3 : 0,
      jacks: cards.filter((id) => cardRank(id) === 11).length,
      aces: cards.filter((id) => cardRank(id) === 1).length,
      surs: (surNet[team] || 0) * PASUR_SUR_POINTS,
    };
  });
  const totals = parts.map(
    (p) => p.clubsPoints + p.twoClubs + p.tenDiamonds + p.jacks + p.aces + p.surs,
  );
  return { totals, parts };
}

export function scorePasurHand(captured, surNet) {
  return scorePasurHandBreakdown(captured, surNet).totals;
}

const sameSet = (a, b) =>
  a.length === b.length && a.every((id) => b.includes(id));

function endHand(state) {
  if (state.floor.length) {
    const team =
      state.lastCaptureTeam >= 0
        ? state.lastCaptureTeam
        : teamOfSeat(state.dealer);
    state.captured[team].push(...state.floor);
    state.floor = [];
  }
  const points = scorePasurHand(state.captured, state.surNet);
  state.lastHandScore = points;
  state.scores = [state.scores[0] + points[0], state.scores[1] + points[1]];
  const [a, b] = state.scores;
  if (Math.max(a, b) >= PASUR_TARGET && a !== b) {
    state.phase = "matchEnd";
    state.winnerTeam = a > b ? 0 : 1;
  } else {
    state.phase = "handEnd";
    state.winnerTeam = -1;
  }
}

// Play one card. On any illegality nothing is mutated.
export function applyPasurPlay(state, seat, cardId, captureIds = []) {
  const fail = (error) => ({ ok: false, error });
  if (state.phase !== "playing") return fail("not-playing");
  if (!Number.isInteger(seat) || seat < 0 || seat > 3) return fail("bad-seat");
  if (seat !== state.turn) return fail("not-your-turn");
  const hand = state.hands[seat];
  const at = hand.indexOf(cardId);
  if (at < 0) return fail("card-not-in-hand");
  if (!Array.isArray(captureIds)) return fail("bad-capture");
  if (new Set(captureIds).size !== captureIds.length)
    return fail("bad-capture");

  const legal = legalPasurCaptures(state, seat, cardId);
  let captured = [];
  if (legal.length) {
    if (!captureIds.length) return fail("capture-required");
    const match = legal.find((set) => sameSet(set, captureIds));
    if (!match) return fail("illegal-capture");
    captured = [...match];
  } else if (captureIds.length) {
    return fail("illegal-capture");
  }

  const team = teamOfSeat(seat);
  const rank = cardRank(cardId);
  hand.splice(at, 1);

  let sur = false;
  if (captured.length) {
    const clearsFloor = captured.length === state.floor.length;
    state.floor = state.floor.filter((id) => !captured.includes(id));
    state.captured[team].push(cardId, ...captured);
    state.lastCaptureTeam = team;
    if (
      clearsFloor &&
      rank !== 11 &&
      state.dealIndex < 2 &&
      state.scoresBeforeHand[team] < 50
    ) {
      sur = true;
      const other = 1 - team;
      if (state.surNet[other] > 0) state.surNet[other] -= 1;
      else state.surNet[team] += 1;
    }
  } else {
    state.floor.push(cardId);
  }
  state.lastPlay = { seat, team, card: cardId, captured: [...captured], sur };

  state.turn = (seat + 1) % 4;
  if (state.hands.every((h) => h.length === 0)) {
    if (state.deck.length >= 16) {
      state.dealIndex += 1;
      for (let s = 0; s < 4; s++)
        for (let i = 0; i < 4; i++) state.hands[s].push(state.deck.pop());
    } else {
      endHand(state);
    }
  }
  return { ok: true, captured, sur };
}

function captureValue(state, seat, cardId, captured) {
  const team = teamOfSeat(seat);
  let value = captured.length * 2;
  for (const id of [cardId, ...captured]) {
    if (id === "2c") value += 20;
    else if (id === "10d") value += 30;
    else if (cardRank(id) === 1 || cardRank(id) === 11) value += 10;
    if (cardSuit(id) === "c") value += 3;
  }
  const clears = captured.length === state.floor.length && captured.length > 0;
  if (clears && cardRank(cardId) !== 11) {
    value +=
      state.dealIndex < 2 && state.scoresBeforeHand[team] < 50 ? 50 : 12;
  }
  return value;
}

function discardPenalty(state, cardId) {
  let penalty = 0;
  if (cardId === "2c") penalty += 16;
  else if (cardId === "10d") penalty += 24;
  else if (cardRank(cardId) === 1 || cardRank(cardId) === 11) penalty += 8;
  if (cardSuit(cardId) === "c") penalty += 2;
  // Leaving a floor an opponent can clear in one card invites a sur:
  // a lone numeric card, or numeric cards summing to 10 or less with
  // no face card among them, is exactly that.
  const floorAfter = [...state.floor, cardId];
  const numericSum = floorAfter
    .filter((id) => cardRank(id) <= 10)
    .reduce((sum, id) => sum + cardRank(id), 0);
  const hasFace = floorAfter.some((id) => cardRank(id) >= 11);
  if (!hasFace && numericSum <= 10 && state.dealIndex < 2) penalty += 18;
  return penalty;
}

export function choosePasurBotMove(state, seat, rng = Math.random) {
  const hand = state.hands[seat] || [];
  let best = null;
  for (const card of hand) {
    const legal = legalPasurCaptures(state, seat, card);
    const options = legal.length
      ? legal.map((capture) => ({
          card,
          capture,
          value: captureValue(state, seat, card, capture),
        }))
      : [{ card, capture: [], value: -discardPenalty(state, card) }];
    for (const option of options) {
      const jitter = rng() * 0.5;
      if (!best || option.value + jitter > best.value + best.jitter)
        best = { ...option, jitter };
    }
  }
  if (!best) return null;
  return { card: best.card, capture: [...best.capture] };
}

// Public view for one recipient: only their own hand, never the deck
// order or anyone else's cards.
export function pasurProjection(state, mySeat) {
  return {
    phase: state.phase,
    scores: [...state.scores],
    handNumber: state.handNumber,
    dealer: state.dealer,
    turn: state.turn,
    dealIndex: state.dealIndex,
    deckCount: state.deck.length,
    floor: [...state.floor],
    handCounts: state.hands.map((h) => h.length),
    capturedCounts: state.captured.map((c) => c.length),
    surNet: [...state.surNet],
    lastCaptureTeam: state.lastCaptureTeam,
    lastPlay: state.lastPlay
      ? { ...state.lastPlay, captured: [...state.lastPlay.captured] }
      : null,
    lastHandScore: state.lastHandScore ? [...state.lastHandScore] : null,
    winnerTeam: state.winnerTeam,
    mySeat,
    myHand:
      Number.isInteger(mySeat) && mySeat >= 0 && mySeat <= 3
        ? [...state.hands[mySeat]]
        : [],
  };
}
