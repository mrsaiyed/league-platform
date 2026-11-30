// Puts a person on a team's roster (P7 §2) with a jersey number (or none yet) and a
// role: player, captain or coach. The role is a label; giving a coach a sign-in role
// is a separate invitation. The person must be in the league's list, not in the bin
// and not merged into another record, and the team must not be in the bin. They go
// to the end of the roster. A person is on a team once at a time (after leaving they
// may join again), and where the season asks for unique numbers the database refuses
// a number someone on the team wears (0008).
//
// `addHistoryToRoster` is the same addition for the transfers of history only (the
// tracker transfer, a source transfer, T-744): a roster as it was is brought in whole, so
// neither the largest size nor the lock date applies (as for a walk-up, S-41). It is a
// command of its own, not a flag in the request: no website file names it
// (fixed-id-internal.test.ts), so no person's form reaches it.
import { z } from 'zod';
import type { CommandContext } from '../../../command/index.ts';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeRosters, teamScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { jerseyNumber, rosterDate, rosterRole } from '../roster-fields.ts';
import { teamInArchivedSeason } from '../archived-season.ts';
import { rosterRuleRefusal } from '../roster-rules.ts';

export type AddToRosterError = {
  readonly code:
    | 'team-not-found'
    | 'person-not-found'
    | 'already-on-team'
    | 'jersey-taken'
    /** From the season's lock date on, only the owner and admins change rosters (S-41). */
    | 'roster-locked'
    /** The roster is at the season's largest size (S-41). */
    | 'roster-full';
};

const addition = z.object({
  teamId: z.uuid(),
  personId: z.uuid(),
  jerseyNumber: jerseyNumber.optional(),
  role: rosterRole.default('player'),
  joinedOn: rosterDate.optional(),
  /**
   * Internal (T-608): the id the new row is to have, for the source transfer only, which
   * finds it again by this id. No website form sends it: the server actions build their
   * input from named fields (fixed-id-internal.test.ts).
   */
  fixedId: z.uuid().optional(),
});

/**
 * The transfers' addition (T-744): a person the old site registered on no team who played
 * for this one comes over as a walk-up of the game they first played in (S-217, step 2.259).
 */
const historyAddition = addition.extend({ addedAtGameId: z.uuid().optional() });

async function placeOnRoster(
  context: CommandContext,
  input: z.infer<typeof historyAddition>,
  tx: TeamsTx,
  rules: 'apply' | 'history',
): Promise<Result<{ rosterEntryId: string }, AddToRosterError>> {
  const team = await tx.teams.find(input.teamId);
  if (team === undefined || team.binned) return fail({ code: 'team-not-found' });
  // A person in the bin, or merged away, is as good as not there: a roster never
  // holds someone who is not in the league's list.
  const person = await tx.teams.findPerson(input.personId);
  if (person === undefined || person.binned) return fail({ code: 'person-not-found' });
  if (rules === 'apply') {
    const refused = await rosterRuleRefusal(context, tx, team.seasonId, {
      teamId: team.id,
      grows: input.role !== 'coach',
    });
    if (refused !== undefined) return fail(refused);
  }
  // T-780: the person's row, shared, after the rules (which may hold the league's row
  // first): a remove of the person waits for this save, or this save reads its bin.
  if (!(await tx.teams.lockPersonShared(person.id))) return fail({ code: 'person-not-found' });
  const added = await tx.teams.addRosterEntry({
    teamId: team.id,
    personId: person.id,
    jerseyNumber: input.jerseyNumber ?? null,
    role: input.role,
    joinedOn: input.joinedOn ?? null,
    ...(input.fixedId === undefined ? {} : { fixedId: input.fixedId }),
    ...(input.addedAtGameId === undefined ? {} : { addedAtGameId: input.addedAtGameId }),
  });
  if (added === 'already-on-team') return fail({ code: 'already-on-team' });
  if (added === 'jersey-taken') return fail({ code: 'jersey-taken' });
  await recordActivity(tx, context, {
    action: 'teams.add_to_roster',
    target: { type: 'team', id: team.id },
    details: { personId: person.id, role: input.role },
  });
  return ok({ rosterEntryId: added });
}

export const addToRoster = defineCommand({
  name: 'teams.add_to_roster',
  permission: 'rosters.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: addition,
  allowed: async (context, input, tx: TeamsTx) =>
    mayChangeRosters(context, tx, await teamScope(tx, input.teamId)),
  run: ({ context, input, tx }) => placeOnRoster(context, input, tx, 'apply'),
});

/** For the transfers of history only (T-744): neither the largest size nor the lock applies. */
export const addHistoryToRoster = defineCommand({
  name: 'teams.add_history_to_roster',
  permission: 'rosters.manage',
  refusedInArchivedSeason: teamInArchivedSeason,
  input: historyAddition,
  allowed: async (context, input, tx: TeamsTx) =>
    mayChangeRosters(context, tx, await teamScope(tx, input.teamId)),
  run: ({ context, input, tx }) => placeOnRoster(context, input, tx, 'history'),
});
