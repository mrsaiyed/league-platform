'use server';
// The Teams screens' server actions (step 2.51): one for each form. Each is a plain
// form post, so the screens work with no script in the page, and each runs the
// product's own command (runTeamsAction): who is acting and in which league come from
// the session, never from what the form sent.
import {
  addToRoster,
  changeRosterEntry,
  createTeam,
  getSeason,
  listRoster,
  markLeft,
  markTeamLeft,
  putBackOnRoster,
  removeTeam,
  removeTeamLogo,
  setTeamLogo,
  setTeamRosterVisibility,
  setTeamStatsVisibility,
  undoTeamLeft,
  updateTeam,
  leagueUrl,
  type CommandContext,
  type Result,
  type RosterRules,
} from '@srleagues/core';
import type { AdminTeamsPorts } from '../../server/admin-teams.ts';
import { redirect } from 'next/navigation';
import { commandContextOf } from '../../server/context.ts';
import { webPorts } from '../../server/container.ts';
import { loadLeaguePage } from '../../server/load-league-page.ts';
import { lockedRefusalCode } from '../../server/league-locked.ts';
import { t } from '../../server/messages.ts';
import { filesHeldOf, requestKeyOf, sameRequestsHere } from '../../server/same-request.ts';
import {
  answerSaved,
  answerSavedAt,
  refusedWith,
  typedOf,
  type FormState,
} from '../list-forms/index.ts';
import { createTeamRefusal } from './create-team-answer.ts';
import {
  addPlayerAnchor,
  fromListAnchor,
  done,
  entryAnchor,
  refused,
  removedWith,
  teamDetailsAnchor,
  teamLogoAnchor,
  teamRosterShownAnchor,
  teamStatsAnchor,
  type DoneName,
} from './answer.ts';
import {
  addToRosterInput,
  changeEntryInput,
  changeTeamInput,
  markLeftInput,
  newTeamInput,
  putBackInput,
  shortNameNeeded,
  teamLeftInput,
  teamRosterShownInput,
  teamStatsInput,
} from './form-input.ts';
import { findQuery, pickOf, pickQuery } from './person-pick.ts';
import { addNewPerson, moveEntry } from './roster-changes.ts';
import { runTeamsAction, type TeamsAction, type TeamsActionResult } from './run-teams-action.ts';
import { teamFormRefusal, type TeamFormName } from './team-form-answer.ts';
import { partOfAnchor, teamPartQuery } from './team-parts.ts';
import { formSeasonId } from './teams-season.ts';
import { logoPngOf } from '../../server/logo-upload.ts';
import { isTaken, takenRefusal, type OtherTeam, type Taken } from './taken-name.ts';

type Issues = readonly { readonly path: string }[];
type FormResult = TeamsActionResult & { readonly issues?: Issues; readonly taken?: Taken };

/**
 * The season's other teams, read only once a name or short name was refused as taken, so
 * the refusal can name the team it clashes with (step 2.170); undefined when unread.
 */
async function othersOf(
  ports: AdminTeamsPorts,
  context: CommandContext,
  seasonId: string | undefined,
): Promise<readonly OtherTeam[] | undefined> {
  if (seasonId === undefined) return undefined;
  try {
    return await ports.teams(context, seasonId);
  } catch {
    // Unread: the refusal names what was typed instead (takenRefusal).
    return undefined;
  }
}

const teamIdShape = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * A form of a team's own page that answers in the response to the post (step 2.155; T-271,
 * record 067): refused, every box as typed and the wrong one marked, its sentence naming
 * it; saved, a one-time notice says it beside the thing saved, so a reload says nothing
 * old. A second post of the same form (a double tap) is answered as the first.
 */
async function answerTeamForm(
  formName: TeamFormName,
  form: FormData,
  work: (action: TeamsAction) => Promise<FormResult>,
  saved: (result: FormResult) => { readonly said: string; readonly about?: readonly string[] },
  anchor: (result: FormResult) => string,
): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'teams');
  const { adminTeams: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const result = await sameRequestsHere<FormResult>().once(
    requestKeyOf(context, { ...fields, ...(await filesHeldOf(form)), teamForm: formName }),
    async () =>
      work({
        context,
        ports,
        seasonId: await formSeasonId(context, ports, fields['team']),
        fields,
      }),
  );
  const answer = result.answer;
  if (answer.kind === 'refused') {
    const refusal = teamFormRefusal(
      formName,
      answer.command,
      // In an archived or suspended league, said by its state (step 2.167).
      lockedRefusalCode(answer.code, view.context.league.status),
      fields,
      result.issues,
      result.taken,
    );
    // Not allowed: said where it was tapped. Drawn again, the page would no longer offer
    // the form (step 2.157), and the sentence would go with it.
    if (answer.code === 'not-allowed') {
      return { kind: 'refused', code: answer.code, typed: fields, wrong: [], said: refusal.said };
    }
    // Someone else changed the team since the page was drawn (T-399): what was typed is
    // kept, and the page drawn again says beside each box what is saved now, so the next
    // tap saves over it knowing both.
    const savedNow =
      answer.code === 'changed-since-read'
        ? { label: t('adminTeams.savedNow'), nothing: t('adminTeams.savedNowNothing') }
        : undefined;
    return refusedWith(answer.code, fields, refusal.wrong, refusal.said, savedNow);
  }
  const teamId = (fields['team'] ?? '').toLowerCase();
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'teams',
    ...(teamIdShape.test(teamId) ? { subpath: [teamId] } : {}),
    // The search and page "Someone already in the league" was on (step 2.90): with no
    // script this address is the answer, so the admin is back where they were.
    // Every other form is back in the part of the page it was in (step 2.184).
    query:
      formName === 'fromList'
        ? { ...pickQuery(pickOf(fields)), ...teamPartQuery('add') }
        : teamPartQuery(partOfAnchor(anchor(result))),
  });
  return answerSaved(
    context,
    { screen: 'teams', thing: teamId, ...saved(result) },
    `${page}#${anchor(result)}`,
  );
}

type Named = { readonly commandName: string };

/** The answer for a command's result: what went well, or the refusal's code. */
function settle(
  command: Named,
  result: Result<unknown, { readonly code: string }>,
  name: DoneName,
  teamId?: string,
): TeamsActionResult {
  const answer = result.ok ? done(name) : refused(command.commandName, result.error.code);
  return teamId === undefined ? { answer } : { answer, teamId };
}

type CreateOutcome = Result<
  { readonly teamId: string },
  { readonly code: string; readonly issues?: readonly { readonly path: string }[] }
>;

/**
 * "Add team" (step 2.155; T-271, record 067): refused in the response to the post, with
 * every box as typed and the wrong one marked; added, the browser goes to the new team's
 * page, where "Saved" names it at the top. A second post of the same form (a double tap
 * with scripts off) is answered as the first, so one team is added.
 */
export async function createTeamAction(_state: FormState, form: FormData): Promise<FormState> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'teams');
  const { adminTeams: ports } = await webPorts();
  const context = commandContextOf(view.context);
  const outcome = await sameRequestsHere<CreateOutcome>().once(
    requestKeyOf(context, fields),
    async (): Promise<CreateOutcome> => {
      const seasonId = await createSeasonId(context, ports, fields);
      if (seasonId === undefined) return { ok: false, error: { code: 'season-not-found' } };
      const input = newTeamInput(fields, seasonId);
      if (shortNameNeeded(input)) return { ok: false, error: { code: 'short-name-needed' } };
      return createTeam(context, input, ports.deps);
    },
  );
  if (!outcome.ok) {
    const { code, issues } = outcome.error;
    // A taken name or short name names the team it clashes with (step 2.170).
    if (isTaken(code)) {
      const seasonId = await createSeasonId(context, ports, fields);
      const taken = takenRefusal(code, fields, await othersOf(ports, context, seasonId));
      if (taken !== undefined) return refusedWith(code, fields, [taken.box], taken.why);
    }
    const refusal = createTeamRefusal(lockedRefusalCode(code, view.context.league.status), issues);
    return refusedWith(code, fields, refusal.wrong, t(refusal.said));
  }
  const teamId = outcome.value.teamId;
  return await answerSavedAt(
    context,
    { screen: 'teams', thing: teamId, said: 'created' },
    leagueUrl(view.context.league, 'admin-area', { area: 'teams', subpath: [teamId] }),
  );
}

/**
 * The season a new team is added to (step 2.293, T-928): the one the form was drawn for
 * (Teams at `?season=`), whatever program it is of; the teams command itself decides
 * whether this person may add a team there (`teams.manage` at its program). A form with
 * no season (one drawn before this step) adds to the league's current season.
 */
async function createSeasonId(
  context: CommandContext,
  ports: AdminTeamsPorts,
  fields: Readonly<Record<string, string>>,
): Promise<string | undefined> {
  const given = fields['season'];
  if (given !== undefined && given !== '') return given.toLowerCase();
  return (await ports.currentSeason(context))?.id;
}

/** "Team details": its name, short name, colors and division (step 2.155). */
export async function saveTeamAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'details',
    form,
    async ({ context, ports, seasonId, fields }) => {
      const input = changeTeamInput(fields);
      if (shortNameNeeded(input)) {
        return { answer: refused(updateTeam.commandName, 'short-name-needed') };
      }
      const result = await updateTeam(context, input, ports.deps);
      if (result.ok) return { answer: done('updated') };
      const error = result.error as { readonly code: string; readonly issues?: Issues };
      const taken = isTaken(error.code)
        ? takenRefusal(error.code, fields, await othersOf(ports, context, seasonId), input.teamId)
        : undefined;
      return {
        answer: refused(updateTeam.commandName, error.code),
        ...(error.issues === undefined ? {} : { issues: error.issues }),
        ...(taken === undefined ? {} : { taken }),
      };
    },
    () => ({ said: 'details' }),
    () => teamDetailsAnchor,
  );
}

/**
 * A team's logo (step 2.274, S-241): the PNG the form redrew in the browser (or, with
 * scripts off, the file as chosen), kept by teams.set_logo, which checks it again and
 * refuses any other kind, an SVG, a file over 64 KB or a picture over 256 pixels a side.
 */
export async function saveTeamLogoAction(_state: FormState, form: FormData): Promise<FormState> {
  const png = await logoPngOf(form.get('logo'));
  return answerTeamForm(
    'logo',
    form,
    async ({ context, fields }) => {
      const { logos } = await webPorts();
      if (logos.deps === null) return { answer: refused(setTeamLogo.commandName, 'not-allowed') };
      const teamId = (fields['team'] ?? '').toLowerCase();
      return settle(
        setTeamLogo,
        await setTeamLogo(context, { teamId, png }, logos.deps),
        'updated',
      );
    },
    () => ({ said: 'logo' }),
    () => teamLogoAnchor,
  );
}

/** "Remove logo" (step 2.274): the team's initials and color show in its place. */
export async function removeTeamLogoAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'logoRemove',
    form,
    async ({ context, fields }) => {
      const { logos } = await webPorts();
      if (logos.deps === null) {
        return { answer: refused(removeTeamLogo.commandName, 'not-allowed') };
      }
      const teamId = (fields['team'] ?? '').toLowerCase();
      return settle(
        removeTeamLogo,
        await removeTeamLogo(context, { teamId }, logos.deps),
        'updated',
      );
    },
    () => ({ said: 'logoRemoved' }),
    () => teamLogoAnchor,
  );
}

/** "Who sees this team's numbers" (step 2.155): answered as "Team details". */
export async function saveTeamStatsAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'stats',
    form,
    async ({ context, ports, fields }) =>
      settle(
        setTeamStatsVisibility,
        await setTeamStatsVisibility(context, teamStatsInput(fields), ports.deps),
        'statsSaved',
      ),
    () => ({ said: 'stats' }),
    () => teamStatsAnchor,
  );
}

/** "Roster on the public site" (step 2.219, S-259): shown, or kept to the team's staff. */
export async function saveTeamRosterShownAction(
  _state: FormState,
  form: FormData,
): Promise<FormState> {
  return answerTeamForm(
    'rosterShown',
    form,
    async ({ context, ports, fields }) =>
      settle(
        setTeamRosterVisibility,
        await setTeamRosterVisibility(context, teamRosterShownInput(fields), ports.deps),
        'rosterShownSaved',
      ),
    () => ({ said: 'rosterShown' }),
    () => teamRosterShownAnchor,
  );
}

export async function removeTeamAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const teamId = fields['team'] ?? '';
    if (fields['confirm'] === undefined) {
      return { answer: refused(removeTeam.commandName, 'not-confirmed'), teamId };
    }
    // Counted before it goes, so the answer can say how many were on it (step 2.184 part 2).
    const roster = await listRoster(context, { teamId }, ports.deps);
    const people = roster.ok
      ? roster.value.filter((line) => line.leftOn === null).length
      : undefined;
    const result = await removeTeam(context, { teamId }, ports.deps);
    // Gone, so back to the list; a refusal stays on the team's own page.
    return result.ok
      ? { answer: removedWith(people) }
      : settle(removeTeam, result, 'removed', teamId);
  });
}

/**
 * "Find" on a team's page (step 2.90, T-448): the browser goes to the team's own address
 * with the name searched for, where the league list is read on the server for it. A name
 * only: what holds an email address is never put in an address (T-76); the page then
 * shows the list unsearched.
 */
export async function findPersonAction(form: FormData): Promise<void> {
  const fields = typedOf(form);
  const view = await loadLeaguePage(fields['league'] ?? '', 'admin', 'teams');
  const teamId = (fields['team'] ?? '').toLowerCase();
  const page = leagueUrl(view.context.league, 'admin-area', {
    area: 'teams',
    ...(teamIdShape.test(teamId) ? { subpath: [teamId] } : {}),
    // Back in "Add a player", where the search is (step 2.184).
    query: { ...findQuery(fields['q'] ?? ''), ...teamPartQuery('add') },
  });
  redirect(`${page}#${fromListAnchor}`);
}

/**
 * A person put on a team from their People page: answered on the team's page, in the
 * address (People is converted later, handover of step 2.155).
 */
export async function addToRosterAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const input = addToRosterInput(fields, fields['personId'] ?? '');
    return settle(
      addToRoster,
      await addToRoster(context, input, ports.deps),
      'added',
      input.teamId,
    );
  });
}

/**
 * "Add to the roster" from the league list (step 2.155): said in "Add a player", naming
 * the new line's player, so the next one is added from there (step 2.184, S-330).
 */
export async function addFromListAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'fromList',
    form,
    async ({ context, ports, fields }) => {
      const result = await addToRoster(
        context,
        addToRosterInput(fields, fields['personId'] ?? ''),
        ports.deps,
      );
      return result.ok
        ? { answer: done('added', { entry: result.value.rosterEntryId }) }
        : { answer: refused(addToRoster.commandName, result.error.code) };
    },
    savedOnLine('added'),
    () => addPlayerAnchor,
  );
}

/** What a roster line's save leaves in the notice: the line, by id, never anything typed. */
function savedOnLine(said: DoneName) {
  return (result: FormResult) => ({
    said,
    ...(result.answer.kind === 'done' && result.answer.at !== undefined
      ? { about: [result.answer.at.entry] }
      : {}),
  });
}

/** The saved line's own place on the page, where it is said; else `otherwise`. */
function anchorOfLine(result: FormResult, otherwise: string): string {
  return result.answer.kind === 'done' && result.answer.at !== undefined
    ? entryAnchor(result.answer.at.entry)
    : otherwise;
}

/**
 * The team's own season's roster rules (step 2.293) as Season settings reads them (T-743, T-745), or
 * nothing for someone who may not read them: the roster command still checks them.
 */
async function rosterRulesHere(
  context: CommandContext,
  seasonId: string | undefined,
): Promise<RosterRules | undefined> {
  if (seasonId === undefined) return undefined;
  const read = await getSeason(context, { seasonId }, (await webPorts()).adminSettings.seasons);
  return read.ok ? read.value.rules.rosters : undefined;
}

/** "Someone not in the list yet": a new person, put on the roster (step 2.155). */
export async function addNewPersonAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'newPlayer',
    form,
    async ({ context, ports, seasonId, fields }) =>
      addNewPerson(context, ports.deps, fields, await rosterRulesHere(context, seasonId)),
    savedOnLine('added'),
    // Said in "Add a player", where the next player is added (step 2.184, S-330).
    () => addPlayerAnchor,
  );
}

/** A roster line's number and role (step 2.155): said on that line. */
export async function changeEntryAction(_state: FormState, form: FormData): Promise<FormState> {
  return answerTeamForm(
    'entry',
    form,
    async ({ context, ports, fields }) => {
      const input = changeEntryInput(fields);
      const result = await changeRosterEntry(context, input, ports.deps);
      return result.ok
        ? { answer: done('entrySaved', { entry: input.rosterEntryId }) }
        : { answer: refused(changeRosterEntry.commandName, result.error.code) };
    },
    savedOnLine('entrySaved'),
    (result) => anchorOfLine(result, addPlayerAnchor),
  );
}

export async function markLeftAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const input = markLeftInput(fields);
    const result = await markLeft(context, input, ports.deps);
    // Said on the player's "left" line, naming them and the team.
    if (result.ok) {
      return { answer: done('left', { entry: input.rosterEntryId }), teamId: fields['team'] };
    }
    // Said beside the line's leaving date, with the date typed kept in it.
    const at = { entry: input.rosterEntryId, leftOn: input.leftOn };
    return { answer: refused(markLeft.commandName, result.error.code, at), teamId: fields['team'] };
  });
}

/** Puts a player marked as left by mistake back on the roster (step 2.161). */
export async function putBackAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const input = putBackInput(fields);
    const result = await putBackOnRoster(context, input, ports.deps);
    if (!result.ok) return settle(putBackOnRoster, result, 'putBack', fields['team']);
    // Said on the player's own line; back with no number when theirs is worn (R-32).
    const dropped = result.value.numberDropped;
    const answer =
      dropped === null
        ? done('putBack', { entry: input.rosterEntryId })
        : done('putBackNoNumber', { entry: input.rosterEntryId, number: dropped });
    return { answer, teamId: fields['team'] };
  });
}

export async function moveEntryAction(form: FormData): Promise<void> {
  return runTeamsAction(form, ({ context, ports, fields }) =>
    moveEntry(context, ports.deps, fields),
  );
}

/** S-87: marks the team as having left the league; its results and games stay. */
export async function markTeamLeftAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const input = teamLeftInput(fields);
    return settle(
      markTeamLeft,
      await markTeamLeft(context, input, ports.deps),
      'teamLeft',
      input.teamId,
    );
  });
}

/** S-87: takes the mark off, so the team is offered for new games again. */
export async function undoTeamLeftAction(form: FormData): Promise<void> {
  return runTeamsAction(form, async ({ context, ports, fields }) => {
    const input = teamLeftInput(fields);
    return settle(
      undoTeamLeft,
      await undoTeamLeft(context, input, ports.deps),
      'teamBack',
      input.teamId,
    );
  });
}
