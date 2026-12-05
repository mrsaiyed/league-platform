// The large banner (T5 §2, step 2.307): today's home banner with its default options (the
// league's name, the season over it, its description, the ways on, the game being played
// now beside it), and a badge and second line in any script when the admin sets them; with
// the `champion` option, a "Reigning champions" plate naming the newest champion (2.316).
import type { BlockOptions } from '@srleagues/contracts';
import { Hero } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { GameList } from '../../schedule-pages/index.ts';
import type { HomeBlockData } from '../block-data.ts';

export function BannerBlock({
  options,
  data,
  titleLevel,
}: {
  readonly options: BlockOptions<'banner'>;
  readonly data: HomeBlockData;
  /** 2 in Edit site's mirror, under the editor's own title (step 2.308). */
  readonly titleLevel: 1 | 2;
}) {
  const { hrefs, live } = data;
  // The newest champion's plate, when the admin turned it on (step 2.316).
  const reigning = options.champion === true ? data.champions[0] : undefined;
  return (
    <Hero
      title={options.headline ?? data.name}
      kicker={options.seasonTag === false ? undefined : data.seasonName}
      badge={options.badge}
      text={options.text ?? data.description ?? t('home.hero.text')}
      line={options.line}
      columnClass="site-column"
      titleLevel={titleLevel}
      actions={
        options.buttons === false
          ? []
          : [
              { href: hrefs.schedule, label: t('home.hero.schedule'), kind: 'main' },
              { href: hrefs.standings, label: t('home.hero.standings'), kind: 'second' },
              ...(hrefs.awards === undefined
                ? []
                : [{ href: hrefs.awards, label: t('home.hero.awards'), kind: 'second' as const }]),
            ]
      }
    >
      {reigning === undefined && live.length === 0 ? null : (
        <>
          {reigning === undefined ? null : (
            <p className="banner-champions" data-reigning-champions="">
              <span className="banner-champions-label">{t('home.hero.reigning')}</span>{' '}
              <span className="banner-champions-plate" dir="auto">
                {reigning.team.text}
              </span>
            </p>
          )}
          {live.length > 0 ? (
            <section className="home-live">
              <h2 className="ui-kicker home-live-title">{t('home.liveNow')}</h2>
              <GameList
                colors={data.colors}
                leagueId={data.leagueId}
                games={live}
                layout="board"
                across="one"
                featured
              />
            </section>
          ) : null}
        </>
      )}
    </Hero>
  );
}
