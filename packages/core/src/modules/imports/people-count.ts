// How many people a people import's preview says the file names (step 2.298, from the 2.296
// review L1). `peopleCount` counts each group of rows of one name (S-295) as one person; a
// group the admin answered "different people" is one person per row. While a group has no
// answer the count is a range: fewest if every open group is one person, most if none is.
import type { PeopleImportView } from './get-people-import.ts';

export type PeopleCount = { readonly fewest: number; readonly most: number };

/**
 * `answers` maps a group's first row number to the admin's answer: true for one person,
 * false for different people. A group with no answer widens the range.
 */
export function peopleCountOf(
  view: Pick<PeopleImportView, 'peopleCount' | 'sameInFile'>,
  answers: ReadonlyMap<number, boolean>,
): PeopleCount {
  let fewest = view.peopleCount;
  let most = view.peopleCount;
  for (const group of view.sameInFile) {
    const extra = group.rowNumbers.length - 1;
    const answer = answers.get(group.rowNumbers[0] ?? 0);
    if (answer === false) fewest += extra;
    if (answer !== true) most += extra;
  }
  return { fewest, most };
}
