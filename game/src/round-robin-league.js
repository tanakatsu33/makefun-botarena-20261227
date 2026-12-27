// The leaderboard: every pair of built-in bots plays every seed of a seed set in both seat
// orders (each as bot 1 once), every duel run by the real duel engine.

import { runDuel } from './duel-engine.js';
import { seedSetMember, fnv1aHash32, toHex8 } from './random-and-hash.js';

export const LEAGUE_POINTS = Object.freeze({ win: 3, draw: 1, loss: 0 });

/** An empty tally for one bot or one head-to-head cell. */
function emptyTally() {
  return { duels: 0, wins: 0, draws: 0, losses: 0, points: 0, scoreFor: 0, scoreAgainst: 0 };
}

/** Adds one duel's result, seen from one side, to a tally. */
function addDuelToTally(tally, own, opponent) {
  tally.duels += 1;
  tally.scoreFor += own;
  tally.scoreAgainst += opponent;
  if (own > opponent) { tally.wins += 1; tally.points += LEAGUE_POINTS.win; }
  else if (own === opponent) { tally.draws += 1; tally.points += LEAGUE_POINTS.draw; }
  else { tally.losses += 1; tally.points += LEAGUE_POINTS.loss; }
}

/**
 * Runs the round-robin league over `seedCount` seeds starting at `baseSeed`. Returns the table
 * rows (sorted by points, then average score), the head-to-head matrix, and a league hash folding
 * every duel's log hash, so two runs can be compared at a glance.
 */
export function runRoundRobinLeague(bots, baseSeed, seedCount) {
  const seeds = Array.from({ length: seedCount }, (_, i) => seedSetMember(baseSeed, i));
  const tallies = bots.map(() => emptyTally());
  const headToHead = bots.map(() => bots.map(() => emptyTally()));
  const logHashes = [];
  const duels = [];
  for (let i = 0; i < bots.length; i++) {
    for (let j = 0; j < bots.length; j++) {
      if (i === j) continue;
      for (const seed of seeds) {
        const log = runDuel(bots[i], bots[j], seed);
        const [scoreI, scoreJ] = log.result.totals;
        addDuelToTally(tallies[i], scoreI, scoreJ);
        addDuelToTally(tallies[j], scoreJ, scoreI);
        addDuelToTally(headToHead[i][j], scoreI, scoreJ);
        addDuelToTally(headToHead[j][i], scoreJ, scoreI);
        logHashes.push(log.logHash);
        duels.push({ seed, botOne: bots[i], botTwo: bots[j], totals: log.result.totals, logHash: log.logHash });
      }
    }
  }
  const rows = bots.map((bot, index) => ({
    bot,
    ...tallies[index],
    averageScore: tallies[index].scoreFor / Math.max(1, tallies[index].duels),
  }));
  rows.sort((x, y) => y.points - x.points || y.averageScore - x.averageScore || x.bot.name.localeCompare(y.bot.name));
  return {
    seeds,
    rows,
    headToHead,
    duels,
    duelCount: logHashes.length,
    leagueHash: toHex8(fnv1aHash32(logHashes.join(''))),
  };
}
