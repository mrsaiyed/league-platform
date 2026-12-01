// The admin home's search box (step 2.129, T-869): a person, a team or a game by name.
// A plain GET form, so it works with scripts off and the words stay in the box on the
// answer page; the read (core's searchByName) gives each person only what they may read,
// and every answer links to its screen by the one address helper (T-34).
import { leagueUrl, searchByName, type LeagueAddressee } from '@srleagues/core';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { gameWhenText } from '../../server/game-when.ts';
import type { LeagueView } from '../../server/league-gate.ts';
import { locale, t } from '../../server/messages.ts';
import { StaffField } from './pieces.tsx';

/** The longest words the box sends (the read refuses more). */
const searchMaxLength = 100;

export async function AdminSearch({
  view,
  words,
  season,
}: {
  readonly view: LeagueView;
  /** The `?q=` of the home's address, if any. */
  readonly words: string | undefined;
  /** The `?season=` of the home's address, kept for the season picker. */
  readonly season: string | undefined;
}) {
  const league: LeagueAddressee = view.context.league;
  const asked = (words ?? '').trim().slice(0, searchMaxLength);
  return (
    <section aria-labelledby="staff-home-search" data-admin-search="">
      <h2 id="staff-home-search" className="staff-label">
        {t('admin.home.search.title')}
      </h2>
      <form action={leagueUrl(league, 'admin')} method="get" role="search" className="staff-form">
        {season === undefined ? null : <input type="hidden" name="season" value={season} />}
        <StaffField label={t('admin.home.search.label')}>
          <input
            name="q"
            type="search"
            maxLength={searchMaxLength}
            autoComplete="off"
            defaultValue={asked}
          />
        </StaffField>
        <p className="staff-buttons">
          <button type="submit" className="ui-button">
            {t('admin.home.search.button')}
          </button>
        </p>
      </form>
      {asked === '' ? null : <SearchAnswers view={view} words={asked} />}
    </section>
  );
}

async function SearchAnswers({
  view,
  words,
}: {
  readonly view: LeagueView;
  readonly words: string;
}) {
  const league = view.context.league;
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const [found, clock] = await Promise.all([
    searchByName(context, { words }, ports.adminSearch),
    ports.publicSchedule.clockOf(league.id),
  ]);
  const answer = found.ok ? found.value : { people: [], teams: [], games: [] };
  const times = { locale, timeZone: clock.timeZone };
  if (answer.people.length + answer.teams.length + answer.games.length === 0) {
    return (
      <p className="staff-quiet" role="status" data-search-none="">
        {t('admin.home.search.none', { words })}
      </p>
    );
  }
  return (
    <div role="status" data-search-answers="">
      <p className="staff-quiet">{t('admin.home.search.found', { words })}</p>
      {answer.people.length === 0 ? null : (
        <>
          <h3 className="staff-label">{t('admin.home.search.people')}</h3>
          <ul className="staff-home-list">
            {answer.people.map((p) => (
              <li key={p.id} data-found-person={p.id}>
                <a href={leagueUrl(league, 'admin-area', { area: 'people', subpath: [p.id] })}>
                  {t('admin.home.search.person', { first: p.firstName, last: p.lastName })}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {answer.teams.length === 0 ? null : (
        <>
          <h3 className="staff-label">{t('admin.home.search.teams')}</h3>
          <ul className="staff-home-list">
            {answer.teams.map((team) => (
              <li key={team.id} data-found-team={team.id}>
                <a href={leagueUrl(league, 'admin-area', { area: 'teams', subpath: [team.id] })}>
                  {t('admin.home.search.team', { team: team.name, season: team.seasonName })}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
      {answer.games.length === 0 ? null : (
        <>
          <h3 className="staff-label">{t('admin.home.search.games')}</h3>
          <ul className="staff-home-list">
            {answer.games.map((game) => (
              <li key={game.id} data-found-game={game.id}>
                <a href={leagueUrl(league, 'admin-area', { area: 'games', subpath: [game.id] })}>
                  {t('admin.home.search.game', {
                    home: game.homeTeamName,
                    away: game.awayTeamName,
                    when: gameWhenText(game.startsAt, times),
                    season: game.seasonName,
                  })}
                </a>
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  );
}
