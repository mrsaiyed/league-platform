// "Season awards" (step 2.305): the season's own awards, each with its winners, a team's as a
// champion card: its name and its roster, the captain marked. Drawn as cards since 2.316. Names come already shown or not
// by the league's rules (T-81); a roster kept to the team's staff says so (S-259). The one
// drawing a champion card block reuses (2.307), with the port's `seasonHonoursOf`.
import type { SeasonHonour, SeasonHonourWinner } from '../../server/awards.ts';
import type { ReactNode } from 'react';
import { t } from '../../server/messages.ts';
import { AwardMark, awardMarkOf, type AwardMarkKind } from './award-mark.tsx';

function personText(winner: Exclude<SeasonHonourWinner, { readonly kind: 'team' }>): string {
  switch (winner.kind) {
    case 'person':
    case 'note':
      return winner.text;
    case 'not-matched':
      return t('awards.notMatched');
    case 'not-shown':
      return t('awards.notShown');
  }
}

/** A team given a season award: its name, then its roster as a compact grid of names. */
export function ChampionCard({
  winner,
}: {
  readonly winner: Extract<SeasonHonourWinner, { readonly kind: 'team' }>;
}) {
  const lines = winner.roster.lines.filter((line) => !line.former);
  return (
    <div className="champion-card" data-champion-card="">
      <p className="champion-card-team" dir="auto" data-winner="team">
        {winner.text}
      </p>
      {!winner.roster.shared ? (
        <p data-champion-roster="not-shared">{t('awards.rosterNotShared')}</p>
      ) : lines.length === 0 ? null : (
        // A grid of names, not a bulleted list (step 2.316): the stylesheet draws no bullets.
        <ul className="champion-roster" data-champion-roster="grid">
          {lines.map((line) => (
            <li key={line.entryId} dir="auto" data-role={line.role}>
              {line.jerseyNumber === null ? null : (
                <span className="champion-card-number">{line.jerseyNumber} </span>
              )}
              {line.name.shown ? line.name.text : t('awards.notShown')}
              {line.role === 'captain' ? (
                <span className="champion-card-captain" data-captain="">
                  {' '}
                  {t('awards.captain')}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** One award as a card (step 2.316): its mark, its title, then what it holds. */
export function AwardCard({
  title,
  mark,
  kicker,
  children,
}: {
  readonly title: string;
  readonly mark: AwardMarkKind;
  readonly kicker?: string | undefined;
  readonly children: ReactNode;
}) {
  return (
    <article className="award-card" data-award-card={mark}>
      <AwardMark kind={mark} />
      <div className="award-card-body">
        {kicker === undefined ? null : (
          <p className="award-card-kicker" dir="auto">
            {kicker}
          </p>
        )}
        <h3 className="award-card-title" dir="auto">
          {title}
        </h3>
        {children}
      </div>
    </article>
  );
}

/**
 * The season's own awards under one heading, a grid of cards (step 2.316): each award's
 * mark, its title and its winners, a team's with its roster.
 */
export function SeasonAwards({
  awards,
  title,
  headingId = 'awards-season-own',
}: {
  readonly awards: readonly SeasonHonour[];
  readonly title?: string | undefined;
  /** The heading's id: a second list on the same page keeps its own. */
  readonly headingId?: string | undefined;
}) {
  return (
    <section className="ui-section awards-season" aria-labelledby={headingId} data-awards="season">
      <div className="ui-section-head">
        <h2 id={headingId}>{title ?? t('awards.seasonAwards')}</h2>
      </div>
      <div className="award-cards award-cards-season" data-award-cards="season">
        {awards.map((award) => (
          <AwardCard
            key={award.typeName}
            title={award.typeName}
            mark={awardMarkOf(
              award.typeName,
              award.winners.some((w) => w.kind === 'team'),
            )}
          >
            {award.winners.map((winner, place) =>
              winner.kind === 'team' ? (
                <ChampionCard key={place} winner={winner} />
              ) : (
                <p key={place} className="award-card-winner" dir="auto" data-winner={winner.kind}>
                  {personText(winner)}
                </p>
              ),
            )}
          </AwardCard>
        ))}
      </div>
    </section>
  );
}
