// JSON export and import of a full duel log. Import never trusts the file: it checks the format,
// recomputes the hash, re-applies the rules to every recorded bid, and, when both bots are
// built-in, re-runs the duel from its seed and compares the logs.

import { DUEL_LOG_FORMAT, DUEL_RULES, hashDuelLog, runDuel, validateBid, pickWinningSeat, generateOrders } from './duel-engine.js';
import { findBotById } from './bot-strategies.js';

/** A duel log as pretty JSON, its logHash included: the file the developer page downloads. */
export function exportDuelLogJson(log) {
  return `${JSON.stringify(log, null, 2)}\n`;
}

/** The file name an exported log gets: seed, bots and hash. */
export function exportFileName(log) {
  return `botarena-${log.seed}-${log.bots[0].id}-vs-${log.bots[1].id}-${log.logHash}.json`;
}

/** Re-applies the rules to every recorded step: bid validity, winner, capacity and score. */
export function checkStepsFollowRules(log) {
  for (const playing of log.playings) {
    const capacity = { A: DUEL_RULES.startCapacity, B: DUEL_RULES.startCapacity };
    const score = { A: 0, B: 0 };
    for (const step of playing.steps) {
      const order = { size: step.size, ceiling: step.ceiling };
      const rechecked = {};
      for (const seat of ['A', 'B']) {
        const recorded = step.bids[seat];
        const answer = recorded.reason === 'not-integer' ? Number.NaN : recorded.bid;
        rechecked[seat] = validateBid(answer, order, capacity[seat]);
        if (rechecked[seat].status !== recorded.status) return `playing ${playing.playing} order #${step.orderNumber}: seat ${seat} bid marked ${recorded.status}, rules say ${rechecked[seat].status}`;
      }
      const { winnerSeat } = pickWinningSeat(rechecked);
      if (winnerSeat !== step.winnerSeat) return `playing ${playing.playing} order #${step.orderNumber}: winner should be ${winnerSeat ?? 'nobody'}`;
      if (winnerSeat) {
        capacity[winnerSeat] -= step.size;
        score[winnerSeat] += rechecked[winnerSeat].bid - step.size * DUEL_RULES.costPerUnit;
      }
      for (const seat of ['A', 'B']) {
        if (step.capacityAfter[seat] !== capacity[seat] || step.scoreAfter[seat] !== score[seat]) {
          return `playing ${playing.playing} order #${step.orderNumber}: seat ${seat} capacity or score does not add up`;
        }
      }
    }
  }
  return null;
}

/**
 * Parses and checks a duel log file. Returns { log, checks }, where log is null when the file
 * cannot be used at all and checks is a list of { label, ok, detail }.
 */
export function importDuelLogJson(text) {
  const checks = [];
  let log;
  try {
    log = JSON.parse(text);
  } catch (err) {
    return { log: null, checks: [{ label: 'JSON', ok: false, detail: String(err.message) }] };
  }
  const shapeOk = log && log.format === DUEL_LOG_FORMAT && Array.isArray(log.playings) && log.playings.length === 2
    && log.playings.every((p) => Array.isArray(p.steps) && p.steps.length === DUEL_RULES.ordersPerPlaying)
    && Array.isArray(log.bots) && log.bots.length === 2 && Number.isInteger(log.seed);
  checks.push({ label: 'Format', ok: Boolean(shapeOk), detail: shapeOk ? `${DUEL_LOG_FORMAT}, 2 × 30 orders` : 'not a BotArena duel log' });
  if (!shapeOk) return { log: null, checks };

  const recomputed = hashDuelLog(log);
  checks.push({ label: 'Log hash', ok: recomputed === log.logHash, detail: `file ${log.logHash ?? '—'}, recomputed ${recomputed}` });

  const ordersMatch = JSON.stringify(generateOrders(log.seed).map(({ size, ceiling }) => ({ size, ceiling }))) === JSON.stringify(log.orders);
  checks.push({ label: 'Orders from seed', ok: ordersMatch, detail: ordersMatch ? `seed ${log.seed} generates these 30 orders` : 'orders differ from the seed' });

  const ruleBreak = checkStepsFollowRules(log);
  checks.push({ label: 'Rules re-applied', ok: ruleBreak === null, detail: ruleBreak ?? 'every bid, winner, capacity and score checks out' });

  const botOne = findBotById(log.bots[0].id);
  const botTwo = findBotById(log.bots[1].id);
  if (botOne && botTwo) {
    const rerun = runDuel(botOne, botTwo, log.seed);
    checks.push({ label: 'Re-simulated', ok: rerun.logHash === recomputed, detail: rerun.logHash === recomputed ? `identical (${rerun.logHash})` : `built-in bots now give ${rerun.logHash}` });
  } else {
    checks.push({ label: 'Re-simulated', ok: true, detail: 'custom bot: replayed from the recorded steps' });
  }
  return { log: { ...log, logHash: recomputed }, checks };
}
