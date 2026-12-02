// A league's pages as documents (T5 §2 and §3, T-91 to T-94, T-937, S-297, step 2.307): each
// page a stack of sections ("blocks" on screen), each with a type and a few options. The one
// written shape of it: the web app draws it (apps/web/src/features/site-blocks), and the
// database keeps it in a release's `pages` (0020) and a site's `pages_draft` (0059).
//
// A page with no document is drawn from its default document (`defaultPage`), which is equal
// to the page as it was before documents existed, so no league changes until its admin
// edits (T-937). An empty `{ "version": 1 }`, as every release written before this step
// holds, is therefore every page in its default.
//
// What is checked (T-91): the format version; known pages only; on each page, known block
// types only and only the types that page can draw; each block's options against its own
// strict schema (an unknown option is refused, not dropped); sizes: blocks per page, the
// length of every text, ids short and unique on their page. Options hold arrangement and
// wording, never league data (T-92): the standings block says "compact", the teams and
// records come from the database when the page is drawn.
import { z } from 'zod';

/** The most blocks one page holds (T-91). */
export const mostBlocksPerPage = 40;
/** The longest a short text of a block may be: a badge, a headline, a title. */
export const shortTextMost = 80;
/** The longest a line or a paragraph of a block may be. */
export const longTextMost = 2000;

/** Text an admin writes into a block: in any script, trimmed of nothing, never empty. */
const shortText = z.string().trim().min(1).max(shortTextMost);
const lineText = z.string().trim().min(1).max(300);
const longText = z.string().trim().min(1).max(longTextMost);

// One strict schema per block type (T-91): an option it does not know is refused.

/** The large banner: today's home banner by default; Faraj's badge and second line. */
export const bannerOptions = z.strictObject({
  /** A short badge over the title ("Season 7"). */
  badge: shortText.optional(),
  /** The season's name over the title, as today (on unless turned off). */
  seasonTag: z.boolean().optional(),
  /** The title; the league's name when not set. */
  headline: shortText.optional(),
  /** The text under the title; the league's description, or the standard line, when not set. */
  text: lineText.optional(),
  /** A second line in any script; right-to-left text stays right-to-left. */
  line: lineText.optional(),
  /** The buttons to the schedule, standings and awards (on unless turned off). */
  buttons: z.boolean().optional(),
});

/** The number tiles. */
export const headlineNumbersOptions = z.strictObject({});
/** The games to come and the games waiting for a score. */
export const upcomingOptions = z.strictObject({});
/** The latest results. */
export const recentResultsOptions = z.strictObject({
  /** How many results at most; as many as fit beside the standings when not set. */
  count: z.number().int().min(1).max(12).optional(),
});
/** The standings, compact (four columns) or full. */
export const standingsOptions = z.strictObject({
  layout: z.enum(['compact', 'full']).optional(),
});
/** The season's leaders. */
export const leadersOptions = z.strictObject({});
/** The season's sponsors. */
export const sponsorsOptions = z.strictObject({});
/** The band that invites a visitor to see the teams. */
export const callBandOptions = z.strictObject({});
/** A league's awards: every week's, the season's, or only the latest week's. */
export const awardsOptions = z.strictObject({
  cadence: z.enum(['all', 'round', 'season']).optional(),
  latest: z.boolean().optional(),
  title: shortText.optional(),
});
/** A title and a paragraph the admin writes, in any script. */
export const textOptions = z.strictObject({
  title: shortText.optional(),
  body: longText,
});

/** Every block type, its options' schema (the registry's written half, T-94). */
export const blockOptionSchemas = {
  banner: bannerOptions,
  'headline-numbers': headlineNumbersOptions,
  upcoming: upcomingOptions,
  'recent-results': recentResultsOptions,
  standings: standingsOptions,
  leaders: leadersOptions,
  sponsors: sponsorsOptions,
  'call-band': callBandOptions,
  awards: awardsOptions,
  text: textOptions,
} as const;

export type BlockType = keyof typeof blockOptionSchemas;
export const blockTypes = Object.keys(blockOptionSchemas) as [BlockType, ...BlockType[]];
export type BlockOptions<T extends BlockType> = z.infer<(typeof blockOptionSchemas)[T]>;

const blockId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'Use a short id');

const blockOf = <T extends BlockType>(type: T) =>
  z.strictObject({ id: blockId, type: z.literal(type), options: blockOptionSchemas[type] });

const blockSchema = z.discriminatedUnion('type', [
  blockOf('banner'),
  blockOf('headline-numbers'),
  blockOf('upcoming'),
  blockOf('recent-results'),
  blockOf('standings'),
  blockOf('leaders'),
  blockOf('sponsors'),
  blockOf('call-band'),
  blockOf('awards'),
  blockOf('text'),
]);

/** One block of a page, its options typed by its type. */
export type Block = {
  [T in BlockType]: { readonly id: string; readonly type: T; readonly options: BlockOptions<T> };
}[BlockType];

/** The pages that are drawn from documents, and the blocks each one can draw. */
export const pageBlockTypes = {
  home: [
    'banner',
    'headline-numbers',
    'upcoming',
    'recent-results',
    'standings',
    'leaders',
    'sponsors',
    'call-band',
    'awards',
    'text',
  ],
  awards: ['awards', 'text'],
} as const satisfies Record<string, readonly BlockType[]>;

export type PageKey = keyof typeof pageBlockTypes;
export const pageKeys = Object.keys(pageBlockTypes) as [PageKey, ...PageKey[]];

function pageSchema(page: PageKey) {
  const allowed = new Set<string>(pageBlockTypes[page]);
  return z
    .strictObject({ sections: z.array(blockSchema).max(mostBlocksPerPage) })
    .superRefine((value, problems) => {
      const seen = new Set<string>();
      value.sections.forEach((section, n) => {
        if (!allowed.has(section.type)) {
          problems.addIssue({
            code: 'custom',
            path: ['sections', n, 'type'],
            message: `A ${section.type} block cannot stand on this page`,
          });
        }
        if (seen.has(section.id)) {
          problems.addIssue({
            code: 'custom',
            path: ['sections', n, 'id'],
            message: 'Two blocks have the same id',
          });
        }
        seen.add(section.id);
      });
    });
}

export const pagesDocumentSchema = z.strictObject({
  version: z.literal(1),
  pages: z
    .strictObject({ home: pageSchema('home').optional(), awards: pageSchema('awards').optional() })
    .optional(),
});

/** One page's document: its stack of blocks. */
export type PageDocument = { readonly sections: readonly Block[] };
/** A league's pages document: each page that has one, the others in their default. */
export type PagesDocument = {
  readonly version: 1;
  readonly pages?: { readonly [P in PageKey]?: PageDocument };
};

export function parsePagesDocument(
  input: unknown,
): { ok: true; pages: PagesDocument } | { ok: false; problems: string[] } {
  const parsed = pagesDocumentSchema.safeParse(input);
  if (parsed.success) return { ok: true, pages: parsed.data as PagesDocument };
  return {
    ok: false,
    problems: parsed.error.issues.map((i) => `${i.path.join('.') || 'pages'}: ${i.message}`),
  };
}

/**
 * Each page's default document: the page as it was drawn before documents existed (T-937).
 * A league whose release holds no document for a page is drawn from this.
 */
export const defaultPages: { readonly [P in PageKey]: PageDocument } = {
  home: {
    sections: [
      { id: 'banner', type: 'banner', options: {} },
      { id: 'numbers', type: 'headline-numbers', options: {} },
      { id: 'upcoming', type: 'upcoming', options: {} },
      { id: 'results', type: 'recent-results', options: {} },
      { id: 'standings', type: 'standings', options: { layout: 'compact' } },
      { id: 'leaders', type: 'leaders', options: {} },
      { id: 'sponsors', type: 'sponsors', options: {} },
      { id: 'call', type: 'call-band', options: {} },
    ],
  },
  awards: { sections: [{ id: 'awards', type: 'awards', options: {} }] },
};

/** The page a league's pages document gives, or the page's default when it has none. */
export function pageOf(pages: PagesDocument | undefined, page: PageKey): PageDocument {
  return pages?.pages?.[page] ?? defaultPages[page];
}
