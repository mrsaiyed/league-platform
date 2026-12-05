// Step 2.176 (T-989): the read a league page's script makes for its account button, over
// the made-up stand-in, as the route makes it. A signed-in person hears who they are and
// their ways on; a visitor and a session that no longer works hear nothing, words included;
// the answer is never kept by any cache; the league is the address's, the account the
// session's, and `from` only the page to come back to, never another site's; a league this
// person may not see is "not found", exactly as one that is not there (U-9).
import { leagueApiUrl } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { myTeamsOf } from '../features/team-pages/index.ts';
import { accountMenuRequest, pageOfAsk } from './account-menu-endpoint.ts';
import { resolveLeagueApi } from './league-api.ts';
import { standInLeagues, standInPeople } from './stand-in-ports.ts';
import { trackerWorld, type League, type Person } from './tracker-endpoints.test-helper.ts';

/** A league id nobody has. */
const noLeague = '01900000-0000-7000-8000-0000000fffff';
const privately = { 'Cache-Control': 'private, no-store' };

async function askById(
  person: Person,
  leagueId: string,
  from: string | null,
  options: { readonly ended?: boolean; readonly teamsFail?: boolean } = {},
) {
  const { ports } = trackerWorld();
  const session =
    person === 'visitor'
      ? null
      : options.ended === true
        ? await ports.identify('made-up-ended-token')
        : await ports.identify(standInPeople[person].token);
  const parts = ['account-menu'];
  const resolved = await resolveLeagueApi(
    { host: 'localhost:3000', path: leagueApiUrl({ id: leagueId }, parts), session },
    parts,
    { ...ports, siteOrigin: 'http://localhost:3000' },
    'visitor',
  );
  const email =
    resolved.ok && resolved.context.account !== null && session?.ok === true
      ? session.value.email
      : null;
  const read = {
    accessOf: ports.accessOf,
    teamsOf: async (id: string, accountId: string) => {
      if (options.teamsFail === true) throw new Error('made-up failure');
      return (await myTeamsOf(ports, { leagueId: id, accountId, holder: async () => undefined }))
        .teams.length;
    },
  };
  return accountMenuRequest(resolved.ok ? { ...resolved, email, ports: read } : resolved, from);
}
const ask = (person: Person, league: League, from: string | null = '/north-valley') =>
  askById(person, standInLeagues[league].id, from);

describe('the account button read of a league page (step 2.176)', () => {
  it('tells the owner who they are and their ways on, privately', async () => {
    const answer = await ask('owner', 'live', '/north-valley/schedule');
    const email = `${standInPeople.owner.token}@example.test`;
    expect(answer).toEqual({
      status: 200,
      headers: privately,
      body: {
        menu: {
          initial: email[0]?.toUpperCase(),
          who: `Signed in as ${email}`,
          accountId: standInPeople.owner.accountId,
          adminHref: '/north-valley/admin',
          gamesHref: '/north-valley/admin/games',
          myTeam: null,
          accountHref: '/account',
          onScoringPage: false,
          signOutFields: { next: '/north-valley/schedule' },
        },
      },
    });
    // The address is said only inside the worded line.
    expect(Object.keys((answer.body as { menu: object }).menu)).not.toContain('email');
  });

  it('leads a coach to their team, and gives no admin to someone without one', async () => {
    const answer = await ask('coach', 'live');
    expect(answer.body).toMatchObject({
      menu: { myTeam: { href: '/north-valley/my', several: false }, adminHref: null },
    });
    // A read of the teams that fails leaves "My team" out, never the menu.
    const failed = await askById('coach', standInLeagues.live.id, '/north-valley', {
      teamsFail: true,
    });
    expect(failed.body).toMatchObject({ menu: { myTeam: null } });
  });

  it('tells a visitor and a session that no longer works nothing, words included', async () => {
    for (const answer of [
      await ask('visitor', 'live'),
      await askById('owner', standInLeagues.live.id, '/north-valley', { ended: true }),
    ]) {
      expect(answer).toEqual({ status: 200, headers: privately, body: { menu: null } });
    }
  });

  it('answers a hidden league exactly as one that is not there (U-9)', async () => {
    const missing = await askById('stranger', noLeague, '/north-valley');
    expect(missing.status).toBe(404);
    for (const person of ['visitor', 'stranger', 'otherAdmin'] as const) {
      for (const league of ['draft', 'suspended'] as const) {
        expect(await ask(person, league), `${person} at ${league}`).toEqual(
          await askById(person, noLeague, '/north-valley'),
        );
      }
    }
  });

  // Review of step 2.176: the endpoint's own league gate, not only resolveLeagueApi's. Were
  // a hidden league ever let through to it (a gate changed, another route reusing it), it
  // still answers "not found", never a visitor's 200 that says the league is there.
  it('answers "not found" itself for a hidden league handed to it', async () => {
    const { ports } = trackerWorld();
    const parts = ['account-menu'];
    const resolved = await resolveLeagueApi(
      {
        host: 'localhost:3000',
        path: leagueApiUrl({ id: standInLeagues.live.id }, parts),
        session: null,
      },
      parts,
      { ...ports, siteOrigin: 'http://localhost:3000' },
      'visitor',
    );
    if (!resolved.ok) throw new Error('the live league should resolve');
    const missing = await askById('visitor', noLeague, '/north-valley');
    for (const status of ['draft', 'suspended'] as const) {
      const hidden = {
        ...resolved,
        context: { ...resolved.context, league: { ...resolved.context.league, status } },
        email: null,
        ports: { accessOf: ports.accessOf, teamsOf: async () => 0 },
      };
      expect(await accountMenuRequest(hidden, '/north-valley'), status).toEqual(missing);
    }
  });

  it('comes back only to a page of this league', () => {
    const league = { slug: 'north-valley' };
    expect(pageOfAsk(league, '/north-valley/teams/herons?season=x')).toBe(
      '/north-valley/teams/herons?season=x',
    );
    for (const from of [
      null,
      'https://elsewhere.test/north-valley',
      '//elsewhere.test/north-valley',
      '/harbor-city',
      '/north-valleys',
      `/north-valley/${'x'.repeat(2100)}`,
    ]) {
      expect(pageOfAsk(league, from), String(from).slice(0, 40)).toBe('/north-valley');
    }
  });
});
