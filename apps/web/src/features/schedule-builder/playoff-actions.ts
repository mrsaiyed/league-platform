'use server';
// The "Playoffs" switch of a round on Admin → Schedule (step 2.302, S-298): runs the
// standings module's own command, standings.mark_playoff_round, once per request. Who is
// asking and in which league come from the session and the address (loadLeaguePage), never
// from the form; the form says only which season, which round, which way and why. Answered
// as record 067 says (../list-forms): refused in the response to the post with what was
// typed, or saved with a one-time notice said at the round.
import { leagueUrl, markPlayoffRound, type Result } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalKey } from '../../server/league-locked.ts';
import { t } from '../../server/messages.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { answerSaved, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { roundAnchor } from './grid-answer.ts';
import { playoffProblemKey, playoffReasonField } from './playoff-words.ts';

type Outcome = Result<unknown, { readonly code: string }>;

export async function markPlayoffRoundAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  const fields = typedOf(form);
  const field = (name: string) => (fields[name] ?? '').trim();
  const view = await loadLeaguePage(field('league'), 'admin', 'schedule');
  const ports = await webPorts();
  const context = commandContextOf(view.context);
  const seasonId = field('seasonId');
  const roundId = field('roundId');
  const playoff = field('playoff') === 'yes';
  const reason = field(playoffReasonField);
  const outcome = await sameRequestsHere<Outcome>().once(requestKeyOf(context, fields), () =>
    markPlayoffRound(
      context,
      { seasonId, roundId, playoff, ...(reason === '' ? {} : { reason }) },
      ports.games.standingsDeps,
    ),
  );
  if (!outcome.ok) {
    const code = outcome.error.code;
    return refusedWith(
      code,
      fields,
      code === 'reason-needed' || code === 'invalid-input' ? [playoffReasonField] : [],
      t(lockedRefusalKey(code, view.context.league.status) ?? playoffProblemKey(code)),
    );
  }
  const slug = field('season');
  const page = leagueUrl(view.context.league, 'admin-area', { area: 'schedule' });
  return answerSaved(
    context,
    { screen: 'playoffs', thing: roundId, said: playoff ? 'marked' : 'unmarked', place: seasonId },
    `${page}${slug === '' ? '' : `?season=${encodeURIComponent(slug)}`}#${roundAnchor(roundId)}`,
  );
}
