// "Season awards" (step 2.305): the season's own awards, each with its winners, a team's as a
// champion card: its name and its roster, the captain marked. Names come already shown or not
// by the league's rules (T-81); a roster kept to the team's staff says so (S-259). The one
// drawing a champion card block reuses (2.307), with the port's `seasonHonoursOf`.
import type { SeasonHonour, SeasonHonourWinner } from '../../server/awards.ts';
import { t } from '../../server/messages.ts';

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

/** A team given a season award: its name, then its roster with the captain marked. */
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
        <ul className="champion-card-roster" data-champion-roster="">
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

/** The season's own awards under one heading, each award and its winners. */
export function SeasonAwards({ awards }: { readonly awards: readonly SeasonHonour[] }) {
  return (
    <section
      className="staff-panel awards-week awards-season"
      aria-labelledby="awards-season-own"
      data-awards="season"
    >
      <h2 id="awards-season-own">{t('awards.seasonAwards')}</h2>
      <dl className="awards-list">
        {awards.map((award) => (
          <div key={award.typeName} className="awards-item">
            <dt dir="auto">{award.typeName}</dt>
            {award.winners.map((winner, place) =>
              winner.kind === 'team' ? (
                <dd key={place}>
                  <ChampionCard winner={winner} />
                </dd>
              ) : (
                <dd key={place} dir="auto" data-winner={winner.kind}>
                  {personText(winner)}
                </dd>
              ),
            )}
          </div>
        ))}
      </dl>
    </section>
  );
}
