// What giving and changing an award check alike (step 2.305), with its test beside it
// (step 2.334, T-1032): one winner, the round that goes with the cadence, people only for
// those who may see people, and the season's own rows.
import { describe, expect, it } from 'vitest';
import type { AwardWinner } from '../ports.ts';
import { winnerProblem } from './award-winner.ts';
import {
  adminId,
  editorId,
  grantOf,
  seasonId,
  transferWorld,
} from './transfer-world.test-helper.ts';

const round = '01900000-0000-7000-8000-000000000071';
const team = '01900000-0000-7000-8000-000000000081';
const person = '01900000-0000-7000-8000-000000000091';
const teamWinner: AwardWinner = { roundId: null, personId: null, teamId: team };

async function problem(
  accountId: string,
  cadence: 'round' | 'season',
  winner: AwardWinner,
  held = true,
) {
  const asked: unknown[] = [];
  const w = transferWorld(
    {
      seasonHoldsAll: async (_season, parts) => {
        asked.push(parts);
        return held;
      },
    },
    { grants: [grantOf(adminId, 'admin'), grantOf(editorId, 'editor')] },
  );
  const answer = await w.deps.transaction(w.as(accountId), (tx) =>
    winnerProblem(w.as(accountId), tx, seasonId, cadence, winner),
  );
  return { answer, asked };
}

describe('winnerProblem', () => {
  it("accepts one team for a season award and one person for a weekly one, asking the season's fence", async () => {
    expect((await problem(adminId, 'season', teamWinner)).answer).toBeUndefined();
    const weekly = await problem(adminId, 'round', {
      roundId: round,
      personId: person,
      teamId: null,
    });
    expect(weekly.answer).toBeUndefined();
    expect(weekly.asked).toEqual([
      { roundIds: [round], teamIds: [], personIds: [person], notBinned: true },
    ]);
  });

  it('refuses none or both, a missing or extra round, and a person for one who may not see people', async () => {
    const none = { roundId: null, personId: null, teamId: null };
    const both = { roundId: null, personId: person, teamId: team };
    expect((await problem(adminId, 'season', none)).answer).toEqual({ code: 'one-winner' });
    expect((await problem(adminId, 'season', both)).answer).toEqual({ code: 'one-winner' });
    expect((await problem(adminId, 'round', teamWinner)).answer).toEqual({ code: 'round-needed' });
    expect((await problem(adminId, 'season', { ...teamWinner, roundId: round })).answer).toEqual({
      code: 'no-round-for-season-award',
    });
    const byEditor = await problem(editorId, 'season', {
      roundId: null,
      personId: person,
      teamId: null,
    });
    expect(byEditor.answer).toEqual({ code: 'people-not-allowed' });
    expect(byEditor.asked).toEqual([]);
  });

  it("refuses a row that is not the season's own", async () => {
    expect((await problem(adminId, 'season', teamWinner, false)).answer).toEqual({
      code: 'not-in-season',
    });
  });
});
