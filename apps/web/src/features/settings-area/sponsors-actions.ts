'use server';
// League settings → Your site → Sponsors (step 2.283): add, change, remove and move one
// sponsor. Who acts and in which league come from the session (T-23); the content commands
// check who may (`content.edit`) and the version read, and a refusal is said beside the
// form in plain words, with what was typed kept (scripts on or off). Since step 2.323
// (S-328) a sponsor's "Save" also keeps the logo chosen in its box, in the one
// content.update_sponsor (a refused picture or detail changes nothing, and is said beside
// the form with what was typed kept), and "Remove logo" takes it away.
import {
  addSponsor,
  moveSponsor,
  removeSponsor,
  removeSponsorLogo,
  setSponsorLogo,
  updateSponsor,
  type Result,
} from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { logoPngOf } from '../../server/logo-upload.ts';
import { filesHeldOf, requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSaved, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { problemKey } from './answer.ts';
import { settingAddress } from './section-address.ts';
import { sponsorsPlace } from './sponsors-place.ts';

/** A refusal may name the command it came from, when a form runs two (a sponsor's Save). */
type SponsorResult = Result<unknown, { readonly code: string; readonly command?: string }>;
type Fields = Readonly<Record<string, string>>;
type Deps = NonNullable<Awaited<ReturnType<typeof webPorts>>['sponsors']['deps']>;
type CommandContext = ReturnType<typeof commandContextOf>;

/** One sponsor form's run: the command, its name for the refusal's words, the boxes it reads. */
async function runSponsorForm(
  form: FormData,
  commandName: string,
  boxes: readonly string[],
  run: (context: CommandContext, fields: Fields, deps: Deps) => Promise<SponsorResult>,
): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const deps = (await webPorts()).sponsors.deps;
  const result: SponsorResult =
    deps === null
      ? { ok: false, error: { code: 'not-allowed' } }
      : await sameRequestsHere<SponsorResult>().once(
          requestKeyOf(context, { ...fields, ...(await filesHeldOf(form)) }),
          () => run(context, fields, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const command = result.error.command ?? commandName;
    const why = t(problemKey({ problem: `${command}.${code}` }) ?? 'error.unknown');
    const wrong = code.startsWith('logo-') ? ['logo'] : code === 'invalid-input' ? boxes : [];
    return refusedWith(code, fields, wrong, why);
  }
  // The panel's own page drawn again in place when the app's scripts sent the form (as the
  // divisions screen), else the browser sent back to it. A server action's redirect to the
  // page it came from (only its #… new) showed no "Saved" on a browser's first change: the
  // notice was taken by a draw the browser did not show (step 2.283 close).
  const at = settingAddress(view.context.league, 'league', 'site');
  return answerSaved(
    context,
    { screen: 'sponsors', thing: fields['sponsor'] ?? fields['season'] ?? '', said: 'saved' },
    `${at}#${sponsorsPlace}`,
  );
}

const linkOf = (fields: Fields) => fields['link'] ?? '';
/** The division chosen; "The whole season" (an empty choice, or none drawn) is null. */
const divisionOf = (fields: Fields) => {
  const chosen = fields['division'] ?? '';
  return chosen === '' ? null : chosen;
};
const versionOf = (fields: Fields) => Number(fields['version'] ?? '');

const sponsorBoxes = ['division', 'tier', 'name', 'link'] as const;

/** "Add a sponsor": last in the season's order. */
export async function addSponsorAction(_state: FormState, form: FormData): Promise<FormState> {
  return runSponsorForm(form, addSponsor.commandName, sponsorBoxes, (c, f, deps) =>
    addSponsor(
      c,
      {
        seasonId: f['season'] ?? '',
        divisionId: divisionOf(f),
        tier: f['tier'] ?? '',
        name: f['name'] ?? '',
        link: linkOf(f),
      },
      deps,
    ),
  );
}

/** Whether the form's logo box holds a file: an empty box keeps the logo as it is. */
const logoChosen = (sent: FormDataEntryValue | null): boolean =>
  sent !== null && typeof sent !== 'string' && sent.size > 0;

/**
 * "Save" (a sponsor): its name, tier, link and division, at the version the form was drawn
 * with; and its logo when one is chosen (step 2.323), in the same command and transaction,
 * so a refusal of either keeps neither. A refused picture is said in the logo's own words.
 */
export async function updateSponsorAction(_state: FormState, form: FormData): Promise<FormState> {
  const sent = form.get('logo');
  const png = logoChosen(sent) ? await logoPngOf(sent) : undefined;
  return runSponsorForm(form, updateSponsor.commandName, sponsorBoxes, async (c, f, deps) => {
    const saved = await updateSponsor(
      c,
      {
        sponsorId: f['sponsor'] ?? '',
        divisionId: divisionOf(f),
        tier: f['tier'] ?? '',
        name: f['name'] ?? '',
        link: f['link'] ?? '',
        version: versionOf(f),
        ...(png === undefined ? {} : { png }),
      },
      deps,
    );
    return saved.ok || !saved.error.code.startsWith('logo-')
      ? saved
      : { ok: false, error: { ...saved.error, command: setSponsorLogo.commandName } };
  });
}

/** "Remove logo" (a sponsor's, step 2.323): the sponsor is shown by its name alone. */
export async function removeSponsorLogoAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return runSponsorForm(form, removeSponsorLogo.commandName, [], (c, f, deps) =>
    removeSponsorLogo(c, { sponsorId: f['sponsor'] ?? '' }, deps),
  );
}

/** "Remove" (a sponsor), after the tick that says the person is sure. */
export async function removeSponsorAction(_state: FormState, form: FormData): Promise<FormState> {
  return runSponsorForm(form, removeSponsor.commandName, [], async (c, f, deps) =>
    f['confirm'] !== 'yes'
      ? { ok: false, error: { code: 'not-confirmed' } }
      : removeSponsor(c, { sponsorId: f['sponsor'] ?? '', version: versionOf(f) }, deps),
  );
}

/** "Move up" or "Move down" (a sponsor), at the version the form was drawn with. */
export async function moveSponsorAction(_state: FormState, form: FormData): Promise<FormState> {
  return runSponsorForm(form, moveSponsor.commandName, [], (c, f, deps) =>
    moveSponsor(
      c,
      {
        sponsorId: f['sponsor'] ?? '',
        direction: f['direction'] === 'up' ? 'up' : 'down',
        version: versionOf(f),
      },
      deps,
    ),
  );
}
