// The rows of a fixtures file whose game the schedule (or its draft) seems to have already
// (steps 2.166 and 2.326): the preview names them, and only they may be left out (T-1000).
import type { ScheduleState } from '../scheduling/index.ts';
import type { DraftFixture } from './read-fixtures.ts';

/**
 * The rows whose game the schedule has already: same day, same home and away teams; with
 * `swapped`, the same day with the sides the other way round. Cancelled games do not count.
 */
function rowsThere(
  state: ScheduleState,
  fixtures: readonly DraftFixture[],
  swapped: boolean,
): readonly number[] {
  const key = (date: string, home: string, away: string) => `${date} ${home} ${away}`;
  const there = new Set(
    state.games
      .filter((g) => g.status !== 'cancelled')
      .map((g) => key(g.date, g.homeTeamId, g.awayTeamId)),
  );
  return fixtures
    .filter((f) =>
      there.has(
        swapped ? key(f.date, f.awayTeamId, f.homeTeamId) : key(f.date, f.homeTeamId, f.awayTeamId),
      ),
    )
    .map((f) => f.rowNumber);
}

/** The rows whose game is already in the schedule, the same way round. */
export function alreadyScheduledRows(
  state: ScheduleState,
  fixtures: readonly DraftFixture[],
): readonly number[] {
  return rowsThere(state, fixtures, false);
}

/** The rows whose game the schedule has with the sides swapped, and not as they are. */
export function likelyRepeatRows(
  state: ScheduleState,
  fixtures: readonly DraftFixture[],
): readonly number[] {
  const same = new Set(rowsThere(state, fixtures, false));
  return rowsThere(state, fixtures, true).filter((row) => !same.has(row));
}
