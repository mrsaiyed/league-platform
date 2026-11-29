// Why the owner's Delete form deleted nothing, as the page's `problem` says it (T-625):
// only these names are read back, anything else is ignored.
import type { TextKey } from '../../server/messages.ts';

export const deleteProblems = {
  changed: 'adminDelete.problem.changed',
  nameDiffers: 'adminDelete.problem.nameDiffers',
  tooManyAttempts: 'adminDelete.problem.tooManyAttempts',
  wrongPassword: 'adminDelete.problem.wrongPassword',
} as const satisfies Record<string, TextKey>;

export type DeleteProblem = keyof typeof deleteProblems;

/** The problem the page was sent back with, or undefined. */
export function deleteProblemOf(
  query: Readonly<Record<string, string | string[] | undefined>>,
): DeleteProblem | undefined {
  const name = query['problem'];
  return typeof name === 'string' && Object.hasOwn(deleteProblems, name)
    ? (name as DeleteProblem)
    : undefined;
}
