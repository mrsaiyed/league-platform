// A new league's starting pages and design from its kind (step 2.311, S-228, S-314, T-955,
// T-959): reads the league's draft (readSiteDraft) and writes the kind's pages into it
// through the owner's own save (saveSitePages), the same path a transfer's starting pages
// take (step 2.309): the same schema, size cap and site version. Then the kind's starting
// design, by the same rule, through the owner's own design-draft save (saveSiteDesignDraft).
// Only the DRAFT: nothing is published; Edit site's Publish publishes both, and the owner
// changes them there and in the design settings. A league with no site yet, or a draft that
// does not parse, is left as it is.
import { leagueTypePreset, type LeagueType } from '@srleagues/contracts';
import type { CommandContext, CommandDeps } from '../../command/index.ts';
import {
  readSiteDraft,
  saveSiteDesignDraft,
  saveSitePages,
  type LeaguesTx,
} from '../leagues/index.ts';
import { placePresetDesign } from './starting-design.ts';
import { placePresetPages } from './starting-pages.ts';

/** What became of one part: written, nothing to change, no site, or the save's refusal. */
export type LeagueTypePartOutcome =
  | { readonly outcome: 'written' | 'already' | 'no-site' }
  | { readonly outcome: 'refused'; readonly code: string };

/** What became of the kind's pages (as before), and of its starting design. */
export type LeagueTypePagesOutcome = LeagueTypePartOutcome & {
  readonly design: LeagueTypePartOutcome;
};

export async function placeLeagueTypePages<Tx extends LeaguesTx>(
  context: CommandContext,
  type: LeagueType,
  deps: CommandDeps<Tx>,
): Promise<LeagueTypePagesOutcome> {
  const pages = await placePages(context, type, deps);
  return { ...pages, design: await placeDesign(context, type, deps) };
}

async function placePages<Tx extends LeaguesTx>(
  context: CommandContext,
  type: LeagueType,
  deps: CommandDeps<Tx>,
): Promise<LeagueTypePartOutcome> {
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

async function placeDesign<Tx extends LeaguesTx>(
  context: CommandContext,
  type: LeagueType,
  deps: CommandDeps<Tx>,
): Promise<LeagueTypePartOutcome> {
  // Read after the pages' save, which moved the site's version. readSiteDraft is the
  // permission's gate (`site.edit`); the design is then read as the database holds it.
  const read = await readSiteDraft(context, {}, deps);
  if (!read.ok) return { outcome: 'refused', code: read.error.code };
  if (read.value.kind === 'no-site') return { outcome: 'no-site' };
  const stored = await deps.transaction(context, (tx) => tx.leagues.siteDesignDraft());
  if (stored === undefined) return { outcome: 'no-site' };
  const next = placePresetDesign(stored, leagueTypePreset(type).startingDesign);
  if (next === undefined) return { outcome: 'already' };
  const saved = await saveSiteDesignDraft(
    context,
    { startingDesign: next.startingDesign, design: next.design, draftVersion: stored.version },
    deps,
  );
  return saved.ok ? { outcome: 'written' } : { outcome: 'refused', code: saved.error.code };
}
