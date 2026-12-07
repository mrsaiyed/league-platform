// The trophy (step 2.307 part c, C-5, P5 §6): the league's champions by season, newest
// first, as a simple list (season, team, captain) or a wall of banners: since 2.316 each a
// banner hanging from a rod, as the old site's champions hung (the trophy mark, the season,
// the champion, its captain), the layout in the league's stylesheet; since 2.310 the 3D
// trophy (Trophy3d below). Names come already shown or not by the league's rules (T-81);
// nothing is drawn while the league has no champion.
import type { CSSProperties } from 'react';
import type { BlockOptions } from '@srleagues/contracts';
import { Section } from '@srleagues/ui';
import { t } from '../../../server/messages.ts';
import { AwardMark, type LeagueMark, type SeasonChampion } from '../../awards-pages/index.ts';
import {
  estimateWidth,
  layoutCard,
  plaqueLines,
  trophyCards,
  type TrophyCard,
} from './trophy-layout.ts';
import { metalOf } from './trophy-metals.ts';
import { TrophyMount } from './trophy-mount.tsx';
import type { TrophySceneInput } from './trophy-scene-types.ts';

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
  league,
}: {
  readonly options: BlockOptions<'trophy'>;
  readonly champions: readonly SeasonChampion[];
  readonly league: LeagueMark;
}) {
  if (champions.length === 0) return null;
  const title = options.title ?? t('awards.trophy');
  if (options.style === '3d') {
    return <Trophy3d title={title} options={options} champions={champions} league={league} />;
  }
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

/** One plate as HTML: the same lines and the same layout maths as the 3D plate. */
function PlateCard({ card }: { readonly card: TrophyCard }) {
  // The server cannot measure the font: an estimate here, the real font once scripts run.
  const l = layoutCard(card.lines, estimateWidth);
  const style = { '--fs': l.fontSize.toFixed(4), '--lh': l.lineHeight.toFixed(4) } as CSSProperties;
  return (
    <div className="trophy-card" data-season={card.seasonSlug} style={style}>
      {card.lines.map((line, i) => (
        <span key={i} dir="auto">
          {line}
        </span>
      ))}
    </div>
  );
}

/**
 * The 3D trophy (step 2.310, T5 §9): the stage the drawing fills, the plates as plain cards
 * (what a page without scripts or without WebGL2 shows, and what the drawing's plates open
 * to), the turning controls, and the plates as a list for a screen reader. The drawing
 * itself is fetched only when the trophy is about to be seen (TrophyMount, T-102).
 */
function Trophy3d({
  title,
  options,
  champions,
  league,
}: {
  readonly title: string;
  readonly options: BlockOptions<'trophy'>;
  readonly champions: readonly SeasonChampion[];
  readonly league: LeagueMark;
}) {
  const cards = trophyCards(champions, (name) => t('awards.trophy3d.captainLine', { name }));
  const look = metalOf(options.metal);
  const faces = [
    t('awards.trophy3d.face.front'),
    t('awards.trophy3d.face.right'),
    t('awards.trophy3d.face.back'),
    t('awards.trophy3d.face.left'),
  ] as const;
  const input: TrophySceneInput = {
    cards,
    plaque: plaqueLines(title, league.name),
    logo: league.crest,
    metal: options.metal ?? 'brass',
    words: {
      faces,
      showFace: [
        t('awards.trophy3d.showFace', { face: faces[0] }),
        t('awards.trophy3d.showFace', { face: faces[1] }),
        t('awards.trophy3d.showFace', { face: faces[2] }),
        t('awards.trophy3d.showFace', { face: faces[3] }),
      ],
      close: t('awards.trophy3d.close'),
    },
  };
  const metal = {
    '--trophy-accent': look.accent,
    '--trophy-plate': `linear-gradient(170deg, ${look.plate[0]} 0%, ${look.plate[1]} 42%, ${look.plate[2]} 72%, ${look.plate[3]} 100%)`,
    '--trophy-shade': `rgb(${look.shade})`,
  } as CSSProperties;
  return (
    <div className="trophy-3d-section" data-trophy-heading="centred" style={metal}>
      <Section title={title}>
        <div className="trophy-scroll" data-trophy="3d" data-metal={input.metal}>
          <div
            className="trophy-stage"
            tabIndex={0}
            role="group"
            aria-label={t('awards.trophy3d.hint')}
          >
            <div className="trophy-view">
              <canvas className="trophy-canvas" aria-hidden="true" data-trophy-canvas="" />
              <div className="trophy-fallback" aria-hidden="true" data-trophy-plates="">
                {cards.map((card) => (
                  <PlateCard key={card.seasonSlug} card={card} />
                ))}
              </div>
            </div>
            <div className="trophy-controls">
              <p className="trophy-cue">{t('awards.trophy3d.cue')}</p>
              <div className="trophy-turn">
                <button
                  type="button"
                  className="trophy-arrow"
                  data-turn="-1"
                  aria-label={t('awards.trophy3d.turnLeft')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M15 5l-7 7 7 7" />
                  </svg>
                </button>
                <div className="trophy-turn-mid">
                  <span className="trophy-face-label">{faces[0]}</span>
                  <div className="trophy-dots" />
                </div>
                <button
                  type="button"
                  className="trophy-arrow"
                  data-turn="1"
                  aria-label={t('awards.trophy3d.turnRight')}
                >
                  <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
                    <path d="M9 5l7 7-7 7" />
                  </svg>
                </button>
              </div>
            </div>
          </div>
          <ol
            className="ui-visually-hidden"
            aria-label={t('awards.trophy3d.list')}
            data-trophy-list=""
          >
            {cards.map((card) => (
              <li key={card.seasonSlug} dir="auto">
                {card.lines.join(', ')}
              </li>
            ))}
          </ol>
          <TrophyMount input={input} />
        </div>
      </Section>
    </div>
  );
}
