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
// (c) TRUNCATE of the activity log as the tables' owner: refused (42501) once 2.231 lands.
// Every league these commit goes in the run's ledger, removed at the end (check-real-
// database-world.mjs). None is run on a hosted database (T-643).
import { randomUUID } from 'node:crypto';
import { emptyBin } from '@srleagues/core';
import {
  accessStore,
  activityLogStore,
  binStore,
  commandTransaction,
  createDatabase,
  jobsStore,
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
 * the other has also read, or once the other is waiting on a lock this side holds (as
 * after step 2.230, where one waits and then is refused). It gives up after `ms`. The
 * waiting is read by a connection of the app's login of its own, outside app_user: a
 * login sees what its own other connections wait on, app_user does not.
 */
function meetingPoint(watcher, ms = 10_000) {
  const arrived = new Set();
  const pids = {};
  return {
    started: (who, pid) => {
      pids[who] = pid;
    },
    async meet(who) {
      arrived.add(who);
      const other = who === 'remove' ? 'add' : 'remove';
      const until = Date.now() + ms;
      for (;;) {
        if (arrived.has(other)) return;
        const { rows: waiting } = await watcher.query(
          `select 1 from pg_catalog.pg_stat_activity where pid = $1 and wait_event_type = 'Lock'`,
          [pids[other] ?? 0],
        );
        if (waiting.length > 0) return;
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
export const committedCases = [...pairCases, binEmptyCase, truncateCase];
