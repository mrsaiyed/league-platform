// Adds a team to a season (P7 §2, T3 §7): a name, a short name its address is built
// from (T-34), a color, a division of the same season, and who sees its players'
// numbers (S-22). The caller may state that last; when it does not, the team starts
// at the league's starting level (everyone unless the league set another). The team gets a
// lineage of its own, so later seasons can be tied to it, unless it is said to be the same
// team as one of an earlier season of the same program (`sameTeamAs`, step 2.79's source
// transfer, T-605): then it takes that team's lineage, as a team carried by "Start a new
// season" does (step 2.130), and that team's roster setting (S-259, T-892). A team added
// fresh starts with its roster shown unless the caller says staff only (S-259, fix 2 of
// step 2.219); a continued team kept to staff stays so whatever is said. Saying staff
// only takes what the roster switch takes: the league's admins, not an admin limited to
// one program (T-889). The short name and the name must each differ from every
// other team's in the season, not in the bin, and a season holds one team of a lineage
// (`same-team-in-season`).
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayChangeTeams, seasonScope } from '../policy.ts';
import type { TeamsTx } from '../ports.ts';
import { leagueStartingStatsLevel } from '../stats-level-settings.ts';
import {
  teamColor,
  teamName,
  teamRosterVisibility,
  teamSlug,
  teamStatsVisibility,
} from '../team-fields.ts';
import { seasonArchivedForTeams } from '../archived-season.ts';

export type CreateTeamError = {
  readonly code:
    | 'season-not-found'
    | 'division-not-found'
    | 'same-team-not-found'
    | 'same-team-in-season'
    | 'team-short-name-taken'
    | 'team-name-taken';
};

export const createTeam = defineCommand({
  name: 'teams.create_team',
  permission: 'teams.manage',
  refusedInArchivedSeason: seasonArchivedForTeams,
  input: z.object({
    seasonId: z.uuid(),
    name: teamName,
    shortName: teamSlug,
    color: teamColor.optional(),
    divisionId: z.uuid().optional(),
    statsVisibility: teamStatsVisibility.optional(),
    /** S-259: 'shown' (when left out) or 'staff'. */
    rosterVisibility: teamRosterVisibility.optional(),
    /** A team of another season of the same program whose lineage it continues. */
    sameTeamAs: z.uuid().optional(),
    /**
     * Internal (T-608): the id the new row is to have, for the source transfer only, which
     * finds it again by this id. No website form sends it: the server actions build their
     * input from named fields (fixed-id-internal.test.ts).
     */
    fixedId: z.uuid().optional(),
  }),
  allowed: async (context, input, tx: TeamsTx) =>
    (await mayChangeTeams(context, tx, await seasonScope(tx, input.seasonId))) &&
    // T-889: keeping a roster to its staff is the league's admins' to say.
    (input.rosterVisibility !== 'staff' || (await mayChangeTeams(context, tx, leagueScope))),
  run: async ({ context, input, tx }): Promise<Result<{ teamId: string }, CreateTeamError>> => {
    if ((await tx.teams.seasonProgramId(input.seasonId)) === undefined) {
      return fail({ code: 'season-not-found' });
    }
    if (input.divisionId !== undefined) {
      // T-780: held shared first, so a remove of the division waits or is waited for.
      await tx.teams.lockDivisionShared(input.divisionId);
      const division = await tx.teams.findDivision(input.divisionId);
      // A division in the bin or in another season is as good as not there.
      if (division === undefined || division.binned || division.seasonId !== input.seasonId) {
        return fail({ code: 'division-not-found' });
      }
    }
    let lineageId: string | undefined;
    let rosterVisibility: string | undefined = input.rosterVisibility;
    if (input.sameTeamAs !== undefined) {
      const earlier = await tx.teams.find(input.sameTeamAs);
      // In the bin, of this season or of another program: as good as not there.
      if (
        earlier === undefined ||
        earlier.binned ||
        earlier.seasonId === input.seasonId ||
        (await tx.teams.seasonProgramId(earlier.seasonId)) !==
          (await tx.teams.seasonProgramId(input.seasonId))
      ) {
        return fail({ code: 'same-team-not-found' });
      }
      lineageId = earlier.lineageId;
      // T-892: the team it continues takes its lineage's roster setting (S-259): "staff
      // only" when any team of the lineage, the bin included, says so, as a copied one does.
      if (input.rosterVisibility !== 'staff') {
        rosterVisibility =
          (await tx.teams.lineageRosterVisibility(earlier.id)) ?? earlier.rosterVisibility;
      }
    }
    const created = await tx.teams.create({
      ...(lineageId === undefined ? {} : { lineageId }),
      ...(rosterVisibility === undefined ? {} : { rosterVisibility }),
      seasonId: input.seasonId,
      divisionId: input.divisionId ?? null,
      slug: input.shortName,
      name: input.name,
      color: input.color ?? null,
      statsVisibility: input.statsVisibility ?? (await leagueStartingStatsLevel(tx)),
      ...(input.fixedId === undefined ? {} : { fixedId: input.fixedId }),
    });
    if (created === 'slug-taken') return fail({ code: 'team-short-name-taken' });
    if (created === 'name-taken') return fail({ code: 'team-name-taken' });
    // The season already holds a team of that lineage (teams_one_per_lineage, 0008).
    if (created === 'lineage-taken') return fail({ code: 'same-team-in-season' });
    // S-259 (fix 5 of step 2.219): one value for the whole lineage, so "staff only" said
    // for a continued team is saved on every team of it.
    if (lineageId !== undefined && rosterVisibility === 'staff') {
      await tx.teams.setLineageRosterVisibility(created, 'staff');
    }
    await recordActivity(tx, context, {
      action: 'teams.create_team',
      target: { type: 'team', id: created },
      details: { seasonId: input.seasonId },
    });
    return ok({ teamId: created });
  },
});
