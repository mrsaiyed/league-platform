// What a season's roster rules do (P7 §1, S-41, step 2.138): a roster cannot grow past
// the season's largest size; from the lock date on only the owner and admins (those who
// hold `season.settings`, at the season's program) change it; a roster under the
// smallest size is a warning, never a refusal. A player added at the scorer's table
// (S-6) goes in by another way (games' table players) and is refused by neither, so a
// game is never stopped by these rules; that player is marked for review there.
//
// Who counts towards the size: everyone still on the team (not left) as a player or a
// captain, walk-ups from the scorer's table among them; a coach is a label on the
// roster, not a player, and does not count (S-192).
import { upgradeSeasonRules } from '@srleagues/contracts';
import type { CommandContext } from '../../command/index.ts';
import { hasPermission } from '../access/index.ts';
import { seasonScope } from './policy.ts';
import type { RosterLine, TeamsTx } from './ports.ts';

export type RosterRules = {
  readonly minSize: number | null;
  readonly maxSize: number | null;
  /** The first day rosters are locked (yyyy-mm-dd), or null for no lock. */
  readonly locksOn: string | null;
};

const noRules: RosterRules = { minSize: null, maxSize: null, locksOn: null };

/**
 * The season's roster rules as stored. A document that cannot be read gives no limits
 * and no lock: a rule nobody can see is never enforced (the season's settings screen
 * says the rules cannot be read).
 */
export async function rosterRulesOf(tx: TeamsTx, seasonId: string): Promise<RosterRules> {
  const stored = await tx.teams.seasonRules(seasonId);
  if (stored === undefined || stored === null) return noRules;
  const upgraded = upgradeSeasonRules(stored);
  if (!upgraded.ok) return noRules;
  const { minSize, maxSize, locksOn } = upgraded.rules.rosters;
  return { minSize, maxSize, locksOn };
}

/** Whether a roster line counts towards the roster's size: on the team, and not a coach. */
export function countsTowardsSize(line: Pick<RosterLine, 'leftOn' | 'role'>): boolean {
  return line.leftOn === null && line.role !== 'coach';
}

/** How many on the roster count towards its size. */
export function rosterSize(roster: readonly Pick<RosterLine, 'leftOn' | 'role'>[]): number {
  return roster.filter(countsTowardsSize).length;
}

/** Under the smallest size: a warning only (S-41), never a refusal. */
export function belowSmallest(size: number, rules: RosterRules): boolean {
  return rules.minSize !== null && size < rules.minSize;
}

/** Whether rosters are locked on `today` (yyyy-mm-dd, the league's own time zone): from the day after the lock date (S-194). */
export function lockedOn(rules: RosterRules, today: string): boolean {
  return rules.locksOn !== null && today > rules.locksOn;
}

export type RosterRuleRefusal = { readonly code: 'roster-locked' | 'roster-full' };

/**
 * Whether the season's roster rules refuse this change to a team's roster. `grows`: the
 * change puts one more on the roster who counts towards its size. Takes the league row
 * (FOR NO KEY UPDATE, T-741) before counting, so two additions to a team one short of
 * full never both pass; the command takes no account row and no other lock before it.
 */
export async function rosterRuleRefusal(
  context: CommandContext,
  tx: TeamsTx,
  seasonId: string,
  change: { readonly teamId: string; readonly grows: boolean },
): Promise<RosterRuleRefusal | undefined> {
  const rules = await rosterRulesOf(tx, seasonId);
  if (rules.locksOn !== null && lockedOn(rules, await tx.teams.leagueToday())) {
    const mayAfterLock = await hasPermission(
      context,
      tx,
      'season.settings',
      await seasonScope(tx, seasonId),
    );
    if (!mayAfterLock) return { code: 'roster-locked' };
  }
  if (!change.grows || rules.maxSize === null) return undefined;
  await tx.teams.lockLeague();
  const size = rosterSize(await tx.teams.listRoster(change.teamId));
  return size >= rules.maxSize ? { code: 'roster-full' } : undefined;
}
