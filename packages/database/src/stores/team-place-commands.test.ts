// Step 2.353 against the real database: a team's place (S-404, T-1093), a venue's ZIP code,
// a school's place given once (S-415), carrying a team over, and the staff-only read.
import type { PGlite } from '@electric-sql/pglite';
import {
  createClub,
  createVenue,
  emptyBin,
  getTeam,
  listSchoolPlaces,
  removeVenue,
  setClubPlace,
  setTeamClub,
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
import { binStore } from './bin-store.ts';
import { divisionsStore } from './divisions-store.ts';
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
      divisions: divisionsStore(scope),
      ...madeUpPlacesTx(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
      bin: binStore(scope),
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

  it('leaves its teams with no home gym once the gym is purged, and the purge goes through', async () => {
    const l = await league();
    const other = await league();
    const typed = await newTeam(pglite, l.leagueId, l.seasonId);
    const schooled = await newTeam(pglite, l.leagueId, l.seasonId);
    const theirs = await newTeam(pglite, other.leagueId, other.seasonId);
    const { venueId } = value(
      await createVenue(l.as, { name: 'Old gym', postalCode: '76503' }, deps),
    );
    const { venueId: theirGym } = value(
      await createVenue(other.as, { name: 'Their gym', postalCode: '76503' }, deps),
    );
    const { clubId } = value(
      await createClub(l.as, { name: 'Hollowmere', shortName: 'hollowmere' }, deps),
    );
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76504' }, deps));
    const home = (
      as: typeof l.as,
      teamId: string,
      version: number,
      venue: string,
      text: string | null,
    ) => setTeamPlace(as, { teamId, version, homeVenueId: venue, placeText: text }, deps);
    value(await home(l.as, typed, 1, venueId, '76501'));
    value(await setTeamClub(l.as, { teamId: schooled, version: 1, clubId }, deps));
    value(await home(l.as, schooled, 2, venueId, null));
    value(await home(other.as, theirs, 1, theirGym, null));
    value(await removeVenue(l.as, { venueId, version: 1 }, deps));
    value(await removeVenue(other.as, { venueId: theirGym, version: 1 }, deps));
    await pglite.query(
      `update public.venues set deleted_at = now() - interval '31 days' where id in ($1, $2)`,
      [venueId, theirGym],
    );
    const job = { leagueId: l.leagueId, accountId: null, requestId: 'job-1' };
    const purged = await deps.transaction(job, (tx) => emptyBin(tx as never, job, new Date()));
    expect(purged).toMatchObject({ venues: 1 });
    const venues = await pglite.query<{ id: string }>(
      'select id from public.venues where id in ($1, $2)',
      [venueId, theirGym],
    );
    expect(venues.rows).toEqual([{ id: theirGym }]);
    const teams = await pglite.query<{ id: string; home_venue_id: string | null }>(
      'select id, home_venue_id from public.teams where id in ($1, $2, $3) order by id',
      [typed, schooled, theirs],
    );
    expect(Object.fromEntries(teams.rows.map((t) => [t.id, t.home_venue_id]))).toEqual({
      [typed]: null,
      [schooled]: null,
      [theirs]: theirGym,
    });
    expect(await placeOf(l.as, typed)).toMatchObject({
      from: 'team',
      point: madeUpPoints['76501'],
      homeVenueId: null,
      homeVenueBinned: false,
    });
    expect(await placeOf(l.as, schooled)).toMatchObject({
      from: 'club',
      point: madeUpPoints['76504'],
      homeVenueId: null,
    });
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
    const { clubId } = value(
      await createClub(l.as, { name: 'Larkvale', shortName: 'larkvale' }, deps),
    );
    const teams = [
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
      await newTeam(pglite, l.leagueId, l.seasonId),
    ];
    const loner = await newTeam(pglite, l.leagueId, l.seasonId);
    for (const teamId of teams) {
      value(await setTeamClub(l.as, { teamId, version: 1, clubId }, deps));
    }
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76501' }, deps));
    for (const id of teams) {
      expect(await placeOf(l.as, id)).toMatchObject({ from: 'club', point: madeUpPoints['76501'] });
    }
    const [own] = teams as [string];
    // Version 2: putting it in the school counted as a change of the team (T-46).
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
    // A school in the bin gives its place to none of its teams (fix 2).
    await pglite.query('update public.clubs set deleted_at = now() where id = $1', [clubId]);
    expect(await placeOf(l.as, teams[1] ?? '')).toMatchObject({ from: null, point: null });
    expect(await placeOf(l.as, own)).toMatchObject({ from: 'team', point: madeUpPoints['76504'] });
  });
});

describe('making a school and putting a team in it or out (S-428)', () => {
  it('makes a school once per short name, and a team takes its place until taken out', async () => {
    const l = await league();
    const { clubId } = value(
      await createClub(l.as, { name: 'Brookfield', shortName: 'Brookfield' }, deps),
    );
    expect(await createClub(l.as, { name: 'Other', shortName: 'brookfield' }, deps)).toEqual({
      ok: false,
      error: { code: 'club-short-name-taken' },
    });
    const made = await pglite.query<{ name: string; slug: string }>(
      'select name, slug from public.clubs where id = $1',
      [clubId],
    );
    expect(made.rows).toEqual([{ name: 'Brookfield', slug: 'brookfield' }]);
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76502' }, deps));
    const teamId = await newTeam(pglite, l.leagueId, l.seasonId);
    value(await setTeamClub(l.as, { teamId, version: 1, clubId }, deps));
    expect(await placeOf(l.as, teamId)).toMatchObject({
      from: 'club',
      clubId,
      clubName: 'Brookfield',
      point: madeUpPoints['76502'],
    });
    expect(await setTeamClub(l.as, { teamId, version: 1, clubId: null }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    value(await setTeamClub(l.as, { teamId, version: 2, clubId: null }, deps));
    expect(await placeOf(l.as, teamId)).toMatchObject({ from: null, clubId: null });
    const written = await pglite.query<{ action: string }>(
      `select action from public.activity_log where league_id = $1
       and action in ('teams.create_club', 'teams.set_team_club') order by action`,
      [l.leagueId],
    );
    expect(written.rows.map((r) => r.action)).toEqual([
      'teams.create_club',
      'teams.set_team_club',
      'teams.set_team_club',
    ]);
  });

  it("refuses another league's school, and a team of an archived season", async () => {
    const l = await league();
    const other = await league();
    const { clubId: theirs } = value(
      await createClub(other.as, { name: 'Theirs', shortName: 'theirs' }, deps),
    );
    const teamId = await newTeam(pglite, l.leagueId, l.seasonId);
    expect(await setTeamClub(l.as, { teamId, version: 1, clubId: theirs }, deps)).toEqual({
      ok: false,
      error: { code: 'club-not-found' },
    });
    const { clubId } = value(await createClub(l.as, { name: 'Ours', shortName: 'ours' }, deps));
    await pglite.query(`update public.seasons set status = 'completed' where id = $1`, [
      l.seasonId,
    ]);
    expect(await setTeamClub(l.as, { teamId, version: 1, clubId }, deps)).toMatchObject({
      ok: false,
      error: { code: 'season-archived' },
    });
    // A school is of no season: making one is not refused for an archived season.
    value(await createClub(l.as, { name: 'Later', shortName: 'later' }, deps));
    const team = await pglite.query<{ club_id: string | null }>(
      'select club_id from public.teams where id = $1',
      [teamId],
    );
    expect(team.rows).toEqual([{ club_id: null }]);
  });
});

describe('where the schools are, the front door (step 2.354, S-416)', () => {
  it('lists each school once with its version and place, and each team in no school', async () => {
    const l = await league();
    const other = await league();
    const a = await newTeam(pglite, l.leagueId, l.seasonId, { name: 'Amber Varsity' });
    const b = await newTeam(pglite, l.leagueId, l.seasonId, { name: 'Amber JV' });
    const lone = await newTeam(pglite, l.leagueId, l.seasonId, { name: 'Zed Lone' });
    const binnedSchoolTeam = await newTeam(pglite, l.leagueId, l.seasonId, { name: 'Moss' });
    await newTeam(pglite, other.leagueId, other.seasonId, { name: 'Theirs' });
    const { clubId } = value(await createClub(l.as, { name: 'Amber', shortName: 'amber' }, deps));
    const { clubId: gone } = value(
      await createClub(l.as, { name: 'Gone', shortName: 'gone' }, deps),
    );
    value(await setTeamClub(l.as, { teamId: a, version: 1, clubId }, deps));
    value(await setTeamClub(l.as, { teamId: b, version: 1, clubId }, deps));
    value(await setTeamClub(l.as, { teamId: binnedSchoolTeam, version: 1, clubId: gone }, deps));
    await pglite.query('update public.clubs set deleted_at = now() where id = $1', [gone]);
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76501' }, deps));
    value(
      await setTeamPlace(
        l.as,
        { teamId: lone, version: 1, homeVenueId: null, placeText: '76502' },
        deps,
      ),
    );

    const listed = value(await listSchoolPlaces(l.as, { seasonId: l.seasonId }, deps));
    expect(listed.schools).toEqual([
      {
        clubId,
        name: 'Amber',
        version: 2,
        place: { text: '76501', point: madeUpPoints['76501'] },
        teams: ['Amber JV', 'Amber Varsity'],
        noPlace: [],
      },
    ]);
    expect(listed.loneTeams.map((t) => [t.name, t.version, t.from, t.own?.text ?? null])).toEqual([
      ['Moss', 2, null, null],
      ['Zed Lone', 2, 'team', '76502'],
    ]);
    // Another league's season is not found from here, and its teams are never listed.
    expect(await listSchoolPlaces(l.as, { seasonId: other.seasonId }, deps)).toMatchObject({
      ok: false,
    });
  });
});

describe('No place yet for a team in a school (step 2.364, S-450)', () => {
  it('holds against the school, is named, is carried over, and choosing the school clears it', async () => {
    const l = await league();
    const { clubId } = value(
      await createClub(l.as, { name: 'Junipine', shortName: 'junipine' }, deps),
    );
    const teamId = await newTeam(pglite, l.leagueId, l.seasonId, { name: 'Junipine STEM' });
    value(await setTeamClub(l.as, { teamId, version: 1, clubId }, deps));
    value(await setClubPlace(l.as, { clubId, version: 1, placeText: '76501' }, deps));
    expect((await placeOf(l.as, teamId)).from).toBe('club');
    value(
      await setTeamPlace(
        l.as,
        { teamId, version: 2, homeVenueId: null, placeText: null, noPlace: true },
        deps,
      ),
    );
    expect(await placeOf(l.as, teamId)).toMatchObject({
      from: null,
      point: null,
      noPlace: true,
      clubId,
    });
    const listed = value(await listSchoolPlaces(l.as, { seasonId: l.seasonId }, deps));
    expect(listed.schools).toMatchObject([
      { name: 'Junipine', teams: ['Junipine STEM'], noPlace: ['Junipine STEM'] },
    ]);

    // The database's own guard (0071): the mark never stands beside a typed place or a gym.
    await expect(
      pglite.query(`update public.teams set place_text = '76502' where id = $1`, [teamId]),
    ).rejects.toThrow(/teams_place_none_alone/);

    // Carried over to a new season with the team, as its place is (T-1093).
    const next = await newSeason(pglite, l.leagueId, l.defaultProgramId, { slug: 'next' });
    await deps.transaction(l.as, (tx) =>
      tx.leagues.copySeasonSetup({
        fromSeasonId: l.seasonId,
        toSeasonId: next,
        teams: true,
        rosters: false,
      }),
    );
    const carried = await pglite.query<{ id: string; place_none: boolean }>(
      'select id, place_none from public.teams where league_id = $1 and season_id = $2',
      [l.leagueId, next],
    );
    expect(carried.rows.map((r) => r.place_none)).toEqual([true]);
    expect((await placeOf(l.as, carried.rows[0]?.id ?? '')).from).toBeNull();

    // Choosing the school's place again clears the mark.
    value(
      await setTeamPlace(
        l.as,
        { teamId, version: 3, homeVenueId: null, placeText: null, noPlace: false },
        deps,
      ),
    );
    expect(await placeOf(l.as, teamId)).toMatchObject({ from: 'club', noPlace: false });
    const after = value(await listSchoolPlaces(l.as, { seasonId: l.seasonId }, deps));
    expect(after.schools).toMatchObject([{ name: 'Junipine', noPlace: [] }]);
  });
});
