// The champion card (step 2.307 part c, C-5, S-312): one season's champion as an engraved
// plate, its team, the season, the captain and the roster (a card with a trophy mark and the
// roster as a grid of names since 2.316), drawn by the awards page's own
// `ChampionCard`, so names follow the league's rules as they do there (T-81). The season
// the admin named, else the newest with a champion; nothing when there is none.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import {
  AwardCard,
  ChampionCard,
  championShown,
  type SeasonChampion,
} from '../../awards-pages/index.ts';

export function ChampionCardBlock({
  options,
  champions,
}: {
  readonly options: BlockOptions<'champion-card'>;
  readonly champions: readonly SeasonChampion[];
}) {
  const shown = championShown(champions, options.season);
  if (shown === undefined) return null;
  return (
    <Section title={t('awards.champion')} kicker={shown.seasonName}>
      <div className="champion-plate" data-champion-plate="" data-season={shown.seasonSlug}>
        <AwardCard title={shown.award} mark="trophy">
          <ChampionCard winner={shown.team} />
        </AwardCard>
      </div>
    </Section>
  );
}
