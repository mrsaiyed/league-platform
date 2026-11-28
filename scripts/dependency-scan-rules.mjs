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

/** The advisory's own id (GHSA-…) from its address, or its title when it has none. */
const advisoryId = (v) =>
  /\bGHSA(?:-[0-9a-z]{4}){3}\b/.exec(v.url ?? '')?.[0] ?? `no id (${v.title ?? 'an advisory'})`;

/**
 * Every advisory under `name` in an audit, with the path of packages that leads to it
 * (T-545): { id, path }, path from `name` down to the package the advisory is in.
 */
export function advisoryPaths(vulnerabilities, name, seen = [name]) {
  const found = [];
  for (const v of vulnerabilities[name]?.via ?? []) {
    if (typeof v === 'object' && v !== null) found.push({ id: advisoryId(v), path: seen });
    else if (typeof v === 'string' && !seen.includes(v))
      found.push(...advisoryPaths(vulnerabilities, v, [...seen, v]));
  }
  return found;
}

/** Whether an exception covers this one advisory: the same id and the same path (T-545). */
const covers = (exception, { id, path }) =>
  exception.advisory === id && (exception.path ?? []).join(' > ') === path.join(' > ');

/** Why an audit's output cannot be judged, or null when it can. */
function unreadable(audit) {
  if (audit === null || typeof audit !== 'object') return 'printed nothing that could be read';
  if (audit.error) {
    // npm leaves summary empty when the registry cannot be reached; the cause is in message.
    const cause = [audit.error.summary, audit.error.detail, audit.message, audit.error.code].find(
      (part) => typeof part === 'string' && part.trim(),
    );
    return `stopped: ${cause ?? 'npm gave no reason'}`;
  }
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
      // T-545: an exception covers one advisory by its id and the path to it; the entry
      // passes only when every advisory in its tree is covered by an exception in date.
      const found = advisoryPaths(all.vulnerabilities, name);
      const mine = allowed.filter((a) => a.place === place && a.package === name);
      const matching = found.map((one) => mine.find((a) => covers(a, one)));
      for (const a of matching) if (a) used.add(a);
      const uncovered = found.filter((_, i) => !matching[i]);
      const exception = uncovered.length === 0 && found.length > 0 ? matching[0] : undefined;
      const lateOne = matching.find((a) => a && a.reviewBy < today);
      if (exception && !lateOne) {
        lines.push(
          `Allowed until ${exception.reviewBy}: ${name} (${entry.severity}) in ${place}, ` +
            `${advisories(entry)}. Written ${exception.written}: ${exception.reason}`,
        );
        continue;
      }
      failed = true;
      failedHere = true;
      const notCovered = mine.length
        ? ` Not covered by its exception (advisory id and path must both match): ${uncovered
            .map(({ id, path }) => `${id} through ${path.join(' > ')}`)
            .join('; ')}.`
        : '';
      const late = lateOne
        ? ` Its exception in scripts/dependency-scan-allow.json was to be looked at again by ${lateOne.reviewBy}.`
        : uncovered.length
          ? notCovered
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
