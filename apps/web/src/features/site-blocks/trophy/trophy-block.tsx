// The trophy (step 2.307 part c, C-5, P5 §6): the league's champions by season, newest
// first, as a simple list (season, team, captain) or a wall of banners: since 2.316 each a
// banner hanging from a rod, as the old site's champions hung (the trophy mark, the season,
// the champion, its captain), the layout in the league's stylesheet. The 3D style is step 2.310 (refused until then, T-91). Names come already shown or
// not by the league's rules (T-81); nothing is drawn while the league has no champion.
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { AwardMark, type SeasonChampion } from '../../awards-pages/index.ts';

/** The champion's captain as the plate names them, or null when the roster is not shared. */
function captainOf(champion: SeasonChampion): string | null {
  if (!champion.team.roster.shared) return null;
  const line = champion.team.roster.lines.find((l) => l.role === 'captain' && !l.former);
  if (line === undefined) return null;
  return line.name.shown ? line.name.text : t('awards.notShown');
}

export function TrophyBlock({
  options,
  champions,
}: {
  readonly options: BlockOptions<'trophy'>;
  readonly champions: readonly SeasonChampion[];
}) {
  if (champions.length === 0) return null;
  const title = options.title ?? t('awards.trophy');
  // A trophy with no style chosen hangs as banners, as the transfer's own does (S-323).
  if (options.style !== 'list') {
    return (
      <Section title={title}>
        <ul className="trophy-wall" data-trophy="banner-wall">
          {champions.map((champion) => {
            const captain = captainOf(champion);
            return (
              <li
                key={champion.seasonSlug}
                className="trophy-banner"
                data-season={champion.seasonSlug}
              >
                <AwardMark kind="trophy" />
                <p className="trophy-banner-season" dir="auto">
                  {champion.seasonName}
                </p>
                <p className="trophy-banner-team" dir="auto" data-winner="team">
                  {champion.team.text}
                </p>
                {!champion.team.roster.shared ? (
                  <p data-champion-roster="not-shared">{t('awards.rosterNotShared')}</p>
                ) : captain === null ? null : (
                  <p className="trophy-banner-captain" dir="auto" data-captain="">
                    {captain} {t('awards.captain')}
                  </p>
                )}
              </li>
            );
          })}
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
