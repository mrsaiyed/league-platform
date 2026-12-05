'use server';
// League settings → the league's crest (step 2.274, S-241): its own two server actions, so
// the crest form can move with its panel (crest-panel.tsx) wherever League settings puts it.
// Who acts and in which league come from the session (T-23); leagues.set_logo checks the
// PNG again and refuses any other kind, an SVG, a file over 64 KB or a picture over 256
// pixels a side, each said beside the box in plain words.
import {
  removeLeagueLogo,
  setLeagueLogo,
  type CommandContext,
  type CommandDeps,
  type Result,
} from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { logoPngOf } from '../../server/logo-upload.ts';
import type { LogoCommandsTx } from '../../server/logos.ts';
import { t } from '../../server/messages.ts';
import { filesHeldOf, requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSavedAt, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { problemKey } from './answer.ts';
import { crestPlace, type CrestSaid } from './crest-place.ts';
import { sectionAddress } from './section-address.ts';

type CrestResult = Result<unknown, { readonly code: string }>;

async function answerCrestForm(
  said: CrestSaid,
  command: string,
  form: FormData,
  run: (context: CommandContext, deps: CommandDeps<LogoCommandsTx>) => Promise<CrestResult>,
): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'settings');
  const context = commandContextOf(view.context);
  const { logos } = await webPorts();
  const deps = logos.deps;
  const result: CrestResult =
    deps === null
      ? { ok: false, error: { code: 'not-allowed' } }
      : await sameRequestsHere<CrestResult>().once(
          requestKeyOf(context, { ...fields, ...(await filesHeldOf(form)), crestForm: said }),
          () => run(context, deps),
        );
  if (!result.ok) {
    const code = result.error.code;
    const why = t(problemKey({ problem: `${command}.${code}` }) ?? 'error.unknown');
    const wrong = code.startsWith('logo-') ? ['logo'] : [];
    return refusedWith(code, fields, wrong, why);
  }
  // Back to League's section, at the logo's row, where "Saved" is said (as 2.267's rows do).
  const at = sectionAddress(view.context.league, 'league');
  return await answerSavedAt(
    context,
    { screen: 'crest', thing: said, said },
    `${at}#${crestPlace}`,
  );
}

/** "Save logo" (the league's): the PNG the form redrew in the browser, or the file as chosen without scripts. */
export async function saveCrestAction(_state: FormState, form: FormData): Promise<FormState> {
  const png = await logoPngOf(form.get('logo'));
  return answerCrestForm('saved', setLeagueLogo.commandName, form, (context, deps) =>
    setLeagueLogo(context, { png }, deps),
  );
}

/** "Remove logo" (the league's): the league's initials and colors show in its place. */
export async function removeCrestAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerCrestForm('removed', removeLeagueLogo.commandName, form, (context, deps) =>
    removeLeagueLogo(context, {}, deps),
  );
}
