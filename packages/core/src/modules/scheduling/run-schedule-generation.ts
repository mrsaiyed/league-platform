// The `schedule.generate` job's work (T2 §1, step 2.74): generates the schedule a waiting request
// in the season's draft asks for and writes it into the draft as changes, with its fairness
// report, or writes why it could not (P7 §4.2). The job holds the season's and the request's ids
// only. Run twice, it does no harm (T-137): it works only on a request still waiting, and saves
// only at the draft version it read, so a second run finds the request done and changes nothing.
// It never writes into an archived season (O-12), and refuses when the draft was changed by hand
// while the request waited (T-847) or a game was started meanwhile (step 2.74 fix 1).
import { maxDraftBytes, parseDraftDocument, type DraftDocument } from './draft-document.ts';
import type {
  GenerationFailure,
  GenerationInputs,
  ScheduleGeneration,
} from './generation-document.ts';
import type { SchedulingTx, TravelEstimator } from './ports.ts';
import { roundsStillInUse } from './round-use.ts';
import { applyDraft } from './rules/apply-draft.ts';
import { applyDraftChange } from './rules/apply-change.ts';
import { compactChanges, generationChanges } from './rules/generation-changes.ts';
import { placeSchedule } from './rules/place-schedule.ts';
import type { FairnessReport } from './rules/pairing-types.ts';
import type { PlacementTravel } from './rules/placement-types.ts';
import type { ScheduleGame, ScheduleState } from './rules/schedule-types.ts';

export const scheduleGenerateJob = 'schedule.generate';

/** Games a regeneration never replaces, locked or not: they have been played or are being played. */
const played = (g: ScheduleGame) =>
  g.status === 'live' || g.status === 'final' || g.status === 'forfeit';

/** The draft was saved by someone else while the job worked: the queue tries the job again. */
export class DraftMovedOnError extends Error {
  readonly code = 'draft_moved_on';
  readonly retryable = true;
  constructor() {
    super('The schedule draft changed while the schedule was generated.');
    this.name = 'DraftMovedOnError';
  }
}

export type ScheduleGenerationOutcome = 'done' | 'failed' | 'nothing-to-do';

/** The request's travel for the generator (T-1145): no estimator, no travel. */
function travelOf(
  travel: GenerationInputs['travel'],
  estimator: TravelEstimator | undefined,
): PlacementTravel | undefined {
  if (travel === undefined || estimator === undefined) return undefined;
  return {
    teams: travel.teams,
    venues: travel.venues,
    longTripMiles: travel.longTripMiles,
    shareLongTripsFairly: travel.shareLongTripsFairly,
    // On when the league picked a night (T-1100).
    noLongTripsOnSchoolNights: travel.schoolNights.length > 0,
    schoolNights: travel.schoolNights,
    offerGymInBetween: travel.offerGymInBetween,
    estimator,
  };
}

/** The report with its travel's games named by their ids in the draft (T-1147). */
function withDraftIds(report: FairnessReport, idOf: (id: string) => string): FairnessReport {
  const travel = report.travel;
  if (travel === undefined) return report;
  return {
    ...report,
    travel: {
      ...travel,
      issues: travel.issues.map((issue) =>
        'gameId' in issue ? { ...issue, gameId: idOf(issue.gameId) } : issue,
      ),
      offers: travel.offers.map((offer) => ({ ...offer, gameId: idOf(offer.gameId) })),
      longGameIds: travel.longGameIds.map(idOf),
    },
  };
}

export async function runScheduleGeneration(
  tx: SchedulingTx,
  ids: { readonly seasonId: string; readonly generationId: string },
  newId: () => string,
  /** How far apart two places are (T-1091): left out, travel is not weighed. */
  estimator?: TravelEstimator,
): Promise<ScheduleGenerationOutcome> {
  const store = tx.scheduling;
  if (await store.seasonArchived(ids.seasonId)) return 'nothing-to-do';
  const draft = await store.findDraft(ids.seasonId);
  if (draft === undefined) return 'nothing-to-do';
  const document = parseDraftDocument(draft.changes);
  const request = document?.generation;
  if (document === undefined || request === undefined) return 'nothing-to-do';
  if (request.id !== ids.generationId || request.status !== 'waiting') return 'nothing-to-do';

  const save = async (next: DraftDocument): Promise<void> => {
    const saved = await store.updateDraft(ids.seasonId, draft.id, next, draft.version);
    if (saved === undefined) throw new DraftMovedOnError();
  };
  const failed = async (failure: GenerationFailure): Promise<'failed'> => {
    await save({ ...document, generation: { ...request, status: 'failed', failure } });
    return 'failed';
  };

  if (draft.basedOnRevision !== (await store.latestRevision(ids.seasonId))) {
    return failed({ code: 'revision-out-of-date' });
  }
  if (request.draftChanged === true) return failed({ code: 'draft-changed' });
  const { inputs } = request;
  const published = await store.loadSchedule(ids.seasonId);
  const current = applyDraft(published, document.changes, inputs.skipDates).state;
  const locked = new Set([
    ...inputs.lockedGameIds,
    ...current.games.filter(played).map((g) => g.id),
  ]);
  const travel = travelOf(inputs.travel, estimator);
  const placement = placeSchedule({
    teams: inputs.teams,
    timesEachPair: inputs.howMuch.kind === 'times-each-pair' ? inputs.howMuch.times : 1,
    ...(inputs.howMuch.kind === 'games-per-team' ? { gamesPerTeam: inputs.howMuch.games } : {}),
    rules: inputs.rules,
    firstDate: inputs.firstDate,
    lastDate: inputs.lastDate,
    playingDays: inputs.playingDays,
    times: inputs.times,
    courts: inputs.courts,
    skipDates: inputs.skipDates,
    unavailableDates: inputs.unavailableDates,
    arrangement: inputs.arrangement,
    current: { rounds: current.rounds, games: current.games },
    lockedGameIds: [...locked],
    ...(travel === undefined ? {} : { travel }),
  });
  if (!placement.ok) return failed(placement.error);

  const draftIds = new Map<string, string>();
  const added = generationChanges(current, placement, locked, newId, draftIds);
  // Every change must fit the draft as it stands, as an admin's own edit must.
  let state: ScheduleState = current;
  for (const change of added) {
    const applied = applyDraftChange(state, change, inputs.skipDates);
    if (!applied.ok) return failed({ code: 'change-refused', reason: applied.error });
    state = applied.state;
  }
  const removedRounds = added.flatMap((c) => (c.kind === 'remove-round' ? [c.roundId] : []));
  const held = await roundsStillInUse(tx, ids.seasonId, removedRounds, published, state);
  const heldRound = removedRounds.find((id) => held.has(id));
  if (heldRound !== undefined) return failed({ code: 'round-in-use', roundId: heldRound });

  const generation: ScheduleGeneration = {
    ...request,
    status: 'done',
    report: withDraftIds(placement.report, (id) => draftIds.get(id) ?? id),
    unplaced: placement.unplaced,
  };
  const next: DraftDocument = {
    version: 1,
    changes: compactChanges(published, [...document.changes, ...added], inputs.skipDates),
    generation,
  };
  if (new TextEncoder().encode(JSON.stringify(next)).length > maxDraftBytes) {
    return failed({ code: 'draft-too-large' });
  }
  // A game started or played since the schedule was read must not be replaced: read it again.
  const playedNow = applyDraft(await store.loadSchedule(ids.seasonId), document.changes, [])
    .state.games.filter(played)
    .map((g) => g.id);
  if (playedNow.some((id) => !locked.has(id))) return failed({ code: 'game-played-meanwhile' });
  await save(next);
  return 'done';
}
