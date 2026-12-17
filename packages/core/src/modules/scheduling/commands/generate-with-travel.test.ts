// Step 2.360 (T-1145 to T-1147): the generator's request carries travel, the job weighs it
// with the estimator it is given, and the report names its games by their ids in the draft.
// District 3 of the made-up association (design §8, picture 5): six schools, each at its gym.
import { describe, expect, it } from 'vitest';
import { schools } from '../../../command/testing/made-up-schools.test-helper.ts';
import { parseDraftDocument } from '../draft-document.ts';
import type { GenerationInputs } from '../generation-document.ts';
import {
  court,
  memoryScheduling,
  ownerId,
  programId,
  schedulerGrant,
  seasonId,
  teamUuid,
  venue,
  venueUuid,
} from '../memory-scheduling.test-helper.ts';
import { applyDraft } from '../rules/apply-draft.ts';
import { districtThree, straightLineEstimator } from '../rules/made-up-district.test-helper.ts';
import { runScheduleGeneration } from '../run-schedule-generation.ts';
import { getScheduleDraft } from './get-schedule-draft.ts';
import { startScheduleGeneration } from './start-schedule-generation.ts';

const generationId = '01900000-0000-7000-8000-0000001a0001';
const readerId = '01900000-0000-7000-8000-0000000000c7';
const teamOf = (school: string) => teamUuid(districtThree.indexOf(school as never) + 1);
const gymOf = (school: string) => venueUuid(districtThree.indexOf(school as never) + 1);
const pointOf = (school: string) => {
  const row = schools.find(([name]) => name === school);
  if (row === undefined) throw new Error(school);
  return { lat: row[2], lon: row[3] };
};

const world = () =>
  memoryScheduling({
    venues: districtThree.map((_, i) => venue(i + 1)),
    courts: districtThree.map((_, i) => court(i + 1, i + 1)),
    teamIds: districtThree.map((_, i) => teamUuid(i + 1)),
    grants: [
      schedulerGrant,
      {
        id: '01900000-0000-7000-8000-0000000000f7',
        accountId: readerId,
        role: 'club_admin',
        scope: { type: 'league' },
        grantedByAccountId: ownerId,
        revokedAt: null,
      },
    ],
    seasons: [{ id: seasonId, programId }],
  });

const travel = (over: Partial<NonNullable<GenerationInputs['travel']>> = {}) => ({
  teams: districtThree.map((school) => ({
    teamId: teamOf(school),
    point: pointOf(school),
    homeVenueId: gymOf(school),
  })),
  venues: districtThree.map((school) => ({ venueId: gymOf(school), point: pointOf(school) })),
  longTripMiles: 30,
  shareLongTripsFairly: true,
  schoolNights: [1, 2, 3, 4],
  offerGymInBetween: true,
  ...over,
});

const request = (
  withTravel: ReturnType<typeof travel> | undefined,
  teamIds = districtThree.map(teamOf),
) => ({
  teamIds,
  howMuch: { kind: 'times-each-pair' as const, times: 1 },
  rules: {
    noTeamTwiceInOneDay: true,
    spreadEarlyAndLateSlots: true,
    balanceHomeAndAway: true,
    avoidSameMatchupTwoWeeksRunning: true,
    keepGamesWithinDivision: true,
  },
  firstDate: '2027-01-05',
  lastDate: '2027-02-26',
  playingDays: [2, 5],
  times: ['18:00'],
  courts: districtThree.map((_, i) => ({ venueId: venueUuid(i + 1), court: `Court ${i + 1}` })),
  skipDates: [],
  unavailableDates: [],
  arrangement: 0,
  lockedGameIds: [],
  ...(withTravel === undefined ? {} : { travel: withTravel }),
});

let n = 0;
const newId = () => `01900000-0000-7000-8000-0000002b${String((n += 1)).padStart(4, '0')}`;

async function generated(
  given: ReturnType<typeof request>,
  estimator: typeof straightLineEstimator | 'none' = straightLineEstimator,
) {
  const w = world();
  const started = await startScheduleGeneration(
    w.as(ownerId),
    { seasonId, basedOnRevision: null, version: null, draftId: null, generationId, inputs: given },
    w.deps,
  );
  if (!started.ok) throw new Error(started.error.code);
  await w.deps.transaction(w.as(null), (tx) =>
    runScheduleGeneration(
      tx,
      { seasonId, generationId },
      newId,
      estimator === 'none' ? undefined : estimator,
    ),
  );
  const document = parseDraftDocument(w.db.state.draft?.changes);
  if (document === undefined) throw new Error('no draft');
  const state = applyDraft(w.db.state.schedule, document.changes, []).state;
  return { w, document, state };
}

describe('travel in the generator (step 2.360)', () => {
  it("weighs travel: home games at home, the 3 long trips on Fridays, each school's miles, the gym between", async () => {
    const { document, state } = await generated(request(travel()));
    const report = document.generation?.report?.travel;
    expect(state.games).toHaveLength(15);
    for (const game of state.games) {
      expect(game.venueId).toBe(gymOf(districtThree[teamUuidIndex(game.homeTeamId)] ?? ''));
    }
    expect(report?.longTrips).toBe(3);
    expect(report?.longTripsOnSchoolNights).toBe(0);
    // All 3 on Fridays (Tuesday is a school night), each a game of the draft.
    const long = state.games.filter((g) => report?.longGameIds.includes(g.id));
    expect(long).toHaveLength(3);
    expect(long.every((g) => new Date(`${g.date}T12:00:00Z`).getUTCDay() === 5)).toBe(true);
    expect(report?.teams).toHaveLength(6);
    expect(report?.teams.every((t) => t.placed && t.seasonMiles > 0)).toBe(true);
    // The offer names the game by its id in the draft, never the generator's own; Umberfell
    // Prep cuts the 35-mile trip to about 25 (S-445; the rule is travel-placement.test.ts's).
    const pair = [teamOf('Pebblewick Charter'), teamOf('Rushfennel STEM')].sort();
    const game = state.games.find(
      (g) => JSON.stringify([g.homeTeamId, g.awayTeamId].sort()) === JSON.stringify(pair),
    );
    expect(game).toBeDefined();
    const offer = report?.offers.find((o) => o.gameId === game?.id);
    expect(offer?.venueId).toBe(gymOf('Umberfell Prep'));
    expect(report?.offers.every((o) => state.games.some((g) => g.id === o.gameId))).toBe(true);
  });

  it('weighs no travel without an estimator, or without travel asked: as before', async () => {
    const without = await generated(request(travel()), 'none');
    expect(without.document.generation?.report?.travel).toBeUndefined();
    const plain = await generated(request(undefined));
    expect(plain.document.generation?.report?.travel).toBeUndefined();
    expect(plain.state.games).toHaveLength(15);
  });

  it('keeps the places of the teams generated for only', async () => {
    const stranger = '01900000-0000-7000-8000-00000000dead';
    const given = travel();
    const { document } = await generated(
      request({
        ...given,
        teams: [
          ...given.teams,
          { teamId: stranger, point: { lat: 30, lon: -96 }, homeVenueId: null },
        ],
      }),
    );
    const kept = document.generation?.inputs.travel?.teams.map((t) => t.teamId);
    expect(kept).toEqual(districtThree.map(teamOf));
  });

  it("gives each school's miles to whoever may change the schedule only (S-405)", async () => {
    const { w } = await generated(request(travel()));
    const editor = await getScheduleDraft(w.as(ownerId), { seasonId }, w.deps);
    const reader = await getScheduleDraft(w.as(readerId), { seasonId }, w.deps);
    expect(editor.ok && editor.value.generation?.report?.travel?.teams).toHaveLength(6);
    expect(reader.ok && reader.value.generation?.report?.teams).toHaveLength(6);
    expect(reader.ok && reader.value.generation?.report).not.toHaveProperty('travel');
  });
});

function teamUuidIndex(id: string): number {
  return districtThree.findIndex((school) => teamOf(school) === id);
}
