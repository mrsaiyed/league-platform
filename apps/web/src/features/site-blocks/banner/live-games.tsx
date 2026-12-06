// The games being played now (step 2.347): drawn once on a home, with its first banner, or
// at the top of the page's first column when the home has no banner.
import { t } from '../../../server/messages.ts';
import { GameList } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function LiveGames({ data }: { readonly data: HomeBlockData }) {
  if (data.live.length === 0) return null;
  return (
    <section className="home-live">
      <h2 className="ui-kicker home-live-title">{t('home.liveNow')}</h2>
      <GameList
        colors={data.colors}
        leagueId={data.leagueId}
        games={data.live}
        layout="board"
        across="one"
        featured
      />
    </section>
  );
}
