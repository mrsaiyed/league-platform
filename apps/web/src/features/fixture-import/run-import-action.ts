// One step of a fixture import from the screen's forms: the form's words become an imports
// command's input, and the command runs with the context the server worked out from the
// session (T-23). Which season a file goes into is the server's answer (the league's
// current season), never the form's; nothing here reads who is asking from the form.
// The screen shows only imports into the current season, so adding, undoing or forgetting
// one is refused, as not there, when it belongs to another season.
import {
  applyFixtureImport,
  discardFixtureImport,
  applyPeopleImport,
  getFixtureImport,
  getPeopleImport,
  startPeopleImport,
  undoPeopleImport,
  maxReportBytes,
  startFixtureImport,
  undoFixtureImport,
  type CommandContext,
  type CommandDeps,
  type PeopleImportTx,
} from '@srleagues/core';

// The last three are a people-and-teams file's own steps (step 2.75); discard serves both.
export const importActions = [
  'upload',
  'apply',
  'undo',
  'discard',
  'upload-people',
  'apply-people',
  'undo-people',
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
    }
  | { readonly ok: false; readonly code: string; readonly importId?: string };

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
  deps: CommandDeps<PeopleImportTx>,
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
    // Forgetting a file still being read serves both kinds.
    const either =
      action === 'discard' && !found.ok
        ? await getPeopleImport(context, { importId }, deps)
        : found;
    if (!either.ok) return { ok: false, code: either.error.code, importId };
    if (either.value.seasonId !== seasonId) return refused;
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
        { importId, version: versionOf(fields.text['version']) },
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
      const applied = await applyPeopleImport(
        context,
        {
          importId,
          version: versionOf(fields.text['version']),
          // S-281: a possible duplicate uses the person already there unless the admin says
          // otherwise on the preview; never merged without being shown.
          duplicates: fields.text['duplicates'] === 'add-new' ? 'add-new' : 'use-existing',
          agesConfirmed: fields.text['agesConfirmed'] === 'yes',
        },
        deps,
      );
      return applied.ok
        ? { ok: true, importId: importId ?? '' }
        : { ok: false, code: applied.error.code, ...(importId ? { importId } : {}) };
    }
    case 'undo-people': {
      const undone = await undoPeopleImport(
        context,
        { importId, version: versionOf(fields.text['version']) },
        deps,
      );
      return undone.ok
        ? { ok: true, importId: importId ?? '' }
        : { ok: false, code: undone.error.code, ...(importId ? { importId } : {}) };
    }
    case 'discard': {
      const discarded = await discardFixtureImport(context, { importId }, deps);
      return discarded.ok
        ? { ok: true, importId: importId ?? '' }
        : { ok: false, code: discarded.error.code, ...(importId ? { importId } : {}) };
    }
  }
}
