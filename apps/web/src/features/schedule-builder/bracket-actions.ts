'use server';
// Saving a season's playoff bracket on Admin → Schedule (step 2.304): runs the scheduling
// module's own command, scheduling.set_bracket, once per request. Who is asking and in
// which league come from the session and the address (loadLeaguePage), never from the
// form; the form says only which season and the layout, or asks for the four-team start.
// Answered as record 067 says (../list-forms): refused with what was chosen kept, or saved
// with a one-time notice said at the bracket.
import { leagueUrl, setBracket, type Result } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalKey } from '../../server/league-locked.ts';
import { t } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSaved, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { bracketAnchor, bracketProblemKey, fourTeamLayout, layoutOf } from './bracket-words.ts';

type Outcome = Result<unknown, { readonly code: string }>;

export async function setBracketAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const field = (name: string) => (fields[name] ?? '').trim();
  const view = await loadLeaguePage(field('league'), 'admin', 'schedule');
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const seasonId = field('seasonId');
  const slots = field('start') === 'four' ? [...fourTeamLayout] : layoutOf(fields);
  const outcome: Outcome =
    slots === undefined
      ? { ok: false, error: { code: 'invalid-input' } }
      : await sameRequestsHere<Outcome>().once(requestKeyOf(context, fields), () =>
          setBracket(context, { seasonId, slots }, ports.scheduleAdmin.deps),
        );
  if (!outcome.ok) {
    const code = outcome.error.code;
    return refusedWith(
      code,
      fields,
      [],
      t(lockedRefusalKey(code, view.context.league.status) ?? bracketProblemKey(code)),
    );
  }
  const slug = field('season');
  const page = leagueUrl(view.context.league, 'admin-area', { area: 'schedule' });
  return answerSaved(
    context,
    { screen: 'bracket', thing: seasonId, said: 'saved', place: seasonId },
    `${page}${slug === '' ? '' : `?season=${encodeURIComponent(slug)}`}#${bracketAnchor}`,
  );
}
