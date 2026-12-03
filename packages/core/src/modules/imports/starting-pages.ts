// The starting Home and Awards pages a transfer leaves in the league's draft (step 2.309,
// P9 §1.3 step 3, C-7, S-311): the old site's order, as `docs/design/faraj-ready.md` §2
// lists its parts, drawn from blocks every league has. Home: the banner (with the old
// site's badge and second line when the export gives them), the number tiles, the latest
// results, the standings compact, the latest week's awards, the season's awards; the
// platform's other home blocks follow, hidden, for the owner to show in Edit site. Awards:
// every week's awards, then the season's. Nothing here is one league's: what is the old
// site's comes from the export's text (planSiteTexts' `banner`). The champion card (after the
// number tiles; first on Awards) and the bracket (after the standings; it draws nothing
// without one) joined in 2.313; the trophy joins with its 3D style (2.310). Pure.
import {
  pageKeys,
  parsePagesDocument,
  startingPageSets,
  type PageDocument,
  type PageKey,
  type PagesDocument,
  type StartingPageSet,
} from '@srleagues/contracts';
import type { PlannedBannerText } from './plan-site-texts.ts';

/** The pages the transfer starts, in the order the report names them. */
export const startingPageKeys = ['home', 'awards'] as const;
export type StartingPageKey = (typeof startingPageKeys)[number];

/** The starting pages, the banner filled from the old site's text it was given. */
export function startingPages(
  banner: readonly PlannedBannerText[],
): Readonly<Record<StartingPageKey, PageDocument>> {
  const badge = banner.find((b) => b.field === 'badge')?.value;
  const line = banner.find((b) => b.field === 'line')?.value;
  return {
    home: {
      sections: [
        {
          id: 'banner',
          type: 'banner',
          options: {
            ...(badge === undefined ? {} : { badge }),
            ...(line === undefined ? {} : { line }),
          },
        },
        { id: 'numbers', type: 'headline-numbers', options: {} },
        { id: 'champion', type: 'champion-card', options: {} },
        { id: 'results', type: 'recent-results', options: {} },
        { id: 'standings', type: 'standings', options: { layout: 'compact' } },
        { id: 'bracket', type: 'bracket', options: {} },
        { id: 'week-awards', type: 'awards', options: { cadence: 'round', latest: true } },
        { id: 'season-awards', type: 'awards', options: { cadence: 'season' } },
        { id: 'upcoming', type: 'upcoming', options: {}, hidden: true },
        { id: 'leaders', type: 'leaders', options: {}, hidden: true },
        { id: 'sponsors', type: 'sponsors', options: {}, hidden: true },
        { id: 'call', type: 'call-band', options: {}, hidden: true },
      ],
    },
    awards: {
      sections: [
        { id: 'champion', type: 'champion-card', options: {} },
        { id: 'week-awards', type: 'awards', options: { cadence: 'round' } },
        { id: 'season-awards', type: 'awards', options: { cadence: 'season' } },
      ],
    },
  };
}

/** A stored draft as the database holds it (unchecked), or undefined when it does not parse. */
export function parsePagesDocumentOf(stored: unknown): PagesDocument | undefined {
  const parsed = parsePagesDocument(stored);
  return parsed.ok ? parsed.pages : undefined;
}

/** What became of one starting page in the league's draft (T-950). */
export type StartingPageOutcome = {
  readonly page: StartingPageKey;
  /**
   * Written now (a dry run: would be); already the same; the owner's own page kept (the
   * draft already holds this page, edited or not); the league has no site to hold a draft;
   * refused by the platform's own save.
   */
  readonly outcome: 'written' | 'already' | 'kept-yours' | 'no-site' | 'refused';
  readonly code?: string;
};

/**
 * Which starting pages go into the draft (T-950): a page the draft does not hold yet is
 * written; a page it holds is the owner's and kept, unless it is already the same. The
 * draft as stored is unchecked: one that does not parse is never written over.
 */
export function placeStartingPages(
  draft: PagesDocument | undefined,
  starting: Readonly<Record<StartingPageKey, PageDocument>>,
): {
  readonly next: PagesDocument | undefined;
  readonly outcomes: readonly StartingPageOutcome[];
} {
  if (draft === undefined) {
    return {
      next: undefined,
      outcomes: startingPageKeys.map((page) => ({ page, outcome: 'kept-yours' as const })),
    };
  }
  const pages = { ...draft.pages };
  const outcomes: StartingPageOutcome[] = [];
  let changed = false;
  for (const page of startingPageKeys) {
    const there = draft.pages?.[page];
    if (there === undefined) {
      pages[page] = starting[page];
      changed = true;
      outcomes.push({ page, outcome: 'written' });
    } else if (samePage(there, starting[page])) {
      outcomes.push({ page, outcome: 'already' });
    } else outcomes.push({ page, outcome: 'kept-yours' });
  }
  return { next: changed ? { version: 1, pages } : undefined, outcomes };
}

// A new league's starting pages from its kind's preset (step 2.311, S-228, S-314, T-955).
// The recreational set is the transfer's pages above with no old site's text; the
// association set puts the schedule and the district standings first (P9 §2: games to
// come, then the standings by district, then the latest results), the platform's other
// home blocks hidden for the owner to show. A schools grid joins when its block exists.

/** The pages a set starts, in the order they are written. */
export function startingPagesOf(set: StartingPageSet): Partial<Record<PageKey, PageDocument>> {
  switch (set) {
    case 'recreational':
      return startingPages([]);
    case 'association':
      return {
        home: {
          sections: [
            { id: 'banner', type: 'banner', options: {} },
            { id: 'upcoming', type: 'upcoming', options: {} },
            { id: 'standings', type: 'standings', options: { layout: 'full' } },
            { id: 'bracket', type: 'bracket', options: {} },
            { id: 'results', type: 'recent-results', options: {} },
            { id: 'numbers', type: 'headline-numbers', options: {}, hidden: true },
            { id: 'leaders', type: 'leaders', options: {}, hidden: true },
            { id: 'awards', type: 'awards', options: {}, hidden: true },
            { id: 'sponsors', type: 'sponsors', options: {}, hidden: true },
            { id: 'call', type: 'call-band', options: {}, hidden: true },
          ],
        },
      };
  }
}

/** JSON with every object's keys in order: the database's jsonb keeps its own key order. */
function keyedJson(value: unknown): string {
  return JSON.stringify(value, (_key, v: unknown) =>
    v !== null && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  );
}

const samePage = (a: PageDocument | undefined, b: PageDocument | undefined): boolean =>
  keyedJson(a) === keyedJson(b);

/** Whether a page is still exactly one a set started (the owner has not changed it). */
const untouched = (page: PageKey, there: PageDocument): boolean =>
  startingPageSets.some((set) => samePage(startingPagesOf(set)[page], there));

/**
 * A new league's draft with its kind's starting pages (T-955), or undefined when nothing
 * changes. A page the draft does not hold is written; a page still exactly as a set started
 * it is replaced by this kind's (or returned to its default when this kind starts none), so
 * choosing another kind during set-up changes them; any other page is the owner's and kept.
 * A draft that did not parse (undefined) is never written over.
 */
export function placePresetPages(
  draft: PagesDocument | undefined,
  set: StartingPageSet | null,
): PagesDocument | undefined {
  if (draft === undefined) return undefined;
  const starting = set === null ? {} : startingPagesOf(set);
  const pages: { [P in PageKey]?: PageDocument } = { ...draft.pages };
  let changed = false;
  for (const page of pageKeys) {
    const there = pages[page];
    const wanted = starting[page];
    if (there !== undefined && !untouched(page, there)) continue;
    if (samePage(there, wanted)) continue;
    if (wanted === undefined) delete pages[page];
    else pages[page] = wanted;
    changed = true;
  }
  return changed ? { version: 1, pages } : undefined;
}
