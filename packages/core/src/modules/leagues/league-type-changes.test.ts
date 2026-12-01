import { defaultSeasonRules, leagueTypePreset, type SeasonRules } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { leagueTypeChanges } from './league-type-changes.ts';

describe('leagueTypeChanges', () => {
  it('finds a season differing only in standings and timeouts (fix 1, H1)', () => {
    const start = defaultSeasonRules();
    const rules: SeasonRules = {
      ...start,
      timeouts: { ...start.timeouts, full: 4 },
      standings: {
        ...start.standings,
        rankBy: 'points',
        columns: ['played', 'wins', 'losses', 'points'],
      },
    };
    expect(leagueTypeChanges({ rules, wording: {} }, 'own')).toEqual([
      { section: 'game', field: 'fullTimeouts', now: 4, after: 2 },
      { section: 'standings', field: 'rankBy', now: 'points', after: 'win-percentage' },
      {
        section: 'standings',
        field: 'columns',
        now: ['played', 'wins', 'losses', 'points'],
        after: start.standings.columns,
      },
    ]);
  });

  it('finds nothing when the season and the word already match', () => {
    const preset = leagueTypePreset('school');
    expect(
      leagueTypeChanges(
        { rules: preset.seasonRules, wording: { division: preset.divisionWord ?? {} } },
        'school',
      ),
    ).toEqual([]);
    expect(leagueTypeChanges({ rules: defaultSeasonRules(), wording: {} }, 'own')).toEqual([]);
  });

  it('gives lengths in seconds exactly, never rounded to minutes', () => {
    const start = defaultSeasonRules();
    const rules = { ...start, gameFormat: { ...start.gameFormat, periodSeconds: 1210 } };
    expect(leagueTypeChanges({ rules, wording: {} }, 'own')).toEqual([
      { section: 'game', field: 'periodMinutes', now: 1210, after: 1200 },
    ]);
  });

  it("names the league's own word, and every rule a kind changes, with no season only the word", () => {
    expect(
      leagueTypeChanges({ rules: null, wording: { division: { one: 'Pool' } } }, 'recreational'),
    ).toEqual([{ section: 'words', field: 'division', now: 'Pool', after: 'Conference' }]);
    const youth = leagueTypeChanges({ rules: defaultSeasonRules(), wording: {} }, 'youth');
    expect(youth.map((c) => c.field)).toEqual(
      expect.arrayContaining(['division', 'periods', 'periodMinutes', 'recording', 'statistics']),
    );
  });
});
