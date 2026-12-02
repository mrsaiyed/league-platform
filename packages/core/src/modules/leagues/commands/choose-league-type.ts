// The set-up's "What kind of league is it?" saved as ONE command (step 2.269, fix 1, S-227,
// T-859): the kind, its word for a group of teams, the current season (made first when the
// league has none) and the preset's game rules are saved in one transaction, together or
// not at all. It names the league version and the current season (and its version) the
// screen read, so a change made meanwhile by someone else refuses it with
// `changed-since-read` (T-46) and the screen shows what would change now. A season made
// earlier under the same name, by a try that did not finish, is reused, never refused as
// taken. The rules are saved as the season's own "Game rules" save saves them: decided
// games that would move ask first (S-1), and an archived season refuses it (O-12).
import {
  leagueTypePreset,
  leagueTypes,
  sameWording,
  sportKeys,
  sportNameMax,
  sportOf,
  withSportRules,
} from '@srleagues/contracts';
import type { SeasonRules } from '@srleagues/contracts';
import { z } from 'zod';
import { leagueScope, recordActivity } from '../../access/index.ts';
import {
  previewRulesChange,
  rebuildSeason,
  type StandingsTx,
  type TeamMove,
} from '../../standings/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { seasonIsArchived } from '../archived-season.ts';
import { leagueWordingChanged } from '../events.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';
import { seasonMadeOrReused } from '../season-made-or-reused.ts';
import { wordingAfterType } from '../league-type-changes.ts';
import { readSeasonRules } from './season-view.ts';

export type ChooseLeagueTypeError =
  | { readonly code: 'changed-since-read' | 'season-slug-taken' | 'unique-jerseys-clash' }
  | { readonly code: 'confirmation-needed'; readonly moves: readonly TeamMove[] };

const version = z.number().int().positive();

const changedParts = (before: SeasonRules, after: SeasonRules): string[] =>
  (Object.keys(after) as (keyof SeasonRules)[]).filter(
    (part) => JSON.stringify(before[part]) !== JSON.stringify(after[part]),
  );

export const chooseLeagueType = defineCommand({
  name: 'leagues.choose_type',
  permission: 'league.settings',
  refusedInArchivedSeason: (input: { readonly seasonId: string | null }, tx: LeaguesTx) =>
    input.seasonId === null
      ? Promise.resolve(false)
      : seasonIsArchived({ seasonId: input.seasonId }, tx),
  input: z.object({
    type: z.enum(leagueTypes),
    /** The league version the screen read. */
    leagueVersion: version,
    /** The current season the screen read, and its version; null when there was none. */
    seasonId: z.uuid().nullable(),
    seasonVersion: version.nullable(),
    /** The season to make when the league has none (or the one made earlier by this name). */
    newSeason: z.object({
      name: z.string().trim().min(1).max(120),
      slug: z
        .string()
        .max(60)
        .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
    }),
    /** The admin has seen what the change moves and agrees (S-1). */
    confirmed: z.boolean().default(false),
    /**
     * The league's sport (step 2.290, S-285); left out, the sport it has is kept. A sport
     * without a tracker starts the season final score only, with its row's draws and points.
     */
    sport: z
      .object({
        key: z.enum(sportKeys),
        /** "Another sport": the name the owner typed; null for a sport of the list. */
        name: z.string().trim().min(1).max(sportNameMax).nullable(),
      })
      .refine((sport) => (sport.name !== null) === (sportOf(sport.key)?.typedName === true))
      .optional(),
  }),
  allowed: async (context, _input, tx: LeaguesTx & StandingsTx) =>
    (await mayEditLeague(context, tx)) &&
    (await mayEditLeague(context, tx, 'season.settings', leagueScope)),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<{ seasonId: string }, ChooseLeagueTypeError>> => {
    await tx.leagues.lockLeague();
    const league = await tx.leagues.currentLeague();
    const words = await tx.leagues.leagueWording();
    const program = await tx.leagues.findProgram(undefined);
    // The policy just read the league in this same transaction.
    if (league === undefined || words === undefined || program === undefined) {
      throw new Error('leagues.choose_type: the league is gone.');
    }
    if (league.version !== input.leagueVersion) return fail({ code: 'changed-since-read' });
    const current = (await tx.leagues.currentSeasonOf(program.id)) ?? null;
    if (current !== input.seasonId) return fail({ code: 'changed-since-read' });
    const preset = leagueTypePreset(input.type);
    if (input.sport !== undefined) await tx.leagues.setProgramSport(program.id, input.sport);
    const sportKey = input.sport?.key ?? (await tx.leagues.programSport(program.id))?.key ?? '';
    const startingRules = withSportRules(preset.seasonRules, sportOf(sportKey));

    // The kind and its word, as "Kind of league" saves them; before set-up a word the
    // admin typed is kept (fix 2, M2).
    const setupRow = await tx.leagues.leagueSetup();
    const setUp = setupRow !== undefined && setupRow.setUpAt !== null;
    const nextWords = wordingAfterType(words, input.type, setUp);
    const wordsChanged = !sameWording(words, nextWords);
    if (wordsChanged) {
      const saved = await tx.leagues.setWording(nextWords, league.version);
      if (saved === undefined) return fail({ code: 'changed-since-read' });
    }
    if ((await tx.leagues.changeSetup({ type: input.type })) === undefined) {
      throw new Error('leagues.choose_type: the league is gone.');
    }

    // The current season, made first (or the one an unfinished try made) when there is none.
    let seasonId: string;
    let seasonVersion: number;
    if (current === null) {
      const made = await seasonMadeOrReused(tx, context, program.id, input.newSeason);
      if (typeof made === 'string') return fail({ code: made });
      seasonId = made.seasonId;
      seasonVersion = made.version;
    } else {
      const season = await tx.leagues.findSeason(current);
      if (season === undefined || season.version !== input.seasonVersion) {
        return fail({ code: 'changed-since-read' });
      }
      seasonId = season.id;
      seasonVersion = season.version;
    }

    // The preset's game rules, as the season's "Game rules" save saves them.
    const season = await tx.leagues.findSeason(seasonId);
    if (season === undefined) throw new Error('leagues.choose_type: the season is gone.');
    const before = readSeasonRules(season.rules);
    const changed = changedParts(before.rules, startingRules);
    // The season's named list of statistics is never emptied: it changes only when the kind
    // names its own, and then it is one more value the screen lists (fix 3, H1). No kind
    // names one today; the season read does not carry its list, so a kind's list is saved.
    const statKeys = preset.statKeys;
    if (statKeys !== undefined) changed.push('statKeys');
    let moved = 0;
    if (!before.saved || changed.length > 0) {
      await tx.standings.lockSeason(seasonId);
      const preview = await previewRulesChange(tx, seasonId, startingRules);
      const moves = preview?.gamesDecided === true ? preview.moves : [];
      if (moves.length > 0 && !input.confirmed) return fail({ code: 'confirmation-needed', moves });
      moved = moves.length;
      const updated = await tx.leagues.updateSeason(
        seasonId,
        statKeys === undefined ? { rules: startingRules } : { rules: startingRules, statKeys },
        seasonVersion,
      );
      if (updated === 'unique-jerseys-clash') return fail({ code: 'unique-jerseys-clash' });
      if (updated === undefined) return fail({ code: 'changed-since-read' });
      await rebuildSeason(tx, seasonId);
    }
    await recordActivity(tx, context, {
      action: 'leagues.choose_type',
      target: { type: 'league', id: context.leagueId },
      details: {
        type: input.type,
        ...(input.sport === undefined ? {} : { sport: input.sport.key }),
        wordsChanged: String(wordsChanged),
        rulesChanged: before.saved ? changed.join(',') : 'all',
        ...(moved > 0 ? { confirmed: 'yes', teamsMoved: moved } : {}),
      },
    });
    if (wordsChanged) emit({ type: leagueWordingChanged, leagueId: context.leagueId });
    return ok({ seasonId });
  },
});
