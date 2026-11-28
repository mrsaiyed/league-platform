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
const builtInAudit = audit({ vinext: entry('moderate', ['made-up-og']) });
const exception = {
  place: hosted,
  package: 'vinext',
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
    assert.match(e.written, /^\d{4}-\d{2}-\d{2}$/);
    assert.match(e.reviewBy, /^\d{4}-\d{2}-\d{2}$/);
    assert.ok(e.reason.length > 40, e.package);
  }
});
