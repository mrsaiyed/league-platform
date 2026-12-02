'use server';
// League settings → Your site → Sponsors (step 2.283): add, change, remove and move one
// sponsor. Who acts and in which league come from the session (T-23); the content commands
// check who may (`content.edit`) and the version read, and a refusal is said beside the
// form in plain words, with what was typed kept (scripts on or off).
import {
  addSponsor,
  moveSponsor,
  removeSponsor,
  updateSponsor,
  type Result,
} from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { t } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSaved, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { problemKey } from './answer.ts';
import { settingAddress } from './section-address.ts';
import { sponsorsPlace } from './sponsors-place.ts';

type SponsorResult = Result<unknown, { readonly code: string }>;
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
      : await sameRequestsHere<SponsorResult>().once(requestKeyOf(context, fields), () =>
          run(context, fields, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const why = t(problemKey({ problem: `${commandName}.${code}` }) ?? 'error.unknown');
    return refusedWith(code, fields, code === 'invalid-input' ? boxes : [], why);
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

/** "Save" (a sponsor): its name, tier, link and division, at the version the form was drawn with. */
export async function updateSponsorAction(_state: FormState, form: FormData): Promise<FormState> {
  return runSponsorForm(form, updateSponsor.commandName, sponsorBoxes, (c, f, deps) =>
    updateSponsor(
      c,
      {
        sponsorId: f['sponsor'] ?? '',
        divisionId: divisionOf(f),
        tier: f['tier'] ?? '',
        name: f['name'] ?? '',
        link: linkOf(f),
        version: versionOf(f),
      },
      deps,
    ),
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
