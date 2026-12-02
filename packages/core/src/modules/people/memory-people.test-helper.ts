// The people module's storage on plain objects, for core's command tests. The same
// commands run against the real database in packages/database (stores and the
// two-league harness).
import {
  memoryDatabase,
  memoryTransaction,
  testDeps,
} from '../../command/testing/memory-transaction.ts';
import type { ActivityEntry, Grant } from '../access/index.ts';
import type { Audience } from '../leagues/index.ts';
import type { PeopleTx, PersonRecord, PersonSensitiveFields } from './ports.ts';
import { isMinorOn, tickedButGrownOn, walkUpOfUnknownAgeOn } from './rules/minor-by-age.ts';

/** A stored person: the record, and the sensitive fields kept beside it. */
export type StoredPerson = Omit<PersonRecord, 'sensitive'> & {
  sensitiveFields: PersonSensitiveFields;
  onRoster: boolean;
  /** Whether a roster place of theirs was added at a scorer's table (S-136); false if absent. */
  addedAtTable?: boolean;
};

const walkUpOf = (p: StoredPerson): boolean =>
  walkUpOfUnknownAgeOn(p.sensitiveFields, { addedAtTable: p.addedAtTable === true });

export type MemoryPeople = {
  status: string;
  /** Who plays in the league (R-25); youth unless a test says otherwise. */
  audience: Audience;
  /** The league's own stored setting values, by key (the name policy's, R-25). */
  settings: Record<string, unknown>;
  people: StoredPerson[];
  grants: Grant[];
  activity: ActivityEntry[];
  /** Every read made with `sensitive: true`, so a test can see what was asked for. */
  sensitiveReads: number;
  /** The league's today (yyyy-mm-dd), which a birth date is read against (R-28). */
  today: string;
};

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const ownerId = '01900000-0000-7000-8000-0000000000a1';
export const registrarId = '01900000-0000-7000-8000-0000000000a2';
export const scorekeeperId = '01900000-0000-7000-8000-0000000000a3';
export const personUuid = (n: number) =>
  `01900000-0000-7000-8000-0000000a${String(n).padStart(4, '0')}`;

export function person(n: number, fields: Partial<StoredPerson> = {}): StoredPerson {
  return {
    id: personUuid(n),
    firstName: `First${n}`,
    lastName: `Last${n}`,
    publicName: null,
    visibility: 'none',
    binned: false,
    version: 1,
    onRoster: false,
    sensitiveFields: { contactEmail: `p${n}@example.test`, birthDate: '2011-04-05', isMinor: true },
    ...fields,
  };
}

const grantOf = (id: string, accountId: string, role: Grant['role']): Grant => ({
  id: `01900000-0000-7000-8000-0000000000f${id}`,
  accountId,
  role,
  scope: { type: 'league' },
  grantedByAccountId: ownerId,
  revokedAt: null,
});

export const registrarGrant = grantOf('1', registrarId, 'registrar');
export const scorekeeperGrant = grantOf('2', scorekeeperId, 'scorekeeper');

export function memoryPeople(state: Partial<MemoryPeople> = {}) {
  const db = memoryDatabase<MemoryPeople>({
    status: 'draft',
    audience: 'youth',
    settings: {},
    people: [],
    grants: [],
    activity: [],
    sensitiveReads: 0,
    today: '2026-11-16',
    ...state,
  });
  const transaction = memoryTransaction(db, (s, jobs): PeopleTx => {
    const view = (p: StoredPerson, sensitive: boolean): PersonRecord => ({
      id: p.id,
      firstName: p.firstName,
      lastName: p.lastName,
      publicName: p.publicName,
      visibility: p.visibility,
      binned: p.binned,
      version: p.version,
      ...(sensitive
        ? { sensitive: { ...p.sensitiveFields, ...(walkUpOf(p) ? { walkUp: true as const } : {}) } }
        : {}),
    });
    return {
      jobs,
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
      people: {
        find: async (id, sensitive) => {
          if (sensitive) s.sensitiveReads += 1;
          const found = s.people.find((p) => p.id === id);
          return found === undefined ? undefined : view(found, sensitive);
        },
        list: async ({ search, limit, offset, sensitive, tickedButGrown, walkUps }) => {
          if (sensitive) s.sensitiveReads += 1;
          const needle = search?.toLowerCase();
          return s.people
            .filter((p) => !p.binned)
            .filter((p) => tickedButGrown !== true || tickedButGrownOn(p.sensitiveFields, s.today))
            .filter((p) => walkUps !== true || walkUpOf(p))
            .filter(
              (p) =>
                needle === undefined ||
                `${p.firstName} ${p.lastName} ${p.publicName ?? ''}`
                  .toLowerCase()
                  .replace(/[\u2018\u2019]/g, "'")
                  .includes(needle),
            )
            .sort(
              (a, b) =>
                a.lastName.toLowerCase().localeCompare(b.lastName.toLowerCase()) ||
                a.firstName.toLowerCase().localeCompare(b.firstName.toLowerCase()),
            )
            .slice(offset, offset + limit)
            .map((p) => view(p, sensitive));
        },
        create: async (p) => {
          const id = personUuid(s.people.length + 1);
          s.people.push({
            id,
            firstName: p.firstName,
            lastName: p.lastName,
            publicName: p.publicName,
            visibility: 'none',
            binned: false,
            version: 1,
            onRoster: false,
            sensitiveFields: {
              contactEmail: p.contactEmail,
              birthDate: p.birthDate,
              isMinor: p.isMinor,
            },
          });
          return id;
        },
        update: async (id, change, version) => {
          const at = s.people.findIndex((p) => p.id === id);
          const found = s.people[at];
          if (found === undefined || found.binned || found.version !== version) return undefined;
          const { contactEmail, birthDate, isMinor, ...own } = change;
          s.people[at] = {
            ...found,
            ...own,
            sensitiveFields: {
              contactEmail:
                contactEmail === undefined ? found.sensitiveFields.contactEmail : contactEmail,
              birthDate: birthDate === undefined ? found.sensitiveFields.birthDate : birthDate,
              isMinor: isMinor === undefined ? found.sensitiveFields.isMinor : isMinor,
            },
            version: found.version + 1,
          };
          return found.version + 1;
        },
        lockToBin: async () => undefined,
        setBinned: async (id, binned) => {
          const at = s.people.findIndex((p) => p.id === id);
          const found = s.people[at];
          if (found === undefined) return false;
          s.people[at] = { ...found, binned, version: found.version + 1 };
          return true;
        },
        isOnRoster: async (id) => s.people.find((p) => p.id === id)?.onRoster === true,
        leagueAudience: async () => s.audience,
        // R-28 on the league's today: as the database works it out in SQL. No one is added
        // at a scorer's table in this world (S-136).
        isMinor: async (id) => {
          const p = s.people.find((x) => x.id === id);
          return p === undefined
            ? true
            : isMinorOn(p.sensitiveFields, s.today, { addedAtTable: false });
        },
        leagueToday: async () => s.today,
        leagueSettingRows: async (key) =>
          Object.hasOwn(s.settings, key)
            ? [{ level: 'league', document: { version: 1, value: s.settings[key] }, version: 1 }]
            : [],
        // T-403: one stand-in transaction at a time here, so the lock holds nothing.
        lockLeague: async () => undefined,
        hasRecordedChild: async () =>
          s.people.some(
            (p) =>
              !p.binned && isMinorOn(p.sensitiveFields, s.today, { addedAtTable: false }) === true,
          ),
        clearLeagueSetting: async (key, version) => {
          if (!Object.hasOwn(s.settings, key) || version !== 1) return false;
          delete s.settings[key];
          return true;
        },
        restoreLeagueSetting: async (key, document) => {
          if (Object.hasOwn(s.settings, key)) return false;
          s.settings[key] = document.value;
          return true;
        },
      },
    };
  });
  const deps = testDeps(transaction);
  const as = (account: string | null, league = leagueId) => ({
    leagueId: league,
    accountId: account,
    requestId: 'request-1',
  });
  return { db, deps, as, transaction };
}
