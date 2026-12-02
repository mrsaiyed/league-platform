// The home page as it was drawn before documents existed (step 2.307, T-937): its JSX kept
// word for word from the commit before part a (b82e447f5^, home-page.tsx), with each value
// the page computed there taken from the same data the blocks are given. The tests draw it
// beside the default document in every state the page has, and the two must be the same,
// byte for byte. Not used by the app.
import { displayLabels } from '@srleagues/site';
import {
  CallBand,
  EmptyPanel,
  Hero,
  Section,
  StandingsTable,
  StatStrip,
  TableKey,
} from '@srleagues/ui';
import { t } from '../../server/messages.ts';
import {
  BeingCorrectedNote,
  GameList,
  HomeLeaders,
  type HomeBlockData,
} from '../schedule-pages/index.ts';
import { SponsorList } from '../sponsors-pages/index.ts';

export function TodayHome({ data }: { readonly data: HomeBlockData }) {
  const labels = displayLabels(t);
  const { name, description, live, next, results, empty, manyTables, compacted } = data;
  const { hasStandings, keyColumns, shortened, leadersBeside, leadersAcross } = data;
  const { schedule: scheduleHref, standings: standingsHref, teams: teamsHref } = data.hrefs;
  const { stats: statsHref, sponsors: sponsorsHref, awards: awardsHref } = data.hrefs;
  const design = { colors: data.colors };
  const addressee = { id: data.leagueId };
  const seasonSponsors = data.sponsors;
  return (
    <main className="site-wide">
      <Hero
        title={name}
        kicker={data.seasonName}
        text={description ?? t('home.hero.text')}
        columnClass="site-column"
        actions={[
          { href: scheduleHref, label: t('home.hero.schedule'), kind: 'main' },
          { href: standingsHref, label: t('home.hero.standings'), kind: 'second' },
          ...(awardsHref === undefined
            ? []
            : [{ href: awardsHref, label: t('home.hero.awards'), kind: 'second' as const }]),
        ]}
      >
        {live.length > 0 ? (
          <section className="home-live">
            <h2 className="ui-kicker home-live-title">{t('home.liveNow')}</h2>
            <GameList
              colors={design.colors}
              leagueId={addressee.id}
              games={live}
              layout="board"
              across="one"
              featured
            />
          </section>
        ) : null}
      </Hero>
      <div className="site-column">
        {data.yourTeam}
        <div className="home-numbers">
          <StatStrip label={t('home.numbers')} items={data.numbers} />
        </div>
        {empty ? (
          <Section title={t('home.recentResults')} kicker={t('home.results.kicker')}>
            <EmptyPanel
              text={t('home.noGames')}
              action={{ href: teamsHref, label: t('home.seeTeams') }}
            />
          </Section>
        ) : null}
        {next.length === 0 ? null : (
          <Section
            title={t(data.nextTitle)}
            kicker={t('home.upcoming.kicker')}
            more={{ href: scheduleHref, label: t('home.fullSchedule') }}
          >
            <div className="home-next" data-live={live.length > 0 ? 'true' : undefined}>
              <GameList
                colors={design.colors}
                leagueId={addressee.id}
                games={next}
                layout="board"
                across="two"
              />
            </div>
            <p className="ui-page-sub" data-times-zone="">
              {data.timesText}
            </p>
          </Section>
        )}
        {data.awaiting.length === 0 ? null : (
          <Section
            title={t('schedule.waitingForScore')}
            kicker={t('schedule.waitingForScore.kicker')}
          >
            <div className="home-awaiting" data-awaiting-list="">
              <GameList
                colors={design.colors}
                leagueId={addressee.id}
                games={data.awaiting}
                layout="board"
                across="two"
              />
            </div>
          </Section>
        )}
        <div
          className="home-pair"
          data-tables={manyTables ? 'many' : 'few'}
          data-live={live.length > 0 ? 'true' : undefined}
        >
          {empty ? null : (
            <Section title={t('home.recentResults')} kicker={t('home.results.kicker')}>
              {results.length === 0 ? (
                <EmptyPanel
                  text={t('home.noResults')}
                  action={{ href: scheduleHref, label: t('home.fullSchedule') }}
                />
              ) : (
                <GameList
                  colors={design.colors}
                  leagueId={addressee.id}
                  games={results}
                  layout="board"
                  across={manyTables ? 'two' : 'one'}
                />
              )}
            </Section>
          )}
          <Section
            title={t('home.standings')}
            kicker={t('home.standings.kicker')}
            more={{ href: standingsHref, label: t('home.fullStandings') }}
          >
            {hasStandings ? (
              <>
                <div className="home-tables">
                  {compacted.map((table) => {
                    return (
                      <StandingsTable
                        key={table.key}
                        caption={table.caption}
                        idPrefix={`home-${table.key}`}
                        columns={table.columns}
                        rows={table.rows}
                        footnotes={table.footnotes}
                        labels={labels.standings}
                        emblems
                        keyLine={false}
                      />
                    );
                  })}
                </div>
                <TableKey columns={keyColumns} />
                <BeingCorrectedNote count={data.beingCorrected} />
                {shortened ? (
                  <p className="home-notes-more">
                    <a href={standingsHref}>{t('home.whyThisOrder')}</a>
                  </p>
                ) : null}
              </>
            ) : (
              <EmptyPanel
                text={t('home.standingsEmpty')}
                action={{ href: scheduleHref, label: t('home.fullSchedule') }}
              />
            )}
            <HomeLeaders
              leaders={leadersBeside.leaders}
              levelCut={leadersBeside.levelCut}
              placing="beside"
              statsHref={statsHref}
            />
          </Section>
        </div>
        <HomeLeaders
          leaders={leadersAcross.leaders}
          levelCut={leadersAcross.levelCut}
          placing="across"
          statsHref={statsHref}
          waitFor={data.leadersWaitFor}
        />
        {seasonSponsors.length === 0 ? null : (
          <Section
            title={t('home.sponsors')}
            kicker={t('home.sponsors.kicker')}
            more={{ href: sponsorsHref, label: t('home.allSponsors') }}
          >
            <SponsorList sponsors={seasonSponsors} place="home" />
          </Section>
        )}
        <CallBand
          title={t('home.call.title')}
          text={t('home.call.text')}
          action={{ href: teamsHref, label: t('home.call.action') }}
        />
      </div>
    </main>
  );
}
