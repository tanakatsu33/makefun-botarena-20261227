// Arena playback: a cursor over a duel's 60 resolved orders (30 per playing) with play, pause,
// step forward, step back and seek. It knows nothing about the page; the arena view listens.

/**
 * Creates a playback over `stepCount` steps (a duel's 60). The cursor counts resolved orders: 0
 * is before the first order, stepCount is the finished duel. `onChange(playback)` runs after
 * every move.
 */
export function createArenaPlayback({ stepCount, intervalMs = 650, onChange = () => {} }) {
  if (!Number.isInteger(stepCount) || stepCount < 1) throw new RangeError('createArenaPlayback needs a stepCount');
  let cursor = 0;
  let timer = null;

  const playback = {
    get cursor() { return cursor; },
    get stepCount() { return stepCount; },
    get isPlaying() { return timer !== null; },
    get isFinished() { return cursor >= stepCount; },
    seek(target) {
      cursor = Math.max(0, Math.min(stepCount, Math.trunc(target)));
      if (cursor >= stepCount) stopTimer();
      onChange(playback);
    },
    stepForward() {
      playback.pause();
      playback.seek(cursor + 1);
    },
    stepBack() {
      playback.pause();
      playback.seek(cursor - 1);
    },
    play() {
      if (timer !== null) return;
      if (cursor >= stepCount) cursor = 0;
      timer = setInterval(() => playback.seek(cursor + 1), intervalMs);
      onChange(playback);
    },
    pause() {
      if (timer === null) return;
      stopTimer();
      onChange(playback);
    },
    togglePlay() {
      if (timer === null) playback.play();
      else playback.pause();
    },
    setSpeed(ms) {
      intervalMs = ms;
      if (timer !== null) { stopTimer(); playback.play(); }
    },
    dispose() { stopTimer(); },
  };

  function stopTimer() {
    if (timer !== null) clearInterval(timer);
    timer = null;
  }
  return playback;
}
