// The trophy (step 2.307 part c, C-5, P5 §6): the league's champions by season, newest
// first, as a simple list (season, team, captain) or a wall of banners (each the champion's
// plate). The 3D style is step 2.310 (refused until then, T-91). Names come already shown or
// not by the league's rules (T-81); nothing is drawn while the league has no champion.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import type { CSSProperties } from 'react';
import { t } from '../../../server/messages.ts';
import { ChampionCard, type SeasonChampion } from '../../awards-pages/index.ts';

/** The champion's captain as the plate names them, or null when the roster is not shared. */
function captainOf(champion: SeasonChampion): string | null {
  if (!champion.team.roster.shared) return null;
  const line = champion.team.roster.lines.find((l) => l.role === 'captain' && !l.former);
  if (line === undefined) return null;
  return line.name.shown ? line.name.text : t('awards.notShown');
}

// The wall's own layout, in the block (no league-wide stylesheet grows for a page that
// draws no trophy): banners side by side, as many as fit, each at least a phone's half.
const wall: CSSProperties = {
  display: 'grid',
  gridTemplateColumns: 'repeat(auto-fill, minmax(11rem, 1fr))',
  gap: '1rem',
  listStyle: 'none',
  padding: 0,
};

export function TrophyBlock({
  options,
  champions,
}: {
  readonly options: BlockOptions<'trophy'>;
  readonly champions: readonly SeasonChampion[];
}) {
  if (champions.length === 0) return null;
  const title = options.title ?? t('awards.trophy');
  if (options.style === 'banner-wall') {
    return (
      <Section title={title}>
        <ul className="trophy-wall" data-trophy="banner-wall" style={wall}>
          {champions.map((champion) => (
            <li
              key={champion.seasonSlug}
              className="trophy-banner"
              data-season={champion.seasonSlug}
            >
              <p className="trophy-banner-season" dir="auto">
                {champion.seasonName}
              </p>
              <ChampionCard winner={champion.team} />
            </li>
          ))}
        </ul>
      </Section>
    );
  }
  return (
    <Section title={title}>
      <ol className="trophy-list" data-trophy="list">
        {champions.map((champion) => {
          const captain = captainOf(champion);
          return (
            <li key={champion.seasonSlug} data-season={champion.seasonSlug}>
              <span className="trophy-list-season" dir="auto">
                {champion.seasonName}
              </span>{' '}
              <strong dir="auto" data-winner="team">
                {champion.team.text}
              </strong>
              {captain === null ? null : (
                <span className="trophy-list-captain" dir="auto" data-captain="">
                  {' '}
                  {captain} {t('awards.captain')}
                </span>
              )}
            </li>
          );
        })}
      </ol>
    </Section>
  );
}
