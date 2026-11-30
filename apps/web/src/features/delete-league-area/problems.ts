// Why the owner's Delete form deleted nothing (T-625), left as the screen's one-time notice
// (saved-notice.ts), never in the address: only these names are read back.
import type { TextKey } from '../../server/messages.ts';

export const deleteProblems = {
  changed: 'adminDelete.problem.changed',
  nameDiffers: 'adminDelete.problem.nameDiffers',
  tooManyAttempts: 'adminDelete.problem.tooManyAttempts',
  wrongPassword: 'adminDelete.problem.wrongPassword',
} as const satisfies Record<string, TextKey>;

export type DeleteProblem = keyof typeof deleteProblems;

/** The problem a notice said, or undefined. */
export function deleteProblemOf(said: string | undefined): DeleteProblem | undefined {
  return said !== undefined && Object.hasOwn(deleteProblems, said)
    ? (said as DeleteProblem)
    : undefined;
}
