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
  return leagueUrl(league, 'admin-area', {
    area: home,
    query: { [sectionQuery]: section, ...more },
  });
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
