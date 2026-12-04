// The starting Home and Awards pages a transfer leaves in the league's draft (step 2.309,
// P9 §1.3 step 3, C-7, S-311): the old site's order, as `docs/design/faraj-ready.md` §2
// lists its parts, drawn from blocks every league has. Home: the banner (with the old
// site's badge and second line when the export gives them), the number tiles, the latest
// results, the standings compact, the latest week's awards, the season's awards; the
// platform's other home blocks follow, hidden, for the owner to show in Edit site. Awards:
// every week's awards, then the season's. Nothing here is one league's: what is the old
// site's comes from the export's text (planSiteTexts' `banner`). The champion card (after the
// number tiles on Home; Awards has none, the season's awards draw it, 2.315) and the bracket (after the standings; it draws nothing
// without one) joined in 2.313, and the trophy (last of the shown blocks, where the old site had it;
// its 3D style is 2.310) in its fix round; since 2.316 the trophy hangs as banners and the
// banner names the reigning champions. Since 2.316 fix 1 the starting Home has no champion card:
// the old home names the champion in the banner's plate and the season's awards, not twice (the
// owner can still add the card). Pure.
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
  // The old site's saying (its Arabic line) is the banner's text, its English the line under
  // it; with no English, the season tag stays the line (S-322).
  const saying = banner.find((b) => b.field === 'saying')?.value;
  const line =
    banner.find((b) => b.field === 'sayingEnglish')?.value ??
    banner.find((b) => b.field === 'line')?.value;
  return {
    home: {
      sections: [
        {
          id: 'banner',
          type: 'banner',
          options: {
            ...(badge === undefined ? {} : { badge }),
            ...(saying === undefined ? {} : { text: saying }),
            ...(line === undefined ? {} : { line }),
            champion: true,
          },
        },
        { id: 'numbers', type: 'headline-numbers', options: {} },
        { id: 'results', type: 'recent-results', options: {} },
        { id: 'standings', type: 'standings', options: { layout: 'compact' } },
        { id: 'bracket', type: 'bracket', options: {} },
        { id: 'week-awards', type: 'awards', options: { cadence: 'round', latest: true } },
        { id: 'season-awards', type: 'awards', options: { cadence: 'season' } },
        { id: 'trophy', type: 'trophy', options: { style: 'banner-wall' } },
        { id: 'upcoming', type: 'upcoming', options: {}, hidden: true },
        { id: 'leaders', type: 'leaders', options: {}, hidden: true },
        { id: 'sponsors', type: 'sponsors', options: {} },
        { id: 'call', type: 'call-band', options: {}, hidden: true },
      ],
    },
    awards: {
      sections: [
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

/** What became of publishing the starting pages (T-956). */
export type StartingPagesPublish =
  | 'published'
  | 'already-published'
  | 'not-yours-to-publish'
  | 'no-site'
  | 'refused';

/**
 * Whether the transfer publishes the starting pages it placed (T-956, revising T-950): only
 * while no person has shaped the site's pages. The draft must hold nothing but the starting
 * pages, each exactly as the transfer starts them (no page edited, no other page saved); and
 * the latest release must hold no pages, or only those same pages (then it is already
 * published). A release with any other pages was published by a person: never published
 * over. Both documents as the database holds them (unchecked).
 */
export function publishStartingPagesOf(
  draft: unknown,
  released: unknown,
  starting: Readonly<Record<StartingPageKey, PageDocument>>,
): 'publish' | 'already-published' | 'not-yours-to-publish' {
  const drafted = parsePagesDocumentOf(draft);
  if (drafted === undefined || !onlyStarting(drafted, starting)) return 'not-yours-to-publish';
  if (released === undefined || released === null) return 'publish';
  const published = parsePagesDocumentOf(released);
  if (published === undefined) return 'not-yours-to-publish';
  if (Object.keys(published.pages ?? {}).length === 0) return 'publish';
  return onlyStarting(published, starting) ? 'already-published' : 'not-yours-to-publish';
}

/** Whether a document holds the starting pages and nothing else, each exactly as started. */
function onlyStarting(
  document: PagesDocument,
  starting: Readonly<Record<StartingPageKey, PageDocument>>,
): boolean {
  const pages = document.pages ?? {};
  const keys = Object.keys(pages);
  return (
    keys.length === startingPageKeys.length &&
    startingPageKeys.every((page) => samePage(pages[page], starting[page]))
  );
}

// A new league's starting pages from its kind's preset (step 2.311, S-228, S-314, T-955).
// The recreational set is the transfer's pages above with no old site's text; the
// association set puts the schedule and the district standings first (P9 §2: games to
// come, then the standings by district, then the latest results), the platform's other
// home blocks hidden for the owner to show. The schools grid (step 2.319) follows the standings.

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
            { id: 'standings', type: 'standings', options: { layout: 'compact' } },
            { id: 'schools', type: 'schools', options: {} },
            { id: 'bracket', type: 'bracket', options: {} },
            { id: 'results', type: 'recent-results', options: {} },
            { id: 'numbers', type: 'headline-numbers', options: {}, hidden: true },
            { id: 'leaders', type: 'leaders', options: {}, hidden: true },
            { id: 'awards', type: 'awards', options: {}, hidden: true },
            { id: 'sponsors', type: 'sponsors', options: {} },
            { id: 'call', type: 'call-band', options: {}, hidden: true },
          ],
        },
      };
  }
}

/** JSON with every object's keys in order: the database's jsonb keeps its own key order. */
export function keyedJson(value: unknown): string {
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
