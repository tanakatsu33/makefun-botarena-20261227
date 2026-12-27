// Screen 5, Developer page: the bot interface (what a bot receives and returns, how to add one)
// and the JSON export and import of a full duel log.

import { BUILT_IN_BOTS, describeBotView } from '../bot-strategies.js';
import { exportDuelLogJson, exportFileName, importDuelLogJson } from '../duel-log-io.js';
import { replayLogForState } from './replay-view.js';
import { h } from '../ui-dom.js';

const EXAMPLE_BOT = `// game/src/bot-strategies.js
export function halfMarginBid(view) {
  // view: { size, ceiling, cost, capacity, ordersLeft, score, seat, ... }
  if (view.capacity < view.size) return null;   // pass
  if (view.ceiling <= view.cost) return null;   // no valid bid exists
  const margin = view.ceiling - view.cost;
  return view.cost + Math.max(1, Math.floor(margin / 2)); // integer bid
}

// then register it in BUILT_IN_BOTS:
{ id: 'half', name: 'Half', family: 'Half', version: 1,
  color: '#f472b6', bid: halfMarginBid, summary: '…' }`;

/** Mounts the developer page into `root`. */
export function mountDeveloperView(root, ctx) {
  const log = ctx.lastLog ?? replayLogForState(ctx.state);
  const exportText = exportDuelLogJson(log);

  const preview = h('textarea', { class: 'json-box', readonly: true, spellcheck: 'false', 'aria-label': 'Exported duel log' });
  preview.value = exportText;
  const importBox = h('textarea', { class: 'json-box small-box', spellcheck: 'false', placeholder: 'Paste a duel log JSON here, or choose a file…', 'aria-label': 'Duel log to import' });
  const fileInput = h('input', { type: 'file', accept: 'application/json,.json', onchange: async (event) => {
    const file = event.target.files?.[0];
    if (file) { importBox.value = await file.text(); runImport(); }
  } });
  const checksList = h('ul', { class: 'check-list' });
  const openButton = h('button', { class: 'btn primary', disabled: true }, 'Open in Replay');
  let imported = null;

  function downloadExport() {
    const url = URL.createObjectURL(new Blob([exportText], { type: 'application/json' }));
    const link = h('a', { href: url, download: exportFileName(log) });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function runImport() {
    const { log: parsed, checks } = importDuelLogJson(importBox.value);
    imported = parsed;
    checksList.replaceChildren(...checks.map((c) => h('li', { class: c.ok ? 'ok' : 'bad' }, h('b', {}, `${c.ok ? '✓' : '✗'} ${c.label}`), ` — ${c.detail}`)));
    openButton.disabled = !parsed;
  }
  openButton.addEventListener('click', () => { if (imported) ctx.update({ view: 'replay', importedLog: imported, replayStep: 1 }); });

  root.append(h('div', { class: 'dev-main' },
    h('section', { class: 'panel dev-interface' },
      h('h1', {}, 'Bot interface'),
      h('p', {}, 'A bot is a deterministic JavaScript function ', h('code', {}, 'bid(view) → integer | null'),
        '. It gets the frozen visible state of one order and returns a whole-number bid, or ', h('code', {}, 'null'), ' to pass. It never sees the other bot\'s bid.'),
      h('table', { class: 'grid-table dense' },
        h('thead', {}, h('tr', {}, h('th', {}, 'view field'), h('th', {}, 'type'), h('th', {}, 'meaning'))),
        h('tbody', {}, describeBotView().map(([name, type, meaning]) => h('tr', {}, h('td', {}, h('code', {}, name)), h('td', {}, type), h('td', {}, meaning))))),
      h('p', { class: 'small' }, h('b', {}, 'Valid bid: '), 'cost < bid ≤ ceiling and capacity ≥ size. Lowest valid bid wins; equal bids go to seat A. Winner earns bid − cost and spends size units. Anything else (a fraction, a string, a throw) counts as no bid and is logged.'),
      h('pre', { class: 'code' }, EXAMPLE_BOT),
      h('p', { class: 'small muted' }, `Built in: ${BUILT_IN_BOTS.map((b) => b.name).join(', ')}. Give a new version the same family and a higher version number to compare it on the Versions screen.`)),
    h('section', { class: 'panel dev-io' },
      h('h1', {}, 'Duel log JSON'),
      h('div', { class: 'io-row' },
        h('span', {}, h('b', {}, `${log.bots[0].name} vs ${log.bots[1].name}`), ` · seed ${log.seed} · `, h('code', {}, `#${log.logHash}`)),
        h('button', { class: 'btn primary', onclick: downloadExport }, 'Export JSON'),
        h('button', { class: 'btn', onclick: () => navigator.clipboard?.writeText(exportText) }, 'Copy')),
      preview,
      h('h2', {}, 'Import'),
      h('div', { class: 'io-row' }, fileInput, h('button', { class: 'btn', onclick: runImport }, 'Check log'), openButton),
      importBox,
      checksList),
  ));
}
