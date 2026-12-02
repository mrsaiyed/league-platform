import type { AccessHolder, Grant, Scope } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { sportsSeenBy } from './sports-seen-by.ts';

const programs = [
  { id: 'p-hoops', sportKey: 'basketball' },
  { id: 'p-pitch', sportKey: 'soccer' },
  { id: 'p-hoops-2', sportKey: 'basketball' },
];

function holder(scopes: readonly Scope[], isOwner = false): AccessHolder {
  const grants: Grant[] = scopes.map((scope, n) => ({
    id: `g${n}`,
    accountId: 'a1',
    role: scope.type === 'league' ? 'admin' : 'scheduler',
    scope,
    grantedByAccountId: null,
    revokedAt: null,
  }));
  return { accountId: 'a1', isOwner, grants };
}

describe('the sports a person is shown of one league (review of 2.292, L7a)', () => {
  it('shows nothing when the person’s access could not be read (the look, finding 1)', () => {
    expect(sportsSeenBy(programs, undefined)).toEqual([]);
  });

  it('shows a role held for one program that program’s sport only', () => {
    expect(sportsSeenBy(programs, holder([{ type: 'program', id: 'p-pitch' }]))).toEqual([
      'soccer',
    ]);
  });

  it('shows every sport, each once, to the owner, a league-wide role, a club’s and a player', () => {
    const all = ['basketball', 'soccer'];
    expect(sportsSeenBy(programs, holder([], true))).toEqual(all);
    expect(
      sportsSeenBy(programs, holder([{ type: 'program', id: 'p-pitch' }, { type: 'league' }])),
    ).toEqual(all);
    expect(sportsSeenBy(programs, holder([{ type: 'club', id: 'c1' }]))).toEqual(all);
    expect(sportsSeenBy(programs, holder([]))).toEqual(all);
  });

  it('does not count a revoked grant', () => {
    const revoked = holder([{ type: 'league' }]);
    const both: AccessHolder = {
      ...revoked,
      grants: [
        { ...(revoked.grants[0] as Grant), revokedAt: '2026-01-01T00:00:00Z' },
        ...holder([{ type: 'program', id: 'p-hoops' }]).grants,
      ],
    };
    expect(sportsSeenBy(programs, both)).toEqual(['basketball']);
  });
});
