// Plain-language reasons for an order's outcome, read from one step of a duel log: why the
// winner won, why the other bot lost, or why nobody took the order; plus the short labels for a
// bid and a duel result that every screen shares.

import { botIndexInSeat } from './duel-engine.js';

/** How a checked bid is written: "14", "pass", or "30 ✗" for an invalid one. */
export function answerLabel(check) {
  if (check.status === 'pass') return 'pass';
  if (check.status === 'invalid') return `${check.bid ?? '?'} ✗`;
  return String(check.bid);
}

/** A duel's result in words: "Taktik v2 wins 125 : 91" or "Draw 40 : 40". */
export function describeDuelResult(log) {
  const [one, two] = log.result.totals;
  if (log.result.draw) return `Draw ${one} : ${two}`;
  const winner = log.bots[log.result.winnerIndex].name;
  return `${winner} wins ${Math.max(one, two)} : ${Math.min(one, two)}`;
}

/** Why a checked bid did not count, in words, given the step it belongs to. */
export function describeInvalidBid(check, step, capacityLeft) {
  switch (check.reason) {
    case 'pass': return 'passed';
    case 'not-integer': return 'answered something that is not a whole number (counts as no bid)';
    case 'not-above-cost': return `bid ${check.bid} is not above its cost ${step.cost} (3 × ${step.size})`;
    case 'above-ceiling': return `bid ${check.bid} is above the ceiling ${step.ceiling}`;
    case 'no-capacity': return `bid ${check.bid} but has only ${capacityLeft} units left for a size-${step.size} order`;
    default: return `bid ${check.bid}`;
  }
}

/**
 * The outcome of one step for both bots: { headline, verdict: 'won'|'lost'|'none' per bot index,
 * reasons: [text for bot 0, text for bot 1] }. `names` are the two bots' display names.
 */
export function explainOrderOutcome(step, names) {
  const seatName = (seat) => names[botIndexInSeat(step.playing, seat)];
  const other = (seat) => (seat === 'A' ? 'B' : 'A');
  const reasons = ['', ''];
  const verdicts = ['none', 'none'];

  if (!step.winnerSeat) {
    const roomAboveCost = step.ceiling > step.cost;
    const headline = roomAboveCost
      ? `No valid bid: order #${step.orderNumber} goes to nobody.`
      : `No valid bid possible: ceiling ${step.ceiling} ≤ cost ${step.cost}, order #${step.orderNumber} goes to nobody.`;
    for (const seat of ['A', 'B']) {
      const index = botIndexInSeat(step.playing, seat);
      reasons[index] = `${seatName(seat)} ${describeInvalidBid(step.bids[seat], step, step.capacityBefore[seat])}.`;
    }
    return { headline, verdicts, reasons };
  }

  const winSeat = step.winnerSeat;
  const loseSeat = other(winSeat);
  const winIndex = botIndexInSeat(step.playing, winSeat);
  const loseIndex = 1 - winIndex;
  const loserCheck = step.bids[loseSeat];
  verdicts[winIndex] = 'won';
  verdicts[loseIndex] = 'lost';

  let why;
  if (step.tieBreak) {
    why = `equal bids at ${step.price}: fixed seat priority gives it to seat A`;
  } else if (loserCheck.status === 'valid') {
    why = `lowest valid bid, ${step.price} against ${loserCheck.bid}`;
  } else {
    why = `only valid bid: ${seatName(loseSeat)} ${describeInvalidBid(loserCheck, step, step.capacityBefore[loseSeat])}`;
  }
  const headline = `${seatName(winSeat)} (seat ${winSeat}) takes #${step.orderNumber} at ${step.price}: +${step.profit} (${step.price} − cost ${step.cost}), uses ${step.size} unit${step.size === 1 ? '' : 's'}.`;
  reasons[winIndex] = `Won: ${why}.`;
  if (step.tieBreak) reasons[loseIndex] = `Lost the tie: seat B, bid ${loserCheck.bid} equal to the winner's.`;
  else if (loserCheck.status === 'valid') reasons[loseIndex] = `Lost: bid ${loserCheck.bid} is higher than ${step.price}.`;
  else reasons[loseIndex] = `Lost: ${describeInvalidBid(loserCheck, step, step.capacityBefore[loseSeat])}.`;
  return { headline: `${headline} Reason: ${why}.`, verdicts, reasons };
}
