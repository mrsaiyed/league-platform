'use server';
// "Where the team is (staff only)" on a team's page (step 2.354, P7 §2.1, S-404): its home
// gym, a ZIP code or town, its school's place, or no place yet, saved by the product's own
// command (`teams.set_team_place`), who is acting and the league taken from the session.
// A plain form post, so it works with no script: refused, the form is answered with what
// was typed and why (a town of several names its choices); saved, the page is drawn again
// with "Saved" and what was found, its nearest and farthest teams.
import { leagueUrl, setTeamPlace } from '@srleagues/core';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalCode } from '../../server/league-locked.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { t } from '../../server/messages.ts';
import { answerSaved, refusedWith, typedOf, type FormState } from '../list-forms/index.ts';
import { teamPartQuery } from './team-parts.ts';
import { teamPlaceAnchor, teamPlaceInput, teamPlaceRefusal } from './team-place-form.ts';

type Outcome =
  | { readonly ok: true }
  | {
      readonly ok: false;
      readonly code: string;
      readonly text?: string;
      readonly choices?: readonly string[];
    };

export async function saveTeamPlaceAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'teams');
  const { adminTeams: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const input = teamPlaceInput(fields);
  // A second post of the same form (a double tap) is answered as the first.
  const outcome = await sameRequestsHere<Outcome>().once(
    requestKeyOf(context, { ...fields, teamForm: 'place' }),
    async (): Promise<Outcome> => {
      if (!input.ok) return { ok: false, code: input.code };
      const result = await setTeamPlace(context, input.value, ports.deps);
      if (result.ok) return { ok: true };
      const error = result.error;
      return {
        ok: false,
        code: error.code,
        ...('text' in error ? { text: error.text } : {}),
        ...('choices' in error ? { choices: error.choices } : {}),
      };
    },
  );
  if (!outcome.ok) {
    const code = lockedRefusalCode(outcome.code, view.context.league.status);
    const refusal = teamPlaceRefusal({ ...outcome, code }, fields);
    return refusedWith(code, fields, refusal.wrong, t(refusal.key, refusal.values));
  }
  const teamId = input.ok ? input.value.teamId : '';
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'teams',
    subpath: [teamId],
    query: teamPartQuery('details'),
  });
  return answerSaved(
    context,
    { screen: 'teams', thing: teamId, said: 'place' },
    `${page}#${teamPlaceAnchor}`,
  );
}
