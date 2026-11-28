// The parts of scripts/dependency-scan.mjs that can be tested by themselves
// (tests/dependency-scan.test.mjs): what `npm audit --json` said, judged by T-536.
//
// T-536 (step 2.99): the scan fails on a moderate or worse advisory in a package that is
// shipped (a production dependency of the root workspaces, the web app and the worker among
// them, or of apps/varsity-hosted, which has its own lockfile). An advisory in a package
// only the test and build tools use (a dev dependency) is listed and does not fail. The fix is the
// newest patch of the package's line, taken by hand (T-283, record 079), never
// `npm audit fix`.
//
// T-541 (step 2.99): a dev dependency whose own code ends up in what is served counts as
// shipped (BUILT_IN). An advisory the lead has looked at and parked is an exception in
// scripts/dependency-scan-allow.json, with its reason, the day it was written and the day it
// must be looked at again; after that day it fails again by itself, and an exception that
// matches nothing any more fails too, so the list cannot go stale.

/** The severities that fail the scan when the package is shipped. */
export const FAILING = ['moderate', 'high', 'critical'];

/**
 * Dev dependencies of each place whose code is in what is served, so they count as shipped
 * (T-541). Found by reading apps/varsity-hosted's built output (dist/, 2026-11-28): vinext's
 * own runtime is in the built worker; @vercel/og, satori and fflate (which vinext brings) are
 * not, because the app makes no images (no `next/og`). If the app starts to, add them here.
 */
export const BUILT_IN = {
  'apps/varsity-hosted': ['vinext'],
};

/** What one audit entry says, in a line: its advisories' titles and addresses. */
function advisories(entry) {
  const own = (entry.via ?? []).filter((v) => typeof v === 'object' && v !== null);
  const through = (entry.via ?? []).filter((v) => typeof v === 'string');
  const words = own.map((v) => `${v.title ?? 'an advisory'}${v.url ? ` (${v.url})` : ''}`);
  if (through.length) words.push(`through ${through.join(', ')}`);
  return words.join('; ') || 'no detail given';
}

/** Why an audit's output cannot be judged, or null when it can. */
function unreadable(audit) {
  if (audit === null || typeof audit !== 'object') return 'printed nothing that could be read';
  if (audit.error) return `stopped: ${audit.error.summary ?? audit.error.code ?? 'an error'}`;
  if (!audit.vulnerabilities || typeof audit.vulnerabilities !== 'object')
    return 'printed no list of vulnerabilities';
  return null;
}

/**
 * Judges the audits of each place. `places` is a list of { place, all, shipped }: `all` is
 * the parsed output of `npm audit --json`, `shipped` of `npm audit --json --omit=dev`, in the
 * same folder. `allowed` is the list in scripts/dependency-scan-allow.json, `today` a date
 * written YYYY-MM-DD. Returns { failed, lines }: failed when a shipped package has a moderate
 * or worse advisory that is not an exception in date, when an exception matches nothing, or
 * when an audit could not be read; lines say what was found, in plain words.
 */
export function judgeAudits(places, allowed = [], today = new Date().toISOString().slice(0, 10)) {
  const lines = [];
  let failed = false;
  const used = new Set();
  for (const { place, all, shipped } of places) {
    const problem = unreadable(all) ?? unreadable(shipped);
    if (problem) {
      failed = true;
      lines.push(`FAILED: the audit of ${place} ${problem}, so nothing there was checked.`);
      for (const exception of allowed) if (exception.place === place) used.add(exception);
      continue;
    }
    const builtIn = BUILT_IN[place] ?? [];
    const isShipped = (name) =>
      Object.hasOwn(shipped.vulnerabilities, name) || builtIn.includes(name);
    const bad = Object.entries(all.vulnerabilities)
      .filter(([name, entry]) => isShipped(name) && FAILING.includes(entry.severity))
      .sort(([a], [b]) => a.localeCompare(b));
    let failedHere = false;
    for (const [name, entry] of bad) {
      const why = Object.hasOwn(shipped.vulnerabilities, name)
        ? 'ships it'
        : 'ships its code although it is a build tool (T-541)';
      const exception = allowed.find((a) => a.place === place && a.package === name);
      if (exception) used.add(exception);
      if (exception && exception.reviewBy >= today) {
        lines.push(
          `Allowed until ${exception.reviewBy}: ${name} (${entry.severity}) in ${place}, ` +
            `${advisories(entry)}. Written ${exception.written}: ${exception.reason}`,
        );
        continue;
      }
      failed = true;
      failedHere = true;
      const late = exception
        ? ` Its exception in scripts/dependency-scan-allow.json was to be looked at again by ${exception.reviewBy}.`
        : '';
      lines.push(
        `FAILED: ${name} has a ${entry.severity} advisory and ${place} ${why}: ` +
          `${advisories(entry)}. Move it to the newest patch release of its line by hand and ` +
          `make the lockfile again (T-283); never run npm audit fix.${late}`,
      );
    }
    const judged = new Set(bad.map(([name]) => name));
    const listed = Object.entries(all.vulnerabilities)
      .filter(([name]) => !judged.has(name))
      .sort(([a], [b]) => a.localeCompare(b));
    for (const [name, entry] of listed) {
      lines.push(
        `Listed, not failing: ${name} (${entry.severity}) in ${place}, ` +
          `${isShipped(name) ? 'shipped but below moderate' : 'a dev dependency only (test and build tools)'}: ` +
          `${advisories(entry)}.`,
      );
    }
    if (!failedHere) lines.push(`Passed: no moderate or worse advisory in what ${place} ships.`);
  }
  for (const exception of allowed) {
    if (used.has(exception)) continue;
    failed = true;
    lines.push(
      `FAILED: the exception for ${exception.package} in ${exception.place} in scripts/dependency-scan-allow.json matches no advisory any more; remove it.`,
    );
  }
  return { failed, lines };
}
