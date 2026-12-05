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
      /**
       * True when the draft differs from what visitors see: its pages, its design or its
       * starting design (the "unpublished changes" badge, P5 §5 item 7, step 2.324).
       */
      readonly unpublished: boolean;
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
    const published = publishedDesignOf(latest);
    const drafted = draftDesignOf(await tx.leagues.siteDesignDraft()) ?? published;
    const pages: PagesDocument = parsed.ok ? parsed.pages : { version: 1 };
    const live = parsePagesDocument(await tx.leagues.latestSitePages());
    // Both sides checked the same way, so a document is compared as it would be drawn.
    const unpublished =
      sameShape(pages, live.ok ? live.pages : { version: 1 }) === false ||
      sameShape(drafted.design, published.design) === false ||
      drafted.startingDesign !== published.startingDesign;
    return ok({
      kind: 'draft',
      pages,
      refused: !parsed.ok,
      sinceRelease: latest.number,
      draftVersion: stored.version,
      design: drafted.design,
      startingDesign: drafted.startingDesign,
      unpublished,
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

/** Whether two plain documents hold the same values, whatever order their keys were written in. */
function sameShape(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b)) {
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, at) => sameShape(item, b[at]))
    );
  }
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    const left = Object.entries(a).filter(([, value]) => value !== undefined);
    const right = new Map(Object.entries(b).filter(([, value]) => value !== undefined));
    return (
      left.length === right.size && left.every(([key, value]) => sameShape(value, right.get(key)))
    );
  }
  return a === b;
}
