// The games module's storage on plain objects, for core's command tests. The same
// commands run against the real database in packages/database (stores and the
// two-league harness); the database's own result rules are stood in for by the
// few checks the stand-in makes.
import { defaultSeasonRules, type SeasonRules } from '@srleagues/contracts';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import { boxScoreStores } from '../../command/testing/memory-box-scores.ts';
import type { DomainEvent, EventHandler, JobQueue } from '../../command/index.ts';
import type { ActivityEntry, Grant } from '../access/index.ts';
import { dayIn, type StoredSetting } from '../leagues/index.ts';
import { isClosed, isDecided } from './game-fields.ts';
import { liveDayEndsAtHour } from './scoring-ways.ts';
import { earlierPageOf, earlierRoundsOf, type GameWithRound } from './earlier-rounds-of.ts';
import { needsResult, oldestFirst } from './needs-result.ts';
import { inScoringReach } from './scoring-access.ts';
import type {
  GameInWindow,
  GameLine,
  GameRecord,
  RecordedRosterPlayer,
  GamesTx,
  ScorekeepersTx,
  NewGameCorrection,
} from './ports.ts';

export type MemoryGames = {
  status: string;
  seasons: {
    id: string;
    programId: string;
    rules: unknown;
    status?: string;
    sportKey?: string;
  }[];
  games: GameRecord[];
  lines: GameLine[];
  /** Players on teams' rosters, by team. */
  roster: RecordedRosterPlayer[];
  /** Games the tracker has recorded plays for. */
  tracked: string[];
  corrections: NewGameCorrection[];
  /** Who decided each game by hand, as `finalized_by` keeps it (migration 0028). */
  deciders: Record<string, string | null>;
  /** How many times a list's facts for the own reopening were read (T-349). */
  handResultReads: number;
  grants: Grant[];
  activity: ActivityEntry[];
  /** Who is assigned to score which game. */
  assignments: { gameId: string; accountId: string }[];
  /** The league's stored setting values, by key (the league level only). */
  settings: Record<string, StoredSetting[]>;
  /** The format each game was given (step 2.119, 0026), by game id; null or absent for none. */
  givenFormats: Record<string, unknown>;
  /** The league's today (YYYY-MM-DD); the stand-in's league keeps UTC. */
  today: string;
  /**
   * The league's time zone, where a test is about it: then the read of games by id works
   * out today from `now` and each game's day in that zone, by core's own rule (dayIn of
   * the leagues module), as the web app's stand-in does; `today` is not read there.
   */
  timeZone?: string;
  /** The store's clock now, on the league's today. */
  now: string;
  /** The round each game is in, by game id; a game not here is in no round. */
  rounds: Record<string, { id: string; number: number; label: string | null }>;
  /** Games whose team, division, venue or court is in the bin. */
  partsInBin: string[];
};

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const schedulerId = '01900000-0000-7000-8000-0000000000a2';
export const scorekeeperId = '01900000-0000-7000-8000-0000000000a3';
export const editorId = '01900000-0000-7000-8000-0000000000a4';
export const programAdminId = '01900000-0000-7000-8000-0000000000e1';
export const programScorekeeperId = '01900000-0000-7000-8000-0000000000e2';
export const seasonId = '01900000-0000-7000-8000-0000000000c1';
export const otherSeasonId = '01900000-0000-7000-8000-0000000000c2';
export const gameUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`;
export const homeTeamId = '01900000-0000-7000-8000-0000000a0001';
export const awayTeamId = '01900000-0000-7000-8000-0000000a0002';

export function rules(change: (r: SeasonRules) => void = () => {}): SeasonRules {
  const r = defaultSeasonRules();
  change(r);
  return r;
}

export function game(n: number, fields: Partial<GameRecord> = {}): GameRecord {
  return {
    id: gameUuid(n),
    seasonId,
    divisionId: null,
    homeTeamId,
    awayTeamId,
    startsAt: '2026-12-06T18:00:00.000Z',
    status: 'scheduled',
    captureMode: 'final',
    homeScore: null,
    awayScore: null,
    overtimePeriods: null,
    format: null,
    finalizedAt: null,
    binned: false,
    version: 1,
    ...fields,
  };
}

/** A game already final at 52 to 48, under rules of its own. */
export const finalGame = (n: number, fields: Partial<GameRecord> = {}) =>
  game(n, {
    status: 'final',
    homeScore: 52,
    awayScore: 48,
    format: rules(),
    finalizedAt: '2026-12-06T19:30:00.000Z',
    ...fields,
  });

const grantOf = (id: string, accountId: string, role: Grant['role'], scope: Grant['scope']) =>
  ({
    id: `01900000-0000-7000-8000-0000000000f${id}`,
    accountId,
    role,
    scope,
    grantedByAccountId: ownerId,
    revokedAt: null,
  }) as Grant;

export const schedulerGrant = grantOf('2', schedulerId, 'scheduler', { type: 'league' });
export const scorekeeperGrant = grantOf('3', scorekeeperId, 'scorekeeper', { type: 'league' });
export const editorGrant = grantOf('4', editorId, 'editor', { type: 'league' });
/** An admin limited to program p2, so not the program of the first season. */
export const programAdminGrant = grantOf('1', programAdminId, 'admin', {
  type: 'program',
  id: 'p2',
});
/** A scorekeeper limited to program p2, the program of the other season. */
export const programScorekeeperGrant = grantOf('5', programScorekeeperId, 'scorekeeper', {
  type: 'program',
  id: 'p2',
});

/** A season's decided games not in the bin, in id order, as the database lists them. */
export const decidedOf = (s: Pick<MemoryGames, 'games'>, season: string) =>
  s.games
    .filter((g) => g.seasonId === season && !g.binned && isDecided(g.status))
    .sort((a, b) => a.id.localeCompare(b.id));

const isAssigned = (s: Pick<MemoryGames, 'assignments'>, gameId: string, accountId: string) =>
  s.assignments.some((a) => a.gameId === gameId && a.accountId === accountId);

/** The day a game is played (the stand-in's league keeps UTC); today for one with no time. */
const dayOf = (s: MemoryGames, g: GameRecord) => (g.startsAt ?? s.today).slice(0, 10);

const entryOf = (s: MemoryGames, g: GameRecord, accountId: string): GameInWindow => ({
  game: g,
  programId: s.seasons.find((x) => x.id === g.seasonId)?.programId ?? '',
  day: dayOf(s, g),
  assigned: isAssigned(s, g.id, accountId),
});

const withRound = (s: MemoryGames, g: GameRecord, accountId: string): GameWithRound => ({
  ...entryOf(s, g, accountId),
  round: s.rounds[g.id] ?? null,
});

/** The league's stored choice of who may score (P4 §4), as setting_values keeps it. */
export const scoringRule = (value: 'anyScorekeeper' | 'assignedOnly') => ({
  'games.whoMayScore': [{ level: 'league' as const, document: { version: 1, value } }],
});

/** The league's stored live stats switch (step 2.174, S-331), as setting_values keeps it. */
export const liveStatsSwitch = (value: boolean) => ({
  'site.liveStats': [{ level: 'league' as const, document: { version: 1, value } }],
});

/** A league with two seasons and nothing else, in draft. */
export const emptyGames = (): MemoryGames => ({
  status: 'draft',
  seasons: [
    { id: seasonId, programId: 'p1', rules: rules() },
    { id: otherSeasonId, programId: 'p2', rules: rules() },
  ],
  games: [],
  lines: [],
  roster: [],
  tracked: [],
  corrections: [],
  deciders: {},
  handResultReads: 0,
  grants: [],
  activity: [],
  assignments: [],
  settings: {},
  givenFormats: {},
  today: '2026-12-06',
  now: '2026-12-06T12:00:00.000Z',
  rounds: {},
  partsInBin: [],
});

export function memoryGames(state: Partial<MemoryGames> = {}) {
  const db = memoryDatabase<MemoryGames>({ ...emptyGames(), ...state });
  const transaction = memoryTransaction(db, gamesTxOf);
  const events: DomainEvent[] = [];
  const handlers: EventHandler<GamesTx>[] = ['games.finalized', 'games.reopened'].map((type) => ({
    type,
    handle: async (event) => void events.push(event),
  }));
  const deps = testDeps(transaction, handlers);
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'request-1' });
  return { db, deps, as, events };
}

/** The games transaction over one copy of the state. */
export function gamesTxOf(s: MemoryGames, jobs: JobQueue): ScorekeepersTx {
  return {
    jobs,
    access: {
      ownerAccountId: async () => ownerId,
      leagueStatus: async () => s.status,
      activeGrantsOf: async (account) =>
        s.grants.filter((g) => g.accountId === account && g.revokedAt === null),
      listGrants: async () => s.grants.filter((g) => g.revokedAt === null),
    },
    activity: {
      record: async (entry) => void s.activity.push(entry),
      list: async () => [],
    },
    games: {
      find: async (id) => s.games.find((g) => g.id === id),
      // Plays as the box score stores count them (s.tracked); no sessions are kept here.
      scoringOpened: async (id) => s.tracked.includes(id),
      // One transaction at a time here: the lock is only whether the game is here.
      lockGame: async (id) => s.games.some((g) => g.id === id),
      setResult: async (id, change, version) => {
        const at = s.games.findIndex((g) => g.id === id);
        const found = s.games[at];
        if (found === undefined || found.binned || found.version !== version) return undefined;
        s.deciders[id] = change.decided ? (change.decidedBy ?? null) : null;
        s.games[at] = {
          ...found,
          status: change.status,
          homeScore: change.homeScore,
          awayScore: change.awayScore,
          overtimePeriods: change.overtimePeriods,
          finalizedAt: change.decided ? '2026-12-06T20:00:00.000Z' : null,
          format: found.format ?? change.format ?? null,
          captureMode: change.captureMode ?? found.captureMode,
          version: found.version + 1,
        };
        return found.version + 1;
      },
      // As the database does it: only a live game, its format and when it was fixed emptied.
      markNotStarted: async (id, version) => {
        const at = s.games.findIndex((g) => g.id === id);
        const found = s.games[at];
        if (found === undefined || found.binned || found.version !== version) return undefined;
        if (found.status !== 'live') return undefined;
        s.games[at] = {
          ...found,
          status: 'scheduled',
          homeScore: null,
          awayScore: null,
          finalizedAt: null,
          format: null,
          version: found.version + 1,
        };
        return found.version + 1;
      },
      givenFormat: async (id) =>
        s.games.some((g) => g.id === id) ? (s.givenFormats[id] ?? null) : undefined,
      // As the database does it (0028): only a game never started, scheduled or postponed.
      setGivenFormat: async (id, format, version) => {
        const at = s.games.findIndex((g) => g.id === id);
        const found = s.games[at];
        if (found === undefined || found.binned || found.version !== version) return undefined;
        if (found.format !== null || !['scheduled', 'postponed'].includes(found.status)) {
          return undefined;
        }
        s.givenFormats[id] = format === null ? null : structuredClone(format);
        s.games[at] = { ...found, version: found.version + 1 };
        return found.version + 1;
      },
      flagDayNotRecorded: async (id) => s.games.some((g) => g.id === id && !g.binned),
      storeForfeitOldScore: async (id) =>
        s.games.some((g) => g.id === id && !g.binned && g.status === 'forfeit'),
      storeRuledForfeit: async (id, teamId) =>
        s.games.some(
          (g) =>
            g.id === id &&
            !g.binned &&
            g.status === 'final' &&
            (g.homeTeamId === teamId || g.awayTeamId === teamId),
        ),
      binRuledForfeitAdjustments: async () => [],
      addCorrection: async (correction) => void s.corrections.push(correction),
      correctionsNewestFirst: async (gameId) =>
        s.corrections.filter((c) => c.gameId === gameId).reverse(),
      ...boxScoreStores(s),
      listPostponed: async (season) =>
        s.games
          .filter(
            (g) =>
              g.status === 'postponed' &&
              !g.binned &&
              (season === undefined || g.seasonId === season),
          )
          .sort((a, b) => (a.startsAt ?? '9').localeCompare(b.startsAt ?? '9')),
      listSeasonAssignments: async (season) => {
        const games = s.games
          .filter((g) => g.seasonId === season && !g.binned && !isClosed(g.status))
          .sort((a, b) => (a.startsAt ?? '9').localeCompare(b.startsAt ?? '9'));
        const ids = new Set(games.map((g) => g.id));
        return { games, assignments: s.assignments.filter((a) => ids.has(a.gameId)) };
      },
      // The newest cancelling of the game says what it was (step 2.158).
      statusBeforeCancelled: async (id) => {
        const entry = s.activity
          .filter((a) => a.action === 'games.cancel_game' && a.targetId === id)
          .at(-1);
        const was = entry?.details['was'];
        return typeof was === 'string' ? was : undefined;
      },
      partInBin: async (id) => s.partsInBin.includes(id),
      // T-403: one stand-in transaction at a time here, so the hold holds nothing.
      lockPartsShared: async () => undefined,
      // Here games have no court: the same start with a team in common.
      clashesOf: async (id) => {
        const of = s.games.find((g) => g.id === id);
        if (of === undefined || of.startsAt === null) return [];
        const teams = [of.homeTeamId, of.awayTeamId];
        return s.games
          .filter(
            (g) =>
              g.id !== id &&
              !g.binned &&
              g.status !== 'postponed' &&
              g.status !== 'cancelled' &&
              g.startsAt === of.startsAt &&
              (teams.includes(g.homeTeamId) || teams.includes(g.awayTeamId)),
          )
          .map((g) => ({ id: g.id, homeTeamId: g.homeTeamId, awayTeamId: g.awayTeamId }));
      },
      listDecided: async (season) => decidedOf(s, season),
      listDecidedLines: async (season) => {
        const ids = new Set(decidedOf(s, season).map((g) => g.id));
        return s.lines.filter((line) => ids.has(line.gameId));
      },
      seasonArchived: async (seasonId) =>
        s.seasons.some((x) => x.id === seasonId && x.status === 'completed'),
      findSeason: async (id) => s.seasons.find((x) => x.id === id),
      leagueSettingRows: async (key) => s.settings[key] ?? [],
      isAssigned: async (gameId, accountId) => isAssigned(s, gameId, accountId),
      assign: async (gameId, accountId) => {
        if (isAssigned(s, gameId, accountId)) return false;
        s.assignments.push({ gameId, accountId });
        return true;
      },
      unassign: async (gameId, accountId) => {
        if (!isAssigned(s, gameId, accountId)) return false;
        s.assignments = s.assignments.filter(
          (a) => !(a.gameId === gameId && a.accountId === accountId),
        );
        return true;
      },
      // The window, and every live game whenever it started (step 2.156).
      listWindow: async (accountId, days) => {
        const end = new Date(`${s.today}T00:00:00.000Z`);
        end.setUTCDate(end.getUTCDate() + days);
        const until = end.toISOString().slice(0, 10);
        const games = s.games
          .filter((g) => !g.binned && (g.startsAt !== null || g.status === 'live'))
          .map((g) => ({ g, day: dayOf(s, g) }))
          .filter(({ g, day }) => g.status === 'live' || (day >= s.today && day < until))
          .sort((a, b) => oldestFirst(a.g, b.g))
          .map(({ g }) => entryOf(s, g, accountId));
        return { today: s.today, liveFrom: s.today, games };
      },
      // As the database: games of these ids not in the bin, of a season that is here, each
      // with its day in the league's zone when the test gives one.
      listByIds: async (accountId, gameIds) => {
        const zone = s.timeZone;
        const today = zone === undefined ? s.today : dayIn(zone, Date.parse(s.now));
        // The day of 06:00 hours ago (T-851); with no zone, the test's today.
        const lateBy = liveDayEndsAtHour * 3_600_000;
        const liveFrom = zone === undefined ? s.today : dayIn(zone, Date.parse(s.now) - lateBy);
        return {
          today,
          liveFrom,
          games: s.games
            .filter(
              (g) =>
                gameIds.includes(g.id) && !g.binned && s.seasons.some((x) => x.id === g.seasonId),
            )
            .map((g) => {
              const entry = entryOf(s, g, accountId);
              if (zone === undefined) return entry;
              const day = g.startsAt === null ? today : dayIn(zone, Date.parse(g.startsAt));
              return { ...entry, day };
            }),
        };
      },
      // Each keeps the games in the person's reach first, then cuts, as the database does.
      listNeedingResult: async (accountId, reach, limit) => ({
        today: s.today,
        liveFrom: s.today,
        games: s.games
          .filter((g) => !g.binned && needsResult(g, Date.parse(s.now)))
          .sort(oldestFirst)
          .map((g) => entryOf(s, g, accountId))
          .filter((e) => inScoringReach(reach, e))
          .slice(0, limit),
      }),
      listEarlierRounds: async (accountId, reach, limit) =>
        earlierRoundsOf(
          s.games.map((g) => withRound(s, g, accountId)).filter((e) => inScoringReach(reach, e)),
          s.today,
          limit,
        ),
      listEarlierGames: async (accountId, reach, filter, limit) => ({
        today: s.today,
        liveFrom: s.today,
        games: earlierPageOf(
          s.games.map((g) => withRound(s, g, accountId)),
          s.today,
          filter,
          (e) => inScoringReach(reach, e),
          limit,
        ),
      }),
    },
  };
}
