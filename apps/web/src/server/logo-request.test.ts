// Whom a logo's address shows the logo to (step 2.274, review M2): the league gate's own
// answer for a league page, with this request's facts and the gate's reads made by hand. A
// hidden league (a draft, a suspended league, one in the bin) is "not found" to a visitor;
// a public league's logo is shown to a visitor; a logo of another league is never served
// under this league's address; an address that is not the route's league shows nothing.
import { leagueUrl, ok, type AccessHolder, type LeagueStatus } from '@srleagues/core';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { RequestFacts } from './context.ts';
import type { GateDeps } from './league-gate.ts';
import { logoViewerOf } from './logo-request.ts';
import { logoAnswer } from './logos.ts';

const origin = 'http://localhost:3000';
let facts: RequestFacts = { host: 'localhost:3000', path: '/', session: null };
vi.mock('./this-request.ts', () => ({ thisRequestFacts: async () => facts }));
vi.mock('./config.ts', () => ({ getConfig: () => ({ PUBLIC_BASE_URL: origin }) }));

const id = (n: number) => `01900000-0000-7000-8000-0000000000${n.toString(16)}`;
type League = {
  readonly id: string;
  readonly slug: string;
  readonly status: LeagueStatus;
  readonly inBin: boolean;
};
const leagues: readonly League[] = [
  { id: id(0xd1), slug: 'draft-league', status: 'draft', inBin: false },
  { id: id(0xd2), slug: 'closed-league', status: 'suspended', inBin: false },
  { id: id(0xd3), slug: 'binned-league', status: 'live', inBin: true },
  { id: id(0xd4), slug: 'open-league', status: 'live', inBin: false },
  { id: id(0xd5), slug: 'other-league', status: 'live', inBin: false },
];
const member = id(0xa1);
const logoOf = (league: string) => `01900000-0000-7000-8000-0000000c00${league.slice(-2)}`;

const ports: Omit<GateDeps, 'siteOrigin'> = {
  newRequestId: () => 'request-1',
  findLeague: async (shortName) => {
    const found = leagues.find((l) => l.slug === shortName);
    return found === undefined
      ? undefined
      : {
          leagueId: found.id,
          slug: found.slug,
          status: found.status,
          inBin: found.inBin,
          forwarded: false,
        };
  },
  findLeagueById: async (leagueId) => {
    const found = leagues.find((l) => l.id === leagueId && !l.inBin);
    return found === undefined
      ? undefined
      : { id: found.id, slug: found.slug, status: found.status };
  },
  heldDeletedLeague: async () => false,
  accessOf: async (context): Promise<AccessHolder | undefined> =>
    context.accountId === member ? { accountId: member, isOwner: true, grants: [] } : undefined,
};

/** Each league's one kept logo, under its own league only. */
const files = {
  logoFile: async (leagueId: string, logoId: string) =>
    logoId === logoOf(leagueId) ? Uint8Array.from([0x89, 0x50, 0x4e, 0x47]) : undefined,
};

const signedIn: RequestFacts['session'] = ok({
  accountId: member,
  email: 'owner@example.test',
  emailConfirmed: true,
  sessionId: 's',
  hasPassword: true,
  passwordEnteredAt: null,
  lastSignInAt: new Date(0),
});

function asking(slug: string, logoId: string, session: RequestFacts['session'] = null) {
  facts = {
    host: 'localhost:3000',
    path: leagueUrl({ slug }, 'logo', { logo: logoId }),
    session,
  };
}

const leagueOf = (slug: string): League => {
  const found = leagues.find((l) => l.slug === slug);
  if (found === undefined) throw new Error(slug);
  return found;
};

beforeEach(() => {
  facts = { host: 'localhost:3000', path: '/', session: null };
});

describe('logoViewerOf (step 2.274, review M2)', () => {
  it.each(['draft-league', 'closed-league', 'binned-league'])(
    'a hidden league (%s) signed out: nothing is shown, the logo is not found',
    async (slug) => {
      const logo = logoOf(leagueOf(slug).id);
      asking(slug, logo);
      const viewer = await logoViewerOf(slug, ports);
      expect(viewer).toBeNull();
      expect((await logoAnswer(viewer, logo, files)).status).toBe(404);
    },
  );

  it('a public league signed out: its logo is shown, kept by any cache', async () => {
    const open = leagueOf('open-league');
    asking(open.slug, logoOf(open.id));
    const viewer = await logoViewerOf(open.slug, ports);
    expect(viewer).toEqual({ leagueId: open.id, signedIn: false });
    const answer = await logoAnswer(viewer, logoOf(open.id), files);
    expect(answer.status).toBe(200);
    expect(answer.headers.get('Cache-Control')).toMatch(/^public,/);
  });

  it("another league's logo id under this league's address is not found", async () => {
    const open = leagueOf('open-league');
    const other = logoOf(leagueOf('other-league').id);
    asking(open.slug, other);
    const viewer = await logoViewerOf(open.slug, ports);
    expect(viewer?.leagueId).toBe(open.id);
    expect((await logoAnswer(viewer, other, files)).status).toBe(404);
  });

  it("a draft league's owner signed in sees its logo, kept by no shared cache", async () => {
    const draft = leagueOf('draft-league');
    asking(draft.slug, logoOf(draft.id), signedIn);
    const viewer = await logoViewerOf(draft.slug, ports);
    expect(viewer).toEqual({ leagueId: draft.id, signedIn: true });
    const answer = await logoAnswer(viewer, logoOf(draft.id), files);
    expect(answer.headers.get('Cache-Control')).toMatch(/^private,/);
  });

  it("an address that is not the route's league shows nothing", async () => {
    const open = leagueOf('open-league');
    asking('other-league', logoOf(open.id));
    expect(await logoViewerOf(open.slug, ports)).toBeNull();
  });
});
