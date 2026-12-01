import { describe, expect, it } from 'vitest';
import { applyDraft } from './apply-draft.ts';
import { compactChanges, generationChanges } from './generation-changes.ts';
import type { DraftChange, ScheduleGame, ScheduleState } from './schedule-types.ts';

const game = (id: string, date: string, roundId: string | null = null): ScheduleGame => ({
  id,
  roundId,
  date,
  time: '18:00',
  venueId: null,
  court: null,
  homeTeamId: 'a',
  awayTeamId: id,
  status: 'scheduled',
});

const published: ScheduleState = {
  rounds: [{ id: 'r1', number: 1, label: 'Week 1', date: '2027-01-03' }],
  games: [game('p1', '2027-01-03', 'r1')],
};

describe('a generated schedule as draft changes (step 2.74, T-848)', () => {
  it('removes what is not locked, adds the new rounds and games with fresh ids', () => {
    let n = 0;
    const changes = generationChanges(
      published,
      {
        rounds: [{ id: 'round-1', label: null, date: '2027-01-10' }],
        games: [game('game-1', '2027-01-10', 'round-1')],
      },
      new Set(),
      () => `id-${(n += 1)}`,
    );
    expect(changes).toEqual([
      { kind: 'remove-game', gameId: 'p1' },
      { kind: 'add-round', round: { id: 'id-1', label: null, date: '2027-01-10' } },
      { kind: 'add-game', game: { ...game('game-1', '2027-01-10', 'id-1'), id: 'id-2' } },
      { kind: 'remove-round', roundId: 'r1' },
    ]);
    const result = applyDraft(published, changes, []);
    expect(result.rejected).toEqual([]);
    expect(result.state.rounds).toEqual([
      { id: 'id-1', number: 2, label: null, date: '2027-01-10' },
    ]);
  });

  it('forgets games and rounds the draft added and then removed', () => {
    const changes: DraftChange[] = [
      { kind: 'add-round', round: { id: 'x', label: null, date: '2027-01-10' } },
      { kind: 'add-game', game: game('g1', '2027-01-10', 'x') },
      { kind: 'move-game', gameId: 'g1', to: { ...game('g1', '2027-01-17', 'x') } },
      { kind: 'remove-game', gameId: 'g1' },
      { kind: 'remove-round', roundId: 'x' },
      { kind: 'add-game', game: game('g2', '2027-01-24') },
      { kind: 'remove-game', gameId: 'p1' },
    ];
    const compact = compactChanges(published, changes, []);
    expect(compact).toEqual([changes[5], changes[6]]);
  });

  it('leaves a game swapped with another alone', () => {
    const changes: DraftChange[] = [
      { kind: 'add-game', game: game('g1', '2027-01-10') },
      { kind: 'swap-games', gameId: 'g1', otherGameId: 'p1' },
      { kind: 'remove-game', gameId: 'g1' },
    ];
    expect(compactChanges(published, changes, [])).toEqual(changes);
  });
});
