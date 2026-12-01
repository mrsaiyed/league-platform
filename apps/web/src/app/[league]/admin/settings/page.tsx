import { seasonSectionValues } from '../../../../features/season-settings/index.ts';
import { SettingsPage, type SearchProps } from '../../../../features/settings-area/index.ts';
import type { LeagueRouteProps } from '../../../../features/shell/index.ts';

export default async function Page({ params, searchParams }: LeagueRouteProps & SearchProps) {
  const { league } = await params;
  return (
    <SettingsPage league={league} query={await searchParams} seasonValues={seasonSectionValues} />
  );
}
