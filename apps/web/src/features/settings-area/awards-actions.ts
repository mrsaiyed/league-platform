'use server';
// League settings → Awards (step 2.282): "Rename" for one award the league gives. Who acts
// and in which league come from the session (T-23); content.rename_award_type checks who may
// (`content.edit`) and the version read, and a refusal is said beside the box in plain words.
import {
  addAwardType,
  changeAward,
  clearAwardNote,
  giveAward,
  removeAward,
  removeAwardType,
  renameAwardType,
  type Result,
} from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSavedAt, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { problemKey } from './answer.ts';
import { awardsPlace } from './awards-place.ts';
import { sectionAddress } from './section-address.ts';
import { settingQuery } from './settings-sections.ts';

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
  return await answerSavedAt(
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
  return await answerSavedAt(
    context,
    { screen: 'awards', thing: input.awardId, said: 'saved' },
    `${at}#${awardsPlace}`,
  );
}

type AwardResult = Result<unknown, { readonly code: string }>;

/** The step 2.305 forms' one way through: the session's league, once per request, a refusal said. */
async function runAward(
  form: FormData,
  command: { readonly commandName: string },
  call: (
    context: ReturnType<typeof commandContextOf>,
    fields: Readonly<Record<string, string>>,
    deps: NonNullable<Awaited<ReturnType<typeof webPorts>>['awards']['deps']>,
  ) => Promise<AwardResult>,
  thing: (fields: Readonly<Record<string, string>>) => string,
): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const { awards } = await webPorts();
  const deps = awards.deps;
  const result: AwardResult =
    deps === null
      ? { ok: false, error: { code: 'not-allowed' } }
      : await sameRequestsHere<AwardResult>().once(requestKeyOf(context, fields), () =>
          call(context, fields, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const why = t(problemKey({ problem: `${command.commandName}.${code}` }) ?? 'error.unknown');
    return refusedWith(code, fields, code === 'invalid-input' ? ['name'] : [], why);
  }
  // Back to the season the admin was working on (its own page, step 2.305).
  const season = fields['awardSeason'];
  const at =
    season === undefined
      ? sectionAddress(view.context.league, 'league')
      : sectionAddress(view.context.league, 'league', {
          [settingQuery]: 'awards',
          awardSeason: season,
        });
  return await answerSavedAt(
    context,
    { screen: 'awards', thing: thing(fields), said: 'saved' },
    `${at}#${awardsPlace}`,
  );
}

/** A winner as the forms send it: `person:<id>` or `team:<id>`; anything else is none. */
function winnerOf(fields: Readonly<Record<string, string>>) {
  const [kind, id] = (fields['winner'] ?? '').split(':');
  const round = fields['round'] ?? '';
  return {
    roundId: round === '' ? null : round,
    personId: kind === 'person' && id !== undefined ? id : null,
    teamId: kind === 'team' && id !== undefined ? id : null,
  };
}

/** "Add award" (step 2.305): a new award the league gives, weekly or once a season. */
export async function addAwardTypeAction(_state: FormState, form: FormData): Promise<FormState> {
  return runAward(
    form,
    addAwardType,
    (context, fields, deps) =>
      addAwardType(
        context,
        { name: fields['name'] ?? '', cadence: fields['cadence'] === 'round' ? 'round' : 'season' },
        deps,
      ),
    () => 'new-award-type',
  );
}

/** "Remove award" (step 2.305): refused, with its reason, while it has been given. */
export async function removeAwardTypeAction(_state: FormState, form: FormData): Promise<FormState> {
  return runAward(
    form,
    removeAwardType,
    (context, fields, deps) =>
      removeAwardType(
        context,
        { awardTypeId: fields['awardType'] ?? '', version: Number(fields['version'] ?? '') },
        deps,
      ),
    (fields) => fields['awardType'] ?? '',
  );
}

/** "Give" (step 2.305): an award, by hand, to a person or a team of the season. */
export async function giveAwardAction(_state: FormState, form: FormData): Promise<FormState> {
  return runAward(
    form,
    giveAward,
    (context, fields, deps) =>
      giveAward(
        context,
        {
          seasonId: fields['season'] ?? '',
          awardTypeId: fields['awardType'] ?? '',
          ...winnerOf(fields),
        },
        deps,
      ),
    () => 'new-award',
  );
}

/** "Change" (step 2.305): an award's winner, and its week for a weekly one. */
export async function changeAwardAction(_state: FormState, form: FormData): Promise<FormState> {
  return runAward(
    form,
    changeAward,
    (context, fields, deps) =>
      changeAward(
        context,
        {
          awardId: fields['award'] ?? '',
          version: Number(fields['version'] ?? ''),
          ...winnerOf(fields),
        },
        deps,
      ),
    (fields) => fields['award'] ?? '',
  );
}

/** "Remove" (step 2.305): an award given, by hand or from the old site. */
export async function removeAwardAction(_state: FormState, form: FormData): Promise<FormState> {
  return runAward(
    form,
    removeAward,
    (context, fields, deps) =>
      removeAward(
        context,
        { awardId: fields['award'] ?? '', version: Number(fields['version'] ?? '') },
        deps,
      ),
    (fields) => fields['award'] ?? '',
  );
}
