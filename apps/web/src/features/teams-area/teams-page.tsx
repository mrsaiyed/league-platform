// Admin → Teams (step 2.51, P4 §3, P7 §2): the season's teams, and a form to add one.
// Drawn by step 2.103 as a list page: a title, one line of what it is for, and its main
// action ("Add a team") at the top right, which leads to the form; each team a row with
// its shield, its division and one way in; an empty list a calm panel with the action.
import { randomUUID } from 'node:crypto';
import { redirect } from 'next/navigation';
import { leagueUrl, rosterVisibilities, type CommandContext } from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { holdsAcrossLeague, loadLeaguePage } from '../../server/load-league-page.ts';
import { binLinkFor } from '../bin-area/index.ts';
import { divisionsAddress } from '../divisions-area/index.ts';
import { schoolPlacesUrl } from '../school-places/index.ts';
import { startSeasonAddress } from '../season-settings/index.ts';
import { chooseSeason } from '../stats-pages/index.ts';
import { ArchivedSeasonNotice } from '../staff/index.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { ListForm, takeNotice } from '../list-forms/index.ts';
import { answerQueryOf, teamsListThing } from './answer-notice.ts';
import { createTeamAction } from './actions.ts';
import { Notice, Section, Swatch } from './parts.tsx';
import { askedSeason, chooseTeamsSeason, namesPrograms, teamsOfSeasonUrl } from './teams-season.ts';

/** Where "Add a team" leads: the form's own place on the page. */
const addTeamAnchor = 'add-team';

export async function TeamsPage({
  league,
  query: address,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const view = await loadLeaguePage(league, 'admin', 'teams');
  const here = view.context.league;
  const web = await webPorts();
  const ports = web.adminTeams;
  const context = commandContextOf(view.context);
  // The season the admin frame's `?season=` names, among those whose teams this person
  // may manage (step 2.293, T-928): a league of several programs has one per program.
  const seasons = await ports.seasons(context);
  const asked = askedSeason(address);
  const choice = chooseTeamsSeason(seasons, asked);
  const season = choice.kind === 'season' ? choice.season : undefined;
  // With none asked, the frame's picker names the first current season of all it lists,
  // which for an admin limited to one program may be another's: the address is sent on to
  // the one shown, so the picker and the list agree (fix 1). Before any notice is taken.
  if (asked === undefined && season !== undefined) {
    const listed = await web.scheduleAdmin.seasonsOf(here.id, await web.accessOf(context));
    if (chooseSeason(listed, undefined)?.id !== season.id) {
      redirect(teamsOfSeasonUrl(here, season.slug));
    }
  }
  const binLink = await binLinkFor(here, context, 'teams');
  // A removed team's answer, taken once, never from the address (T-435).
  const query = answerQueryOf(await takeNotice(context, 'teams', teamsListThing), teamsListThing);
  // An archived or suspended league (step 2.167, U-9): said once under the banner, and no
  // form the server would refuse.
  const locked = leagueLocked(here.status);
  return (
    <main className="admin-teams">
      <PageHead
        title={t('admin.area.teams')}
        sub={season === undefined ? undefined : t('adminTeams.seasonLine', { season: season.name })}
      >
        {season === undefined || season.archived || locked ? null : (
          <a className="ui-button" data-kind="main" data-icon="plus" href={`#${addTeamAnchor}`}>
            {t('adminTeams.create.title')}
          </a>
        )}
      </PageHead>
      {season === undefined ? null : (
        <p>
          <a href={schoolPlacesUrl(here, season.slug)}>{t('adminTeams.places.link')}</a>
          {/* The way to the season's divisions by distance (step 2.362), for one who may
              open Season settings. */}
          {view.areas.includes('season') ? (
            <>
              {' · '}
              <a data-divisions-link="" href={divisionsAddress(here, season.slug)}>
                {t('adminTeams.places.divisionsLink')}
              </a>
            </>
          ) : null}
        </p>
      )}
      {binLink === undefined ? null : (
        <p>
          <a href={binLink}>{t('admin.bin.link.teamsPeople')}</a>
        </p>
      )}
      <Notice
        query={query}
        binHref={leagueUrl(here, 'admin-area', { area: 'settings', subpath: ['bin'] })}
        peopleHref={
          view.areas.includes('people')
            ? leagueUrl(here, 'admin-area', { area: 'people' })
            : undefined
        }
      />
      {choice.kind === 'not-yours' ? (
        <EmptyPanel
          text={t('adminTeams.notYourSeason')}
          action={{
            href: leagueUrl(here, 'admin-area', { area: 'teams' }),
            label: t('adminTeams.notYourSeason.back'),
          }}
        />
      ) : season === undefined && locked ? (
        <EmptyPanel text={t('adminTeams.noSeason')} />
      ) : season === undefined ? (
        <EmptyPanel
          text={t('adminTeams.noSeason')}
          action={{ href: startSeasonAddress(here), label: t('seasonSettings.start.open') }}
        />
      ) : (
        await Body({
          league: here,
          context,
          seasonId: season.id,
          seasonSlug: season.slug,
          programName: namesPrograms(seasons) ? season.programName : undefined,
          archived: season.archived,
          locked,
          seasonName: season.name,
          // S-259, T-889: only the whole league's admins may add a team kept to its staff;
          // an admin limited to one program is not offered the choice: its team starts shown.
          mayKeepRoster: await holdsAcrossLeague('teams.manage'),
        })
      )}
    </main>
  );
}

async function Body({
  league,
  context,
  seasonId,
  seasonSlug,
  programName,
  archived,
  locked,
  seasonName,
  mayKeepRoster,
}: {
  readonly league: { readonly id: string; readonly slug: string };
  /** The session's: the reads answer only someone who may manage the season's teams. */
  readonly context: CommandContext;
  readonly seasonId: string;
  /** Its `?season=`, kept in the add-team form's own address (step 2.293). */
  readonly seasonSlug: string;
  /** The season's program, said when this person manages more than one (S-288). */
  readonly programName: string | undefined;
  /** An archived season (O-12): its teams are listed, with no form that would be refused. */
  readonly archived: boolean;
  /** An archived or suspended league (step 2.167): no form either, said under the banner. */
  readonly locked: boolean;
  readonly seasonName: string;
  /** Whether the add-team form offers "Roster on the public site" (S-259). */
  readonly mayKeepRoster: boolean;
}) {
  const ports = (await webPorts()).adminTeams;
  const [teams, divisions] = await Promise.all([
    ports.teams(context, seasonId),
    ports.divisions(context, seasonId),
  ]);
  const divisionName = (id: string | null) => divisions.find((d) => d.id === id)?.name;
  return (
    <>
      {archived ? <ArchivedSeasonNotice season={seasonName} /> : null}
      {programName === undefined ? null : (
        <p className="staff-quiet" data-teams-program="" dir="auto">
          {t('adminTeams.programLine', { program: programName })}
        </p>
      )}
      {teams.length === 0 ? (
        archived || locked ? (
          <EmptyPanel text={t('adminTeams.none')} />
        ) : (
          <EmptyPanel
            text={t('adminTeams.none')}
            action={{ href: `#${addTeamAnchor}`, label: t('adminTeams.create.title') }}
          />
        )
      ) : (
        <ul className="staff-rows">
          {teams.map((team) => {
            const division = divisionName(team.divisionId);
            return (
              // The link is the team's name alone and covers the whole row (staff.css).
              <li key={team.id} className="staff-row" data-team-row={team.id}>
                <Swatch team={team} size="small" />
                <span className="staff-row-words">
                  <a
                    className="staff-row-link"
                    href={leagueUrl(league, 'admin-area', { area: 'teams', subpath: [team.id] })}
                    dir="auto"
                  >
                    {team.name}
                  </a>
                  {division === undefined ? null : (
                    <span className="staff-row-facts" dir="auto">
                      {division}
                    </span>
                  )}
                  {team.left ? (
                    <span className="staff-row-facts" data-team-left-mark={team.id}>
                      {t('adminTeams.leftMark')}
                    </span>
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {archived || locked ? null : (
        <div id={addTeamAnchor} className="admin-add-team">
          <Section title={t('adminTeams.create.title')}>
            {/* Refused, every box keeps what was typed and the wrong one is marked, with its
                sentence beside it (step 2.155; ../list-forms). */}
            <ListForm
              action={createTeamAction}
              permalink={`${teamsOfSeasonUrl(league, seasonSlug)}#${addTeamAnchor}`}
              // The season the form was drawn for (step 2.293): the team is added to it, if
              // the teams command finds this person may manage its program's teams.
              hidden={{ league: league.slug, season: seasonId, [requestTokenField]: randomUUID() }}
              fields={[
                {
                  kind: 'text',
                  name: 'name',
                  label: t('adminTeams.field.name'),
                  value: '',
                  required: true,
                  maxLength: 120,
                },
                {
                  kind: 'text',
                  name: 'shortName',
                  label: t('adminTeams.field.shortName'),
                  value: '',
                  maxLength: 60,
                  help: t('adminTeams.field.shortNameHint'),
                },
                {
                  kind: 'color',
                  name: 'color',
                  label: t('adminTeams.field.color'),
                  value: null,
                  ownName: 'useOwnColors',
                  noneLabel: t('adminTeams.field.noTeamColor'),
                  thisLabel: t('adminTeams.field.thisColor'),
                  fromLogo: {
                    label: t('adminTeams.field.logo'),
                    hint: t('adminTeams.field.logoHint'),
                    offered: t('adminTeams.field.logoOffered'),
                    none: t('adminTeams.field.logoNoColor'),
                    unreadable: t('adminTeams.field.logoUnreadable'),
                  },
                },
                {
                  kind: 'select',
                  name: 'divisionId',
                  label: t('adminTeams.field.division'),
                  value: '',
                  required: false,
                  options: [
                    { value: '', label: t('adminTeams.noDivision') },
                    ...divisions.map((division) => ({ value: division.id, label: division.name })),
                  ],
                },
                ...(mayKeepRoster
                  ? [
                      {
                        kind: 'select' as const,
                        name: 'rosterVisibility',
                        label: t('adminTeams.field.rosterVisibility'),
                        value: 'shown',
                        help: t('adminTeams.rosterShown.about'),
                        options: rosterVisibilities.map((choice) => ({
                          value: choice,
                          label: t(`adminTeams.rosterShown.${choice}`),
                        })),
                      },
                    ]
                  : []),
              ]}
              button={t('adminTeams.create.submit')}
              kind="main"
              label={t('adminTeams.create.title')}
              name="create-team"
            />
          </Section>
        </div>
      )}
    </>
  );
}
