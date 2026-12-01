// "Generate" and "Generate again" (step 2.74 part 2): reads the generator's form, starts the
// generation (scheduling.start_schedule_generation) and says how it went, as the grid's other
// buttons do. The season's teams are the server's (the store's, those not in the bin and not
// left), never the form's; each team's division the command reads from the store itself.
import {
  startScheduleGeneration,
  type CommandContext,
  type CommandDeps,
  type GenerationRequest,
  type SchedulingTx,
} from '@srleagues/core';
import { parsePlace } from './build-grid.ts';
import type { GenerateTyped, ScheduleActionOutcome } from './run-schedule-action.ts';

/** The fairness switches of P7 §4.1, in the order the form shows them. */
export const generationRules = [
  'noTeamTwiceInOneDay',
  'spreadEarlyAndLateSlots',
  'balanceHomeAndAway',
  'avoidSameMatchupTwoWeeksRunning',
  'keepGamesWithinDivision',
] as const;

/** The name of a team's "dates it cannot play" box. */
export const unavailableField = (teamId: string): string => `unavailable-${teamId}`;

const text = (form: FormData, name: string): string => {
  const value = form.get(name);
  return typeof value === 'string' ? value.trim() : '';
};
const all = (form: FormData, name: string): string[] =>
  form.getAll(name).flatMap((v) => (typeof v === 'string' && v.trim() !== '' ? [v.trim()] : []));
/** A list typed in one box: commas, spaces or new lines between its items. */
export const listOf = (value: string): string[] => value.split(/[\s,]+/).filter((v) => v !== '');
const whole = (value: string): number => {
  const n = Number(value);
  return value !== '' && Number.isInteger(n) ? n : Number.NaN;
};

/** What the form asks for, as the command takes it: the teams are given, not read from it. */
export function generationRequestOf(form: FormData, teamIds: readonly string[]): GenerationRequest {
  const rules = new Set(all(form, 'rule'));
  return {
    teamIds: [...teamIds],
    howMuch:
      text(form, 'howMuch') === 'games-per-team'
        ? { kind: 'games-per-team', games: whole(text(form, 'gamesPerTeam')) }
        : { kind: 'times-each-pair', times: whole(text(form, 'timesEachPair')) },
    rules: {
      noTeamTwiceInOneDay: rules.has('noTeamTwiceInOneDay'),
      spreadEarlyAndLateSlots: rules.has('spreadEarlyAndLateSlots'),
      balanceHomeAndAway: rules.has('balanceHomeAndAway'),
      avoidSameMatchupTwoWeeksRunning: rules.has('avoidSameMatchupTwoWeeksRunning'),
      keepGamesWithinDivision: rules.has('keepGamesWithinDivision'),
    },
    firstDate: text(form, 'firstDate'),
    lastDate: text(form, 'lastDate'),
    playingDays: all(form, 'playingDay').map(whole),
    times: listOf(text(form, 'times')),
    courts: all(form, 'court').map((value) => {
      const place = parsePlace(value);
      return { venueId: place.venueId, court: place.court ?? '' };
    }),
    skipDates: listOf(text(form, 'skipDates')),
    unavailableDates: teamIds.flatMap((teamId) =>
      listOf(text(form, unavailableField(teamId))).map((date) => ({ teamId, date })),
    ),
    arrangement: whole(text(form, 'arrangement')),
    lockedGameIds: all(form, 'lock'),
  };
}

/** The generator form's own fields: only these are kept from what was typed. */
const typedName =
  /^(?:firstDate|lastDate|playingDay|times|court|howMuch|timesEachPair|gamesPerTeam|skipDates|rule|lock|unavailable-[0-9a-f-]{36})$/;
/** At most this many fields (a season's games to keep among them), each this long. */
const typedFields = 800;
const typedLength = 4400;

/** What was typed, from any list of names and values: the form's own fields only, bounded. */
export function keptTyped(pairs: Iterable<readonly [string, unknown]>): GenerateTyped {
  const kept: (readonly [string, string])[] = [];
  for (const [name, value] of pairs) {
    if (kept.length >= typedFields) break;
    if (typedName.test(name) && typeof value === 'string') {
      kept.push([name, value.slice(0, typedLength)]);
    }
  }
  return kept;
}

const numberOrNull = (value: string): number | null => (value === '' ? null : whole(value));

export async function runGenerateSchedule(
  form: FormData,
  teamIds: readonly string[],
  context: CommandContext,
  deps: CommandDeps<SchedulingTx>,
): Promise<ScheduleActionOutcome> {
  const started = await startScheduleGeneration(
    context,
    {
      seasonId: text(form, 'seasonId'),
      basedOnRevision: numberOrNull(text(form, 'basedOnRevision')),
      version: numberOrNull(text(form, 'version')),
      draftId: text(form, 'draftId') === '' ? null : text(form, 'draftId'),
      generationId: text(form, 'generationId'),
      inputs: generationRequestOf(form, teamIds),
    },
    deps,
  );
  if (started.ok) return { kind: 'saved' };
  // Said at the top; the form opens again with what was typed in it (step 2.74 part 3).
  return {
    kind: 'refused',
    code: started.error.code,
    at: { form: 'generate', typed: keptTyped(form.entries()) },
  };
}
