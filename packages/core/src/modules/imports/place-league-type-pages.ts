// A new league's starting pages from its kind (step 2.311, S-228, S-314, T-955): reads the
// league's draft (readSiteDraft) and writes the kind's pages into it through the owner's
// own save (saveSitePages), the same path a transfer's starting pages take (step 2.309):
// the same schema, size cap and site version. Only the DRAFT: nothing is published, and the
// owner changes them in Edit site. A league with no site yet, or a draft that does not
// parse, is left as it is.
import { leagueTypePreset, type LeagueType } from '@srleagues/contracts';
import type { CommandContext, CommandDeps } from '../../command/index.ts';
import { readSiteDraft, saveSitePages, type LeaguesTx } from '../leagues/index.ts';
import { placePresetPages } from './starting-pages.ts';

/** What became of the kind's pages: written, nothing to change, no site, or the save's refusal. */
export type LeagueTypePagesOutcome =
  | { readonly outcome: 'written' | 'already' | 'no-site' }
  | { readonly outcome: 'refused'; readonly code: string };

export async function placeLeagueTypePages<Tx extends LeaguesTx>(
  context: CommandContext,
  type: LeagueType,
  deps: CommandDeps<Tx>,
): Promise<LeagueTypePagesOutcome> {
  const read = await readSiteDraft(context, {}, deps);
  if (!read.ok) return { outcome: 'refused', code: read.error.code };
  if (read.value.kind === 'no-site') return { outcome: 'no-site' };
  const draft = read.value.refused ? undefined : read.value.pages;
  const next = placePresetPages(draft, leagueTypePreset(type).startingPages);
  if (next === undefined) return { outcome: 'already' };
  const saved = await saveSitePages(
    context,
    { pages: next, draftVersion: read.value.draftVersion },
    deps,
  );
  return saved.ok ? { outcome: 'written' } : { outcome: 'refused', code: saved.error.code };
}
