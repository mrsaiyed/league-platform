import { leagueApiUrl, leagueUrl } from '@srleagues/core';
import { t } from '../../../server/messages.ts';
import { HomePage, LiveServiceMark } from '../../../features/schedule-pages/index.ts';
import { HomeBlocks } from '../../../features/site-blocks/index.ts';
import type { LeagueRouteProps } from '../../../features/shell/index.ts';
import { firstValue } from '../../../features/stats-pages/index.ts';
import { stayAtHome, YourTeamLine } from '../../../features/team-pages/index.ts';
import { unreleasedScreen } from '../../../features/unreleased/index.ts';
import { loadLeaguePage } from '../../../server/load-league-page.ts';

/**
 * A league's home. One of our own pages not built yet (`/terms`, `/start`; step 2.140,
 * server/releases.ts) has no route of its own either, so its address, one word, comes here:
 * its placeholder is drawn only where pages not built yet are shown (local work and tests),
 * and anywhere else it is refused by the league's gate as a league that does not exist.
 */
export default async function Page({
  params,
  searchParams,
}: LeagueRouteProps & {
  readonly searchParams: Promise<Readonly<Record<string, string | string[] | undefined>>>;
}) {
  const { league } = await params;
  const unreleased = await unreleasedScreen([league]);
  if (unreleased !== null) return unreleased;
  const search = await searchParams;
  const view = await loadLeaguePage(league, 'site');
  // "Your team" and the way to it, read after the page for this person or device alone
  // (step 2.168), so the home page is the same for everyone. A team is of the current
  // season, so a past season's home has none. The league's start page for members (U-5),
  // their own team's page where the league has chosen that, follows the same read after
  // the page (step 2.176 part 3, T-997); with scripts off "My team" (`/{league}/my`) is one
  // tap away for a member (S-350).
  const asked = search['season'];
  const yourTeam =
    asked === undefined || asked === '' ? (
      <>
        <YourTeamLine
          address={leagueApiUrl(view.context.league, ['my-team'])}
          follow={firstValue(search['start']) !== stayAtHome}
        />
        <noscript>
          <p className="team-mine" data-my-team-way="">
            <a className="team-mine-way" href={leagueUrl(view.context.league, 'my')}>
              {t('nav.my')}
            </a>
          </p>
        </noscript>
      </>
    ) : null;
  // The page's data is the home page's to read and its blocks are site-blocks' to draw:
  // they meet here, so neither imports the other (step 2.307).
  // Where the app runs on the real service, the page listens to its live scores there (step 2.124).
  return (
    <>
      <HomePage
        league={league}
        search={search}
        yourTeam={yourTeam}
        draw={(page, data) => <HomeBlocks page={page} data={data} />}
      />
      <LiveServiceMark />
    </>
  );
}
