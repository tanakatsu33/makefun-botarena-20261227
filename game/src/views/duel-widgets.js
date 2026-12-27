// Widgets shared by the arena and the replay: the 2 × 30 order timeline, the score-race chart,
// and how a bid is written.

import { flattenDuelSteps, seatOfBot, DUEL_RULES } from '../duel-engine.js';
import { h } from '../ui-dom.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

/** How a checked bid is written: "14", "pass", or "30 ✗" for an invalid one. */
export function answerLabel(check) {
  if (check.status === 'pass') return 'pass';
  if (check.status === 'invalid') return `${check.bid ?? '?'} ✗`;
  return String(check.bid);
}

/** The three validity tests of one bid, for display: [{ label, ok }]. Empty for a pass. */
export function bidRuleChecks(check, step, seat) {
  if (check.status === 'pass') return [];
  if (check.reason === 'not-integer') return [{ label: 'whole number', ok: false }];
  return [
    { label: `> cost ${step.cost}`, ok: check.bid > step.cost },
    { label: `≤ ceiling ${step.ceiling}`, ok: check.bid <= step.ceiling },
    { label: `capacity ${step.capacityBefore[seat]} ≥ ${step.size}`, ok: step.capacityBefore[seat] >= step.size },
  ];
}

/**
 * Two rows of 30 cells, one per order and playing, coloured by the bot that took it. Cells
 * before `cursor` are resolved; the cell at `highlightIndex` (0..59) is outlined.
 */
export function renderOrderTimeline(log, cursor, colors, onPick, highlightIndex = cursor - 1) {
  const rows = log.playings.map((playing, p) => {
    const seatA = log.bots[playing.seats.A].name;
    return h('div', { class: 'timeline-row' },
      h('div', { class: 'timeline-label' }, h('b', {}, `Playing ${playing.playing}`), h('span', { class: 'muted small' }, `seat A: ${seatA}`)),
      h('div', { class: 'timeline-cells' }, playing.steps.map((step, i) => {
        const k = p * DUEL_RULES.ordersPerPlaying + i;
        const resolved = k < cursor;
        const winnerIndex = step.winnerSeat === null ? null : playing.seats[step.winnerSeat];
        const classes = ['cell', resolved ? 'resolved' : 'pending', k === highlightIndex ? 'current' : '', resolved && winnerIndex === null ? 'nobody' : ''];
        return h('button', {
          class: classes.join(' '),
          title: `P${step.playing} #${step.orderNumber}: size ${step.size}, ceiling ${step.ceiling}`,
          style: resolved && winnerIndex !== null ? { background: colors[winnerIndex] } : undefined,
          onclick: () => onPick(k + 1),
        }, resolved ? (winnerIndex === null ? '–' : String(step.price)) : String(step.orderNumber));
      })));
  });
  return h('div', { class: 'timeline' }, rows);
}

/** Cumulative totals per bot after each of the 60 steps: [[0, ...], [0, ...]]. */
export function cumulativeTotals(log) {
  const series = [[0], [0]];
  for (const step of flattenDuelSteps(log)) {
    for (const index of [0, 1]) {
      const gained = step.winnerSeat === seatOfBot(step.playing, index) ? step.profit : 0;
      series[index].push(series[index].at(-1) + gained);
    }
  }
  return series;
}

/** An SVG line chart of both bots' running totals up to `cursor`, seat swap marked at 30. */
export function renderScoreRaceChart(log, cursor, colors, names, width = 600, height = 150) {
  const series = cumulativeTotals(log);
  const total = series[0].length - 1;
  const top = Math.max(10, ...series.flat());
  const pad = { left: 30, right: 70, top: 10, bottom: 18 };
  const x = (i) => pad.left + (i / total) * (width - pad.left - pad.right);
  const y = (v) => height - pad.bottom - (v / top) * (height - pad.top - pad.bottom);
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${width} ${height}`);
  svg.setAttribute('class', 'score-chart');
  const add = (tag, attrs, text) => {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, String(v));
    if (text !== undefined) node.textContent = text;
    svg.append(node);
    return node;
  };
  for (const v of [0, Math.round(top / 2), top]) {
    add('line', { x1: pad.left, x2: width - pad.right, y1: y(v), y2: y(v), class: 'grid-line' });
    add('text', { x: pad.left - 6, y: y(v) + 4, 'text-anchor': 'end', class: 'axis-text' }, String(v));
  }
  const half = DUEL_RULES.ordersPerPlaying;
  add('line', { x1: x(half), x2: x(half), y1: pad.top, y2: height - pad.bottom, class: 'swap-line' });
  add('text', { x: x(half) + 4, y: pad.top + 10, class: 'axis-text' }, 'seats swap');
  series.forEach((values, index) => {
    const shown = values.slice(0, cursor + 1);
    add('polyline', { points: shown.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' '), fill: 'none', stroke: colors[index], 'stroke-width': 2.5 });
    const last = shown.at(-1);
    add('circle', { cx: x(shown.length - 1), cy: y(last), r: 3.5, fill: colors[index] });
    add('text', { x: x(shown.length - 1) + 7, y: y(last) + 4 + (index === 0 ? -6 : 6), fill: colors[index], class: 'series-label' }, `${names[index]} ${last}`);
  });
  return svg;
}
