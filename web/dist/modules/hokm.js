// Nestwork Hokm (حکم): pure rules engine. No DOM access, so
// tools/hokm-test.mjs can simulate whole matches in Node and the
// authoritative server can reuse the exact same logic.
//
// Four players in two teams: seats 0 & 2 against seats 1 & 3, partners
// opposite. Seats are numbered around the table in play order:
// anticlockwise (to the right), so the turn passes seat -> seat+1 mod 4.
// Card ids are rank (2..14) + suit (s/h/d/c): "14s" ace of spades,
// "13h" king of hearts, "12d" queen of diamonds, "11c" jack of clubs,
// "10s" ten of spades, "2c" two of clubs. Ace is high. The first team
// to 7 tricks wins the hand; the first team to 7 points wins the match.

export const HOKM_TARGET = 7;
export const HOKM_SUITS = ["s", "h", "d", "c"];

export const cardRank = (id) => parseInt(String(id), 10);
export const cardSuit = (id) => String(id).slice(-1);
export const teamOfSeat = (seat) => ((seat % 2) + 2) % 2;

export const HOKM_RULES_FA = [
  "حکم چهارنفرهٔ تیمی است؛ بازیکنان روبه‌روی هم یک تیم‌اند و مسابقه تا ۷ امتیاز ادامه دارد.",
  "حاکم اول با پخش روباز کارت‌ها مشخص می‌شود: اولین نفری که آس بگیرد حاکم است.",
  "اول فقط به حاکم ۵ کارت داده می‌شود و حاکم با دیدن همان ۵ کارت خال حکم را انتخاب می‌کند؛ بعد کارت‌ها کامل می‌شود تا هر بازیکن ۱۳ کارت داشته باشد.",
  "دست اول را حاکم شروع می‌کند و بازی پادساعتگرد ادامه دارد؛ هر بازیکن اگر کارت خال شروع‌شده را داشته باشد باید همان خال را بازی کند.",
  "برندهٔ هر دور بالاترین کارت حکم است و اگر حکمی بازی نشده باشد بالاترین کارت خال شروع‌شده برنده است؛ برندهٔ دور، دور بعد را شروع می‌کند.",
  "تیمی که زودتر به ۷ دور برسد دست را می‌برد و باقی کارت‌ها بازی نمی‌شوند؛ برد معمولی ۱ امتیاز دارد.",
  "اگر تیم حاکم هر ۷ دور اول را بگیرد «کوت» است و ۲ امتیاز دارد؛ اگر تیم مقابل هر ۷ دور اول را بگیرد «حاکم‌کوت» است و ۳ امتیاز دارد.",
  "اگر تیم حاکم دست را ببرد همان حاکم می‌ماند؛ اگر ببازد حاکم به بازیکن بعدی می‌رسد.",
];

export function createHokmDeck() {
  const deck = [];
  for (const suit of HOKM_SUITS)
    for (let rank = 2; rank <= 14; rank++) deck.push(`${rank}${suit}`);
  return deck;
}

function shuffle(deck, rng) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.min(i, Math.floor(rng() * (i + 1)));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  return deck;
}

const SUIT_ORDER = { s: 0, h: 1, d: 2, c: 3 };
function sortHand(hand) {
  hand.sort(
    (a, b) =>
      SUIT_ORDER[cardSuit(a)] - SUIT_ORDER[cardSuit(b)] ||
      cardRank(b) - cardRank(a),
  );
  return hand;
}

export function createHokmMatch(opts = {}) {
  return {
    phase: "lobby", // lobby | trumpChoice | playing | handEnd | matchEnd
    scores: Array.isArray(opts.scores) ? [...opts.scores] : [0, 0],
    handNumber: 0,
    hakem: -1,
    dealer: -1,
    trump: null, // "s" | "h" | "d" | "c"
    turn: -1,
    leader: -1,
    deck: [],
    hands: [[], [], [], []],
    trick: [], // [{seat, card}] in play order
    tricksWon: [0, 0], // per team
    lastTrick: null, // {plays:[{seat,card}], winnerSeat}
    lastHand: null, // {winnerTeam, points, kot, hakemKot, tricksWon, hakem, trump}
    winnerTeam: -1,
    hakemDraw: [], // [{seat, card}] face-up ace draw of the first hand
  };
}

// Start a hand. On the first hand the hakem is found by the traditional
// face-up ace draw (cards dealt face up in turn order from seat 0 until
// someone receives an ace; recorded in state.hakemDraw for the UI). On
// later hands state.hakem already holds the hakem set by the previous
// hand's result (hakem stays if their team won, else passes one seat
// forward, to the other team). The dealer is the seat before the hakem
// in turn order (hakem+3 mod 4), i.e. the opposing team deals.
// Only the hakem is dealt 5 cards; the rest of the deal waits for the
// trump choice, so nobody else's cards exist yet to leak.
export function startHokmHand(state, rng = Math.random) {
  if (state.handNumber === 0) {
    const drawDeck = shuffle(createHokmDeck(), rng);
    state.hakemDraw = [];
    for (let i = 0; i < drawDeck.length; i++) {
      const seat = i % 4;
      const card = drawDeck[i];
      state.hakemDraw.push({ seat, card });
      if (cardRank(card) === 14) {
        state.hakem = seat;
        break;
      }
    }
  }
  state.handNumber += 1;
  state.dealer = (state.hakem + 3) % 4;
  state.trump = null;
  state.tricksWon = [0, 0];
  state.trick = [];
  state.lastTrick = null;
  state.lastHand = null;
  state.winnerTeam = -1;
  state.deck = shuffle(createHokmDeck(), rng);
  state.hands = [[], [], [], []];
  state.hands[state.hakem] = sortHand(state.deck.splice(0, 5));
  state.phase = "trumpChoice";
  state.turn = state.hakem;
  state.leader = state.hakem;
  return state;
}

// The hakem names trump after seeing only their first 5 cards. Then the
// deal completes: 5 each for the other players, then 4 and 4 each in
// turn order starting with the hakem, for 13 cards each. The hakem
// leads the first trick.
export function chooseHokmTrump(state, seat, suit) {
  if (state.phase !== "trumpChoice")
    return { ok: false, error: "not trump choice phase" };
  if (seat !== state.hakem) return { ok: false, error: "only hakem chooses trump" };
  if (!HOKM_SUITS.includes(suit)) return { ok: false, error: "invalid suit" };
  state.trump = suit;
  for (let k = 1; k < 4; k++) {
    const s = (state.hakem + k) % 4;
    state.hands[s].push(...state.deck.splice(0, 5));
  }
  for (let packet = 0; packet < 2; packet++) {
    for (let k = 0; k < 4; k++) {
      const s = (state.hakem + k) % 4;
      state.hands[s].push(...state.deck.splice(0, 4));
    }
  }
  state.hands.forEach(sortHand);
  state.phase = "playing";
  state.leader = state.hakem;
  state.turn = state.hakem;
  return { ok: true };
}

// Cards `seat` may legally play now: follow the led suit if able,
// otherwise any card (trumping is optional when void).
export function legalHokmCards(state, seat) {
  if (state.phase !== "playing" || seat !== state.turn) return [];
  const hand = state.hands[seat] || [];
  if (state.trick.length === 0) return [...hand];
  const ledSuit = cardSuit(state.trick[0].card);
  const following = hand.filter((c) => cardSuit(c) === ledSuit);
  return following.length ? following : [...hand];
}

// Seat currently winning a (partial or complete) trick.
export function hokmTrickWinner(trick, trump) {
  if (!trick.length) return -1;
  const ledSuit = cardSuit(trick[0].card);
  let best = trick[0];
  for (const play of trick.slice(1)) {
    const suit = cardSuit(play.card);
    const bestSuit = cardSuit(best.card);
    if (suit === trump && bestSuit !== trump) best = play;
    else if (suit === bestSuit && cardRank(play.card) > cardRank(best.card))
      best = play;
    else if (bestSuit !== trump && suit === ledSuit && bestSuit !== ledSuit)
      best = play;
  }
  return best.seat;
}

export function applyHokmPlay(state, seat, cardId) {
  if (state.phase !== "playing") return { ok: false, error: "not playing phase" };
  if (seat !== state.turn) return { ok: false, error: "not your turn" };
  const hand = state.hands[seat] || [];
  const idx = hand.indexOf(cardId);
  if (idx === -1) return { ok: false, error: "card not in hand" };
  if (!legalHokmCards(state, seat).includes(cardId))
    return { ok: false, error: "must follow suit" };

  hand.splice(idx, 1);
  state.trick.push({ seat, card: cardId });

  if (state.trick.length < 4) {
    state.turn = (seat + 1) % 4;
    return { ok: true };
  }

  const winnerSeat = hokmTrickWinner(state.trick, state.trump);
  const winnerTeam = teamOfSeat(winnerSeat);
  state.tricksWon[winnerTeam] += 1;
  state.lastTrick = { plays: [...state.trick], winnerSeat };
  state.trick = [];
  state.leader = winnerSeat;
  state.turn = winnerSeat;

  if (state.tricksWon[winnerTeam] >= 7) {
    const otherTeam = 1 - winnerTeam;
    const kot = state.tricksWon[otherTeam] === 0;
    const hakemKot = kot && winnerTeam !== teamOfSeat(state.hakem);
    const points = kot ? (hakemKot ? 3 : 2) : 1;
    state.scores[winnerTeam] += points;
    state.lastHand = {
      winnerTeam,
      points,
      kot,
      hakemKot,
      tricksWon: [...state.tricksWon],
      hakem: state.hakem,
      trump: state.trump,
    };
    // Hakem stays while their team wins hands; on a loss the hakem
    // passes one seat forward, to the other team.
    if (winnerTeam !== teamOfSeat(state.hakem))
      state.hakem = (state.hakem + 1) % 4;
    if (state.scores[winnerTeam] >= HOKM_TARGET) {
      state.phase = "matchEnd";
      state.winnerTeam = winnerTeam;
    } else {
      state.phase = "handEnd";
    }
  }
  return { ok: true, trickWinner: winnerSeat };
}

// Bot trump choice from the hakem's first 5 cards: longest suit,
// tie-broken by total rank strength (aces count extra).
export function chooseHokmBotTrump(state, seat) {
  const hand = state.hands[seat] || [];
  let bestSuit = HOKM_SUITS[0];
  let bestScore = -1;
  for (const suit of HOKM_SUITS) {
    const cards = hand.filter((c) => cardSuit(c) === suit);
    const strength = cards.reduce(
      (sum, c) => sum + cardRank(c) + (cardRank(c) === 14 ? 6 : 0),
      0,
    );
    const score = cards.length * 100 + strength;
    if (score > bestScore) {
      bestScore = score;
      bestSuit = suit;
    }
  }
  return bestSuit;
}

// Bot card choice. Legal by construction (drawn from legalHokmCards).
export function chooseHokmBotCard(state, seat, rng = Math.random) {
  const legal = legalHokmCards(state, seat);
  if (!legal.length) return null;
  const byRankAsc = [...legal].sort((a, b) => cardRank(a) - cardRank(b));
  const lowest = byRankAsc[0];

  if (state.trick.length === 0) {
    // Lead: cash a non-trump ace/king if held, else lead low.
    const strong = legal
      .filter((c) => cardSuit(c) !== state.trump && cardRank(c) >= 13)
      .sort((a, b) => cardRank(b) - cardRank(a));
    if (strong.length) return strong[0];
    const nonTrump = byRankAsc.filter((c) => cardSuit(c) !== state.trump);
    return nonTrump.length ? nonTrump[0] : lowest;
  }

  const partnerSeat = (seat + 2) % 4;
  const currentWinner = hokmTrickWinner(state.trick, state.trump);
  if (currentWinner === partnerSeat) {
    // Partner is winning: shed the lowest card, keep trumps.
    const nonTrump = byRankAsc.filter((c) => cardSuit(c) !== state.trump);
    return nonTrump.length ? nonTrump[0] : lowest;
  }

  const ledSuit = cardSuit(state.trick[0].card);
  const following = legal.filter((c) => cardSuit(c) === ledSuit);
  if (following.length) {
    // Win as cheaply as possible, else play low.
    const winning = following
      .filter(
        (c) =>
          hokmTrickWinner([...state.trick, { seat, card: c }], state.trump) ===
          seat,
      )
      .sort((a, b) => cardRank(a) - cardRank(b));
    if (winning.length) return winning[0];
    return [...following].sort((a, b) => cardRank(a) - cardRank(b))[0];
  }

  // Void in the led suit: trump in low only if the trick is worth it
  // (an opponent's queen/king/ace is on it), else discard low.
  const opponentHigh = state.trick.some(
    (p) => teamOfSeat(p.seat) !== teamOfSeat(seat) && cardRank(p.card) >= 12,
  );
  const trumps = byRankAsc.filter((c) => cardSuit(c) === state.trump);
  if (opponentHigh && trumps.length) return trumps[0];
  const nonTrump = byRankAsc.filter((c) => cardSuit(c) !== state.trump);
  return nonTrump.length ? nonTrump[0] : lowest;
}

// Public view for one recipient: only their own hand, never the deck
// or other hands. Spectators pass mySeat = -1. During trumpChoice only
// the hakem sees their 5 cards.
export function hokmProjection(state, mySeat) {
  const seated = Number.isInteger(mySeat) && mySeat >= 0 && mySeat < 4;
  let myHand = [];
  if (seated) {
    if (state.phase !== "trumpChoice" || mySeat === state.hakem)
      myHand = [...state.hands[mySeat]];
  }
  return {
    phase: state.phase,
    scores: [...state.scores],
    handNumber: state.handNumber,
    hakem: state.hakem,
    dealer: state.dealer,
    trump: state.trump,
    turn: state.turn,
    leader: state.leader,
    handCounts: state.hands.map((h) => h.length),
    trick: state.trick.map((p) => ({ ...p })),
    tricksWon: [...state.tricksWon],
    lastTrick: state.lastTrick
      ? {
          plays: state.lastTrick.plays.map((p) => ({ ...p })),
          winnerSeat: state.lastTrick.winnerSeat,
        }
      : null,
    lastHand: state.lastHand
      ? { ...state.lastHand, tricksWon: [...state.lastHand.tricksWon] }
      : null,
    winnerTeam: state.winnerTeam,
    mySeat: seated ? mySeat : -1,
    myHand,
    hakemDraw: state.hakemDraw.map((d) => ({ ...d })),
  };
}
