// An in-memory stand-in for our staff's league actions (step 2.136): one league with a
// short name, a state and a version, the other leagues' short names, our staff's ids and
// the security log. The runner works on a copy and keeps it only when the work does not
// throw, as a rolled-back transaction would.
import type { CommandContext, CommandDeps } from '../../command/index.ts';
import type { LeagueStatus } from './league-values.ts';
import type { StaffLeagueActivity, StaffLeagueTx, StaffSecurityEntry } from './ports.ts';

export const staffLeagueId = '01900000-0000-7000-8000-000000000201';
export const staffMemberId = '01900000-0000-7000-8000-0000000002b1';
export const leagueOwnerId = '01900000-0000-7000-8000-0000000002a1';

type State = {
  league: { slug: string; status: LeagueStatus; version: number; deleted: boolean };
  otherSlugs: string[];
  forwards: string[];
  log: (StaffSecurityEntry & { leagueId: string; accountId: string | null })[];
  /** Short names kept from this league (S-269). */
  withheld: string[];
  /** The league's own activity log (S-272). */
  activity: StaffLeagueActivity[];
  jobs: unknown[];
};

export function memoryStaffLeague(
  start: Partial<State['league']> = {},
  forwards: readonly string[] = [],
) {
  let state: State = {
    league: { slug: 'made-up-hoops', status: 'live', version: 4, deleted: false, ...start },
    otherSlugs: ['taken-name'],
    forwards: [...forwards],
    log: [],
    withheld: [],
    activity: [],
    jobs: [],
  };
  const staff = [staffMemberId];
  const deps: CommandDeps<StaffLeagueTx> = {
    transaction: async (context, work) => {
      const copy: State = structuredClone(state);
      const tx: StaffLeagueTx = {
        jobs: { enqueue: async (job) => void copy.jobs.push(job) },
        leagues: {
          isPlatformStaff: async () =>
            context.accountId !== null && staff.includes(context.accountId),
        },
        staffLeague: {
          lockedLeague: async () =>
            context.leagueId !== staffLeagueId || copy.league.deleted
              ? undefined
              : {
                  slug: copy.league.slug,
                  status: copy.league.status,
                  version: copy.league.version,
                  formerSlugs: [...copy.forwards],
                },
          setStatus: async (status, version) => {
            if (copy.league.version !== version) return undefined;
            copy.league.status = status;
            copy.league.version += 1;
            return copy.league.version;
          },
          takeBackShortName: async (slug, version) => {
            if (copy.league.version !== version) return undefined;
            if (copy.otherSlugs.includes(slug)) return 'taken';
            copy.league.slug = slug;
            copy.league.version += 1;
            return copy.league.version;
          },
          dropForward: async (slug) => {
            copy.forwards = copy.forwards.filter((name) => name !== slug);
          },
          withholdShortName: async (slug) => {
            if (!copy.withheld.includes(slug)) copy.withheld.push(slug);
          },
          recordLeagueActivity: async (entry) => void copy.activity.push(entry),
          recordSecurity: async (entry) => {
            copy.log.push({ ...entry, leagueId: context.leagueId, accountId: context.accountId });
            return `entry-${copy.log.length}`;
          },
        },
      };
      const result = await work(tx);
      state = copy;
      return result;
    },
    events: [],
    log: () => {},
    now: () => Date.UTC(2026, 11, 2),
  };
  const as = (accountId: string | null, leagueId = staffLeagueId): CommandContext => ({
    leagueId,
    accountId,
    requestId: 'staff-test',
  });
  return { deps, as, state: () => state };
}
