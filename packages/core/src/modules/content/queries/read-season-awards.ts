// What Admin → Awards draws for one season (step 2.305): the awards given, and whom and when
// each may be given (its rounds, teams and rostered people). Staff who may see people
// (`people.read`) see names in full, as on the people screens. Anyone else who may edit (an
// editor) sees each winner as a visitor would, by the one name function under the league's
// rules, and no person to choose: only teams (fix round 1). A kept note is shown here, to
// those who may edit, only (T-921), and its words to one who may also see people: an editor
// is told a name is kept there, without it (step 2.329, S-363).
import { z } from 'zod';
import { hasPermission, leagueScope } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { readNamePolicy } from '../../people/index.ts';
import { mayEditContent } from '../policy.ts';
import type { AwardChoices, ContentTx, GivenAwardRecord } from '../ports.ts';
import { winnerOf } from '../public-awards.ts';

/** An award as this reader is given it: a kept note's words withheld from an editor (S-363). */
export type ShownGivenAward = GivenAwardRecord & { readonly noteWithheld?: true };

export type SeasonAwardsView = {
  readonly awards: readonly ShownGivenAward[];
  readonly choices: AwardChoices;
  /** Whether the reader may give, change and remove now (the league not read-only). */
  readonly mayEdit: boolean;
  /** Whether the reader may see people: names in full and people to choose (fix round 1). */
  readonly seesPeople: boolean;
};

export type ReadSeasonAwardsError = { readonly code: 'season-not-found' };

/** Each award's person as a visitor sees them: their public name, or null when not shown. */
async function publicNamesOf(
  leagueId: string,
  tx: ContentTx,
  seasonId: string,
): Promise<ReadonlyMap<string, string | null>> {
  const rows = await tx.content.seasonAwardRows(seasonId);
  // An unknown audience is read as youth: the careful reading (R-15).
  const audience = (await tx.content.leagueAudience()) ?? 'youth';
  const policy = await readNamePolicy({
    settingRows: (key) => tx.content.leagueSettingRows(key),
  });
  return new Map(
    rows.map((row) => {
      const winner = winnerOf(row, leagueId, audience, policy);
      return [row.awardId, row.person !== null && winner.kind === 'person' ? winner.text : null];
    }),
  );
}

export const readSeasonAwards = defineCommand({
  name: 'content.read_season_awards',
  permission: 'content.edit',
  input: z.object({ seasonId: z.uuid() }),
  // A read: it works in an archived or suspended league too (U-9), for whoever may edit.
  allowed: (context, _input, tx: ContentTx) =>
    hasPermission(context, tx, 'content.edit', leagueScope),
  run: async ({ context, input, tx }): Promise<Result<SeasonAwardsView, ReadSeasonAwardsError>> => {
    if (!(await tx.content.seasonThere(input.seasonId))) return fail({ code: 'season-not-found' });
    const awards = await tx.content.listGivenAwards(input.seasonId);
    const choices = await tx.content.awardChoices(input.seasonId);
    const mayEdit = await mayEditContent(context, tx);
    if (await hasPermission(context, tx, 'people.read', leagueScope)) {
      return ok({ awards, choices, mayEdit, seesPeople: true });
    }
    const names = await publicNamesOf(context.leagueId, tx, input.seasonId);
    return ok({
      awards: awards.map((award): ShownGivenAward => {
        const named =
          award.personId === null ? award : { ...award, personName: names.get(award.id) ?? null };
        return named.note === null ? named : { ...named, note: null, noteWithheld: true };
      }),
      choices: { ...choices, people: [] },
      mayEdit,
      seesPeople: false,
    });
  },
});
