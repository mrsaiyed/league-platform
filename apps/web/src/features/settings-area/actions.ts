'use server';
// The League settings screen's server action (step 2.48): one form for each setting,
// which saves its value or goes back to the default. Plain form posts, so the screen
// works with no script in the page, and each runs the product's own command
// (runSettingsAction): who is acting and in which league come from the session.
import {
  clearSetting,
  declaredSettings,
  describeSetting,
  leagueUrl,
  renameShortName,
  setLeagueAudience,
  setLeagueName,
  setLeagueProfile,
  setLeagueTexts,
  setLeagueWording,
  setSetting,
} from '@srleagues/core';
import { wordKeys } from '@srleagues/contracts';
import { clearIntent, daysOf, tickValue, valueOf, versionOf } from './form-input.ts';
import { runArchive, runPublish } from './run-publish.ts';
import { sectionAddress } from './section-address.ts';
import { sectionOf } from './settings-sections.ts';
import { runSettingsAction, type SettingsAction } from './run-settings-action.ts';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalCode } from '../../server/league-locked.ts';
import { t, type TextKey } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSavedAt, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import {
  profileRefusal,
  wordBox,
  type ProfileFormName,
  type ProfileSaid,
} from './profile-form-answer.ts';
import { profilePlace, settingPlace, sitePlace, wordsPlace } from './profile-place.ts';
import { settingRefusal, type SettingSaid } from './setting-form-answer.ts';

type SettingResult =
  | { readonly kind: 'done'; readonly said: SettingSaid }
  | { readonly kind: 'refused'; readonly command: string; readonly code: string };

/**
 * One setting's form (step 2.48): saves its value, or with `intent=clear` goes back to the
 * default. Since step 2.155 part 4 (T-417) it answers in the response to the post, as
 * Profile's: carried out once (a second tap with the same token gets the first answer);
 * refused, every box as typed, the wrong one marked and the setting named; saved,
 * "Saved: …" beside the setting, once. The league and the person come from the session.
 */
/** A season's short name as its address holds it; anything else is not sent back. */
const seasonSlugPattern = /^[a-z0-9][a-z0-9-]{0,79}$/u;

export async function saveSettingAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const { adminSettings: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const key = fields['key'] ?? '';
  const setting = declaredSettings.get(key);
  const described = setting === undefined ? undefined : describeSetting(setting);
  const result = await sameRequestsHere<SettingResult>().once(
    requestKeyOf(context, { ...fields, settingForm: key }),
    async (): Promise<SettingResult> => {
      const version = versionOf(fields);
      if (fields['intent'] === clearIntent) {
        // Going back to the default needs the version of the value being removed.
        const cleared = await clearSetting(
          context,
          { level: 'league', key, version: version ?? Number.NaN },
          ports.deps,
        );
        return cleared.ok
          ? { kind: 'done', said: 'settingCleared' }
          : { kind: 'refused', command: clearSetting.commandName, code: cleared.error.code };
      }
      // The box ticked to confirm a value that asks for it (R-14); the command checks it.
      const confirmed = fields['confirmed'] === 'yes';
      // A yes-or-no setting drawn as one box to tick (the parents' confirmation, record
      // 065): ticked is yes and confirmed, unticked is no.
      const field = described?.field;
      const value =
        field === undefined
          ? undefined
          : field.kind === 'toggle' && fields['value'] === tickValue
            ? confirmed
            : field.kind === 'days'
              ? daysOf(fields)
              : valueOf(field, fields['value']);
      const saved = await setSetting(
        context,
        { level: 'league', key, value, version, confirmed },
        ports.deps,
      );
      return saved.ok
        ? { kind: 'done', said: 'setting' }
        : { kind: 'refused', command: setSetting.commandName, code: saved.error.code };
    },
  );
  if (result.kind === 'refused') {
    const label = (described?.label ?? 'adminSettings.field.value') as TextKey;
    const asTick = fields['value'] === tickValue;
    // In an archived or suspended league, said by its state (step 2.167).
    const code = lockedRefusalCode(result.code, view.context.league.status);
    const refusal = settingRefusal(label, result.command, code, asTick);
    // Not allowed: said where it was tapped, the page not drawn again (as Profile).
    if (result.code === 'not-allowed') {
      return { kind: 'refused', code: result.code, typed: fields, wrong: [], said: refusal.said };
    }
    const savedNow =
      result.code === 'changed-since-read'
        ? {
            label: t('adminSettings.savedNow'),
            nothing: t('adminSettings.savedNowNothing'),
            ticked: t('adminSettings.savedNowTicked'),
            unticked: t('adminSettings.savedNowUnticked'),
          }
        : undefined;
    return refusedWith(result.code, fields, refusal.wrong, refusal.said, savedNow);
  }
  const notice = { screen: 'settings', thing: key, said: result.said } as const;
  // A setting saved on Season settings goes back to the season picked there (step 2.363).
  const season = fields['season'] ?? '';
  const keep = seasonSlugPattern.test(season) ? { season } : {};
  const at = sectionAddress(view.context.league, sectionOf(key), keep);
  // Back to the section, scripts on or off (T-822, S-242): its row says "Saved" once.
  return await answerSavedAt(context, notice, `${at}#${settingPlace(key)}`);
}

/**
 * Publishes the league (step 2.240, U-9): the Publish button's form, after the page asked
 * once. What it does is runPublish's; the league and the person come from the session.
 */
export async function publishLeagueAction(form: FormData): Promise<never> {
  return runSettingsAction(form, ({ context, ports, fields }) =>
    runPublish(context, ports.deps, versionOf(fields) ?? Number.NaN),
  );
}

// League settings → Profile (step 2.125 part 2): each form runs the product's own command.
// Since step 2.155 part 3 (T-416) each answers in the response to the post: refused, every
// box as typed, the wrong one marked and named; saved, "Saved: …" beside the form, once.

type ProfileResult =
  | { readonly kind: 'done'; readonly said: ProfileSaid; readonly slug?: string }
  | {
      readonly kind: 'refused';
      readonly command: string;
      readonly code: string;
      readonly issues?: readonly { readonly path: string }[];
    };

const refusedBy = (
  command: { readonly commandName: string },
  error: { readonly code: string },
): ProfileResult => {
  const { issues } = error as { readonly issues?: readonly { readonly path: string }[] };
  return {
    kind: 'refused',
    command: command.commandName,
    code: error.code,
    ...(issues === undefined ? {} : { issues }),
  };
};

/**
 * One Profile form's post, carried out once (a second tap with the same token gets the
 * first answer) and answered where it was sent. The league and the person come from the
 * session (T-23); the page check refuses anyone who may not open League settings.
 */
async function answerProfileForm(
  formName: ProfileFormName,
  form: FormData,
  work: (action: SettingsAction) => Promise<ProfileResult>,
): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const { adminSettings: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const result = await sameRequestsHere<ProfileResult>().once(
    requestKeyOf(context, { ...fields, profileForm: formName }),
    () => work({ context, ports, fields }),
  );
  if (result.kind === 'refused') {
    const code = lockedRefusalCode(result.code, view.context.league.status);
    const refusal = profileRefusal(formName, result.command, code, result.issues);
    // Not allowed: said where it was tapped, the page not drawn again (as a team's page).
    if (result.code === 'not-allowed') {
      return { kind: 'refused', code: result.code, typed: fields, wrong: [], said: refusal.said };
    }
    const savedNow =
      result.code === 'changed-since-read'
        ? {
            label: t('adminSettings.savedNow'),
            nothing: t('adminSettings.savedNowNothing'),
            ticked: t('adminSettings.savedNowTicked'),
            unticked: t('adminSettings.savedNowUnticked'),
          }
        : undefined;
    return refusedWith(result.code, fields, refusal.wrong, refusal.said, savedNow);
  }
  const notice = { screen: 'settings', thing: formName, said: result.said } as const;
  if (result.slug !== undefined) {
    // A new short name is a new address: the browser goes there, scripts on or off.
    const league = { ...view.context.league, slug: result.slug };
    const at = sectionAddress(league, 'league');
    return await answerSavedAt(context, notice, `${at}#${profilePlace}`);
  }
  const at = sectionAddress(view.context.league, 'league');
  const place = formName === 'words' ? wordsPlace : formName === 'site' ? sitePlace : profilePlace;
  // Back to the section, scripts on or off (T-822, S-242): its row says "Saved" once.
  return await answerSavedAt(context, notice, `${at}#${place}`);
}

/** The name the league shows (setLeagueName). */
export async function saveLeagueNameAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerProfileForm('name', form, async ({ context, ports, fields }) => {
    const input = { name: fields['name'] ?? '', version: versionOf(fields) ?? Number.NaN };
    const result = await setLeagueName(context, input, ports.deps);
    return result.ok ? { kind: 'done', said: 'name' } : refusedBy(setLeagueName, result.error);
  });
}

/** The short name in the league's address; the old one forwards for 12 months (U-7). */
export async function renameShortNameAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerProfileForm('shortName', form, async ({ context, ports, fields }) => {
    const input = { slug: fields['slug'] ?? '', version: versionOf(fields) ?? Number.NaN };
    const result = await renameShortName(context, input, ports.deps);
    return result.ok
      ? { kind: 'done', said: 'shortName', slug: result.value.slug }
      : refusedBy(renameShortName, result.error);
  });
}

/** How people reach the league, where it plays, its clock and its listing (U-10). */
export async function saveLeagueProfileAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return answerProfileForm('profile', form, async ({ context, ports, fields }) => {
    const input = {
      contactEmail: fields['contactEmail'] ?? '',
      city: fields['city'] ?? '',
      timeZone: fields['timeZone'] ?? '',
      listed: fields['listed'] === 'yes',
      version: versionOf(fields) ?? Number.NaN,
    };
    const result = await setLeagueProfile(context, input, ports.deps);
    if (!result.ok) return refusedBy(setLeagueProfile, result.error);
    return {
      kind: 'done',
      said: result.value.clearedChildrenInFull === true ? 'firstChild' : 'profile',
    };
  });
}

/** The league's own words (step 2.139, U-4): every box as typed; an empty one is ours. */
export async function saveLeagueWordingAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return answerProfileForm('words', form, async ({ context, ports, fields }) => {
    const words = Object.fromEntries(
      wordKeys.map((key) => [
        key,
        { one: fields[wordBox(key, 'one')] ?? '', many: fields[wordBox(key, 'many')] ?? '' },
      ]),
    );
    const input = { words, version: versionOf(fields) ?? Number.NaN };
    const result = await setLeagueWording(context, input, ports.deps);
    return result.ok ? { kind: 'done', said: 'words' } : refusedBy(setLeagueWording, result.error);
  });
}

/**
 * The league's own words on its site (step 2.285): every box as typed; an empty one is
 * none. setLeagueTexts decides again (plain text, the limits, a web address).
 */
export async function saveLeagueTextsAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerProfileForm('site', form, async ({ context, ports, fields }) => {
    const input = {
      description: fields['description'] ?? '',
      about: fields['about'] ?? '',
      rules: fields['rules'] ?? '',
      contactLink: fields['contactLink'] ?? '',
      // The tick (ListForm's "yes"), S-283: the email is shown only when ticked.
      showContactEmail: fields['showContactEmail'] === 'yes',
      version: versionOf(fields) ?? Number.NaN,
    };
    const result = await setLeagueTexts(context, input, ports.deps);
    return result.ok ? { kind: 'done', said: 'site' } : refusedBy(setLeagueTexts, result.error);
  });
}

/** Who plays (R-14, R-29): the tick a move toward adults asks for; the command decides. */
export async function saveLeagueAudienceAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return answerProfileForm('whoPlays', form, async ({ context, ports, fields }) => {
    const input = {
      audience: fields['audience'] ?? '',
      confirmed: fields['confirmed'] === 'yes',
      version: versionOf(fields) ?? Number.NaN,
    };
    const result = await setLeagueAudience(context, input, ports.deps);
    if (!result.ok) return refusedBy(setLeagueAudience, result.error);
    const { clearedChildrenInFull, clearedNamesChoice, unlisted } = result.value;
    return {
      kind: 'done',
      said:
        clearedChildrenInFull || clearedNamesChoice || unlisted
          ? 'audienceClearedFullNames'
          : 'whoPlays',
    };
  });
}

/** Archive a published league, or bring an archived one back (U-9, U-14). */
export async function changeLeagueStatusAction(form: FormData): Promise<never> {
  return runSettingsAction(form, ({ context, ports, fields }) =>
    runArchive(
      context,
      ports.deps,
      fields['to'] === 'archived' ? 'archived' : 'live',
      versionOf(fields) ?? Number.NaN,
    ),
  );
}
