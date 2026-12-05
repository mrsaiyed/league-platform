import { describe, expect, it } from 'vitest';
import { menuOfReply, type ShownAccountMenu } from './account-menu-reply.ts';

const menu: ShownAccountMenu = {
  initial: 'O',
  who: 'Signed in as owner@example.test',
  accountId: 'account-1',
  adminHref: '/north-valley/admin',
  gamesHref: null,
  myTeam: { href: '/north-valley/teams/owls', several: false },
  accountHref: '/account',
  onScoringPage: false,
  signOutFields: { next: '/north-valley' },
};

describe('the account-menu answer as the page reads it (step 2.176)', () => {
  it('gives the menu of a well-formed answer, and null for a visitor', () => {
    expect(menuOfReply({ menu })).toEqual(menu);
    expect(menuOfReply({ menu: { ...menu, myTeam: null } })).toEqual({ ...menu, myTeam: null });
    expect(menuOfReply({ menu: null })).toBeNull();
  });

  it("treats any other shape as a visitor's answer", () => {
    for (const reply of [
      null,
      'x',
      [],
      {},
      { menu: { ...menu, initial: '' } },
      { menu: { ...menu, initial: 'ABCDE' } },
      { menu: { ...menu, who: 3 } },
      { menu: { ...menu, accountHref: 'https://elsewhere.example/account' } },
      { menu: { ...menu, adminHref: '//elsewhere.example' } },
      { menu: { ...menu, myTeam: { href: '/x', several: 'no' } } },
      { menu: { ...menu, myTeam: { href: 'x', several: true } } },
      { menu: { ...menu, onScoringPage: 'false' } },
      { menu: { ...menu, signOutFields: { next: 1 } } },
      { menu: { ...menu, signOutFields: null } },
    ]) {
      expect(menuOfReply(reply)).toBeNull();
    }
  });

  it('keeps nothing the answer holds beyond the menu', () => {
    expect(menuOfReply({ menu: { ...menu, email: 'owner@example.test' } })).toEqual(menu);
  });
});
