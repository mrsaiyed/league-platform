// The teams module's storage on plain objects, for core's command tests. The same
// commands run against the real database in packages/database (stores and the
// two-league harness); its unique-name rules are stood in for here.
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import type { ActivityEntry, Grant } from '../access/index.ts';
import type { DivisionRecord, DivisionsStore, StoredSetting } from '../leagues/index.ts';
import type { PlacePoint } from '../scheduling/index.ts';
import type { RosterEntryRecord, TeamRecord, TeamsTx } from './ports.ts';
import type { PlacesTx } from './team-place.ts';

export type MemoryTeams = {
  status: string;
  /** Seasons and the program each belongs to. */
  seasons: {
    id: string;
    programId: string;
    status?: string;
    rules?: unknown;
    /** yyyy-mm-dd; none counts as the newest, then the order given (T-892's newest team). */
    startsOn?: string;
  }[];
  /** Step 2.358: a division's name, level, order and version, for the division suggestion. */
  divisions: {
    id: string;
    seasonId: string;
    binned: boolean;
    name?: string;
    parentDivisionId?: string | null;
    sort?: number;
    version?: number;
  }[];
  teams: TeamRecord[];
  /** Step 2.358: each team's own place's point, by team id (none: no place yet). */
  points?: Record<string, PlacePoint>;
  /** People of the league (not merged away), in or out of the bin. */
  people: { id: string; firstName: string; lastName: string; binned: boolean }[];
  roster: RosterEntryRecord[];
  /** Games of the league's teams (A-17): who plays, their state, and whether in the bin. */
  games: MemoryGame[];
  /** Each season's schedule draft as stored, by season id. */
  drafts: Record<string, unknown>;
  /** The season asks for unique jersey numbers in a team (0008). */
  uniqueJerseys: boolean;
  /** The league's today in its own time zone (yyyy-mm-dd). */
  today: string;
  /** Roster entries added at a scorer's table, waiting for an admin's review (S-6, 0015). */
  waitingForReview: string[];
  /** The game each entry added at a scorer's table was added at, by entry id (step 2.71). */
  addedAt: Record<string, string>;
  /** People with a box score line in some game (S-45). */
  withLines: string[];
  /** Games not yet final (S-261): a walk-up added at one is not sent to the bin. */
  gamesGoing: string[];
  grants: Grant[];
  /** The league's stored setting rows by key, as setting_values keeps them. */
  settings: Record<string, StoredSetting[]>;
  activity: ActivityEntry[];
};

export type MemoryGame = {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  status: string;
  binned: boolean;
  /** Its day (yyyy-mm-dd) and round's number, or null. */
  date: string | null;
  round: number | null;
};

export const gameUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000c${String(n).padStart(4, '0')}`;

/** Game n between two of the numbered teams, in a state; not in the bin unless asked. */
export function game(n: number, home: number, away: number, status: string, binned = false) {
  return {
    id: gameUuid(n),
    homeTeamId: teamUuid(home),
    awayTeamId: teamUuid(away),
    status,
    binned,
    date: `2026-12-${String(n).padStart(2, '0')}`,
    round: n,
  };
}

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const schedulerId = '01900000-0000-7000-8000-0000000000a2';
export const programAdminId = '01900000-0000-7000-8000-0000000000e1';
export const seasonId = '01900000-0000-7000-8000-0000000000c1';
export const otherSeasonId = '01900000-0000-7000-8000-0000000000c2';
export const divisionId = '01900000-0000-7000-8000-0000000d0001';
export const otherSeasonDivisionId = '01900000-0000-7000-8000-0000000d0002';
export const personUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000b${String(n).padStart(4, '0')}`;
export const entryUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000e${String(n).padStart(4, '0')}`;
export const teamUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000a${String(n).padStart(4, '0')}`;

export const seasons = [
  { id: seasonId, programId: 'p1' },
  { id: otherSeasonId, programId: 'p2' },
];
export const divisions = [
  { id: divisionId, seasonId, binned: false },
  { id: otherSeasonDivisionId, seasonId: otherSeasonId, binned: false },
];

export function team(n: number, fields: Partial<TeamRecord> = {}): TeamRecord {
  return {
    id: teamUuid(n),
    seasonId,
    divisionId: null,
    slug: `team-${n}`,
    name: `Team ${n}`,
    rosterVisibility: 'shown',
    color: null,
    statsVisibility: 'everyone',
    lineageId: `lineage-${n}`,
    left: false,
    binned: false,
    version: 1,
    ...fields,
  };
}

export function person(n: number, binned = false) {
  return { id: personUuid(n), firstName: `First${n}`, lastName: `Last${n}`, binned };
}

export function entry(n: number, fields: Partial<RosterEntryRecord> = {}): RosterEntryRecord {
  return {
    id: entryUuid(n),
    teamId: teamUuid(1),
    personId: personUuid(n),
    jerseyNumber: null,
    role: 'player',
    joinedOn: null,
    leftOn: null,
    sort: n - 1,
    version: 1,
    ...fields,
  };
}

/** A scheduler: holds no teams permission (P4 §4). */
export const schedulerGrant = {
  id: '01900000-0000-7000-8000-0000000000f2',
  accountId: schedulerId,
  role: 'scheduler',
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
} as const;

/** An admin limited to program p1 (P4 §4). */
export const programAdminGrant = {
  id: '01900000-0000-7000-8000-0000000000f1',
  accountId: programAdminId,
  role: 'admin',
  scope: { type: 'program', id: 'p1' },
  grantedByAccountId: ownerId,
  revokedAt: null,
} as const;

export function memoryTeams(state: Partial<MemoryTeams> = {}) {
  const db = memoryDatabase<MemoryTeams>({
    status: 'draft',
    seasons,
    divisions,
    teams: [],
    people: [],
    roster: [],
    games: [],
    drafts: {},
    uniqueJerseys: false,
    today: '2026-11-15',
    waitingForReview: [],
    addedAt: {},
    withLines: [],
    gamesGoing: [],
    grants: [],
    settings: {},
    activity: [],
    ...state,
  });
  const transaction = memoryTransaction(
    db,
    (s, jobs): TeamsTx & PlacesTx & { divisions: DivisionsStore } => {
      const divisionOf = (d: MemoryTeams['divisions'][number]): DivisionRecord => ({
        id: d.id,
        seasonId: d.seasonId,
        parentDivisionId: d.parentDivisionId ?? null,
        name: d.name ?? d.id,
        color: null,
        sort: d.sort ?? 0,
        binned: d.binned,
        version: d.version ?? 1,
      });
      const unused = async (): Promise<never> => {
        throw new Error('not in the memory teams store');
      };
      const divisionsStore: DivisionsStore = {
        find: async (id) => {
          const found = s.divisions.find((d) => d.id === id);
          return found === undefined ? undefined : divisionOf(found);
        },
        list: async (season) =>
          s.divisions
            .filter((d) => d.seasonId === season && !d.binned)
            .map(divisionOf)
            .sort((a, b) => a.sort - b.sort || a.name.localeCompare(b.name)),
        create: async (division) => {
          const taken = s.divisions.some(
            (d) =>
              !d.binned &&
              d.seasonId === division.seasonId &&
              (d.parentDivisionId ?? null) === division.parentDivisionId &&
              (d.name ?? '').toLowerCase() === division.name.toLowerCase(),
          );
          if (taken) return 'name-taken';
          const id = `01900000-0000-7000-8000-0000000dff${String(s.divisions.length).padStart(2, '0')}`;
          s.divisions.push({ ...division, id, binned: false, version: 1 });
          return id;
        },
        update: unused,
        lockToBin: async () => undefined,
        lockShared: async (id) => s.divisions.some((d) => d.id === id && !d.binned),
        setBinned: unused,
        hasLiveSubdivisions: async (id) =>
          s.divisions.some((d) => d.parentDivisionId === id && !d.binned),
        hasLiveTeams: async (id) => s.teams.some((t) => t.divisionId === id && !t.binned),
      };
      const clash = (t: { seasonId: string; slug: string; name: string }, except?: string) => {
        const others = s.teams.filter(
          (o) => o.id !== except && !o.binned && o.seasonId === t.seasonId,
        );
        if (others.some((o) => o.slug === t.slug)) return 'slug-taken' as const;
        if (others.some((o) => o.name.trim().toLowerCase() === t.name.trim().toLowerCase())) {
          return 'name-taken' as const;
        }
        return undefined;
      };
      return {
        jobs,
        divisions: divisionsStore,
        // No team has a place here: the places are tried against the real database.
        places: { find: () => ({ kind: 'not-found' }) },
        travel: {
          estimate: (pairs) =>
            pairs.map(() => ({ miles: 0, minutes: null, kind: 'straight-line' as const })),
        },
        teamPlaces: {
          list: async (where) =>
            s.teams
              .filter((t) =>
                'teamId' in where
                  ? t.id === where.teamId
                  : t.seasonId === where.seasonId && !t.binned,
              )
              .map((t) => ({
                teamId: t.id,
                name: t.name,
                divisionId: t.divisionId,
                homeVenue: null,
                own:
                  s.points?.[t.id] === undefined
                    ? null
                    : { text: t.name.split(' ')[0] ?? '', point: s.points[t.id] ?? null },
                noPlace: false,
                club: null,
              })),
          setTeamPlace: async () => undefined,
          lockVenueShared: async () => undefined,
          findClub: async () => undefined,
          lockClubShared: async () => undefined,
          setClubPlace: async () => undefined,
          createClub: async () => 'slug-taken',
          setTeamClub: async () => undefined,
        },
        access: {
          ownerAccountId: async () => ownerId,
          leagueStatus: async () => s.status,
          activeGrantsOf: async (account) =>
            s.grants.filter((g) => g.accountId === account && g.revokedAt === null),
        },
        activity: {
          record: async (entry) => void s.activity.push(entry),
          list: async () => [],
        },
        teams: {
          leagueSettingRows: async (key) => s.settings[key] ?? [],
          find: async (id) => s.teams.find((t) => t.id === id),
          create: async (t) => {
            const taken = clash({ seasonId: t.seasonId, slug: t.slug, name: t.name });
            if (taken !== undefined) return taken;
            const { fixedId, lineageId, ...fields } = t;
            // One team of a lineage in a season, as teams_one_per_lineage (0008).
            if (
              lineageId !== undefined &&
              s.teams.some(
                (x) => x.seasonId === t.seasonId && x.lineageId === lineageId && !x.binned,
              )
            ) {
              return 'lineage-taken';
            }
            const id = fixedId ?? teamUuid(s.teams.length + 1);
            s.teams.push({
              id,
              rosterVisibility: 'shown',
              ...fields,
              lineageId: lineageId ?? `lineage-${s.teams.length + 1}`,
              left: false,
              binned: false,
              version: 1,
            });
            return id;
          },
          update: async (id, change, version) => {
            const at = s.teams.findIndex((t) => t.id === id);
            const found = s.teams[at];
            if (found === undefined || found.binned || found.version !== version) return undefined;
            const next = { ...found, ...change, version: found.version + 1 };
            const taken = clash(next, id);
            if (taken !== undefined) return taken;
            s.teams[at] = next;
            return next.version;
          },
          lockToBin: async () => undefined,
          lockPersonShared: async (id) => s.people.some((p) => p.id === id && !p.binned),
          lockDivisionShared: async (id) => s.divisions.some((d) => d.id === id && !d.binned),
          setBinned: async (id, binned) => {
            const at = s.teams.findIndex((t) => t.id === id);
            const found = s.teams[at];
            if (found === undefined) return false;
            s.teams[at] = { ...found, binned, version: found.version + 1 };
            return true;
          },
          // As queries/find-team-games.ts: its games not in the bin, and its season's draft.
          games: async (teamId, seasonId) => {
            const mine = s.games.filter(
              (g) => !g.binned && (g.homeTeamId === teamId || g.awayTeamId === teamId),
            );
            return {
              played: mine.filter((g) => g.status === 'final' || g.status === 'forfeit').length,
              toPlay: mine
                .filter((g) => ['scheduled', 'postponed', 'live'].includes(g.status))
                .map((g) => ({ id: g.id, date: g.date, round: g.round }))
                .sort((a, b) => (a.date ?? '9999').localeCompare(b.date ?? '9999')),
              draftChanges: s.drafts[seasonId] ?? null,
            };
          },
          findPerson: async (id) => s.people.find((p) => p.id === id),
          findRosterEntry: async (id) => s.roster.find((e) => e.id === id),
          listRoster: async (teamId) =>
            s.roster
              .filter((e) => e.teamId === teamId)
              // As queries/list-roster.ts: current first, then those who left by date, then place, then id.
              .sort(
                (a, b) =>
                  Number(a.leftOn !== null) - Number(b.leftOn !== null) ||
                  (a.leftOn ?? '').localeCompare(b.leftOn ?? '') ||
                  a.sort - b.sort ||
                  a.id.localeCompare(b.id),
              )
              .map((e) => {
                const p = s.people.find((x) => x.id === e.personId);
                return {
                  ...e,
                  firstName: p?.firstName ?? '',
                  lastName: p?.lastName ?? '',
                  publicName: null,
                };
              }),
          addRosterEntry: async (e) => {
            const mine = s.roster.filter((r) => r.teamId === e.teamId);
            if (mine.some((r) => r.personId === e.personId && r.leftOn === null)) {
              return 'already-on-team';
            }
            if (
              s.uniqueJerseys &&
              e.jerseyNumber !== null &&
              mine.some(
                (r) =>
                  r.leftOn === null &&
                  !s.waitingForReview.includes(r.id) &&
                  r.jerseyNumber === e.jerseyNumber,
              )
            ) {
              return 'jersey-taken';
            }
            const id = entryUuid(s.roster.length + 1);
            s.roster.push({
              id,
              ...e,
              leftOn: null,
              sort: Math.max(-1, ...mine.map((r) => r.sort)) + 1,
              version: 1,
            });
            return id;
          },
          updateRosterEntry: async (id, change, version) => {
            const at = s.roster.findIndex((e) => e.id === id);
            const found = s.roster[at];
            if (found === undefined || (version !== undefined && found.version !== version)) {
              return undefined;
            }
            const next = { ...found, ...change, version: found.version + 1 };
            const others = s.roster.filter(
              (r) => r.id !== id && r.teamId === found.teamId && r.leftOn === null,
            );
            // As the database: an open entry once a team per person, a number once where asked.
            if (next.leftOn === null && others.some((r) => r.personId === found.personId)) {
              return 'already-on-team';
            }
            // One waiting for review is not held to it, nor holds a number (0015, needs_review).
            if (
              s.uniqueJerseys &&
              !s.waitingForReview.includes(id) &&
              next.leftOn === null &&
              next.jerseyNumber !== null &&
              (change.jerseyNumber !== undefined || change.leftOn !== undefined) &&
              others.some(
                (r) => !s.waitingForReview.includes(r.id) && r.jerseyNumber === next.jerseyNumber,
              )
            ) {
              return 'jersey-taken';
            }
            s.roster[at] = next;
            return next.version;
          },
          leagueToday: async () => s.today,
          seasonRules: async (id) => s.seasons.find((x) => x.id === id)?.rules,
          lockLeague: async () => {},
          seasonArchived: async (seasonId) =>
            s.seasons.some((x) => x.id === seasonId && x.status === 'completed'),
          // S-259 (fix 5 of step 2.219): the lineage's value, every season, the bin included.
          lineageRosterVisibility: async (teamId) => {
            const own = s.teams.find((t) => t.id === teamId);
            if (own === undefined) return undefined;
            return s.teams.some(
              (t) => t.lineageId === own.lineageId && t.rosterVisibility === 'staff',
            )
              ? 'staff'
              : 'shown';
          },
          lineageTeamIds: async (teamId) => {
            const own = s.teams.find((t) => t.id === teamId);
            if (own === undefined) return [];
            return s.teams
              .filter((t) => t.lineageId === own.lineageId && t.id !== teamId)
              .map((t) => t.id)
              .sort();
          },
          setLineageRosterVisibility: async (teamId, rosterVisibility) => {
            const own = s.teams.find((t) => t.id === teamId);
            if (own === undefined) return [];
            const changed: string[] = [];
            s.teams = s.teams.map((t) => {
              if (t.lineageId !== own.lineageId || t.rosterVisibility === rosterVisibility)
                return t;
              changed.push(t.id);
              return { ...t, rosterVisibility, version: t.version + 1 };
            });
            return changed.sort();
          },
          seasonProgramId: async (id) => s.seasons.find((x) => x.id === id)?.programId,
          listTablePlayers: async (seasonId) =>
            s.roster.flatMap((e) => {
              const team = s.teams.find((t) => t.id === e.teamId && t.seasonId === seasonId);
              const p = s.people.find((x) => x.id === e.personId && !x.binned);
              const gameId = s.addedAt[e.id];
              if (!s.waitingForReview.includes(e.id) || gameId === undefined) return [];
              if (team === undefined || p === undefined || e.leftOn !== null) return [];
              return [
                {
                  rosterEntryId: e.id,
                  version: e.version,
                  personId: e.personId,
                  firstName: p.firstName,
                  lastName: p.lastName,
                  jerseyNumber: e.jerseyNumber,
                  teamId: e.teamId,
                  teamName: team.name,
                  gameId,
                  gameStartsAt: null,
                },
              ];
            }),
          findTableEntry: async (id) => {
            const e = s.roster.find((x) => x.id === id && x.leftOn === null);
            return e === undefined
              ? undefined
              : {
                  teamId: e.teamId,
                  personId: e.personId,
                  addedAtGameId: s.addedAt[e.id] ?? null,
                  needsReview: s.waitingForReview.includes(e.id),
                  version: e.version,
                };
          },
          reviewTablePlayer: async (id, version, review) => {
            const at = s.roster.findIndex((x) => x.id === id && x.version === version);
            const e = s.roster[at];
            if (e === undefined || !s.waitingForReview.includes(id)) return undefined;
            const worn = s.roster.some(
              (x) =>
                x.teamId === e.teamId &&
                x.id !== id &&
                x.leftOn === null &&
                !s.waitingForReview.includes(x.id) &&
                e.jerseyNumber !== null &&
                x.jerseyNumber === e.jerseyNumber,
            );
            if (review.confirm && worn && s.uniqueJerseys) return 'jersey-taken';
            s.people = s.people.map((p) =>
              p.id === e.personId
                ? {
                    ...p,
                    ...(review.firstName === undefined ? {} : { firstName: review.firstName }),
                    ...(review.lastName === undefined ? {} : { lastName: review.lastName }),
                  }
                : p,
            );
            if (review.confirm) s.waitingForReview = s.waitingForReview.filter((x) => x !== id);
            s.roster[at] = { ...e, version: e.version + 1 };
            return e.version + 1;
          },
          binTablePlayer: async (id, personId, gameId, _teamId, version) => {
            if (s.gamesGoing.includes(gameId)) return 'game-going';
            const entry = s.roster.find((e) => e.id === id);
            if (
              entry === undefined ||
              entry.version !== version ||
              !s.waitingForReview.includes(id)
            ) {
              return 'changed-since-read';
            }
            if (s.withLines.includes(personId)) return 'has-lines';
            s.roster = s.roster.filter((e) => e.id !== id);
            s.waitingForReview = s.waitingForReview.filter((x) => x !== id);
            if (!s.roster.some((e) => e.personId === personId)) {
              s.people = s.people.map((p) => (p.id === personId ? { ...p, binned: true } : p));
            }
            return 'removed';
          },
          findDivision: async (id) => s.divisions.find((d) => d.id === id),
        },
      };
    },
  );
  const deps = testDeps(transaction);
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'request-1' });
  return { db, deps, as };
}
