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

/**
 * Why some imports' scores were not recorded while others were (step 2.346): one failed
 * ('failed'), one changed while it ran, by someone else at the same time ('changed'), or the
 * person may import but not score games ('not-allowed'). An import undone or gone since the
 * list was read has nothing left to record and is not said at all.
 */
export type ScoresLeft = 'failed' | 'changed' | 'not-allowed';

const leftWords: readonly ScoresLeft[] = ['failed', 'changed', 'not-allowed'];
const weight: Readonly<Record<ScoresLeft, number>> = { changed: 0, failed: 1, 'not-allowed': 2 };
const isLeft = (word: string | undefined): word is ScoresLeft =>
  leftWords.some((left) => left === word);

export type ImportedScores = ImportedScoresRecorded & { readonly left?: ScoresLeft };

/**
 * What recording a season's import scores came to: counts (with why some were left, if
 * any were), every import refused or failed (why), or nothing to do.
 */
export type SeasonScoresOutcome = ImportedScores | ScoresLeft | undefined;

const order = ['recorded', 'waiting', 'refused', 'leftAlone', 'postponed'] as const;

/**
 * The counts as fixed words for a one-time notice: `recorded-waiting-refused-left-postponed`,
 * then `-failed` or `-not-allowed` when some imports' scores were left (step 2.346).
 */
export function scoreCountsText(counts: ImportedScores): string {
  const text = order.map((name) => String(counts[name])).join('-');
  return counts.left === undefined ? text : `${text}-${counts.left}`;
}

/** The counts read back from `scoreCountsText`; anything else is undefined. */
export function scoreCountsOf(text: string | undefined): ImportedScores | undefined {
  const m =
    /^(\d{1,5})-(\d{1,5})-(\d{1,5})-(\d{1,5})-(\d{1,5})(?:-(failed|changed|not-allowed))?$/.exec(
      text ?? '',
    );
  if (m === null) return undefined;
  const [recorded, waiting, refused, leftAlone, postponed] = m.slice(1, 6).map(Number) as [
    number,
    number,
    number,
    number,
    number,
  ];
  const left = isLeft(m[6]) ? m[6] : undefined;
  return {
    recorded,
    waiting,
    refused,
    leftAlone,
    postponed,
    ...(left === undefined ? {} : { left }),
  };
}

/** Why scores were not recorded, as the sentence the screen says (step 2.346). */
export function scoresLeftLine(left: ScoresLeft): string {
  return t(
    left === 'not-allowed'
      ? 'admin.import.recorded.notAllowed'
      : left === 'changed'
        ? 'admin.import.recorded.changed'
        : 'admin.import.recorded.failed',
  );
}

/** The counts in words, one sentence each: how many were recorded, then each other kind. */
export function scoreLines(counts: ImportedScores): readonly string[] {
  const left = counts.left === undefined ? [] : [scoresLeftLine(counts.left)];
  if (order.every((name) => counts[name] === 0)) {
    return left.length > 0 ? left : [t('admin.import.recorded.none')];
  }
  return [
    t.plural('admin.import.recorded.recorded', counts.recorded),
    ...order
      .filter((name) => name !== 'recorded' && counts[name] > 0)
      .map((name) => t.plural(`admin.import.recorded.${name}`, counts[name])),
    ...left,
  ];
}

/**
 * Records the final scores of every import of the season that still carries some, as the
 * person (the command checks they may import and score). Undefined when there were none,
 * or when the person may not see the season's imports (nothing to say to them about it).
 * An import refused or failed does not stop the rest (step 2.346): each is tried, and why
 * any was left is said, 'not-allowed' (may import, may not score) before 'failed'.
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
    let done = 0;
    let left: ScoresLeft | undefined;
    for (const one of carrying) {
      const result = await recordOne(context, one.id, deps);
      if (typeof result === 'string') {
        if (result === 'gone') continue;
        // The weightiest reason is said: not-allowed, then failed, then changed.
        left = left === undefined || weight[result] > weight[left] ? result : left;
        continue;
      }
      done += 1;
      for (const name of order) sum[name] += result[name];
    }
    if (left === undefined) return sum;
    return done === 0 ? left : { ...sum, left };
  } catch {
    // The schedule is published already: say the scores were not recorded, never undo it.
    // A command that threw has logged its own line ("failed") before this.
    return 'failed';
  }
}

/** One import's scores, or why not: refused for the person, or failed (thrown or else). */
async function recordOne<Tx extends ImportScoresTx>(
  context: CommandContext,
  importId: string,
  deps: CommandDeps<Tx>,
): Promise<ImportedScoresRecorded | ScoresLeft | 'gone'> {
  try {
    const done = await recordImportedScores(context, { importId }, deps);
    if (done.ok) return done.value;
    switch (done.error.code) {
      case 'not-allowed':
        return 'not-allowed';
      // Undone or gone since the list was read: nothing of it is left to record.
      case 'import-not-found':
      case 'not-applied':
        return 'gone';
      case 'changed-since-read':
        return 'changed';
      default:
        return 'failed';
    }
  } catch {
    // A command that threw has logged its own line ("failed") before this.
    return 'failed';
  }
}
