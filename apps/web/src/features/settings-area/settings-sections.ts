// League settings in six sections (step 2.267, design `docs/design/league-types-and-presets.md`
// §4, S-234): every setting on League settings and Season settings is placed in exactly one
// section here, and both pages draw from this one map. Pure: no words (the screen takes
// them from the message files, `adminSettings.section.<id>` and `.hint`, T-187).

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

/** Where a declared setting sits, and whether it has a short second line (`setting.<key>.line`). */
export type SettingPlace = { readonly section: SettingsSection; readonly line?: true };

/**
 * Every league-level setting the product declares, by its key, in its section (design §4).
 * A setting declared later with no place here fails `settings-sections.test.ts`.
 */
export const settingPlaces: Readonly<Record<string, SettingPlace>> = {
  'statistics.minimumGamesToRank': { section: 'scoring', line: true },
  'games.whoMayScore': { section: 'scoring' },
  'games.scorekeeperReopenMinutes': { section: 'scoring', line: true },
  'games.scorekeepersMayChangeFormat': { section: 'scoring', line: true },
  'privacy.publicNames': { section: 'privacy' },
  'privacy.childrenInFullConfirmed': { section: 'privacy', line: true },
  'privacy.playersMayAskForInitials': { section: 'privacy', line: true },
  'privacy.scorekeepersSeeFullNames': { section: 'privacy' },
  'teams.mayChooseStatsLevel': { section: 'privacy' },
  'teams.startingStatsLevel': { section: 'privacy', line: true },
  'site.playerPages': { section: 'privacy' },
  'site.doNotIndex': { section: 'privacy', line: true },
  'site.notice': { section: 'privacy' },
  'members.startPage': { section: 'privacy' },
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
