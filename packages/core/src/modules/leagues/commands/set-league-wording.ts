// League settings → Words (step 2.139, U-4, T5 §6): the owner or an admin puts the
// league's own word in place of ours for a division, a round, a team leader and a club,
// each in the singular and the plural ("Conference", "Week"). A box left empty is ours.
// Not in an archived or suspended league (U-9: read-only). The save names the version it
// started from (T-46). Kept in `leagues.wording`; pages ask the site package's `word()`.
import { sameWording, wordingInput, wordingOf, wordKeys } from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { leagueWordingChanged } from '../events.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type SetLeagueWordingError = { readonly code: 'changed-since-read' };

export const setLeagueWording = defineCommand({
  name: 'leagues.set_wording',
  permission: 'league.settings',
  input: z.object({ words: wordingInput, version: z.number().int().positive() }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx),
  run: async ({
    context,
    input,
    tx,
    emit,
  }): Promise<Result<{ readonly version: number }, SetLeagueWordingError>> => {
    await tx.leagues.lockLeague();
    const league = await tx.leagues.currentLeague();
    const before = await tx.leagues.leagueWording();
    // The policy just read the league in this same transaction.
    if (league === undefined || before === undefined) {
      throw new Error('leagues.set_wording: the league is gone.');
    }
    if (league.version !== input.version) return fail({ code: 'changed-since-read' });
    const next = wordingOf(input.words);
    if (sameWording(before, next)) return ok({ version: league.version });
    const version = await tx.leagues.setWording(next, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    // Which words changed, never what they are now (A-6).
    const changed = wordKeys.filter(
      (key) => before[key]?.one !== next[key]?.one || before[key]?.many !== next[key]?.many,
    );
    await recordActivity(tx, context, {
      action: 'leagues.set_wording',
      target: { type: 'league', id: context.leagueId },
      details: { changed: changed.join(',') },
    });
    emit({ type: leagueWordingChanged, leagueId: context.leagueId });
    return ok({ version });
  },
});
