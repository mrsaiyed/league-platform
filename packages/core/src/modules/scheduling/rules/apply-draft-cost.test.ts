// Guards the flat cost of an edit (step 2.237, T-905; review L2): replaying a draft looks for
// clashes once, at the end, never once per change. Counted, not timed, so a slow machine
// cannot pass or fail it.
import { describe, expect, it, vi } from 'vitest';
import { applyDraft } from './apply-draft.ts';
import * as clashes from './find-clashes.ts';
import { baseState } from './schedule-test-data.ts';
import type { DraftChange } from './schedule-types.ts';

vi.mock('./find-clashes.ts', async (actual) => {
  const real = await actual<typeof import('./find-clashes.ts')>();
  return { ...real, findClashes: vi.fn(real.findClashes) };
});

describe('replaying a long draft (step 2.237)', () => {
  it('looks for clashes once, however many changes the draft holds', () => {
    const changes: DraftChange[] = Array.from({ length: 300 }, (_, n) => ({
      kind: 'move-game',
      gameId: 'g1',
      to: {
        roundId: 'r1',
        date: '2026-10-04',
        time: `1${n % 10}:00`,
        venueId: null,
        court: null,
      },
    }));
    vi.mocked(clashes.findClashes).mockClear();
    const result = applyDraft(baseState(), changes, []);
    expect(result.rejected).toEqual([]);
    expect(vi.mocked(clashes.findClashes)).toHaveBeenCalledTimes(1);
  });
});
