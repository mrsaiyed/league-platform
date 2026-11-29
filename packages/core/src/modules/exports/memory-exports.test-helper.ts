// A league in memory for the export's two commands: an owner, an admin, a second admin
// and a scorekeeper, one export store, the jobs queued, the activity entries and a clock
// the test sets. Who may do what across every role, against the real database, is the
// role matrix's (packages/database/src/stores/role-matrix.test.ts).
import type { CommandDeps, Job } from '../../command/index.ts';
import { leagueScope, type ActivityEntry, type ActivityLog, type Grant } from '../access/index.ts';
import type { ExportCommandsTx, ExportStatus } from './ports.ts';

export const leagueId = '01900000-0000-7000-8000-000000000001';
export const people = {
  owner: '01900000-0000-7000-8000-00000000000a',
  admin: '01900000-0000-7000-8000-00000000000b',
  otherAdmin: '01900000-0000-7000-8000-00000000000c',
  scorekeeper: '01900000-0000-7000-8000-00000000000d',
  nobody: '01900000-0000-7000-8000-00000000000e',
} as const;

export const exportId = '01900000-0000-7000-8000-0000000000e1';
const hour = 3600_000;

type Stored = {
  id: string;
  accountId: string;
  requestKey: string;
  status: ExportStatus;
  expiresAt: Date | null;
};

const grant = (accountId: string, role: Grant['role']): Grant => ({
  id: `g-${accountId}`,
  accountId,
  role,
  scope: leagueScope,
  grantedByAccountId: people.owner,
  revokedAt: null,
});

export function memoryExportsLeague() {
  const grants = [
    grant(people.admin, 'admin'),
    grant(people.otherAdmin, 'admin'),
    grant(people.scorekeeper, 'scorekeeper'),
  ];
  const stored: Stored[] = [];
  const jobs: Job[] = [];
  const activity: ActivityEntry[] = [];
  let clock = Date.UTC(2026, 10, 29, 10, 0, 0);
  const log = { record: async (entry: ActivityEntry) => void activity.push(entry) };
  const recordOf = (e: (typeof stored)[number]) => ({
    id: e.id,
    accountId: e.accountId,
    status: e.status,
    fileName: e.status === 'ready' ? 'export-2026-11-29.zip' : null,
    failure: null,
    readyAt: e.status === 'ready' ? new Date(clock) : null,
    expiresAt: e.expiresAt,
    createdAt: new Date(clock),
    version: 1,
  });
  const tx: ExportCommandsTx = {
    jobs: { enqueue: async (job) => void jobs.push(job) },
    clock: { now: () => clock },
    access: {
      ownerAccountId: async () => people.owner,
      leagueStatus: async () => 'live',
      activeGrantsOf: async (accountId) => grants.filter((g) => g.accountId === accountId),
    },
    activity: log as unknown as ActivityLog,
    exports: {
      insert: async ({ accountId, requestKey }) => {
        const same = stored.find((e) => e.requestKey === requestKey);
        if (same !== undefined) return { id: same.id, version: 1, made: false };
        const id = stored.length === 0 ? exportId : `${exportId.slice(0, -1)}${stored.length}`;
        stored.push({ id, accountId, requestKey, status: 'preparing', expiresAt: null });
        return { id, version: 1, made: true };
      },
      find: async (id) => {
        const e = stored.find((s) => s.id === id);
        return e === undefined ? undefined : recordOf(e);
      },
      list: async () => [...stored].reverse().map(recordOf),
      listExpired: async () => [],
      lockForBuild: async () => {},
      findFile: async (id) => {
        const found = stored.find((e) => e.id === id && e.status === 'ready');
        if (found === undefined || found.expiresAt === null) return undefined;
        return {
          accountId: found.accountId,
          fileName: 'export-2026-11-29.zip',
          file: new Uint8Array([80, 75]),
          expiresAt: found.expiresAt,
        };
      },
      save: async () => undefined,
      teams: async () => [],
      people: async () => [],
      rosters: async () => [],
      games: async () => [],
      statistics: async () => [],
      standings: async () => [],
      settings: async () => [],
    },
  };
  const deps: CommandDeps<ExportCommandsTx> = {
    transaction: async (_context, work) => work(tx),
    events: [],
    log: () => {},
    now: () => 0,
  };
  const as = (accountId: string | null) => ({ leagueId, accountId, requestId: 'r-1' });
  /** Marks the export ready now, for the 24 hours (as the job does). */
  const markReady = (id: string) => {
    const found = stored.find((e) => e.id === id);
    if (found === undefined) throw new Error('no such export');
    found.status = 'ready';
    found.expiresAt = new Date(clock + 24 * hour);
  };
  const advanceHours = (hours: number) => {
    clock += hours * hour;
  };
  return { deps, as, stored, jobs, activity, markReady, advanceHours };
}
