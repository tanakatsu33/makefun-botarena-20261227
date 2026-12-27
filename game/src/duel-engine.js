// The duel engine: the sealed-bid delivery-order rules, and nothing else. It turns (bot 1, bot 2,
// seed) into a duel log, a plain JSON object every screen of BotArena reads. The same seed and the
// same two bots always give exactly the same log.

import { createSeededRandom, randomIntInclusive, fnv1aHash32, toHex8, canonicalJson } from './random-and-hash.js';

/** The rules of the first discipline, recorded in every duel log. */
export const DUEL_RULES = Object.freeze({
  ordersPerPlaying: 30,
  playings: 2,
  startCapacity: 24,
  costPerUnit: 3,
  sizeRange: Object.freeze([1, 5]),
  ceilingRange: Object.freeze([8, 28]),
  tiePrioritySeat: 'A',
});

export const DUEL_LOG_FORMAT = 'botarena/duel-log/v1';
const SEATS = ['A', 'B'];

/** The 30 orders of a seed: sizes 1..5 and ceilings 8..28, drawn from mulberry32(seed). */
export function generateOrders(seed) {
  const nextRandom = createSeededRandom(seed);
  const orders = [];
  for (let i = 0; i < DUEL_RULES.ordersPerPlaying; i++) {
    const size = randomIntInclusive(nextRandom, ...DUEL_RULES.sizeRange);
    const ceiling = randomIntInclusive(nextRandom, ...DUEL_RULES.ceilingRange);
    orders.push({ orderNumber: i + 1, size, ceiling });
  }
  return orders;
}

/** Index (0 or 1) of the duel's bot sitting in `seat` during `playing`: seats swap in playing 2. */
export function botIndexInSeat(playing, seat) {
  const firstPlaying = seat === 'A' ? 0 : 1;
  return playing === 1 ? firstPlaying : 1 - firstPlaying;
}

/** The seat bot `botIndex` (0 or 1) holds during `playing`. */
export function seatOfBot(playing, botIndex) {
  return botIndexInSeat(playing, 'A') === botIndex ? 'A' : 'B';
}

/** Index (0 or 1) of the bot that took a step's order, or null when nobody did. */
export function winningBotIndex(step) {
  return step.winnerSeat === null ? null : botIndexInSeat(step.playing, step.winnerSeat);
}

/** A step's number in the whole duel, 1..60: playing 1's orders first, then playing 2's. */
export function stepNumberOf(playing, orderNumber) {
  return (playing - 1) * DUEL_RULES.ordersPerPlaying + orderNumber;
}

/**
 * Checks one answer from a bot against the rules. Returns { bid, status, reason } with status
 * 'valid', 'invalid' or 'pass'. A valid bid is a whole number above cost, not above the
 * ceiling, by a bot whose capacity left covers the order size.
 */
export function validateBid(answer, order, capacity) {
  const cost = order.size * DUEL_RULES.costPerUnit;
  if (answer === null || answer === undefined) return { bid: null, status: 'pass', reason: 'pass' };
  if (typeof answer !== 'number' || !Number.isInteger(answer)) {
    return { bid: null, status: 'invalid', reason: 'not-integer' };
  }
  if (answer <= cost) return { bid: answer, status: 'invalid', reason: 'not-above-cost' };
  if (answer > order.ceiling) return { bid: answer, status: 'invalid', reason: 'above-ceiling' };
  if (capacity < order.size) return { bid: answer, status: 'invalid', reason: 'no-capacity' };
  return { bid: answer, status: 'valid', reason: 'valid' };
}

/** The seat that takes the order from two checked bids: lowest valid bid, seat A on a tie. */
export function pickWinningSeat(checkedBids) {
  const a = checkedBids.A;
  const b = checkedBids.B;
  const aValid = a.status === 'valid';
  const bValid = b.status === 'valid';
  if (!aValid && !bValid) return { winnerSeat: null, tieBreak: false };
  if (aValid && !bValid) return { winnerSeat: 'A', tieBreak: false };
  if (!aValid && bValid) return { winnerSeat: 'B', tieBreak: false };
  if (a.bid === b.bid) return { winnerSeat: DUEL_RULES.tiePrioritySeat, tieBreak: true };
  return { winnerSeat: a.bid < b.bid ? 'A' : 'B', tieBreak: false };
}

/** The frozen view a bot sees on one order: its own state, never the other bot's bid. */
export function buildBotView({ seed, playing, seat, order, capacity, score, history }) {
  return Object.freeze({
    seed,
    playing,
    seat,
    orderNumber: order.orderNumber,
    ordersLeft: DUEL_RULES.ordersPerPlaying - order.orderNumber + 1,
    size: order.size,
    ceiling: order.ceiling,
    costPerUnit: DUEL_RULES.costPerUnit,
    cost: order.size * DUEL_RULES.costPerUnit,
    capacity,
    startCapacity: DUEL_RULES.startCapacity,
    score,
    history: Object.freeze(history.map((entry) => Object.freeze({ ...entry }))),
  });
}

/** Asks a bot for its bid; a bot that throws is recorded as an invalid answer, never a crash. */
function askBot(bot, view) {
  try {
    return bot.bid(view);
  } catch {
    return Number.NaN;
  }
}

/** Plays one order sequence once (one playing) and returns its steps and final seat scores. */
export function playOneSequence(bots, seed, orders, playing) {
  const capacity = { A: DUEL_RULES.startCapacity, B: DUEL_RULES.startCapacity };
  const score = { A: 0, B: 0 };
  const history = [];
  const steps = [];
  for (const order of orders) {
    const capacityBefore = { ...capacity };
    const bids = {};
    for (const seat of SEATS) {
      const bot = bots[botIndexInSeat(playing, seat)];
      const view = buildBotView({ seed, playing, seat, order, capacity: capacity[seat], score: score[seat], history });
      bids[seat] = validateBid(askBot(bot, view), order, capacity[seat]);
    }
    const { winnerSeat, tieBreak } = pickWinningSeat(bids);
    const cost = order.size * DUEL_RULES.costPerUnit;
    const price = winnerSeat ? bids[winnerSeat].bid : null;
    const profit = winnerSeat ? price - cost : 0;
    if (winnerSeat) {
      capacity[winnerSeat] -= order.size;
      score[winnerSeat] += profit;
    }
    history.push({ orderNumber: order.orderNumber, size: order.size, ceiling: order.ceiling, winnerSeat, price });
    steps.push({
      playing, orderNumber: order.orderNumber, size: order.size, ceiling: order.ceiling, cost,
      bids, winnerSeat, tieBreak, price, profit,
      capacityBefore, capacityAfter: { ...capacity }, scoreAfter: { ...score },
    });
  }
  return { playing, seats: { A: botIndexInSeat(playing, 'A'), B: botIndexInSeat(playing, 'B') }, steps, finalScore: { ...score } };
}

/**
 * Runs a full duel: the seed's 30 orders played twice, seats swapped in playing 2, each bot
 * starting each playing with 24 units. Returns the duel log with its short hash.
 */
export function runDuel(botOne, botTwo, seed) {
  const bots = [botOne, botTwo];
  const orders = generateOrders(seed);
  const playings = [];
  for (let playing = 1; playing <= DUEL_RULES.playings; playing++) {
    playings.push(playOneSequence(bots, seed, orders, playing));
  }
  const totals = [0, 1].map((botIndex) =>
    playings.reduce((sum, p) => sum + p.finalScore[seatOfBot(p.playing, botIndex)], 0));
  const winnerIndex = totals[0] === totals[1] ? null : totals[0] > totals[1] ? 0 : 1;
  const log = {
    format: DUEL_LOG_FORMAT,
    seed,
    rules: DUEL_RULES,
    bots: bots.map((bot) => ({ id: bot.id, name: bot.name })),
    orders: orders.map(({ size, ceiling }) => ({ size, ceiling })),
    playings,
    result: { totals, winnerIndex, draw: winnerIndex === null },
  };
  return { ...log, logHash: hashDuelLog(log) };
}

/** The duel log's short hash: FNV-1a 32 over its canonical JSON, the logHash field left out. */
export function hashDuelLog(log) {
  const { logHash, ...content } = log;
  return toHex8(fnv1aHash32(canonicalJson(content)));
}

/** All 60 steps of a log in play order (playing 1 then playing 2). */
export function flattenDuelSteps(log) {
  return log.playings.flatMap((p) => p.steps);
}

/** Per-bot standing after `stepCount` steps: total score, capacity in the current playing, orders won. */
export function standingsAfterSteps(log, stepCount) {
  const steps = flattenDuelSteps(log).slice(0, stepCount);
  const standings = [0, 1].map(() => ({ total: 0, capacity: DUEL_RULES.startCapacity, ordersWon: 0, unitsUsed: 0 }));
  let currentPlaying = 1;
  for (const step of steps) {
    if (step.playing !== currentPlaying) {
      currentPlaying = step.playing;
      for (const s of standings) s.capacity = DUEL_RULES.startCapacity;
    }
    for (const botIndex of [0, 1]) {
      standings[botIndex].capacity = step.capacityAfter[seatOfBot(step.playing, botIndex)];
      if (winningBotIndex(step) === botIndex) {
        standings[botIndex].total += step.profit;
        standings[botIndex].ordersWon += 1;
        standings[botIndex].unitsUsed += step.size;
      }
    }
  }
  return standings;
}
