// The people-and-teams import's commands (step 2.75) on plain objects: the preview, apply and
// undo, the duplicates the admin chooses about (S-281), and an archived season (O-12). The
// database's own delete is tested in packages/database (remove-imported-people.test.ts).
import { defaultSeasonRules } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import type { ActivityEntry, Grant } from '../access/index.ts';
import { type Audience, childrenInFullConfirmed, publicNames } from '../leagues/index.ts';
import { applyPeopleImport } from './apply-people-import.ts';
import { discardFixtureImport } from './discard-fixture-import.ts';
import { discardPeopleImport } from './discard-people-import.ts';
import { getPeopleImport } from './get-people-import.ts';
import { failedReport } from './import-documents.ts';
import {
  importUuid,
  leagueId,
  ownerId,
  programId,
  schedulerGrant,
  schedulerId,
  scorekeeperGrant,
  scorekeeperId,
  seasonId,
} from './memory-imports.test-helper.ts';
import {
  parsePeopleReport,
  peopleReportDocumentOf,
  type CreatedPeople,
  type PeopleImportTx,
} from './people-import-documents.ts';
import type { ImportRecord } from './ports.ts';
import { readPeopleSheet } from './read-people.ts';
import { undoPeopleImport } from './undo-people-import.ts';

type Person = {
  id: string;
  firstName: string;
  lastName: string;
  birthDate: string | null;
  version: number;
};
type State = {
  grants: Grant[];
  activity: ActivityEntry[];
  imports: ImportRecord[];
  people: Person[];
  teams: {
    id: string;
    name: string;
    left?: boolean;
    /** Step 2.321: its division, version and how many games it has played. */
    divisionId?: string | null;
    version?: number;
    games?: number;
  }[];
  divisions: { id: string; name: string; binned: boolean; version: number }[];
  entries: { id: string; teamId: string; personId: string; role?: string }[];
  archived: boolean;
  /** The season's largest roster size, if any. */
  maxSize: number | null;
  /** The previews erased as past their lifetime (by id): the database's clock decides. */
  pastLifetime: string[];
  /** An adult league, whose first child is watched for (S-109); youth unless a test says. */
  adult: boolean;
  /** The league's audience when a test changes it after the apply (fix 3); else by `adult`. */
  audience: Audience | null;
  /** The league's own saved setting values (fix 2). */
  settings: { key: string; document: { version: number; value: unknown }; version: number }[];
};

const zoe: Person = {
  id: '01900000-0000-7000-8000-0000000b0001',
  firstName: 'Zoe',
  lastName: 'Smith',
  birthDate: '2000-01-01',
  version: 1,
};

const row = (
  rowNumber: number,
  firstName: string,
  lastName: string,
  birthDate: string | null,
  teamName: string | null,
) => ({
  rowNumber,
  firstName,
  lastName,
  birthDate,
  teamName,
  teamId: null,
  jerseyNumber: null,
  role: 'player' as const,
});

/** A ready import of three rows: someone who may be Zoe, a child of two, and a new adult. */
const ready: ImportRecord = {
  id: importUuid(1),
  seasonId,
  kind: 'people',
  status: 'ready',
  accountId: ownerId,
  fileName: 'people.csv',
  report: {
    version: 1,
    people: true,
    fileProblem: null,
    rows: [
      row(2, 'Zoë', 'Smith', '2000-01-01', 'Hawks'),
      row(3, 'Ann', 'Lee', '2024-06-01', 'Hawks'),
      row(4, 'Bo', 'Diaz', null, null),
    ],
    problems: [],
    omittedProblems: 0,
    problemsNote: null,
    warnings: [],
    rowsRead: 3,
    columnsFound: ['First name', 'Last name', 'Birth date', 'Team'],
  },
  created: { version: 1 },
  appliedAt: null,
  undoneAt: null,
  version: 1,
};

function world(state: Partial<State> = {}) {
  const db = memoryDatabase<State>({
    grants: [scorekeeperGrant],
    activity: [],
    imports: [ready],
    people: [zoe],
    teams: [],
    divisions: [],
    entries: [],
    archived: false,
    maxSize: null,
    pastLifetime: [],
    adult: false,
    audience: null,
    settings: [],
    ...state,
  });
  let n = 0;
  const next = () => `01900000-0000-7000-8000-0000000c${String(++n).padStart(4, '0')}`;
  const transaction = memoryTransaction(db, (s, jobs) => {
    const tx = {
      jobs,
      access: {
        ownerAccountId: async () => ownerId,
        leagueStatus: async () => 'active',
        activeGrantsOf: async (account: string) =>
          s.grants.filter((g) => g.accountId === account && g.revokedAt === null),
      },
      activity: {
        record: async (entry: ActivityEntry) => void s.activity.push(entry),
        list: async () => [],
      },
      imports: {
        findSeason: async (id: string) => (id === seasonId ? { id, programId } : undefined),
        seasonArchived: async () => s.archived,
        seasonNames: async () => ({ teams: s.teams, venues: [] }),
        find: async (id: string) => s.imports.find((x) => x.id === id),
        save: async (
          id: string,
          change: { status: ImportRecord['status']; created?: unknown; report?: unknown },
          version: number,
        ) => {
          const at = s.imports.findIndex((x) => x.id === id);
          const found = s.imports[at];
          if (found === undefined || found.version !== version) return undefined;
          s.imports[at] = {
            ...found,
            status: change.status,
            created: change.created ?? found.created,
            report: change.report ?? found.report,
            version: version + 1,
          };
          return version + 1;
        },
      },
      people: {
        lockLeague: async () => {},
        leagueToday: async () => '2026-12-02',
        leagueAudience: async () => s.audience ?? (s.adult ? 'adult' : 'youth'),
        // A youth league always has children; an adult one by a birth date under 18.
        hasRecordedChild: async () =>
          !s.adult || s.people.some((p) => p.birthDate !== null && p.birthDate > '2008-12-02'),
        leagueSettingRows: async (key: string) =>
          s.settings
            .filter((r) => r.key === key)
            .map((r) => ({ level: 'league', document: r.document, version: r.version })),
        clearLeagueSetting: async (key: string, version: number) => {
          const before = s.settings.length;
          s.settings = s.settings.filter((r) => !(r.key === key && r.version === version));
          return s.settings.length < before;
        },
        restoreLeagueSetting: async (
          key: string,
          document: { version: number; value: unknown },
        ) => {
          if (s.settings.some((r) => r.key === key)) return false;
          s.settings.push({ key, document, version: 1 });
          return true;
        },
        list: async ({ offset }: { offset: number }) =>
          offset > 0
            ? []
            : s.people.map((p) => ({ ...p, binned: false, sensitive: { birthDate: p.birthDate } })),
        create: async (p: { firstName: string; lastName: string; birthDate: string | null }) => {
          const id = next();
          s.people.push({
            id,
            firstName: p.firstName,
            lastName: p.lastName,
            birthDate: p.birthDate,
            version: 1,
          });
          return id;
        },
      },
      teams: {
        leagueSettingRows: async () => [],
        lockLeague: async () => {},
        leagueToday: async () => '2026-12-02',
        seasonRules: async () =>
          s.maxSize === null
            ? null
            : {
                ...defaultSeasonRules(),
                rosters: { ...defaultSeasonRules().rosters, maxSize: s.maxSize },
              },
        find: async (id: string) => {
          const team = s.teams.find((t) => t.id === id);
          return team === undefined
            ? undefined
            : {
                ...team,
                seasonId,
                binned: false,
                left: team.left === true,
                divisionId: team.divisionId ?? null,
                version: team.version ?? 1,
              };
        },
        update: async (id: string, change: { divisionId?: string | null }, version: number) => {
          const team = s.teams.find((t) => t.id === id);
          if (team === undefined || (team.version ?? 1) !== version) return undefined;
          if (change.divisionId !== undefined) team.divisionId = change.divisionId;
          team.version = version + 1;
          return version + 1;
        },
        games: async (id: string) => ({
          played: s.teams.find((t) => t.id === id)?.games ?? 0,
          toPlay: [],
          draftChanges: null,
        }),
        lockDivisionShared: async (id: string) => s.divisions.some((d) => d.id === id && !d.binned),
        listRoster: async (teamId: string) =>
          s.entries
            .filter((e) => e.teamId === teamId)
            .map((e) => ({ ...e, leftOn: null, role: e.role ?? 'player' })),
        create: async (t: { name: string; divisionId: string | null }) => {
          const id = next();
          s.teams.push({ id, name: t.name, divisionId: t.divisionId });
          return id;
        },
        addRosterEntry: async (e: { teamId: string; personId: string; role: string }) => {
          const id = next();
          s.entries.push({ id, teamId: e.teamId, personId: e.personId, role: e.role });
          return id;
        },
      },
      divisions: {
        list: async () =>
          s.divisions.filter((d) => !d.binned).map((d) => ({ ...d, parentDivisionId: null })),
        find: async (id: string) => {
          const d = s.divisions.find((x) => x.id === id);
          return d === undefined ? undefined : { ...d, parentDivisionId: null, seasonId };
        },
        create: async (d: { name: string }) => {
          const key = d.name.toLowerCase();
          if (s.divisions.some((x) => !x.binned && x.name.toLowerCase() === key)) {
            return 'name-taken' as const;
          }
          const id = next();
          s.divisions.push({ id, name: d.name, binned: false, version: 1 });
          return id;
        },
        lockToBin: async () => {},
        hasLiveSubdivisions: async () => false,
        hasLiveTeams: async (id: string) => s.teams.some((t) => t.divisionId === id),
        setBinned: async (id: string, binned: boolean) => {
          const d = s.divisions.find((x) => x.id === id);
          if (d === undefined) return false;
          d.binned = binned;
          return true;
        },
      },
      peopleImport: {
        eraseOldPreviews: async () => {
          const old = s.imports.filter(
            (x) => x.status === 'ready' && s.pastLifetime.includes(x.id),
          );
          s.imports = s.imports.map((x) =>
            old.includes(x)
              ? {
                  ...x,
                  status: 'failed' as const,
                  version: x.version + 1,
                  report: { ...(x.report as object), rows: [], expired: true },
                }
              : x,
          );
          return old.length;
        },
        removeImported: async (created: CreatedPeople) => {
          const mine = s.people.filter((p) => created.personIds.includes(p.id));
          if (mine.some((p) => p.version !== 1)) return 'changed' as const;
          s.people = s.people.filter((p) => !created.personIds.includes(p.id));
          s.teams = s.teams.filter((t) => !created.teamIds.includes(t.id));
          s.entries = s.entries.filter((e) => !created.entryIds.includes(e.id));
          return 'removed' as const;
        },
      },
    };
    // Only what these commands call is here; the rest of each store is never reached.
    return tx as unknown as PeopleImportTx;
  });
  return { db, deps: testDeps(transaction) };
}

const owner = { leagueId, accountId: ownerId, requestId: 'r-1' };
/** Row 2 may be Zoe: the admin's choice for it, the person already there or a new one. */
const apply = (
  deps: ReturnType<typeof world>['deps'],
  choice: 'use-existing' | 'add-new',
  agesConfirmed = true,
) =>
  applyPeopleImport(
    owner,
    {
      importId: ready.id,
      version: 1,
      shownDuplicates: [2],
      duplicates: [{ rowNumber: 2, personId: choice === 'add-new' ? 'new' : zoe.id }],
      agesConfirmed,
    },
    deps,
  );

/** What an import's stored row says, as text: no name and no birth date may be in it. */
const storedText = (record: ImportRecord | undefined) =>
  JSON.stringify({ report: record?.report, created: record?.created });

describe('the people import preview', () => {
  it('shows the possible duplicate (Zoë is Zoe), the unlikely age and the team to make', async () => {
    const { deps } = world();
    const seen = await getPeopleImport(owner, { importId: ready.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.duplicates).toEqual([
      {
        rowNumber: 2,
        firstName: 'Zoë',
        lastName: 'Smith',
        birthYear: '2000',
        matches: [{ id: zoe.id, name: 'Zoe Smith', birthYear: '2000', teamName: null }],
      },
    ]);
    expect(seen.value.sameInFile).toEqual([]);
    expect(seen.value.unlikelyAges).toEqual([{ rowNumber: 3, years: 2 }]);
    expect(seen.value.teamsToCreate).toEqual(['Hawks']);
    expect(seen.value.peopleCount).toBe(3);
    expect(seen.value.rosterCount).toBe(2);
  });

  it('is refused to a scorekeeper', async () => {
    const { deps } = world();
    const seen = await getPeopleImport(
      { ...owner, accountId: scorekeeperId },
      { importId: ready.id },
      deps,
    );
    expect(seen.ok ? 'ok' : seen.error.code).toBe('not-allowed');
  });
});

describe('applying a people import', () => {
  it('asks about the unlikely age first and changes nothing', async () => {
    const { db, deps } = world();
    const applied = await apply(deps, 'use-existing', false);
    expect(applied.ok ? 'ok' : applied.error.code).toBe('ages-unconfirmed');
    expect(db.state.people).toEqual([zoe]);
  });

  it('never merges a possible duplicate unseen: "add as new" makes a second Zoe', async () => {
    const { db, deps } = world();
    const applied = await apply(deps, 'add-new');
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value).toMatchObject({ peopleAdded: 3, teamsAdded: 1, entriesAdded: 2 });
    expect(db.state.people.filter((p) => p.lastName === 'Smith')).toHaveLength(2);
  });

  it('puts the person already there on the roster when the admin says so', async () => {
    const { db, deps } = world();
    const applied = await apply(deps, 'use-existing');
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value).toMatchObject({ peopleAdded: 2, teamsAdded: 1, entriesAdded: 2 });
    expect(db.state.entries.some((e) => e.personId === zoe.id)).toBe(true);
    expect(db.state.activity.map((a) => a.action)).toEqual(['imports.apply_people_import']);
  });

  it('is refused in an archived season, and so is its undo (O-12)', async () => {
    const { deps } = world({ archived: true });
    const applied = await apply(deps, 'add-new');
    expect(applied.ok ? 'ok' : applied.error.code).toBe('season-archived');
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 1 }, deps);
    expect(undone.ok ? 'ok' : undone.error.code).toBe('season-archived');
  });
});

describe('undoing a people import', () => {
  it('removes what it made, and the person who was already there stays', async () => {
    const { db, deps } = world();
    expect((await apply(deps, 'use-existing')).ok).toBe(true);
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    if (!undone.ok) throw new Error(undone.error.code);
    expect(undone.value).toEqual({
      peopleRemoved: 2,
      teamsRemoved: 1,
      divisionsRemoved: 0,
      teamsPutBack: 0,
      childrenInFullWasCleared: false,
      childrenInFullPutBack: false,
    });
    expect(db.state.people).toEqual([zoe]);
    expect(db.state.teams).toEqual([]);
    expect(db.state.entries).toEqual([]);
  });

  it('refuses once someone it made was changed since, and removes nothing', async () => {
    const { db, deps } = world();
    expect((await apply(deps, 'add-new')).ok).toBe(true);
    const fixed = db.state.people.find((p) => p.firstName === 'Bo');
    if (fixed === undefined) throw new Error('Bo was not made');
    fixed.version = 2;
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    expect(undone.ok ? 'ok' : undone.error.code).toBe('people-changed');
    expect(db.state.people).toHaveLength(4);
    expect(db.state.imports[0]?.status).toBe('applied');
  });
});

describe('2.299: a people import that failed before step 2.296 (review L2)', () => {
  it('shows the reason its fixtures-shaped failed report gives', async () => {
    const old: ImportRecord = {
      ...ready,
      status: 'failed',
      report: failedReport('The file could not be read in time. Upload it again.'),
    };
    const { deps } = world({ imports: [old] });
    const seen = await getPeopleImport(owner, { importId: old.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.fileProblem).toBe('The file could not be read in time. Upload it again.');
    expect(seen.value.rows).toEqual([]);
  });
});

describe('fix 1: an import keeps no names once it is done (H1)', () => {
  it('an applied, then undone, import holds no name or birth date, and shows no rows', async () => {
    const { db, deps } = world();
    expect((await apply(deps, 'add-new')).ok).toBe(true);
    const applied = storedText(db.state.imports[0]);
    for (const text of ['Smith', 'Lee', 'Diaz', '2000-01-01', '2024-06-01']) {
      expect(applied).not.toContain(text);
    }
    const seen = await getPeopleImport(owner, { importId: ready.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value).toMatchObject({ rows: [], peopleCount: 3, rosterCount: 2 });
    expect((await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps)).ok).toBe(true);
    expect(storedText(db.state.imports[0])).not.toContain('Smith');
  });

  it('a preview past its lifetime is erased before it is read, and never applied', async () => {
    const { db, deps } = world({ pastLifetime: [ready.id] });
    const seen = await getPeopleImport(owner, { importId: ready.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value).toMatchObject({ status: 'failed', expired: true, rows: [] });
    expect(storedText(db.state.imports[0])).not.toContain('Smith');
    const applied = await applyPeopleImport(
      owner,
      { importId: ready.id, version: 2, shownDuplicates: [], duplicates: [], agesConfirmed: true },
      deps,
    );
    expect(applied.ok ? 'ok' : applied.error.code).toBe('not-ready');
    expect(db.state.people).toEqual([zoe]);
  });
});

describe('fix 1: the apply never decides a duplicate by itself (H2, S-281)', () => {
  const choose = (
    deps: ReturnType<typeof world>['deps'],
    shownDuplicates: number[],
    duplicates: { rowNumber: number; personId: string }[],
  ) =>
    applyPeopleImport(
      owner,
      { importId: ready.id, version: 1, shownDuplicates, duplicates, agesConfirmed: true },
      deps,
    );

  it('refuses a duplicate shown without a choice, naming the row', async () => {
    const { db, deps } = world();
    const applied = await choose(deps, [2], []);
    expect(applied.ok ? 'ok' : applied.error).toEqual({ code: 'duplicate-unchosen', rowNumber: 2 });
    expect(db.state.people).toEqual([zoe]);
  });

  it('stops at a duplicate the preview did not show, naming the row', async () => {
    const { db, deps } = world();
    const applied = await choose(deps, [], []);
    expect(applied.ok ? 'ok' : applied.error).toEqual({ code: 'duplicates-changed', rowNumber: 2 });
    expect(db.state.people).toEqual([zoe]);
  });

  it("refuses a chosen person who is not one of the row's matches", async () => {
    const { deps } = world();
    const applied = await choose(deps, [2], [{ rowNumber: 2, personId: importUuid(9) }]);
    expect(applied.ok ? 'ok' : applied.error.code).toBe('duplicates-changed');
  });

  it('two Zoe Smiths: the preview tells them apart, and the chosen one is placed', async () => {
    const other: Person = { ...zoe, id: importUuid(8), birthDate: null };
    const { db, deps } = world({
      people: [zoe, other],
      teams: [{ id: importUuid(7), name: 'Owls' }],
      entries: [{ id: importUuid(6), teamId: importUuid(7), personId: other.id }],
    });
    const seen = await getPeopleImport(owner, { importId: ready.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.duplicates[0]?.matches).toEqual([
      { id: zoe.id, name: 'Zoe Smith', birthYear: '2000', teamName: null },
      { id: other.id, name: 'Zoe Smith', birthYear: null, teamName: 'Owls' },
    ]);
    const applied = await choose(deps, [2], [{ rowNumber: 2, personId: other.id }]);
    if (!applied.ok) throw new Error(applied.error.code);
    const hawks = db.state.teams.find((t) => t.name === 'Hawks');
    expect(db.state.entries.some((e) => e.personId === other.id && e.teamId === hawks?.id)).toBe(
      true,
    );
    expect(db.state.entries.some((e) => e.personId === zoe.id)).toBe(false);
  });
});

describe('fix 1: roster rules apply on import as by hand', () => {
  it('a full roster refuses the row, named, and the rest is added', async () => {
    const { db, deps } = world({ maxSize: 1 });
    const applied = await apply(deps, 'add-new');
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value.refused).toEqual([{ rowNumber: 3, code: 'roster-full' }]);
    expect(applied.value).toMatchObject({ peopleAdded: 3, entriesAdded: 1 });
    expect(db.state.entries).toHaveLength(1);
    const seen = await getPeopleImport(owner, { importId: ready.id }, deps);
    expect(seen.ok ? seen.value.refused : []).toEqual([{ rowNumber: 3, code: 'roster-full' }]);
  });

  it('a team that has left takes nobody new', async () => {
    const { db, deps } = world({ teams: [{ id: importUuid(7), name: 'Hawks', left: true }] });
    const applied = await apply(deps, 'add-new');
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value.refused).toEqual([
      { rowNumber: 2, code: 'team-left' },
      { rowNumber: 3, code: 'team-left' },
    ]);
    expect(db.state.entries).toEqual([]);
  });
});

describe('fix 2: undo writes back what the first child cleared (M7, S-109)', () => {
  const saved = () => [
    { key: childrenInFullConfirmed.key, document: { version: 1, value: true }, version: 3 },
    { key: publicNames.key, document: { version: 1, value: 'fullName' }, version: 2 },
  ];
  const setLogged = (activity: readonly ActivityEntry[]) =>
    activity.filter((a) => a.action === 'leagues.set_setting').length;

  it('with no child left, both values come back as saved, each logged', async () => {
    const { db, deps } = world({ adult: true, settings: saved() });
    expect(await apply(deps, 'use-existing')).toMatchObject({
      ok: true,
      value: { clearedChildrenInFull: true },
    });
    expect(db.state.settings).toEqual([]);
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    expect(undone).toMatchObject({
      ok: true,
      value: { childrenInFullWasCleared: false, childrenInFullPutBack: true },
    });
    expect(db.state.settings.map((r) => [r.key, r.document])).toEqual(
      saved().map((r) => [r.key, r.document]),
    );
    expect(setLogged(db.state.activity)).toBe(2);
  });

  it('keeps a value the admin saved since, and writes the other back', async () => {
    const { db, deps } = world({ adult: true, settings: saved() });
    expect((await apply(deps, 'use-existing')).ok).toBe(true);
    const initials = { version: 1, value: 'initials' };
    db.state.settings.push({ key: publicNames.key, document: initials, version: 7 });
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    expect(undone).toMatchObject({ ok: true, value: { childrenInFullPutBack: true } });
    expect(db.state.settings.map((r) => [r.key, r.document])).toEqual([
      [publicNames.key, initials],
      [childrenInFullConfirmed.key, { version: 1, value: true }],
    ]);
  });

  it('writes nothing back once the league is for under-18s too (fix 3)', async () => {
    const { db, deps } = world({ adult: true, settings: saved() });
    expect((await apply(deps, 'use-existing')).ok).toBe(true);
    db.state.audience = 'mixed';
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    expect(undone).toMatchObject({
      ok: true,
      value: { childrenInFullWasCleared: true, childrenInFullPutBack: false },
    });
    expect(db.state.settings).toEqual([]);
    expect(setLogged(db.state.activity)).toBe(0);
  });

  it('writes nothing back while another child is recorded, and says it is still no', async () => {
    const { db, deps } = world({ adult: true, settings: saved() });
    expect((await apply(deps, 'use-existing')).ok).toBe(true);
    db.state.people.push({
      id: '01900000-0000-7000-8000-0000000b0009',
      firstName: 'Other',
      lastName: 'Child',
      birthDate: '2015-05-05',
      version: 1,
    });
    const undone = await undoPeopleImport(owner, { importId: ready.id, version: 2 }, deps);
    expect(undone).toMatchObject({
      ok: true,
      value: { childrenInFullWasCleared: true, childrenInFullPutBack: false },
    });
    expect(db.state.settings).toEqual([]);
    expect(setLogged(db.state.activity)).toBe(0);
  });
});

describe('fix 3: an upload not yet read is given up by who may import people (M3)', () => {
  const reading: ImportRecord = {
    ...ready,
    status: 'reading',
    report: { version: 1, upload: 'First name,Last name\nAnn,Lee' },
  };
  const registrarId = '01900000-0000-7000-8000-0000000000a9';
  const registrar: Grant = {
    id: '01900000-0000-7000-8000-0000000000f9',
    accountId: registrarId,
    role: 'registrar',
    scope: { type: 'league' },
    grantedByAccountId: ownerId,
    revokedAt: null,
  };

  it('a registrar gives it up: the upload text is gone', async () => {
    const { db, deps } = world({ imports: [reading], grants: [registrar] });
    const as = { ...owner, accountId: registrarId };
    expect(await discardPeopleImport(as, { importId: reading.id }, deps)).toEqual({
      ok: true,
      value: {},
    });
    expect(db.state.imports[0]?.status).toBe('failed');
    expect(storedText(db.state.imports[0])).not.toContain('Lee');
    // Step 2.296: the report left is a people report, read by the people reader.
    const left = parsePeopleReport(db.state.imports[0]?.report);
    expect(left?.rows).toEqual([]);
    expect(left?.fileProblem).toBe('The file could not be read in time. Upload it again.');
  });

  it('the fixtures command does not give up a people upload (step 2.296)', async () => {
    const { db, deps } = world({ imports: [reading] });
    const refused = await discardFixtureImport(owner, { importId: reading.id }, deps);
    expect(refused.ok ? 'ok' : refused.error.code).toBe('import-not-found');
    expect(db.state.imports[0]?.status).toBe('reading');
  });

  it('names the people import permission, written here by hand (step 2.296)', () => {
    expect(discardPeopleImport.permission).toBe('people.import');
  });

  it('a scheduler, who may import fixtures but not people, is refused', async () => {
    const { db, deps } = world({ imports: [reading], grants: [schedulerGrant] });
    const as = { ...owner, accountId: schedulerId };
    const refused = await discardPeopleImport(as, { importId: reading.id }, deps);
    expect(refused.ok ? 'ok' : refused.error.code).toBe('not-allowed');
    expect(db.state.imports[0]?.status).toBe('reading');
  });
});

describe('fix 3: one name twice in the file (M4, M5)', () => {
  /** Two rows called Sam Ray with no birth date, on two teams, and Kim Ray. */
  const twice: ImportRecord = {
    ...ready,
    report: {
      ...(ready.report as object),
      rows: [
        row(2, 'Sam', 'Ray', null, 'Hawks'),
        row(3, 'sam', 'RAY', null, 'Owls'),
        row(4, 'Kim', 'Ray', null, null),
      ],
      rowsRead: 3,
    },
  };
  const sam: Person = { ...zoe, id: importUuid(8), firstName: 'Sam', lastName: 'Ray' };
  const choose = (
    deps: ReturnType<typeof world>['deps'],
    shownDuplicates: number[],
    duplicates: { rowNumber: number; personId: string }[],
    sameInFile: { rowNumber: number; onePerson: boolean }[] = [{ rowNumber: 2, onePerson: true }],
  ) =>
    applyPeopleImport(
      owner,
      {
        importId: twice.id,
        version: 1,
        shownDuplicates,
        duplicates,
        agesConfirmed: true,
        sameInFile,
      },
      deps,
    );

  it('the preview names the rows added as one person', async () => {
    const { deps } = world({ imports: [twice] });
    const seen = await getPeopleImport(owner, { importId: twice.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.sameInFile).toEqual([
      { rowNumbers: [2, 3], firstName: 'Sam', lastName: 'Ray' },
    ]);
    expect(seen.value.peopleCount).toBe(2);
  });

  it('each possible duplicate carries its own row name, and differing choices are refused', async () => {
    const { db, deps } = world({ imports: [twice], people: [zoe, sam] });
    const seen = await getPeopleImport(owner, { importId: twice.id }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.duplicates.map((d) => [d.rowNumber, d.firstName, d.lastName])).toEqual([
      [2, 'Sam', 'Ray'],
      [3, 'sam', 'RAY'],
    ]);
    const refused = await choose(
      deps,
      [2, 3],
      [
        { rowNumber: 2, personId: sam.id },
        { rowNumber: 3, personId: 'new' },
      ],
    );
    expect(refused.ok ? 'ok' : refused.error).toEqual({
      code: 'same-name-choices-differ',
      rowNumber: 3,
    });
    expect(db.state.people).toEqual([zoe, sam]);
    const applied = await choose(
      deps,
      [2, 3],
      [
        { rowNumber: 2, personId: sam.id },
        { rowNumber: 3, personId: sam.id },
      ],
    );
    if (!applied.ok) throw new Error(applied.error.code);
    expect(db.state.entries.filter((e) => e.personId === sam.id)).toHaveLength(2);
  });

  it('S-295: a group of one name with no answer is refused, naming its first row', async () => {
    const { db, deps } = world({ imports: [twice] });
    const refused = await choose(deps, [], [], []);
    expect(refused.ok ? 'ok' : refused.error).toEqual({
      code: 'same-name-unconfirmed',
      rowNumber: 2,
    });
    expect(db.state.people).toEqual([zoe]);
    expect(db.state.entries).toEqual([]);
  });

  it('S-295: "one person" makes one person on both teams', async () => {
    const { db, deps } = world({ imports: [twice] });
    const applied = await choose(deps, [], []);
    if (!applied.ok) throw new Error(applied.error.code);
    expect(db.state.people.map((p) => p.firstName)).toEqual(['Zoe', 'Sam', 'Kim']);
    const samId = db.state.people[1]?.id;
    expect(db.state.entries.map((e) => e.personId)).toEqual([samId, samId]);
  });

  it('S-295: "different people" makes one person per row, each with its own choice', async () => {
    const { db, deps } = world({ imports: [twice] });
    const applied = await choose(deps, [], [], [{ rowNumber: 2, onePerson: false }]);
    if (!applied.ok) throw new Error(applied.error.code);
    expect(db.state.people.map((p) => p.firstName)).toEqual(['Zoe', 'Sam', 'sam', 'Kim']);
    const [, first, second] = db.state.people;
    expect(db.state.entries.map((e) => e.personId)).toEqual([first?.id, second?.id]);

    const withSam = world({ imports: [twice], people: [zoe, sam] });
    const split = await choose(
      withSam.deps,
      [2, 3],
      [
        { rowNumber: 2, personId: sam.id },
        { rowNumber: 3, personId: 'new' },
      ],
      [{ rowNumber: 2, onePerson: false }],
    );
    if (!split.ok) throw new Error(split.error.code);
    expect(withSam.db.state.entries.filter((e) => e.personId === sam.id)).toHaveLength(1);
    expect(withSam.db.state.people.map((p) => p.firstName)).toEqual(['Zoe', 'Sam', 'sam', 'Kim']);
  });
});

describe('step 2.321: an association loads its schools into districts from one file', () => {
  const districts = ['North', 'South', 'East', 'West'];
  /** 28 made-up schools, seven to a district: one row a team, no people. */
  const schoolsCsv = [
    'Team,District',
    ...Array.from({ length: 28 }, (_, i) => `School ${i + 1},${districts[i % 4] ?? ''}`),
  ].join('\n');
  const importOf = (n: number, text: string, teams: State['teams']): ImportRecord => {
    const read = readPeopleSheet(text, { teams, venues: [] });
    return {
      ...ready,
      id: importUuid(n),
      report: peopleReportDocumentOf(read),
      fileName: 'schools.csv',
    };
  };
  const applyOne = (deps: ReturnType<typeof world>['deps'], n: number) =>
    applyPeopleImport(
      owner,
      {
        importId: importUuid(n),
        version: 1,
        shownDuplicates: [],
        duplicates: [],
        agesConfirmed: true,
      },
      deps,
    );

  it('creates the 4 districts, puts each school in its own, and a second import creates nothing', async () => {
    const { db, deps } = world({ imports: [importOf(1, schoolsCsv, [])] });
    const seen = await getPeopleImport(owner, { importId: importUuid(1) }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.divisions.divisionsToCreate).toEqual(districts);
    expect(seen.value.teamsToCreate).toHaveLength(28);
    expect(seen.value.divisions.placements[4]).toMatchObject({
      teamName: 'School 5',
      divisionName: 'North',
      change: 'new-team',
    });
    const applied = await applyOne(deps, 1);
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value).toMatchObject({ teamsAdded: 28, divisionsAdded: 4, teamsMoved: 0 });
    const state = db.state;
    expect(state.divisions.map((d) => d.name)).toEqual(districts);
    const divisionOf = (team: string) =>
      state.divisions.find((d) => d.id === state.teams.find((t) => t.name === team)?.divisionId)
        ?.name;
    expect(divisionOf('School 1')).toBe('North');
    expect(divisionOf('School 28')).toBe('West');
    expect(
      districts.map((d) => state.teams.filter((t) => divisionOf(t.name) === d).length),
    ).toEqual([7, 7, 7, 7]);

    // The same file again: everything is there, so nothing is made or moved.
    const again = importOf(2, schoolsCsv, state.teams);
    db.state.imports.push(again);
    const second = await getPeopleImport(owner, { importId: importUuid(2) }, deps);
    if (!second.ok) throw new Error(second.error.code);
    expect(second.value.divisions.divisionsToCreate).toEqual([]);
    expect(second.value.teamsToCreate).toEqual([]);
    expect(new Set(second.value.divisions.placements.map((p) => p.change))).toEqual(
      new Set(['stays']),
    );
    const secondApplied = await applyOne(deps, 2);
    if (!secondApplied.ok) throw new Error(secondApplied.error.code);
    expect(secondApplied.value).toMatchObject({ teamsAdded: 0, divisionsAdded: 0, teamsMoved: 0 });
    expect(db.state.divisions.filter((d) => !d.binned)).toHaveLength(4);
    expect(db.state.teams).toHaveLength(28);

    // Undo of the first: the 4 districts go to the bin and the 28 schools are removed.
    const undone = await undoPeopleImport(owner, { importId: importUuid(1), version: 2 }, deps);
    if (!undone.ok) throw new Error(undone.error.code);
    expect(undone.value).toMatchObject({ teamsRemoved: 28, divisionsRemoved: 4 });
    expect(db.state.teams).toEqual([]);
    expect(db.state.divisions.every((d) => d.binned)).toBe(true);
  });

  const north = {
    id: '01900000-0000-7000-8000-0000000e0001',
    name: 'North',
    binned: false,
    version: 1,
  };
  const hawks = (games: number) => ({
    id: '01900000-0000-7000-8000-0000000e0011',
    name: 'Hawks',
    divisionId: north.id,
    version: 3,
    games,
  });

  it('moves a team with no games, and undo puts it back', async () => {
    const team = hawks(0);
    const { db, deps } = world({
      divisions: [north],
      teams: [team],
      imports: [importOf(1, 'Team,Division\nHawks,South', [team])],
    });
    const seen = await getPeopleImport(owner, { importId: importUuid(1) }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.divisions.placements).toMatchObject([
      { teamName: 'Hawks', divisionName: 'South', change: 'moved', from: 'North' },
    ]);
    const applied = await applyOne(deps, 1);
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value).toMatchObject({ divisionsAdded: 1, teamsMoved: 1, refused: [] });
    const south = db.state.divisions.find((d) => d.name === 'South');
    expect(db.state.teams[0]?.divisionId).toBe(south?.id);
    const undone = await undoPeopleImport(owner, { importId: importUuid(1), version: 2 }, deps);
    if (!undone.ok) throw new Error(undone.error.code);
    expect(undone.value).toMatchObject({ divisionsRemoved: 1, teamsPutBack: 1 });
    expect(db.state.teams[0]?.divisionId).toBe(north.id);
    expect(db.state.divisions.find((d) => d.name === 'South')?.binned).toBe(true);
  });

  it('does not move a team that has games: its row is refused with the reason', async () => {
    const team = hawks(2);
    const { db, deps } = world({
      divisions: [north],
      teams: [team],
      imports: [importOf(1, 'Team,Division\nHawks,South', [team])],
    });
    const seen = await getPeopleImport(owner, { importId: importUuid(1) }, deps);
    if (!seen.ok) throw new Error(seen.error.code);
    expect(seen.value.divisions.refused).toEqual([
      {
        rowNumber: 2,
        teamName: 'Hawks',
        divisionName: 'South',
        from: 'North',
        code: 'team-has-games',
      },
    ]);
    const applied = await applyOne(deps, 1);
    if (!applied.ok) throw new Error(applied.error.code);
    expect(applied.value.refused).toEqual([{ rowNumber: 2, code: 'team-has-games' }]);
    expect(applied.value.teamsMoved).toBe(0);
    expect(db.state.teams[0]?.divisionId).toBe(north.id);
  });

  it('undoes nothing once a moved team has been saved since', async () => {
    const team = hawks(0);
    const { db, deps } = world({
      divisions: [north],
      teams: [team],
      imports: [importOf(1, 'Team,Division\nHawks,South', [team])],
    });
    const applied = await applyOne(deps, 1);
    if (!applied.ok) throw new Error(applied.error.code);
    const saved = db.state.teams[0];
    if (saved !== undefined) saved.version = (saved.version ?? 1) + 1;
    const undone = await undoPeopleImport(owner, { importId: importUuid(1), version: 2 }, deps);
    expect(undone.ok ? 'ok' : undone.error.code).toBe('people-changed');
    expect(db.state.divisions.find((d) => d.name === 'South')?.binned).toBe(false);
  });
});
