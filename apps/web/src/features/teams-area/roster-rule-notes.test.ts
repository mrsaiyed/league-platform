import { describe, expect, it } from 'vitest';
import { lockDayText, rosterRuleNotes } from './roster-rule-notes.ts';

const player = { leftOn: null, role: 'player' as const };
const coach = { leftOn: null, role: 'coach' as const };
const gone = { leftOn: '2026-01-05', role: 'player' as const };
const none = { minSize: null, maxSize: null, locksOn: null };

describe("what a team's page says about the season's roster rules (step 2.138)", () => {
  it('says nothing when the season sets no roster rule', () => {
    expect(rosterRuleNotes([player], none)).toEqual([]);
  });

  it('reminds under the smallest size, not counting a coach or someone who left', () => {
    expect(rosterRuleNotes([player, coach, gone], { ...none, minSize: 2 })).toEqual([
      { kind: 'below', count: 1, min: 2 },
    ]);
    expect(rosterRuleNotes([player, player], { ...none, minSize: 2 })).toEqual([]);
  });

  it('says the roster is full at the largest size, and not one under it', () => {
    expect(rosterRuleNotes([player, player, coach], { ...none, maxSize: 2 })).toEqual([
      { kind: 'full', max: 2 },
    ]);
    expect(rosterRuleNotes([player, coach], { ...none, maxSize: 2 })).toEqual([]);
  });

  it('names the lock day whenever one is set', () => {
    expect(rosterRuleNotes([], { ...none, locksOn: '2026-12-01' })).toEqual([
      { kind: 'lock', day: '2026-12-01' },
    ]);
  });

  it('writes the lock day with its year, whatever the time zone', () => {
    expect(lockDayText('2026-12-01', 'en-US')).toBe('December 1, 2026');
  });
});
