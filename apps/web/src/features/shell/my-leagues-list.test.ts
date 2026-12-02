// The person's own list of leagues (the account page, the front page): each league's name
// opens its public home, and beside a league they help run, "Admin" opens its admin (step
// 2.194's walk: the admin was otherwise found only behind the menu).
import { en } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { LeagueMembership, MyLeague } from '@srleagues/core';
import {
  AccountLeaguesList,
  leagueGroups,
  MyLeaguesList,
  runsSomething,
} from './my-leagues-list.tsx';

const leagueOf = (
  slug: string,
  memberships: readonly LeagueMembership[],
  more: Partial<MyLeague> = {},
): MyLeague => ({
  leagueId: `01900000-0000-7000-8000-00000000000${slug.length % 10}`,
  slug,
  name: `${slug} League`,
  status: 'live',
  memberships,
  adminAreas: memberships.includes('owner') ? ['teams', 'games'] : [],
  ...more,
});
const adminLink = (slug: string) =>
  `<a class="ui-button" data-kind="quiet" href="/${slug}/admin">${en['account.leagueAdmin']}</a>`;

describe('MyLeaguesList', () => {
  it("links each league's name to its home and, for its staff, Admin to its admin", () => {
    const html = renderToStaticMarkup(
      createElement(MyLeaguesList, {
        leagues: [leagueOf('still-waters', ['owner']), leagueOf('north-valley', ['on-a-team'])],
      }),
    );
    expect(html).toContain('href="/still-waters"');
    expect(html).toContain(adminLink('still-waters'));
    expect(html).toContain('href="/north-valley"');
    expect(html).not.toContain(adminLink('north-valley'));
  });
});

describe('runsSomething', () => {
  it('is true for the owner and every role that opens an area of the admin', () => {
    for (const role of [
      'owner',
      'admin',
      'registrar',
      'scheduler',
      'editor',
      'scorekeeper',
      'club_admin',
    ] as const) {
      expect(runsSomething([role]), role).toBe(true);
    }
  });

  it('is false for a coach, a captain and a player, who have no area there', () => {
    expect(runsSomething(['coach'])).toBe(false);
    expect(runsSomething(['captain'])).toBe(false);
    expect(runsSomething(['on-a-team'])).toBe(false);
    expect(runsSomething(['coach', 'on-a-team'])).toBe(false);
    expect(runsSomething(['coach', 'scorekeeper'])).toBe(true);
  });
});

describe('AccountLeaguesList (step 2.292)', () => {
  const owned = leagueOf('girls-soccer', ['owner'], { status: 'draft' });
  const ownedToo = leagueOf('boys-hoops', ['owner']);
  const run = leagueOf('north-valley', ['scheduler'], { adminAreas: ['schedule'] });
  const played = leagueOf('harbor', ['coach']);

  it('groups the leagues by role, owner first, then those run, then the rest', () => {
    expect(
      leagueGroups([played, run, owned, ownedToo]).map((g) => [
        g.group,
        g.leagues.map((l) => l.slug),
      ]),
    ).toEqual([
      ['owner', ['girls-soccer', 'boys-hoops']],
      ['staff', ['north-valley']],
      ['member', ['harbor']],
    ]);
  });

  it("shows each league's sport and whether it is a draft or published", () => {
    const html = renderToStaticMarkup(
      createElement(AccountLeaguesList, {
        leagues: [
          { ...played, sports: ['basketball'] },
          { ...owned, sports: ['soccer'] },
          { ...ownedToo, sports: ['basketball'] },
        ],
      }),
    );
    const owner = html.indexOf('data-league-group="owner"');
    const member = html.indexOf('data-league-group="member"');
    expect(owner).toBeGreaterThanOrEqual(0);
    expect(member).toBeGreaterThan(owner);
    expect(html).not.toContain('data-league-group="staff"');
    expect(html).toContain(`<h3>${en['account.leagues.group.owner']}</h3>`);
    expect(html).toContain(
      `<span data-league-facts="" data-league-state="draft"><span dir="auto">soccer</span><span>${en['account.leagues.state.draft']}</span></span>`,
    );
    expect(html).toContain(
      `<span data-league-facts="" data-league-state="live"><span dir="auto">${en['account.sport.basketball']}</span><span>${en['account.leagues.state.live']}</span></span>`,
    );
  });

  it('draws the slot for "Start a league" after the groups, and nothing in it by default', () => {
    const slot = createElement('p', { 'data-start-slot': '' });
    const html = renderToStaticMarkup(
      createElement(AccountLeaguesList, {
        leagues: [{ ...owned, sports: [] }],
        startALeague: slot,
      }),
    );
    expect(html.endsWith('<p data-start-slot=""></p>')).toBe(true);
    const none = renderToStaticMarkup(
      createElement(AccountLeaguesList, { leagues: [{ ...owned, sports: [] }] }),
    );
    expect(none.endsWith('</section>')).toBe(true);
  });
});
