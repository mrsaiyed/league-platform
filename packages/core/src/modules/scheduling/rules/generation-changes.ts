// A generated schedule written as schedule draft changes (P7 §4.2, step 2.74, T-848), so the
// grid of step 2.52 shows it and adjusts it like any other draft, and publishing is the same.
// Pure: the ids of new rounds and games come from `newId`.
import { applyDraft } from './apply-draft.ts';
import type { DraftChange, PlannedRound, ScheduleGame, ScheduleState } from './schedule-types.ts';

/**
 * The changes that turn `current` (the draft as it stands) into `placed` (placeSchedule's
 * result): every game that is not locked removed, kept rounds given their new date, the new
 * rounds and games added, and the rounds the generator did not keep removed.
 */
export function generationChanges(
  current: ScheduleState,
  placed: { readonly rounds: readonly PlannedRound[]; readonly games: readonly ScheduleGame[] },
  lockedIds: ReadonlySet<string>,
  newId: () => string,
  /** Filled with each new game's and round's id in the draft, by its id in `placed`. */
  ids: Map<string, string> = new Map(),
): DraftChange[] {
  const currentGames = new Set(current.games.map((g) => g.id));
  const currentRounds = new Map(current.rounds.map((r) => [r.id, r]));
  const idOf = (id: string): string => {
    let made = ids.get(id);
    if (made === undefined) {
      made = newId();
      ids.set(id, made);
    }
    return made;
  };
  const roundIdOf = (id: string | null) => (id === null || currentRounds.has(id) ? id : idOf(id));

  const changes: DraftChange[] = [];
  for (const g of current.games) {
    if (!lockedIds.has(g.id)) changes.push({ kind: 'remove-game', gameId: g.id });
  }
  for (const r of placed.rounds) {
    const before = currentRounds.get(r.id);
    if (before !== undefined && r.date !== null && before.date !== r.date) {
      changes.push({ kind: 'change-round-date', roundId: r.id, date: r.date });
    }
  }
  for (const r of placed.rounds) {
    if (currentRounds.has(r.id)) continue;
    changes.push({ kind: 'add-round', round: { id: idOf(r.id), label: r.label, date: r.date } });
  }
  for (const g of placed.games) {
    if (currentGames.has(g.id)) continue;
    changes.push({
      kind: 'add-game',
      game: { ...g, id: idOf(g.id), roundId: roundIdOf(g.roundId) },
    });
  }
  const keptRounds = new Set(placed.rounds.map((r) => r.id));
  for (const r of current.rounds) {
    if (!keptRounds.has(r.id)) changes.push({ kind: 'remove-round', roundId: r.id });
  }
  return changes;
}

/** The game and round ids a change names, for compaction. */
function named(change: DraftChange): { games: string[]; rounds: string[] } {
  switch (change.kind) {
    case 'add-game':
      return { games: [change.game.id], rounds: [] };
    case 'swap-games':
      return { games: [change.gameId, change.otherGameId], rounds: [] };
    case 'move-game':
    case 'take-back-date':
    case 'remove-game':
    case 'put-back-game':
    case 'set-recording':
      return { games: [change.gameId], rounds: [] };
    case 'add-round':
      return { games: [], rounds: [change.round.id] };
    case 'rename-round':
    case 'change-round-date':
    case 'remove-round':
    case 'put-back-round':
      return { games: [], rounds: [change.roundId] };
  }
}

/** The round ids a change places a game in. */
function placesInRound(change: DraftChange): string | null {
  if (change.kind === 'add-game') return change.game.roundId;
  if (change.kind === 'move-game' || change.kind === 'take-back-date') return change.to.roundId;
  return null;
}

const shape = (state: ScheduleState) =>
  JSON.stringify({
    rounds: state.rounds.map((r) => ({ id: r.id, label: r.label, date: r.date })),
    games: state.games,
  });

/**
 * The same draft without the history of games and rounds the draft itself added and then
 * removed (T-848), so generating again and again does not grow the draft towards its limit.
 * A game swapped with another is left alone. The result is used only when it gives the same
 * rounds and games as the whole list; otherwise the whole list is returned unchanged.
 */
export function compactChanges(
  published: ScheduleState,
  changes: readonly DraftChange[],
  skippedDates: readonly string[],
): DraftChange[] {
  const full = applyDraft(published, changes, skippedDates);
  const finalGames = new Set(full.state.games.map((g) => g.id));
  const finalRounds = new Set(full.state.rounds.map((r) => r.id));
  const swapped = new Set(
    changes.flatMap((c) => (c.kind === 'swap-games' ? [c.gameId, c.otherGameId] : [])),
  );
  const dropGames = new Set(
    changes.flatMap((c) =>
      c.kind === 'add-game' && !finalGames.has(c.game.id) && !swapped.has(c.game.id)
        ? [c.game.id]
        : [],
    ),
  );
  const keptAfterGames = changes.filter((c) => !named(c).games.some((id) => dropGames.has(id)));
  const stillPlaced = new Set(keptAfterGames.flatMap((c) => placesInRound(c) ?? []));
  const dropRounds = new Set(
    changes.flatMap((c) =>
      c.kind === 'add-round' && !finalRounds.has(c.round.id) && !stillPlaced.has(c.round.id)
        ? [c.round.id]
        : [],
    ),
  );
  const compact = keptAfterGames.filter((c) => !named(c).rounds.some((id) => dropRounds.has(id)));
  if (compact.length === changes.length) return [...changes];
  const tried = applyDraft(published, compact, skippedDates);
  const same =
    tried.rejected.length === full.rejected.length && shape(tried.state) === shape(full.state);
  return same ? compact : [...changes];
}
