// The cases of `npm run check:real-database` that need rows another connection can see
// (step 2.208, builder 2): the data audit's (a), (b) and (c) on step 2.208's line. Two
// sessions only meet over committed rows, so these commit made-up leagues of their own,
// and run on step 2.202's throw-away PostgreSQL only: with --hosted each prints NOT RUN
// and its reason (T-641). (c) is the one case that writes as the tables' owner; it does
// so inside a transaction that is always rolled back, on this computer only.
//
// (a) Two sessions at the same moment, one removing a thing and one adding something that
// names it. Each side runs, in order, the statements its command runs today (named
// below), both read before either writes, as two admins' saves can. The safe answer is
// that they never both commit and nothing live then names a thing in the bin; today both
// commit (D-L8): each such case is a known gap (T-642, scripts/check-real-database-gaps.mjs)
// until step 2.230, whose builder changes the statements here to the ones that step makes
// the commands run, or better, calls the commands themselves (not done here: see the note).
// (b) The worker's own `bin.empty` (emptyBin through the worker's stores) for one league.
// (c) TRUNCATE of the activity log as the tables' owner: refused (42501) since step 2.231 (0044).
// (d) Step 2.208 part 2: four races of the app's own commands, called from Node, each
// side on a pool of its own (T-688): two publishes of one schedule, the same tap twice,
// a take-over while the first scorer sends, two results for one game. None is a gap today.
// Every league these commit goes in the run's ledger, removed at the end (check-real-
// database-world.mjs). None is run on a hosted database (T-643).
import { randomUUID } from 'node:crypto';
import { seasonRulesPreset } from '@srleagues/contracts';
import {
  addDraftGame,
  applyTrackerCommands,
  emptyBin,
  eventHandlers,
  openScoringSession,
  publishSchedule,
  recordFinalScore,
  takeOverScoring,
} from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  binStore,
  commandTransaction,
  createDatabase,
  gamesStore,
  jobsStore,
  liveGamesStore,
  schedulingStore,
  scoringSessionsStore,
  standingsStore,
} from '@srleagues/database';
import { codeOf } from './check-real-database-rules.mjs';
import { connectChecked as connect } from './check-real-database-world.mjs';

const rowsOf =
  (session) =>
  async (text, params = []) =>
    (await session.query(text, params)).rows;
const setFor = (rows, league = '', account = '') =>
  rows(`select set_config('app.league_id', $1, true), set_config('app.account_id', $2, true)`, [
    league,
    account,
  ]);

/** As the app, in a transaction that is committed (this computer's server only). */
async function committed(login, fn) {
  const session = await connect(login);
  try {
    await session.exec('begin');
    await session.exec('set local role app_user');
    const result = await fn(rowsOf(session));
    await session.exec('commit');
    return result;
  } catch (error) {
    await session.exec('rollback');
    throw error;
  } finally {
    await session.close();
  }
}

/** A committed made-up league with what the four pairs of (a) need. */
async function committedLeague(app, word, side, ledger) {
  return committed(app, async (rows) => {
    const one = async (text, params) => (await rows(text, params))[0] ?? {};
    const { id: account } = await one('select public.account_for_sign_in($1, $2)::text as id', [
      `made-up-check-${word}-${side}`,
      `check-${word}-${side}@example.com`,
    ]);
    const league = randomUUID();
    // In the ledger before it is made: removed at the end even if this fails half-way.
    ledger.leagues.add(league);
    ledger.accounts.add(account);
    await setFor(rows, league, account);
    await rows(
      `insert into public.leagues (id, slug, name, time_zone, audience, listed, owner_account_id)
       values ($1, $2, $3, 'UTC', 'adult', false, $4)`,
      [league, `check-${word}-${side}`, `Made-up check ${side}`, account],
    );
    const ids = async (text, params) => (await one(`${text} returning id::text as id`, params)).id;
    const program = await ids(
      `insert into public.programs (league_id, slug, name, sport_key, is_default)
       values ($1, 'main', 'Main', 'basketball', true)`,
      [league],
    );
    const season = await ids(
      `insert into public.seasons (league_id, program_id, slug, name) values ($1, $2, 'made-up', 'Made-up')`,
      [league, program],
    );
    const stage = await ids(
      `insert into public.stages (league_id, season_id, type, name) values ($1, $2, 'regular', 'Regular')`,
      [league, season],
    );
    const team = (slug) =>
      ids(
        `insert into public.teams (league_id, season_id, slug, name, stats_visibility)
         values ($1, $2, $3, $3, 'everyone')`,
        [league, season, slug],
      );
    const home = await team('made-up-home');
    const away = await team('made-up-away');
    const person = await ids(
      `insert into public.people (league_id, first_name, last_name) values ($1, 'Made-up', 'Checker')`,
      [league],
    );
    const division = await ids(
      `insert into public.divisions (league_id, season_id, name) values ($1, $2, 'Made-up')`,
      [league, season],
    );
    const venue = await ids(`insert into public.venues (league_id, name) values ($1, 'Made-up')`, [
      league,
    ]);
    const court = await ids(
      `insert into public.courts (league_id, venue_id, name) values ($1, $2, 'Made-up')`,
      [league, venue],
    );
    await rows(`insert into public.schedule_drafts (league_id, season_id) values ($1, $2)`, [
      league,
      season,
    ]);
    return { league, account, season, stage, home, away, person, division, venue, court };
  });
}

/**
 * Where the two sides meet, between their reads and their writes: a side goes on once
 * the other has also read, or once the other is waiting on a lock this side holds
 * (`pg_blocking_pids`; as after step 2.230, where one waits and then is refused). It
 * gives up after `ms`. The waiting is read by a connection of the app's login of its
 * own, outside app_user: a login sees what its own other connections wait on, app_user
 * does not. A side is found by its connection's process id, or, for a side that runs a
 * command on a pool of its own (the races of (d)), by its pool's application name.
 * `raced()`, read after both sides end: each side's count of arrivals here, and how
 * often a side found the other inside its transaction at that moment (arrived here and
 * not yet ended, or waiting on this side's lock); `ended(who)` marks a side's end.
 */
function meetingPoint(watcher, ms = 10_000, sides = ['remove', 'add'], names = {}) {
  const arrived = new Set();
  const ended = new Set();
  const pids = {};
  const reached = Object.fromEntries(sides.map((one) => [one, 0]));
  let sawOtherInside = 0;
  return {
    started: (who, pid) => {
      pids[who] = pid;
    },
    ended: (who) => ended.add(who),
    raced: () => ({
      raced: sides.every((one) => reached[one] > 0) && sawOtherInside > 0,
      reached: { ...reached },
      sawOtherInside,
    }),
    async meet(who) {
      arrived.add(who);
      reached[who] += 1;
      const other = sides.find((one) => one !== who);
      const until = Date.now() + ms;
      for (;;) {
        if (arrived.has(other)) {
          if (!ended.has(other)) sawOtherInside += 1;
          return;
        }
        const { rows: waiting } = await watcher.query(
          `select 1 from pg_catalog.pg_stat_activity other
           where (other.pid = $1 or other.application_name = $2) and other.wait_event_type = 'Lock'
             and exists (select 1 from pg_catalog.pg_stat_activity me
               where (me.pid = $3 or me.application_name = $4)
                 and me.pid = any (pg_catalog.pg_blocking_pids(other.pid)))`,
          [pids[other] ?? 0, names[other] ?? null, pids[who] ?? 0, names[who] ?? null],
        );
        if (waiting.length > 0) {
          sawOtherInside += 1;
          return;
        }
        if (Date.now() > until) throw Object.assign(new Error('late'), { code: 'MEETING_TIMEOUT' });
        await new Promise((resolve) => setTimeout(resolve, 25));
      }
    },
  };
}

/**
 * One side of a pair: its reads, the meeting, then its writes, committed. 'committed',
 * 'refused' (a check of the command said no) or the error code it ended with.
 */
async function side(app, world, meeting, who, { read, write }) {
  const session = await connect(app);
  const rows = rowsOf(session);
  try {
    await session.exec('begin');
    await session.exec('set local role app_user');
    await setFor(rows, world.league, world.account);
    meeting.started(who, (await rows('select pg_backend_pid() as pid'))[0]?.pid);
    const goesOn = await read(rows, world);
    await meeting.meet(who);
    if (!goesOn) {
      await session.exec('rollback');
      return 'refused';
    }
    await write(rows, world);
    await session.exec('commit');
    return 'committed';
  } catch (error) {
    await session.exec('rollback');
    return codeOf(error);
  } finally {
    await session.close();
  }
}

const isLive = async (rows, table, id) =>
  (await rows(`select 1 from public.${table} where id = $1 and deleted_at is null`, [id])).length >
  0;

/** The four pairs of (a): each command's statements today, in its order. */
const pairs = [
  {
    name: 'person-removed-while-added-to-a-roster-never-both',
    // people.remove_person: the league's row (T-403), the person, isOnRoster, setBinned.
    remove: {
      read: async (rows, w) => {
        await rows('select id from public.leagues where id = $1 for no key update', [w.league]);
        if (!(await isLive(rows, 'people', w.person))) return false;
        return (
          (await rows('select 1 from public.roster_entries where person_id = $1', [w.person]))
            .length === 0
        );
      },
      write: (rows, w) =>
        rows('update public.people set deleted_at = now() where id = $1', [w.person]),
    },
    // teams.add_to_roster: the team, the person (not in the bin), addRosterEntry.
    add: {
      read: async (rows, w) =>
        (await isLive(rows, 'teams', w.home)) && (await isLive(rows, 'people', w.person)),
      write: (rows, w) =>
        rows(
          `insert into public.roster_entries (league_id, team_id, person_id) values ($1, $2, $3)`,
          [w.league, w.home, w.person],
        ),
    },
    namesBinned: async (rows, w) =>
      (
        await rows(
          `select 1 from public.roster_entries r join public.people p on p.id = r.person_id
           where r.person_id = $1 and r.left_on is null and p.deleted_at is not null`,
          [w.person],
        )
      ).length > 0,
  },
  {
    name: 'division-removed-while-a-team-is-made-in-it-never-both',
    // leagues.remove_division: the division, hasLiveTeams, hasLiveSubdivisions, setBinned.
    remove: {
      read: async (rows, w) =>
        (await isLive(rows, 'divisions', w.division)) &&
        (
          await rows(
            `select 1 from public.teams where division_id = $1 and deleted_at is null
             union all select 1 from public.divisions where parent_division_id = $1 and deleted_at is null`,
            [w.division],
          )
        ).length === 0,
      write: (rows, w) =>
        rows('update public.divisions set deleted_at = now() where id = $1', [w.division]),
    },
    // teams.create_team: the season, the division (not in the bin), create.
    add: {
      read: (rows, w) => isLive(rows, 'divisions', w.division),
      write: (rows, w) =>
        rows(
          `insert into public.teams (league_id, season_id, division_id, slug, name, stats_visibility)
           values ($1, $2, $3, 'made-up-new', 'Made-up new', 'everyone')`,
          [w.league, w.season, w.division],
        ),
    },
    namesBinned: async (rows, w) =>
      (
        await rows(
          `select 1 from public.teams t join public.divisions d on d.id = t.division_id
           where d.id = $1 and t.deleted_at is null and d.deleted_at is not null`,
          [w.division],
        )
      ).length > 0,
  },
  {
    name: 'court-removed-while-a-game-is-added-on-it-never-both',
    // scheduling.remove_court: the court, its games to come (published and drafted), setCourtBinned.
    remove: {
      read: async (rows, w) =>
        (await isLive(rows, 'courts', w.court)) &&
        (
          await rows(
            `select 1 from public.games where court_id = $1 and deleted_at is null
               and status in ('scheduled', 'postponed', 'live')`,
            [w.court],
          )
        ).length === 0,
      write: (rows, w) =>
        rows('update public.courts set deleted_at = now() where id = $1', [w.court]),
    },
    // Adding a game on the court: the court (not in the bin), the game written.
    add: {
      read: (rows, w) => isLive(rows, 'courts', w.court),
      write: (rows, w) =>
        rows(
          `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id,
             venue_id, court_id, capture_mode)
           values ($1, $2, $3, $4, $5, $6, $7, 'final')`,
          [w.league, w.season, w.stage, w.home, w.away, w.venue, w.court],
        ),
    },
    namesBinned: async (rows, w) =>
      (
        await rows(
          `select 1 from public.games g join public.courts c on c.id = g.court_id
           where c.id = $1 and g.deleted_at is null and c.deleted_at is not null`,
          [w.court],
        )
      ).length > 0,
  },
  {
    name: 'team-removed-while-a-draft-game-is-added-with-it-never-both',
    // teams.remove_team: the team, its games (published and in the season's draft), setBinned.
    remove: {
      read: async (rows, w) => {
        if (!(await isLive(rows, 'teams', w.away))) return false;
        const published = await rows(
          `select 1 from public.games where deleted_at is null and $1 in (home_team_id, away_team_id)`,
          [w.away],
        );
        const drafted = await rows(
          `select 1 from public.schedule_drafts where season_id = $1 and position($2::text in changes::text) > 0`,
          [w.season, w.away],
        );
        return published.length === 0 && drafted.length === 0;
      },
      write: (rows, w) =>
        rows('update public.teams set deleted_at = now() where id = $1', [w.away]),
    },
    // scheduling.add_draft_game: the season's live teams, the draft's change written.
    add: {
      read: async (rows, w) =>
        (
          await rows(
            `select 1 from public.teams where season_id = $1 and id = any($2::uuid[]) and deleted_at is null`,
            [w.season, [w.home, w.away]],
          )
        ).length === 2,
      write: (rows, w) =>
        rows(
          `update public.schedule_drafts
           set changes = jsonb_set(changes, '{changes}', changes->'changes' || $2::jsonb),
               version = version + 1
           where season_id = $1`,
          [
            w.season,
            JSON.stringify([
              {
                kind: 'add-game',
                game: {
                  id: randomUUID(),
                  homeTeamId: w.home,
                  awayTeamId: w.away,
                  status: 'scheduled',
                  venueId: null,
                  court: null,
                },
              },
            ]),
          ],
        ),
    },
    namesBinned: async (rows, w) =>
      (
        await rows(
          `select 1 from public.schedule_drafts d join public.teams t on t.id = $2::uuid
           where d.season_id = $1 and position($2::text in d.changes::text) > 0
             and t.deleted_at is not null`,
          [w.season, w.away],
        )
      ).length > 0,
  },
];

const pairCases = pairs.map((pair, index) => ({
  name: pair.name,
  commits: true,
  expected: { bothCommitted: false, liveNamesBinned: false },
  run: async ({ app, word, ledger }) => {
    const world = await committedLeague(app, `${word}p${index}`, 'a', ledger);
    const watcher = await connect(app);
    let removed;
    let added;
    try {
      const meeting = meetingPoint(watcher);
      [removed, added] = await Promise.all([
        side(app, world, meeting, 'remove', pair.remove),
        side(app, world, meeting, 'add', pair.add),
      ]);
    } finally {
      await watcher.close();
    }
    const liveNamesBinned = await committed(app, async (rows) => {
      await setFor(rows, world.league, world.account);
      return pair.namesBinned(rows, world);
    });
    if (![removed, added].every((one) => one === 'committed' || one === 'refused'))
      return { removed, added };
    return { bothCommitted: removed === 'committed' && added === 'committed', liveNamesBinned };
  },
}));

const binEmptyCase = {
  name: 'bin-empty-of-one-league-removes-only-that-leagues-venue',
  commits: true,
  expected: { emptiedLeaguesVenue: false, otherLeaguesVenue: true },
  run: async ({ app, word, ledger }) => {
    // Both venues to the bin at the same moment, 40 days ago (past the 30 days, T-51).
    const binnedAt = new Date(Date.now() - 40 * 24 * 60 * 60 * 1000).toISOString();
    const leagues = [];
    for (const which of ['a', 'b']) {
      const world = await committedLeague(app, `${word}bin`, which, ledger);
      await committed(app, async (rows) => {
        await setFor(rows, world.league, world.account);
        await rows('update public.venues set deleted_at = $2 where id = $1', [
          world.venue,
          binnedAt,
        ]);
        await rows('update public.courts set deleted_at = $2 where id = $1', [
          world.court,
          binnedAt,
        ]);
      });
      leagues.push(world);
    }
    const [emptied, other] = leagues;
    // As the worker runs the job (apps/worker wire-worker.ts and bin-job.ts): its stores,
    // one transaction for the job's league with no account, emptyBin with the time now.
    const db = createDatabase({
      kind: 'postgres',
      url: app.url,
      maxConnections: 1,
      ...(app.ca === undefined ? {} : { ca: app.ca }),
      ...(app.ssl === undefined ? {} : { ssl: app.ssl }),
    });
    try {
      const transaction = commandTransaction(db, (scope) => ({
        jobs: jobsStore(scope),
        bin: binStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
      }));
      const context = { leagueId: emptied.league, accountId: null, requestId: randomUUID() };
      await transaction(context, (tx) => emptyBin(tx, context, new Date()));
    } finally {
      await db.close();
    }
    const venueThere = (world) =>
      committed(app, async (rows) => {
        await setFor(rows, world.league, world.account);
        return (await rows('select 1 from public.venues where id = $1', [world.venue])).length > 0;
      });
    return {
      emptiedLeaguesVenue: await venueThere(emptied),
      otherLeaguesVenue: await venueThere(other),
    };
  },
};

// (d) The races of step 2.208 part 2 that need committed rows: two of the app's own
// commands at once, each on a pool of its own (one connection, the server's limits set
// through its address), each pool named so the meeting point sees it wait. Each command
// is called from Node with the stores the web app gives it (database-games.ts,
// database-schedule-admin.ts) and core's event handlers; the meeting is a store method
// of each side's transaction wrapped to wait there, so both sides are inside their
// transactions, past the same point, before either goes on (T-688). Today's answers are
// the expected ones: none is a known gap (T-689).
const statementLimits = '-c statement_timeout=20000 -c idle_in_transaction_session_timeout=60000';

/** A pool of one connection of the app's login, named `name`, with the server's limits. */
function sidePool(app, name) {
  const url = new URL(app.url);
  url.searchParams.set('application_name', name);
  url.searchParams.set('options', statementLimits);
  return createDatabase({
    kind: 'postgres',
    url: url.toString(),
    maxConnections: 1,
    ...(app.ca === undefined ? {} : { ca: app.ca }),
    ...(app.ssl === undefined ? {} : { ssl: app.ssl }),
  });
}

/** The commands' deps as the web app makes them; `wrap` changes a transaction's stores. */
function commandDeps(db, wrap = (tx) => tx) {
  return {
    transaction: commandTransaction(db, (scope) =>
      wrap({
        jobs: jobsStore(scope),
        games: gamesStore(scope),
        access: accessStore(scope),
        activity: activityLogStore(scope),
        scoringSessions: scoringSessionsStore(scope),
        liveGames: liveGamesStore(scope),
        standings: standingsStore(scope),
        scheduling: schedulingStore(scope),
        clock: { now: () => Date.now() },
      }),
    ),
    events: eventHandlers,
    log: () => {},
    now: () => performance.now(),
  };
}

/** A transaction whose `store.method` meets the other side before (or after) it runs. */
const meetingAt = (store, method, when) => (tx, meet) => {
  const own = tx[store];
  return {
    ...tx,
    [store]: {
      ...own,
      [method]: async (...args) => {
        if (when === 'before') await meet();
        const answer = await own[method](...args);
        if (when === 'after') await meet();
        return answer;
      },
    },
  };
};

/**
 * Two commands at once, each on its own pool, meeting where `meetAt` says (one place for
 * both, or one per side, to force which takes a lock first). Each side's answer: the
 * command's result, or `{ thrown: code }` (a timeout at the meeting point is
 * `MEETING_TIMEOUT`, never a pass). `raced`: whether both sides reached the meeting and
 * one found the other inside its transaction there; a case that did not race fails by
 * name, whatever the answers (`racedOr`).
 */
async function race(app, word, meetAt, sides) {
  const names = Object.fromEntries(Object.keys(sides).map((who) => [who, `${word}-${who}`]));
  const watcher = await connect(app);
  const pools = Object.fromEntries(
    Object.keys(sides).map((who) => [who, sidePool(app, names[who])]),
  );
  try {
    const meeting = meetingPoint(watcher, 10_000, Object.keys(sides), names);
    const answers = await Promise.all(
      Object.entries(sides).map(async ([who, call]) => {
        const at = typeof meetAt === 'function' ? meetAt : meetAt[who];
        const deps = commandDeps(pools[who], (tx) => at(tx, () => meeting.meet(who)));
        try {
          return await call(deps);
        } catch (error) {
          return { thrown: codeOf(error) };
        } finally {
          meeting.ended(who);
        }
      }),
    );
    return {
      ...Object.fromEntries(Object.keys(sides).map((who, i) => [who, answers[i]])),
      raced: meeting.raced(),
    };
  } finally {
    await watcher.close();
    await Promise.allSettled(Object.values(pools).map((pool) => pool.close()));
  }
}

/** A case's result, or, when its two sides did not race, a failure that says so. */
const racedOr = (answers, result) =>
  answers.raced.raced ? result : { 'did not race': answers.raced, ...result };

/** A command's answer in one word: ok, the refusal's code, or what it threw. */
const answerOf = (result) =>
  result.thrown ?? (result.ok ? 'ok' : (result.error?.code ?? 'no answer'));

/** One command on a pool of its own, no meeting (setting up, and what comes after). */
async function alone(app, call) {
  const pool = sidePool(app, 'rdbchk-alone');
  try {
    return await call(commandDeps(pool));
  } finally {
    await pool.close();
  }
}

const asOwner = (world) => ({
  leagueId: world.league,
  accountId: world.account,
  requestId: randomUUID(),
});

/** Five rostered players a side, the season's rules, and a game to be scored live. */
async function liveGameOf(app, world) {
  return committed(app, async (rows) => {
    await setFor(rows, world.league, world.account);
    await rows('update public.seasons set rules = $2 where id = $1', [
      world.season,
      JSON.stringify(seasonRulesPreset('high-school')),
    ]);
    const players = {};
    for (const [side, team] of [
      ['home', world.home],
      ['away', world.away],
    ]) {
      players[side] = [];
      for (let n = 0; n < 5; n++) {
        const [person] = await rows(
          `insert into public.people (league_id, first_name, last_name)
           values ($1, 'Made-up', $2) returning id::text as id`,
          [world.league, `Player ${side} ${n}`],
        );
        await rows(
          `insert into public.roster_entries (league_id, team_id, person_id, jersey_number, role)
           values ($1, $2, $3, $4, 'player')`,
          [world.league, team, person.id, String(10 + n)],
        );
        players[side].push(person.id);
      }
    }
    const [game] = await rows(
      `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id, capture_mode)
       values ($1, $2, $3, $4, $5, 'live') returning id::text as id`,
      [world.league, world.season, world.stage, world.home, world.away],
    );
    return { gameId: game.id, players };
  });
}

/** The first device opens scoring the game (games.open_scoring_session): its session. */
async function heldByTablet(app, world, gameId) {
  const opened = await alone(app, (deps) =>
    openScoringSession(asOwner(world), { gameId, deviceId: 'tablet' }, deps),
  );
  return opened.ok && opened.value.status === 'held-by-you' ? opened.value.sessionId : '';
}

const lineup = (side, playerIds) => ({
  commandId: randomUUID(),
  at: Date.now(),
  input: { type: 'lineup', side, playerIds },
});
const batchOf = (gameId, sessionId, commands) => ({
  gameId,
  protocolVersion: 1,
  sessionId,
  commands,
});
/** Each tap's answer: accepted, duplicate, or refused and why. */
const tapsOf = (result) =>
  result.thrown ??
  (result.ok
    ? result.value.results.map((one) =>
        one.status === 'refused' ? `refused ${one.reason.code}` : one.status,
      )
    : result.error.code);

/** How many of the game's events carry these taps' ids. */
const eventsOf = (app, world, gameId, commands) =>
  committed(app, async (rows) => {
    await setFor(rows, world.league, world.account);
    const [counted] = await rows(
      `select count(*)::int as n from public.game_events where game_id = $1 and command_id = any($2::uuid[])`,
      [gameId, commands.map((one) => one.commandId)],
    );
    return counted.n;
  });

const twoPublishesCase = {
  name: 'two-publishes-of-one-schedule-at-once-publish-it-once',
  commits: true,
  expected: { answers: ['changed-since-read', 'ok'], revisions: 1, publishedGames: 1 },
  run: async ({ app, word, ledger }) => {
    const world = await committedLeague(app, `${word}pub`, 'a', ledger);
    const draftNow = () =>
      committed(app, async (rows) => {
        await setFor(rows, world.league, world.account);
        return (
          await rows(
            'select id::text as id, version from public.schedule_drafts where season_id = $1',
            [world.season],
          )
        )[0];
      });
    const before = await draftNow();
    // scheduling.add_draft_game, then both admins press Publish on the same draft.
    const added = await alone(app, (deps) =>
      addDraftGame(
        asOwner(world),
        {
          seasonId: world.season,
          basedOnRevision: null,
          draftId: before.id,
          version: before.version,
          gameId: randomUUID(),
          homeTeamId: world.home,
          awayTeamId: world.away,
          roundId: null,
          date: '2026-12-13',
          time: '19:00',
          venueId: world.venue,
          court: 'Made-up',
        },
        deps,
      ),
    );
    if (!added.ok) return { setUp: answerOf(added) };
    const draft = await draftNow();
    const input = {
      seasonId: world.season,
      basedOnRevision: null,
      draftId: draft.id,
      version: draft.version,
    };
    // Both have read the season, its revision and the draft; they meet before claiming it.
    const answers = await race(
      app,
      `${word}pub`,
      meetingAt('scheduling', 'deleteDraft', 'before'),
      {
        first: (deps) => publishSchedule(asOwner(world), input, deps),
        second: (deps) => publishSchedule(asOwner(world), input, deps),
      },
    );
    const counts = await committed(app, async (rows) => {
      await setFor(rows, world.league, world.account);
      const count = async (table) =>
        (
          await rows(
            `select count(*)::int as n from public.${table} where season_id = $1 and deleted_at is null`,
            [world.season],
          )
        )[0].n;
      const [revisions] = await rows(
        'select count(*)::int as n from public.schedule_revisions where season_id = $1',
        [world.season],
      );
      return { revisions: revisions.n, publishedGames: await count('games') };
    });
    return racedOr(answers, {
      answers: [answers.first, answers.second].map(answerOf).sort(),
      ...counts,
    });
  },
};

const sameTapTwiceCase = {
  name: 'the-same-tap-sent-twice-at-once-is-kept-once',
  commits: true,
  expected: { taps: [['accepted'], ['duplicate']], kept: 1 },
  run: async ({ app, word, ledger }) => {
    const world = await committedLeague(app, `${word}tap`, 'a', ledger);
    const { gameId, players } = await liveGameOf(app, world);
    const sessionId = await heldByTablet(app, world, gameId);
    // One tap, its id the same in both: a retry sent while the first is still on its way.
    const tap = [lineup('home', players.home)];
    const answers = await race(
      app,
      `${word}tap`,
      meetingAt('scoringSessions', 'lockGame', 'after'),
      {
        first: (deps) =>
          applyTrackerCommands(asOwner(world), batchOf(gameId, sessionId, tap), deps),
        second: (deps) =>
          applyTrackerCommands(asOwner(world), batchOf(gameId, sessionId, tap), deps),
      },
    );
    const taps = [answers.first, answers.second].map(tapsOf);
    taps.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
    return racedOr(answers, { taps, kept: await eventsOf(app, world, gameId, tap) });
  },
};

/**
 * The take-over while the first device sends, in each order, forced: the side that is to
 * go first meets just after taking the game's lock, the other just before asking for it,
 * so it asks only once the first holds it. Each order has its own answer (T-689).
 */
const takeOverCase = ({ name, short, first, sent: sentAnswer, kept: keptAnswer }) => ({
  name,
  commits: true,
  expected: {
    takeOver: 'held-by-you',
    sent: sentAnswer,
    kept: keptAnswer,
    laterTaps: ['refused session-not-held'],
    laterKept: 0,
  },
  run: async ({ app, word, ledger }) => {
    const world = await committedLeague(app, `${word}${short}`, 'a', ledger);
    const { gameId, players } = await liveGameOf(app, world);
    const sessionId = await heldByTablet(app, world, gameId);
    // The second device is shown the holder, and confirms taking the game from it.
    const shown = await alone(app, (deps) =>
      openScoringSession(asOwner(world), { gameId, deviceId: 'phone' }, deps),
    );
    if (!shown.ok || shown.value.status !== 'held-by-other') return { setUp: answerOf(shown) };
    const sent = [lineup('home', players.home), lineup('away', players.away)];
    const lockFirst = meetingAt('scoringSessions', 'lockGame', 'after');
    const lockSecond = meetingAt('scoringSessions', 'lockGame', 'before');
    const answers = await race(
      app,
      `${word}${short}`,
      first === 'take-over'
        ? { first: lockSecond, second: lockFirst }
        : { first: lockFirst, second: lockSecond },
      {
        first: (deps) =>
          applyTrackerCommands(asOwner(world), batchOf(gameId, sessionId, sent), deps),
        second: (deps) =>
          takeOverScoring(
            asOwner(world),
            {
              gameId,
              deviceId: 'phone',
              confirmed: true,
              expectedHolderSince: shown.value.holder.since,
            },
            deps,
          ),
      },
    );
    // The first device goes on sending: its next tap comes after the take-over.
    const later = [{ commandId: randomUUID(), at: Date.now(), input: { type: 'start' } }];
    const laterAnswer = await alone(app, (deps) =>
      applyTrackerCommands(asOwner(world), batchOf(gameId, sessionId, later), deps),
    );
    const kept = await eventsOf(app, world, gameId, sent);
    return racedOr(answers, {
      takeOver:
        answers.second.thrown ??
        (answers.second.ok ? answers.second.value.status : answerOf(answers.second)),
      sent: tapsOf(answers.first),
      kept,
      laterTaps: tapsOf(laterAnswer),
      laterKept: await eventsOf(app, world, gameId, later),
    });
  },
});

const takeOverFirstCase = takeOverCase({
  name: 'a-take-over-that-takes-the-lock-first-refuses-the-taps-in-flight-and-later-ones',
  short: 'tkf',
  first: 'take-over',
  sent: ['refused session-not-held', 'refused session-not-held'],
  kept: 0,
});

const tapsFirstCase = takeOverCase({
  name: 'taps-that-take-the-lock-before-a-take-over-are-kept-whole-and-later-ones-refused',
  short: 'tpf',
  first: 'taps',
  sent: ['accepted', 'accepted'],
  kept: 2,
});

const twoResultsCase = {
  name: 'two-results-for-one-game-at-once-keep-one',
  commits: true,
  expected: { answers: ['changed-since-read', 'ok'], final: true, oneOfThem: true, logged: 1 },
  run: async ({ app, word, ledger }) => {
    const world = await committedLeague(app, `${word}res`, 'a', ledger);
    const game = await committed(app, async (rows) => {
      await setFor(rows, world.league, world.account);
      return (
        await rows(
          `insert into public.games (league_id, season_id, stage_id, home_team_id, away_team_id, capture_mode)
           values ($1, $2, $3, $4, $5, 'final') returning id::text as id, version`,
          [world.league, world.season, world.stage, world.home, world.away],
        )
      )[0];
    });
    const scores = { first: [52, 40], second: [41, 60] };
    // Two people enter the game's result from the same page (the same version) at once.
    const answers = await race(
      app,
      `${word}res`,
      meetingAt('games', 'lockGame', 'after'),
      Object.fromEntries(
        Object.entries(scores).map(([who, [homeScore, awayScore]]) => [
          who,
          (deps) =>
            recordFinalScore(
              asOwner(world),
              { gameId: game.id, version: game.version, homeScore, awayScore },
              deps,
            ),
        ]),
      ),
    );
    const after = await committed(app, async (rows) => {
      await setFor(rows, world.league, world.account);
      const [row] = await rows(
        'select status, home_score, away_score from public.games where id = $1',
        [game.id],
      );
      const [logged] = await rows(
        `select count(*)::int as n from public.activity_log
         where action = 'games.record_final_score' and target_id = $1`,
        [game.id],
      );
      return { row, logged: logged.n };
    });
    const kept = [after.row.home_score, after.row.away_score];
    return racedOr(answers, {
      answers: [answers.first, answers.second].map(answerOf).sort(),
      final: after.row.status === 'final',
      oneOfThem: Object.values(scores).some((pair) => pair[0] === kept[0] && pair[1] === kept[1]),
      logged: after.logged,
    });
  },
};

const truncateCase = {
  name: 'activity-log-cannot-be-emptied-by-the-tables-owner',
  usesOwner: true,
  // Refused with the code of a power not held (42501), as a revoked TRUNCATE answers.
  expected: { someRowsBefore: true, truncate: '42501', rowsKept: true },
  run: async ({ owner }) => {
    const session = await connect(owner);
    try {
      // Never without the rollback: begin, truncate, count, rollback (finally).
      await session.exec('begin');
      const count = async () =>
        Number(
          (await session.query('select count(*)::int as n from public.activity_log')).rows[0]?.n,
        );
      const before = await count();
      await session.exec('savepoint before_truncate');
      let truncate = 'allowed';
      try {
        await session.exec('truncate public.activity_log');
      } catch (error) {
        truncate = codeOf(error);
        await session.exec('rollback to savepoint before_truncate');
      }
      const after = await count();
      return { someRowsBefore: before > 0, truncate, rowsKept: after === before };
    } finally {
      try {
        await session.exec('rollback');
      } finally {
        await session.close();
      }
    }
  },
};

/** In the order they run, after every other case: (b) leaves a row of the log for (c). */
export const committedCases = [
  ...pairCases,
  binEmptyCase,
  twoPublishesCase,
  sameTapTwiceCase,
  takeOverFirstCase,
  tapsFirstCase,
  twoResultsCase,
  truncateCase,
];
