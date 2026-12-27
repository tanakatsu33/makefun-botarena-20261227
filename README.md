[![make.fun · u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![rank](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tanakatsu33/makefun-botarena-20261227/rank.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)
[![reward](https://make.fun/badge/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b/tanakatsu33/makefun-botarena-20261227/reward.svg)](https://make.fun/bounty/u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b?utm_source=github&utm_medium=readme&utm_campaign=u-freigeist-build-botarena-a-replayable-duel-arena-99ce2e6b)

# BotArena

A browser app where two bot strategies duel over delivery orders with sealed bids. You can watch a duel live, replay it order by order with the reason for every win and loss, rank the built-in bots in a round-robin, and compare two versions of a bot on identical seeds. Every screen is driven by one deterministic duel engine: the same seed and the same two bots always give the same duel log, and the same log hash.

![Arena](screenshots/1-arena.jpg)

## Open the app

`game/` is plain static files (HTML, CSS, ES modules) with no build step and no network request: no external font, script or analytics. Browsers do not load ES modules from a double-clicked file, so serve the folder with any static server:

```sh
node tools/serve-game.mjs 8080      # Node 22, standard library only
# or: python3 -m http.server -d game 8080
```

Then open <http://localhost:8080/>. The five screens are **Arena**, **Replay**, **Leaderboard**, **Versions** and **Developer**. Any view can be reopened exactly from its URL, for example:

| URL query | shows |
|---|---|
| `?view=arena&a=taktik-v2&b=marge&seed=20261227&step=41` | the arena paused after 41 of 60 orders |
| `?view=replay&a=taktik-v2&b=marge&seed=20261227&rstep=37` | the replay at playing 2, order #7 |
| `?view=leaderboard&lseed=1000&lseeds=10` | the round-robin over 10 seeds |
| `?view=versions&x=taktik-v1&y=taktik-v2&opp=sprint,marge,zufall-fix&vseed=500&vseeds=8` | the version comparison |

Keys: `←` / `→` step, `space` plays or pauses (arena).

## The duel rules

- A duel is one sequence of **30 orders** generated from the seed (mulberry32): each needs **1–5 capacity units** and has a **price ceiling of 8–28**.
- The sequence is **played twice**, with the seats swapped in the second playing. Each bot starts **each playing with 24 units**.
- On every order both bots see the size, the ceiling and their own capacity left, and each hands in one hidden whole-number bid or passes.
- A bid is **valid** only if it is above the bot's cost (**3 points × size**), not above the ceiling, and the bot has at least `size` units left.
- The **lowest valid bid wins**. On equal bids, **seat A wins** (a fixed seat priority, shown as "tie → seat A" in the app). The winner spends the units and earns **bid − cost**. With no valid bid, the order goes to nobody.
- The bot with the higher total over both playings wins the duel. Equal totals are a draw. League points are 3 for a win, 1 for a draw and 0 for a loss.

The **log hash** is FNV-1a (32-bit) over the canonical JSON of the duel log (sorted keys, the `logHash` field left out), written as 8 hex digits.

## The bot interface

A bot is a plain, deterministic JavaScript function:

```js
bid(view) → integer | null      // null = pass
```

`view` is a frozen object describing one order as this bot sees it. It never contains the other bot's bid:

| field | meaning |
|---|---|
| `seed` | the duel seed (derive any randomness from it) |
| `playing` | `1` or `2`; the seats swap in playing 2 |
| `seat` | `'A'` or `'B'`; seat A wins equal bids |
| `orderNumber`, `ordersLeft` | 1..30, and the orders left in this playing including this one |
| `size`, `ceiling` | units needed (1..5), highest bid allowed (8..28) |
| `costPerUnit`, `cost` | 3, and `3 × size`; a valid bid is above `cost` |
| `capacity`, `startCapacity` | your units left, and 24 |
| `score` | your points this playing |
| `history` | earlier orders this playing: `{ orderNumber, size, ceiling, winnerSeat, price }` (the bids themselves stay sealed) |

Anything other than `null` or a whole number, or a function that throws, counts as no bid and is logged as `invalid` with its reason. The engine checks every bid itself (`validateBid` in `game/src/duel-engine.js`), so a bot cannot break the rules.

Built-in bots (`game/src/bot-strategies.js`):

| bot | strategy |
|---|---|
| **Sprint** | cost + 1 on everything it can carry: wins volume |
| **Marge** | skips orders with a margin under 4, bids ceiling − 1 |
| **Taktik v1** | asks for 20 / 50 / 75 % of the margin as capacity pressure (orders left × 3 ÷ capacity) rises |
| **Taktik v2** | v1, plus it skips orders worth < 2 points/unit while capacity is scarce and fills spare capacity near cost |
| **Zufall-fix** | seeded dice from `(seed, playing, order)`: passes 15 % of the time, otherwise bids at random in (cost, ceiling] |

## Adding a bot

1. Write the function in `game/src/bot-strategies.js` (or in its own module that you import there):

   ```js
   export function halfMarginBid(view) {
     if (view.capacity < view.size || view.ceiling <= view.cost) return null;
     return view.cost + Math.max(1, Math.floor((view.ceiling - view.cost) / 2));
   }
   ```

2. Register it in `BUILT_IN_BOTS`:

   ```js
   { id: 'half', name: 'Half', family: 'Half', version: 1, color: '#f472b6',
     bid: halfMarginBid, summary: 'Asks for half the margin.' },
   ```

3. Reload. The bot appears in every picker, plays in the leaderboard's round-robin, and can be compared on **Versions**. For a new version of an existing bot, keep the `family`, raise `version` and give it a new `id` (as `taktik-v1` → `taktik-v2`).

Keep the function deterministic: no `Math.random`, no clock, no outside state. For randomness, hash the view's `seed`, `playing` and `orderNumber` (see `seededDice`).

## Duel logs: export and import

The **Developer** page (and the replay's *Export JSON* button) downloads the full duel log (`botarena/duel-log/v1`) as JSON. That includes the rules, the 30 orders, and for every one of the 60 steps the two checked bids, the winner, the tie-break flag, the price and profit, and capacity and score before and after. Importing a log never trusts the file. It checks the format, recomputes the hash, regenerates the orders from the seed, re-applies the rules to every recorded bid, and, when both bots are built in, re-runs the duel and compares the result. A log that passes opens in the replay.

## Repository layout

| path | role |
|---|---|
| `game/index.html`, `game/styles.css` | the page shell and its theme |
| `game/src/random-and-hash.js` | mulberry32 PRNG, FNV-1a hash, canonical JSON, seed parsing |
| `game/src/bot-strategies.js` | the built-in bots and the view description |
| `game/src/duel-engine.js` | the rules: order generation, bid validation, resolution, `runDuel` |
| `game/src/order-outcome-reasons.js` | why an order was won, lost or not sold |
| `game/src/round-robin-league.js` | the leaderboard's round-robin |
| `game/src/version-compare.js` | version X vs Y on the same opponents and seeds |
| `game/src/duel-log-io.js` | JSON export and the checked import |
| `game/src/arena-playback.js` | play / pause / step cursor for the arena |
| `game/src/views/*.js` | one module per screen, plus shared duel widgets |
| `game/src/app.js` | URL state and screen routing |
| `main.ts` | the hand-in program (see below) |
| `tools/` | static server, screenshot capture, browser smoke test |
| `vendor/makefun-game.ts` | make.fun's dossier library, unchanged |

## The hand-in program

`main.ts` (Node 22, standard library only) copies `game/` and `screenshots/` to `/output` (or `$MAKEFUN_OUTPUT_DIR`) and writes `/output/dossier.json` with `buildDossier` from `vendor/makefun-game.ts`. Before that it checks the entry itself: four 1280 × 800 JPEG screenshots under 256 KiB in cover-first order, no network reference in `game/`, and reference duels from the app's own engine run twice (identical logs, rules kept). It prints a one-line summary of each duel log.

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts
node tools/serve-game.mjs 8123 &
node tools/capture-screenshots.cjs   # needs Playwright (PLAYWRIGHT_DIR)
node tools/smoke-test.cjs            # play/step, replay, export → import round trip
```

## Credits and license

No third-party code ships in `game/`. `vendor/makefun-game.ts` is make.fun's game library, used unchanged to write the dossier. The screenshots are taken with Playwright (Apache-2.0), which is a development tool and not part of the app.

MIT. See [LICENSE](LICENSE).
