// The built-in bots. A bot is a plain function `bid(view)` that receives the visible state of one
// order and returns a whole-number bid, or null to pass. It must be deterministic: the same view
// always gives the same answer (no Math.random, no clock). The view is frozen; see describeBotView.
//
// view = {
//   seed, playing (1|2), seat ('A'|'B'), orderNumber (1..30), ordersLeft (this order included),
//   size (1..5), ceiling (8..28), costPerUnit (3), cost (= 3 * size),
//   capacity (your units left), startCapacity (24), score (your points this playing),
//   history: [{ orderNumber, size, ceiling, winnerSeat ('A'|'B'|null), price (winning bid|null) }]
// }

import { fnv1aHash32 } from './random-and-hash.js';

/** Units a bot expects a future order to need, on average (sizes are uniform in 1..5). */
const MEAN_ORDER_SIZE = 3;

/** True when the bot cannot place any valid bid on this order: no capacity or no room above cost. */
function cannotBid(view) {
  return view.capacity < view.size || view.ceiling <= view.cost;
}

/** Sprint: bids one point above cost on everything it can carry, to win volume. */
export function sprintBid(view) {
  if (cannotBid(view)) return null;
  return view.cost + 1;
}

/** Marge: only takes orders with a margin of 4 or more, and bids one below the ceiling. */
export function margeBid(view) {
  if (cannotBid(view)) return null;
  const margin = view.ceiling - view.cost;
  if (margin < 4) return null;
  return view.ceiling - 1;
}

/** How scarce capacity is: units the remaining orders are expected to need, per unit left. */
export function capacityPressure(view) {
  return (view.ordersLeft * MEAN_ORDER_SIZE) / Math.max(1, view.capacity);
}

/** Taktik v1: asks for a larger share of the margin the scarcer its capacity is. */
export function taktikV1Bid(view) {
  if (cannotBid(view)) return null;
  const margin = view.ceiling - view.cost;
  const pressure = capacityPressure(view);
  const share = pressure >= 2 ? 0.75 : pressure >= 1.2 ? 0.5 : 0.2;
  return view.cost + Math.max(1, Math.round(margin * share));
}

/**
 * Taktik v2: as v1, plus two changes. While capacity is scarce it skips orders worth under
 * 2 points per unit (saving room for better ones), and once its capacity exceeds what the
 * remaining orders can use it bids near cost to fill it.
 */
export function taktikV2Bid(view) {
  if (cannotBid(view)) return null;
  const margin = view.ceiling - view.cost;
  const pressure = capacityPressure(view);
  if (pressure <= 1) return view.cost + Math.max(1, Math.round(margin * 0.15));
  if (pressure >= 1.2 && margin / view.size < 2) return null;
  const share = pressure >= 2 ? 0.7 : 0.5;
  return view.cost + Math.max(1, Math.round(margin * share));
}

/** A number in [0, 1) fixed by the seed, the playing, the order and a salt: Zufall-fix's dice. */
export function seededDice(view, salt) {
  return fnv1aHash32(`${view.seed}:${view.playing}:${view.orderNumber}:${salt}`) / 4294967296;
}

/** Zufall-fix: passes 15% of the time, otherwise bids a seeded random point in (cost, ceiling]. */
export function zufallFixBid(view) {
  if (cannotBid(view)) return null;
  if (seededDice(view, 'pass') < 0.15) return null;
  const margin = view.ceiling - view.cost;
  return view.cost + 1 + Math.floor(seededDice(view, 'bid') * margin);
}

/** Every built-in bot. `family` + `version` pair versions of one bot for the version comparison. */
export const BUILT_IN_BOTS = Object.freeze([
  { id: 'sprint', name: 'Sprint', family: 'Sprint', version: 1, color: '#f59e0b', bid: sprintBid,
    summary: 'Bids cost + 1 on every order it can carry: wins volume, earns 1 point each.' },
  { id: 'marge', name: 'Marge', family: 'Marge', version: 1, color: '#ec4899', bid: margeBid,
    summary: 'Skips thin orders (margin < 4) and bids ceiling − 1 for margin.' },
  { id: 'taktik-v1', name: 'Taktik v1', family: 'Taktik', version: 1, color: '#22d3ee', bid: taktikV1Bid,
    summary: 'Margin share 20/50/75% by capacity pressure (orders left × 3 ÷ capacity).' },
  { id: 'taktik-v2', name: 'Taktik v2', family: 'Taktik', version: 2, color: '#34d399', bid: taktikV2Bid,
    summary: 'v1 plus: skips < 2 pts/unit when scarce, fills spare capacity near cost.' },
  { id: 'zufall-fix', name: 'Zufall-fix', family: 'Zufall-fix', version: 1, color: '#a78bfa', bid: zufallFixBid,
    summary: 'Seeded dice from (seed, playing, order): 15% pass, else a bid in (cost, ceiling].' },
]);

/** The built-in bot with this id, or undefined. */
export function findBotById(id) {
  return BUILT_IN_BOTS.find((bot) => bot.id === id);
}

/** Field-by-field description of the view a bot receives, for the developer page. */
export function describeBotView() {
  return [
    ['seed', 'number', 'the duel seed (use it for seeded randomness)'],
    ['playing', '1 | 2', 'which playing of the order sequence; seats swap in playing 2'],
    ['seat', "'A' | 'B'", 'your seat this playing; seat A wins equal bids'],
    ['orderNumber', '1..30', 'the order being bid on'],
    ['ordersLeft', '30..1', 'orders left in this playing, this one included'],
    ['size', '1..5', 'capacity units the order needs'],
    ['ceiling', '8..28', 'highest bid allowed'],
    ['costPerUnit', '3', 'points of cost per capacity unit'],
    ['cost', 'number', 'your cost: 3 points × size; a valid bid is above it'],
    ['capacity', '0..24', 'your units left this playing'],
    ['startCapacity', '24', 'units each bot starts every playing with'],
    ['score', 'number', 'your points this playing so far'],
    ['history', 'array', 'earlier orders this playing: winnerSeat and price (bids stay sealed)'],
  ];
}
