// Screen 4, Version comparison: version X and version Y of a bot against the same three
// opponents on the same seeds; the score difference and every order whose result changed.

import { compareBotVersions } from '../version-compare.js';
import { stepNumberOf } from '../duel-engine.js';
import { BUILT_IN_BOTS, findBotById } from '../bot-strategies.js';
import { parseSeed } from '../random-and-hash.js';
import { h, botPicker, field, formatSigned } from '../ui-dom.js';

/** Mounts the comparison into `root`; every duel is run by the engine on mount. */
export function mountVersionsView(root, ctx) {
  const { state } = ctx;
  const botX = findBotById(state.versionX);
  const botY = findBotById(state.versionY);
  const opponents = state.opponents.map(findBotById);
  const report = compareBotVersions(botX, botY, opponents, state.versionSeed, state.versionSeeds);

  const seedInput = h('input', { class: 'seed-input', value: String(state.versionSeed), 'aria-label': 'Base seed' });
  const countInput = h('input', { class: 'count-input', type: 'number', min: 1, max: 50, value: String(state.versionSeeds), 'aria-label': 'Seeds' });
  const rerun = () => {
    const seed = parseSeed(seedInput.value);
    if (seed !== null) ctx.update({ versionSeed: seed, versionSeeds: Math.max(1, Math.min(50, Number(countInput.value) || 1)) });
  };
  const setOpponent = (slot) => (id) => { const next = [...state.opponents]; next[slot] = id; ctx.update({ opponents: next }); };

  const better = report.averageDelta > 0 ? 'better' : report.averageDelta < 0 ? 'worse' : 'equal';
  root.append(
    h('div', { class: 'toolbar' },
      field('Version X', botPicker(BUILT_IN_BOTS, state.versionX, (id) => ctx.update({ versionX: id }), 'Version X')),
      h('span', { class: 'vs' }, '→'),
      field('Version Y', botPicker(BUILT_IN_BOTS, state.versionY, (id) => ctx.update({ versionY: id }), 'Version Y')),
      [0, 1, 2].map((slot) => field(`Opponent ${slot + 1}`, botPicker(BUILT_IN_BOTS, state.opponents[slot], setOpponent(slot), `Opponent ${slot + 1}`))),
      field('Base seed', seedInput), field('Seeds', countInput),
      h('button', { class: 'btn primary', onclick: rerun }, 'Compare')),
    h('div', { class: 'compare-summary' },
      h('div', { class: `delta-big ${better}` }, formatSigned(report.averageDelta), h('span', { class: 'delta-unit' }, 'avg score / duel')),
      h('div', {},
        h('h1', {}, h('span', { style: { color: botX.color } }, botX.name), ' → ', h('span', { style: { color: botY.color } }, botY.name)),
        h('p', { class: 'muted' }, `Same ${opponents.length} opponents, same ${report.seeds.length} seeds (${report.seeds[0]}…), version as bot 1 in every duel: ${report.seeds.length * opponents.length * 2} duels per version, 60 orders each.`)),
      h('div', { class: 'summary-stats' },
        stat('orders changed', String(report.changedOrders.length)),
        stat('results flipped', String(report.flippedDuels.length)),
        stat(`total ${botX.name}`, String(report.totalX)),
        stat(`total ${botY.name}`, String(report.totalY)))),
    h('div', { class: 'compare-main' },
      h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, 'Per opponent'), renderOpponentTable(report, botX, botY),
        renderChangeKinds(report, botX, botY),
        renderFlippedDuels(report, ctx, botX, botY)),
      h('section', { class: 'panel changed-panel' },
        h('div', { class: 'panel-title' }, `Orders where the result changed (${report.changedOrders.length}) — click to replay`),
        renderChangedOrders(report, ctx, botX, botY))),
  );
}

function stat(label, value) {
  return h('div', { class: 'stat' }, h('b', {}, value), h('span', { class: 'muted tiny' }, label));
}

/** One row per opponent: average score of X and Y, the delta, W-D-L of each, changed orders. */
export function renderOpponentTable(report, botX, botY) {
  const record = (r) => `${r.W}-${r.D}-${r.L}`;
  return h('table', { class: 'grid-table' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Opponent'), h('th', { title: botX.name }, 'X avg'), h('th', { title: botY.name }, 'Y avg'), h('th', {}, 'Δ'),
      h('th', {}, 'X W-D-L'), h('th', {}, 'Y W-D-L'), h('th', {}, 'changed'))),
    h('tbody', {}, report.perOpponent.map((row) => h('tr', {},
      h('td', {}, h('span', { class: 'dot', style: { background: row.opponent.color } }), row.opponent.name),
      h('td', {}, row.averageX.toFixed(1)), h('td', {}, row.averageY.toFixed(1)),
      h('td', { class: row.delta > 0 ? 'win' : row.delta < 0 ? 'loss' : '' }, formatSigned(row.delta)),
      h('td', {}, record(row.recordX)), h('td', {}, record(row.recordY)), h('td', {}, row.changedOrders)))));
}

/** Bars of the changed orders by kind (X's outcome → Y's), with the points each kind moved. */
export function renderChangeKinds(report, botX, botY) {
  const most = Math.max(1, ...report.changeKinds.map((k) => k.count));
  return h('div', { class: 'kinds' },
    h('div', { class: 'panel-title' }, `How the orders changed (${botX.name} → ${botY.name})`),
    report.changeKinds.map((k) => h('div', { class: 'kind-row' },
      h('span', { class: 'kind-label' }, k.kind),
      h('span', { class: 'kind-bar-track' }, h('span', { class: 'kind-bar', style: { width: `${(k.count / most) * 100}%` } })),
      h('span', { class: 'kind-count' }, String(k.count)),
      h('span', { class: `kind-delta ${k.delta > 0 ? 'win' : k.delta < 0 ? 'loss' : 'muted'}` }, `${formatSigned(k.delta, 0)} pts`))));
}

/** The duels whose W/D/L letter differs between the versions. */
function renderFlippedDuels(report, ctx, botX, botY) {
  if (report.flippedDuels.length === 0) return h('p', { class: 'muted small' }, 'No duel result flipped.');
  return h('div', { class: 'flipped' }, h('div', { class: 'panel-title' }, 'Duel results that flipped'),
    h('div', { class: 'flip-list' }, report.flippedDuels.slice(0, 12).map((f) => h('button', {
      class: 'flip-chip', title: `Open ${botY.name} vs ${f.opponent.name}, seed ${f.seed}`,
      onclick: () => ctx.update({ view: 'replay', botOne: botY.id, botTwo: f.opponent.id, seed: f.seed, replayStep: 1, importedLog: null }),
    }, `vs ${f.opponent.name} · ${f.seed}: `, h('b', { class: `res-${f.letterX}` }, f.letterX), ' → ', h('b', { class: `res-${f.letterY}` }, f.letterY)))));
}

/** Every order whose outcome for the version changed: X's answer and result beside Y's. */
export function renderChangedOrders(report, ctx, botX, botY) {
  const describe = (o) => (o.verdict === 'won' ? `won +${o.profit}` : o.verdict === 'lost' ? `lost (${o.price})` : 'no sale');
  return h('div', { class: 'scroll' }, h('table', { class: 'grid-table dense' },
    h('thead', {}, h('tr', {}, h('th', {}, 'Opponent'), h('th', {}, 'Seed'), h('th', {}, 'P·#'), h('th', {}, 'size/ceil'),
      h('th', {}, `${botX.name} bid`), h('th', {}, 'result'), h('th', {}, `${botY.name} bid`), h('th', {}, 'result'), h('th', {}, 'Δ pts'))),
    h('tbody', {}, report.changedOrders.map((c) => h('tr', {
      class: 'clickable',
      onclick: () => ctx.update({ view: 'replay', botOne: botY.id, botTwo: c.opponent.id, seed: c.seed, replayStep: stepNumberOf(c.playing, c.orderNumber), importedLog: null }),
    },
      h('td', {}, c.opponent.name), h('td', {}, c.seed), h('td', {}, `${c.playing}·${c.orderNumber}`), h('td', {}, `${c.size}/${c.ceiling}`),
      h('td', {}, c.x.answer), h('td', { class: c.x.verdict }, describe(c.x)),
      h('td', {}, c.y.answer), h('td', { class: c.y.verdict }, describe(c.y)),
      h('td', { class: c.delta > 0 ? 'win' : c.delta < 0 ? 'loss' : '' }, formatSigned(c.delta, 0)))))));
}
