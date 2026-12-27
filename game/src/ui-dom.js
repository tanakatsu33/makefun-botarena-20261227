// Small DOM helpers shared by the screens: element creation, bot pickers and number formatting.

/** Creates an element: h('div', { class: 'x', onclick }, 'text', child). Null children are skipped. */
export function h(tag, attributes = {}, ...children) {
  const element = document.createElement(tag);
  for (const [key, value] of Object.entries(attributes ?? {})) {
    if (value === undefined || value === null || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') element.addEventListener(key.slice(2), value);
    else if (key === 'style' && typeof value === 'object') Object.assign(element.style, value);
    else if (key === 'value') element.value = value;
    else element.setAttribute(key, value === true ? '' : String(value));
  }
  for (const child of children.flat(Infinity)) {
    if (child === null || child === undefined || child === false) continue;
    element.append(child instanceof Node ? child : document.createTextNode(String(child)));
  }
  return element;
}

/** A <select> of bots with `selectedId` chosen; `onPick(id)` on change. */
export function botPicker(bots, selectedId, onPick, label) {
  return h('select', { 'aria-label': label, onchange: (event) => onPick(event.target.value) },
    bots.map((bot) => h('option', { value: bot.id, selected: bot.id === selectedId }, bot.name)));
}

/** A labelled control group for the toolbar. */
export function field(label, control) {
  return h('label', { class: 'field' }, h('span', { class: 'field-label' }, label), control);
}

/** Signed number with one decimal at most: +3, −1.5, 0. */
export function formatSigned(value, digits = 1) {
  const rounded = Number(value.toFixed(digits));
  if (rounded === 0) return '0';
  const text = Math.abs(rounded).toFixed(Number.isInteger(rounded) ? 0 : digits);
  return rounded > 0 ? `+${text}` : `−${text}`;
}

/** The colour a duel paints bot 1 or bot 2 with: its own, or slate when both sides are one bot. */
export function duelSideColors(log, findBot) {
  const one = findBot(log.bots[0].id)?.color ?? '#f59e0b';
  let two = findBot(log.bots[1].id)?.color ?? '#a78bfa';
  if (log.bots[0].id === log.bots[1].id) two = '#94a3b8';
  return [one, two];
}

/** The big seed + log-hash band shown on the arena and the replay. */
export function seedAndHashBand(log, extra) {
  return h('div', { class: 'identity-band' },
    h('div', { class: 'identity-item' }, h('span', { class: 'identity-label' }, 'SEED'), h('span', { class: 'identity-value', 'data-testid': 'seed' }, String(log.seed))),
    h('div', { class: 'identity-item' }, h('span', { class: 'identity-label' }, 'LOG HASH'), h('span', { class: 'identity-value hash', 'data-testid': 'log-hash' }, `#${log.logHash}`)),
    extra ?? null);
}
