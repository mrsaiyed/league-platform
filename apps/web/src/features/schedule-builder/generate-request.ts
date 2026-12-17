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
  type VenuePlacesTx,
} from '@srleagues/core';
import { parsePlace } from './build-grid.ts';
import type { GenerateTyped, ScheduleActionOutcome } from './run-schedule-action.ts';
import type { GenerationTravel } from './travel-request.ts';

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
/**
 * One start time as typed, read (step 2.63 fix A, S-264): 24-hour `18:00`, `9:30` written
 * `09:30`, or 12-hour `6:00 PM`, `6:30pm`, `6 pm` (any case, with or without the space). A
 * bare `1:00` to `11:59` with no AM or PM could be morning or evening, so it is not guessed.
 */
export type StartTime =
  | { readonly ok: true; readonly time: string }
  | { readonly ok: false; readonly typed: string; readonly why: 'no-am-pm' | 'not-a-time' };

const two = (n: number): string => String(n).padStart(2, '0');

export function startTimeOf(typed: string): StartTime {
  const twelve = /^(\d{1,2})(?::([0-5]\d))?\s*([ap])\.?m\.?$/i.exec(typed);
  if (twelve !== null) {
    const hour = Number(twelve[1]);
    if (hour < 1 || hour > 12) return { ok: false, typed, why: 'not-a-time' };
    const pm = twelve[3]?.toLowerCase() === 'p';
    return { ok: true, time: `${two((hour % 12) + (pm ? 12 : 0))}:${twelve[2] ?? '00'}` };
  }
  const plain = /^(\d{1,2}):([0-5]\d)$/.exec(typed);
  if (plain === null) return { ok: false, typed, why: 'not-a-time' };
  const hourText = plain[1] ?? '';
  const hour = Number(hourText);
  if (hour > 23) return { ok: false, typed, why: 'not-a-time' };
  // `09:30` is plainly 24-hour; `9:30` or `11:00` could be either.
  if (hour >= 1 && hour <= 11 && !hourText.startsWith('0')) {
    return { ok: false, typed, why: 'no-am-pm' };
  }
  return { ok: true, time: `${two(hour)}:${plain[2] ?? '00'}` };
}

/**
 * The start times box, read: items between commas, semicolons or new lines, or spaces, with
 * an AM or PM kept to the time before it ("6:00 PM 7:00 PM" is two times).
 */
export function startTimesOf(value: string): StartTime[] {
  const items: string[] = [];
  for (const word of value.split(/[\s,;]+/).filter((v) => v !== '')) {
    const last = items.length - 1;
    if (/^[ap]\.?m\.?$/i.test(word) && last >= 0) items[last] = `${items[last] ?? ''} ${word}`;
    else items.push(word);
  }
  return items.map(startTimeOf);
}

/** The first start time that cannot be read, as typed, or undefined when all can. */
export function wrongStartTime(value: string): Extract<StartTime, { ok: false }> | undefined {
  return startTimesOf(value).find((one): one is Extract<StartTime, { ok: false }> => !one.ok);
}

const whole = (value: string): number => {
  const n = Number(value);
  return value !== '' && Number.isInteger(n) ? n : Number.NaN;
};

/** What the form asks for, as the command takes it: the teams are given, not read from it. */
export function generationRequestOf(
  form: FormData,
  teamIds: readonly string[],
  travel?: GenerationTravel,
): GenerationRequest {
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
    // Read into 24-hour times; one that cannot be read goes as typed, for the command to name.
    times: startTimesOf(text(form, 'times')).map((one) => (one.ok ? one.time : one.typed)),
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
    ...(travel === undefined ? {} : { travel }),
  };
}

/** The generator form's own fields: only these are kept from what was typed. */
const typedName =
  /^(?:firstDate|lastDate|playingDay|times|court|howMuch|timesEachPair|gamesPerTeam|skipDates|rule|lock|travel|unavailable-[0-9a-f-]{36})$/;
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
  deps: CommandDeps<VenuePlacesTx>,
  /** The season's travel as the server read it (step 2.360); undefined: none is weighed. */
  travel?: GenerationTravel,
): Promise<ScheduleActionOutcome> {
  // Refused here, before any job starts, with the form kept as typed (S-264): the panel names
  // the time beside its box, and says teams come first.
  const before =
    teamIds.length < 2
      ? 'too-few-teams'
      : wrongStartTime(text(form, 'times')) === undefined
        ? undefined
        : 'invalid-time';
  if (before !== undefined) {
    return {
      kind: 'refused',
      code: before,
      at: { form: 'generate', typed: keptTyped(form.entries()) },
    };
  }
  const started = await startScheduleGeneration(
    context,
    {
      seasonId: text(form, 'seasonId'),
      basedOnRevision: numberOrNull(text(form, 'basedOnRevision')),
      version: numberOrNull(text(form, 'version')),
      draftId: text(form, 'draftId') === '' ? null : text(form, 'draftId'),
      generationId: text(form, 'generationId'),
      inputs: generationRequestOf(form, teamIds, travel),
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
