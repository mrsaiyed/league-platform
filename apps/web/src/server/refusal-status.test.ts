// Step 2.217 (record 108): the kind of page the proxy asks the gate for, and the status it
// answers with, written by hand here, never taken from the pages' own calls.
import { describe, expect, it } from 'vitest';
import type { ResolvedLeagueRequest } from './league-gate.ts';
import { refusalOfResolved, wantOfPath } from './refusal-status.ts';

describe('wantOfPath', () => {
  it('asks as the page asks', () => {
    expect(wantOfPath('/north-valley')).toEqual({ page: 'site' });
    expect(wantOfPath('/north-valley/games/x?y=1')).toEqual({ page: 'site' });
    expect(wantOfPath('/north-valley/admin')).toEqual({ page: 'admin', area: null });
    expect(wantOfPath('/north-valley/admin/people/x')).toEqual({ page: 'admin', area: 'people' });
    expect(wantOfPath('/north-valley/admin/settings')).toEqual({ page: 'admin', area: 'settings' });
    expect(wantOfPath('/north-valley/admin/settings/bin')).toEqual({ page: 'admin', area: null });
    expect(wantOfPath('/north-valley/admin/no-such-area')).toEqual({ page: 'site' });
    expect(wantOfPath('/north-valley/score/x')).toEqual({ page: 'score' });
  });
  it('leaves our own pages, the invitation page and logos to the page', () => {
    for (const path of ['/', '', '/signin', '/account/x', '/api/v1/x']) {
      expect(wantOfPath(path)).toBeNull();
    }
    expect(wantOfPath('/north-valley/invitation')).toBeNull();
    expect(wantOfPath('/quiet-pines/logos/x')).toBeNull();
  });
});

describe('refusalOfResolved', () => {
  const settled = (outcome: { kind: 'not-found' | 'league-deleted' | 'account-problem' }) =>
    ({ kind: 'settled', outcome }) as ResolvedLeagueRequest;
  it('answers 404 for no league, a hidden or a deleted one, the same for both', () => {
    expect(refusalOfResolved('/quiet-pines', settled({ kind: 'not-found' }))).toBe(404);
    expect(refusalOfResolved('/gone/admin', settled({ kind: 'league-deleted' }))).toBe(404);
  });
  it('says nothing where the page answers otherwise', () => {
    expect(refusalOfResolved('/x', settled({ kind: 'account-problem' }))).toBeNull();
    expect(refusalOfResolved('/x/invitation', settled({ kind: 'not-found' }))).toBeNull();
    expect(refusalOfResolved('/signin', settled({ kind: 'not-found' }))).toBeNull();
  });
});
