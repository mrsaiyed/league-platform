// Step 2.217 (record 108): the kind of page the proxy asks the gate for, and the status it
// answers with, written by hand here, never taken from the pages' own calls.
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LeagueWant, ResolvedLeagueRequest } from './league-gate.ts';
import { isSystemShortName } from '@srleagues/core';
import { publicGameShown } from './public-game-shown.ts';
import { playerAddress } from './player-address.ts';
import { publicPlayerShown, publicTeamInSeason } from './public-page-shown.ts';
import {
  accountProblemAt,
  gameOfPath,
  keptPublicPageOf,
  publicPageOf,
  refusalOf,
  refusalOfResolved,
  routedOwnWords,
  wantOfPath,
} from './refusal-status.ts';
import { standInPeople, standInPorts } from './stand-in-ports.ts';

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
    expect(wantOfPath('/north-valley/score/x/upload')).toEqual({ page: 'score' });
  });
  // The review of step 2.217: an address that is no page of an area is `[...missing]`, which
  // asks for a public page and answers 404; asking for the area gave it a 403.
  it('asks for a public page at an address that is no page of an area or the tracker', () => {
    for (const path of [
      '/north-valley/admin/registration',
      '/north-valley/admin/messages',
      '/north-valley/admin/settings/no-such-page',
      '/north-valley/admin/settings/bin/x',
      '/north-valley/admin/people/x/y',
      '/north-valley/admin/games/x/edit/y',
      '/north-valley/admin/site/x',
      '/north-valley/score',
      '/north-valley/score/x/y',
    ]) {
      expect(wantOfPath(path), path).toEqual({ page: 'site' });
    }
  });
  it("leaves the tracker's own files, which are not gated, to their routes", () => {
    expect(wantOfPath('/north-valley/score/manifest.webmanifest')).toBeNull();
    expect(wantOfPath('/north-valley/score/tracker-worker.js')).toBeNull();
  });
  it('leaves our own pages, the invitation page and logos to the page', () => {
    for (const path of ['/', '', '/signin', '/account/x', '/api/v1/x']) {
      expect(wantOfPath(path)).toBeNull();
    }
    expect(wantOfPath('/north-valley/invitation')).toBeNull();
    expect(wantOfPath('/quiet-pines/logos/x')).toBeNull();
    // The app's public files and the route handlers at the root are no league's address:
    // a download given a status is cancelled by the browser (fix round 1).
    for (const path of ['/fixtures-template.csv', '/people-template.csv', '/robots.txt']) {
      expect(wantOfPath(path)).toBeNull();
    }
    expect(wantOfPath('/tracker-icon-192.png')).toBeNull();
  });

  it('asks for our one-word pages not built yet as for an unknown league, where not drawn', () => {
    // Staging and production: `/status` must answer as `/zqxunknownzqx` (fix round 2).
    for (const word of ['contact', 'find', 'help', 'start', 'status']) {
      expect(wantOfPath(`/${word}`, () => false)).toEqual(wantOfPath('/zqxunknownzqx'));
      expect(wantOfPath(`/${word}`, () => true)).toBeNull();
    }
    // Our released pages and the other words of ours stay ours in every mode.
    for (const path of ['/signin', '/account', '/account/inbox', '/api', '/privacy']) {
      expect(wantOfPath(path, () => false)).toBeNull();
    }
  });

  it('asks for a word of ours with no route as for an unknown league, in every mode (part 2)', () => {
    for (const path of ['/admin', '/news', '/admin/people', '/news/x']) {
      for (const shown of [true, false]) {
        expect(
          wantOfPath(path, () => shown),
          path,
        ).toEqual(wantOfPath('/zqxunknownzqx'));
      }
    }
  });
});

describe('routedOwnWords', () => {
  it('is every folder of ours with a route at the root', () => {
    const app = join(import.meta.dirname, '..', 'app');
    const words = [
      ...readdirSync(join(app, '(platform)'), { withFileTypes: true }),
      ...readdirSync(app, { withFileTypes: true }),
    ]
      .filter((entry) => entry.isDirectory() && /^[a-z][a-z0-9-]*$/.test(entry.name))
      .map((entry) => entry.name)
      .sort();
    expect(words).toEqual([...routedOwnWords].sort());
    for (const word of words) expect(isSystemShortName(word), word).toBe(true);
  });
});

describe('gameOfPath', () => {
  it("finds a game's page only, decoded as the route hands it on", () => {
    expect(gameOfPath('/north-valley/games/x1?y=1')).toBe('x1');
    expect(gameOfPath('/north-valley/games/%78%31')).toBe('x1');
    for (const path of ['/north-valley/games', '/north-valley/games/', '/north-valley/games/x/y']) {
      expect(gameOfPath(path), path).toBeNull();
    }
    expect(gameOfPath('/north-valley/admin/games/x1')).toBeNull();
    expect(gameOfPath('/north-valley/games/%zz')).toBeNull();
    expect(gameOfPath('/signin/games/x1')).toBeNull();
  });
});

/**
 * Every page folder under `app/[league]`, and what its page asks the gate for, by hand from
 * each page's own `loadLeaguePage` call: a page added there fails here until it is entered.
 */
const pagesAsk: Readonly<Record<string, LeagueWant | null>> = {
  '': { page: 'site' },
  about: { page: 'site' },
  awards: { page: 'site' },
  'games/[game]': { page: 'site' },
  my: { page: 'site' },
  'my/leave': { page: 'site' },
  'players/[player]': { page: 'site' },
  rules: { page: 'site' },
  schedule: { page: 'site' },
  sponsors: { page: 'site' },
  standings: { page: 'site' },
  stats: { page: 'site' },
  teams: { page: 'site' },
  'teams/[team]': { page: 'site' },
  admin: { page: 'admin', area: null },
  'admin/games': { page: 'admin', area: 'games' },
  'admin/games/[game]': { page: 'admin', area: 'games' },
  'admin/games/[game]/edit': { page: 'admin', area: 'games' },
  'admin/games/scorekeepers': { page: 'admin', area: 'games' },
  'admin/people': { page: 'admin', area: 'people' },
  'admin/people/[person]': { page: 'admin', area: 'people' },
  'admin/schedule': { page: 'admin', area: 'schedule' },
  'admin/schedule/import': { page: 'admin', area: 'schedule' },
  'admin/schedule/venues': { page: 'admin', area: 'schedule' },
  'admin/season': { page: 'admin', area: 'season' },
  'admin/season/divisions': { page: 'admin', area: 'season' },
  'admin/settings': { page: 'admin', area: 'settings' },
  'admin/settings/activity': { page: 'admin', area: 'settings' },
  'admin/settings/admins': { page: 'admin', area: 'settings' },
  'admin/settings/bin': { page: 'admin', area: null },
  'admin/settings/delete': { page: 'admin', area: 'settings' },
  'admin/settings/export': { page: 'admin', area: 'settings' },
  'admin/settings/hand-over': { page: 'admin', area: 'settings' },
  'admin/settings/setup': { page: 'admin', area: 'settings' },
  'admin/site': { page: 'admin', area: 'site' },
  'admin/standings': { page: 'admin', area: 'standings' },
  'admin/teams': { page: 'admin', area: 'teams' },
  'admin/teams/[team]': { page: 'admin', area: 'teams' },
  'admin/teams/places': { page: 'admin', area: 'teams' },
  invitation: null,
  'invitation/[token]': null,
  'logos/[logo]': null,
  'score/[game]': { page: 'score' },
  'score/[game]/upload': { page: 'score' },
  'score/manifest.webmanifest': null,
  'score/tracker-worker.js': null,
  '[...missing]': { page: 'site' },
  'admin/[...missing]': { page: 'site' },
};

function routeFolders(dir: string, root: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const here = join(dir, entry.name);
    if (entry.isDirectory()) return routeFolders(here, root);
    if (entry.name !== 'page.tsx' && entry.name !== 'route.ts') return [];
    return [
      relative(root, dir)
        .split(sep)
        .filter((part) => part !== '' && !/^\(.*\)$/.test(part))
        .join('/'),
    ];
  });
}

describe('every page under app/[league]', () => {
  const root = join(import.meta.dirname, '..', 'app', '[league]');
  it('is asked for as its page asks', () => {
    const folders = routeFolders(root, root).sort();
    expect(folders).toEqual(Object.keys(pagesAsk).sort());
    for (const folder of folders) {
      const path = `/north-valley/${folder.replace(/\[\.\.\.\w+\]/, 'no/such').replace(/\[\w+\]/g, 'x1')}`;
      expect(wantOfPath(path.replace(/\/$/, '')), folder).toEqual(pagesAsk[folder]);
    }
  });
});

describe('refusalOf, identifications counted', () => {
  const ports = standInPorts({
    appEnv: 'test',
    publicBaseUrl: 'http://localhost:3000',
    log: () => {},
    emailFrom: 'hello@example.test',
  });
  const deps = { ...ports, siteOrigin: 'http://localhost:3000' };
  async function asked(who: keyof typeof standInPeople | 'visitor', path: string) {
    let identified = 0;
    const identify =
      who === 'visitor'
        ? null
        : () => {
            identified += 1;
            return ports.identify(standInPeople[who].token);
          };
    const status = await refusalOf({ host: 'localhost:3000', path }, identify, deps);
    return { status, identified };
  }
  it('identifies no one at a public page of a shown league', async () => {
    expect(await asked('stranger', '/north-valley/schedule')).toEqual({
      status: null,
      identified: 0,
    });
  });
  it('answers a hidden league exactly as no league, for a visitor and a stranger', async () => {
    for (const path of ['', '/schedule', '/admin', '/admin/people', '/score/x1']) {
      for (const who of ['visitor', 'stranger'] as const) {
        const hidden = await asked(who, `/quiet-pines${path}`);
        expect(hidden.status, `${who} ${path}`).toBe(404);
        expect(await asked(who, `/nobody-has-this${path}`), `${who} ${path}`).toEqual(hidden);
      }
    }
  });
  it('identifies the person where the answer depends on them', async () => {
    expect(await asked('owner', '/quiet-pines')).toEqual({ status: null, identified: 1 });
    expect(await asked('scheduler', '/north-valley/admin/people')).toEqual({
      status: 403,
      identified: 1,
    });
    expect(await asked('visitor', '/north-valley/admin/people')).toEqual({
      status: null,
      identified: 0,
    });
    expect(await asked('scheduler', '/north-valley/admin/settings/no-such-page')).toEqual({
      status: null,
      identified: 0,
    });
  });
});

describe("refusalOf, a game's page (part 2, T-988)", () => {
  const ports = standInPorts({
    appEnv: 'test',
    publicBaseUrl: 'http://localhost:3000',
    log: () => {},
    emailFrom: 'hello@example.test',
  });
  const deps = { ...ports, siteOrigin: 'http://localhost:3000' };
  const game = (n: number) => `01900000-0000-7000-8000-006a${n.toString(16).padStart(8, '0')}`;
  async function asked(who: 'visitor' | 'stranger', path: string) {
    let identified = 0;
    let read = 0;
    const identify =
      who === 'visitor'
        ? null
        : () => {
            identified += 1;
            return ports.identify(standInPeople[who].token);
          };
    const own = {
      gameShown: (leagueId: string, id: string) => {
        read += 1;
        return publicGameShown(ports, leagueId, id);
      },
      seasons: () => Promise.reject(new Error('no season read at a game page')),
      teamInSeason: () => Promise.reject(new Error('no team read at a game page')),
      playerShown: () => Promise.reject(new Error('no player read at a game page')),
    };
    const status = await refusalOf({ host: 'localhost:3000', path }, identify, deps, own);
    return { status, identified, read };
  }
  it('says nothing for a game the page shows, with one read and no identification', async () => {
    for (const n of [1, 2, 5]) {
      for (const who of ['visitor', 'stranger'] as const) {
        expect(await asked(who, `/north-valley/games/${game(n)}`)).toEqual({
          status: null,
          identified: 0,
          read: 1,
        });
      }
    }
  });
  it('answers 404 for a game not there, not public yet, or not an id', async () => {
    for (const who of ['visitor', 'stranger'] as const) {
      expect(await asked(who, `/north-valley/games/${game(99)}`)).toEqual({
        status: 404,
        identified: 0,
        read: 1,
      });
      expect((await asked(who, `/north-valley/games/${game(6)}`)).status).toBe(404);
      expect(await asked(who, '/north-valley/games/not-a-game')).toEqual({
        status: 404,
        identified: 0,
        read: 0,
      });
    }
  });
  it("answers 404 for another league's game, and a hidden league's as no league's", async () => {
    expect((await asked('visitor', `/harbor-city/games/${game(2)}`)).status).toBe(404);
    const hidden = await asked('stranger', `/quiet-pines/games/${game(2)}`);
    expect(hidden).toEqual(await asked('stranger', `/nobody-has-this/games/${game(2)}`));
    expect(hidden).toEqual({ status: 404, identified: 1, read: 0 });
  });
});

describe('publicPageOf (part 3, T-992)', () => {
  const root = join(import.meta.dirname, '..', 'app', '[league]');
  it('knows every public page folder, and an address that is no page as missing', () => {
    const publicFolders = routeFolders(root, root).filter(
      (folder) => pagesAsk[folder]?.page === 'site' && !folder.includes('[...missing]'),
    );
    for (const folder of publicFolders) {
      const path = `/north-valley/${folder.replace(/\[\w+\]/g, 'x1')}`.replace(/\/$/, '');
      expect(
        publicPageOf(path, () => false),
        folder,
      ).toEqual({
        route: folder.replace(/\[\w+\]/g, '[id]'),
        id: folder.includes('[') ? 'x1' : null,
        season: null,
      });
    }
    for (const path of [
      '/north-valley/no-such-page',
      '/north-valley/about/x',
      '/north-valley/games',
      '/north-valley/players',
      '/north-valley/teams/a/b',
      '/north-valley/my/x',
      '/north-valley/score',
      '/north-valley/score/x/y',
      '/north-valley/admin/no-such-area',
      '/north-valley/admin/settings/no-such-page',
      '/north-valley/admin/registration',
    ]) {
      expect(
        publicPageOf(path, () => false),
        path,
      ).toBe('missing');
    }
  });
  it('reads the season and the decoded part as the page is handed them', () => {
    expect(publicPageOf('/north-valley/teams/hawk%20s?season=a&season=b', () => false)).toEqual({
      route: 'teams/[id]',
      id: 'hawk s',
      season: 'a',
    });
  });
  it('leaves the admin, the tracker, a trailing slash, a bad escape and placeholders to the page', () => {
    for (const path of [
      '/north-valley/admin/people',
      '/north-valley/score/x1',
      '/north-valley/teams/',
      '/north-valley/no%zz',
      '/signin/kept-emails',
    ]) {
      expect(
        publicPageOf(path, () => false),
        path,
      ).toBeNull();
    }
    expect(publicPageOf('/north-valley/register', () => true)).toBeNull();
    expect(publicPageOf('/north-valley/admin/registration', () => true)).toBeNull();
    expect(publicPageOf('/north-valley/register', () => false)).toBe('missing');
  });
});

describe('refusalOf, a page\'s own "not found" (part 3, T-992)', () => {
  const ports = standInPorts({
    appEnv: 'test',
    publicBaseUrl: 'http://localhost:3000',
    log: () => {},
    emailFrom: 'hello@example.test',
  });
  const deps = { ...ports, siteOrigin: 'http://localhost:3000' };
  let league = '';
  async function asked(who: 'visitor' | 'stranger', path: string) {
    let identified = 0;
    const reads: string[] = [];
    const identify =
      who === 'visitor'
        ? null
        : () => {
            identified += 1;
            return ports.identify(standInPeople[who].token);
          };
    const own = {
      gameShown: () => Promise.reject(new Error('no game read here')),
      seasons: (leagueId: string) => {
        reads.push('seasons');
        league = leagueId;
        return ports.publicStats.seasonsOf(leagueId);
      },
      teamInSeason: (leagueId: string, season: string, team: string) => {
        reads.push('team');
        return publicTeamInSeason(ports, leagueId, season, team);
      },
      playerShown: (leagueId: string, player: string) => {
        reads.push('player');
        return publicPlayerShown(ports, leagueId, player);
      },
      unreleasedShown: () => false,
    };
    const status = await refusalOf({ host: 'localhost:3000', path }, identify, deps, own);
    return { status, identified, reads };
  }
  it('says nothing for pages that are there, reading only what a page needs', async () => {
    for (const who of ['visitor', 'stranger'] as const) {
      expect(await asked(who, '/north-valley/schedule')).toEqual({
        status: null,
        identified: 0,
        reads: [],
      });
      expect(await asked(who, '/north-valley/standings?season=spring-2026')).toEqual({
        status: null,
        identified: 0,
        reads: ['seasons'],
      });
      expect(await asked(who, '/north-valley/teams/hawks')).toEqual({
        status: null,
        identified: 0,
        reads: ['seasons', 'team'],
      });
      expect((await asked(who, '/north-valley/stats')).status).toBeNull();
    }
    // A team asked with a season it did not play is the page's own redirect.
    expect(
      (await asked('visitor', '/north-valley/teams/no-such-team?season=fall-2026')).status,
    ).toBeNull();
  });
  it('answers 404 for a missing team, a season not shown and an address that is no page', async () => {
    for (const who of ['visitor', 'stranger'] as const) {
      expect(await asked(who, '/north-valley/teams/no-such-team')).toEqual({
        status: 404,
        identified: 0,
        reads: ['seasons', 'team'],
      });
      for (const page of ['', '/schedule', '/standings', '/stats', '/teams', '/teams/hawks']) {
        expect((await asked(who, `/north-valley${page}?season=nope`)).status, page).toBe(404);
      }
      expect(await asked(who, '/north-valley/no-such-page')).toEqual({
        status: 404,
        identified: 0,
        reads: [],
      });
      expect((await asked(who, '/north-valley/admin/no-such-area')).status).toBe(404);
    }
  });
  it('answers a hidden season exactly as a season that does not exist', async () => {
    for (const who of ['visitor', 'stranger'] as const) {
      const hidden = await asked(who, '/north-valley/schedule?season=winter-2027');
      expect(hidden).toEqual(await asked(who, '/north-valley/schedule?season=nope'));
      expect(hidden).toEqual({ status: 404, identified: 0, reads: ['seasons'] });
    }
  });
  it('answers 404 for a missing player, and nothing for one with a page', async () => {
    await asked('visitor', '/north-valley/stats');
    const seasons = await ports.publicStats.seasonsOf(league);
    const links = await ports.publicStats
      .readStoreOf(league)
      .playerTeams(seasons.find((s) => s.isCurrent)?.id ?? '');
    const person = links[0]?.personId ?? '';
    const sealed = playerAddress.sealedOf(league, person) ?? '';
    expect(sealed).not.toBe('');
    expect(await asked('visitor', `/north-valley/players/${sealed}`)).toEqual({
      status: null,
      identified: 0,
      reads: ['player'],
    });
    const nobody = playerAddress.sealedOf(league, '01900000-0000-7000-8000-00000000dead') ?? '';
    for (const who of ['visitor', 'stranger'] as const) {
      expect((await asked(who, `/north-valley/players/${nobody}`)).status).toBe(404);
      expect((await asked(who, '/north-valley/players/not-a-player')).status).toBe(404);
    }
  });
  it('answers a hidden league as no league, before any page read', async () => {
    for (const rest of [
      '/teams/hawks',
      '/no-such-page',
      '/admin/no-such-area',
      '/schedule?season=nope',
    ]) {
      const hidden = await asked('stranger', `/quiet-pines${rest}`);
      expect(hidden, rest).toEqual(await asked('stranger', `/nobody-has-this${rest}`));
      expect(hidden, rest).toEqual({ status: 404, identified: 1, reads: [] });
    }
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

describe('keptPublicPageOf (step 2.176 part 3, T-997)', () => {
  it('is every public page but "my", which reads the session and is never kept', () => {
    expect(keptPublicPageOf('/north-valley', () => false)).toEqual({
      route: '',
      id: null,
      season: null,
    });
    expect(keptPublicPageOf('/north-valley/players/x1?stage=all', () => false)).toMatchObject({
      route: 'players/[id]',
    });
    expect(keptPublicPageOf('/north-valley/no-such-page', () => false)).toBe('missing');
    for (const path of ['/north-valley/my', '/north-valley/my/leave', '/north-valley/my?x=1']) {
      expect(
        publicPageOf(path, () => false),
        path,
      ).not.toBeNull();
      expect(
        keptPublicPageOf(path, () => false),
        path,
      ).toBeNull();
    }
    // A league whose short name begins "my" is not "my".
    expect(keptPublicPageOf('/my-league/standings', () => false)).toMatchObject({
      route: 'standings',
    });
    expect(keptPublicPageOf('/north-valley/admin', () => false)).toBeNull();
  });
});

describe('accountProblemAt (step 2.176 fix after GitHub, R-21)', () => {
  const ports = standInPorts({
    appEnv: 'test',
    publicBaseUrl: 'http://localhost:3000',
    log: () => {},
    emailFrom: 'hello@example.test',
  });
  const as = (who: keyof typeof standInPeople) => () => ports.identify(standInPeople[who].token);
  it('sends a person with no name from a kept public page to the name screen, holding it', async () => {
    expect(await accountProblemAt('/north-valley/schedule', as('unnamed'))).toBe(
      '/account?next=%2Fnorth-valley%2Fschedule',
    );
    expect(await accountProblemAt('/north-valley', as('unnamed'))).toBe(
      '/account?next=%2Fnorth-valley',
    );
    expect(await accountProblemAt('/north-valley/standings?season=x', as('unnamed'))).toBe(
      '/account?next=%2Fnorth-valley%2Fstandings%3Fseason%3Dx',
    );
  });
  it('sends nobody else, and asks nothing where the page reads the session itself', async () => {
    expect(await accountProblemAt('/north-valley/schedule', null)).toBeNull();
    expect(await accountProblemAt('/north-valley/schedule', as('stranger'))).toBeNull();
    let asked = 0;
    const counted = () => {
      asked += 1;
      return ports.identify(standInPeople.unnamed.token);
    };
    for (const path of [
      '/north-valley/my',
      '/north-valley/admin',
      '/account',
      '/north-valley/x/y',
    ]) {
      expect(await accountProblemAt(path, counted, () => false), path).toBeNull();
    }
    expect(asked).toBe(0);
  });
  it('treats a session that ended as a visitor (the page does the same)', async () => {
    const ended = () => Promise.resolve({ ok: false, error: { code: 'session-ended' } } as const);
    expect(await accountProblemAt('/north-valley/schedule', ended)).toBeNull();
  });
});
