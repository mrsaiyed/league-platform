// The season picker at the top of every screen of the admin (step 2.129; P4 line 30): one
// component, drawn by the admin's frame, so every screen has the same one in the same
// place. It sends the page it is on to itself with `?season=` and keeps the address's other
// choices (Season settings' open section, say). The admin's menu then carries the chosen
// season on to the next screen (staff-nav.tsx). With scripts on a choice is shown at once;
// with scripts off the "Show" button sends it.
//
// The seasons are those `scheduleAdmin.seasonsOf` lists for this person, the list every
// admin screen with a season already used; a person with fewer than two sees no picker.
import { getBoxScoreSheet } from '@srleagues/core';
import { displayLabels } from '@srleagues/site';
import { OptionPicker } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { t } from '../../server/messages.ts';
import { teamWithSeason } from '../../server/admin-team-season.ts';
import { mayListSeasonTeams } from '../../server/admin-teams.ts';
import type { ScheduleSeason } from '../../server/schedule-admin.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { ShowAtOnce } from './show-at-once.tsx';
import { staffThingAt, type StaffThing } from './staff-area.ts';

/** The `?season=` of an address as the request gave it (path and search), if any. */
export function seasonAsked(path: string): string | undefined {
  const search = new URL(path, 'http://admin.invalid').searchParams.get('season');
  return search === null || search === '' ? undefined : search;
}

/**
 * The season the admin's frame shows for a page (step 2.129 fix 1, T-871): a team's or a
 * game's own page shows that thing's season, whatever the address says, so the picker and
 * the menu's links agree with what the page shows; every other page the address's
 * `?season=`. With it the seasons this person is told of, and the address the picker
 * sends a choice to: a thing's page sends it to the thing's list (Teams, Games).
 */
export async function adminSeasonChoice(
  view: LeagueView,
  path: string,
): Promise<{
  readonly seasons: readonly ScheduleSeason[];
  readonly season: string | undefined;
  /** The season shown, by id: a short name two programs' seasons share is not enough. */
  readonly seasonId: string | undefined;
  readonly path: string;
}> {
  const league = view.context.league;
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const holder = await ports.accessOf(context);
  const seasons = await ports.scheduleAdmin.seasonsOf(league.id, holder);
  const thing = staffThingAt(league, path);
  const own = thing === null ? undefined : await seasonIdOf(view, thing);
  const slug = seasons.find((s) => s.id === own)?.slug;
  if (thing !== null && slug !== undefined) {
    return { seasons, season: slug, seasonId: own, path: thing.list };
  }
  // A short name two programs' seasons share (made before T-929) names the one of a program
  // whose teams this person manages, else the newest (step 2.293 fix 1), as Teams does.
  const asked = seasonAsked(path);
  const chosen = chooseSeason(seasons, asked, (s) => mayListSeasonTeams(holder, s.programId));
  return { seasons, season: asked, seasonId: chosen?.id, path };
}

/** The season a team or a game belongs to, if this person may read it. */
async function seasonIdOf(view: LeagueView, thing: StaffThing): Promise<string | undefined> {
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  if (thing.kind === 'game') {
    const read = await getBoxScoreSheet(context, { gameId: thing.id }, ports.games.deps);
    return read.ok ? read.value.game.seasonId : undefined;
  }
  // The team's own season, whichever program it is of (step 2.293), for someone who may
  // manage it: the teams module's read decides (teams.get_team).
  return (await teamWithSeason(context, ports.adminTeams, thing.id.toLowerCase()))?.season.id;
}

/**
 * The picker itself, for the seasons it is given: only those, so a season not public yet
 * is named only to someone `seasonsOf` tells of it. Nothing with fewer than two.
 */
export function SeasonPickerForm({
  seasons,
  path,
  season: asked = seasonAsked(path),
  seasonId,
}: {
  readonly seasons: readonly ScheduleSeason[];
  readonly path: string;
  /** The season shown; the address's `?season=` unless the page is about one thing. */
  readonly season?: string | undefined;
  /** The season shown by id, when the frame knows it (fix 1); else found by `season`. */
  readonly seasonId?: string | undefined;
}) {
  const chosen = seasonId === undefined ? chooseSeason(seasons, asked) : { id: seasonId };
  const season = seasons.find((s) => s.id === chosen?.id);
  if (seasons.length < 2 || season === undefined) return null;
  const address = new URL(path, 'http://admin.invalid');
  const keep = Object.fromEntries(
    // `said` is a one-time answer of the page's last form: it is not carried to a new season.
    [...address.searchParams.entries()].filter(([key]) => key !== 'season' && key !== 'said'),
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
