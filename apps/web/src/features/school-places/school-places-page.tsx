// Admin → Teams → Where schools are (step 2.354, S-416): the front door to divisions by
// place. Every school with a team in the season, and every team in no school, with its
// place to fill in down the page, or a pasted list; it says how many have a place. A
// school's place is given once for all its teams (S-415). Staff only (S-405): the read
// answers only those who manage the season's teams; nothing here is on a public page.
import { leagueUrl, listSchoolPlaces, type LoneTeamPlace, type SchoolPlace } from '@srleagues/core';
import { EmptyPanel, PageHead } from '@srleagues/ui';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { leagueLocked } from '../../server/league-locked.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { askedSeason, chooseTeamsSeason } from '../teams-area/index.ts';
import { pasteSchoolPlacesAction, saveSchoolPlaceAction } from './actions.ts';
import { PasteForm, PlaceRowForm, type PlaceFormWords } from './place-forms.tsx';

/** A school has a place when its own was found; a team in no school, when it has any. */
export function placedCount(
  schools: readonly SchoolPlace[],
  loneTeams: readonly LoneTeamPlace[],
): { readonly placed: number; readonly total: number } {
  const placed =
    schools.filter((s) => s.place?.point != null).length +
    loneTeams.filter((team) => team.from !== null).length;
  return { placed, total: schools.length + loneTeams.length };
}

function keptLine(text: string | null, from: LoneTeamPlace['from'], gym: string | null): string {
  if (from === 'venue' && gym !== null) return t('adminTeams.places.atGym', { gym });
  return text === null ? t('adminTeams.places.none') : t('adminTeams.places.found', { text });
}

export async function SchoolPlacesPage({
  league,
  query,
}: {
  readonly league: string;
  readonly query: Readonly<Record<string, string | string[] | undefined>>;
}) {
  const view = await loadLeaguePage(league, 'admin', 'teams');
  const here = view.context.league;
  const { adminTeams: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const choice = chooseTeamsSeason(await ports.seasons(context), askedSeason(query));
  const season = choice.kind === 'season' ? choice.season : undefined;
  const teamsHref = leagueUrl(here, 'admin-area', { area: 'teams' });
  const listed =
    season === undefined
      ? undefined
      : await listSchoolPlaces(context, { seasonId: season.id }, ports.deps);
  const readOnly = season === undefined || season.archived || leagueLocked(here.status);
  const words: PlaceFormWords = {
    save: t('adminTeams.places.save'),
    pick: t('adminTeams.places.pick'),
    usePick: t('adminTeams.places.usePick'),
    saveAction: saveSchoolPlaceAction,
  };
  return (
    <main className="admin-teams school-places">
      <PageHead title={t('adminTeams.places.title')} sub={t('adminTeams.places.sub')} />
      <p>
        <a href={teamsHref}>{t('adminTeams.places.back')}</a>
      </p>
      {listed === undefined || !listed.ok ? (
        <EmptyPanel
          text={t('adminTeams.noSeason')}
          action={{ href: teamsHref, label: t('adminTeams.places.back') }}
        />
      ) : (
        (() => {
          const { schools, loneTeams } = listed.value;
          const { placed, total } = placedCount(schools, loneTeams);
          return (
            <>
              <p data-places-count="">{t.plural('adminTeams.places.count', total, { placed })}</p>
              {total === 0 ? <EmptyPanel text={t('adminTeams.places.empty')} /> : null}
              {schools.length === 0 ? null : (
                <section aria-labelledby="places-schools">
                  <h2 id="places-schools">{t('adminTeams.places.schools')}</h2>
                  <ul className="school-places-list">
                    {schools.map((school) => (
                      <li key={school.clubId} data-place-school={school.name}>
                        <h3>{school.name}</h3>
                        <p>{t('adminTeams.places.itsTeams', { teams: school.teams.join(', ') })}</p>
                        <p data-place-kept="">{keptLine(school.place?.text ?? null, null, null)}</p>
                        {readOnly ? null : (
                          <PlaceRowForm
                            hidden={{
                              league: here.slug,
                              seasonId: season?.id ?? '',
                              kind: 'club',
                              id: school.clubId,
                              version: String(school.version),
                              homeVenueId: '',
                            }}
                            label={t('adminTeams.places.field', { name: school.name })}
                            current={school.place?.text ?? ''}
                            words={words}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {loneTeams.length === 0 ? null : (
                <section aria-labelledby="places-lone">
                  <h2 id="places-lone">{t('adminTeams.places.lone')}</h2>
                  <ul className="school-places-list">
                    {loneTeams.map((team) => (
                      <li key={team.teamId} data-place-team={team.name}>
                        <h3>
                          <a
                            href={leagueUrl(here, 'admin-area', {
                              area: 'teams',
                              subpath: [team.teamId],
                            })}
                          >
                            {team.name}
                          </a>
                        </h3>
                        <p data-place-kept="">
                          {keptLine(team.own?.text ?? null, team.from, team.homeVenueName)}
                        </p>
                        {readOnly ? null : (
                          <PlaceRowForm
                            hidden={{
                              league: here.slug,
                              seasonId: season?.id ?? '',
                              kind: 'team',
                              id: team.teamId,
                              version: String(team.version),
                              homeVenueId: team.homeVenueId ?? '',
                            }}
                            label={t('adminTeams.places.field', { name: team.name })}
                            current={team.own?.text ?? ''}
                            words={words}
                          />
                        )}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {readOnly || total === 0 || season === undefined ? null : (
                <section aria-labelledby="places-paste">
                  <h2 id="places-paste">{t('adminTeams.places.paste.title')}</h2>
                  <PasteForm
                    league={here.slug}
                    seasonId={season.id}
                    words={{
                      ...words,
                      label: t('adminTeams.places.paste.label'),
                      hint: t('adminTeams.places.paste.hint'),
                      submit: t('adminTeams.places.paste.submit'),
                      unsaved: t('adminTeams.places.paste.unsaved'),
                      pasteAction: pasteSchoolPlacesAction,
                    }}
                  />
                </section>
              )}
            </>
          );
        })()
      )}
    </main>
  );
}
