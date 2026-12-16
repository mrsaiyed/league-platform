// Step 2.353 against the real database: a team's place (S-404, T-1093), a venue's ZIP code,
// a school's place given once (S-415), carrying a team over, and the staff-only read.
import type { PGlite } from '@electric-sql/pglite';
import {
  createVenue,
  getTeam,
  removeVenue,
  setClubPlace,
  setTeamPlace,
  type CommandDeps,
  type Job,
  type LeaguesTx,
  type PlacesTx,
  type TeamsTx,
  type VenuePlacesTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import { freshSchema, newLeague, newSeason, newTeam } from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { leaguesStore } from './leagues-store.ts';
import { madeUpPlacesTx, madeUpPoints } from './made-up-places.test-helper.ts';
import { schedulingStore } from './scheduling-store.ts';
import { teamsStore } from './teams-store.ts';

type Tx = TeamsTx & PlacesTx & VenuePlacesTx & LeaguesTx;
let pglite: PGlite;
let db: DatabaseHandle;
let deps: CommandDeps<Tx>;
beforeAll(async () => {
  pglite = await freshSchema();
  db = createDatabase({ kind: 'pglite', pglite });
  deps = {
    transaction: commandTransaction(db, (scope) => ({
      jobs: { enqueue: async (_job: Job) => {} },
      teams: teamsStore(scope),
      scheduling: schedulingStore(scope),
      leagues: leaguesStore(scope),
      ...madeUpPlacesTx(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
    })),
    events: [],
    log: () => {},
    now: () => 0,
  };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

function value<T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T {
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.error)}`);
  return result.value;
}

async function league() {
  const made = await newLeague(pglite);
  const seasonId = await newSeason(pglite, made.leagueId, made.defaultProgramId);
  const as = { leagueId: made.leagueId, accountId: made.ownerId, requestId: 'r-1' };
  return { ...made, seasonId, as };
}

const placeOf = async (
  as: { leagueId: string; accountId: string; requestId: string },
  id: string,
) => value(await getTeam(as, { teamId: id }, deps)).place;

describe('a team given a ZIP code or its home gym (S-404, T-1093)', () => {
  it('keeps the text and the point, and gives its nearest and farthest teams', async () => {
    const l = await league();
    const [a, b, c] = [
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
    ];
    const say = (teamId: string, placeText: string | null) =>
      setTeamPlace(l.as, { teamId, version: 1, homeVenueId: null, placeText }, deps);
    expect(value(await say(a, ' 76501 '))).toEqual({ version: 2 });
    value(await say(b, '76502'));
    value(await say(c, 'Rushfennel, TX'));
    const place = await placeOf(l.as, a);
    expect(place).toMatchObject({ from: 'team', point: madeUpPoints['76501'] });
    expect(place.own).toEqual({ text: '76501', point: madeUpPoints['76501'] });
    expect(place.nearest?.teamId).toBe(b);
    expect(place.farthest?.teamId).toBe(c);
    expect(place.farthest?.miles).toBeGreaterThan(30);
  });

  it('refuses an unknown ZIP naming it, and a town with several matches with the choices', async () => {
    const l = await league();
    const team = await newTeam(pglite, l.leagueId, l.seasonId);
    const say = (placeText: string) =>
      setTeamPlace(l.as, { teamId: team, version: 1, homeVenueId: null, placeText }, deps);
    expect(await say('99999')).toEqual({
      ok: false,
      error: { code: 'place-not-found', text: '99999' },
    });
    expect(await say('Springfield')).toEqual({
      ok: false,
      error: {
        code: 'place-has-choices',
        text: 'Springfield',
        choices: ['Springfield, IL', 'Springfield, MO'],
      },
    });
    expect((await placeOf(l.as, team)).from).toBeNull();
  });

  it("takes its home gym's point, and falls back to its own once the gym is in the bin", async () => {
    const l = await league();
    const team = await newTeam(pglite, l.leagueId, l.seasonId);
    expect(await createVenue(l.as, { name: 'Far gym', postalCode: '00000' }, deps)).toMatchObject({
      ok: false,
      error: { code: 'place-not-found', text: '00000' },
    });
    const { venueId } = value(await createVenue(l.as, { name: 'Gym', postalCode: '76503' }, deps));
    value(
      await setTeamPlace(
        l.as,
        { teamId: team, version: 1, homeVenueId: venueId, placeText: '76501' },
        deps,
      ),
    );
    expect(await placeOf(l.as, team)).toMatchObject({
      from: 'venue',
      point: madeUpPoints['76503'],
      homeVenueId: venueId,
    });
    value(await removeVenue(l.as, { venueId, version: 1 }, deps));
    expect(await placeOf(l.as, team)).toMatchObject({
      from: 'team',
      point: madeUpPoints['76501'],
      homeVenueBinned: true,
    });
    // A venue in the bin is no longer offered as a home.
    expect(
      await setTeamPlace(
        l.as,
        { teamId: team, version: 2, homeVenueId: venueId, placeText: null },
        deps,
      ),
    ).toEqual({ ok: false, error: { code: 'venue-not-found' } });
  });

  it('is carried over to a new season with the team', async () => {
    const l = await league();
    const team = await newTeam(pglite, l.leagueId, l.seasonId);
    value(
      await setTeamPlace(
        l.as,
        { teamId: team, version: 1, homeVenueId: null, placeText: '76502' },
        deps,
      ),
    );
    const next = await newSeason(pglite, l.leagueId, l.defaultProgramId, { slug: 'next' });
    await deps.transaction(l.as, (tx) =>
      tx.leagues.copySeasonSetup({
        fromSeasonId: l.seasonId,
        toSeasonId: next,
        teams: true,
        rosters: false,
      }),
    );
    const carried = await pglite.query<{ id: string }>(
      'select id from public.teams where league_id = $1 and season_id = $2',
      [l.leagueId, next],
    );
    const carriedId = carried.rows[0]?.id ?? '';
    expect(await placeOf(l.as, carriedId)).toMatchObject({
      from: 'team',
      own: { text: '76502', point: madeUpPoints['76502'] },
    });
  });
});

describe("a school's place, given once (S-415)", () => {
  it('places its three teams; a team with its own keeps it, whatever the school says', async () => {
    const l = await league();
    const club = await pglite.query<{ id: string }>(
      `insert into public.clubs (league_id, slug, name) values ($1, 'larkvale', 'Larkvale')
       returning id`,
      [l.leagueId],
    );
    const clubId = club.rows[0]?.id ?? '';
    const teams = [
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
    ];
    const loner = await newTeam(pglite, l.leagueId, l.seasonId);
    await pglite.query('update public.teams set club_id = $1 where id = any($2::uuid[])', [
      clubId,
      teams,
    ]);
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76501' }, deps));
    for (const id of teams) {
      expect(await placeOf(l.as, id)).toMatchObject({ from: 'club', point: madeUpPoints['76501'] });
    }
    const [own] = teams as [string];
    // Version 2: the club_id update above counted as a change of the team (T-46).
    value(
      await setTeamPlace(
        l.as,
        { teamId: own, version: 2, homeVenueId: null, placeText: '76504' },
        deps,
      ),
    );
    value(await setClubPlace(l.as, { clubId, version: 2, placeText: '76503' }, deps));
    expect(await placeOf(l.as, own)).toMatchObject({ from: 'team', point: madeUpPoints['76504'] });
    expect(await placeOf(l.as, teams[1] ?? '')).toMatchObject({
      from: 'club',
      point: madeUpPoints['76503'],
    });
    // A team with no school has its own place, or none.
    expect((await placeOf(l.as, loner)).from).toBeNull();
    expect(await setClubPlace(l.as, { clubId, version: 3, placeText: '12345' }, deps)).toEqual({
      ok: false,
      error: { code: 'place-not-found', text: '12345' },
    });
  });
});
