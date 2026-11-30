// Tests of how the dependency scan judges npm audit's output (scripts/dependency-scan-rules.mjs,
// T-536): planted audits, no network.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { BUILT_IN, judgeAudits } from '../scripts/dependency-scan-rules.mjs';

const advisory = (title) => ({ title, url: 'https://example.test/advisory/1', severity: 'x' });
const entry = (severity, via) => ({ severity, via, isDirect: false });
const audit = (vulnerabilities) => ({ auditReportVersion: 2, vulnerabilities, metadata: {} });
const clean = audit({});

test('a shipped package with a moderate advisory fails, naming the package in plain words', () => {
  const madeUp = audit({ 'made-up-lib': entry('moderate', [advisory('Made-up hole')]) });
  const { failed, lines } = judgeAudits([
    { place: 'apps/varsity-hosted', all: madeUp, shipped: madeUp },
  ]);
  assert.equal(failed, true);
  assert.equal(lines.length, 1);
  assert.match(lines[0], /^FAILED: made-up-lib has a moderate advisory and apps\/varsity-hosted/);
  assert.match(lines[0], /Made-up hole \(https:\/\/example\.test\/advisory\/1\)/);
  assert.match(lines[0], /newest patch release of its line by hand/);
});

test('high and critical shipped advisories fail too; a low one is only listed', () => {
  for (const severity of ['high', 'critical']) {
    const found = audit({ lib: entry(severity, [advisory('Hole')]) });
    assert.equal(judgeAudits([{ place: 'root', all: found, shipped: found }]).failed, true);
  }
  const low = audit({ lib: entry('low', [advisory('Small')]) });
  const { failed, lines } = judgeAudits([{ place: 'root', all: low, shipped: low }]);
  assert.equal(failed, false);
  assert.match(lines[0], /^Listed, not failing: lib \(low\) in root, shipped but below moderate/);
});

test('a high advisory in a test-only tool is listed and passes', () => {
  const all = audit({
    'made-up-test-runner': entry('high', ['made-up-pool']),
    'made-up-pool': entry('high', [advisory('Pool hole')]),
  });
  const { failed, lines } = judgeAudits([{ place: 'root', all, shipped: clean }]);
  assert.equal(failed, false);
  assert.deepEqual(lines, [
    'Listed, not failing: made-up-pool (high) in root, a dev dependency only (test and build tools): Pool hole (https://example.test/advisory/1).',
    'Listed, not failing: made-up-test-runner (high) in root, a dev dependency only (test and build tools): through made-up-pool.',
    'Passed: no moderate or worse advisory in what root ships.',
  ]);
});

test('clean audits pass, one line for each place', () => {
  const { failed, lines } = judgeAudits([
    { place: 'root', all: clean, shipped: clean },
    { place: 'apps/varsity-hosted', all: clean, shipped: clean },
  ]);
  assert.equal(failed, false);
  assert.deepEqual(lines, [
    'Passed: no moderate or worse advisory in what root ships.',
    'Passed: no moderate or worse advisory in what apps/varsity-hosted ships.',
  ]);
});

test('an audit that could not run fails: nothing unread passes', () => {
  const broken = { error: { code: 'ENOLOCK', summary: 'no lockfile' } };
  for (const [all, shipped] of [
    [broken, clean],
    [clean, null],
    [clean, { message: 'odd' }],
  ]) {
    const { failed, lines } = judgeAudits([{ place: 'root', all, shipped }]);
    assert.equal(failed, true);
    assert.match(lines[0], /^FAILED: the audit of root .*nothing there was checked\.$/);
  }
});

// T-541: a build tool whose code is served counts as shipped; a parked advisory is an
// exception with a date, after which it fails again, and a stale one fails.
const hosted = 'apps/varsity-hosted';
const ghsa = (id, title) => ({
  title,
  url: `https://github.com/advisories/${id}`,
  severity: 'moderate',
});
const builtInAudit = audit({
  vinext: entry('moderate', ['made-up-og']),
  'made-up-og': entry('moderate', [ghsa('GHSA-aaaa-bbbb-cccc', 'Made-up advisory')]),
});
const exception = {
  place: hosted,
  package: 'vinext',
  advisory: 'GHSA-aaaa-bbbb-cccc',
  path: ['vinext', 'made-up-og'],
  written: '2026-11-28',
  reviewBy: '2026-12-12',
  reason: 'Made-up reason.',
};

test('a build tool whose code is served fails like a shipped package', () => {
  assert.deepEqual(BUILT_IN[hosted], ['vinext']);
  const { failed, lines } = judgeAudits([{ place: hosted, all: builtInAudit, shipped: clean }]);
  assert.equal(failed, true);
  assert.match(
    lines[0],
    /^FAILED: vinext has a moderate advisory and apps\/varsity-hosted ships its code although it is a build tool \(T-541\)/,
  );
});

test('an exception in date lists the advisory; after its date, or matching nothing, it fails', () => {
  const places = [{ place: hosted, all: builtInAudit, shipped: clean }];
  const inDate = judgeAudits(places, [exception], '2026-12-12');
  assert.equal(inDate.failed, false);
  assert.match(
    inDate.lines[0],
    /^Allowed until 2026-12-12: vinext \(moderate\) in apps\/varsity-hosted/,
  );
  const late = judgeAudits(places, [exception], '2026-12-13');
  assert.equal(late.failed, true);
  assert.match(late.lines[0], /^FAILED: vinext .*to be looked at again by 2026-12-12\.$/);
  const stale = judgeAudits(
    [{ place: hosted, all: clean, shipped: clean }],
    [exception],
    '2026-12-01',
  );
  assert.equal(stale.failed, true);
  assert.match(
    stale.lines.at(-1),
    /^FAILED: the exception for vinext in apps\/varsity-hosted .*matches no advisory any more/,
  );
});

test('every exception in the allow file has a place, a package, a reason and two dates', () => {
  const file = JSON.parse(fs.readFileSync('scripts/dependency-scan-allow.json', 'utf8'));
  for (const e of file.exceptions) {
    assert.ok(
      ['apps/varsity-hosted', 'the root lockfile (web app, worker, packages)'].includes(e.place),
      e.place,
    );
    assert.match(e.package, /^\S+$/);
    assert.match(e.advisory, /^GHSA(?:-[0-9a-z]{4}){3}$/, e.package);
    assert.equal(e.path[0], e.package);
    assert.match(e.written, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(e.reviewBy, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.reason.length > 40, e.package);
  }
});

test('an exception covers its one advisory by id and path; any other in the tree fails (T-545, H2)', () => {
  const inDate = '2026-12-01';
  // The review's plant: a new advisory in vinext's own code beside the parked one.
  const planted = audit({
    vinext: entry('critical', [
      { title: 'NEW: vinext request smuggling in its own runtime' },
      'made-up-og',
    ]),
    'made-up-og': builtInAudit.vulnerabilities['made-up-og'],
  });
  const own = judgeAudits([{ place: hosted, all: planted, shipped: clean }], [exception], inDate);
  assert.equal(own.failed, true);
  assert.match(
    own.lines[0],
    /^FAILED: vinext has a critical advisory .*Not covered by its exception.*no id \(NEW: vinext request smuggling/,
  );
  // The same id along another path, and another id along the same path, fail too.
  for (const vulnerabilities of [
    {
      vinext: entry('moderate', ['other-pkg']),
      'other-pkg': entry('moderate', [ghsa('GHSA-aaaa-bbbb-cccc', 'Made-up advisory')]),
    },
    {
      vinext: entry('moderate', ['made-up-og']),
      'made-up-og': entry('moderate', [ghsa('GHSA-dddd-eeee-ffff', 'Another advisory')]),
    },
  ]) {
    const r = judgeAudits(
      [{ place: hosted, all: audit(vulnerabilities), shipped: clean }],
      [exception],
      inDate,
    );
    assert.equal(r.failed, true, JSON.stringify(vulnerabilities));
  }
});

test('an unreachable registry names the cause (L4)', () => {
  const unreachable = {
    message:
      'request to http://127.0.0.1:9/-/npm/v1/security/audits/quick failed, reason: connect ECONNREFUSED 127.0.0.1:9',
    error: { summary: '', detail: '' },
  };
  const { failed, lines } = judgeAudits([{ place: 'root', all: unreachable, shipped: clean }]);
  assert.equal(failed, true);
  assert.match(
    lines[0],
    /^FAILED: the audit of root stopped: request to .*ECONNREFUSED 127\.0\.0\.1:9, so nothing there was checked\.$/,
  );
  const silent = judgeAudits([{ place: 'root', all: { error: {} }, shipped: clean }]);
  assert.match(silent.lines[0], /stopped: npm gave no reason, so/);
});

test('dependabot proposes npm updates to the build branch only, and no workflow edits (T-547)', () => {
  const text = fs.readFileSync('.github/dependabot.yml', 'utf8');
  const entries = text.split(/\n  - /).slice(1);
  assert.deepEqual(
    entries.map((e) => /^package-ecosystem: (\S+)/.exec(e)?.[1]),
    ['npm', 'npm'],
  );
  assert.deepEqual(
    entries.map((e) => /\n {4}directory: (\S+)/.exec(e)?.[1]),
    ['/', '/apps/varsity-hosted'],
  );
  for (const e of entries) assert.match(e, /\n {4}target-branch: build\/stage-1\n/);
  assert.doesNotMatch(text, /github-actions/);
});

test('ci.yml runs the dependency scan even when an earlier step failed (L3)', () => {
  const ci = fs.readFileSync('.github/workflows/ci.yml', 'utf8');
  assert.match(
    ci,
    /- name: Dependency scan\n\s+if: \$\{\{ !cancelled\(\) \}\}\n\s+run: node scripts\/dependency-scan\.mjs/,
  );
});
