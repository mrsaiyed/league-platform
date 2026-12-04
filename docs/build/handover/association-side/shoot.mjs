// Step 2.319: the association's own Home beside its mock, at 390 and 1280 wide. Ours is the
// public Home of one simulated school league (the practice association, made-up data only),
// seen by a visitor who signed in nowhere. Run from the repository, after `npm run build:web`:
// node docs/build/handover/association-side/shoot.mjs
// The mock's pictures come from docs/design/mocks/render.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { freePort, launch, startNext } from '../../../../tests/browser/web-browser-kit.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const sharp = createRequire(path.resolve('package.json'))('sharp');
const origin = `http://localhost:${await freePort()}`;
const server = startNext(['start', '--port', new URL(origin).port], {
  APP_ENV: 'test',
  LOCAL_DATA: 'made-up-database',
  LOCAL_SIMULATED_ASSOCIATION: 'on',
  PUBLIC_BASE_URL: origin,
});
const slug = 'association-basketball';
let browser;
try {
  // The practice association is played first: wait for its first league's Home to answer.
  const until = Date.now() + 8 * 60_000;
  for (;;) {
    if (server.child.exitCode !== null) throw new Error(`the server stopped:\n${server.output()}`);
    if (Date.now() > until) throw new Error('the association was not played in 8 minutes');
    try {
      const r = await fetch(`${origin}/${slug}`, { signal: AbortSignal.timeout(10_000) });
      await r.text();
      if (r.status === 200) break;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 1000));
  }
  browser = await launch();
  for (const [label, viewport, cap] of [
    ['390', { width: 390, height: 844 }, 9000],
    ['1280', { width: 1280, height: 800 }, 5000],
  ]) {
    const context = await browser.newContext({ viewport });
    const page = await context.newPage();
    page.setDefaultTimeout(30_000);
    await page.goto(`${origin}/${slug}`);
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    const file = path.join(here, `ours-association-home-${label}.png`);
    await page.screenshot({
      path: file,
      fullPage: true,
      clip: { x: 0, y: 0, width: viewport.width, height: Math.min(height, cap) },
    });
    fs.writeFileSync(file, await sharp(file).png({ palette: true, quality: 70 }).toBuffer());
    await context.close();
  }
} finally {
  await browser?.close();
  server.child.kill();
}
