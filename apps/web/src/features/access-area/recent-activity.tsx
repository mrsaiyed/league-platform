// The admin's home, "Recent activity" (step 2.129 part 2, P4 line 23): the last ten lines of
// the league's activity log, in the log page's own words, and a link to the whole log.
// It adds no read and widens none: the log's own read (access.search_activity, which asks
// activity.read for the whole league) decides, so a program's admin, a scheduler or a
// registrar sees nothing here; and it shows only to someone whose menu has League settings,
// where the log's page is. Names are the ones the Admins page shows (A-14), never an email.
import { leagueUrl, roles, searchActivity, type Role } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { momentText } from '../../server/game-when.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { locale, t, type TextKey } from '../../server/messages.ts';
import { logLineOf, type LogLine, type LogThingAsk } from './activity-log-view.ts';
import { logSentenceOf } from './activity-log-words.ts';

/** How many of the newest entries the home shows (the step's "last ten"). */
export const recentActivityCount = 10;

const roleNames: readonly string[] = ['owner', ...roles];
const isRole = (value: string | undefined): value is Role | 'owner' =>
  value !== undefined && roleNames.includes(value);

export async function RecentActivity({ view }: { readonly view: LeagueView }) {
  if (!view.areas.includes('settings')) return null;
  const here = view.context.league;
  const context = commandContextOf(view.context);
  const ports = await webPorts();
  // The made-up world's transaction and the database's both read access and the log.
  const found = await searchActivity(
    context,
    { limit: recentActivityCount },
    ports.adminPeople.putBack,
  );
  if (!found.ok) return null;
  // The home leads to the log, not the bin: no bin links, so no bin read.
  const lines = found.value.entries.map((entry) => logLineOf(entry, new Set()));
  const asks = lines.flatMap((line): LogThingAsk[] =>
    line.thing === undefined ? [] : [line.thing],
  );
  const [names, things, clock] = await Promise.all([
    ports.adminAccess.namesOf(here.id),
    ports.adminAccess.thingsNamed(here.id, context.accountId, asks),
    ports.publicSchedule.clockOf(here.id),
  ]);
  const named = new Map(things.map((thing) => [thing.id, thing]));
  const times = { locale, timeZone: clock.timeZone };
  const whoOf = (line: LogLine) => {
    if (line.byPlatform === true) return t('adminAccess.log.platform');
    if (line.actorAccountId === null) return t('adminAccess.log.system');
    const name = names.get(line.actorAccountId);
    if (name === undefined) return t('adminAccess.activity.someone');
    return name ?? t('adminAccess.noName');
  };
  const sentenceOf = (line: LogLine) => {
    const role = line.values['role'];
    return logSentenceOf(line, isRole(role) ? t(`role.${role}` as TextKey) : '', named, times);
  };
  return (
    <section aria-labelledby="staff-home-recent" data-recent-activity="">
      <h2 id="staff-home-recent" className="staff-label">
        {t('admin.home.recent.title')}
      </h2>
      {lines.length === 0 ? (
        <p className="staff-quiet">{t('adminAccess.log.noneAtAll')}</p>
      ) : (
        <ul className="staff-home-list">
          {lines.map((line) => (
            <li key={line.id} data-entry={line.summary} dir="auto">
              {t('admin.home.recent.line', {
                who: whoOf(line),
                what: sentenceOf(line),
                when: momentText(line.at, times, { withYear: false }),
              })}
            </li>
          ))}
        </ul>
      )}
      <p>
        <a href={leagueUrl(here, 'admin-area', { area: 'settings', subpath: ['activity'] })}>
          {t('admin.home.recent.all')}
        </a>
      </p>
    </section>
  );
}
