// The admin's own plain pages (step 2.103): its home, an area that has no screen yet, and
// "not found" inside the admin. What the home asks a person to do is step 2.129's; here it
// is what exists today, drawn finished: a title that greets, one line, one main action,
// the areas with a screen as cards (the menu's own links, so a phone's first screen is
// somewhere to go, not a list above an empty page), and the areas still to come named
// quietly beneath, not as cards that lead to an empty page.
import type { ReactNode } from 'react';
import { SetupOffer } from '../league-setup/index.ts';
import { leagueUrl, type AdminArea as Area, type LeagueAddressee } from '@srleagues/core';
import { EmptyPanel, MessagePage, PageHead } from '@srleagues/ui';
import type { LeagueView } from '../../server/league-gate.ts';
import { leagueSites, siteOf } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t, type TextKey } from '../../server/messages.ts';
import { isReadyArea, shownHere } from '../../server/releases.ts';
import { leagueHomeStayUrl } from '../team-pages/index.ts';
import { AdminHomeBoard, type HomeAnchors } from './admin-home-board.tsx';
import { AdminSearch } from './admin-search.tsx';
import { StaffIcon } from './staff-icon.tsx';

/** One line on what an area is for, for the areas that have a screen today. */
const purposes: Partial<Readonly<Record<Area, TextKey>>> = {
  teams: 'admin.home.purpose.teams',
  schedule: 'admin.home.purpose.schedule',
  games: 'admin.home.purpose.games',
  season: 'admin.home.purpose.season',
  settings: 'admin.home.purpose.settings',
};

/**
 * The home's one main action, at its top right: something this person does here, not the
 * way to the public site (the menu has that). The home reads nothing but which areas are
 * this person's, so it is the first of their jobs in this order: entering results for
 * whoever has Games (the Games list opens on the games that need one), else the schedule,
 * else the teams, else the settings. Whether a game is waiting right now is for step
 * 2.129, which gives the home its own reads.
 */
const mainActions: readonly (readonly [Area, TextKey])[] = [
  ['games', 'admin.home.action.games'],
  ['schedule', 'admin.home.action.schedule'],
  ['teams', 'admin.home.action.teams'],
  ['settings', 'admin.home.action.settings'],
];

/** The admin's home, for a page that has already checked the admin is open to this person. */
export async function StaffHome({
  view,
  asked,
  anchors,
  recent,
}: {
  readonly view: LeagueView;
  /** The `?season=` of the home's address, if any (step 2.129's season picker). */
  readonly asked?: string | undefined;
  readonly anchors: HomeAnchors;
  /** "Recent activity", drawn by the log's own area for who may read the log (step 2.129). */
  readonly recent?: ReactNode;
}) {
  const league = view.context.league;
  const site = await siteOf(league, await leagueSites());
  // The areas with a screen are the cards. The ones with no screen yet are not somewhere
  // to go: in local work and tests they are named quietly together under "Coming", and are
  // no links here (the menu lists each one, marked "Not ready"); in staging and production
  // they are not named at all (step 2.140, server/releases.ts). Someone left with nothing
  // built (an editor, while Site is not built) is told so, calmly, whether or not what is
  // coming is named beneath (step 2.129): never an empty page.
  const ready = view.areas.filter(isReadyArea);
  const coming = shownHere().unreleased ? view.areas.filter((area) => !isReadyArea(area)) : [];
  const action = mainActions.find(([area]) => ready.includes(area));
  return (
    <main className="staff-home">
      <PageHead
        eyebrow={site.name}
        title={t('admin.home.title')}
        sub={t('admin.home.sub', { league: site.name })}
      >
        {action === undefined ? null : (
          <a
            className="ui-button"
            data-kind="main"
            href={leagueUrl(league, 'admin-area', { area: action[0] })}
          >
            {t(action[1])}
          </a>
        )}
      </PageHead>
      {/* The short set-up, offered while the league is not set up (step 2.269, S-227). */}
      <SetupOffer league={league.slug} />
      {/* What is waiting, today's games, the season's numbers and the first-time list (step 2.129). */}
      {/* A person, a team or a game by name, each only if this person may open it (T-869). */}
      {ready.length === 0 ? null : <AdminSearch view={view} season={asked} />}
      {ready.length === 0 ? null : <AdminHomeBoard view={view} asked={asked} anchors={anchors} />}
      {ready.length === 0 ? null : recent}
      {ready.length === 0 ? null : (
        <section aria-labelledby="staff-home-areas">
          <h2 id="staff-home-areas" className="staff-label">
            {t('admin.home.areas')}
          </h2>
          <ul className="staff-tiles">
            {ready.map((area) => {
              const purpose = purposes[area];
              return (
                <li key={area}>
                  <a className="staff-tile" href={leagueUrl(league, 'admin-area', { area })}>
                    <span className="staff-tile-icon">
                      <StaffIcon name={area} />
                    </span>
                    <span className="staff-tile-words">
                      <span className="staff-tile-name">{t(`admin.area.${area}`)}</span>
                      {purpose === undefined ? null : (
                        <span className="staff-tile-line">{t(purpose)}</span>
                      )}
                    </span>
                  </a>
                </li>
              );
            })}
          </ul>
        </section>
      )}
      {ready.length === 0 ? (
        <EmptyPanel
          title={t('admin.home.nothingYet.title')}
          text={t('admin.home.nothingYet.body', { league: site.name })}
          action={{ href: leagueHomeStayUrl(league), label: t('admin.viewSite') }}
        />
      ) : null}
      {coming.length === 0 ? null : (
        <section aria-labelledby="staff-home-coming" className="staff-coming">
          <h2 id="staff-home-coming" className="staff-label">
            {t('admin.home.coming')}
          </h2>
          <ul>
            {coming.map((area) => (
              <li key={area}>
                <StaffIcon name={area} />
                <span>{t(`admin.area.${area}`)}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </main>
  );
}

/**
 * One area of the admin that has no screen yet: its title and a calm panel that says so,
 * with the way back to the admin's home. "You do not have access" without the area (U-6).
 */
export async function AdminArea({
  league,
  area,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly area: Area;
}) {
  const view = await loadLeaguePage(league, 'admin', area);
  return (
    <main>
      <PageHead title={t(`admin.area.${area}`)} />
      <EmptyPanel
        title={t('admin.notReady.title')}
        text={t('admin.notReady.body')}
        action={{
          href: leagueUrl(view.context.league, 'admin'),
          label: t('admin.backToAdmin'),
        }}
      />
    </main>
  );
}

/**
 * "Not found" inside the admin: a team, a game or an area that is not there. The admin's
 * frame is around it, and its one way on is the admin's home.
 */
export function StaffNotFound({ league }: { readonly league: LeagueAddressee }) {
  return (
    <MessagePage
      title={t('common.notFoundTitle')}
      action={{ href: leagueUrl(league, 'admin'), label: t('admin.backToAdmin') }}
    >
      <p>{t('common.notFound')}</p>
    </MessagePage>
  );
}
