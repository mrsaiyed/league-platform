// The season picker at the top of every screen of the admin (step 2.129; P4 line 30): one
// component, drawn by the admin's frame, so every screen has the same one in the same
// place. It sends the page it is on to itself with `?season=` and keeps the address's other
// choices (Season settings' open section, say). The admin's menu then carries the chosen
// season on to the next screen (staff-nav.tsx). With scripts on a choice is shown at once;
// with scripts off the "Show" button sends it.
//
// The seasons are those `scheduleAdmin.seasonsOf` lists for this person, the list every
// admin screen with a season already used; a person with fewer than two sees no picker.
import { displayLabels } from '@srleagues/site';
import { OptionPicker } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { t } from '../../server/messages.ts';
import type { ScheduleSeason } from '../../server/schedule-admin.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { ShowAtOnce } from './show-at-once.tsx';

/** The `?season=` of an address as the request gave it (path and search), if any. */
export function seasonAsked(path: string): string | undefined {
  const search = new URL(path, 'http://admin.invalid').searchParams.get('season');
  return search === null || search === '' ? undefined : search;
}

export async function AdminSeasonPicker({
  view,
  path,
}: {
  readonly view: LeagueView;
  /** The page's own path and search, from the request. */
  readonly path: string;
}) {
  const league = view.context.league;
  const ports = await webPorts();
  const holder = await ports.accessOf(commandContextOf(view.context));
  const seasons = await ports.scheduleAdmin.seasonsOf(league.id, holder);
  return <SeasonPickerForm seasons={seasons} path={path} />;
}

/**
 * The picker itself, for the seasons it is given: only those, so a season not public yet
 * is named only to someone `seasonsOf` tells of it. Nothing with fewer than two.
 */
export function SeasonPickerForm({
  seasons,
  path,
}: {
  readonly seasons: readonly ScheduleSeason[];
  readonly path: string;
}) {
  const chosen = chooseSeason(seasons, seasonAsked(path));
  const season = seasons.find((s) => s.id === chosen?.id);
  if (seasons.length < 2 || season === undefined) return null;
  const address = new URL(path, 'http://admin.invalid');
  const keep = Object.fromEntries(
    [...address.searchParams.entries()].filter(([key]) => key !== 'season'),
  );
  const labels = displayLabels(t);
  return (
    <div className="staff-season" data-admin-season="">
      <OptionPicker
        name="season"
        label={labels.season}
        submitLabel={labels.show}
        action={address.pathname}
        keep={keep}
        value={season.slug}
        options={seasons.map((s) => ({
          value: s.slug,
          label: s.isPublic ? s.name : t('schedule.admin.seasonNotPublic', { name: s.name }),
        }))}
      >
        <ShowAtOnce />
      </OptionPicker>
    </div>
  );
}
