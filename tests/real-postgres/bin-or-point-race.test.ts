// Two admins tidying a league at once, on two real connections (step 2.230, T-780). A
// remove puts a row in the bin after checking that nothing live names it; an add makes
// something name a row after checking that it is not in the bin. Each holds the row first
// (the remove FOR NO KEY UPDATE, the add FOR SHARE), so one waits for the other and then
// reads what it committed. Each case holds the first command just after its T-780 lock,
// starts the second, proves the second waits on a lock the first holds ("did not race"
// otherwise), lets the first commit, and expects the second refused with its own code
// (each code has its words in the message files). Then 200 tries of both at once, with no
// hold: never both committed, never a deadlock.
//
// Covered here: a person in the bin and a roster place (people.remove_person against
// teams.add_to_roster), a division in the bin and a team put in it (leagues.remove_division
// against teams.create_team), and a team or a court in the bin and a game published for it
// (teams.remove_team and scheduling.remove_court against scheduling.publish_schedule, with a
// schedule draft adding the game made first). The draft already names the team or court,
// so a remove that holds first is refused for that draft's game and the publication then
// commits; the race the hold closes is a remove reading between the draft going and the
// game arriving. A division in the bin and a sub-division put under it
// (leagues.remove_division against leagues.create_division). And a person in the bin and a new season copying a roster that names
// them (leagues.start_season, teams and rosters carried): the copy holds the people its
// rosters name before it reads them. Then what comes back from the bin (review of step
// 2.230): a team brought back into a division going to the bin (leagues.restore_team
// against leagues.remove_division), and a game given its place back, put back after it
// was called off or brought back from the bin, while its team or court goes to the bin
// (games.put_game_back and leagues.restore_game against teams.remove_team and
// scheduling.remove_court). Neither remove counts a game called off or in the bin, so
// only the hold keeps the two apart.
import {
  addDraftGame,
  addToRoster,
  createCourt,
  createDivision,
  createTeam,
  publishSchedule,
  putGameBack,
  removeCourt,
  removeDivision,
  removePerson,
  removeTeam,
  removeVenue,
  restoreCourt,
  restoreGame,
  restoreTeam,
  startSeason,
  type BinTx,
  type CommandDeps,
  type GamesTx,
  type LeaguesTx,
  type PeopleTx,
  type RestoreGameTx,
  type SchedulingTx,
  type TeamsTx,
} from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  binStore,
  commandTransaction,
  divisionsStore,
  gamesStore,
  isDeadlock,
  jobsStore,
  leaguesStore,
  liveGamesStore,
  onceMoreOnDeadlock,
  peopleStore,
  schedulingStore,
  teamsStore,
  withTransaction,
  type PostgresDriver,
} from '@srleagues/database';
import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { appDatabase, fresh, makeMadeUpLeague, ownerSession } from './server.ts';

const db = appDatabase(2);
let owner: PostgresDriver;

beforeAll(async () => {
  owner = await ownerSession();
}, 120_000);
afterAll(async () => {
  await owner.close();
  await db.close();
});

type AllTx = TeamsTx & PeopleTx & LeaguesTx & SchedulingTx & BinTx & GamesTx & RestoreGameTx;
/** The rows T-780 guards, as the second command's held statement names its table. */
type GuardedTable = 'people' | 'teams' | 'divisions' | 'venues' | 'courts';
type Scope = Parameters<typeof teamsStore>[0];

/**
 * True once exactly one other session waits on a lock held by exactly one, and it waits on
 * a row of `table`: PostgreSQL gives a session waiting for a row lock the lock on that row
 * (a `tuple` lock of the table) while it waits for the holder's transaction, so a wait on
 * some other lock met first (the league row, a draft row) does not count; false after 10 s.
 */
async function theTwoMet(table: GuardedTable): Promise<boolean> {
  for (let tries = 0; tries < 100; tries += 1) {
    const row = await owner.query<{ waiting: number; held: number; onTheRow: boolean }>(
      `select w.pid as waiting, cardinality(pg_blocking_pids(w.pid)) as held,
              exists (select 1 from pg_locks t
                      where t.pid = w.pid and t.locktype = 'tuple'
                        and t.relation = $1::regclass) as "onTheRow"
       from (select distinct l.pid from pg_locks l
             where not l.granted and l.pid <> pg_backend_pid()) w`,
      [`public.${table}`],
    );
    const only = row.rows.length === 1 ? row.rows[0]! : undefined;
    if (only !== undefined && only.held === 1 && only.onTheRow) return true;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  return false;
}

function watched<T>(promise: Promise<T>) {
  const state = { settled: false, promise };
  promise.then(
    () => (state.settled = true),
    () => (state.settled = true),
  );
  return state;
}

const stores = (scope: Scope): AllTx => ({
  jobs: jobsStore(scope),
  access: accessStore(scope),
  activity: activityLogStore(scope),
  bin: binStore(scope),
  games: gamesStore(scope),
  teams: teamsStore(scope),
  people: peopleStore(scope),
  leagues: leaguesStore(scope),
  divisions: divisionsStore(scope),
  scheduling: schedulingStore(scope),
});
const depsOf = (transaction: CommandDeps<AllTx>['transaction']): CommandDeps<AllTx> => ({
  transaction,
  events: [],
  log: () => {},
  now: () => 0,
});
const plain = depsOf(commandTransaction<AllTx>(db, stores));

/** The T-780 locks a command may be held after. */
type HeldLock =
  | 'person-to-bin'
  | 'person-shared'
  | 'division-to-bin'
  | 'division-shared'
  | 'parent-shared'
  | 'team-to-bin'
  | 'court-to-bin'
  | 'venue-to-bin'
  | 'venue-shared'
  | 'places-shared'
  | 'team-division-shared'
  | 'bin-game-parts-shared'
  | 'game-parts-shared';

/** Commands run with these stop, once, right after they took the named T-780 lock. */
function heldAfter(lock: HeldLock) {
  let reached: () => void = () => {};
  const locked = new Promise<void>((resolve) => (reached = resolve));
  let open: () => void = () => {};
  const gate = new Promise<void>((resolve) => (open = resolve));
  let held = false;
  const pause = async () => {
    if (held) return;
    held = true;
    reached();
    await gate;
  };
  const deps = depsOf(
    commandTransaction<AllTx>(db, (scope) => {
      const made = stores(scope);
      return {
        ...made,
        people: {
          ...made.people,
          lockToBin: async (id) => {
            await made.people.lockToBin(id);
            if (lock === 'person-to-bin') await pause();
          },
        },
        divisions: {
          ...made.divisions,
          lockToBin: async (id) => {
            await made.divisions.lockToBin(id);
            if (lock === 'division-to-bin') await pause();
          },
          lockShared: async (id) => {
            const live = await made.divisions.lockShared(id);
            if (lock === 'parent-shared') await pause();
            return live;
          },
        },
        scheduling: {
          ...made.scheduling,
          lockCourtToBin: async (id) => {
            await made.scheduling.lockCourtToBin(id);
            if (lock === 'court-to-bin') await pause();
          },
          lockVenueToBin: async (id) => {
            await made.scheduling.lockVenueToBin(id);
            if (lock === 'venue-to-bin') await pause();
          },
          lockVenueShared: async (id) => {
            await made.scheduling.lockVenueShared(id);
            if (lock === 'venue-shared') await pause();
          },
          lockPlacesShared: async (teamIds, venueIds, courts) => {
            await made.scheduling.lockPlacesShared(teamIds, venueIds, courts);
            if (lock === 'places-shared') await pause();
          },
        },
        bin: {
          ...made.bin,
          lockTeamDivisionShared: async (id) => {
            await made.bin.lockTeamDivisionShared(id);
            if (lock === 'team-division-shared') await pause();
          },
          lockGamePartsShared: async (id) => {
            await made.bin.lockGamePartsShared(id);
            if (lock === 'bin-game-parts-shared') await pause();
          },
        },
        games: {
          ...made.games,
          lockPartsShared: async (id) => {
            await made.games.lockPartsShared(id);
            if (lock === 'game-parts-shared') await pause();
          },
        },
        teams: {
          ...made.teams,
          lockToBin: async (id) => {
            await made.teams.lockToBin(id);
            if (lock === 'team-to-bin') await pause();
          },
          lockPersonShared: async (id) => {
            const live = await made.teams.lockPersonShared(id);
            if (lock === 'person-shared') await pause();
            return live;
          },
          lockDivisionShared: async (id) => {
            const live = await made.teams.lockDivisionShared(id);
            if (lock === 'division-shared') await pause();
            return live;
          },
        },
      };
    }),
  );
  return { deps, locked, open };
}

/** A made-up league with a season, a team and a division in it, and its owner. */
async function league() {
  const id = await makeMadeUpLeague(`tidy-${fresh()}`);
  const facts = (
    await owner.query<{ season: string; owner: string }>(
      `select s.id as season, l.owner_account_id as owner
       from public.seasons s join public.leagues l on l.id = s.league_id
       where s.league_id = $1 limit 1`,
      [id],
    )
  ).rows[0]!;
  const team = await newTeamIn(id, facts.season);
  return { id, season: facts.season, owner: facts.owner, team };
}
type League = Awaited<ReturnType<typeof league>>;

const newTeamIn = async (leagueId: string, seasonId: string) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id)
       values ($1, $2, $3, $4, 'everyone', public.uuid_v7()) returning id`,
      [leagueId, seasonId, `team-${fresh()}`, `Made-up Team ${fresh()}`],
    )
  ).rows[0]!.id;

/** What a pair works on: a row, and the schedule draft naming it when there is one. */
type Made = {
  readonly id: string;
  readonly draft?: { readonly draftId: string; readonly version: number };
  readonly basedOnRevision?: number | null;
  /** What the add brings back: a team in the bin, or a game called off or in the bin. */
  readonly back?: { readonly id: string; readonly version: number };
};

/** A schedule draft adding one game between two teams, at a court or none. */
async function draftGame(
  l: League,
  homeTeamId: string,
  awayTeamId: string,
  place: { readonly venueId: string; readonly court: string | null } | undefined,
): Promise<Pick<Made, 'draft' | 'basedOnRevision'>> {
  const basis = (
    await owner.query<{ draft: string | null; version: number | null; latest: number | null }>(
      `select (select id from public.schedule_drafts where season_id = $1) as draft,
              (select version from public.schedule_drafts where season_id = $1) as version,
              (select max(number) from public.schedule_revisions where season_id = $1) as latest`,
      [l.season],
    )
  ).rows[0]!;
  const made = await addDraftGame(
    as(l),
    {
      seasonId: l.season,
      basedOnRevision: basis.latest,
      version: basis.version,
      draftId: basis.draft,
      gameId: randomUUID(),
      homeTeamId,
      awayTeamId,
      roundId: null,
      date: '2027-03-06',
      time: '18:00',
      venueId: place?.venueId ?? null,
      court: place?.court ?? null,
      recording: null,
    },
    plain,
  );
  if (!made.ok) throw new Error(`the draft game was refused: ${JSON.stringify(made.error)}`);
  return {
    draft: { draftId: made.value.draftId, version: made.value.version },
    basedOnRevision: made.value.basedOnRevision,
  };
}

const newDraftedTeam = async (l: League): Promise<Made> => {
  const id = await newTeamIn(l.id, l.season);
  return { id, ...(await draftGame(l, id, l.team, undefined)) };
};
const newVenue = async (l: League) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.venues (league_id, name) values ($1, $2) returning id`,
      [l.id, `Made-up Hall ${fresh()}`],
    )
  ).rows[0]!.id;
const newCourt = async (l: League) => {
  const venueId = await newVenue(l);
  const court = `Court ${fresh()}`;
  const id = (
    await owner.query<{ id: string }>(
      `insert into public.courts (league_id, venue_id, name) values ($1, $2, $3) returning id`,
      [l.id, venueId, court],
    )
  ).rows[0]!.id;
  return { id, venueId, court };
};
const newDraftedCourt = async (l: League): Promise<Made> => {
  const { id, venueId, court } = await newCourt(l);
  const away = await newTeamIn(l.id, l.season);
  return { id, ...(await draftGame(l, l.team, away, { venueId, court })) };
};

/** A venue, and a draft adding a game there with no court. */
const newDraftedVenue = async (l: League): Promise<Made> => {
  const venueId = await newVenue(l);
  const away = await newTeamIn(l.id, l.season);
  return { id: venueId, ...(await draftGame(l, l.team, away, { venueId, court: null })) };
};
/** A venue with a court of it in the bin. */
const venueWithCourtInBin = async (l: League): Promise<Made> => {
  const venueId = await newVenue(l);
  const court = (
    await owner.query<{ id: string }>(
      `insert into public.courts (league_id, venue_id, name, deleted_at)
       values ($1, $2, $3, now()) returning id`,
      [l.id, venueId, `Court ${fresh()}`],
    )
  ).rows[0]!.id;
  return { id: venueId, back: { id: court, version: 0 } };
};
/** A venue with a game there, no court, called off or in the bin. */
const venueWithGame = (state: 'cancelled' | 'binned') => async (l: League) => {
  const venueId = await newVenue(l);
  const away = await newTeamIn(l.id, l.season);
  return { id: venueId, back: await gameOf(l, l.team, away, { venueId, id: null }, state) };
};

/** A published game between two teams, at a court or none, called off or in the bin. */
async function gameOf(
  l: League,
  homeTeamId: string,
  awayTeamId: string,
  at: { readonly venueId: string; readonly id: string | null } | undefined,
  state: 'cancelled' | 'binned',
): Promise<{ readonly id: string; readonly version: number }> {
  const stage =
    (
      await owner.query<{ id: string }>(
        `select id from public.stages where season_id = $1 order by id limit 1`,
        [l.season],
      )
    ).rows[0]?.id ??
    (
      await owner.query<{ id: string }>(
        `insert into public.stages (league_id, season_id, name) values ($1, $2, 'Regular season')
         returning id`,
        [l.id, l.season],
      )
    ).rows[0]!.id;
  return (
    await owner.query<{ id: string; version: number }>(
      `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id,
         capture_mode, starts_at, venue_id, court_id, status, deleted_at)
       values ($1, $2, $3, $4, $5, 'final', '2027-03-06T18:00:00Z', $6, $7, $8,
         case when $9 then now() end)
       returning id, version`,
      [
        l.id,
        l.season,
        stage,
        homeTeamId,
        awayTeamId,
        at?.venueId ?? null,
        at?.id ?? null,
        state === 'cancelled' ? 'cancelled' : 'scheduled',
        state === 'binned',
      ],
    )
  ).rows[0]!;
}
const teamWithGame = (state: 'cancelled' | 'binned') => async (l: League) => {
  const id = await newTeamIn(l.id, l.season);
  return { id, back: await gameOf(l, id, l.team, undefined, state) };
};
const courtWithGame = (state: 'cancelled' | 'binned') => async (l: League) => {
  const court = await newCourt(l);
  const away = await newTeamIn(l.id, l.season);
  return { id: court.id, back: await gameOf(l, l.team, away, court, state) };
};
/** A division, and a team of it in the bin. */
const divisionWithTeamInBin = async (l: League): Promise<Made> => {
  const id = await newDivision(l);
  const team = (
    await owner.query<{ id: string }>(
      `insert into public.teams (league_id, season_id, slug, name, stats_visibility, lineage_id,
         division_id, deleted_at)
       values ($1, $2, $3, $4, 'everyone', public.uuid_v7(), $5, now()) returning id`,
      [l.id, l.season, `team-${fresh()}`, `Made-up Team ${fresh()}`, id],
    )
  ).rows[0]!.id;
  return { id, back: { id: team, version: 0 } };
};
const backOf = (made: Made) => {
  if (made.back === undefined) throw new Error('nothing to bring back was made');
  return made.back;
};
const putBack = (l: League, made: Made, deps: CommandDeps<AllTx>) =>
  putGameBack(
    as(l),
    { gameId: backOf(made).id, version: backOf(made).version, reason: 'cancelledByMistake' },
    deps,
  );
const restoreTheGame = (l: League, made: Made, deps: CommandDeps<AllTx>) =>
  restoreGame(as(l), { gameId: backOf(made).id }, deps);
const publish = (l: League, made: Made, deps: CommandDeps<AllTx>) =>
  publishSchedule(
    as(l),
    {
      seasonId: l.season,
      basedOnRevision: made.basedOnRevision ?? null,
      draftId: made.draft?.draftId ?? randomUUID(),
      version: made.draft?.version ?? 1,
    },
    deps,
  );

const newPerson = async (l: League) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.people (league_id, first_name, last_name)
       values ($1, 'Made-up', $2) returning id`,
      [l.id, `Player${fresh()}`],
    )
  ).rows[0]!.id;
const newDivision = async (l: League) =>
  (
    await owner.query<{ id: string }>(
      `insert into public.divisions (league_id, season_id, name) values ($1, $2, $3) returning id`,
      [l.id, l.season, `Division ${fresh()}`],
    )
  ).rows[0]!.id;

const as = (l: League) => ({ leagueId: l.id, accountId: l.owner, requestId: randomUUID() });

type Pair = {
  readonly name: string;
  readonly make: (l: League) => Promise<Made>;
  readonly remove: (l: League, made: Made, deps: CommandDeps<AllTx>) => Promise<unknown>;
  readonly add: (l: League, made: Made, deps: CommandDeps<AllTx>) => Promise<unknown>;
  /** The table of the row the two meet on. */
  readonly table: GuardedTable;
  readonly removeLock: HeldLock;
  readonly addLock: HeldLock;
  /** The remove's refusal when the add committed first. */
  readonly removeRefused: string;
  /** The add's refusal when the remove committed first. */
  readonly addRefused: string;
  /**
   * When the row is already named by the add's own draft, a remove that holds first is
   * refused with its usual code and the add then commits: the add is never refused.
   */
  readonly namedBeforeTheRace?: true;
};

const removeTheVenue = (l: League, { id: venueId }: Made, deps: CommandDeps<AllTx>) =>
  removeVenue(as(l), { venueId }, deps);

const idOnly = (make: (l: League) => Promise<string>) => async (l: League) => ({
  id: await make(l),
});

const pairs: readonly Pair[] = [
  {
    name: 'a person in the bin and a roster place',
    make: idOnly(newPerson),
    remove: (l, { id: personId }, deps) => removePerson(as(l), { personId }, deps),
    add: (l, { id: personId }, deps) => addToRoster(as(l), { teamId: l.team, personId }, deps),
    table: 'people',
    removeLock: 'person-to-bin',
    addLock: 'person-shared',
    removeRefused: 'person-on-a-roster',
    addRefused: 'person-not-found',
  },
  {
    name: 'a division in the bin and a team put in it',
    make: idOnly(newDivision),
    remove: (l, { id: divisionId }, deps) => removeDivision(as(l), { divisionId }, deps),
    add: (l, { id: divisionId }, deps) =>
      createTeam(
        as(l),
        {
          seasonId: l.season,
          name: `Made-up Team ${fresh()}`,
          shortName: `team-${fresh()}`,
          divisionId,
        },
        deps,
      ),
    removeLock: 'division-to-bin',
    addLock: 'division-shared',
    table: 'divisions',
    removeRefused: 'division-has-teams',
    addRefused: 'division-not-found',
  },
  {
    name: 'a division in the bin and a sub-division put under it',
    make: idOnly(newDivision),
    remove: (l, { id: divisionId }, deps) => removeDivision(as(l), { divisionId }, deps),
    add: (l, { id: parentDivisionId }, deps) =>
      createDivision(
        as(l),
        { seasonId: l.season, parentDivisionId, name: `Division ${fresh()}` },
        deps,
      ),
    removeLock: 'division-to-bin',
    addLock: 'parent-shared',
    table: 'divisions',
    removeRefused: 'division-has-subdivisions',
    addRefused: 'parent-not-found',
  },
  {
    name: 'a team in the bin and a game published for it',
    make: newDraftedTeam,
    remove: (l, { id: teamId }, deps) => removeTeam(as(l), { teamId }, deps),
    add: publish,
    table: 'teams',
    removeLock: 'team-to-bin',
    addLock: 'places-shared',
    removeRefused: 'team-has-games-to-play',
    addRefused: 'unknown-team',
    namedBeforeTheRace: true,
  },
  {
    name: 'a court in the bin and a game published at it',
    make: newDraftedCourt,
    remove: (l, { id: courtId }, deps) => removeCourt(as(l), { courtId }, deps),
    add: publish,
    table: 'courts',
    removeLock: 'court-to-bin',
    addLock: 'places-shared',
    removeRefused: 'court-has-games-to-come',
    addRefused: 'unknown-court',
    namedBeforeTheRace: true,
  },
  {
    name: 'a division in the bin and a team of it brought back',
    make: divisionWithTeamInBin,
    remove: (l, { id: divisionId }, deps) => removeDivision(as(l), { divisionId }, deps),
    add: (l, made, deps) => restoreTeam(as(l), { teamId: backOf(made).id }, deps),
    table: 'divisions',
    removeLock: 'division-to-bin',
    addLock: 'team-division-shared',
    removeRefused: 'division-has-teams',
    addRefused: 'team-division-in-bin',
  },
  {
    name: 'a venue in the bin and a game published there with no court',
    make: newDraftedVenue,
    remove: removeTheVenue,
    add: publish,
    table: 'venues',
    removeLock: 'venue-to-bin',
    addLock: 'places-shared',
    removeRefused: 'venue-has-games-to-come',
    addRefused: 'unknown-venue',
    namedBeforeTheRace: true,
  },
  {
    name: 'a venue in the bin and a court of it brought back',
    make: venueWithCourtInBin,
    remove: removeTheVenue,
    add: (l, made, deps) => restoreCourt(as(l), { courtId: backOf(made).id }, deps),
    table: 'venues',
    removeLock: 'venue-to-bin',
    addLock: 'venue-shared',
    removeRefused: 'venue-has-courts',
    addRefused: 'court-venue-in-bin',
  },
  {
    name: 'a venue in the bin and a court made at it',
    make: idOnly(newVenue),
    remove: removeTheVenue,
    add: (l, { id: venueId }, deps) =>
      createCourt(as(l), { venueId, name: `Court ${fresh()}` }, deps),
    table: 'venues',
    removeLock: 'venue-to-bin',
    addLock: 'venue-shared',
    removeRefused: 'venue-has-courts',
    addRefused: 'venue-not-found',
  },
  ...(
    [
      ['a team', 'teams', teamWithGame, 'team-to-bin', 'team-has-games-to-play'],
      ['a court', 'courts', courtWithGame, 'court-to-bin', 'court-has-games-to-come'],
      ['a venue', 'venues', venueWithGame, 'venue-to-bin', 'venue-has-games-to-come'],
    ] as const
  ).flatMap(([what, table, make, removeLock, removeRefused]): Pair[] => {
    const remove =
      table === 'teams'
        ? (l: League, { id: teamId }: Made, deps: CommandDeps<AllTx>) =>
            removeTeam(as(l), { teamId }, deps)
        : table === 'courts'
          ? (l: League, { id: courtId }: Made, deps: CommandDeps<AllTx>) =>
              removeCourt(as(l), { courtId }, deps)
          : removeTheVenue;
    return [
      {
        name: `${what} in the bin and its game put back after it was called off`,
        make: make('cancelled'),
        remove,
        add: putBack,
        table,
        removeLock,
        addLock: 'game-parts-shared',
        removeRefused,
        addRefused: 'game-part-in-bin',
      },
      {
        name: `${what} in the bin and its game brought back from the bin`,
        make: make('binned'),
        remove,
        add: restoreTheGame,
        table,
        removeLock,
        addLock: 'bin-game-parts-shared',
        removeRefused,
        addRefused: 'game-part-in-bin',
      },
    ];
  }),
];

describe('two admins at the same moment (T-780)', () => {
  for (const pair of pairs) {
    for (const first of ['remove', 'add'] as const) {
      it(`${pair.name}: the ${first} holds the row, the other waits and is refused`, async () => {
        const l = await league();
        const made = await pair.make(l);
        const held = heldAfter(first === 'remove' ? pair.removeLock : pair.addLock);
        const run = (which: 'remove' | 'add', deps: CommandDeps<AllTx>) =>
          which === 'remove' ? pair.remove(l, made, deps) : pair.add(l, made, deps);
        const one = watched(run(first, held.deps));
        try {
          await held.locked;
          const two = watched(run(first === 'remove' ? 'add' : 'remove', plain));
          const met = await theTwoMet(pair.table);
          expect(met && !two.settled, 'did not race: the second command did not wait').toBe(true);
          held.open();
          if (first === 'remove' && pair.namedBeforeTheRace === true) {
            expect(await one.promise).toMatchObject({
              ok: false,
              error: { code: pair.removeRefused },
            });
            expect(await two.promise).toMatchObject({ ok: true });
          } else {
            expect(await one.promise).toMatchObject({ ok: true });
            expect(await two.promise).toMatchObject({
              ok: false,
              error: { code: first === 'remove' ? pair.addRefused : pair.removeRefused },
            });
          }
        } finally {
          held.open();
        }
      }, 120_000);
    }

    it(`${pair.name}: 200 tries at once, never both committed, no deadlock`, async () => {
      const l = await league();
      for (let tries = 0; tries < 200; tries += 1) {
        const made = await pair.make(l);
        const [removed, added] = await Promise.all([
          pair.remove(l, made, plain),
          pair.add(l, made, plain),
        ]);
        const committed = [removed, added].filter((r) => (r as { readonly ok: boolean }).ok).length;
        expect(committed, `try ${tries}: both committed`).toBeLessThan(2);
      }
    }, 600_000);
  }

  it('a person in the bin and a new season copying a roster that names them: the copy waits', async () => {
    const l = await league();
    const personId = await newPerson(l);
    await owner.query(
      `insert into public.roster_entries (league_id, team_id, person_id) values ($1, $2, $3)`,
      [l.id, l.team, personId],
    );
    const held = heldAfter('person-to-bin');
    const removing = watched(removePerson(as(l), { personId }, held.deps));
    try {
      await held.locked;
      const starting = watched(
        startSeason(
          as(l),
          { slug: `next-${fresh()}`, name: `Next ${fresh()}`, carry: 'teams-and-rosters' },
          plain,
        ),
      );
      const met = await theTwoMet('people');
      expect(met && !starting.settled, 'did not race: the copy did not wait').toBe(true);
      held.open();
      expect(await removing.promise).toMatchObject({
        ok: false,
        error: { code: 'person-on-a-roster' },
      });
      expect(await starting.promise).toMatchObject({
        ok: true,
        value: { copied: { rosterEntries: 1 } },
      });
    } finally {
      held.open();
    }
  }, 120_000);
});

/**
 * The one hold of more than one person (the season copy, in id order) against the one
 * writer of people that takes them in another order: a tracker batch renaming two players
 * at the scorer's table, the later id first (T-780, T-782; the confirming look, Medium 1).
 * The batch here is the tracker's own rename query (`liveGames.changeTablePlayer`, in its
 * savepoint) in a transaction of its own; the game lock it takes before them in the real
 * batch is on the game, which the copy never asks for, so it is left out.
 */
describe('a season copy and a tracker batch renaming two of its people (T-782)', () => {
  /**
   * A league with two people its team's scorer added at the table, waiting for review, the
   * lower id first: the table renames only those (S-45; change-table-player.ts refuses the
   * rename of any other, step 2.278, fix 1). The season copy carries them too.
   */
  async function twoRostered() {
    const l = await league();
    const game = await gameOf(l, l.team, await newTeamIn(l.id, l.season), undefined, 'cancelled');
    const people = [await newPerson(l), await newPerson(l)].sort();
    const entries: string[] = [];
    for (const personId of people) {
      entries.push(
        (
          await owner.query<{ id: string }>(
            `insert into public.roster_entries
               (league_id, team_id, person_id, added_at_game_id, needs_review)
             values ($1, $2, $3, $4, true) returning id`,
            [l.id, l.team, personId, game.id],
          )
        ).rows[0]!.id,
      );
    }
    return {
      l,
      low: { person: people[0]!, entry: entries[0]! },
      high: { person: people[1]!, entry: entries[1]! },
    };
  }
  const lastNameOf = async (personId: string) =>
    (
      await owner.query<{ last_name: string }>(
        `select last_name from public.people where id = $1`,
        [personId],
      )
    ).rows[0]!.last_name;

  /**
   * The batch renames the higher id, lets the start run until the copy waits on that
   * person, waits `pause` ms, then renames the lower id. PostgreSQL looks for a deadlock in
   * a session that has waited one second (deadlock_timeout): renamed at once, the copy has
   * waited longer and is the one ended; renamed after more than a second, the copy looked
   * before the cycle was closed and the batch is the one ended.
   */
  async function race(pause: number) {
    const { l, low, high } = await twoRostered();
    const ends: unknown[] = [];
    let runs = 0;
    const start = () => {
      runs += 1;
      return startSeason(
        as(l),
        { slug: `next-${fresh()}`, name: `Next ${fresh()}`, carry: 'teams-and-rosters' },
        plain,
      ).catch((thrown: unknown) => {
        ends.push(thrown);
        throw thrown;
      });
    };
    let renamedHigh: () => void = () => {};
    const highHeld = new Promise<void>((resolve) => (renamedHigh = resolve));
    let open: () => void = () => {};
    const gate = new Promise<void>((resolve) => (open = resolve));
    // The batch: its own transaction, begun here and stopped after its first rename. The
    // start is begun outside it (a transaction is never opened inside another's work).
    const batch = withTransaction(db, { leagueId: l.id, accountId: l.owner }, async (scope) => {
      const live = liveGamesStore(scope);
      const first = await live.changeTablePlayer(high.entry, high.person, {
        firstName: 'Made-up',
        lastName: 'Renamed High',
      });
      renamedHigh();
      await gate;
      const second = await live.changeTablePlayer(low.entry, low.person, {
        firstName: 'Made-up',
        lastName: 'Renamed Low',
      });
      return { first, second };
    });
    let met = false;
    let starting: { readonly promise: Promise<unknown>; readonly settled: boolean } | undefined;
    try {
      await highHeld;
      starting = watched(onceMoreOnDeadlock(start));
      met = (await theTwoMet('people')) && !starting.settled;
      await new Promise((resolve) => setTimeout(resolve, pause));
    } finally {
      open();
    }
    const renamed = await batch;
    expect(met, 'did not race: the copy did not wait on the renamed person').toBe(true);
    const started = await starting!.promise;
    return { renamed, started, runs, ends, low, high };
  }

  it('renamed at once: the copy is the one ended, and the start runs once more and succeeds', async () => {
    const { renamed, started, runs, ends, low, high } = await race(0);
    expect(ends.length, 'no deadlock met: the two did not cross').toBe(1);
    expect(isDeadlock(ends[0])).toBe(true);
    expect(runs).toBe(2);
    expect(started).toMatchObject({ ok: true, value: { copied: { rosterEntries: 2 } } });
    expect(renamed).toEqual({ first: 'changed', second: 'changed' });
    expect(await lastNameOf(high.person)).toBe('Renamed High');
    expect(await lastNameOf(low.person)).toBe('Renamed Low');
  }, 120_000);

  it('renamed after a second: the batch is the one ended, its rename not saved and nothing half-written', async () => {
    const { renamed, started, runs, ends, low, high } = await race(1_500);
    expect(ends).toEqual([]);
    expect(runs).toBe(1);
    expect(started).toMatchObject({ ok: true, value: { copied: { rosterEntries: 2 } } });
    // The rename the database ended is `failed`, which the tracker answers `not-saved`
    // (table-players.ts); its savepoint is rolled back, the batch's other rename kept.
    expect(renamed).toEqual({ first: 'changed', second: 'failed' });
    expect(await lastNameOf(high.person)).toBe('Renamed High');
    expect(await lastNameOf(low.person)).not.toBe('Renamed Low');
  }, 120_000);
});
