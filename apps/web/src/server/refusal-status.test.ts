// Step 2.217 (record 108): the kind of page the proxy asks the gate for, and the status it
// answers with, written by hand here, never taken from the pages' own calls.
import { readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { LeagueWant, ResolvedLeagueRequest } from './league-gate.ts';
import { refusalOf, refusalOfResolved, wantOfPath } from './refusal-status.ts';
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
