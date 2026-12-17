import type { LeagueWording } from '@srleagues/contracts';
import type { DivisionCheck } from '@srleagues/core';
import { catalogs, createTranslator, wordFillOf } from '@srleagues/site';
import { describe, expect, it } from 'vitest';
import { divisionTravelLines } from './division-travel.ts';

const tFor = (wording: LeagueWording) =>
  createTranslator('en', catalogs, (key, plural, start) =>
    wordFillOf(wording, 'en')(key, plural, start),
  );
const districts = tFor({ division: { one: 'District', many: 'Districts' } });
const divisions = tFor({ division: { one: 'Division', many: 'Divisions' } });

const point = { lat: 31, lon: -96 };
const team = (n: number, placed = true) => ({
  teamId: `t${n}`,
  name: `School ${n}`,
  point: placed ? point : null,
});
const four: DivisionCheck = {
  divisionId: 'd4',
  teams: [team(1), team(2), team(3, false)],
  longest: {
    fromTeamId: 't1',
    fromName: 'Vantmesa Collegiate',
    toTeamId: 't2',
    toName: 'Rushfennel STEM',
    miles: 76.2,
  },
  usualMiles: 31.4,
  longTrips: 9,
};

describe('a division’s trips, said (step 2.357)', () => {
  it('warns past the long-trip figure, naming both teams, the count and a rough time beside the miles', () => {
    const lines = divisionTravelLines(districts, 'District 4', four, 30);
    expect(lines.map((l) => l.kind)).toEqual(['warning', 'usual', 'no-place']);
    expect(lines[0]?.text).toBe(
      'District 4: about 75 miles, Vantmesa Collegiate to Rushfennel STEM (roughly 2 hours by car). 9 trips in this District are past 30 miles, the league’s long trip.',
    );
    expect(lines[1]?.text).toBe('Usual trip: about 30 miles (roughly 50 minutes by car).');
    expect(lines[2]?.text).toBe('No place yet: School 3.');
  });

  it("names the division by the league's own word", () => {
    const [district] = divisionTravelLines(districts, 'North', four, 30);
    const [division] = divisionTravelLines(divisions, 'North', four, 30);
    expect(district?.text).toContain('in this District are past');
    expect(division?.text).toContain('in this Division are past');
    expect(division?.text).not.toContain('istrict');
  });

  it('says the longest trip with no warning when it is not past the figure, compared exact', () => {
    const lines = divisionTravelLines(districts, 'District 4', four, 80);
    expect(lines[0]).toEqual({
      kind: 'longest',
      text: 'Longest trip: about 75 miles, Vantmesa Collegiate to Rushfennel STEM (roughly 2 hours by car).',
    });
    // About 75 said, 76.2 exact: a 76-mile figure still warns.
    expect(divisionTravelLines(districts, 'D', four, 76)[0]?.kind).toBe('warning');
    expect(divisionTravelLines(districts, 'D', { ...four, longTrips: 1 }, 76)[0]?.text).toContain(
      '1 trip in this District is past 76 miles',
    );
  });

  it('says nothing of miles with fewer than two placed teams, and names the teams with no place', () => {
    const lone: DivisionCheck = {
      ...four,
      teams: [team(1), team(2, false)],
      longest: null,
      usualMiles: null,
      longTrips: 0,
    };
    const lines = divisionTravelLines(districts, 'District 1', lone, 30);
    expect(lines).toEqual([{ kind: 'no-place', text: 'No place yet: School 2.' }]);
    expect(lines.map((l) => l.text).join(' ')).not.toMatch(/mile|minute|hour/u);
    expect(divisionTravelLines(districts, 'District 1', undefined, 30)).toEqual([]);
  });
});
