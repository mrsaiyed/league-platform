// The parts of scripts/dependency-scan.mjs that can be tested by themselves
// (tests/dependency-scan.test.mjs): what `npm audit --json` said, judged by T-536.
//
// T-536 (step 2.99): the scan fails on a moderate or worse advisory in a package that is
// shipped (a production dependency of the root workspaces, the web app and the worker among
// them, or of apps/varsity-hosted, which has its own lockfile). An advisory in a package
// only the test and build tools use (a dev dependency) is listed and does not fail. The fix is the
// newest patch of the package's line, taken by hand (T-283, record 079), never
// `npm audit fix`.

/** The severities that fail the scan when the package is shipped. */
export const FAILING = ['moderate', 'high', 'critical'];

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
 * same folder. Returns { failed, lines }: failed when a shipped package has a moderate or
 * worse advisory, or an audit could not be read; lines say what was found, in plain words.
 */
export function judgeAudits(places) {
  const lines = [];
  let failed = false;
  for (const { place, all, shipped } of places) {
    const problem = unreadable(all) ?? unreadable(shipped);
    if (problem) {
      failed = true;
      lines.push(`FAILED: the audit of ${place} ${problem}, so nothing there was checked.`);
      continue;
    }
    const bad = Object.entries(shipped.vulnerabilities)
      .filter(([, entry]) => FAILING.includes(entry.severity))
      .sort(([a], [b]) => a.localeCompare(b));
    for (const [name, entry] of bad) {
      failed = true;
      lines.push(
        `FAILED: ${name} has a ${entry.severity} advisory and ${place} ships it: ` +
          `${advisories(entry)}. Move it to the newest patch release of its line by hand and ` +
          `make the lockfile again (T-283); never run npm audit fix.`,
      );
    }
    const failing = new Set(bad.map(([name]) => name));
    const listed = Object.entries(all.vulnerabilities)
      .filter(([name]) => !failing.has(name))
      .sort(([a], [b]) => a.localeCompare(b));
    for (const [name, entry] of listed) {
      const shippedToo = Object.hasOwn(shipped.vulnerabilities, name);
      lines.push(
        `Listed, not failing: ${name} (${entry.severity}) in ${place}, ` +
          `${shippedToo ? 'shipped but below moderate' : 'a dev dependency only (test and build tools)'}: ` +
          `${advisories(entry)}.`,
      );
    }
    if (!bad.length) lines.push(`Passed: no moderate or worse advisory in what ${place} ships.`);
  }
  return { failed, lines };
}
