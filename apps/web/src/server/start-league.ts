// "Start a league" on the account page (step 2.289, T-923, S-284): what the action does,
// apart from Next.js so it can be tested. The person is the session's (signed-in-leagues.ts),
// never one from the form; the form gives only the league's name, its short name and its time
// zone, so nobody can start a league into another person's name or reach a league that
// exists (a short name held is refused, as the staff tool refuses it). The new league's id
// is picked here first (record 008) as a time-ordered id (UUID version 7, as the database's
// own uuid_v7() makes them), which is how the day's count below knows when a league was made.
import { randomBytes } from 'node:crypto';
import {
  planStartedLeague,
  startLeague,
  type CommandDeps,
  type LeaguesTx,
  type OwnAccountStore,
  type StartLeagueProblem,
} from '@srleagues/core';

/** What the account page shows after a start, by a short code each. */
export type StartLeagueCode =
  | `${StartLeagueProblem['field']}-${StartLeagueProblem['problem']}`
  | 'time-zone'
  | 'taken'
  | 'too-many'
  | 'refused';

export type StartLeagueAnswer =
  | { readonly kind: 'started'; readonly slug: string }
  | { readonly kind: 'refused'; readonly codes: readonly StartLeagueCode[] };

export type StartLeagueDeps<Tx extends LeaguesTx = LeaguesTx> = {
  readonly commands: CommandDeps<Tx>;
  readonly ownAccount: Pick<OwnAccountStore, 'ownedLeagues'>;
  readonly perDay: number;
  readonly now: () => number;
  readonly newRequestId: () => string;
};

const day = 24 * 60 * 60 * 1000;

/** A UUID version 7 made at `at` (RFC 9562): its first 48 bits are the time in ms. */
export function timeOrderedId(at: number, random: Uint8Array = randomBytes(10)): string {
  const bytes = new Uint8Array(16);
  let time = Math.floor(at);
  for (let i = 5; i >= 0; i -= 1) {
    bytes[i] = time % 256;
    time = Math.floor(time / 256);
  }
  bytes[6] = 0x70 | ((random[0] ?? 0) & 0x0f);
  bytes[7] = random[1] ?? 0;
  bytes[8] = 0x80 | ((random[2] ?? 0) & 0x3f);
  for (let i = 9; i < 16; i += 1) bytes[i] = random[i - 6] ?? 0;
  const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** When a UUID version 7 was made, in ms; undefined for any other id. */
export function madeAtOf(id: string): number | undefined {
  const hex = id.replace(/-/g, '');
  if (!/^[0-9a-f]{12}7[0-9a-f]{19}$/i.test(hex)) return undefined;
  return Number.parseInt(hex.slice(0, 12), 16);
}

/**
 * Starts a league for `accountId`, the session's account. Every refusal makes nothing; the
 * day's limit counts the leagues the account owns, those deleted in their 30 days too, made in
 * the last 24 hours (a league deleted and started again still counts).
 */
export async function startLeagueFor<Tx extends LeaguesTx>(
  accountId: string,
  fields: { readonly name: string; readonly shortName: string; readonly timeZone: string },
  deps: StartLeagueDeps<Tx>,
): Promise<StartLeagueAnswer> {
  const planned = planStartedLeague(fields);
  const codes: StartLeagueCode[] = planned.ok
    ? []
    : planned.problems.map((p) => `${p.field}-${p.problem}` as const);
  if (fields.timeZone.trim() === '') codes.push('time-zone');
  if (!planned.ok || codes.length > 0) return { kind: 'refused', codes };
  const now = deps.now();
  const owned = await deps.ownAccount.ownedLeagues(accountId);
  const today = [...owned.running, ...owned.restorable].filter((league) => {
    const at = madeAtOf(league.leagueId);
    return at !== undefined && now - at < day;
  });
  if (today.length >= deps.perDay) return { kind: 'refused', codes: ['too-many'] };
  const started = await startLeague(
    { leagueId: timeOrderedId(now), accountId, requestId: deps.newRequestId() },
    {
      slug: planned.plan.slug,
      name: planned.plan.name,
      timeZone: fields.timeZone,
      sportKey: 'basketball',
    },
    deps.commands,
  );
  if (started.ok) return { kind: 'started', slug: started.value.slug };
  const code = started.error.code;
  if (code === 'short-name-taken') return { kind: 'refused', codes: ['taken'] };
  if (code === 'short-name-blocked') return { kind: 'refused', codes: ['shortName-blocked'] };
  if (code === 'invalid-input') return { kind: 'refused', codes: ['time-zone'] };
  return { kind: 'refused', codes: ['refused'] };
}
