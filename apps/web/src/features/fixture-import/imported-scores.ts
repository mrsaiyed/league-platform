// An import's final scores, recorded from the website (step 2.336, S-385): on publishing,
// for every import of the season that still carries scores, and from a past import's own
// "Record the final scores" button. How it went is the command's own counts, said in words
// on the screen it happened on. A failure of the scores never undoes or blocks a publish:
// they run after it, in their own transactions (T-1051), and a failure is said instead.
import {
  listFixtureImports,
  recordImportedScores,
  type CommandContext,
  type CommandDeps,
  type ImportedScoresRecorded,
  type ImportScoresTx,
} from '@srleagues/core';
import { t } from '../../server/messages.ts';

export type ImportedScores = ImportedScoresRecorded;

/** What recording a season's import scores came to: counts, a failure, or nothing to do. */
export type SeasonScoresOutcome = ImportedScores | 'failed' | undefined;

const order = ['recorded', 'waiting', 'refused', 'leftAlone', 'postponed'] as const;

/** The counts as fixed words for a one-time notice: `recorded-waiting-refused-left-postponed`. */
export function scoreCountsText(counts: ImportedScores): string {
  return order.map((name) => String(counts[name])).join('-');
}

/** The counts read back from `scoreCountsText`; anything else is undefined. */
export function scoreCountsOf(text: string | undefined): ImportedScores | undefined {
  const m = /^(\d{1,5})-(\d{1,5})-(\d{1,5})-(\d{1,5})-(\d{1,5})$/.exec(text ?? '');
  if (m === null) return undefined;
  const [recorded, waiting, refused, leftAlone, postponed] = m.slice(1).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  return { recorded, waiting, refused, leftAlone, postponed };
}

/** The counts in words, one sentence each: how many were recorded, then each other kind. */
export function scoreLines(counts: ImportedScores): readonly string[] {
  if (order.every((name) => counts[name] === 0)) return [t('admin.import.recorded.none')];
  return [
    t.plural('admin.import.recorded.recorded', counts.recorded),
    ...order
      .filter((name) => name !== 'recorded' && counts[name] > 0)
      .map((name) => t.plural(`admin.import.recorded.${name}`, counts[name])),
  ];
}

/**
 * Records the final scores of every import of the season that still carries some, as the
 * person (the command checks they may import and score). Undefined when there were none,
 * or when the person may not see the season's imports (nothing to say to them about it).
 */
export async function recordSeasonScores<Tx extends ImportScoresTx>(
  context: CommandContext,
  seasonId: string,
  deps: CommandDeps<Tx>,
): Promise<SeasonScoresOutcome> {
  try {
    const past = await listFixtureImports(context, { seasonId }, deps);
    if (!past.ok) return undefined;
    const carrying = past.value.filter((p) => p.undo !== 'undone' && p.scoresWaiting > 0);
    if (carrying.length === 0) return undefined;
    const sum: Record<(typeof order)[number], number> = {
      recorded: 0,
      waiting: 0,
      refused: 0,
      leftAlone: 0,
      postponed: 0,
    };
    for (const one of carrying) {
      const done = await recordImportedScores(context, { importId: one.id }, deps);
      if (!done.ok) return 'failed';
      for (const name of order) sum[name] += done.value[name];
    }
    return sum;
  } catch {
    // The schedule is published already: say the scores were not recorded, never undo it.
    // A command that threw has logged its own line ("failed") before this.
    return 'failed';
  }
}
