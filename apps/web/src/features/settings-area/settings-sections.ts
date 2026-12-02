// League settings in six sections (step 2.267, design `docs/design/league-types-and-presets.md`
// §4, S-234): every setting on League settings and Season settings is placed in exactly one
// section here, and both pages draw from this one map. Pure: no words (the screen takes
// them from the message files, `adminSettings.section.<id>` and `.hint`, T-187).

import { childrenInFullConfirmed, publicNames } from '@srleagues/core';

/** The six sections, in the order they are listed and drawn. */
export const settingsSections = [
  'league',
  'season',
  'game',
  'scoring',
  'standings',
  'privacy',
] as const;
export type SettingsSection = (typeof settingsSections)[number];

/** A section's place on a page: its heading's id, which an address may end with. */
export const sectionAnchor = (section: SettingsSection): string => `section-${section}`;

/**
 * Where a declared setting sits, its row's key (step 2.267 part 3, T-822: the section shows it
 * as a row, and `?section=<id>&setting=<row>` is its own form's page), and whether it has a
 * short second line (`setting.<key>.line`).
 */
export type SettingPlace = {
  readonly section: SettingsSection;
  readonly row: string;
  readonly line?: true;
  /**
   * A choice setting's value on its row, one or two words for each choice (S-242): the
   * choice's full sentence is said on the row's own page. A value that follows who plays
   * gives the word for an adult league and the word for any other.
   */
  readonly values?: Readonly<Record<string, ShortValue | AudienceValue>>;
};

/**
 * The short values a row may show (S-242), each `adminSettings.row.value.<word>` in the
 * message files: one or two words that fit a phone's row with no "…".
 */
export const shortValues = [
  'allowed',
  'allowedMarked',
  'anyGame',
  'assigned',
  'everyone',
  'firstNameLastInitial',
  'fullNames',
  'hidden',
  'leagueHome',
  'notAllowed',
  'off',
  'on',
  'ownTeam',
  'teamStaff',
] as const;
export type ShortValue = (typeof shortValues)[number];

/** A value that follows who plays: one word for an adult league, one for any other. */
export type AudienceValue = { readonly adults: ShortValue; readonly others: ShortValue };

/**
 * A row's short value for a choice (S-242), or nothing when the map gives none (then the
 * screen shows the choice's own words). `audience` is who plays, as League's profile says it.
 */
export function shortValueOf(
  key: string,
  choice: unknown,
  audience: string | undefined,
): ShortValue | undefined {
  const values = Object.hasOwn(settingPlaces, key) ? settingPlaces[key]?.values : undefined;
  if (values === undefined || typeof choice !== 'string' || !Object.hasOwn(values, choice))
    return undefined;
  const value = values[choice];
  if (value === undefined || typeof value === 'string') return value;
  return audience === 'adult' ? value.adults : value.others;
}

/**
 * Every league-level setting the product declares, by its key, in its section (design §4).
 * A setting declared later with no place here fails `settings-sections.test.ts`.
 */
export const settingPlaces: Readonly<Record<string, SettingPlace>> = {
  'statistics.minimumGamesToRank': { section: 'scoring', row: 'minimum-games', line: true },
  'statistics.leadersForFoulsAndTurnovers': {
    section: 'scoring',
    row: 'fouls-leaders',
    line: true,
  },
  'games.whoMayScore': {
    section: 'scoring',
    row: 'who-may-score',
    values: { anyScorekeeper: 'anyGame', assignedOnly: 'assigned' },
  },
  'games.scorekeeperReopenMinutes': { section: 'scoring', row: 'reopen-minutes', line: true },
  'games.scorekeepersMayChangeFormat': { section: 'scoring', row: 'change-format', line: true },
  'games.tablePlayers': {
    section: 'scoring',
    row: 'table-players',
    line: true,
    values: { allowedFlagged: 'allowedMarked', allowed: 'allowed', notAllowed: 'notAllowed' },
  },
  [publicNames.key]: {
    section: 'privacy',
    row: 'public-names',
    values: {
      fullName: 'fullNames',
      firstNameLastInitial: 'firstNameLastInitial',
      hidden: 'hidden',
    },
  },
  [childrenInFullConfirmed.key]: { section: 'privacy', row: 'children-in-full', line: true },
  'privacy.playersMayAskForInitials': { section: 'privacy', row: 'ask-for-initials', line: true },
  'privacy.scorekeepersSeeFullNames': { section: 'privacy', row: 'scorekeepers-names' },
  'teams.mayChooseStatsLevel': { section: 'privacy', row: 'teams-choose-stats', line: true },
  'teams.startingStatsLevel': {
    section: 'privacy',
    row: 'starting-stats',
    line: true,
    values: { everyone: 'everyone', staff: 'teamStaff' },
  },
  'site.playerPages': {
    section: 'privacy',
    row: 'player-pages',
    values: { on: 'on', off: 'off', byAudience: { adults: 'on', others: 'off' } },
  },
  'site.doNotIndex': { section: 'privacy', row: 'do-not-index', line: true },
  'site.awards': { section: 'privacy', row: 'awards-page' },
  'site.sponsors': { section: 'privacy', row: 'sponsors-page' },
  'site.notice': { section: 'privacy', row: 'site-notice' },
  'members.startPage': {
    section: 'privacy',
    row: 'start-page',
    values: { leagueHome: 'leagueHome', myTeam: 'ownTeam' },
  },
};

/**
 * A setting's section. One with no place (only a setting a test declares) is drawn under
 * League, so nothing declared is ever left off the page.
 */
export const sectionOf = (key: string): SettingsSection =>
  Object.hasOwn(settingPlaces, key) ? (settingPlaces[key]?.section ?? 'league') : 'league';

/** A section's settings, in the order the design lists them; one with no place comes last. */
export function rowsOf<Row extends { readonly key: string }>(
  section: SettingsSection,
  rows: readonly Row[],
): Row[] {
  const order = Object.keys(settingPlaces);
  const at = (key: string) => (order.includes(key) ? order.indexOf(key) : order.length);
  return rows
    .filter((row) => sectionOf(row.key) === section)
    .toSorted((a, b) => at(a.key) - at(b.key));
}

/** League settings' own panels, which are not declared settings, in their sections. */
export const leaguePanelPlaces = {
  profile: 'league',
  words: 'league',
  // Step 2.269's one "Kind of league" control (design §4) goes in League: not built here.
  kindOfLeague: 'league',
  admins: 'league',
  export: 'league',
  handOver: 'league',
  delete: 'league',
  publish: 'privacy',
} as const satisfies Readonly<Record<string, SettingsSection>>;

/** Season settings' panels in their sections: each part, and the panels around them. */
export const seasonPanelPlaces = {
  name: 'season',
  visibility: 'season',
  state: 'season',
  rosters: 'season',
  divisions: 'season',
  start: 'season',
  game: 'game',
  recording: 'scoring',
  standings: 'standings',
} as const satisfies Readonly<Record<string, SettingsSection>>;

/**
 * A panel of Season settings: one of its parts (season-settings/season-parts.ts, checked
 * against this map by the test), or a panel around them. Written out here so this module
 * needs nothing from Season settings, which draws its sections from it.
 */
export type SeasonPanel = keyof typeof seasonPanelPlaces;

/** The sections that have something on League settings, and on Season settings. */
export const leaguePageSections: readonly SettingsSection[] = settingsSections.filter(
  (section) =>
    Object.values(leaguePanelPlaces).some((place) => place === section) ||
    Object.values(settingPlaces).some((place) => place.section === section),
);
export const seasonPageSections: readonly SettingsSection[] = settingsSections.filter((section) =>
  Object.values(seasonPanelPlaces).some((place) => place === section),
);

/** Season settings' parts of one section, in the order the page draws them. */
export const seasonPartsOf = <Part extends SeasonPanel>(
  section: SettingsSection,
  parts: readonly Part[],
): Part[] => parts.filter((part) => seasonPanelPlaces[part] === section);

/**
 * Which page holds a section (step 2.267 part 2, T-820): League, Scoring and stats and
 * Privacy and public site on League settings (`admin/settings`), Season, Game rules and
 * Standings on Season settings (`admin/season`), each at `?section=<id>`. The season's own
 * part of Scoring and stats is on Season settings at `?section=scoring`, linked from League's.
 */
export const sectionHome = (section: SettingsSection): 'settings' | 'season' =>
  section === 'season' || section === 'game' || section === 'standings' ? 'season' : 'settings';

/** A section named in an address (`?section=`), or nothing when it names none. */
export const sectionNamed = (value: unknown): SettingsSection | undefined =>
  (settingsSections as readonly unknown[]).includes(value) ? (value as SettingsSection) : undefined;

/** The address query that opens a section. */
export const sectionQuery = 'section';

/** The address query that opens one setting's own form page in its section (T-822). */
export const settingQuery = 'setting';

/** A declared setting's row key; one with no place (only a test's) is keyed by itself. */
export const rowKeyOf = (key: string): string =>
  Object.hasOwn(settingPlaces, key) ? (settingPlaces[key]?.row ?? key) : key;

/**
 * League settings' rows that are not declared settings (T-822), each with its own form page:
 * Profile's four forms, Words and the league's logo (step 2.274) in League, Publishing in
 * Privacy and public site. Admins,
 * Export, Hand over and Delete are rows already, each leading to a page of its own.
 */
export const leagueRowPlaces = {
  'league-name': 'league',
  'short-name': 'league',
  profile: 'league',
  'who-plays': 'league',
  words: 'league',
  // The league's own words on its site (step 2.285): description, About, Rules, contact link.
  site: 'league',
  logo: 'league',
  // The awards the league gives, to rename, and the names kept as notes (step 2.282).
  awards: 'league',
  publish: 'privacy',
} as const satisfies Readonly<Record<string, SettingsSection>>;
export type LeagueRow = keyof typeof leagueRowPlaces;

/** A League settings row named in an address, if it is one of this section's. */
export const leagueRowNamed = (section: SettingsSection, value: unknown): LeagueRow | undefined =>
  typeof value === 'string' &&
  Object.hasOwn(leagueRowPlaces, value) &&
  leagueRowPlaces[value as LeagueRow] === section
    ? (value as LeagueRow)
    : undefined;

/**
 * Season settings' rows with a form page of their own in Season (T-822): "Start a new season".
 * Each part's row opens its part's form (`&edit=<part>`, step 2.47); who can see the season
 * and current-or-archived stay drawn in the section, where their answers are said.
 */
export const seasonRowPlaces = { start: 'season' } as const satisfies Readonly<
  Record<string, SettingsSection>
>;
export type SeasonRow = keyof typeof seasonRowPlaces;
