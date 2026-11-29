// The source totals check (step 2.80), pure, on the made-up sample export (T-201): counted the
// source's way against hand-written platform numbers.
import { describe, expect, it } from 'vitest';
import {
  compareSourceTotals,
  type PlatformPlayerTotals,
  type PlatformTeamTotals,
  type PlatformTotals,
} from './compare-source-totals.ts';
import { planSourceTransfer } from './plan-source-transfer.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { describeSourceTotalsCheck } from './source-totals-words.ts';

const data = sampleExport();
const plan = planSourceTransfer(data, {
  timeZone: 'America/Chicago',
  statisticsShown: ['points', 'fg3', 'fg2', 'fg1', 'fouls'],
});
const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const team = (id: string, w: number, l: number, pf: number, pa: number): PlatformTeamTotals => ({
  teamSourceId: id,
  gamesPlayed: w + l,
  wins: w,
  losses: l,
  ties: 0,
  pointsFor: pf,
  pointsAgainst: pa,
});
const player = (
  season: string,
  person: string,
  gp: number,
  seconds: number,
  stats: Record<string, number>,
): PlatformPlayerTotals => ({
  seasonSourceId: season,
  personSourceId: person,
  gamesPlayed: gp,
  secondsPlayed: seconds,
  stats,
});
/** What the platform holds for the sample after the transfer: Zed (one name) is not placed. */
const right = (): { teams: PlatformTeamTotals[]; players: PlatformPlayerTotals[] } => ({
  teams: [
    team(ids.teamA, 2, 0, 10, 8),
    team(ids.teamB, 0, 2, 8, 10),
    team(ids.teamA2, 1, 0, 18, 12),
    team(ids.teamB2, 0, 1, 12, 18),
  ],
  players: [
    player(ids.s1, ids.ada, 1, 1200, { points: 6, fg3: 1, fg2: 1, fg1: 1, fouls: 2 }),
    player(ids.s1, ids.bo, 1, 1500, { points: 8, fg2: 4 }),
    player(ids.s2, ids.ada, 1, 0, { points: 10, fg2: 5 }),
    player(ids.s2, ids.bo, 1, 0, { points: 12, fg3: 4 }),
    player(ids.s2, ids.otherAda, 1, 0, { points: 0, fouls: 1 }),
  ],
});
const check = (platform: PlatformTotals) => compareSourceTotals(data, platform, plan.notPlaced);

describe('compareSourceTotals', () => {
  it('finds only what the transfer could not place (Zed, one word for a name)', () => {
    const result = check(right());
    expect(result.agrees).toBe(true);
    expect(result.differences.map((d) => [d.name, d.what, d.source, d.platform])).toEqual([
      ['Zed', 'row', 1, null],
    ]);
    expect(result.differences[0]?.explainedBy.map((n) => n.kind)).toEqual(['name-not-split']);
    expect(result.teamsChecked).toBe(4);
  });

  it('names a player, the season and both numbers when one number differs', () => {
    const platform = right();
    platform.players[1] = player(ids.s1, ids.bo, 1, 1500, { points: 9, fg2: 4 });
    const result = check(platform);
    expect(result.agrees).toBe(false);
    const lines = describeSourceTotalsCheck(result).join('\n');
    expect(lines).toContain(
      'Player Bo Reed (Fall 2025), points: the export gives 8, the platform has 9.',
    );
    expect(lines).toContain('Differences nothing explains');
  });

  it('names a team whose record differs, and counts a forfeit as a win and a loss with no points', () => {
    const platform = right();
    platform.teams[0] = team(ids.teamA, 1, 1, 10, 8);
    const result = check(platform);
    expect(
      result.differences
        .filter((d) => d.scope === 'team')
        .map((d) => [d.name, d.what, d.source, d.platform]),
    ).toEqual([
      ['Made-up Comets', 'wins', 2, 1],
      ['Made-up Comets', 'losses', 0, 1],
    ]);
  });

  it('reports a team the platform has no row for, and an empty platform row by row', () => {
    const result = check({ teams: [], players: [] });
    expect(result.differences.filter((d) => d.scope === 'team')).toHaveLength(4);
    expect(result.differences.every((d) => d.what === 'row')).toBe(true);
    expect(describeSourceTotalsCheck(result).join('\n')).toContain(
      'the platform has no standings row for it',
    );
  });

  it('counts a tie, and a team that played nothing needs no row', () => {
    const tied = {
      ...data,
      games: data.games.map((g) => (g.id === ids.g3 ? { ...g, score: { home: 5, away: 5 } } : g)),
    };
    const platform = right();
    platform.teams[2] = { ...team(ids.teamA2, 0, 0, 5, 5), gamesPlayed: 1, ties: 1 };
    platform.teams[3] = { ...team(ids.teamB2, 0, 0, 5, 5), gamesPlayed: 1, ties: 1 };
    const result = compareSourceTotals(tied, platform, plan.notPlaced);
    expect(result.differences.filter((d) => d.scope === 'team')).toEqual([]);
  });

  it('says everything matches when nothing differs', () => {
    const noZed = { ...data, gameStats: data.gameStats.filter((s) => s.playerId !== D(67)) };
    const result = compareSourceTotals(noZed, right(), plan.notPlaced);
    expect(result.differences).toEqual([]);
    expect(describeSourceTotalsCheck(result).join('\n')).toContain('Everything matches');
  });
});
