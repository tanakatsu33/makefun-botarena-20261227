// Drives the running app in headless Chromium: arena play/step, replay stepping, and the
// developer page's export → import round trip (and a tampered log being caught).
//   node tools/serve-game.mjs 8123 &   then   node tools/smoke-test.cjs
const { createRequire } = require('node:module');
const { join } = require('node:path');

const playwrightDir = process.env.PLAYWRIGHT_DIR ?? join(process.env.HOME, 'workspace/tools/playwright-local');
const { chromium } = createRequire(join(playwrightDir, 'package.json'))('playwright');
const base = process.env.BOTARENA_URL ?? 'http://localhost:8123/';

/** Puts text in the import box as a paste would (Playwright's fill stalls on a 60 KB multi-line value). */
async function pasteIntoImportBox(text) {
  await page.locator('textarea.small-box').evaluate((box, value) => {
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
  }, text);
}

function expect(condition, message) {
  if (!condition) throw new Error(`FAILED: ${message}`);
  console.log(`ok  ${message}`);
}

let page;
(async () => {
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', (err) => problems.push(err.message));
  page.on('request', (req) => { if (!req.url().startsWith(base) && !req.url().startsWith('data:') && !req.url().startsWith('blob:')) problems.push(`network: ${req.url()}`); });
  const progress = () => page.locator('.progress-value').innerText();

  await page.goto(`${base}?view=arena&a=taktik-v2&b=marge&seed=20261227&step=0`);
  expect(await progress() === '0 / 60', 'arena opens paused at 0 / 60');
  await page.getByRole('button', { name: '▶ Play' }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: '⏸ Pause' }).click();
  const played = Number((await progress()).split(' ')[0]);
  expect(played >= 1, `play advanced the duel (${played} orders)`);
  await page.getByRole('button', { name: 'Step ▶' }).click();
  expect(await progress() === `${played + 1} / 60`, 'step forward adds one order');
  await page.getByRole('button', { name: '◀ Step' }).click();
  await page.getByRole('button', { name: '◀ Step' }).click();
  expect(await progress() === `${played - 1} / 60`, 'step back removes orders');
  const arenaHash = await page.getByTestId('log-hash').innerText();

  await page.goto(`${base}?view=replay&a=taktik-v2&b=marge&seed=20261227&rstep=1`);
  expect(await page.getByTestId('log-hash').innerText() === arenaHash, `replay from the seed shows the same hash ${arenaHash}`);
  await page.keyboard.press('ArrowRight');
  expect((await page.locator('.progress-value').innerText()) === 'P1 · #2', 'replay steps with the arrow key');

  await page.goto(`${base}?view=developer&a=taktik-v2&b=marge&seed=20261227`);
  const exported = await page.locator('textarea.json-box').first().inputValue();
  await pasteIntoImportBox(exported);
  await page.getByRole('button', { name: 'Check log' }).click();
  const checks = await page.locator('.check-list li').allInnerTexts();
  expect(checks.length === 5 && checks.every((t) => t.startsWith('✓')), `exported log imports with every check passing (${checks.length})`);
  await page.getByRole('button', { name: 'Open in Replay' }).click();
  expect((await page.locator('.import-chip').count()) === 1, 'imported log opens in the replay');
  expect(await page.getByTestId('log-hash').innerText() === arenaHash, 'imported replay keeps the hash');

  const tampered = JSON.parse(exported);
  const step = tampered.playings[0].steps.find((s) => s.winnerSeat);
  step.bids[step.winnerSeat].bid = step.ceiling + 5;
  await page.goto(`${base}?view=developer`);
  await pasteIntoImportBox(JSON.stringify(tampered));
  await page.getByRole('button', { name: 'Check log' }).click();
  const tamperedChecks = await page.locator('.check-list li.bad').allInnerTexts();
  expect(tamperedChecks.some((t) => t.includes('Rules re-applied')) && tamperedChecks.some((t) => t.includes('Log hash')), 'a tampered bid fails the hash and rules checks');

  await browser.close();
  expect(problems.length === 0, `no page errors or network requests${problems.length ? `: ${problems.join('; ')}` : ''}`);
})().catch(async (err) => {
  console.error(err.message.split('\n')[0]);
  await page?.screenshot({ path: '/tmp/botarena-smoke-failure.png' }).catch(() => {});
  process.exit(1);
});
