// Step 2.144: the import screen's template is the seed's own fixtures file with no games,
// and filled in it imports with no problems.
import { readFileSync } from 'node:fs';
import { peopleTemplateHeadings, readFixtureSheet, readPeopleSheet } from '@srleagues/core';
import { describe, expect, it } from 'vitest';
import { fixturesTemplatePath, peopleTemplatePath } from './template.ts';

const root = new URL('../../../../../', import.meta.url);
const template = readFileSync(new URL(`apps/web/public${fixturesTemplatePath}`, root), 'utf8');
const seedFile = readFileSync(new URL('supabase/seed/demo-league/fixtures.csv', root), 'utf8');

describe('the fixtures template (step 2.144)', () => {
  it('is the seed import file with its games taken out', () => {
    expect(template).toBe(`${seedFile.split('\n')[0]}\n`);
  });

  it('filled in, imports with no problems and every column found', () => {
    const season = {
      teams: [
        { id: 't-a', name: 'Team A' },
        { id: 't-b', name: 'Team B' },
      ],
      venues: [{ id: 'v-a', name: 'Main Gym' }],
    };
    const filled = `${template}7,Week 1,2027-01-08,18:00,Team A,Team B,Main Gym,61 OT,60\n8,Week 1,2027-01-15,18:00,Team B,Team A,Main Gym,,\n`;
    const report = readFixtureSheet(filled, season);
    expect(report.fileProblem).toBeNull();
    expect(report.problems).toEqual([]);
    expect(report.warnings).toEqual([]);
    expect(report.fixtures).toHaveLength(2);
    expect(report.fixtures[0]?.finalScore).toEqual({ home: 61, away: 60, overtimePeriods: 1 });
    expect(report.columnsFound).toEqual([
      'game number',
      'round',
      'date',
      'time',
      'home team',
      'away team',
      'venue',
      'home score',
      'away score',
    ]);
  });
});

describe('the people and teams template (step 2.75)', () => {
  const people = readFileSync(new URL(`apps/web/public${peopleTemplatePath}`, root), 'utf8');
  it('names the columns the import reads, in order', () => {
    expect(people).toBe(`${peopleTemplateHeadings.join(',')}\n`);
  });
  it('filled in, imports with no problems and every column found', () => {
    const report = readPeopleSheet(`${people}Ana,Cruz,2012-03-31,Team A,7,player\n`, {
      teams: [{ id: 't-a', name: 'Team A' }],
      venues: [],
    });
    expect(report.problems).toEqual([]);
    expect(report.rows[0]?.teamId).toBe('t-a');
    expect(report.columnsFound).toEqual([...peopleTemplateHeadings]);
  });
});
