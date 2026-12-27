// Screen 2, Replay: reopen any finished duel from its seed (or from an imported log) and step
// through every order, with each bid's rule checks and why the order was won or lost.

import { runDuel, flattenDuelSteps, standingsAfterSteps, seatOfBot, DUEL_RULES } from '../duel-engine.js';
import { BUILT_IN_BOTS, findBotById } from '../bot-strategies.js';
import { explainOrderOutcome } from '../order-outcome-reasons.js';
import { parseSeed } from '../random-and-hash.js';
import { exportDuelLogJson, exportFileName } from '../duel-log-io.js';
import { h, botPicker, field, duelSideColors, seedAndHashBand } from '../ui-dom.js';
import { answerLabel, bidRuleChecks, renderOrderTimeline } from './duel-widgets.js';
import { resultLine } from './arena-view.js';

/** The log the replay shows: an imported one when present, else the engine's run for the state. */
export function replayLogForState(state) {
  if (state.importedLog) return state.importedLog;
  return runDuel(findBotById(state.botOne), findBotById(state.botTwo), state.seed);
}

/** Downloads a duel log as its JSON file (a blob URL: nothing leaves the page). */
export function downloadDuelLog(log) {
  const url = URL.createObjectURL(new Blob([exportDuelLogJson(log)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = exportFileName(log);
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** The strip under the step detail: the log's format and size, export, import, and the bot API. */
function renderLogStrip(log, ctx) {
  return h('section', { class: 'panel log-strip' },
    h('span', {}, h('b', {}, 'Duel log '), h('code', {}, log.format)),
    h('span', { class: 'muted small' }, 'bots: ', h('code', {}, 'bid(view) → int | null')),
    h('span', { class: 'toolbar-spacer' }),
    h('button', { class: 'btn small', onclick: () => downloadDuelLog(log) }, 'Export JSON'),
    h('button', { class: 'btn small', onclick: () => ctx.update({ view: 'developer' }) }, 'Import…'));
}

/** Mounts the replay into `root`. */
export function mountReplayView(root, ctx) {
  const { state } = ctx;
  const log = replayLogForState(state);
  ctx.rememberLog(log);
  const steps = flattenDuelSteps(log);
  const names = log.bots.map((b) => b.name);
  const colors = duelSideColors(log, findBotById);
  let stepIndex = Math.min(steps.length, Math.max(1, state.replayStep ?? 1));

  const seedInput = h('input', { class: 'seed-input', value: String(log.seed), inputmode: 'numeric', 'aria-label': 'Seed' });
  const openSeed = () => {
    const seed = parseSeed(seedInput.value);
    if (seed === null) { seedInput.classList.add('bad'); return; }
    ctx.update({ seed, importedLog: null, replayStep: 1 });
  };
  seedInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') openSeed(); });
  const slider = h('input', { type: 'range', min: 1, max: steps.length, value: stepIndex, class: 'step-slider', 'aria-label': 'Order', oninput: (e) => go(Number(e.target.value)) });
  const position = h('div', { class: 'identity-progress' });
  const detail = h('section', { class: 'panel replay-detail' });
  const table = h('section', { class: 'panel replay-table' });
  const timeline = h('div', { class: 'timeline-wrap compact' });

  root.append(
    h('div', { class: 'toolbar' },
      state.importedLog
        ? h('span', { class: 'import-chip' }, `Imported log · ${names[0]} vs ${names[1]}`, h('button', { class: 'btn small', onclick: () => ctx.update({ importedLog: null }) }, 'Close'))
        : [field('Bot 1', botPicker(BUILT_IN_BOTS, state.botOne, (id) => ctx.update({ botOne: id }), 'Bot 1')),
          h('span', { class: 'vs' }, 'vs'),
          field('Bot 2', botPicker(BUILT_IN_BOTS, state.botTwo, (id) => ctx.update({ botTwo: id }), 'Bot 2')),
          field('Seed', h('span', { class: 'seed-group' }, seedInput, h('button', { class: 'btn primary', onclick: openSeed }, 'Open duel')))],
      h('span', { class: 'toolbar-spacer' }),
      h('div', { class: 'transport' },
        h('button', { class: 'btn', onclick: () => go(stepIndex - 1) }, '◀ Prev'),
        slider,
        h('button', { class: 'btn', onclick: () => go(stepIndex + 1) }, 'Next ▶'),
        h('button', { class: 'btn', title: 'Back to the arena at this order', onclick: () => ctx.update({ view: 'arena', step: stepIndex }) }, 'Arena ↗'))),
    seedAndHashBand(log, position),
    h('div', { class: 'replay-main' },
      h('div', { class: 'replay-left' }, detail, renderLogStrip(log, ctx), h('section', { class: 'panel' }, h('div', { class: 'panel-title' }, 'All 60 orders — winning price, click to jump'), timeline)),
      table),
  );

  const onKey = (event) => {
    if (event.target instanceof HTMLInputElement && event.target.type !== 'range') return;
    if (event.key === 'ArrowRight') go(stepIndex + 1);
    else if (event.key === 'ArrowLeft') go(stepIndex - 1);
  };
  window.addEventListener('keydown', onKey);

  function go(target) {
    stepIndex = Math.min(steps.length, Math.max(1, target));
    ctx.replaceUrl({ replayStep: stepIndex });
    render();
  }

  function bidBlock(step, index, verdict) {
    const seat = seatOfBot(step.playing, index);
    const check = step.bids[seat];
    const checks = bidRuleChecks(check, step, seat);
    return h('div', { class: `bid-block ${verdict}`, style: { borderLeftColor: colors[index] } },
      h('div', { class: 'bid-block-head' },
        h('span', { class: 'bot-name', style: { color: colors[index] } }, names[index]),
        h('span', { class: `seat-chip seat-${seat}` }, `seat ${seat}`),
        h('span', { class: `verdict-chip ${verdict}` }, verdict === 'won' ? 'WON' : verdict === 'lost' ? 'LOST' : 'NO SALE')),
      h('div', { class: 'bid-line' },
        h('span', { class: `bid-big ${check.status}` }, answerLabel(check)),
        h('span', { class: 'rule-checks' }, checks.length === 0 ? h('span', { class: 'muted' }, 'passed: no bid') :
          checks.map((c) => h('span', { class: `rule-check ${c.ok ? 'ok' : 'bad'}` }, `${c.ok ? '✓' : '✗'} ${c.label}`)))));
  }

  function render() {
    const step = steps[stepIndex - 1];
    const explanation = explainOrderOutcome(step, names);
    const standings = standingsAfterSteps(log, stepIndex);
    slider.value = String(stepIndex);
    position.replaceChildren(
      h('span', { class: 'identity-label' }, 'ORDER'),
      h('span', { class: 'progress-value' }, `P${step.playing} · #${step.orderNumber}`),
      h('span', { class: 'muted small' }, `step ${stepIndex} / ${steps.length} · ${resultLine(log)}`));
    detail.replaceChildren(
      h('div', { class: 'order-title' }, `PLAYING ${step.playing} · ORDER #${step.orderNumber}`,
        h('span', { class: 'order-chips' },
          h('span', { class: 'chip' }, `size ${step.size}`), h('span', { class: 'chip' }, `ceiling ${step.ceiling}`), h('span', { class: 'chip' }, `cost ${step.cost} = 3 × ${step.size}`))),
      bidBlock(step, 0, explanation.verdicts[0]),
      bidBlock(step, 1, explanation.verdicts[1]),
      h('div', { class: 'why-box' },
        h('div', { class: 'why-title' }, 'Why'),
        h('p', { class: 'why-headline' }, explanation.headline),
        h('ul', { class: 'why-list' }, [0, 1].map((i) => h('li', {}, h('b', { style: { color: colors[i] } }, `${names[i]}: `), explanation.reasons[i])))),
      h('div', { class: 'after-row' }, [0, 1].map((i) =>
        h('span', {}, h('b', { style: { color: colors[i] } }, names[i]), ` ${standings[i].capacity}/${DUEL_RULES.startCapacity} units · ${standings[i].total} pts total`))));
    renderTable(step);
    timeline.replaceChildren(renderOrderTimeline(log, steps.length, colors, go, stepIndex - 1));
  }

  function renderTable(current) {
    const playing = log.playings[current.playing - 1];
    table.replaceChildren(
      h('div', { class: 'panel-title' }, `Playing ${playing.playing} — seat A: ${names[playing.seats.A]}, seat B: ${names[playing.seats.B]}`),
      h('table', { class: 'grid-table dense' },
        h('thead', {}, h('tr', {}, h('th', {}, '#'), h('th', {}, 'size'), h('th', {}, 'ceil'),
          h('th', { style: { color: colors[0] } }, names[0]), h('th', { style: { color: colors[1] } }, names[1]), h('th', {}, 'taken by'), h('th', {}, 'pts'))),
        h('tbody', {}, playing.steps.map((step) => {
          const s0 = seatOfBot(step.playing, 0);
          const s1 = seatOfBot(step.playing, 1);
          const winner = step.winnerSeat === null ? null : playing.seats[step.winnerSeat];
          const k = (step.playing - 1) * DUEL_RULES.ordersPerPlaying + step.orderNumber;
          return h('tr', { class: k === stepIndex ? 'current' : '', onclick: () => go(k) },
            h('td', {}, step.orderNumber), h('td', {}, step.size), h('td', {}, step.ceiling),
            h('td', { class: step.bids[s0].status }, answerLabel(step.bids[s0])),
            h('td', { class: step.bids[s1].status }, answerLabel(step.bids[s1])),
            h('td', { style: { color: winner === null ? '' : colors[winner] } }, winner === null ? 'nobody' : `${names[winner]}${step.tieBreak ? ' ⚖' : ''}`),
            h('td', {}, winner === null ? '–' : `+${step.profit}`));
        }))));
  }

  render();
  return () => window.removeEventListener('keydown', onKey);
}
