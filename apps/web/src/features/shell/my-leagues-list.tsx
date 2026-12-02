import {
  adminAreaPermissions,
  leagueUrl,
  rolePermissions,
  type LeagueMembership,
  type LeagueStatus,
  type MyLeague,
} from '@srleagues/core';
import { EmptyPanel } from '@srleagues/ui';
import type { ReactNode } from 'react';
import { t, type TextKey } from '../../server/messages.ts';

const membershipWords: Readonly<Record<LeagueMembership, TextKey>> = {
  owner: 'role.owner',
  admin: 'role.admin',
  registrar: 'role.registrar',
  scheduler: 'role.scheduler',
  editor: 'role.editor',
  scorekeeper: 'role.scorekeeper',
  club_admin: 'role.club_admin',
  coach: 'role.coach',
  captain: 'role.captain',
  'on-a-team': 'account.role.on-a-team',
};

/** What a person is in one league, in words: "Owner, Scheduler". */
export function membershipsInWords(memberships: readonly LeagueMembership[]): string {
  return memberships.map((m) => t(membershipWords[m])).join(', ');
}

/**
 * Whether one of these memberships opens an area of the admin (P4 §3–4): the owner always;
 * a role when it holds a permission of some area, as the admin's own gate asks
 * (openAdminAreas). Coaches, captains and players have no area: their tools are elsewhere.
 */
export function runsSomething(memberships: readonly LeagueMembership[]): boolean {
  return memberships.some(
    (m) =>
      m === 'owner' ||
      (m !== 'on-a-team' &&
        Object.values(adminAreaPermissions).some((needed) =>
          needed.some((permission) => rolePermissions[m].includes(permission)),
        )),
  );
}

const stateWords: Readonly<Record<LeagueStatus, TextKey>> = {
  draft: 'account.leagues.state.draft',
  live: 'account.leagues.state.live',
  archived: 'account.leagues.state.archived',
  suspended: 'account.leagues.state.suspended',
};

// A sport's name in words; a sport this list has no words for yet is shown by its key,
// which is data, not interface text (step 2.290 makes sports data).
const sportWords: Readonly<Record<string, TextKey>> = {
  basketball: 'account.sport.basketball',
};

/** A league's sports in words: "Basketball". */
export function sportsInWords(sports: readonly string[]): string {
  return sports
    .map((sport) => (Object.hasOwn(sportWords, sport) ? t(sportWords[sport] as TextKey) : sport))
    .join(', ');
}

/** The groups of the account page's list (step 2.292), owner first. */
export type LeagueGroup = 'owner' | 'staff' | 'member';

/**
 * Which group a league is in on the account page: the leagues the person owns, then those
 * they help run (an area of the admin is open to them), then the rest (a coach, a captain,
 * a player).
 */
export function groupOf(league: MyLeague): LeagueGroup {
  if (league.memberships.includes('owner')) return 'owner';
  return league.adminAreas.length > 0 ? 'staff' : 'member';
}

const groupOrder: readonly LeagueGroup[] = ['owner', 'staff', 'member'];

/** `leagues` in the account page's groups, owner first, each in the list's own order. */
export function leagueGroups<L extends MyLeague>(
  leagues: readonly L[],
): readonly { readonly group: LeagueGroup; readonly leagues: readonly L[] }[] {
  return groupOrder
    .map((group) => ({ group, leagues: leagues.filter((league) => groupOf(league) === group) }))
    .filter((found) => found.leagues.length > 0);
}

/** One league of the person's lists (MyLeaguesList), with its sport and state when given. */
function LeagueEntry({
  league,
  sports,
}: {
  readonly league: MyLeague;
  readonly sports: readonly string[] | undefined;
}) {
  return (
    <li data-my-league={league.slug}>
      <a className="ui-button" href={leagueUrl(league, 'home')} dir="auto">
        {league.name}
      </a>
      <span>{membershipsInWords(league.memberships)}</span>
      {sports === undefined ? null : (
        <span data-league-facts="" data-league-state={league.status}>
          {sports.length === 0 ? null : <span dir="auto">{sportsInWords(sports)}</span>}
          <span>{t(stateWords[league.status])}</span>
        </span>
      )}
      {runsSomething(league.memberships) ? (
        <a className="ui-button" data-kind="quiet" href={leagueUrl(league, 'admin')}>
          {t('account.leagueAdmin')}
        </a>
      ) : null}
      <a
        className="ui-button"
        data-kind="quiet"
        data-leave-league={league.slug}
        href={leagueUrl(league, 'leave')}
      >
        {t('account.leave.fromList')}
      </a>
    </li>
  );
}

const groupWords: Readonly<Record<LeagueGroup, TextKey>> = {
  owner: 'account.leagues.group.owner',
  staff: 'account.leagues.group.staff',
  member: 'account.leagues.group.member',
};

/**
 * The account page's list of the person's leagues (step 2.292, P6): grouped by role, the
 * leagues they own first, each with its sport and whether it is a draft or published, and
 * then `startALeague`, the slot step 2.289's "Start a league" is drawn in when it is on
 * (nothing until that step lands). With none, it says what will appear here.
 */
export function AccountLeaguesList({
  leagues,
  startALeague = null,
}: {
  readonly leagues: readonly (MyLeague & { readonly sports: readonly string[] })[];
  /** Step 2.289's "Start a league", drawn after the groups; null leaves the slot empty. */
  readonly startALeague?: ReactNode;
}) {
  return (
    <>
      {leagues.length === 0 ? <EmptyPanel text={t('account.leaguesEmpty')} /> : null}
      {leagueGroups(leagues).map(({ group, leagues: inGroup }) => (
        <section key={group} data-league-group={group}>
          <h3>{t(groupWords[group])}</h3>
          <ul className="ui-card-grid my-leagues">
            {inGroup.map((league) => (
              <LeagueEntry key={league.leagueId} league={league} sports={league.sports} />
            ))}
          </ul>
        </section>
      ))}
      {startALeague}
    </>
  );
}

/**
 * The leagues a signed-in person belongs to, each a link to its home with their role in it
 * (P2 lines 67 and 71): on the front page (the account page groups them, AccountLeaguesList). Only leagues they may see
 * reach it (core's myLeagues, record 066). With none, it says what will appear here. Built
 * from the shared pieces (a grid of entries, each a button-sized link) until step 2.102.
 * Beside a league they help run, "Admin" opens its admin (step 2.194's walk: the league's
 * name opens its public home, and the admin was found only behind the menu). Beside every
 * league, "Leave this league" opens its leave page (step 2.133 part 3, R-17), drawn under
 * "Admin" when both are there (form-card-css.ts).
 */
export function MyLeaguesList({ leagues }: { readonly leagues: readonly MyLeague[] }) {
  if (leagues.length === 0) return <EmptyPanel text={t('account.leaguesEmpty')} />;
  return (
    <ul className="ui-card-grid my-leagues">
      {leagues.map((league) => (
        <LeagueEntry key={league.leagueId} league={league} sports={undefined} />
      ))}
    </ul>
  );
}
