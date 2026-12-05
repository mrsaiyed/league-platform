// Admin → People (step 2.50; P4 §3, P6 §4): everyone in the league in one list, on a team
// or not (the players of a team in the bin too), searched by name, fifty to a page; each
// person's name leads to their own record, where their details are fixed and their league
// record is removed. Someone new is added here by hand, with a name only, on no team.
// Drawn as the admin's list pages are (step 2.103): a title, one line of what it is for,
// the main action at the top right ("Add a person", which leads to the form), each person
// a row with one way in, and an empty list a calm panel with the action.
//
// The list shows names only. A person's contact email, birth date and whether they are a
// child are on their own page, and only for a role that may see them (R-16).
import { allows, leagueScope, leagueUrl, type AdminArea } from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { redirect } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestTokenField } from '../../server/same-request.ts';
import { noticeHolderOf, savedNoticesHere } from '../../server/saved-notice.ts';
import { StaffField, StaffNotice } from '../staff/index.ts';
import { addPersonAction, putBackPersonAction, searchPeopleAction } from './actions.ts';
import { addPersonAnchor } from './anchors.ts';
import { personFormWords } from './form-words.ts';
import { peopleAskOf, peoplePageSize, readPeopleList, type PeopleAsk } from './people-view.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import { PersonForm } from './person-form.tsx';
import { notPutBackText } from './refusal-text.ts';
import { TableReviewList, tableReviewNoticeText } from './table-review-list.tsx';
import { currentTeamsByPerson, type TeamsByPerson } from './teams-of-people.ts';

const area: AdminArea = 'people';

export async function PeoplePage({
  league,
  query,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const view = await loadLeaguePage(league, 'admin', area);
  const here = view.context.league;
  const context = commandContextOf(view.context);
  const ports = await webPorts();
  const ask = peopleAskOf(query);
  const [list, holder, teamsByPerson] = await Promise.all([
    readPeopleList(context, ask, ports.adminPeople.deps),
    ports.accessOf(context),
    currentTeamsByPerson(context),
  ]);
  // The private boxes of the add form only for a role that may set them: the same rule the
  // people commands use (league-wide people.read_sensitive, R-16).
  const locked = leagueLocked(here.status);
  const mayEnterPrivate =
    holder !== undefined && allows(holder, 'people.read_sensitive', leagueScope);
  const noticeHolder = noticeHolderOf(context);
  const notice =
    noticeHolder === undefined ? undefined : await savedNoticesHere().take(noticeHolder, 'people');
  const listUrl = leagueUrl(here, 'admin-area', { area });
  // An address that holds an email (typed in by hand) is sent on to the clean one, which
  // says why under the box; so is a search the action turned away.
  if (ask.emailRefused) {
    if (noticeHolder !== undefined) {
      await savedNoticesHere().leave(noticeHolder, {
        screen: 'people',
        thing: '',
        said: 'email-not-searched',
      });
    }
    redirect(listUrl);
  }
  const emailRefused = notice?.said === 'email-not-searched';
  // A name carried from an empty search into the add form: its first word the first name.
  const typedToAdd = query['add'];
  const [firstWord = '', ...rest] = (typeof typedToAdd === 'string' ? typedToAdd : '')
    .trim()
    .slice(0, 100)
    .split(/\s+/);
  const toAdd = firstWord.includes('@')
    ? { firstName: '', lastName: '' }
    : { firstName: firstWord, lastName: rest.join(' ') };
  const noEmailId = 'people-search-no-email';
  const pageUrl = (page: number) =>
    leagueUrl(here, 'admin-area', {
      area,
      query: {
        ...(ask.search === undefined ? {} : { q: ask.search }),
        ...(ask.tickedButGrown ? { ticked: 'grown' } : {}),
        ...(ask.walkUps ? { added: 'table' } : {}),
        ...(page === 1 ? {} : { page: String(page) }),
      },
    });

  return (
    <main className="admin-teams">
      <PageHead title={t('admin.area.people')} sub={t('adminPeople.sub')}>
        {locked ? null : (
          // Locked, the add form is not drawn, so no button points at it.
          <a className="ui-button" data-kind="main" data-icon="plus" href={`#${addPersonAnchor}`}>
            {t('adminPeople.add.title')}
          </a>
        )}
      </PageHead>
      {notice?.said === 'removed' ? (
        // The way back from one wrong tap, right where it is said (A-5).
        <StaffNotice kind="removed" data={{ 'data-removed': notice.thing }}>
          <p>
            {notice.name === undefined
              ? t('adminPeople.removed.unnamed')
              : t('adminPeople.removed', { name: notice.name })}
          </p>
          {locked ? null : (
            <form action={putBackPersonAction}>
              <input type="hidden" name="league" value={here.slug} />
              <input type="hidden" name="personId" value={notice.thing} />
              <input type="hidden" name={requestTokenField} value={crypto.randomUUID()} />
              <button type="submit" className="ui-button">
                {notice.name === undefined
                  ? t('adminPeople.putBack.submit')
                  : t('adminPeople.putBack.submitNamed', { name: notice.name })}
              </button>
            </form>
          )}
        </StaffNotice>
      ) : null}
      {notice === undefined ? null : (
        <NotPutBack said={notPutBackText(notice.said, notice.name)} thing={notice.thing} />
      )}
      {notice === undefined ? null : (
        <WalkUpReviewed
          said={tableReviewNoticeText(notice.said, notice.name)}
          thing={notice.thing}
        />
      )}

      <section className="staff-panel admin-team-part">
        {/* Posted, so an email address typed here never rides in an address: the action
            sends a name on to the list's address, and an email to its clean one. */}
        <form action={searchPeopleAction} role="search" className="staff-form">
          <input type="hidden" name="league" value={here.slug} />
          <StaffField label={t('adminPeople.search.label')}>
            <input
              name="q"
              type="search"
              maxLength={100}
              autoComplete="off"
              defaultValue={ask.search ?? ''}
              {...(emailRefused ? { 'aria-describedby': noEmailId } : {})}
            />
          </StaffField>
          <p className="staff-buttons">
            <button type="submit" className="ui-button">
              {t('adminPeople.search.submit')}
            </button>
            {ask.search === undefined && !ask.emailRefused ? null : (
              <a className="ui-button" data-kind="quiet" href={listUrl}>
                {t('adminPeople.search.clear')}
              </a>
            )}
          </p>
        </form>
        {emailRefused ? (
          <p id={noEmailId} className="ui-notice" role="status">
            {t('adminPeople.search.noEmail')}
          </p>
        ) : null}
        {/* Step 2.146: who is ticked as a child but 18 or over by birth date, to untick, and
            (S-136 as amended in its fix round) who was added at a scorer's table with no age,
            shown as a child until marked. Ages are private (R-16): offered only to a role
            that may see them. */}
        {!mayEnterPrivate ? null : ask.tickedButGrown || ask.walkUps ? (
          <p
            className="ui-notice"
            role="status"
            data-finder={ask.tickedButGrown ? 'ticked-grown' : 'walk-ups'}
          >
            {t(ask.tickedButGrown ? 'adminPeople.tickedGrown.on' : 'adminPeople.walkUps.on')}{' '}
            <a href={listUrl}>{t('adminPeople.search.clear')}</a>
          </p>
        ) : (
          <p className="staff-buttons">
            <a
              className="ui-button"
              data-kind="quiet"
              data-finder="ticked-grown"
              href={leagueUrl(here, 'admin-area', { area, query: { ticked: 'grown' } })}
            >
              {t('adminPeople.tickedGrown.link')}
            </a>
            <a
              className="ui-button"
              data-kind="quiet"
              data-finder="walk-ups"
              href={leagueUrl(here, 'admin-area', { area, query: { added: 'table' } })}
            >
              {t('adminPeople.walkUps.link')}
            </a>
          </p>
        )}
      </section>

      {/* Step 2.71: the players added at a scorer's table who wait for review (S-6). */}
      {/* An archived or suspended league (step 2.167): no review or add form, which the
          server would refuse; the frame says why once. */}
      {ask.walkUps && !locked ? <TableReviewList context={context} league={here} /> : null}

      <List
        ask={ask}
        list={list}
        league={here}
        pageUrl={pageUrl}
        addUrl={(name) => leagueUrl(here, 'admin-area', { area, query: { add: name } })}
        locked={locked}
        teamsByPerson={teamsByPerson}
      />

      {locked ? null : (
        <div id={addPersonAnchor} className="admin-add-team">
          <section className="staff-panel admin-team-part">
            <h2>{t('adminPeople.add.title')}</h2>
            <PersonForm
              action={addPersonAction}
              permalink={`${listUrl}#${addPersonAnchor}`}
              hidden={{ league: here.slug, [requestTokenField]: crypto.randomUUID() }}
              values={toAdd}
              privateDetails={
                mayEnterPrivate ? { contactEmail: '', birthDate: '', child: '' } : undefined
              }
              today={(await ports.publicSchedule.clockOf(here.id)).today}
              words={personFormWords(t('adminPeople.add.submit'))}
            />
          </section>
        </div>
      )}
    </main>
  );
}

function List({
  ask,
  list,
  league,
  pageUrl,
  addUrl,
  locked,
  teamsByPerson,
}: {
  /** The list with the add form holding this name ("or add them" under a search). */
  readonly addUrl: (name: string) => string;
  readonly ask: PeopleAsk;
  readonly list: Awaited<ReturnType<typeof readPeopleList>>;
  /** Locked (archived or suspended): no way to the add form, which is not drawn. */
  readonly locked: boolean;
  readonly league: { readonly id: string; readonly slug: string };
  readonly pageUrl: (page: number) => string;
  /** Each person's teams this season, written beside the name: two Jon Smiths told apart. */
  readonly teamsByPerson: TeamsByPerson;
}) {
  // A read that fails is said as such, never drawn as an empty league.
  if (!list.ok) return <StaffNotice kind="refused">{t('adminPeople.readFailed')}</StaffNotice>;
  if (list.rows.length === 0) {
    if (ask.tickedButGrown && ask.page === 1) {
      return <EmptyPanel text={t('adminPeople.tickedGrown.none')} />;
    }
    if (ask.walkUps && ask.page === 1) {
      return <EmptyPanel text={t('adminPeople.walkUps.none')} />;
    }
    return ask.search === undefined && ask.page === 1 ? (
      <EmptyPanel
        text={t('adminPeople.empty')}
        action={
          locked ? undefined : { href: `#${addPersonAnchor}`, label: t('adminPeople.add.title') }
        }
      />
    ) : ask.page > 1 ? (
      // Past the end (an old link, ?page=999): the way back to the first page.
      <EmptyPanel
        text={t('adminPeople.list.pastEnd')}
        action={{ href: pageUrl(1), label: t('adminPeople.list.first') }}
      />
    ) : (
      // Nobody of that name: "Add …" carries what was typed into the add form.
      <EmptyPanel
        text={t('adminPeople.noMatch')}
        action={
          locked
            ? undefined
            : {
                href: `${addUrl(ask.search ?? '')}#${addPersonAnchor}`,
                label: t('adminPeople.noMatch.add', { name: ask.search ?? '' }),
              }
        }
      />
    );
  }
  const from = (ask.page - 1) * peoplePageSize + 1;
  const pager =
    ask.page === 1 && !list.more ? null : (
      <p className="staff-buttons">
        {ask.page === 1 ? null : (
          <a className="ui-button" data-kind="quiet" href={pageUrl(ask.page - 1)}>
            {t('adminPeople.list.previous', { count: peoplePageSize })}
          </a>
        )}
        {list.more ? (
          <a className="ui-button staff-apart" data-kind="quiet" href={pageUrl(ask.page + 1)}>
            {t('adminPeople.list.next', { count: peoplePageSize })}
          </a>
        ) : null}
      </p>
    );
  return (
    <>
      {/* How many, and which page: the list's own count line, with the pager above it too. */}
      <p className="staff-quiet" data-list-count="true">
        {list.more || ask.page > 1
          ? t('adminPeople.list.range', {
              page: String(ask.page),
              from: String(from),
              to: String(from + list.rows.length - 1),
            })
          : t.plural('adminPeople.list.count', list.rows.length)}
      </p>
      {pager}
      <ul className="staff-rows" aria-label={t('adminPeople.list.label')}>
        {list.rows.map((person) => (
          // The link is the person's name alone and covers the whole row (staff.css).
          <li key={person.id} className="staff-row" data-person={person.id}>
            <span className="staff-row-words">
              <a
                className="staff-row-link"
                href={leagueUrl(league, 'admin-area', { area, subpath: [person.id] })}
                dir="auto"
              >
                {person.name}
              </a>
              {person.showAs === undefined ? null : (
                <span className="staff-quiet" data-show-as-of={person.id}>
                  {person.showAs}
                </span>
              )}
              <span className="staff-quiet" data-teams-of={person.id}>
                {teamsLineOf(teamsByPerson.get(person.id))}
              </span>
            </span>
          </li>
        ))}
      </ul>
      {pager}
    </>
  );
}

/** "Falcons, Herons" or "No team this season", beside a name. */
export function teamsLineOf(teams: readonly { readonly name: string }[] | undefined): string {
  return teams === undefined || teams.length === 0
    ? t('adminPeople.list.noTeam')
    : teams.map((team) => team.name).join(', ');
}

/** "Put them back" refused, said at the top of the list (refusal-text.ts). */
function NotPutBack({
  said,
  thing,
}: {
  readonly said: string | undefined;
  readonly thing: string;
}) {
  return said === undefined ? null : (
    <StaffNotice kind="refused" data={{ 'data-not-put-back': thing }}>
      {said}
    </StaffNotice>
  );
}

/** A walk-up confirmed or sent to the bin from the review list, said once (step 2.71). */
function WalkUpReviewed({
  said,
  thing,
}: {
  readonly said: string | undefined;
  readonly thing: string;
}) {
  return said === undefined ? null : (
    <p className="ui-notice" role="status" data-walk-up-reviewed={thing}>
      {said}
    </p>
  );
}
