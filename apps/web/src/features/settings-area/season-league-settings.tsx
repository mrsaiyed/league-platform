// The league's own settings that sit under Season (step 2.356, T-1100): how far a long trip
// is and the nights kept free of one. They are declared like every league setting, so this
// draws the same forms League settings draws, here on Season settings' own section and
// saved by the same action. Drawn only for whoever may change league settings; nobody else
// is shown a form, and the command checks the permission again.
import { readLeagueSettings, type LeagueAddressee } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import { t, type TextKey } from '../../server/messages.ts';
import { takeNotice } from '../list-forms/index.ts';
import { sectionAddress } from './section-address.ts';
import { SettingForms, type Say } from './setting-fields.tsx';
import { settingSaved } from './setting-form-answer.ts';
import { sectionOf, rowsOf } from './settings-sections.ts';

const say: Say = (key, params) => t(key as TextKey, params);

/** Each setting named in a few words, with its second line (S-242). */
const shortWords = (row: { readonly label: string }) => {
  const words = row.label.replace(/\.label$/, '');
  return { name: say(`${words}.name`), line: say(`${words}.line`) };
};

export async function SeasonLeagueSettings({
  view,
  league,
  season,
}: {
  readonly view: LeagueView;
  /** The route's `[league]` value. */
  readonly league: string;
  /** The season picked on the page (its `season=`), kept after a save (step 2.363). */
  readonly season?: string | undefined;
}) {
  const { adminSettings } = await webPorts();
  const context = commandContextOf(view.context);
  const read = await readLeagueSettings(context, {}, adminSettings.deps);
  if (!read.ok) return null;
  const rows = rowsOf('season', read.value.rows).filter((row) => sectionOf(row.key) === 'season');
  if (rows.length === 0) return null;
  const notice = await takeNotice(context, 'settings');
  const saved = settingSaved(
    notice,
    (key) => rows.find((row) => row.key === key)?.label as TextKey | undefined,
  );
  const addressee: LeagueAddressee = view.context.league;
  return (
    <SettingForms
      rows={rows}
      areaNotes={false}
      league={league}
      address={sectionAddress(addressee, 'season', season === undefined ? {} : { season })}
      season={season}
      say={say}
      saved={saved}
      short={shortWords}
      locked={leagueLocked(view.context.league.status)}
    />
  );
}
