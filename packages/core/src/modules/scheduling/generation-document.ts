// What the admin asks the schedule generator for (P7 §4.1) and what came of it (§4.2), as the
// schedule draft keeps them (step 2.74, T-847). The draft holds the latest request only: a new
// request replaces it, and the worker's job writes its outcome beside it. The inputs are checked
// here for shape and size only; the generator itself says what it cannot use (placeSchedule).
import { z } from 'zod';
import { maxGamesPerTeam } from './rules/place-schedule.ts';
import { maxTimesEachPair } from './rules/generate-pairings.ts';
import type { FairnessReport, Pairing } from './rules/pairing-types.ts';
import type { PlacementError } from './rules/placement-types.ts';
import type { ChangeError } from './rules/schedule-types.ts';

const date = z.string().max(10);
const point = z.strictObject({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});

/**
 * Travel (P7 §4.1 "Travel", T-1145): the two switches the admin ticks on the generator, with
 * what the server read for them when the request was made (each team's place and home gym,
 * the venues' places, the league's long-trip figure and school nights). Never the form's:
 * the request's places are the server's (T-1146). Staff only (S-405): an editor's alone.
 */
export const generationTravel = z.strictObject({
  teams: z
    .array(
      z.strictObject({
        teamId: z.uuid(),
        point: point.nullable(),
        homeVenueId: z.uuid().nullable(),
      }),
    )
    .max(200),
  venues: z.array(z.strictObject({ venueId: z.uuid(), point: point.nullable() })).max(200),
  longTripMiles: z.number().int().min(1).max(1000),
  shareLongTripsFairly: z.boolean(),
  schoolNights: z.array(z.number().int().min(0).max(6)).max(7),
  offerGymInBetween: z.boolean(),
});

export type GenerationTravel = z.infer<typeof generationTravel>;

/** The inputs of P7 §4.1. Teams come with their division, as the season holds them. */
export const generationInputs = z.strictObject({
  teams: z
    .array(z.strictObject({ id: z.uuid(), divisionId: z.uuid().nullable() }))
    .min(1)
    .max(200),
  /** "How much": times each team plays each other team, or games per team. */
  howMuch: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('times-each-pair'),
      times: z.number().int().min(1).max(maxTimesEachPair),
    }),
    z.strictObject({
      kind: z.literal('games-per-team'),
      games: z.number().int().min(1).max(maxGamesPerTeam),
    }),
  ]),
  rules: z.strictObject({
    noTeamTwiceInOneDay: z.boolean(),
    spreadEarlyAndLateSlots: z.boolean(),
    balanceHomeAndAway: z.boolean(),
    avoidSameMatchupTwoWeeksRunning: z.boolean(),
    keepGamesWithinDivision: z.boolean(),
  }),
  firstDate: date,
  lastDate: date,
  playingDays: z.array(z.number().int()).max(7),
  times: z.array(z.string().max(5)).max(48),
  courts: z
    .array(z.strictObject({ venueId: z.uuid().nullable(), court: z.string().max(100) }))
    .max(100),
  skipDates: z.array(date).max(400),
  unavailableDates: z.array(z.strictObject({ teamId: z.uuid(), date })).max(2000),
  /** "Generate again": another number gives another arrangement of the same inputs. */
  arrangement: z.number().int().min(0).max(1_000_000),
  /** Games of the draft that stay exactly where they are (P7 §4.2). */
  lockedGameIds: z.array(z.uuid()).max(2000),
  /** Travel, when the league has places (step 2.360); absent, generating is as before. */
  travel: generationTravel.optional(),
});

export type GenerationInputs = z.infer<typeof generationInputs>;

/**
 * What the admin's request carries: the inputs with the season's teams by id only. Each
 * team's division is read from the store when the request is kept (step 2.74 part 2), so
 * a request can never put a team in another division for the generator.
 */
export const generationRequest = generationInputs.omit({ teams: true }).extend({
  teamIds: z.array(z.uuid()).min(1).max(200),
});

export type GenerationRequest = z.infer<typeof generationRequest>;

/** Why a generation gave no schedule: the generator's refusal, or the draft's. */
export type GenerationFailure =
  | PlacementError
  | { code: 'revision-out-of-date' }
  | { code: 'draft-too-large' }
  /** The generated schedule did not fit the draft's own rules: a fault of ours, never the admin's. */
  | { code: 'change-refused'; reason: ChangeError }
  | { code: 'round-in-use'; roundId: string }
  /** The draft was changed by hand while the request waited (T-847): the admin generates again. */
  | { code: 'draft-changed' }
  /** A game was started or played after the job read the schedule (step 2.74 fix 1, M4). */
  | { code: 'game-played-meanwhile' };

/** Every code a failed generation can carry: each has its plain words in the messages (T-187). */
export const generationFailureCodes = [
  'duplicate-team',
  'empty-court-name',
  'invalid-arrangement',
  'invalid-date',
  'invalid-games-per-team',
  'invalid-playing-day',
  'invalid-time',
  'invalid-times-each-pair',
  'no-courts',
  'no-playing-days',
  'no-times',
  'season-ends-before-it-starts',
  'season-too-long',
  'too-few-teams',
  'unknown-locked-game',
  'revision-out-of-date',
  'draft-too-large',
  'change-refused',
  'round-in-use',
  'draft-changed',
  'game-played-meanwhile',
] as const satisfies readonly GenerationFailure['code'][];

export const scheduleGeneration = z.strictObject({
  /** The request's id, the caller's: a retried request finds its own (T-137). */
  id: z.uuid(),
  status: z.enum(['waiting', 'done', 'failed']),
  requestedBy: z.uuid(),
  inputs: generationInputs,
  /** Done: the fairness report of the whole schedule and the games that found no place. */
  report: z.json().optional(),
  unplaced: z.array(z.strictObject({ homeTeamId: z.uuid(), awayTeamId: z.uuid() })).optional(),
  /** Failed: why, as the generator or the draft said it. */
  failure: z.json().optional(),
  /** Waiting: the draft was changed by hand since the request was made (T-847). */
  draftChanged: z.literal(true).optional(),
});

export type ScheduleGeneration = {
  readonly id: string;
  readonly status: 'waiting' | 'done' | 'failed';
  readonly requestedBy: string;
  readonly inputs: GenerationInputs;
  readonly report?: FairnessReport;
  readonly unplaced?: readonly Pairing[];
  readonly failure?: GenerationFailure;
  readonly draftChanged?: true;
};
