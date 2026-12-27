// Screen 3, Leaderboard: the round-robin of every built-in bot, each pair in both seat orders on
// every seed of a seed set, with W/D/L, league points (3 / 1 / 0) and average score.

import { runRoundRobinLeague, LEAGUE_POINTS } from '../round-robin-league.js';
import { BUILT_IN_BOTS } from '../bot-strategies.js';
import { parseSeed } from '../random-and-hash.js';
import { h, field } from '../ui-dom.js';

/** Mounts the leaderboard into `root`; the league runs on mount, in the page, with the engine. */
export function mountLeaderboardView(root, ctx) {
  const { state } = ctx;
  const startedAt = performance.now();
  const league = runRoundRobinLeague(BUILT_IN_BOTS, state.leagueSeed, state.leagueSeeds);
  const elapsed = performance.now() - startedAt;

  const seedInput = h('input', { class: 'seed-input', value: String(state.leagueSeed), 'aria-label': 'Base seed' });
  const countInput = h('input', { class: 'count-input', type: 'number', min: 1, max: 100, value: String(state.leagueSeeds), 'aria-label': 'Seeds' });
  const rerun = () => {
    const seed = parseSeed(seedInput.value);
    const count = Math.max(1, Math.min(100, Number(countInput.value) || 1));
    if (seed !== null) ctx.update({ leagueSeed: seed, leagueSeeds: count });
  };

  const pairCount = (BUILT_IN_BOTS.length * (BUILT_IN_BOTS.length - 1)) / 2;
  root.append(
    h('div', { class: 'toolbar' },
      field('Base seed', seedInput), field('Seeds', countInput),
      h('button', { class: 'btn primary', onclick: rerun }, 'Run league'),
      h('span', { class: 'toolbar-spacer' }),
      // Capture mode leaves the timing out, so the same URL always renders the same pixels.
      h('span', { class: 'muted small' }, state.shot ? `${league.duelCount} duels run in this page` : `${league.duelCount} duels in ${elapsed.toFixed(0)} ms`)),
    h('div', { class: 'page-head' },
      h('div', {}, h('h1', {}, 'Round-robin leaderboard'),
        h('p', { class: 'muted' }, `${BUILT_IN_BOTS.length} built-in bots · ${pairCount} pairs × both seat orders × ${league.seeds.length} seeds = ${league.duelCount} duels, each 30 orders played twice with seats swapped. Win ${LEAGUE_POINTS.win} · draw ${LEAGUE_POINTS.draw} · loss ${LEAGUE_POINTS.loss}.`)),
      h('div', { class: 'hash-box' }, h('span', { class: 'identity-label' }, 'LEAGUE HASH'), h('span', { class: 'hash-mid' }, `#${league.leagueHash}`))),
    h('div', { class: 'league-main' },
      h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Standings'), renderStandingsTable(league)),
      h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Head to head — points earned by row vs column'), renderHeadToHead(league))),
    h('section', { class: 'panel' },
      h('div', { class: 'panel-title' }, `Closest duels — click one to open it in the replay · seeds ${league.seeds[0]}, ${league.seeds[1]} … ${league.seeds.at(-1)}`),
      renderClosestDuels(league, ctx)),
  );
}

/** The six closest duels of the league (draws first), as chips that open the replay. */
export function renderClosestDuels(league, ctx) {
  const closest = [...league.duels]
    .sort((x, y) => Math.abs(x.totals[0] - x.totals[1]) - Math.abs(y.totals[0] - y.totals[1]) || x.seed - y.seed)
    .slice(0, 6);
  return h('div', { class: 'flip-list' }, closest.map((duel) => h('button', {
    class: 'flip-chip duel-chip',
    onclick: () => ctx.update({ view: 'replay', botOne: duel.botOne.id, botTwo: duel.botTwo.id, seed: duel.seed, replayStep: 1, importedLog: null }),
  },
  h('b', { style: { color: duel.botOne.color } }, duel.botOne.name), ` ${duel.totals[0]} : ${duel.totals[1]} `,
  h('b', { style: { color: duel.botTwo.color } }, duel.botTwo.name),
  h('span', { class: 'muted' }, ` · seed ${duel.seed} · `), h('code', {}, `#${duel.logHash}`))));
}

/** The standings table: rank, bot, duels, W, D, L, points, average score, points for/against. */
export function renderStandingsTable(league) {
  const best = league.rows[0]?.averageScore ?? 1;
  return h('table', { class: 'grid-table league' },
    h('thead', {}, h('tr', {}, ['#', 'Bot', 'Duels', 'W', 'D', 'L', 'Pts', 'Avg score', '', 'For : Against'].map((t) => h('th', {}, t)))),
    h('tbody', {}, league.rows.map((row, i) => h('tr', {},
      h('td', { class: 'rank' }, String(i + 1)),
      h('td', {}, h('span', { class: 'dot', style: { background: row.bot.color } }), h('b', {}, row.bot.name), h('div', { class: 'muted tiny' }, row.bot.summary)),
      h('td', {}, row.duels), h('td', { class: 'win' }, row.wins), h('td', {}, row.draws), h('td', { class: 'loss' }, row.losses),
      h('td', { class: 'points' }, row.points),
      h('td', {}, row.averageScore.toFixed(1)),
      h('td', { class: 'bar-cell' }, h('div', { class: 'avg-bar', style: { width: `${Math.max(2, (row.averageScore / Math.max(1, best)) * 100)}%`, background: row.bot.color } })),
      h('td', {}, `${row.scoreFor} : ${row.scoreAgainst}`)))));
}

/** The head-to-head matrix: league points the row bot earned against the column bot. */
export function renderHeadToHead(league) {
  const bots = BUILT_IN_BOTS;
  return h('table', { class: 'grid-table matrix' },
    h('thead', {}, h('tr', {}, h('th', {}, ''), bots.map((b) => h('th', { style: { color: b.color } }, b.name)))),
    h('tbody', {}, bots.map((rowBot, i) => h('tr', {},
      h('th', { style: { color: rowBot.color } }, rowBot.name),
      bots.map((_, j) => {
        if (i === j) return h('td', { class: 'self' }, '—');
        const cell = league.headToHead[i][j];
        const share = cell.points / (cell.duels * LEAGUE_POINTS.win);
        return h('td', { class: 'h2h', style: { background: `rgba(${share >= 0.5 ? '52,211,153' : '248,113,113'},${Math.abs(share - 0.5) * 0.9 + 0.06})` } },
          h('b', {}, cell.points), h('div', { class: 'tiny' }, `${cell.wins}-${cell.draws}-${cell.losses}`));
      })))));
}
