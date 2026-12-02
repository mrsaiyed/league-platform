// Which round each of a fixtures file's games goes in (step 2.237, S-265): the rounds the
// file names, matched to the draft's rounds, and the ones the import will add. Shared by the
// preview (which lists the rounds it will add) and by applying the import.
import type { ScheduleRound } from '../scheduling/index.ts';

/** A round's name as a draft keeps it (at most 120 characters), or null when the cell is empty. */
export function roundLabel(cell: string | null): string | null {
  const label = (cell ?? '').trim().slice(0, 120).trim();
  return label === '' ? null : label;
}

/** How the file's rounds are told apart: by name, capital letters ignored. */
export const roundKey = (label: string): string => label.toLowerCase();

/** "3" or "Round 3" (any case) names round number 3. */
const numbered = /^(?:round\s*)?(\d{1,4})$/i;

/**
 * The draft's round a file's round name means: one with that name (case ignored), or, for a
 * round with no name of its own (shown as "Round 3"), one with that number when the file says
 * "3" or "Round 3". Two rounds of the same name: the first, as the draft lists them.
 */
export function matchRound(
  rounds: readonly ScheduleRound[],
  label: string,
): ScheduleRound | undefined {
  const key = roundKey(label);
  const byName = rounds.find((r) => r.label !== null && roundKey(r.label.trim()) === key);
  if (byName !== undefined) return byName;
  const number = numbered.exec(label.trim())?.[1];
  if (number === undefined) return undefined;
  return rounds.find((r) => r.label === null && r.number === Number(number));
}

export type ImportRounds = {
  /** Each round name the file uses (by `roundKey`) and the draft's round it matches. */
  readonly matched: ReadonlyMap<string, string>;
  /** The rounds the import adds, in the order the file first names them, dated by their first game. */
  readonly added: readonly {
    readonly key: string;
    readonly label: string;
    readonly date: string | null;
  }[];
};

export function importRounds(
  rounds: readonly ScheduleRound[],
  fixtures: readonly { readonly round: string | null; readonly date: string }[],
): ImportRounds {
  const matched = new Map<string, string>();
  const added: { key: string; label: string; date: string | null }[] = [];
  const seen = new Set<string>();
  for (const f of fixtures) {
    const label = roundLabel(f.round);
    if (label === null) continue;
    const key = roundKey(label);
    if (seen.has(key)) continue;
    seen.add(key);
    const had = matchRound(rounds, label);
    if (had !== undefined) {
      matched.set(key, had.id);
      continue;
    }
    const dates = fixtures
      .filter((g) => {
        const other = roundLabel(g.round);
        return other !== null && roundKey(other) === key;
      })
      .map((g) => g.date)
      .sort();
    added.push({ key, label, date: dates[0] ?? null });
  }
  return { matched, added };
}
