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
/** The longest a banner's line (its text, its second line) may be. */
export const lineTextMost = 300;
/** The longest a line or a paragraph of a block may be. */
export const longTextMost = 2000;

/** Text an admin writes into a block: in any script, trimmed of nothing, never empty. */
const shortText = z.string().trim().min(1).max(shortTextMost);
const lineText = z.string().trim().min(1).max(lineTextMost);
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
  /** A "Reigning champions" plate naming the newest champion, when there is one (off unless set). */
  champion: z.boolean().optional(),
});

/** The tiles the number block can show; `progress` is the games still to play, or the points scored once none are left. */
export const numberTiles = ['teams', 'played', 'progress', 'rounds'] as const;
export type NumberTile = (typeof numberTiles)[number];

/** The number tiles: every tile in today's order, or the ones the admin chose in theirs. */
export const headlineNumbersOptions = z.strictObject({
  show: z
    .array(z.enum(numberTiles))
    .min(1)
    .max(numberTiles.length)
    .refine((tiles) => new Set(tiles).size === tiles.length, 'A tile is named twice')
    .optional(),
});
/** The games to come (the matchups) and the games waiting for a score. */
export const upcomingOptions = z.strictObject({
  /** How many games to come at most; today's number when not set. */
  count: z.number().int().min(1).max(12).optional(),
});
/** The latest results. */
export const recentResultsOptions = z.strictObject({
  /** How many results at most; as many as fit beside the standings when not set. */
  count: z.number().int().min(1).max(12).optional(),
  /** Each result a card (today's) or a row (step 2.307 part c). */
  style: z.enum(['cards', 'rows']).optional(),
});
/** A season's or a division's key as the league's data names it (a slug or an id), never shown. */
const dataKey = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_-]{0,79}$/, 'Use a key');
/** The standings, compact (four columns) or full. */
export const standingsOptions = z.strictObject({
  layout: z.enum(['compact', 'full']).optional(),
  /** One division's table only (its id); every table when not set or when none matches. */
  division: dataKey.optional(),
  /** The seed column: shown when the season has seeds unless turned off. */
  seeds: z.boolean().optional(),
});
/** The season's leaders. */
export const leadersOptions = z.strictObject({});
/** The season's sponsors: every one, or only those of the tiers named (by the tier's words). */
export const sponsorsOptions = z.strictObject({
  tiers: z
    .array(shortText)
    .min(1)
    .max(10)
    .refine((tiers) => new Set(tiers).size === tiers.length, 'A tier is named twice')
    .optional(),
});
/**
 * The schools (or clubs) grid: a card per team of the season, grouped by division, each its
 * team's page. Nothing is drawn while the season has no teams.
 */
export const schoolsOptions = z.strictObject({
  title: shortText.optional(),
});
/** The band that invites a visitor to see the teams. */
export const callBandOptions = z.strictObject({});
/** A league's awards: every week's, the season's, or only the latest week's. */
export const awardsOptions = z.strictObject({
  cadence: z.enum(['all', 'round', 'season']).optional(),
  latest: z.boolean().optional(),
  title: shortText.optional(),
});
/**
 * The champion card (C-5, S-312): a season's champion as an engraved plate, its team, season,
 * captain and roster. The season by its slug; the newest season with a champion when not set.
 */
export const championCardOptions = z.strictObject({
  season: dataKey.optional(),
});
/**
 * The trophy (C-5, P5 §6): the league's champions by season, as a list, a wall of banners
 * (no style chosen hangs as banners, S-323) or, since step 2.310, the 3D trophy modelled on
 * Faraj's real one, its metal one of four (S-401; brass, the real plates' colour, when not
 * set). The metal is ignored by the other styles.
 */
export const trophyMetals = ['brass', 'gold', 'silver', 'bronze'] as const;
export type TrophyMetal = (typeof trophyMetals)[number];
export const trophyOptions = z.strictObject({
  style: z.enum(['list', 'banner-wall', '3d']).optional(),
  metal: z.enum(trophyMetals).optional(),
  /** The plaque's title ("Faraj League Champions"); the standard words when not set. */
  title: shortText.optional(),
});
/** The season's playoff bracket; nothing is drawn while the season has none. */
export const bracketOptions = z.strictObject({});
/** A team's games and roster, laid out as today's team page lays them. */
export const teamGamesOptions = z.strictObject({});
/** A team's statistics. */
export const teamStatsOptions = z.strictObject({});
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
  schools: schoolsOptions,
  'call-band': callBandOptions,
  awards: awardsOptions,
  'champion-card': championCardOptions,
  trophy: trophyOptions,
  bracket: bracketOptions,
  'team-games': teamGamesOptions,
  'team-stats': teamStatsOptions,
  text: textOptions,
} as const;

export type BlockType = keyof typeof blockOptionSchemas;
export const blockTypes = Object.keys(blockOptionSchemas) as [BlockType, ...BlockType[]];
export type BlockOptions<T extends BlockType> = z.infer<(typeof blockOptionSchemas)[T]>;

const blockId = z.string().regex(/^[a-z0-9][a-z0-9-]{0,39}$/, 'Use a short id');

const blockOf = <T extends BlockType>(type: T) =>
  z.strictObject({
    id: blockId,
    type: z.literal(type),
    options: blockOptionSchemas[type],
    /** Kept in the page but not drawn (Edit site's "Hide", step 2.308); absent is shown. */
    hidden: z.boolean().optional(),
  });

const blockSchema = z.discriminatedUnion('type', [
  blockOf('banner'),
  blockOf('headline-numbers'),
  blockOf('upcoming'),
  blockOf('recent-results'),
  blockOf('standings'),
  blockOf('leaders'),
  blockOf('sponsors'),
  blockOf('schools'),
  blockOf('call-band'),
  blockOf('awards'),
  blockOf('champion-card'),
  blockOf('trophy'),
  blockOf('bracket'),
  blockOf('team-games'),
  blockOf('team-stats'),
  blockOf('text'),
]);

/** One block of a page, its options typed by its type. */
export type Block = {
  [T in BlockType]: {
    readonly id: string;
    readonly type: T;
    readonly options: BlockOptions<T>;
    readonly hidden?: boolean | undefined;
  };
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
    'schools',
    'sponsors',
    'call-band',
    'awards',
    'champion-card',
    'trophy',
    'bracket',
    'text',
  ],
  awards: ['awards', 'champion-card', 'trophy', 'text'],
  standings: ['standings', 'recent-results', 'text'],
  team: ['team-games', 'team-stats', 'text'],
} as const satisfies Record<string, readonly BlockType[]>;

export type PageKey = keyof typeof pageBlockTypes;
export const pageKeys = Object.keys(pageBlockTypes) as [PageKey, ...PageKey[]];

/**
 * An option a page cannot honor, refused there rather than ignored (T-91): the standings
 * page draws its tables whole and its latest results as the page always has.
 */
function optionRefused(page: PageKey, block: Block): string | undefined {
  if (page !== 'standings') return undefined;
  if (
    block.type === 'standings' &&
    (block.options.layout === 'compact' ||
      block.options.division !== undefined ||
      block.options.seeds !== undefined)
  ) {
    return 'The standings page draws its tables whole';
  }
  if (
    block.type === 'recent-results' &&
    (block.options.count !== undefined || block.options.style !== undefined)
  ) {
    return 'The standings page draws its latest results as it always has';
  }
  return undefined;
}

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
        const refused = optionRefused(page, section as Block);
        if (refused !== undefined) {
          problems.addIssue({ code: 'custom', path: ['sections', n, 'options'], message: refused });
        }
      });
    });
}

export const pagesDocumentSchema = z.strictObject({
  version: z.literal(1),
  pages: z
    .strictObject({
      home: pageSchema('home').optional(),
      awards: pageSchema('awards').optional(),
      standings: pageSchema('standings').optional(),
      team: pageSchema('team').optional(),
    })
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
  standings: {
    sections: [
      { id: 'standings', type: 'standings', options: {} },
      { id: 'results', type: 'recent-results', options: {} },
    ],
  },
  team: {
    sections: [
      { id: 'games', type: 'team-games', options: {} },
      { id: 'stats', type: 'team-stats', options: {} },
    ],
  },
};

/**
 * The page a league's pages document gives, or the page's default when it has none, as a
 * visitor sees it: a hidden block is left out (step 2.308). Edit site reads the document
 * itself, hidden blocks included.
 */
export function pageOf(pages: PagesDocument | undefined, page: PageKey): PageDocument {
  const found = pages?.pages?.[page] ?? defaultPages[page];
  if (!found.sections.some((block) => block.hidden === true)) return found;
  return { sections: found.sections.filter((block) => block.hidden !== true) };
}

/** The most a pages document may weigh as JSON when it is saved (T-946; the database allows 1 MB). */
export const pagesDocumentMostBytes = 200_000;
