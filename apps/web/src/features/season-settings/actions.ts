'use server';
// Season settings' server actions.
//
// The visibility panel's (step 2.182, A-18): the answer "Yes" to "Show … to
// visitors?" or "Hide … from visitors?". A plain form post, so it works with no script in
// the page. The league and the person come from the session (T-23): the form's league
// only says which page this is, and the page check (loadLeaguePage) refuses it unless the
// person may open Season settings. The change itself is runVisibilityChange: the season
// read fresh, nothing changed when its state no longer fits the wish, else the season
// command (update-season) with the version the person saw (A-8).
//
// A part of the season's settings (step 2.47): its form's post, answered as record 067
// says (T-271). Refused, or a preset chosen, or the question before a change that moves
// the standings: in the response to the post itself, drawn from what was posted, and
// with the page drawn again as it is now when the season may have changed. Saved: a
// one-time notice for this person (server/saved-notice.ts) and the browser sent to the
// season's settings at that part, where "Saved" is said beside it; nothing about the
// answer rides in the address. A post sent twice is answered as the first
// (server/same-request.ts).
import type { CommandContext, LeagueAddressee, LeagueStatus } from '@srleagues/core';
import { refresh } from 'next/cache';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import { noticeHolderOf, savedNoticesHere } from '../../server/saved-notice.ts';
import { lockedRefusalCode, lockedRefusalKey } from '../../server/league-locked.ts';
import { t } from '../../server/messages.ts';
import { refusedWith, type FormState } from '../list-forms/index.ts';
import { answerSaid, done, seasonAnswerThing, type Answer } from './answer.ts';
import { typedOf, untouched, type PartState } from './part-form-state.ts';
import type { MovedTeam } from './part-words.ts';
import { runPartSave, type PartSaveResult } from './run-part-save.ts';
import { runSeasonChange } from './run-season-change.ts';
import { runStartSeason, type StartedSeason } from './run-start-season.ts';
import { runVisibilityChange } from './run-visibility-change.ts';
import { partAnchor } from './season-parts.ts';
import {
  seasonSettingsAddress,
  seasonStateAnchor,
  visibilityAnchor,
} from './season-settings-address.ts';
import { startRefusalKey } from './start-season-refusal.ts';
import { seasonPanelPlaces, sectionQuery } from '../settings-area/index.ts';

/**
 * Leaves a visibility, current-or-archived or start answer as the one-time notice (step 2.155
 * part 6, T-437) and gives the season's address with no answer in it: a reload says nothing.
 */
async function answeredAt(
  context: CommandContext,
  league: LeagueAddressee,
  seasonSlug: string | undefined,
  answer: Answer,
): Promise<string> {
  const holder = noticeHolderOf(context);
  if (holder !== undefined) {
    await savedNoticesHere().leave(holder, {
      screen: 'season',
      thing: seasonAnswerThing(seasonSlug),
      said: answerSaid(answer),
    });
  }
  return seasonSettingsAddress(league, seasonSlug, { [sectionQuery]: 'season' });
}

/** A form's text fields; files and repeated names are ignored. */
function fieldsOf(form: FormData): Readonly<Record<string, string>> {
  const fields: Record<string, string> = {};
  for (const [name, value] of form.entries()) {
    if (typeof value === 'string' && !Object.hasOwn(fields, name)) fields[name] = value;
  }
  return fields;
}

/**
 * A refusal in an archived or suspended league, said by its state (step 2.167): the code
 * after the command's name goes through `lockedRefusalCode`, so `error.league-archived`
 * is found in place of the role's words.
 */
function lockedAnswer(answer: Answer, league: { readonly status: LeagueStatus }): Answer {
  if (answer.kind !== 'refused') return answer;
  const cut = answer.word.lastIndexOf('.');
  const code = lockedRefusalCode(answer.word.slice(cut + 1), league.status);
  return { kind: 'refused', word: `${answer.word.slice(0, cut + 1)}${code}` };
}

export async function changeVisibilityAction(form: FormData): Promise<never> {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'season');
  const { adminSettings } = await webPorts();
  const context = commandContextOf(view.context);
  const ran = await runVisibilityChange(context, fields, adminSettings.deps);
  const { answer, seasonSlug } = { ...ran, answer: lockedAnswer(ran.answer, view.context.league) };
  const address = await answeredAt(context, view.context.league, seasonSlug, answer);
  return redirect(`${address}#${visibilityAnchor}`);
}

/** "Yes" to "Make … the current season?" or "Archive …?" (step 2.130). */
export async function changeSeasonAction(form: FormData): Promise<never> {
  const fields = fieldsOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'season');
  const { adminSettings } = await webPorts();
  const context = commandContextOf(view.context);
  const ran = await runSeasonChange(context, fields, adminSettings.deps);
  const { answer, seasonSlug } = { ...ran, answer: lockedAnswer(ran.answer, view.context.league) };
  const address = await answeredAt(context, view.context.league, seasonSlug, answer);
  return redirect(`${address}#${seasonStateAnchor}`);
}

/**
 * "Start the season" (step 2.130): made, the page opens on the new season and says it is
 * ready and hidden, at the panel with "Show this season to visitors" (step 2.182). Refused
 * (step 2.245, as step 2.155's forms): in the response to the post itself, every box holding
 * what was typed, the wrong one marked and the sentence beside it. A post sent twice is
 * answered as the first.
 */
export async function startSeasonAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'season');
  const context = commandContextOf(view.context);
  const { adminSettings, onceMoreOnDeadlock } = await webPorts();
  const started = await sameRequestsHere<StartedSeason>().once(requestKeyOf(context, fields), () =>
    runStartSeason(context, fields, adminSettings.deps, onceMoreOnDeadlock),
  );
  if (started.kind === 'refused') {
    return refusedWith(
      started.code,
      fields,
      started.field === undefined ? [] : [started.field],
      // In an archived or suspended league, said by its state (step 2.167).
      t(
        lockedRefusalKey(started.code, view.context.league.status) ??
          startRefusalKey(started.code, started.field),
      ),
    );
  }
  const address = await answeredAt(
    context,
    view.context.league,
    started.seasonSlug,
    done('started'),
  );
  return redirect(`${address}#${visibilityAnchor}`);
}

export async function savePartAction(_state: PartState, form: FormData): Promise<PartState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'season');
  const context = commandContextOf(view.context);
  const { adminSettings, adminTeams } = await webPorts();
  const result = await sameRequestsHere<PartSaveResult>().once(requestKeyOf(context, fields), () =>
    runPartSave(context, fields, {
      seasons: adminSettings.seasons,
      leagueStatus: view.context.league.status,
      teamsOf: async (seasonId) => {
        const [teams, divisions] = await Promise.all([
          adminTeams.teams(context, seasonId),
          adminTeams.divisions(context, seasonId),
        ]);
        const named = new Map(divisions.map((d) => [d.id, d.name]));
        return new Map<string, MovedTeam>(
          teams.map((team) => [
            team.id,
            {
              name: team.name,
              division: team.divisionId === null ? undefined : named.get(team.divisionId),
            },
          ]),
        );
      },
    }),
  );
  if (result.kind === 'answer') {
    if (result.changed) refresh();
    return result.state;
  }
  const holder = noticeHolderOf(context);
  if (holder !== undefined) {
    await savedNoticesHere().leave(holder, {
      screen: 'season',
      thing: result.seasonId,
      said: result.part,
    });
  }
  redirect(
    `${seasonSettingsAddress(view.context.league, result.seasonSlug, {
      [sectionQuery]: seasonPanelPlaces[result.part],
    })}#${partAnchor(result.part)}`,
  );
  return untouched;
}
