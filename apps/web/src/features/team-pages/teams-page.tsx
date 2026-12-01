import { leagueApiUrl, leagueUrl, publicViewer } from '@srleagues/core';
import { CallBand, EmptyPanel, PageHead, TeamCard as TeamCardPiece } from '@srleagues/ui';
import { teamFill, type DesignDocument } from '@srleagues/site';
import { notFound } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { seasonsOfLeague } from '../../server/league-seasons.ts';
import { siteOfThisRequest } from '../../server/league-site.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { logoAddresses, type LogoAddresses } from '../../server/logos.ts';
import { t } from '../../server/messages.ts';
import { chooseSeason, firstValue, type SearchParams } from '../stats-pages/index.ts';
import { loadTeamCards, type TeamCard } from './build-team.ts';
import { TeamMark } from './my-team-marks.tsx';
import { leagueHomeStayUrl } from './start-page.ts';

/**
 * The season's teams as cards, each one link to its team's page: the emblem and name, the
 * record as the card's one figure, then seed and, where the league has divisions, division.
 * Nothing here reads anything. Given `marks`, the private read's address, each card is
 * marked "Your team" once that read says it is the person's own or the one this device chose
 * (step 2.168); the cards as they arrive are the same for everyone.
 */
export function TeamCards({
  cards,
  colors,
  marks,
  logos,
  rostered,
}: {
  readonly cards: readonly TeamCard[];
  /**
   * The ids of the teams whose page shows people (step 2.232): only their cards say
   * "Roster"; the others say what their page does show. Not given: every card says it.
   */
  readonly rostered?: ReadonlySet<string> | undefined;
  /** The league's kept logos (step 2.274): a team's is drawn in place of its shield. */
  readonly logos?: LogoAddresses | undefined;
  /** The league's design colors: each card's top line wears its team's fitted color. */
  readonly colors: DesignDocument['colors'];
  readonly marks?: string | undefined;
}) {
  // A league with no divisions says nothing about divisions; one that has them says which
  // team has none.
  const hasDivisions = cards.some((card) => card.divisionName !== null);
  const list = (group: readonly TeamCard[], labelledBy?: string) => (
    <ul
      className="ui-card-grid"
      data-layout="teams"
      aria-label={labelledBy === undefined ? t('teams.title') : undefined}
      aria-labelledby={labelledBy}
    >
      {group.map((card) => (
        <li key={card.slug}>
          <TeamCardPiece
            name={card.name}
            href={card.href}
            color={teamFill(card.color, colors)}
            logo={logos?.ofTeam(card.id) ?? null}
            figure={{ label: t('teams.col.record'), value: card.recordText }}
            facts={[
              { key: 'seed', label: t('teams.col.seed'), value: card.seedText },
              ...(hasDivisions
                ? [
                    {
                      key: 'division',
                      label: t('teams.col.division'),
                      value: card.divisionName ?? t('teams.noDivision'),
                    },
                  ]
                : []),
            ]}
            way={
              rostered === undefined || rostered.has(card.id)
                ? t('team.roster')
                : t('teams.wayGames')
            }
            mark={
              <>
                {card.left ? (
                  <p data-team-left={card.slug}>
                    <span className="ui-badge">{t('teams.left')}</span>
                  </p>
                ) : null}
                {marks === undefined ? null : <TeamMark address={marks} slug={card.slug} />}
              </>
            }
          />
        </li>
      ))}
    </ul>
  );
  if (!hasDivisions) return list(cards);
  // A league with divisions shows each under its own small label, as its standings do, in
  // the order the cards came in (a division's teams stand together, by seed).
  const groups: { readonly name: string | null; readonly cards: TeamCard[] }[] = [];
  for (const card of cards) {
    const group = groups.find((g) => g.name === card.divisionName);
    if (group === undefined) groups.push({ name: card.divisionName, cards: [card] });
    else group.cards.push(card);
  }
  return (
    <div className="teams-divisions">
      {groups.map((group, index) => (
        <div key={group.name ?? ''} className="teams-division">
          <p className="ui-eyebrow" id={`teams-division-${index + 1}`} dir="auto">
            {group.name ?? t('teams.noDivision')}
          </p>
          {list(group.cards, `teams-division-${index + 1}`)}
        </div>
      ))}
    </div>
  );
}

/** The ids of `cards`' teams whose roster shows a visitor someone, in one snapshot. */
async function teamsShowingPeople(
  leagueId: string,
  cards: readonly TeamCard[],
): Promise<ReadonlySet<string>> {
  if (cards.length === 0) return new Set();
  const { publicStats } = await webPorts();
  return publicStats.statisticsOf(leagueId, async ({ rosterOf }) => {
    const shown = new Set<string>();
    for (const card of cards) {
      const roster = await rosterOf(card.id, publicViewer(leagueId));
      if (roster.lines.length > 0) shown.add(card.id);
    }
    return shown;
  });
}

/** `/{league}/teams`: every team of the season with its record and seed. */
export async function TeamsPage({
  league,
  search,
}: {
  /** The route's `[league]` value. */
  readonly league: string;
  readonly search: SearchParams;
}) {
  const view = await loadLeaguePage(league, 'site');
  const addressee = view.context.league;
  const { publicStats, logos } = await webPorts();
  const seasons = await seasonsOfLeague(addressee.id);
  const asked = firstValue(search['season']);
  const season = chooseSeason(seasons, asked);
  if (season === undefined && asked !== undefined && asked !== '') return notFound();
  const cards =
    season === undefined
      ? undefined
      : await loadTeamCards(
          publicStats.readStoreOf(addressee.id),
          addressee,
          season,
          season.isCurrent,
        );
  if (season !== undefined && cards === undefined) return notFound();
  const { design } = await siteOfThisRequest(addressee.id, addressee.slug);
  // Which teams' pages show anyone, read as a visitor reads each page, so no card promises
  // a roster its page does not show (step 2.232). Who may see a roster is not decided here.
  const rostered = await teamsShowingPeople(addressee.id, cards ?? []);
  return (
    <main>
      <PageHead title={t('teams.heading')} kicker={season?.name} sub={t('teams.lead')} />
      {season === undefined || cards === undefined ? (
        <EmptyPanel text={t('teams.noSeason')} />
      ) : (
        <>
          {cards.length === 0 ? (
            <EmptyPanel
              text={t('teams.empty')}
              action={{
                href: leagueHomeStayUrl(addressee, season.isCurrent ? undefined : season.slug),
                label: t('shell.backToLeague'),
              }}
            />
          ) : (
            <>
              {/* The current season's cards only: a person's own team is one of this
                  season's (my-team-endpoint.ts). */}
              <TeamCards
                cards={cards}
                rostered={rostered}
                colors={design.colors}
                logos={logoAddresses(addressee, await logos.logosOf(addressee.id))}
                marks={season.isCurrent ? leagueApiUrl(addressee, ['my-team']) : undefined}
              />
              {/* The page closes as the home page does: one band, one way on. */}
              <CallBand
                title={t('teams.call.title')}
                text={t('teams.call.text')}
                action={{
                  href: leagueUrl(addressee, 'schedule', {
                    season: season.isCurrent ? undefined : season.slug,
                  }),
                  label: t('home.hero.schedule'),
                }}
              />
            </>
          )}
        </>
      )}
    </main>
  );
}
