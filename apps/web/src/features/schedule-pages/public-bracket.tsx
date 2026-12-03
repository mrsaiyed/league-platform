// A season's playoff bracket on the public schedule (step 2.304 part b, P7 §4.5): each
// slot by its name ("Semifinal 1", "Final"), who is in it now and who goes on, filled as
// the admin's bracket is (T-943, S-303). Drawn on the server: it adds no script.
import type { PublicBracket } from '@srleagues/core';
import { Section } from '@srleagues/ui';
import { t } from '../../server/messages.ts';
import { slotName } from '../schedule-builder/index.ts';

export function PublicBracketSection({ bracket }: { readonly bracket: PublicBracket }) {
  const { view, teams } = bracket;
  const nameOf = (id: string | null) =>
    id === null ? t('schedule.bracket.waiting') : (teams.find((x) => x.id === id)?.name ?? '');
  return (
    <Section title={t('schedule.bracket.title')} kicker={t('schedule.bracket.kicker')}>
      <ol className="public-bracket" data-public-bracket="">
        {view.filled.map((f) => {
          const slot = view.layout.find((s) => `${s.round}-${s.position}` === f.slotId);
          if (slot === undefined) return null;
          return (
            <li key={f.slotId} data-bracket-slot={f.slotId}>
              <strong>{slotName(slot, view.layout)}</strong>{' '}
              {t('schedule.bracket.matchup', { home: nameOf(f.home), away: nameOf(f.away) })}
              {f.winner === null ? null : (
                <> · {t('schedule.bracket.winner', { team: nameOf(f.winner) })}</>
              )}
            </li>
          );
        })}
      </ol>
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
