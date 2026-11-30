// The parts of scripts/page-size-budget.mjs that can be tested by themselves
// (tests/page-size-budget.test.mjs): the public-page size budget (T8 §8, T-161, step 2.99,
// T-542, T-732). The code a browser is sent for a public page is under about 200 KB; we count it
// compressed (gzip, as it travels), the 3D trophy excepted (T-102).

/** The budget, in bytes compressed. */
export const BUDGET_BYTES = 200 * 1024;

/**
 * Which built pages are public pages, and so under the budget: a league's own public site
 * (`/[league]/(site)/...`) and the platform's open pages. Keys are as in
 * apps/web/.next/app-path-routes-manifest.json.
 */
export const isPublicPage = (key) =>
  key.endsWith('/page') &&
  (key.startsWith('/[league]/(site)/') ||
    // Every page of signing in and signing up, now and added later (M7).
    /^\/\(platform\)\/(?:signin|signup)(?:\/|$)/.test(key) ||
    [
      '/(platform)/page',
      '/(platform)/privacy/page',
      '/(platform)/terms/page',
      '/(platform)/account/confirm/page',
      '/[league]/invitation/page',
      '/_not-found/page',
    ].includes(key));

/** The script files a page's client manifest says it loads (its entry files). */
export function entryFiles(manifestText) {
  const files = new Set();
  const found = manifestText.match(/"entryJSFiles":(\{[^}]*\})/);
  if (!found) return null;
  for (const list of Object.values(JSON.parse(found[1]))) for (const file of list) files.add(file);
  return [...files];
}

/** Sizes in KB, one decimal. */
export const kb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Judges each page: `pages` is a list of { address, files: [{ file, bytes }] }, bytes
 * compressed. `allowed` is the list in scripts/page-size-budget-allow.json: a page over the
 * budget that the lead has parked may weigh up to its own ceiling until its reviewBy day
 * (YYYY-MM-DD, compared with `today`); heavier than the ceiling, after that day, or with an
 * exception that is no longer needed, it fails. Returns { failed, lines }.
 */
export function judgePages(
  pages,
  allowed = [],
  today = new Date().toISOString().slice(0, 10),
  budget = BUDGET_BYTES,
) {
  const lines = [];
  let failed = false;
  const used = new Set();
  for (const { address, files } of pages) {
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    const exception = allowed.find((a) => a.address === address);
    if (exception) used.add(exception);
    if (total <= budget) {
      lines.push(`Within budget: ${address} sends ${kb(total)} of ${kb(budget)}.`);
      continue;
    }
    const ceiling = exception ? exception.ceilingKB * 1024 : 0;
    if (exception && total <= ceiling && exception.reviewBy >= today) {
      lines.push(
        `Over budget, allowed until ${exception.reviewBy}: ${address} sends ${kb(total)} ` +
          `(its ceiling ${kb(ceiling)}, the budget ${kb(budget)}). Written ${exception.written}: ${exception.reason}`,
      );
      continue;
    }
    failed = true;
    const biggest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3);
    const parked = !exception
      ? ''
      : total > ceiling
        ? ` It has grown past its ceiling of ${kb(ceiling)} in scripts/page-size-budget-allow.json.`
        : ` Its exception in scripts/page-size-budget-allow.json was to be looked at again by ${exception.reviewBy}.`;
    lines.push(
      `FAILED: the public page ${address} sends ${kb(total)} of code to the browser ` +
        `(compressed), over its budget of ${kb(budget)} (T-161). The largest files: ` +
        `${biggest.map((f) => `${f.file} ${kb(f.bytes)}`).join(', ')}.${parked}`,
    );
  }
  for (const exception of allowed) {
    const page = pages.find((p) => p.address === exception.address);
    const under = page && page.files.reduce((sum, f) => sum + f.bytes, 0) <= budget;
    if (used.has(exception) && !under) continue;
    failed = true;
    lines.push(
      `FAILED: the exception for ${exception.address} in scripts/page-size-budget-allow.json ` +
        `is no longer needed (${page ? 'the page is within budget' : 'there is no such public page'}); remove it.`,
    );
  }
  return { failed, lines };
}
