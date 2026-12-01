// "What kind of league is it?" (step 2.269, S-227, S-228, S-234): applies a kind's preset to
// the league's own words, the one part of the preset kept at the league, and records the
// kind. The preset's game rules are saved by the season's own "Game rules" save
// (`leagues.set_season_rules`, with its confirmation when decided games would move, and its
// refusal in an archived season), and who plays by "Save who plays"
// (`leagues.set_audience`, with its confirmations): the set-up's screens call those with the
// preset's values, so applying a kind never does more than the admin can do by hand, and
// never changes who plays or names in this tap (S-234). Choosing a kind again later offers
// its preset again and changes nothing until the admin saves. Not in an archived or
// suspended league (U-9). The save names the league version it started from (T-46).
import {
  leagueTypePreset,
  leagueTypes,
  sameWording,
  type LeagueWording,
} from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueWordingChanged } from '../events.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type ApplyLeagueTypeError = { readonly code: 'changed-since-read' };

export type LeagueTypeApplied = {
  readonly version: number;
  /** The league's word for a group of teams changed. */
  readonly wordsChanged: boolean;
};

export const applyLeagueType = defineCommand({
  name: 'leagues.apply_type',
  permission: 'league.settings',
  input: z.object({ type: z.enum(leagueTypes), version: z.number().int().positive() }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<LeagueTypeApplied, ApplyLeagueTypeError>> => {
    await tx.leagues.lockLeague();
    const league = await tx.leagues.currentLeague();
    const before = await tx.leagues.leagueWording();
    // The policy just read the league in this same transaction.
    if (league === undefined || before === undefined) {
      throw new Error('leagues.apply_type: the league is gone.');
    }
    if (league.version !== input.version) return fail({ code: 'changed-since-read' });
    const word = leagueTypePreset(input.type).divisionWord;
    const { division: _ours, ...others } = before;
    const next: LeagueWording = word === null ? others : { ...others, division: word };
    const wordsChanged = !sameWording(before, next);
    let version = league.version;
    if (wordsChanged) {
      const saved = await tx.leagues.setWording(next, version);
      if (saved === undefined) return fail({ code: 'changed-since-read' });
      version = saved;
    }
    const recorded = await tx.leagues.changeSetup({ type: input.type });
    if (recorded === undefined) throw new Error('leagues.apply_type: the league is gone.');
    await recordActivity(tx, context, {
      action: 'leagues.apply_type',
      target: { type: 'league', id: context.leagueId },
      details: { type: input.type, wordsChanged: String(wordsChanged) },
    });
    if (wordsChanged) emit({ type: leagueWordingChanged, leagueId: context.leagueId });
    return ok({ version: recorded, wordsChanged });
  },
});
