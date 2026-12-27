// Version comparison: bot version X and version Y each duel the same three opponents on the same
// seeds, as bot 1 in both, so every order lines up and the orders whose result changed can be listed.

import { runDuel, flattenDuelSteps, seatOfBot } from './duel-engine.js';
import { seedSetMember } from './random-and-hash.js';

/** What one order meant for bot 1 of a duel: won, lost or nobody's, its answer and its profit. */
export function outcomeForFirstBot(step) {
  const seat = seatOfBot(step.playing, 0);
  const check = step.bids[seat];
  const verdict = step.winnerSeat === seat ? 'won' : step.winnerSeat ? 'lost' : 'none';
  return {
    verdict,
    answer: check.status === 'pass' ? 'pass' : check.status === 'invalid' ? `${check.bid ?? '?'}✗` : String(check.bid),
    profit: verdict === 'won' ? step.profit : 0,
    price: step.price,
  };
}

/** The orders of two aligned duel logs whose outcome for bot 1 differs (verdict or profit). */
export function listChangedOrders(logX, logY) {
  const stepsX = flattenDuelSteps(logX);
  const stepsY = flattenDuelSteps(logY);
  const changed = [];
  stepsX.forEach((stepX, k) => {
    const x = outcomeForFirstBot(stepX);
    const y = outcomeForFirstBot(stepsY[k]);
    if (x.verdict !== y.verdict || x.profit !== y.profit) {
      changed.push({ playing: stepX.playing, orderNumber: stepX.orderNumber, size: stepX.size, ceiling: stepX.ceiling, x, y, delta: y.profit - x.profit });
    }
  });
  return changed;
}

/** The kind of a change, from X's outcome to Y's: 'won → lost', or 'won, other price' when both won. */
export function changeKind(change) {
  const word = (o) => (o.verdict === 'none' ? 'no sale' : o.verdict);
  if (change.x.verdict === 'won' && change.y.verdict === 'won') return 'won, other price';
  return `${word(change.x)} → ${word(change.y)}`;
}

/** Changed orders counted by kind, largest first: [{ kind, count, delta }]. */
export function countChangeKinds(changedOrders) {
  const byKind = new Map();
  for (const change of changedOrders) {
    const kind = changeKind(change);
    const entry = byKind.get(kind) ?? { kind, count: 0, delta: 0 };
    entry.count += 1;
    entry.delta += change.delta;
    byKind.set(kind, entry);
  }
  return [...byKind.values()].sort((a, b) => b.count - a.count || a.kind.localeCompare(b.kind));
}

/** The result of a duel for bot 1: 'W', 'D' or 'L'. */
function resultLetter(log) {
  const [own, opp] = log.result.totals;
  return own > opp ? 'W' : own === opp ? 'D' : 'L';
}

/**
 * Compares botX and botY against the same opponents over `seedCount` seeds from `baseSeed`.
 * Returns one row per opponent (scores, W/D/L, delta), every changed order, and the duels
 * whose result letter flipped.
 */
export function compareBotVersions(botX, botY, opponents, baseSeed, seedCount) {
  const seeds = Array.from({ length: seedCount }, (_, i) => seedSetMember(baseSeed, i));
  const perOpponent = [];
  const changedOrders = [];
  const flippedDuels = [];
  for (const opponent of opponents) {
    const row = { opponent, scoreX: 0, scoreY: 0, recordX: { W: 0, D: 0, L: 0 }, recordY: { W: 0, D: 0, L: 0 }, changedOrders: 0 };
    for (const seed of seeds) {
      const logX = runDuel(botX, opponent, seed);
      const logY = runDuel(botY, opponent, seed);
      row.scoreX += logX.result.totals[0];
      row.scoreY += logY.result.totals[0];
      const letterX = resultLetter(logX);
      const letterY = resultLetter(logY);
      row.recordX[letterX] += 1;
      row.recordY[letterY] += 1;
      if (letterX !== letterY) flippedDuels.push({ opponent, seed, letterX, letterY, hashX: logX.logHash, hashY: logY.logHash });
      for (const change of listChangedOrders(logX, logY)) {
        changedOrders.push({ opponent, seed, ...change });
        row.changedOrders += 1;
      }
    }
    row.averageX = row.scoreX / seedCount;
    row.averageY = row.scoreY / seedCount;
    row.delta = row.averageY - row.averageX;
    perOpponent.push(row);
  }
  const totalX = perOpponent.reduce((s, r) => s + r.scoreX, 0);
  const totalY = perOpponent.reduce((s, r) => s + r.scoreY, 0);
  return { seeds, perOpponent, changedOrders, changeKinds: countChangeKinds(changedOrders), flippedDuels, totalX, totalY, averageDelta: (totalY - totalX) / (seedCount * opponents.length) };
}
