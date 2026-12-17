// The address of one settings section's own page (step 2.267 part 2, T-820), built by the one
// address helper (T-34): `admin/settings?section=privacy`, `admin/season?section=game`.
// Season settings adds its own `season=` (season-settings-address.ts).
import { leagueUrl, type LeagueAddressee } from '@srleagues/core';
import {
  sectionHome,
  sectionQuery,
  settingQuery,
  type SettingsSection,
} from './settings-sections.ts';

export function sectionAddress(
  league: LeagueAddressee,
  section: SettingsSection,
  more: Readonly<Record<string, string>> = {},
  /** Its page, when not its usual one: the season's own part of Scoring and stats. */
  home: 'settings' | 'season' = sectionHome(section),
): string {
  // The season picked: the helper's query may not hold `season`, and a staff page takes none
  // of its own, so it is added to the helper's address after it, as Season settings' own
  // addresses do (season-settings-address.ts; T-1143, found by admin-season-picker-test).
  const { season, ...rest } = more;
  const base = leagueUrl(league, 'admin-area', {
    area: home,
    query: { [sectionQuery]: section, ...rest },
  });
  return season === undefined ? base : `${base}&${new URLSearchParams({ season }).toString()}`;
}

/** League settings with no section: the list of the six sections, its top. */
export const settingsListAddress = (league: LeagueAddressee): string =>
  leagueUrl(league, 'admin-area', { area: 'settings' });

/** One setting's own form page in its section (T-822): `admin/settings?section=privacy&setting=public-names`. */
export const settingAddress = (
  league: LeagueAddressee,
  section: SettingsSection,
  row: string,
): string => sectionAddress(league, section, { [settingQuery]: row });

/**
 * Where Publish, Archive and Un-archive send the browser back to (T-820): done, Privacy's
 * section, whose list says the league's new state; refused, Publishing's own page, where
 * the form and the list of what is missing are, so the refusal is said where it is mended.
 */
export const statusAnswerAddress = (
  league: LeagueAddressee,
  answer: { readonly kind: 'done' | 'refused' },
): string =>
  answer.kind === 'done'
    ? sectionAddress(league, 'privacy')
    : settingAddress(league, 'privacy', 'publish');
