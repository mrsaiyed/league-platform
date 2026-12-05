// The words of a round's "Playoffs" switch (step 2.302, S-298), apart from the page so a
// test reads them without drawing it: which sentence a refusal is said with, and the box
// a reason is typed in.
import type { TextKey } from '../../server/messages.ts';

/** The reason's box, asked when a decided game of the round would move (S-7). */
export const playoffReasonField = 'reason';

const known = [
  'invalid-input',
  'not-allowed',
  'reason-needed',
  'round-has-no-games',
  'round-has-overturned-game',
  'round-not-found',
  'season-archived',
  'season-not-found',
] as const;

/** The sentence a refusal of standings.mark_playoff_round is said with. */
export function playoffProblemKey(code: string): TextKey {
  const found = known.find((k) => k === code);
  return found === undefined
    ? 'schedule.admin.playoffs.problem.unknown'
    : (`schedule.admin.playoffs.problem.${found}` as TextKey);
}
