// Screen 1, Arena / live duel: pick bot 1, bot 2 and a seed, then play the duel order by order
// with play, pause, step back and step forward. Every number comes from the engine's duel log.

import { runDuel, flattenDuelSteps, standingsAfterSteps, seatOfBot, DUEL_RULES } from '../duel-engine.js';
import { BUILT_IN_BOTS, findBotById } from '../bot-strategies.js';
import { explainOrderOutcome } from '../order-outcome-reasons.js';
import { createArenaPlayback } from '../arena-playback.js';
import { parseSeed } from '../random-and-hash.js';
import { h, botPicker, field, duelSideColors, seedAndHashBand } from '../ui-dom.js';
import { renderScoreRaceChart, renderOrderTimeline, answerLabel } from './duel-widgets.js';

/** Mounts the arena into `root`. Returns a dispose function that stops playback. */
export function mountArenaView(root, ctx) {
  const { state } = ctx;
  const log = runDuel(findBotById(state.botOne), findBotById(state.botTwo), state.seed);
  ctx.rememberLog(log);
  const steps = flattenDuelSteps(log);
  const names = log.bots.map((b) => b.name);
  const colors = duelSideColors(log, findBotById);

  const progress = h('div', { class: 'identity-progress' });
  const botCards = [h('section', { class: 'panel bot-card' }), h('section', { class: 'panel bot-card' })];
  const orderCard = h('section', { class: 'panel order-card' });
  const timeline = h('div', { class: 'timeline-wrap' });
  const recent = h('section', { class: 'panel recent' });
  const chart = h('section', { class: 'panel chart-panel' });
  const playButton = h('button', { class: 'btn primary', title: 'Play / pause (space)' });

  const playback = createArenaPlayback({ stepCount: steps.length, intervalMs: state.shot ? 1e9 : 650, onChange: () => renderAtCursor() });

  const seedInput = h('input', { class: 'seed-input', value: String(log.seed), inputmode: 'numeric', 'aria-label': 'Seed' });
  const loadSeed = () => { const seed = parseSeed(seedInput.value); if (seed !== null) ctx.update({ seed, step: 0 }); else seedInput.classList.add('bad'); };
  seedInput.addEventListener('keydown', (event) => { if (event.key === 'Enter') loadSeed(); });

  root.append(
    h('div', { class: 'toolbar' },
      field('Bot 1', botPicker(BUILT_IN_BOTS, state.botOne, (id) => ctx.update({ botOne: id, step: 0 }), 'Bot 1')),
      h('span', { class: 'vs' }, 'vs'),
      field('Bot 2', botPicker(BUILT_IN_BOTS, state.botTwo, (id) => ctx.update({ botTwo: id, step: 0 }), 'Bot 2')),
      field('Seed', h('span', { class: 'seed-group' }, seedInput, h('button', { class: 'btn', onclick: loadSeed }, 'Load'),
        h('button', { class: 'btn', title: 'Next seed', onclick: () => ctx.update({ seed: (log.seed + 1) >>> 0, step: 0 }) }, 'Seed +1'))),
      h('span', { class: 'toolbar-spacer' }),
      h('div', { class: 'transport' },
        h('button', { class: 'btn', title: 'Back to the start', onclick: () => { playback.pause(); playback.seek(0); } }, '⏮'),
        h('button', { class: 'btn', title: 'Step back (←)', onclick: () => playback.stepBack() }, '◀ Step'),
        playButton,
        h('button', { class: 'btn', title: 'Step forward (→)', onclick: () => playback.stepForward() }, 'Step ▶'),
        h('button', { class: 'btn', title: 'Open this duel in the replay', onclick: () => ctx.update({ view: 'replay', replayStep: Math.max(1, playback.cursor) }) }, 'Replay ↗'))),
    seedAndHashBand(log, progress),
    h('div', { class: 'arena-stage' }, botCards[0], orderCard, botCards[1]),
    timeline,
    h('div', { class: 'arena-bottom' }, recent, chart),
  );

  playButton.addEventListener('click', () => playback.togglePlay());
  const onKey = (event) => {
    if (event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement) return;
    if (event.key === 'ArrowRight') playback.stepForward();
    else if (event.key === 'ArrowLeft') playback.stepBack();
    else if (event.key === ' ') { event.preventDefault(); playback.togglePlay(); }
  };
  window.addEventListener('keydown', onKey);

  function renderBotCard(index, step, standing) {
    const playing = step?.playing ?? 1;
    const seat = seatOfBot(playing, index);
    const card = botCards[index];
    const outcome = step ? explainOrderOutcome(step, names).verdicts[index] : 'none';
    const check = step?.bids[seat];
    card.replaceChildren(
      h('div', { class: 'bot-card-head', style: { borderColor: colors[index] } },
        h('span', { class: 'bot-name', style: { color: colors[index] } }, names[index]),
        h('span', { class: `seat-chip seat-${seat}` }, `seat ${seat}`)),
      h('div', { class: 'bot-bid-row' },
        h('span', { class: 'muted small' }, step ? `bid on #${step.orderNumber}` : 'waiting'),
        h('span', { class: `bot-bid ${check?.status ?? ''}` }, check ? answerLabel(check) : '—'),
        step ? h('span', { class: `verdict-chip ${outcome}` }, outcome === 'won' ? 'WON' : outcome === 'lost' ? 'LOST' : 'NO SALE') : null),
      h('div', { class: 'capacity' },
        h('div', { class: 'capacity-label' }, h('span', {}, 'capacity left'), h('b', {}, `${standing.capacity} / ${DUEL_RULES.startCapacity}`)),
        h('div', { class: 'capacity-bar' }, h('div', { class: 'capacity-fill', style: { width: `${(standing.capacity / DUEL_RULES.startCapacity) * 100}%`, background: colors[index] } }))),
      h('div', { class: 'bot-score-row' },
        h('div', {}, h('div', { class: 'muted small' }, 'total score'), h('div', { class: 'bot-score' }, String(standing.total))),
        h('div', {}, h('div', { class: 'muted small' }, 'orders won'), h('div', { class: 'bot-stat' }, String(standing.ordersWon)))),
    );
  }

  function renderOrderCard(step, cursor) {
    const next = steps[cursor];
    if (!step) {
      orderCard.replaceChildren(
        h('div', { class: 'order-title' }, 'READY'),
        h('p', { class: 'order-why' }, `${names[0]} and ${names[1]} start playing 1 with ${DUEL_RULES.startCapacity} units each. Press play or step.`),
        h('p', { class: 'muted small' }, `First order: size ${next.size}, ceiling ${next.ceiling}, cost ${next.cost}.`));
      return;
    }
    const explanation = explainOrderOutcome(step, names);
    orderCard.replaceChildren(
      h('div', { class: 'order-title' }, `PLAYING ${step.playing} · ORDER #${step.orderNumber} / ${DUEL_RULES.ordersPerPlaying}`),
      h('div', { class: 'order-facts' },
        h('div', { class: 'fact' }, h('span', {}, 'size'), h('b', {}, `${step.size}`), h('span', { class: 'units' }, '■'.repeat(step.size))),
        h('div', { class: 'fact' }, h('span', {}, 'ceiling'), h('b', {}, `${step.ceiling}`)),
        h('div', { class: 'fact' }, h('span', {}, 'cost'), h('b', {}, `${step.cost}`), h('span', { class: 'units' }, `3 × ${step.size}`))),
      h('p', { class: 'order-why' }, explanation.headline),
      h('p', { class: 'muted small' }, next ? `Next: playing ${next.playing} #${next.orderNumber} · size ${next.size} · ceiling ${next.ceiling}` : 'Duel finished.'),
    );
  }

  function renderRecent(cursor) {
    const shown = steps.slice(Math.max(0, cursor - 8), cursor).reverse();
    recent.replaceChildren(
      h('div', { class: 'panel-title' }, 'Recent orders'),
      h('table', { class: 'grid-table compact' },
        h('thead', {}, h('tr', {}, h('th', {}, 'P·#'), h('th', {}, 'size'), h('th', {}, 'ceil'),
          h('th', { style: { color: colors[0] } }, names[0]), h('th', { style: { color: colors[1] } }, names[1]), h('th', {}, 'winner'), h('th', {}, 'pts'))),
        h('tbody', {}, shown.length === 0 ? h('tr', {}, h('td', { colspan: 7, class: 'muted' }, 'No order resolved yet.')) :
          shown.map((step) => {
            const seat0 = seatOfBot(step.playing, 0);
            const seat1 = seatOfBot(step.playing, 1);
            const winnerIndex = step.winnerSeat === null ? null : step.winnerSeat === seat0 ? 0 : 1;
            return h('tr', {},
              h('td', {}, `${step.playing}·${step.orderNumber}`), h('td', {}, step.size), h('td', {}, step.ceiling),
              h('td', { class: step.bids[seat0].status }, answerLabel(step.bids[seat0])),
              h('td', { class: step.bids[seat1].status }, answerLabel(step.bids[seat1])),
              h('td', { style: { color: winnerIndex === null ? '' : colors[winnerIndex] } }, winnerIndex === null ? 'nobody' : `${names[winnerIndex]}${step.tieBreak ? ' (tie→A)' : ''}`),
              h('td', {}, winnerIndex === null ? '0' : `+${step.profit}`));
          }))));
  }

  function renderAtCursor() {
    const cursor = playback.cursor;
    const step = steps[cursor - 1];
    const standings = standingsAfterSteps(log, cursor);
    progress.replaceChildren(
      h('span', { class: 'identity-label' }, playback.isFinished ? 'FINISHED' : playback.isPlaying ? 'PLAYING' : 'PAUSED'),
      h('span', { class: 'progress-value' }, `${cursor} / ${steps.length}`),
      h('span', { class: 'muted small' }, playback.isFinished ? resultLine(log) : `${names[0]} ${standings[0].total} : ${standings[1].total} ${names[1]}`));
    playButton.textContent = playback.isPlaying ? '⏸ Pause' : '▶ Play';
    renderBotCard(0, step, standings[0]);
    renderBotCard(1, step, standings[1]);
    renderOrderCard(step, cursor);
    timeline.replaceChildren(renderOrderTimeline(log, cursor, colors, (target) => { playback.pause(); playback.seek(target); }));
    renderRecent(cursor);
    chart.replaceChildren(h('div', { class: 'panel-title' }, 'Score race (both playings)'), renderScoreRaceChart(log, cursor, colors, names));
  }

  playback.seek(state.step ?? 0);
  if (state.autoplay && !state.shot) playback.play();
  return () => { playback.dispose(); window.removeEventListener('keydown', onKey); };
}

/** "Taktik v2 wins 61 : 48" or "Draw 40 : 40". */
export function resultLine(log) {
  const [one, two] = log.result.totals;
  if (log.result.draw) return `Draw ${one} : ${two}`;
  const winner = log.bots[log.result.winnerIndex].name;
  return `${winner} wins ${Math.max(one, two)} : ${Math.min(one, two)}`;
}
