// The public schedule, teams and roster queries (step 2.39): only what a visitor may
// see, in the order a page needs, with names only through the name function (T-81), and
// nothing private in any answer (T-29, R-16).
import type { PGlite } from '@electric-sql/pglite';
import {
  defaultNamePolicy,
  findPrivateFields,
  privateValuesOf,
  publicViewer,
  type PublicDisplay,
  type ShownName,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createDatabase } from '../db/create-database.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import type { LeagueScope } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import {
  freshSchema,
  newGame,
  newLeague,
  newPerson,
  newRosterEntry,
  newRound,
  newSeason,
  newStage,
  newTeam,
  one,
  unique,
  type MadeLeague,
} from '../schema/schema.test-helper.ts';
import { findLeagueTimeZone } from './find-league-time-zone.ts';
import { findPublicGameFacts } from './find-public-game-facts.ts';
import { findPublicSeason } from './find-public-season.ts';
import { findPublicTeam } from './find-public-team.ts';
import { listGameTeams } from './list-game-teams.ts';
import { listPublicGames } from './list-public-games.ts';
import { listPublicRoster } from './list-public-roster.ts';
import { listPublicRosters } from './list-public-rosters.ts';
import { listPublicSchedule } from './list-public-schedule.ts';
import { listPublicSeasons } from './list-public-seasons.ts';
import { listPublicTeams } from './list-public-teams.ts';
import { listSeasonTeams } from './list-season-teams.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let league: MadeLeague;
let other: MadeLeague;
let seasonId: string;
let draftSeasonId: string;
let hawks: string;
let owls: string;
let draftTeam: string;
let firstGame: string;
let binnedGame: string;
let draftGame: string;
let oldSeasonId: string;
let display: PublicDisplay;

const people = {
  child: { first: 'Zuri', last: 'Mbeki', email: 'zuri.parent@example.test', born: '2012-03-04' },
  initials: { first: 'Layla', last: 'Hassan' },
  removed: { first: 'Omar', last: 'Farouk' },
  former: { first: 'Nadia', last: 'Petrov' },
};

beforeAll(async () => {
  pglite = await freshSchema();
  league = await newLeague(pglite, unique('pub'));
  other = await newLeague(pglite, unique('pub'));
  await pglite.query(
    "update leagues set audience = 'youth', time_zone = 'America/Chicago' where id = $1",
    [league.leagueId],
  );
  const L = league.leagueId;
  seasonId = await newSeason(pglite, L, league.defaultProgramId, {
    slug: 'fall-2026',
    isCurrent: true,
  });
  await pglite.query(
    "update seasons set status = 'active', starts_on = '2026-09-01' where id = $1",
    [seasonId],
  );
  const old = await newSeason(pglite, L, league.defaultProgramId, { slug: 'fall-2025' });
  oldSeasonId = old;
  await pglite.query(
    "update seasons set status = 'completed', starts_on = '2025-09-01' where id = $1",
    [old],
  );
  draftSeasonId = await newSeason(pglite, L, league.defaultProgramId, { slug: 'winter-2027' });
  hawks = await newTeam(pglite, L, seasonId, { slug: 'hawks', name: 'Hawks' });
  owls = await newTeam(pglite, L, seasonId, { slug: 'owls', name: 'Owls' });
  const binnedTeam = await newTeam(pglite, L, seasonId, { slug: 'gone', name: 'Gone' });
  await pglite.query('update teams set deleted_at = now() where id = $1', [binnedTeam]);
  await pglite.query("update teams set stats_visibility = 'staff' where id = $1", [owls]);
  draftTeam = await newTeam(pglite, L, draftSeasonId, { slug: 'draft-team' });
  const draftTeam2 = await newTeam(pglite, L, draftSeasonId, { slug: 'draft-team-2' });

  const stage = await newStage(pglite, L, seasonId);
  const r1 = await newRound(pglite, L, seasonId, 1);
  const r2 = await newRound(pglite, L, seasonId, 2);
  await pglite.query(
    "update rounds set label = 'Opening week', date = '2026-11-01' where id = $1",
    [r1],
  );
  await pglite.query("update rounds set date = '2026-12-06' where id = $1", [r2]);
  const venue = await one<{ id: string }>(
    pglite,
    "insert into venues (league_id, name, address) values ($1, 'North Gym', '1 Court St') returning id",
    [L],
  );
  firstGame = await newGame(pglite, {
    leagueId: L,
    seasonId,
    stageId: stage,
    homeTeamId: hawks,
    awayTeamId: owls,
    columns: {
      round_id: r1,
      game_number: 7,
      status: 'final',
      home_score: 40,
      away_score: 31,
      // Won in the first overtime (step 2.200).
      overtime_periods: 1,
      finalized_at: new Date('2026-11-01T20:00:00Z'),
      starts_at: new Date('2026-11-01T18:00:00Z'),
      venue_id: venue.id,
    },
  });
  await newGame(pglite, {
    leagueId: L,
    seasonId,
    stageId: stage,
    homeTeamId: owls,
    awayTeamId: hawks,
    columns: { round_id: r2, starts_at: new Date('2026-12-06T18:00:00Z') },
  });
  await newGame(pglite, {
    leagueId: L,
    seasonId,
    stageId: stage,
    homeTeamId: owls,
    awayTeamId: hawks,
    columns: { starts_at: new Date('2026-12-13T18:00:00Z') },
  });
  binnedGame = await newGame(pglite, {
    leagueId: L,
    seasonId,
    stageId: stage,
    homeTeamId: owls,
    awayTeamId: hawks,
    columns: { round_id: r2 },
  });
  await pglite.query('update games set deleted_at = now() where id = $1', [binnedGame]);
  const draftStage = await newStage(pglite, L, draftSeasonId);
  draftGame = await newGame(pglite, {
    leagueId: L,
    seasonId: draftSeasonId,
    stageId: draftStage,
    homeTeamId: draftTeam,
    awayTeamId: draftTeam2,
  });

  const child = await newPerson(pglite, L, {
    firstName: people.child.first,
    lastName: people.child.last,
  });
  await pglite.query(
    'update people set contact_email = $2, birth_date = $3, is_minor = true where id = $1',
    [child, people.child.email, people.child.born],
  );
  const initials = await newPerson(pglite, L, {
    firstName: people.initials.first,
    lastName: people.initials.last,
  });
  await pglite.query("update people set visibility = 'initials', is_minor = false where id = $1", [
    initials,
  ]);
  const removed = await newPerson(pglite, L, {
    firstName: people.removed.first,
    lastName: people.removed.last,
  });
  await pglite.query("update people set visibility = 'removed' where id = $1", [removed]);
  const former = await newPerson(pglite, L, {
    firstName: people.former.first,
    lastName: people.former.last,
  });
  await newRosterEntry(pglite, L, hawks, child, { jersey: '4' });
  await newRosterEntry(pglite, L, hawks, initials, { jersey: '5', role: 'captain' });
  await newRosterEntry(pglite, L, hawks, removed, { jersey: '6' });
  const leftEntry = await newRosterEntry(pglite, L, hawks, former, { jersey: '7' });
  await pglite.query("update roster_entries set left_on = '2026-11-15' where id = $1", [leftEntry]);

  db = createDatabase({ kind: 'pglite', pglite });
  display = { viewer: publicViewer(L), policy: defaultNamePolicy };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const inLeague = <T>(work: (scope: LeagueScope) => Promise<T>) =>
  withTransaction(db, { leagueId: league.leagueId }, work);

describe('seasons', () => {
  it('offers running and finished seasons, newest first, never one being set up', async () => {
    const seasons = await inLeague((scope) => listPublicSeasons(scope));
    expect(seasons.map((s) => [s.slug, s.status, s.isCurrent])).toEqual([
      ['fall-2026', 'active', true],
      ['fall-2025', 'completed', false],
    ]);
  });

  it('finds the current season, or the one `?season=` names, but not a draft', async () => {
    expect((await inLeague((scope) => findPublicSeason(scope)))?.slug).toBe('fall-2026');
    expect(
      (await inLeague((scope) => findPublicSeason(scope, { seasonSlug: 'fall-2025' })))?.slug,
    ).toBe('fall-2025');
    expect(
      await inLeague((scope) => findPublicSeason(scope, { seasonSlug: 'winter-2027' })),
    ).toBeUndefined();
  });

  it('finds nothing in another league', async () => {
    const found = await withTransaction(db, { leagueId: other.leagueId }, (scope) =>
      findPublicSeason(scope),
    );
    expect(found).toBeUndefined();
  });

  it('gives each season offered the id the other public queries take', async () => {
    const seasons = await inLeague((scope) => listPublicSeasons(scope));
    const current = await inLeague((scope) => findPublicSeason(scope));
    expect(seasons[0]?.id).toBe(seasonId);
    expect(seasons[0]).toEqual({ ...current, sportKey: 'basketball' });
    expect(seasons.map((s) => s.id)).not.toContain(draftSeasonId);
  });
});

describe("a league's clock and one game's facts (step 2.93)", () => {
  it("reads the league's time zone, and none for a league in the bin", async () => {
    expect(await inLeague((scope) => findLeagueTimeZone(scope))).toBe('America/Chicago');
    const binned = await newLeague(pglite, unique('pub'));
    await pglite.query('update leagues set deleted_at = now() where id = $1', [binned.leagueId]);
    expect(
      await withTransaction(db, { leagueId: binned.leagueId }, (scope) =>
        findLeagueTimeZone(scope),
      ),
    ).toBeUndefined();
  });

  it("gives a published game's number, venue and season from its one row", async () => {
    const facts = await inLeague((scope) => findPublicGameFacts(scope, seasonId, firstGame));
    expect(facts).toEqual({
      number: 7,
      // November 1 at 18:00 UTC is that day in Chicago, the league's zone.
      localDate: '2026-11-01',
      venue: { name: 'North Gym', address: '1 Court St', mapLink: null },
      courtName: null,
      season: { slug: 'fall-2026', isCurrent: true },
      // Its round is not marked Playoffs, so it is in the regular stage (step 2.303, S-298).
      playoff: false,
    });
    expect(findPrivateFields(facts, { privateValues: [] })).toEqual([]);
  });

  it('gives nothing for a game in the bin, of a season being set up, or of another season', async () => {
    expect(
      await inLeague((scope) => findPublicGameFacts(scope, seasonId, binnedGame)),
    ).toBeUndefined();
    expect(
      await inLeague((scope) => findPublicGameFacts(scope, draftSeasonId, draftGame)),
    ).toBeUndefined();
    expect(
      await inLeague((scope) => findPublicGameFacts(scope, oldSeasonId, firstGame)),
    ).toBeUndefined();
  });

  it("gives nothing of this league's game in another league", async () => {
    expect(
      await withTransaction(db, { leagueId: other.leagueId }, (scope) =>
        findPublicGameFacts(scope, seasonId, firstGame),
      ),
    ).toBeUndefined();
  });
});

describe('schedule', () => {
  it('lists published games by round with phases, and the unplaced one after', async () => {
    const schedule = await inLeague((scope) => listPublicSchedule(scope, seasonId, '2026-11-20'));
    if (schedule === undefined) throw new Error('no schedule');
    expect(schedule.season.slug).toBe('fall-2026');
    expect(schedule.rounds.map((r) => [r.number, r.label, r.phase, r.games.length])).toEqual([
      [1, 'Opening week', 'past', 1],
      [2, null, 'current', 1],
    ]);
    expect(schedule.unplacedGames).toHaveLength(1);
    const first = schedule.rounds[0]?.games[0];
    expect(first).toMatchObject({
      status: 'final',
      homeScore: 40,
      awayScore: 31,
      overtimePeriods: 1,
      localDate: '2026-11-01',
      venue: { name: 'North Gym', address: '1 Court St', mapLink: null },
    });
    expect(first?.homeTeam.name).toBe('Hawks');
    expect(findPrivateFields(schedule, { privateValues: [] })).toEqual([]);
  });

  it('seats a week with no day and no game (awards only) in its own week, upcoming, never current (2.322)', async () => {
    // A league of its own, so no other case here sees its season.
    const mine = await newLeague(pglite, unique('pub'));
    const season = await newSeason(pglite, mine.leagueId, mine.defaultProgramId, {
      slug: 'awards-weeks',
      isCurrent: true,
    });
    await pglite.query("update seasons set status = 'active' where id = $1", [season]);
    const week1 = await newRound(pglite, mine.leagueId, season, 1);
    await newRound(pglite, mine.leagueId, season, 2);
    const week3 = await newRound(pglite, mine.leagueId, season, 3);
    await pglite.query("update rounds set date = '2026-11-01' where id = $1", [week1]);
    await pglite.query("update rounds set date = '2026-11-15' where id = $1", [week3]);
    const schedule = await withTransaction(db, { leagueId: mine.leagueId }, (scope) =>
      listPublicSchedule(scope, season, '2026-11-10'),
    );
    expect(schedule?.rounds.map((r) => [r.number, r.phase])).toEqual([
      [1, 'past'],
      [2, 'upcoming'],
      [3, 'current'],
    ]);
  });

  it('shows no schedule for a season being set up', async () => {
    expect(
      await inLeague((scope) => listPublicSchedule(scope, draftSeasonId, '2026-11-20')),
    ).toBeUndefined();
  });

  it("lists one team's games, and none of a season being set up", async () => {
    const mine = await inLeague((scope) => listPublicGames(scope, seasonId, owls));
    expect(mine).toHaveLength(3);
    // The final game's overtime periods; none for the games still to play.
    expect(mine.map((g) => [g.status, g.overtimePeriods])).toEqual([
      ['final', 1],
      ['scheduled', null],
      ['scheduled', null],
    ]);
    // Each game's regulation periods, from its season's rules (the starting set: halves),
    // for a card open while it ends (step 2.200).
    expect(mine.map((g) => g.periods)).toEqual([2, 2, 2]);
    expect(await inLeague((scope) => listPublicGames(scope, draftSeasonId))).toEqual([]);
  });
});

describe('teams and rosters', () => {
  it("lists the season's teams (not the one in the bin), restricted ones as totals only", async () => {
    const teams = await inLeague((scope) => listPublicTeams(scope, seasonId, display));
    expect(teams.map((t) => [t.slug, t.statsShown])).toEqual([
      ['hawks', 'player_lines'],
      ['owls', 'team_totals'],
    ]);
    expect(await inLeague((scope) => listPublicTeams(scope, draftSeasonId, display))).toEqual([]);
  });

  it('finds a team by its short name', async () => {
    expect((await inLeague((scope) => findPublicTeam(scope, seasonId, 'hawks', display)))?.id).toBe(
      hawks,
    );
    expect(
      await inLeague((scope) => findPublicTeam(scope, seasonId, 'gone', display)),
    ).toBeUndefined();
    expect(
      await inLeague((scope) => findPublicTeam(scope, draftSeasonId, 'draft-team', display)),
    ).toBeUndefined();
  });

  it('shows a youth league first names and initials, marks the former player, and leaks nothing', async () => {
    const roster = await inLeague((scope) => listPublicRoster(scope, hawks, display));
    const names = roster.lines.map((line) => [line.jerseyNumber, line.name, line.former]);
    expect(names).toEqual([
      ['4', { shown: true, text: 'Zuri M.' }, false],
      // An adult whose request for initials was recorded: it keeps taking effect though
      // this league does not let adults ask now (R-27).
      ['5', { shown: true, text: 'L. H.' }, false],
      // Taken off public pages: a nameless line with no number either (S-398, step 2.346).
      [null, { shown: false, why: 'removed' }, false],
      ['7', { shown: true, text: 'Nadia P.' }, true],
    ]);
    const shown = (line: number): ShownName =>
      roster.lines[line]?.name ?? { shown: false, why: 'no_name' };
    const privateValues = [
      ...privateValuesOf(
        {
          firstName: people.child.first,
          lastName: people.child.last,
          nameRequest: 'none',
          birthDate: people.child.born,
          contactEmail: people.child.email,
        },
        shown(0),
      ),
      ...privateValuesOf(
        {
          firstName: people.initials.first,
          lastName: people.initials.last,
          nameRequest: 'initials',
        },
        { shown: true, text: 'L. H.' },
      ),
      ...privateValuesOf(
        { firstName: people.removed.first, lastName: people.removed.last, nameRequest: 'removed' },
        shown(2),
      ),
      ...privateValuesOf(
        { firstName: people.former.first, lastName: people.former.last, nameRequest: 'none' },
        shown(3),
      ),
    ];
    expect(findPrivateFields(roster, { privateValues })).toEqual([]);
  });

  it('shows nothing for a team of a season being set up', async () => {
    const roster = await inLeague((scope) => listPublicRoster(scope, draftTeam, display));
    expect(roster.lines).toEqual([]);
  });

  it('reads several teams in one answer, each as its own read gives it (2.232)', async () => {
    const many = await inLeague((scope) =>
      listPublicRosters(scope, [hawks, owls, draftTeam], display),
    );
    for (const team of [hawks, owls, draftTeam]) {
      const one = await inLeague((scope) => listPublicRoster(scope, team, display));
      expect(many.get(team) ?? { shared: true, lines: [] }).toEqual(one);
    }
    expect(many.get(hawks)?.lines.length).toBeGreaterThan(0);
    // A team with no one on it is not in the answer.
    expect(many.has(draftTeam)).toBe(false);
    expect(await inLeague((scope) => listPublicRosters(scope, [], display))).toEqual(new Map());
  });
});

describe("a roster kept to the team's staff (S-259)", () => {
  const keep = (visibility: string) =>
    pglite.query('update teams set roster_visibility = $1 where id = $2', [visibility, hawks]);
  const as = (viewer: Partial<PublicDisplay['viewer']>): PublicDisplay => ({
    ...display,
    viewer: { ...display.viewer, ...viewer },
  });

  it("sends a visitor and another team's coach none of its people; its coach and an admin all", async () => {
    const before = await inLeague((scope) => listPublicRoster(scope, hawks, display));
    const sent = JSON.stringify(before);
    // What must not leave: every shown name and every shirt number of the roster.
    const secrets = before.lines.flatMap((line) => [
      ...(line.name.shown ? [line.name.text] : []),
      ...(line.jerseyNumber === null ? [] : [`"jerseyNumber":"${line.jerseyNumber}"`]),
    ]);
    expect(secrets.length).toBeGreaterThan(4);
    for (const secret of secrets) expect(sent).toContain(secret);
    const { slug } = await one<{ slug: string }>(pglite, 'select slug from teams where id = $1', [
      hawks,
    ]);
    await keep('staff');
    try {
      for (const viewer of [display, as({ staffOfTeamIds: [owls] })]) {
        const roster = await inLeague((scope) => listPublicRoster(scope, hawks, viewer));
        expect(roster).toEqual({ shared: false, lines: [] });
        const many = await inLeague((scope) => listPublicRosters(scope, [hawks, owls], viewer));
        expect(many.get(hawks)).toEqual({ shared: false, lines: [] });
        // The other team is unchanged: no one on it, so not in the answer, as before.
        expect(many.has(owls)).toBe(false);
        const team = await inLeague((scope) => findPublicTeam(scope, seasonId, slug, viewer));
        expect(team).toMatchObject({ rosterShared: false, statsShown: 'team_totals' });
        const listed = await inLeague((scope) => listPublicTeams(scope, seasonId, viewer));
        expect(listed.find((t) => t.id === hawks)?.rosterShared).toBe(false);
        const out = JSON.stringify([roster, [...many], team, listed]);
        for (const secret of secrets) expect(out).not.toContain(secret);
      }
      for (const viewer of [as({ staffOfTeamIds: [hawks] }), as({ leagueAdmin: true })]) {
        expect(await inLeague((scope) => listPublicRoster(scope, hawks, viewer))).toEqual({
          ...before,
          shared: true,
        });
        const team = await inLeague((scope) => findPublicTeam(scope, seasonId, slug, viewer));
        expect(team?.rosterShared).toBe(true);
      }
      // Another league's admin is no one here.
      const elsewhere = as({
        leagueId: other.leagueId,
        leagueAdmin: true,
        staffOfTeamIds: [hawks],
      });
      expect(await inLeague((scope) => listPublicRoster(scope, hawks, elsewhere))).toEqual({
        shared: false,
        lines: [],
      });
      // Read through another league, this league's staff-only team is no team at all: its
      // setting is not read there, and the answer is the one for a team that does not exist.
      const inOther = <T>(work: (scope: LeagueScope) => Promise<T>) =>
        withTransaction(db, { leagueId: other.leagueId }, work);
      const visitorThere = as({ leagueId: other.leagueId });
      const noTeam = '01900000-0000-7000-8000-0000000fffff';
      expect(await inOther((scope) => listPublicRoster(scope, hawks, visitorThere))).toEqual(
        await inOther((scope) => listPublicRoster(scope, noTeam, visitorThere)),
      );
      const manyThere = await inOther((scope) =>
        listPublicRosters(scope, [hawks, noTeam], visitorThere),
      );
      expect(manyThere.has(noTeam)).toBe(false);
      expect(manyThere.has(hawks)).toBe(false);
    } finally {
      await keep('shown');
    }
    expect(await inLeague((scope) => listPublicRoster(scope, hawks, display))).toEqual(before);
  });

  it('withholds the same team in every season when any team of its lineage is kept to staff (fixes 2 to 5)', async () => {
    const L = league.leagueId;
    const { lineage_id: lineage } = await one<{ lineage_id: string }>(
      pglite,
      'select lineage_id from teams where id = $1',
      [hawks],
    );
    // Last season's Hawks (a completed season, public), and next season's (being set up).
    const lastYear = await newTeam(pglite, L, oldSeasonId, {
      slug: 'hawks',
      name: 'Hawks',
      lineageId: lineage,
    });
    const nextYear = await newTeam(pglite, L, draftSeasonId, {
      slug: 'hawks',
      name: 'Hawks',
      lineageId: lineage,
    });
    await pglite.query("update seasons set starts_on = '2027-09-01' where id = $1", [
      draftSeasonId,
    ]);
    // A team of another lineage in last season: never withheld by the Hawks' setting.
    const stranger = await newTeam(pglite, L, oldSeasonId, { slug: 'kites', name: 'Kites' });
    const samira = await newPerson(pglite, L, { firstName: 'Samira', lastName: 'Okafor' });
    await pglite.query('update people set is_minor = false where id = $1', [samira]);
    await newRosterEntry(pglite, L, lastYear, samira, { jersey: '23' });
    const set = (team: string, visibility: string) =>
      pglite.query('update teams set roster_visibility = $1 where id = $2', [visibility, team]);
    const lastYearSent = (viewer: PublicDisplay) =>
      inLeague(async (scope) => ({
        roster: await listPublicRoster(scope, lastYear, viewer),
        many: [...(await listPublicRosters(scope, [lastYear, stranger], viewer))],
        team: await findPublicTeam(scope, oldSeasonId, 'hawks', viewer),
        listed: await listPublicTeams(scope, oldSeasonId, viewer),
        game: await listGameTeams(scope, [lastYear, stranger]),
        season: await listSeasonTeams(scope, oldSeasonId),
      }));
    const settingOf = (sent: Awaited<ReturnType<typeof lastYearSent>>, team: string) => [
      sent.game.find((row) => row.id === team)?.rosterVisibility,
      sent.season.find((row) => row.id === team)?.rosterVisibility,
    ];
    try {
      const before = await lastYearSent(display);
      const secrets = before.roster.lines.flatMap((line) => [
        ...(line.name.shown ? [line.name.text] : []),
        ...(line.jerseyNumber === null ? [] : [`"jerseyNumber":"${line.jerseyNumber}"`]),
      ]);
      expect(secrets).toContain('"jerseyNumber":"23"');
      expect(before.team?.rosterShared).toBe(true);
      expect(settingOf(before, lastYear)).toEqual(['shown', 'shown']);

      const hawksPage = async () =>
        (await inLeague((scope) => listPublicRoster(scope, hawks, display))).shared;
      const withheld = async () => {
        const sent = await lastYearSent(display);
        expect(sent.roster).toEqual({ shared: false, lines: [] });
        expect(new Map(sent.many).get(lastYear)).toEqual({ shared: false, lines: [] });
        expect(sent.team?.rosterShared).toBe(false);
        expect(sent.listed.find((t) => t.id === lastYear)?.rosterShared).toBe(false);
        expect(settingOf(sent, lastYear)).toEqual(['staff', 'staff']);
        expect(settingOf(sent, stranger)).toEqual(['shown', 'shown']);
        const out = JSON.stringify(sent);
        for (const secret of secrets) expect(out).not.toContain(secret);
      };

      // Next season's team (being set up) kept to staff: every season of the Hawks is
      // withheld, this season's and last season's (a completed one) too.
      await set(nextYear, 'staff');
      await withheld();
      expect(await hawksPage()).toBe(false);
      // Its own coach (last season's team) and the league's admins still get it.
      for (const viewer of [
        { ...display, viewer: { ...display.viewer, staffOfTeamIds: [lastYear] } },
        { ...display, viewer: { ...display.viewer, leagueAdmin: true } },
      ]) {
        expect((await lastYearSent(viewer)).roster).toEqual(before.roster);
      }
      // Switched back, every season shows them again.
      await set(nextYear, 'shown');
      expect(await lastYearSent(display)).toEqual(before);

      // Fix 5: any team of the lineage decides, whatever the order of the seasons. This
      // season's team kept to staff withholds last season too, next season's saying shown.
      await set(hawks, 'staff');
      expect(await hawksPage()).toBe(false);
      await withheld();
      await set(hawks, 'shown');
      expect(await lastYearSent(display)).toEqual(before);

      // A staff team in the bin still withholds the lineage (look 3, Medium 3).
      await set(nextYear, 'staff');
      await pglite.query('update teams set deleted_at = now() where id = $1', [nextYear]);
      await withheld();
      expect(await hawksPage()).toBe(false);
      // A season's start moved after the save: nothing changes (look 3, Medium 2).
      await pglite.query("update seasons set starts_on = '2020-01-01' where id = $1", [
        draftSeasonId,
      ]);
      await withheld();
      await set(nextYear, 'shown');
      expect(await lastYearSent(display)).toEqual(before);

      // The staff season completed: nothing changes, the season before is still withheld.
      await set(hawks, 'staff');
      await pglite.query("update seasons set status = 'completed' where id = $1", [seasonId]);
      try {
        await withheld();
        expect(await hawksPage()).toBe(false);
      } finally {
        await pglite.query("update seasons set status = 'active' where id = $1", [seasonId]);
      }
      await set(hawks, 'shown');

      // A completed season's own staff row reaches forward too: every season is withheld.
      await set(lastYear, 'staff');
      await withheld();
      expect(await hawksPage()).toBe(false);
      await set(lastYear, 'shown');
      expect(await lastYearSent(display)).toEqual(before);
      expect(await hawksPage()).toBe(true);
    } finally {
      await pglite.query('update teams set deleted_at = now() where id = any($1)', [
        [lastYear, nextYear, stranger],
      ]);
      await pglite.query("update teams set roster_visibility = 'shown' where id = $1", [hawks]);
      await pglite.query('update seasons set starts_on = null where id = $1', [draftSeasonId]);
    }
  });
});

describe('a game with a day but no time (step 2.159)', () => {
  it("takes its round's date as its day, in the schedule and in its own facts", async () => {
    const first = await one<{
      round_id: string;
      stage_id: string;
      home_team_id: string;
      away_team_id: string;
    }>(pglite, 'select round_id, stage_id, home_team_id, away_team_id from games where id = $1', [
      firstGame,
    ]);
    const game = await newGame(pglite, {
      leagueId: league.leagueId,
      seasonId,
      stageId: first.stage_id,
      homeTeamId: first.home_team_id,
      awayTeamId: first.away_team_id,
      columns: { round_id: first.round_id, starts_at: null },
    });
    // Its round, "Opening week", is dated November 1: the game's day, with no time.
    const facts = await inLeague((scope) => findPublicGameFacts(scope, seasonId, game));
    expect(facts?.localDate).toBe('2026-11-01');
    const listed = (await inLeague((scope) => listPublicGames(scope, seasonId))).find(
      (g) => g.id === game,
    );
    expect(listed?.startsAt).toBeNull();
    expect(listed?.localDate).toBe('2026-11-01');
  });
});
