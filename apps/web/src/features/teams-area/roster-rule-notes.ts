// What a team's page says about the season's roster rules (step 2.138, S-41): a reminder
// under the smallest size (never a refusal), that the roster is at the largest size, and
// the day rosters lock. Pure; the words are message keys the page says (T-187).
import { belowSmallest, rosterSize, type RosterLine, type RosterRules } from '@srleagues/core';

export type RosterRuleNote =
  | { readonly kind: 'below'; readonly count: number; readonly min: number }
  | { readonly kind: 'full'; readonly max: number }
  | { readonly kind: 'lock'; readonly day: string };

/** The notes for a roster under the season's rules, in the order the page says them. */
export function rosterRuleNotes(
  roster: readonly Pick<RosterLine, 'leftOn' | 'role'>[],
  rules: RosterRules,
): readonly RosterRuleNote[] {
  const count = rosterSize(roster);
  const notes: RosterRuleNote[] = [];
  if (belowSmallest(count, rules) && rules.minSize !== null) {
    notes.push({ kind: 'below', count, min: rules.minSize });
  }
  if (rules.maxSize !== null && count >= rules.maxSize) {
    notes.push({ kind: 'full', max: rules.maxSize });
  }
  if (rules.locksOn !== null) notes.push({ kind: 'lock', day: rules.locksOn });
  return notes;
}

/** The lock day with its year, as Season settings writes it: "December 1, 2026". */
export function lockDayText(day: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(new Date(`${day}T00:00:00Z`));
}
