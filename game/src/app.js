// BotArena's entry module: reads the screen state from the URL query, mounts one of the five
// screens, and keeps the URL in step so any view can be reopened exactly (and screenshotted).
//
// Query: ?view=arena|replay|leaderboard|versions|developer &a=<bot id> &b=<bot id> &seed=<int>
//   &step=<0..60 arena cursor> &rstep=<1..60 replay order> &play=1 (autoplay)
//   &lseed=&lseeds= (league) &x=&y=&opp=id,id,id&vseed=&vseeds= (versions) &shot=1 (capture mode)

import { findBotById } from './bot-strategies.js';
import { parseSeed } from './random-and-hash.js';
import { mountArenaView } from './views/arena-view.js';
import { mountReplayView } from './views/replay-view.js';
import { mountLeaderboardView } from './views/leaderboard-view.js';
import { mountVersionsView } from './views/versions-view.js';
import { mountDeveloperView } from './views/developer-view.js';

const SCREENS = {
  arena: { title: 'Arena', mount: mountArenaView },
  replay: { title: 'Replay', mount: mountReplayView },
  leaderboard: { title: 'Leaderboard', mount: mountLeaderboardView },
  versions: { title: 'Versions', mount: mountVersionsView },
  developer: { title: 'Developer', mount: mountDeveloperView },
};

const DEFAULT_STATE = Object.freeze({
  view: 'arena', botOne: 'taktik-v2', botTwo: 'marge', seed: 20261227, step: 0, replayStep: 1, autoplay: true,
  leagueSeed: 1000, leagueSeeds: 10,
  versionX: 'taktik-v1', versionY: 'taktik-v2', opponents: ['sprint', 'marge', 'zufall-fix'], versionSeed: 500, versionSeeds: 8,
  shot: false, importedLog: null,
});

/** The app state a query string describes; anything missing or unknown falls back to the defaults. */
export function stateFromQuery(search) {
  const q = new URLSearchParams(search);
  const bot = (key, fallback) => (findBotById(q.get(key) ?? '') ? q.get(key) : fallback);
  const int = (key, fallback, min, max) => {
    const value = Number(q.get(key));
    return q.has(key) && Number.isInteger(value) && value >= min && value <= max ? value : fallback;
  };
  const opponents = (q.get('opp') ?? '').split(',').filter((id) => findBotById(id));
  return {
    ...DEFAULT_STATE,
    view: SCREENS[q.get('view')] ? q.get('view') : DEFAULT_STATE.view,
    botOne: bot('a', DEFAULT_STATE.botOne),
    botTwo: bot('b', DEFAULT_STATE.botTwo),
    seed: parseSeed(q.get('seed')) ?? DEFAULT_STATE.seed,
    step: int('step', DEFAULT_STATE.step, 0, 60),
    replayStep: int('rstep', DEFAULT_STATE.replayStep, 1, 60),
    autoplay: !q.has('step') || q.get('play') === '1',
    leagueSeed: parseSeed(q.get('lseed')) ?? DEFAULT_STATE.leagueSeed,
    leagueSeeds: int('lseeds', DEFAULT_STATE.leagueSeeds, 1, 100),
    versionX: bot('x', DEFAULT_STATE.versionX),
    versionY: bot('y', DEFAULT_STATE.versionY),
    opponents: opponents.length === 3 ? opponents : [...DEFAULT_STATE.opponents],
    versionSeed: parseSeed(q.get('vseed')) ?? DEFAULT_STATE.versionSeed,
    versionSeeds: int('vseeds', DEFAULT_STATE.versionSeeds, 1, 50),
    shot: q.get('shot') === '1',
  };
}

/** The query string for a state (the inverse of stateFromQuery, imported logs left out). */
export function queryFromState(state) {
  const q = new URLSearchParams({ view: state.view, a: state.botOne, b: state.botTwo, seed: String(state.seed) });
  if (state.view === 'arena' && !state.autoplay) q.set('step', String(state.step));
  if (state.view === 'replay') q.set('rstep', String(state.replayStep));
  if (state.view === 'leaderboard') { q.set('lseed', String(state.leagueSeed)); q.set('lseeds', String(state.leagueSeeds)); }
  if (state.view === 'versions') {
    q.set('x', state.versionX); q.set('y', state.versionY); q.set('opp', state.opponents.join(','));
    q.set('vseed', String(state.versionSeed)); q.set('vseeds', String(state.versionSeeds));
  }
  if (state.shot) q.set('shot', '1');
  return `?${q}`;
}

/**
 * Whether the arena keeps autoplaying after a state change: only when the change names no arena
 * cursor and stays on the same screen (moving to a cursor, or to another screen, pauses it).
 */
export function autoplayAfterUpdate(state, partial) {
  if (partial.step !== undefined) return false;
  const nextView = partial.view ?? state.view;
  return state.autoplay && nextView === state.view;
}

/** Starts the app in the page: nav, first screen, and back/forward handling. */
export function startBotArena() {
  const screenRoot = document.getElementById('screen');
  const nav = document.getElementById('nav');
  let state = stateFromQuery(location.search);
  let disposeScreen = null;
  let lastLog = null;
  document.body.classList.toggle('shot', state.shot);

  const ctx = {
    get state() { return state; },
    get lastLog() { return lastLog; },
    rememberLog(log) { lastLog = log; },
    update(partial) {
      state = { ...state, ...partial, autoplay: autoplayAfterUpdate(state, partial) };
      history.pushState(null, '', queryFromState(state));
      mountScreen();
    },
    replaceUrl(partial) {
      state = { ...state, ...partial };
      history.replaceState(null, '', queryFromState(state));
    },
  };

  function mountScreen() {
    disposeScreen?.();
    disposeScreen = null;
    screenRoot.replaceChildren();
    screenRoot.className = `screen screen-${state.view}`;
    for (const button of nav.querySelectorAll('button')) button.classList.toggle('active', button.dataset.view === state.view);
    document.title = `BotArena · ${SCREENS[state.view].title}`;
    disposeScreen = SCREENS[state.view].mount(screenRoot, ctx) ?? null;
    window.__botarenaReady = true;
  }

  nav.replaceChildren(...Object.entries(SCREENS).map(([view, screen]) => {
    const button = document.createElement('button');
    button.dataset.view = view;
    button.textContent = screen.title;
    button.addEventListener('click', () => ctx.update({ view }));
    return button;
  }));
  window.addEventListener('popstate', () => {
    state = { ...stateFromQuery(location.search), importedLog: null };
    mountScreen();
  });
  mountScreen();
}

startBotArena();
