// Tests of how the dependency scan judges npm audit's output (scripts/dependency-scan-rules.mjs,
// T-536): planted audits, no network.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { judgeAudits } from '../scripts/dependency-scan-rules.mjs';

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
