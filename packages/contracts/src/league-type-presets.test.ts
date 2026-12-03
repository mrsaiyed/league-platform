import { describe, expect, it } from 'vitest';
import {
  isLeagueType,
  leagueTypePreset,
  leagueTypes,
  presetDesign,
  presetDesignKeys,
  startingPageSets,
} from './league-type-presets.ts';
import { firstStartingDesign, parseDesignDocument, startingDesign } from './site-design.ts';
import { defaultSeasonRules, SeasonRules } from './season-rules.ts';
import { wordingInput } from './league-wording.ts';

describe('league-type presets (S-228, T-814)', () => {
  it('offers the four kinds in the design order', () => {
    expect(leagueTypes).toEqual(['recreational', 'school', 'youth', 'own']);
    expect(isLeagueType('school')).toBe(true);
    expect(isLeagueType('uil')).toBe(false);
    expect(isLeagueType(3)).toBe(false);
  });

  it('gives every kind season rules that pass the season-rules check', () => {
    for (const type of leagueTypes) {
      expect(SeasonRules.safeParse(leagueTypePreset(type).seasonRules).success).toBe(true);
    }
  });

  it('gives every word that passes the words save', () => {
    for (const type of leagueTypes) {
      const word = leagueTypePreset(type).divisionWord;
      if (word === null) continue;
      const parsed = wordingInput.safeParse({
        division: { one: word.one ?? '', many: word.many ?? '' },
        round: { one: '', many: '' },
        teamLeader: { one: '', many: '' },
        club: { one: '', many: '' },
      });
      expect(parsed.success).toBe(true);
    }
  });

  it('matches the design table, written out by hand', () => {
    const rec = leagueTypePreset('recreational');
    expect(rec.divisionWord).toEqual({ one: 'Conference', many: 'Conferences' });
    expect(rec.audience).toBe('adult');
    expect(rec.seasonRules.gameFormat).toEqual({
      periods: 2,
      periodSeconds: 1200,
      overtimeSeconds: 300,
    });
    expect(rec.seasonRules.recording).toBe('live');

    const school = leagueTypePreset('school');
    expect(school.divisionWord?.one).toBe('District');
    expect(school.seasonRules.gameFormat).toEqual({
      periods: 4,
      periodSeconds: 480,
      overtimeSeconds: 240,
    });
    expect(school.seasonRules.clock.mode).toBe('stop');
    expect(school.seasonRules.fouls.bonusFouls).toBe(5);
    expect(school.seasonRules.fouls.doubleBonusFouls).toBeNull();
    expect(school.seasonRules.recording).toBe('final-score');
    expect(school.audience).toBe('youth');

    const youth = leagueTypePreset('youth');
    expect(youth.divisionWord?.one).toBe('Age group');
    expect(youth.seasonRules.gameFormat).toEqual({
      periods: 4,
      periodSeconds: 360,
      overtimeSeconds: 180,
    });
    expect(youth.seasonRules.statistics).toBe('points-fouls');

    const own = leagueTypePreset('own');
    expect(own.divisionWord).toBeNull();
    expect(own.audience).toBeNull();
    expect(own.startingDivisions).toBe(0);
    expect(own.seasonRules).toEqual(defaultSeasonRules());
  });

  it('hands out a fresh object each call', () => {
    const a = leagueTypePreset('school');
    const b = leagueTypePreset('school');
    expect(a).not.toBe(b);
    expect(a.seasonRules).not.toBe(b.seasonRules);
  });

  it('names a starting design and starting pages for every kind (step 2.311)', () => {
    const named = leagueTypes.map((type) => {
      const preset = leagueTypePreset(type);
      return [type, preset.startingDesign, preset.startingPages];
    });
    expect(named).toEqual([
      ['recreational', 'crest', 'recreational'],
      ['school', 'association', 'association'],
      ['youth', 'crest', 'recreational'],
      ['own', 'crest', null],
    ]);
    for (const key of presetDesignKeys)
      expect(parseDesignDocument(presetDesign(key)).ok).toBe(true);
    // The association design is a starting design of its own (part b, T-958), not crest's.
    expect(presetDesign('association')).toEqual(startingDesign('association'));
    expect(presetDesign('association')).not.toEqual(startingDesign(firstStartingDesign));
    expect(startingPageSets).toEqual(['recreational', 'association']);
  });
});
