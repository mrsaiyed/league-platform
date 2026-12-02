'use server';
// League settings → Awards (step 2.282): "Rename" for one award the league gives. Who acts
// and in which league come from the session (T-23); content.rename_award_type checks who may
// (`content.edit`) and the version read, and a refusal is said beside the box in plain words.
import { clearAwardNote, renameAwardType, type Result } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSavedAt, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { problemKey } from './answer.ts';
import { awardsPlace } from './awards-place.ts';
import { sectionAddress } from './section-address.ts';

type RenameResult = Result<unknown, { readonly code: string }>;

/** "Rename" (an award): its new name, at the version the form was drawn with. */
export async function renameAwardAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const { awards } = await webPorts();
  const deps = awards.deps;
  const input = {
    awardTypeId: fields['awardType'] ?? '',
    name: fields['name'] ?? '',
    version: Number(fields['version'] ?? ''),
  };
  const result: RenameResult =
    deps === null
      ? { ok: false, error: { code: 'not-allowed' } }
      : await sameRequestsHere<RenameResult>().once(requestKeyOf(context, fields), () =>
          renameAwardType(context, input, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const why = t(
      problemKey({ problem: `${renameAwardType.commandName}.${code}` }) ?? 'error.unknown',
    );
    return refusedWith(code, fields, code === 'invalid-input' ? ['name'] : [], why);
  }
  const at = sectionAddress(view.context.league, 'league');
  return answerSavedAt(
    context,
    { screen: 'awards', thing: input.awardTypeId, said: 'saved' },
    `${at}#${awardsPlace}`,
  );
}

/**
 * "Remove this name" (a kept note, T-921): the award stays with no winner. Nothing of the
 * name goes in the answer; an award already cleared or not there answers "Saved" too.
 */
export async function clearAwardNoteAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const { awards } = await webPorts();
  const deps = awards.deps;
  const input = { awardId: fields['award'] ?? '' };
  const result: RenameResult =
    deps === null
      ? { ok: false, error: { code: 'not-allowed' } }
      : await sameRequestsHere<RenameResult>().once(requestKeyOf(context, fields), () =>
          clearAwardNote(context, input, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const why = t(
      problemKey({ problem: `${clearAwardNote.commandName}.${code}` }) ?? 'error.unknown',
    );
    return refusedWith(code, fields, [], why);
  }
  const at = sectionAddress(view.context.league, 'league');
  return answerSavedAt(
    context,
    { screen: 'awards', thing: input.awardId, said: 'saved' },
    `${at}#${awardsPlace}`,
  );
}
