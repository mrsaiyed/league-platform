// Renders the mock screens of steps 2.270 and 2.351 to small PNGs in ./pictures.
// Run from the repository: node docs/design/mocks/render.mjs
// Opens only these local files; no server, no network.
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const here = path.dirname(fileURLToPath(import.meta.url));
const shots = [
  ['type-question', 390],
  ['preset-summary', 390],
  ['settings-sections-phone', 390],
  ['settings-sections', 1280],
  ['setup-divisions', 390],
  ['team-color', 390],
  ['comparison', 1280],
  ['association-home', 390],
  ['association-home', 1280],
  ['team-place', 390],
  ['divisions-proposal', 390],
  ['divisions-proposal', 1280],
  ['division-check', 390],
  ['schedule-travel', 390],
];
const browser = await chromium.launch({
  executablePath: process.env.BROWSER_EXECUTABLE || undefined,
});
try {
  for (const [name, width] of shots) {
    const page = await browser.newPage({ viewport: { width, height: 844 }, deviceScaleFactor: 1 });
    await page.route('**/*', (route) =>
      route.request().url().startsWith('file:') ? route.continue() : route.abort(),
    );
    await page.goto(pathToFileURL(path.join(here, `${name}.html`)).href, { waitUntil: 'load' });
    await page.screenshot({
      path: path.join(here, 'pictures', `${name}-${width}.png`),
      fullPage: true,
    });
    await page.close();
  }
} finally {
  await browser.close();
}
