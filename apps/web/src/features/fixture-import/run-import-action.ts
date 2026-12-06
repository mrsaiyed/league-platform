// One step of a fixture import from the screen's forms: the form's words become an imports
// command's input, and the command runs with the context the server worked out from the
// session (T-23). Which season a file goes into is the server's answer (the league's
// current season), never the form's; nothing here reads who is asking from the form.
// The screen shows only imports into the current season, so adding, undoing or forgetting
// one is refused, as not there, when it belongs to another season.
import {
  applyFixtureImport,
  discardFixtureImport,
  discardPeopleImport,
  applyPeopleImport,
  getFixtureImport,
  getPeopleImport,
  recordImportedScores,
  startPeopleImport,
  undoPeopleImport,
  maxReportBytes,
  startFixtureImport,
  undoFixtureImport,
  type CommandContext,
  type CommandDeps,
  type ImportedScoresRecorded,
  type ImportScoresTx,
  type PeopleImportTx,
} from '@srleagues/core';

// The last four are a people-and-teams file's own steps (step 2.75); each kind's discard
// calls its own command (step 2.296), from its own action (step 2.298).
export const importActions = [
  'upload',
  'apply',
  'undo',
  'discard',
  'upload-people',
  'apply-people',
  'undo-people',
  'discard-people',
  // "Record the final scores" on a past fixtures import (step 2.336, S-385).
  'record-scores',
] as const;
export type ImportAction = (typeof importActions)[number];

export function isImportAction(value: unknown): value is ImportAction {
  return importActions.some((a) => a === value);
}

/** What a form held: text by field name, and the uploaded file's name and text. */
export type ImportFields = {
  readonly text: Readonly<Record<string, string | undefined>>;
  readonly file?: { readonly name: string; readonly text: string } | undefined;
};

export type ImportActionResult =
  | {
      readonly ok: true;
      readonly importId: string;
      /** After apply: how many clashes the added games cause, to say so at once. */
      readonly clashCount?: number;
      /** After a people undo: the apply had set "children in full" back to no (S-109). */
      readonly childrenInFullWasCleared?: boolean;
      /** After "Record the final scores": the command's own counts (step 2.336). */
      readonly scores?: ImportedScoresRecorded;
    }
  | {
      readonly ok: false;
      readonly code: string;
      readonly importId?: string;
      /** The row a refusal is about (step 2.75 fix 1). */
      readonly rowNumber?: number;
      /** A refused people apply: the admin's choices, to put back on the form (fix 1). */
      readonly kept?: PeopleChoices;
    };

/**
 * What the admin chose on a people preview: each duplicate's person (or 'new'), the tick, and
 * for each group of rows of one name, by its first row, one person or not (S-295).
 */
export type PeopleChoices = {
  readonly duplicates: readonly { readonly rowNumber: number; readonly personId: string }[];
  readonly agesConfirmed: boolean;
  readonly sameInFile: readonly { readonly rowNumber: number; readonly onePerson: boolean }[];
};

const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The rows the admin ticked to leave out of a fixtures import (step 2.326): each named row,
 * or every row the preview named when "leave out every row" is ticked.
 */
export function leftOutRowsOf(text: ImportFields['text']): readonly number[] {
  const flagged = (text['flagged'] ?? '')
    .split(',')
    .filter((n) => /^\d{1,5}$/.test(n))
    .map(Number);
  if (text['leaveOutAll'] === 'yes') return flagged;
  return flagged.filter((row) => text[`leaveOut-${row}`] === 'yes');
}

/**
 * The people preview's form (fix 1): `shown` lists the rows shown as possible duplicates,
 * and `dup-<row>` holds each one's choice, a person's id or `new`. A row with no choice
 * sends none: the apply refuses it, never picks for the admin (S-281). `same-<row>` holds a
 * group of one name's answer, `one` or `apart`; a group with none sends none (S-295).
 */
export function peopleChoicesOf(text: ImportFields['text']): PeopleChoices & {
  readonly shown: readonly number[];
} {
  const shown = (text['shown'] ?? '')
    .split(',')
    .filter((n) => /^\d{1,5}$/.test(n))
    .map(Number);
  const duplicates = shown.flatMap((rowNumber) => {
    const chosen = text[`dup-${rowNumber}`];
    return chosen === 'new' || (chosen !== undefined && uuidPattern.test(chosen))
      ? [{ rowNumber, personId: chosen.toLowerCase() }]
      : [];
  });
  const sameInFile = Object.entries(text).flatMap(([name, value]) => {
    const row = /^same-(\d{1,5})$/.exec(name)?.[1];
    return row !== undefined && (value === 'one' || value === 'apart')
      ? [{ rowNumber: Number(row), onePerson: value === 'one' }]
      : [];
  });
  return { shown, duplicates, agesConfirmed: text['agesConfirmed'] === 'yes', sameInFile };
}

/**
 * The largest file the screen reads: the import keeps the text in its row until the worker
 * has read it, and refuses more than this (startFixtureImport), so a larger file is refused
 * before it is read. The web app lets a server action's form be up to 2 MB
 * (next.config.ts), so a file a little over this limit reaches this check and gets our
 * notice instead of the framework's error.
 */
export const maxUploadBytes = maxReportBytes;

function versionOf(text: string | undefined): number | undefined {
  const trimmed = (text ?? '').trim();
  return /^\d+$/.test(trimmed) ? Number(trimmed) : undefined;
}

export async function runImportAction(
  action: ImportAction,
  fields: ImportFields,
  context: CommandContext,
  deps: CommandDeps<PeopleImportTx & ImportScoresTx>,
  seasonId: string | undefined,
): Promise<ImportActionResult> {
  const importId = fields.text['importId'];
  if (action !== 'upload' && action !== 'upload-people') {
    const refused: ImportActionResult = {
      ok: false,
      code: 'import-not-found',
      ...(importId ? { importId } : {}),
    };
    if (seasonId === undefined || importId === undefined) return refused;
    const found = action.endsWith('-people')
      ? await getPeopleImport(context, { importId }, deps)
      : await getFixtureImport(context, { importId }, deps);
    if (!found.ok) return { ok: false, code: found.error.code, importId };
    if (found.value.seasonId !== seasonId) return refused;
  }
  switch (action) {
    case 'upload':
    case 'upload-people': {
      if (seasonId === undefined) return { ok: false, code: 'no-season' };
      const file = fields.file;
      if (file === undefined || file.text.trim() === '') return { ok: false, code: 'no-file' };
      const name = file.name.trim().slice(0, 255);
      const input = { seasonId, fileName: name === '' ? null : name, fileText: file.text };
      const started =
        action === 'upload'
          ? await startFixtureImport(context, input, deps)
          : await startPeopleImport(context, input, deps);
      return started.ok
        ? { ok: true, importId: started.value.importId }
        : { ok: false, code: started.error.code };
    }
    case 'apply': {
      const applied = await applyFixtureImport(
        context,
        {
          importId,
          version: versionOf(fields.text['version']),
          leaveOut: leftOutRowsOf(fields.text),
        },
        deps,
      );
      return applied.ok
        ? { ok: true, importId: importId ?? '', clashCount: applied.value.clashCount }
        : { ok: false, code: applied.error.code, ...(importId ? { importId } : {}) };
    }
    case 'undo': {
      const undone = await undoFixtureImport(
        context,
        { importId, version: versionOf(fields.text['version']) },
        deps,
      );
      return undone.ok
        ? { ok: true, importId: importId ?? '' }
        : { ok: false, code: undone.error.code, ...(importId ? { importId } : {}) };
    }
    case 'apply-people': {
      const choices = peopleChoicesOf(fields.text);
      const applied = await applyPeopleImport(
        context,
        {
          importId,
          version: versionOf(fields.text['version']),
          shownDuplicates: choices.shown,
          duplicates: choices.duplicates,
          agesConfirmed: choices.agesConfirmed,
          sameInFile: choices.sameInFile,
        },
        deps,
      );
      if (applied.ok) return { ok: true, importId: importId ?? '' };
      return {
        ok: false,
        code: applied.error.code,
        ...(importId ? { importId } : {}),
        ...('rowNumber' in applied.error ? { rowNumber: applied.error.rowNumber } : {}),
        kept: {
          duplicates: choices.duplicates,
          agesConfirmed: choices.agesConfirmed,
          sameInFile: choices.sameInFile,
        },
      };
    }
    case 'undo-people': {
      const undone = await undoPeopleImport(
        context,
        { importId, version: versionOf(fields.text['version']) },
        deps,
      );
      return undone.ok
        ? {
            ok: true,
            importId: importId ?? '',
            childrenInFullWasCleared: undone.value.childrenInFullWasCleared,
          }
        : { ok: false, code: undone.error.code, ...(importId ? { importId } : {}) };
    }
    case 'record-scores': {
      const done = await recordImportedScores(context, { importId }, deps);
      // Refused: the command needs both import and score (step 2.346), so it says that.
      const code = done.ok || done.error.code !== 'not-allowed' ? undefined : 'scores-not-allowed';
      return done.ok
        ? { ok: true, importId: importId ?? '', scores: done.value }
        : { ok: false, code: code ?? done.error.code, ...(importId ? { importId } : {}) };
    }
    case 'discard':
    case 'discard-people': {
      const discarded =
        action === 'discard-people'
          ? await discardPeopleImport(context, { importId }, deps)
          : await discardFixtureImport(context, { importId }, deps);
      return discarded.ok
        ? { ok: true, importId: importId ?? '' }
        : { ok: false, code: discarded.error.code, ...(importId ? { importId } : {}) };
    }
  }
}
