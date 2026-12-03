// The old site's text (step 2.286, T-939, S-299): three keys have a place on the platform,
// the league's own words (step 2.285): `about_intro` is the Description, `about_text` the
// About page and `instagram_url` the contact link, each taken from the newest season that
// gives one (the export's current season first, then the others newest first, then the
// league-wide row). Every other key is listed once, with how many seasons gave it, under
// what it was for. A value that is JSON inside text is never placed: it is listed. Pure.
// Since step 2.309 (S-310) two more keys have a place, in the starting Home page's banner
// (a draft the owner publishes): `hero_badge` its badge and `season_tag` its second line,
// chosen the same way. Since step 2.317 (S-322) the banner's saying (Faraj's Arabic line) and
// its English have a place too, under any of the keys an export may keep them by: the first
// key of `bannerTextPlaces` that gives one wins.
import { lineTextMost, shortTextMost } from '@srleagues/contracts';
import { leagueTextLimits } from '../leagues/index.ts';
import type { SourceSiteText } from './source-export-types.ts';

/** The league's own words a site text fills. */
export type SiteTextField = 'description' | 'about' | 'contactLink';

/** The banner's options a site text fills in the starting Home page (step 2.309, S-310). */
export type BannerTextField = 'badge' | 'line' | 'saying' | 'sayingEnglish';

/**
 * The keys that have a place in the starting banner, and the option each fills. A field
 * several keys fill takes the first key, in this order, that gives one (S-322): the old
 * site's saying (its Arabic line) and its English, under each name an export may use.
 */
export const bannerTextPlaces: Readonly<Record<string, BannerTextField>> = {
  hero_badge: 'badge',
  season_tag: 'line',
  hero_arabic: 'saying',
  hero_line: 'saying',
  hero_quote: 'saying',
  hero_tagline: 'saying',
  arabic_line: 'saying',
  tagline_ar: 'saying',
  tagline: 'saying',
  hero_arabic_en: 'sayingEnglish',
  hero_line_en: 'sayingEnglish',
  hero_quote_en: 'sayingEnglish',
  hero_tagline_en: 'sayingEnglish',
  arabic_line_en: 'sayingEnglish',
  tagline_en: 'sayingEnglish',
  hero_translation: 'sayingEnglish',
};

/** Whether a field is one of the starting banner's. */
const isBannerField = (field: SiteTextField | BannerTextField): field is BannerTextField =>
  field === 'badge' || field === 'line' || field === 'saying' || field === 'sayingEnglish';

/** A text the transfer puts in the starting Home page's banner. */
export type PlannedBannerText = {
  readonly field: BannerTextField;
  readonly key: string;
  readonly season: string | null;
  readonly value: string;
};

/** What a left-behind key was for, as the report groups them. */
export type SiteTextGroup = 'draft' | 'media' | 'playoffs' | 'schedule' | 'rankings' | 'other';

export const siteTextGroups: readonly SiteTextGroup[] = [
  'draft',
  'media',
  'playoffs',
  'schedule',
  'rankings',
  'other',
];

/** The keys that have a place, and the field each fills. */
export const siteTextPlaces: Readonly<Record<string, SiteTextField>> = {
  about_intro: 'description',
  about_text: 'about',
  instagram_url: 'contactLink',
};

/** A text the transfer puts in the league's field when that field is still empty. */
export type PlannedSiteText = {
  readonly field: SiteTextField;
  readonly key: string;
  /** The season it came from, by name; null for the league-wide row. */
  readonly season: string | null;
  readonly value: string;
};

/** A key with no place: its name, what it was for and how many rows (seasons) gave it. */
export type SiteTextLeft = {
  readonly group: SiteTextGroup;
  readonly key: string;
  readonly seasons: number;
  /** Its source rows' ids (step 2.288 keeps the rows themselves in the transfer's record). */
  readonly rowIds: readonly string[];
};

/** Why a placed key's newest value was not used. */
export type SiteTextUnusable = {
  readonly field: SiteTextField | BannerTextField;
  readonly key: string;
  readonly season: string | null;
  readonly why: 'json' | 'too-long' | 'not-a-link';
};

export type SiteTextPlan = {
  readonly fill: readonly PlannedSiteText[];
  /** The starting banner's badge and second line (step 2.309), each when the export gives one. */
  readonly banner: readonly PlannedBannerText[];
  readonly left: readonly SiteTextLeft[];
  readonly unusable: readonly SiteTextUnusable[];
  /** The rows of a placed key that were not used (an older season's, or one listed unusable). */
  readonly notUsedRowIds: readonly string[];
};

const groupRules: readonly [SiteTextGroup, RegExp][] = [
  ['draft', /draft/],
  ['playoffs', /playoff|bracket|champion|seed/],
  ['media', /media|video|highlight|youtube|photo|gallery|stream|instagram|social/],
  ['schedule', /schedule|week|date|time|venue|court/],
  ['rankings', /rank|standing|power|leader/],
];

/** What a key was for, by its name (T-939): the first group whose words it holds, else other. */
export function siteTextGroupOf(key: string): SiteTextGroup {
  const k = key.toLowerCase();
  return groupRules.find(([, rule]) => rule.test(k))?.[0] ?? 'other';
}

/** True when the text is JSON inside text (an object or a list): never shown on a page. */
export function isJsonText(value: string): boolean {
  const t = value.trim();
  if (!/^[[{]/.test(t)) return false;
  try {
    const parsed: unknown = JSON.parse(t);
    return typeof parsed === 'object' && parsed !== null;
  } catch {
    return false;
  }
}

/** An Instagram handle as the old site may keep it ("@name" or "name"). */
const handle = /^@?([A-Za-z0-9._]{1,30})$/;

/** The value as the field takes it, or why it cannot be used. */
function shaped(
  field: SiteTextField | BannerTextField,
  raw: string,
): string | SiteTextUnusable['why'] {
  const value = raw.replace(/\r\n?/g, '\n').trim();
  if (isJsonText(value)) return 'json';
  if (isBannerField(field)) {
    // One line in the banner: line breaks become spaces.
    const line = value.replace(/\s+/g, ' ');
    return [...line].length <= (field === 'badge' ? shortTextMost : lineTextMost)
      ? line
      : 'too-long';
  }
  if (field === 'description') {
    // One line: the old intro's line breaks become spaces.
    const line = value.replace(/\s+/g, ' ');
    return [...line].length <= leagueTextLimits.description ? line : 'too-long';
  }
  if (field === 'about') {
    return [...value].length <= leagueTextLimits.about ? value : 'too-long';
  }
  const named = handle.exec(value);
  if (named !== null) return `https://www.instagram.com/${named[1] ?? ''}/`;
  if (!/^https?:\/\/\S+$/i.test(value)) return 'not-a-link';
  return [...value].length <= leagueTextLimits.contactLink ? value : 'too-long';
}

/**
 * The plan for the old site's text. `seasons` are the export's seasons in its order with
 * their names and which is current; a row of a season not among them is listed as other.
 */
export function planSiteTexts(
  texts: readonly SourceSiteText[],
  seasons: readonly { readonly id: string; readonly name: string; readonly current: boolean }[],
): SiteTextPlan {
  const known = new Map(seasons.map((s) => [s.id, s.name]));
  // Newest first: the current season, then the others from the export's last to its first,
  // then the league-wide row.
  const order = [
    ...seasons.filter((s) => s.current),
    ...[...seasons].reverse().filter((s) => !s.current),
  ].map((s) => s.id);
  const rank = (seasonId: string | null) =>
    seasonId === null ? order.length : order.indexOf(seasonId);

  const fill: PlannedSiteText[] = [];
  const unusable: SiteTextUnusable[] = [];
  const notUsedRowIds: string[] = [];
  const leftByKey = new Map<string, string[]>();

  const banner: PlannedBannerText[] = [];
  const byKey = new Map<string, SourceSiteText[]>();
  for (const row of texts) {
    const field = siteTextPlaces[row.key] ?? bannerTextPlaces[row.key];
    if (field === undefined || (row.seasonId !== null && !known.has(row.seasonId))) {
      leftByKey.set(row.key, [...(leftByKey.get(row.key) ?? []), row.id]);
    } else byKey.set(row.key, [...(byKey.get(row.key) ?? []), row]);
  }
  const places: [string, SiteTextField | BannerTextField][] = [
    ...Object.entries(siteTextPlaces),
    ...Object.entries(bannerTextPlaces),
  ];
  const bannerFilled = new Set<BannerTextField>();
  for (const [key, field] of places) {
    const rows = [...(byKey.get(key) ?? [])].sort((a, b) => rank(a.seasonId) - rank(b.seasonId));
    // The newest row with something in it; the rest are not used.
    const newest = rows.find((r) => (r.value ?? '').trim() !== '');
    // A banner field an earlier key already filled: this key's rows are not used.
    const taken = isBannerField(field) && bannerFilled.has(field);
    for (const r of rows) if (r !== newest || taken) notUsedRowIds.push(r.id);
    if (newest === undefined || taken) continue;
    const season = newest.seasonId === null ? null : (known.get(newest.seasonId) ?? null);
    const value = shaped(field, newest.value ?? '');
    if (value === 'json' || value === 'too-long' || value === 'not-a-link') {
      unusable.push({ field, key, season, why: value });
      notUsedRowIds.push(newest.id);
    } else if (isBannerField(field)) {
      bannerFilled.add(field);
      banner.push({ field, key, season, value });
    } else fill.push({ field, key, season, value });
  }
  const left = [...leftByKey]
    .map(([key, rowIds]) => ({ group: siteTextGroupOf(key), key, seasons: rowIds.length, rowIds }))
    .sort(
      (a, b) =>
        siteTextGroups.indexOf(a.group) - siteTextGroups.indexOf(b.group) ||
        a.key.localeCompare(b.key),
    );
  return { fill, banner, left, unusable, notUsedRowIds };
}
