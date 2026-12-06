'use server';
// The fixture import screen's server actions. Who is asking and which league come from the
// session and the address (loadLeaguePage), never from the form; the form only says which
// import and what to do, and carries the file. Each action sends the browser back to the
// screen with the import to show in the address and its answer in a one-time notice kept on
// the server (import-notice.ts, T-434), never in the address.
import { leagueUrl } from '@srleagues/core';
import { redirect } from 'next/navigation';
import { webPorts } from '../../server/container.ts';
import { commandContextOf } from '../../server/context.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalCode } from '../../server/league-locked.ts';
import { noticeHolderOf, savedNoticesHere } from '../../server/saved-notice.ts';
import { importAbout, importSaid, noImport } from './import-notice.ts';
import {
  maxUploadBytes,
  runImportAction,
  type ImportAction,
  type ImportActionResult,
} from './run-import-action.ts';

async function act(action: ImportAction, form: FormData): Promise<never> {
  const text: Record<string, string> = {};
  let upload: File | undefined;
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string') text[name] = value;
    else if (name === 'file') upload = value;
  }
  // The route's league value only finds the page again; the gate checks it against the
  // address the proxy wrote down, and the context below is built from that.
  const view = await loadLeaguePage(text['league'] ?? '', 'admin', 'schedule');
  const { fixtureImport } = await webPorts();
  const context = commandContextOf(view.context);
  const answered: ImportActionResult = await (async () => {
    if (upload !== undefined && upload.size > maxUploadBytes) {
      return { ok: false, code: 'file-too-large' };
    }
    const file =
      upload === undefined || upload.size === 0
        ? undefined
        : { name: upload.name, text: await upload.text() };
    // Uploads go into the current season, and only its imports may be changed (as the page
    // shows only those).
    const season = await fixtureImport.currentSeasonOf(context.leagueId);
    const ran = await runImportAction(
      action,
      { text, file },
      context,
      fixtureImport.deps,
      season?.id,
    );
    // On the made-up database the app reads the upload itself (the worker's turn).
    if (ran.ok && ran.importId !== '' && (action === 'upload' || action === 'upload-people')) {
      await fixtureImport.readQueued?.(context.leagueId, ran.importId);
    }
    return ran;
  })();
  // In an archived or suspended league, said by its state (step 2.167).
  const result: ImportActionResult = answered.ok
    ? answered
    : { ...answered, code: lockedRefusalCode(answered.code, view.context.league.status) };
  const query = new URLSearchParams();
  const shown = result.importId;
  if (shown !== undefined && shown !== '') query.set('import', shown);
  const holder = noticeHolderOf(context);
  if (holder !== undefined) {
    await savedNoticesHere().leave(holder, {
      screen: 'import',
      thing: shown === undefined || shown === '' ? noImport : shown,
      said: importSaid(result, action),
      // A refused people apply keeps the row and the admin's choices (step 2.75 fix 1).
      ...(importAbout(result).length === 0 ? {} : { about: importAbout(result) }),
    });
  }
  const back = leagueUrl(view.context.league, 'admin-area', {
    area: 'schedule',
    subpath: ['import'],
  });
  const words = query.toString();
  return redirect(words === '' ? back : `${back}?${words}`);
}

export async function uploadFixturesAction(form: FormData): Promise<never> {
  return act('upload', form);
}
export async function applyImportAction(form: FormData): Promise<never> {
  return act('apply', form);
}
export async function undoImportAction(form: FormData): Promise<never> {
  return act('undo', form);
}
export async function discardImportAction(form: FormData): Promise<never> {
  return act('discard', form);
}
/** "Record the final scores" on a past import (step 2.336). */
export async function recordScoresAction(form: FormData): Promise<never> {
  return act('record-scores', form);
}
export async function discardPeopleAction(form: FormData): Promise<never> {
  return act('discard-people', form);
}
export async function uploadPeopleAction(form: FormData): Promise<never> {
  return act('upload-people', form);
}
export async function applyPeopleAction(form: FormData): Promise<never> {
  return act('apply-people', form);
}
export async function undoPeopleAction(form: FormData): Promise<never> {
  return act('undo-people', form);
}
