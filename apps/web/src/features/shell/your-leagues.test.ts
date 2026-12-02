// "Your leagues" in the admin (step 2.292): from league A's Teams to league B's Teams in one
// tap; the admin's home of a league where the area is not open; nothing for one league.
import type { MyLeague } from '@srleagues/core';
import { en } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AllYourLeaguesLink, YourLeaguesList } from './your-leagues-list.tsx';
import { yourLeagueEntries } from './your-leagues.ts';

type Listed = MyLeague & { readonly sports: readonly string[] | null };
const league = (n: number, slug: string, adminAreas: MyLeague['adminAreas']): Listed => ({
  leagueId: `01900000-0000-7000-8000-00000000000${n}`,
  slug,
  name: `${slug} League`,
  status: 'live',
  memberships: adminAreas.length === 0 ? ['coach'] : ['owner'],
  adminAreas,
  sports: ['basketball'],
});
const a = league(1, 'boys-hoops', ['teams', 'games', 'schedule']);
const b = league(2, 'girls-hoops', ['teams', 'games']);
const c = league(3, 'girls-soccer', ['games']);
const coached = league(4, 'harbor', []);

describe('yourLeagueEntries', () => {
  it("opens league B's Teams from league A's Teams, and marks A as the one open", () => {
    expect(yourLeagueEntries([a, b, c], a.leagueId, 'teams')).toEqual([
      {
        leagueId: a.leagueId,
        name: 'boys-hoops League',
        current: true,
        href: '/boys-hoops/admin/teams',
        sports: ['basketball'],
        status: 'live',
      },
      {
        leagueId: b.leagueId,
        name: 'girls-hoops League',
        current: false,
        href: '/girls-hoops/admin/teams',
        sports: ['basketball'],
        status: 'live',
      },
      // Teams is not open to this person in C: its admin home.
      {
        leagueId: c.leagueId,
        name: 'girls-soccer League',
        current: false,
        href: '/girls-soccer/admin',
        sports: ['basketball'],
        status: 'live',
      },
    ]);
  });

  it("opens the admin's home from the home, and a coached league's public home", () => {
    expect(yourLeagueEntries([a, coached], a.leagueId, null).map((e) => e.href)).toEqual([
      '/boys-hoops/admin',
      '/harbor',
    ]);
  });

  it('gives nothing to a person with one league, or none', () => {
    expect(yourLeagueEntries([a], a.leagueId, 'teams')).toEqual([]);
    expect(yourLeagueEntries([], a.leagueId, 'teams')).toEqual([]);
  });
});

describe('YourLeaguesList', () => {
  it('draws the list, the open league not a link, and "All your leagues" to the account page', () => {
    const html = renderToStaticMarkup(
      createElement(YourLeaguesList, { entries: yourLeagueEntries([a, b], b.leagueId, 'teams') }),
    );
    expect(html).toContain(
      `<a href="/boys-hoops/admin/teams" data-your-league="" dir="auto">boys-hoops League</a>`,
    );
    expect(html).toContain(
      `<span aria-current="true" data-your-league="" dir="auto">girls-hoops League`,
    );
    expect(html).not.toContain('href="/girls-hoops/admin/teams"');
    expect(html).toContain(
      `<a class="your-leagues-all" href="/account" data-all-your-leagues="">${en['admin.yourLeagues.all']}</a>`,
    );
  });

  it('draws under each name a muted line: its sport, and its state when not published', () => {
    const soccer: Listed = { ...c, sports: ['soccer'], status: 'draft' };
    const unread: Listed = { ...coached, sports: null };
    const html = renderToStaticMarkup(
      createElement(YourLeaguesList, {
        entries: yourLeagueEntries([a, soccer, unread], a.leagueId, 'teams'),
      }),
    );
    expect(html).toContain(
      `<span class="your-leagues-facts" data-your-league-facts="live"><span dir="auto">${en['account.sport.basketball']}</span></span>`,
    );
    expect(html).toContain(
      `<span class="your-leagues-facts" data-your-league-facts="draft"><span dir="auto">soccer</span><span>${en['account.leagues.state.draft']}</span></span>`,
    );
    expect(html).toContain(
      `<span class="your-leagues-facts" data-your-league-facts="live"><span dir="auto">${en['account.sport.unknown']}</span></span>`,
    );
    // A published league with no program yet: no line at all.
    const bare = renderToStaticMarkup(
      createElement(YourLeaguesList, {
        entries: yourLeagueEntries([a, { ...b, sports: [] }], a.leagueId, 'teams'),
      }),
    );
    expect(bare.match(/data-your-league-facts/g)?.length).toBe(1);
  });

  it('draws nothing for one league', () => {
    expect(renderToStaticMarkup(createElement(YourLeaguesList, { entries: [] }))).toBe('');
    expect(renderToStaticMarkup(createElement(AllYourLeaguesLink, { entries: [] }))).toBe('');
  });

  it("gives the phone's panel only the link to the account page, no list (fix 5)", () => {
    const html = renderToStaticMarkup(
      createElement(AllYourLeaguesLink, {
        entries: yourLeagueEntries([a, b], b.leagueId, 'teams'),
      }),
    );
    expect(html).toBe(
      `<p class="your-leagues" data-your-leagues-link=""><a class="your-leagues-all" href="/account" data-all-your-leagues="">${en['admin.yourLeagues.all']}</a></p>`,
    );
  });
});
