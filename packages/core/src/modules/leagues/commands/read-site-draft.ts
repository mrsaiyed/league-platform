// What Edit site draws from (step 2.308): the league's draft pages and the number of its
// latest release, which "Publish" names (T-46), and the site's version, which a save and
// a publish name (T-949). A stored draft that does not pass its
// schema (written before a rule tightened) is shown as every page in its default and said
// so, never drawn as it is (T-91). Not a change: it writes nothing.
//
// Who: `site.edit` (P4 §4), league-wide.
import {
  designDocumentSchema,
  firstStartingDesign,
  parsePagesDocument,
  startingDesign as startingDesignOf,
  startingDesignKeys,
  type DesignDocument,
  type PagesDocument,
  type StartingDesignKey,
} from '@srleagues/contracts';
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayChangeLeagueSettings } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';
import { draftDesignOf } from './publish-site-pages.ts';

export type SiteDraftView =
  | { readonly kind: 'no-site' }
  | {
      readonly kind: 'draft';
      readonly pages: PagesDocument;
      /** True when the stored draft did not pass and the defaults stand in for it. */
      readonly refused: boolean;
      readonly sinceRelease: number;
      /** The site's version this draft was read at: a save or publish names it (T-949). */
      readonly draftVersion: number;
      /** The design the next Publish would publish, and the starting design it began from. */
      readonly design: DesignDocument;
      readonly startingDesign: StartingDesignKey;
    };

export const readSiteDraft = defineCommand({
  name: 'leagues.read_site_draft',
  permission: 'site.edit',
  input: z.object({}),
  allowed: (context, _input, tx: LeaguesTx) => mayChangeLeagueSettings(context, tx, 'site.edit'),
  run: async ({ tx }): Promise<Result<SiteDraftView, never>> => {
    const latest = await tx.leagues.latestSiteRelease();
    const stored = await tx.leagues.sitePagesDraft();
    if (latest === undefined || stored === undefined) return ok({ kind: 'no-site' });
    const parsed = parsePagesDocument(stored.pages);
    const drafted = draftDesignOf(await tx.leagues.siteDesignDraft()) ?? publishedDesignOf(latest);
    return ok({
      kind: 'draft',
      pages: parsed.ok ? parsed.pages : { version: 1 },
      refused: !parsed.ok,
      sinceRelease: latest.number,
      draftVersion: stored.version,
      design: drafted.design,
      startingDesign: drafted.startingDesign,
    });
  },
});

/**
 * The latest release's design when it passes its schema; else its starting design's values
 * (a release written before a rule tightened is never drawn as it is, T-91).
 */
function publishedDesignOf(latest: { readonly startingDesign: string; readonly design: unknown }): {
  readonly design: DesignDocument;
  readonly startingDesign: StartingDesignKey;
} {
  const key = z.enum(startingDesignKeys).safeParse(latest.startingDesign);
  const startingDesign = key.success ? key.data : firstStartingDesign;
  const design = designDocumentSchema.safeParse(latest.design);
  return {
    design: design.success ? design.data : startingDesignOf(startingDesign),
    startingDesign,
  };
}
