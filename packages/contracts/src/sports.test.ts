// The sports list (step 2.290, S-285): basketball first and unchanged, every other sport
// final score only with its row's draws and points, each a valid season's rules.
import { describe, expect, it } from 'vitest';
import { leagueTypePreset, leagueTypes } from './league-type-presets.ts';
import { SeasonRules } from './season-rules.ts';
import { defaultSportKey, isSportKey, sportOf, sports, withSportRules } from './sports.ts';

describe('the sports list', () => {
  it('starts with the one sport that has a tracker, the default', () => {
    expect(defaultSportKey).toBe('basketball');
    expect(sports.filter((s) => s.tracker).map((s) => s.key)).toEqual(['basketball']);
    expect(sports.filter((s) => s.typedName).map((s) => s.key)).toEqual(['other']);
    expect(new Set(sports.map((s) => s.key)).size).toBe(sports.length);
    for (const s of sports) expect(s.key).toMatch(/^[a-z][a-z0-9_]{0,39}$/);
    expect(isSportKey('soccer')).toBe(true);
    expect(isSportKey('cricket')).toBe(false);
  });

  it('leaves a sport with a tracker exactly as the kind set it', () => {
    for (const type of leagueTypes) {
      const rules = leagueTypePreset(type).seasonRules;
      expect(withSportRules(rules, sportOf('basketball'))).toEqual(rules);
    }
  });

  it('starts soccer final score only, with draws and 3-1-0 points', () => {
    const rules = withSportRules(leagueTypePreset('recreational').seasonRules, sportOf('soccer'));
    expect(rules.recording).toBe('final-score');
    expect(rules.allowTies).toBe(true);
    expect(rules.standings).toMatchObject({
      rankBy: 'points',
      pointsPerWin: 3,
      pointsPerTie: 1,
      pointsPerLoss: 0,
    });
    expect(rules.standings.columns).toContain('ties');
    expect(rules.standings.columns).toContain('points');
  });

  it('gives every sport and every kind a season the settings accept', () => {
    for (const sport of sports) {
      for (const type of leagueTypes) {
        const rules = withSportRules(leagueTypePreset(type).seasonRules, sport);
        expect(SeasonRules.safeParse(rules).success, `${sport.key} ${type}`).toBe(true);
        if (!sport.tracker) expect(rules.recording).toBe('final-score');
        expect(rules.allowTies).toBe(
          sport.tracker ? rules.allowTies : sport.ending === 'win-draw-loss',
        );
      }
    }
  });
});
