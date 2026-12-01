// Impossible inputs to the schedule generator are answered in plain words (step 2.74, T-187):
// every reason a generation can fail, and every refusal of starting one, has its message, and
// what the generator says of inputs it cannot use reaches the admin as a sentence, not a code.
import { generationFailureCodes, placeSchedule, type PlacementInput } from '@srleagues/core';
import { en } from '@srleagues/site';
import { describe, expect, it } from 'vitest';

const messages: Readonly<Record<string, string>> = en;

// Written by hand: the refusals of scheduling.start_schedule_generation (checklist 5).
const startRefusals = [
  'changed-since-read',
  'draft-too-large',
  'draft-unreadable',
  'invalid-time',
  'no-account',
  'revision-out-of-date',
  'season-not-found',
  'team-left',
  'too-few-teams',
  'unknown-court',
  'unknown-locked-game',
  'unknown-team',
  'unknown-venue',
];

const plain = (text: string | undefined) => {
  expect(text).toBeDefined();
  expect(text).toMatch(/^[A-Z].*\.$/);
  // No code words: no hyphenated identifiers, no braces but the league's own words.
  expect(text?.replace(/\{[Ww]ord:[a-z]+\}/g, 'word')).not.toMatch(/[a-z]+-[a-z]+-[a-z]+|[{}]/);
};

const season: PlacementInput = {
  teams: ['a', 'b', 'c', 'd'].map((id) => ({ id, divisionId: null })),
  timesEachPair: 1,
  rules: {
    noTeamTwiceInOneDay: true,
    spreadEarlyAndLateSlots: true,
    balanceHomeAndAway: true,
    avoidSameMatchupTwoWeeksRunning: true,
    keepGamesWithinDivision: false,
  },
  firstDate: '2027-01-03',
  lastDate: '2027-03-28',
  playingDays: [0],
  times: ['18:00'],
  courts: [{ venueId: 'v', court: 'Court 1' }],
};

describe('the schedule generator in plain words (step 2.74)', () => {
  it.each(generationFailureCodes)('a generation that fails with %s says why', (code) => {
    plain(messages[`error.scheduling.generate_schedule.${code}`]);
  });

  it.each(startRefusals)('a start refused with %s says why', (code) => {
    plain(messages[`error.scheduling.start_schedule_generation.${code}`]);
  });

  it.each<[string, Partial<PlacementInput>]>([
    ['season-ends-before-it-starts', { lastDate: '2026-12-01' }],
    ['no-times', { times: [] }],
    ['no-courts', { courts: [] }],
    ['no-playing-days', { playingDays: [] }],
    ['too-few-teams', { teams: [{ id: 'a', divisionId: null }] }],
    ['invalid-games-per-team', { gamesPerTeam: 500 }],
  ])('impossible inputs (%s) are answered in a sentence', (code, change) => {
    const result = placeSchedule({ ...season, ...change });
    expect(result).toMatchObject({ ok: false, error: { code } });
    if (result.ok) return;
    plain(messages[`error.scheduling.generate_schedule.${result.error.code}`]);
  });
});
