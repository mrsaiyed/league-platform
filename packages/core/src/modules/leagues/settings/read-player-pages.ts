// Whether a league shows player pages (step 2.131, A-15 as changed by the 2.111 audit,
// T-757). Not a command: it changes nothing, and a public page reads it with no permission.
// The setting is the league's only. Its start, `byAudience`, is off in a league of
// under-18s (youth or mixed: a league whose audience cannot be read is youth,
// leagueAudience) and on in an adult league; the admin's `on` or `off` wins either way.
// S-199: "on" by the start is not "on" by the admin's choice. A child's page must be a
// choice an admin made, so a page read tells the two apart: under `byAudience` a person
// shown as a child (shownAsChild, a walk-up of unknown age with them) has no page and no
// link, even in an adult league; only the admin's `on` gives children pages.
// A stored value that cannot be read is not "nothing saved": it reads as off, the careful
// answer, as readSiteFacts reads a damaged "do not index".
import type { LeaguesStore } from '../ports.ts';
import { playerPages } from './declarations.ts';
import { lookupSetting } from './lookup-setting.ts';

/** What reading the switch needs: the league's settings and who plays in it. */
export type PlayerPagesStore = Pick<LeaguesStore, 'settingRows' | 'leagueAudience'>;

/**
 * Whether the league shows player pages, and why: `onByStart` is the starting setting of an
 * adult league (no page for a person shown as a child, S-199), `onByChoice` the admin's own
 * `on` (children too, under every other rule).
 */
export type PlayerPagesState = 'off' | 'onByStart' | 'onByChoice';

export async function readPlayerPages(store: PlayerPagesStore): Promise<PlayerPagesState> {
  const rows = (await store.settingRows(playerPages.key, {})).filter(
    (row) => row.level === 'league',
  );
  const found = lookupSetting(playerPages, rows);
  if (rows.length > 0 && found.source === 'default') return 'off';
  if (found.value === 'on') return 'onByChoice';
  if (found.value === 'off') return 'off';
  return (await store.leagueAudience()) === 'adult' ? 'onByStart' : 'off';
}
