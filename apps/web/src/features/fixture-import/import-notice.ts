// The notice the fixture import screen shows after a step (step 2.155 part 6, T-434): what
// was done, or why it was refused, as a message key (T-187). It is the server's one-time
// notice (server/saved-notice.ts), left by the step's action for the person who sent it and
// taken once as the page is drawn, never the address: a reload or Back says nothing old, and
// a hand-typed address cannot make the page say a step was done or any number of clashes.
// An unknown code becomes the general "that did not work".
import type { SavedNotice } from '../../server/saved-notice.ts';
import type { TextKey } from '../../server/messages.ts';
import { scoreCountsOf, scoreCountsText, type ImportedScores } from './imported-scores.ts';
import {
  isImportAction,
  peopleChoicesOf,
  type ImportActionResult,
  type PeopleChoices,
} from './run-import-action.ts';

export type SearchParams = Readonly<Record<string, string | string[] | undefined>>;

export const first = (value: string | string[] | undefined): string | undefined =>
  typeof value === 'string' ? value : undefined;

const problemKeys: readonly TextKey[] = [
  'admin.import.error.not-allowed',
  // An archived or suspended league is read-only (step 2.167).
  'admin.import.error.league-archived',
  'admin.import.error.league-suspended',
  'admin.import.error.invalid-input',
  'admin.import.error.no-file',
  // An archived season is read-only (O-12, step 2.130).
  'admin.import.error.scores-not-allowed',
  'admin.import.error.season-archived',
  'admin.import.error.no-season',
  'admin.import.error.season-not-found',
  'admin.import.error.file-too-large',
  'admin.import.error.no-account',
  'admin.import.error.import-not-found',
  'admin.import.error.changed-since-read',
  'admin.import.error.not-ready',
  'admin.import.error.not-applied',
  'admin.import.error.not-reading',
  'admin.import.error.report-unreadable',
  'admin.import.error.record-unreadable',
  'admin.import.error.revision-out-of-date',
  'admin.import.error.draft-unreadable',
  'admin.import.error.draft-too-large',
  'admin.import.error.draft-changed',
  'admin.import.error.teams-changed',
  'admin.import.error.team-left',
  'admin.import.error.venues-changed',
  'admin.import.error.change-refused',
  // Rows left out of a fixtures file (step 2.326, T-1000).
  'admin.import.error.all-left-out',
  'admin.import.error.left-out-not-named',
  // A people-and-teams file (step 2.75).
  'admin.import.error.ages-unconfirmed',
  'admin.import.error.birth-date-in-future',
  'admin.import.error.team-taken',
  'admin.import.error.jersey-taken',
  'admin.import.error.divisions-changed',
  'admin.import.error.people-changed',
  'admin.import.error.team-not-found',
  'admin.import.error.duplicate-unchosen',
  'admin.import.error.duplicates-changed',
  // Rows of one name in the file (step 2.296, S-295).
  'admin.import.error.same-name-unconfirmed',
  'admin.import.error.same-name-choices-differ',
];

export type ImportNotice = {
  readonly key: TextKey;
  readonly problem: boolean;
  /** After apply: the clashes the added games cause, when there are any. */
  readonly clashes?: number;
  /** The row a refusal is about (step 2.75 fix 1). */
  readonly rowNumber?: number;
  /** After "Record the final scores": the command's counts, said in words (step 2.336). */
  readonly scores?: ImportedScores;
  /** A refused people apply: what the admin had chosen, put back on the form (fix 1). */
  readonly kept?: PeopleChoices;
};

/**
 * What a refused step keeps for the page (fix 1), as the notice's `about`: `row.<n>`, each
 * duplicate's choice `dup.<row>.<person id or new>`, `ages` for the tick, and each group of
 * one name's answer `same.<first row>.one` or `same.<first row>.apart` (S-295).
 */
export function importAbout(result: ImportActionResult): readonly string[] {
  if (result.ok) return [];
  return [
    ...(result.rowNumber === undefined ? [] : [`row.${result.rowNumber}`]),
    ...(result.kept?.duplicates.map((d) => `dup.${d.rowNumber}.${d.personId}`) ?? []),
    ...(result.kept?.agesConfirmed === true ? ['ages'] : []),
    ...(result.kept?.sameInFile.map(
      (g) => `same.${g.rowNumber}.${g.onePerson ? 'one' : 'apart'}`,
    ) ?? []),
  ];
}

/** The row and the kept choices, read back from `about`; anything else in it is ignored. */
function keptOf(about: readonly string[] | undefined): Pick<ImportNotice, 'rowNumber' | 'kept'> {
  if (about === undefined || about.length === 0) return {};
  const choices = peopleChoicesOf(
    Object.fromEntries([
      ['shown', about.flatMap((a) => /^dup\.(\d{1,5})\./.exec(a)?.[1] ?? []).join(',')],
      ...about.flatMap((a) => {
        const m = /^dup\.(\d{1,5})\.(.+)$/.exec(a);
        return m === null ? [] : [[`dup-${m[1]}`, m[2]]];
      }),
      ['agesConfirmed', about.includes('ages') ? 'yes' : ''],
      ...about.flatMap((a) => {
        const m = /^same\.(\d{1,5})\.(one|apart)$/.exec(a);
        return m === null ? [] : [[`same-${m[1]}`, m[2]]];
      }),
    ]),
  );
  const row = about.flatMap((a) => /^row\.(\d{1,5})$/.exec(a)?.[1] ?? [])[0];
  return {
    ...(row === undefined ? {} : { rowNumber: Number(row) }),
    kept: {
      duplicates: choices.duplicates,
      agesConfirmed: choices.agesConfirmed,
      sameInFile: choices.sameInFile,
    },
  };
}

/** The notice's `thing` when a step names no import (an upload refused before it made one). */
export const noImport = 'none';

/**
 * What a step leaves as `said`: `done.<step>`, `done.apply.<clashes>`,
 * `done.record-scores.<counts>` (step 2.336), or `problem.<code>`.
 */
export function importSaid(
  result:
    | {
        readonly ok: true;
        readonly clashCount?: number;
        readonly childrenInFullWasCleared?: boolean;
        readonly scores?: ImportedScores;
      }
    | { readonly ok: false; readonly code: string },
  action: string,
): string {
  if (!result.ok) return `problem.${result.code}`;
  if (action === 'undo-people' && result.childrenInFullWasCleared === true) {
    return 'done.undo-people.children';
  }
  if (action === 'record-scores' && result.scores !== undefined) {
    return `done.record-scores.${scoreCountsText(result.scores)}`;
  }
  const clashes = result.clashCount ?? 0;
  return action === 'apply' && clashes > 0 ? `done.apply.${clashes}` : `done.${action}`;
}

/**
 * The notice the page took, read back for the import it shows (`noImport` for none);
 * undefined for no notice, one about another import, or one it did not leave.
 */
export function importNotice(
  notice: SavedNotice | undefined,
  shownImport: string | undefined,
): ImportNotice | undefined {
  if (notice === undefined || notice.screen !== 'import') return undefined;
  if (notice.thing !== (shownImport ?? noImport)) return undefined;
  const [kind, word, count, ...rest] = notice.said.split('.');
  if (rest.length > 0) return undefined;
  if (kind === 'done' && isImportAction(word)) {
    if (count === undefined) return { key: `admin.import.done.${word}`, problem: false };
    if (word === 'record-scores') {
      const scores = scoreCountsOf(count);
      return scores === undefined
        ? undefined
        : { key: 'admin.import.done.record-scores', problem: false, scores };
    }
    if (word === 'undo-people' && count === 'children') {
      return { key: 'admin.import.done.undo-people-children', problem: false };
    }
    if (word !== 'apply' || !/^[1-9]\d{0,5}$/.test(count)) return undefined;
    return { key: 'admin.import.done.apply', problem: false, clashes: Number(count) };
  }
  if (kind !== 'problem' || word === undefined || count !== undefined) return undefined;
  const key = `admin.import.error.${word}`;
  return {
    key: problemKeys.find((k) => k === key) ?? 'admin.import.error.unknown',
    problem: true,
    ...keptOf(notice.about),
  };
}
