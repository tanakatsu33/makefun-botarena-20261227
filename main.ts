// BotArena's hand-in program (Node 22, standard library only).
//
// 1. Copies game/ (the static BotArena app) and screenshots/ into the output directory.
// 2. Checks what is specific to this entry: the four screenshots (count, format, size, pixels),
//    that no game file points at the network, and that the real duel engine in game/src is
//    deterministic and keeps the rules on a few reference duels (printing a short log summary).
// 3. Writes dossier.json with make.fun's buildDossier from vendor/makefun-game.ts, unchanged.
//
// Output goes to /output, or to $MAKEFUN_OUTPUT_DIR for a local run:
//   MAKEFUN_OUTPUT_DIR=out node main.ts
// Only step 1 and step 3 write files, so two runs write the same bytes.

import { cpSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const repoDir = fileURLToPath(new URL('.', import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

/** The gate's caps (reference/gate.json of the house template). */
const GATE_CAPS: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
/** The screenshot names, cover first, as tools/shots.json (the capture list) gives them. */
const EXPECTED_SCREENSHOTS: string[] = (JSON.parse(readFileSync(join(repoDir, 'tools/shots.json'), 'utf8')) as Array<{ name: string }>).map((s) => s.name);
const SCREENSHOT_SIZE = { width: 1280, height: 800 };
/** The leaderboard run main.ts repeats to check the league is deterministic too. */
const REFERENCE_LEAGUE = { baseSeed: 1000, seedCount: 10 };
const REFERENCE_DUELS: Array<[string, string, number]> = [
  ['taktik-v2', 'marge', 20261227],
  ['sprint', 'zufall-fix', 1],
  ['taktik-v1', 'taktik-v2', 500],
];

type CheckResult = { name: string; ok: boolean; lines: string[] };
type Seat = 'A' | 'B';
type CheckedBid = { bid: number | null; status: 'valid' | 'invalid' | 'pass'; reason: string };
/** One step of a duel log, as game/src/duel-engine.js writes it. */
type DuelStep = {
  playing: number; orderNumber: number; size: number; ceiling: number; cost: number;
  bids: Record<Seat, CheckedBid>; winnerSeat: Seat | null; tieBreak: boolean; price: number | null; profit: number;
  capacityBefore: Record<Seat, number>; capacityAfter: Record<Seat, number>; scoreAfter: Record<Seat, number>;
};

/** The rule breaks in one duel log's steps: invalid winning bids, negative capacity, a playing not starting at 24. */
function countRuleBreaks(steps: DuelStep[], startCapacity: number): number {
  return steps.filter((s) => {
    const winnerBid = s.winnerSeat ? s.bids[s.winnerSeat] : null;
    const badWinner = winnerBid !== null && !(winnerBid.bid! > s.cost && winnerBid.bid! <= s.ceiling && s.capacityBefore[s.winnerSeat!] >= s.size);
    const badStart = s.orderNumber === 1 && (s.capacityBefore.A !== startCapacity || s.capacityBefore.B !== startCapacity);
    return badWinner || badStart || s.capacityAfter.A < 0 || s.capacityAfter.B < 0;
  }).length;
}

/** Copies game/ and screenshots/ into the output directory, replacing any earlier copy. */
function copyAppToOutput(): void {
  mkdirSync(outputDir, { recursive: true });
  for (const dir of ['game', 'screenshots']) {
    rmSync(join(outputDir, dir), { recursive: true, force: true });
    cpSync(join(repoDir, dir), join(outputDir, dir), { recursive: true });
  }
}

/** Width and height of a PNG (IHDR) or a baseline/progressive JPEG (first SOFn marker), or null. */
function imageDimensions(bytes: Buffer): { width: number; height: number; format: string } | null {
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20), format: 'PNG' };
  }
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1]!;
    const length = bytes.readUInt16BE(offset + 2);
    const isStartOfFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isStartOfFrame) return { width: bytes.readUInt16BE(offset + 7), height: bytes.readUInt16BE(offset + 5), format: 'JPEG' };
    offset += 2 + length;
  }
  return null;
}

/** The four screenshots: expected names in cover-first order, JPEG/PNG, ≤ 256 KiB, 1280 × 800. */
function checkScreenshots(): CheckResult {
  const dir = join(repoDir, 'screenshots');
  const names = readdirSync(dir).filter((n) => !n.startsWith('.')).sort();
  const lines: string[] = [];
  let ok = names.length >= 3 && names.length <= 4;
  lines.push(`${names.length} screenshots (gate: 3 to 4), cover ${names[0] ?? 'none'}`);
  if (names.join(',') !== EXPECTED_SCREENSHOTS.join(',')) {
    ok = false;
    lines.push(`expected ${EXPECTED_SCREENSHOTS.join(', ')}`);
  }
  for (const name of names) {
    const bytes = readFileSync(join(dir, name));
    const size = imageDimensions(bytes);
    const fits = size !== null && size.width === SCREENSHOT_SIZE.width && size.height === SCREENSHOT_SIZE.height
      && bytes.length <= GATE_CAPS.screenshots!.max_bytes!;
    ok &&= fits;
    lines.push(`${fits ? 'ok ' : 'BAD'} ${name}: ${size ? `${size.format} ${size.width}×${size.height}` : 'not PNG/JPEG'}, ${bytes.length} bytes`);
  }
  return { name: 'screenshots', ok, lines };
}

/** Every file under a directory, as paths relative to it. */
function listFiles(dir: string, prefix = ''): string[] {
  return readdirSync(join(dir, prefix), { withFileTypes: true }).flatMap((entry) => {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    return entry.isDirectory() ? listFiles(dir, rel) : [rel];
  });
}

/** No src/href/import/url() in game/ names an http(s) or protocol-relative address. */
function checkNoNetworkReferences(): CheckResult {
  const gameDir = join(repoDir, 'game');
  const pattern = /(?:\b(?:src|href)\s*=\s*["']?|\bfrom\s*["']|\bimport\s*\(\s*["']|url\(\s*["']?|@import\s+["'])(?:https?:)?\/\//gi;
  const offenders: string[] = [];
  const files = listFiles(gameDir);
  for (const rel of files.filter((f) => ['.html', '.js', '.css'].includes(extname(f)))) {
    const text = readFileSync(join(gameDir, rel), 'utf8');
    for (const match of text.matchAll(pattern)) offenders.push(`${rel}: ${match[0]}`);
  }
  const bytes = files.reduce((sum, rel) => sum + statSync(join(gameDir, rel)).size, 0);
  return {
    name: 'offline',
    ok: offenders.length === 0,
    lines: [`${files.length} files in game/, ${bytes} bytes; ${offenders.length} network references`, ...offenders],
  };
}

/**
 * Loads the app's own duel engine and runs the reference duels twice: the logs must be identical,
 * and each must keep the rules (2 × 30 orders, seats swapped in playing 2, every playing starting
 * at 24 units, capacities never below 0, winners' bids valid, totals = sum of profits). Prints a
 * one-line summary per duel, then runs the leaderboard's round-robin twice and compares hashes.
 */
async function checkDuelEngine(): Promise<CheckResult> {
  const gameModule = (name: string) => import(pathToFileURL(join(repoDir, 'game/src', name)).href);
  const engine = await gameModule('duel-engine.js');
  const bots = await gameModule('bot-strategies.js');
  const league = await gameModule('round-robin-league.js');
  const lines: string[] = [];
  let ok = true;
  for (const [idOne, idTwo, seed] of REFERENCE_DUELS) {
    const first = engine.runDuel(bots.findBotById(idOne), bots.findBotById(idTwo), seed);
    const second = engine.runDuel(bots.findBotById(idOne), bots.findBotById(idTwo), seed);
    const deterministic = JSON.stringify(first) === JSON.stringify(second) && engine.hashDuelLog(first) === first.logHash;
    const steps = engine.flattenDuelSteps(first) as DuelStep[];
    const ruleBreaks = countRuleBreaks(steps, engine.DUEL_RULES.startCapacity);
    const seatsSwapped = first.playings[0].seats.A === 0 && first.playings[1].seats.A === 1;
    const profitSum = steps.reduce((sum, s) => sum + (s.winnerSeat ? s.profit : 0), 0);
    const totalsAddUp = profitSum === first.result.totals[0] + first.result.totals[1];
    const unsold = steps.filter((s) => s.winnerSeat === null).length;
    const ties = steps.filter((s) => s.tieBreak).length;
    const duelOk = deterministic && steps.length === 60 && ruleBreaks === 0 && seatsSwapped && totalsAddUp;
    ok &&= duelOk;
    const winner = first.result.draw ? 'draw' : `${first.bots[first.result.winnerIndex].name} wins`;
    lines.push(`${duelOk ? 'ok ' : 'BAD'} seed ${seed} ${first.bots[0].name} vs ${first.bots[1].name}: #${first.logHash}, `
      + `${first.result.totals.join(':')} (${winner}), ${unsold} unsold, ${ties} seat-A ties${deterministic ? '' : ', NOT deterministic'}`);
  }
  const runLeague = () => league.runRoundRobinLeague(bots.BUILT_IN_BOTS, REFERENCE_LEAGUE.baseSeed, REFERENCE_LEAGUE.seedCount);
  const leagueRun = runLeague();
  const leagueRepeats = runLeague().leagueHash === leagueRun.leagueHash;
  ok &&= leagueRepeats;
  const leader = leagueRun.rows[0];
  lines.push(`${leagueRepeats ? 'ok ' : 'BAD'} league seeds ${REFERENCE_LEAGUE.baseSeed}×${REFERENCE_LEAGUE.seedCount}: ${leagueRun.duelCount} duels, `
    + `#${leagueRun.leagueHash}, leader ${leader.bot.name} ${leader.points} pts (${leader.wins}-${leader.draws}-${leader.losses})`);
  return { name: 'duel engine', ok, lines };
}

/** Writes dossier.json with buildDossier; a refusal is printed with the cap that refused. */
function writeDossier(): boolean {
  try {
    const dossier = buildDossier(outputDir, GATE_CAPS);
    writeFileSync(join(outputDir, 'dossier.json'), dossier);
    console.log(`dossier.json: ${dossier.length} bytes`);
    return true;
  } catch (err) {
    if (!(err instanceof DossierError)) throw err;
    console.error(`main.ts: no dossier.json written (${err.limit ?? 'rule'}): ${err.message}`);
    return false;
  }
}

async function main(): Promise<void> {
  copyAppToOutput();
  const checks = [checkScreenshots(), checkNoNetworkReferences()];
  try {
    checks.push(await checkDuelEngine());
  } catch (err) {
    checks.push({ name: 'duel engine', ok: false, lines: [`could not load game/src: ${(err as Error).message}`] });
  }
  for (const check of checks) {
    console.log(`[${check.ok ? 'pass' : 'FAIL'}] ${check.name}`);
    for (const line of check.lines) console.log(`       ${line}`);
  }
  const dossierWritten = writeDossier();
  if (!dossierWritten || checks.some((c) => !c.ok)) process.exitCode = 1;
}

await main();
