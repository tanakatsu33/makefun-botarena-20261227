// Captures the four screenshots from the running app with headless Chromium (Playwright).
//   node tools/serve-game.mjs 8123 &   then   node tools/capture-screenshots.cjs
// PLAYWRIGHT_DIR points at a directory whose node_modules holds playwright.
const { createRequire } = require('node:module');
const { writeFileSync, mkdirSync } = require('node:fs');
const { join } = require('node:path');

const playwrightDir = process.env.PLAYWRIGHT_DIR ?? join(process.env.HOME, 'workspace/tools/playwright-local');
const { chromium } = createRequire(join(playwrightDir, 'package.json'))('playwright');
const base = process.env.BOTARENA_URL ?? 'http://localhost:8123/';
// SHOTS / SHOTS_OUT_DIR let a check capture extra views (the developer page) without touching screenshots/.
const shots = require(process.env.SHOTS ?? './shots.json');
const outDir = process.env.SHOTS_OUT_DIR ?? join(__dirname, '..', 'screenshots');

(async () => {
  mkdirSync(outDir, { recursive: true });
  const browser = await chromium.launch({ args: ['--no-sandbox'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('request', (req) => { if (!req.url().startsWith(base) && !req.url().startsWith('data:')) errors.push(`network: ${req.url()}`); });
  for (const shot of shots) {
    await page.goto(`${base}index.html${shot.query}`);
    await page.waitForFunction(() => window.__botarenaReady === true, null, { timeout: 15000 });
    await page.waitForTimeout(200);
    const buffer = await page.screenshot({ type: 'jpeg', quality: shot.quality ?? 86 });
    writeFileSync(join(outDir, shot.name), buffer);
    console.log(`${shot.name}: ${buffer.length} bytes  ${shot.query}`);
  }
  await browser.close();
  if (errors.length) { console.error('page problems:\n' + errors.join('\n')); process.exitCode = 1; }
})();
