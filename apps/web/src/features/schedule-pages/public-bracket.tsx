// A season's playoff bracket on the public schedule (step 2.304 part b, P7 §4.5): each
// slot by its name ("Semifinal 1", "Final"), who is in it now and who goes on, filled as
// the admin's bracket is (T-943, S-303). Drawn on the server: it adds no script. Since step
// 2.316 a game card per slot (both teams, the score once played, the winner marked).
import type { BracketGame, PublicBracket } from '@srleagues/core';
import { Section } from '@srleagues/ui';
import { t } from '../../server/messages.ts';
import { slotName } from '../schedule-builder/index.ts';

/** A team's score in a played game, or null when it has none to show. */
function scoreOf(game: BracketGame | undefined, team: string | null): number | null {
  if (game === undefined || team === null) return null;
  if (game.status !== 'final' && game.status !== 'forfeit') return null;
  if (game.homeTeamId === team) return game.homeScore;
  if (game.awayTeamId === team) return game.awayScore;
  return null;
}

export function PublicBracketSection({ bracket }: { readonly bracket: PublicBracket }) {
  const { view, teams } = bracket;
  const nameOf = (id: string | null) =>
    id === null ? t('schedule.bracket.waiting') : (teams.find((x) => x.id === id)?.name ?? '');
  const rounds = [...new Set(view.layout.map((s) => s.round))].sort((a, b) => a - b);
  // Each round a column of game cards (step 2.316): the semifinals, then the final they feed;
  // on a phone the columns stand one under the other, a line between them.
  return (
    <Section title={t('schedule.bracket.title')} kicker={t('schedule.bracket.kicker')}>
      <div className="public-bracket" data-public-bracket="">
        {rounds.map((round) => (
          <ol key={round} className="bracket-round" data-bracket-round={round}>
            {view.filled.map((f) => {
              const slot = view.layout.find((s) => `${s.round}-${s.position}` === f.slotId);
              if (slot === undefined || slot.round !== round) return null;
              const game = view.games.find((g) => g.id === slot.gameId);
              return (
                <li key={f.slotId} className="bracket-game" data-bracket-slot={f.slotId}>
                  <p className="bracket-game-name">{slotName(slot, view.layout)}</p>
                  {[f.home, f.away].map((team, side) => {
                    const score = scoreOf(game, team);
                    const won = team !== null && f.winner === team;
                    return (
                      <p
                        key={side}
                        className="bracket-side"
                        data-bracket-side={side === 0 ? 'home' : 'away'}
                        {...(won ? { 'data-won': '' } : {})}
                      >
                        <span className="bracket-team" dir="auto">
                          {nameOf(team)}
                        </span>
                        {score === null ? null : (
                          <span className="bracket-score" data-bracket-score="">
                            {score}
                          </span>
                        )}
                      </p>
                    );
                  })}
                  {f.winner === null ? null : (
                    <p className="bracket-game-winner" dir="auto" data-bracket-winner="">
                      {t('schedule.bracket.winner', { team: nameOf(f.winner) })}
                    </p>
                  )}
                </li>
              );
            })}
          </ol>
        ))}
      </div>
    </Section>
  );
}

/**
 * Whether the schedule shows the bracket: one is laid out, and the page is not narrowed
 * to a round that holds none of its games (S-303).
 */
export function bracketShown(
  bracket: PublicBracket | undefined,
  roundGames: readonly string[] | undefined,
): bracket is PublicBracket {
  if (bracket === undefined) return false;
  if (roundGames === undefined) return true;
  return bracket.view.layout.some((s) => s.gameId !== null && roundGames.includes(s.gameId));
}
