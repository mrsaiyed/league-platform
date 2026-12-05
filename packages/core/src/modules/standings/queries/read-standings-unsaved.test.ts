// A team added to a season (or given its division) after the season's last rebuild has no
// saved standings row; readStandings still lists it, with nothing played, after the saved
// rows of its own division's table (step 2.190, from the review of step 2.180).
import { describe, expect, it } from 'vitest';
import { memoryStandingsRead } from '../memory-standings-read.test-helper.ts';
import type { SeasonTeamRow, StandingsReadStore, StandingsRowRecord } from '../read-ports.ts';
import { readStandings } from './read-standings.ts';
import { seasonId } from '../memory-standings-read.test-helper.ts';

const team = (id: string, divisionId: string | null, more: Partial<SeasonTeamRow> = {}) => ({
  id,
  name: id,
  slug: id.toLowerCase(),
  color: null,
  divisionId,
  statsVisibility: 'everyone',
  rosterVisibility: 'shown',
  removed: false,
  ...more,
});

const row = (
  teamId: string,
  divisionId: string,
  rank: number,
  wins: number,
): StandingsRowRecord => ({
  teamId,
  divisionId,
  rank,
  seed: rank,
  gamesPlayed: 2,
  wins,
  losses: 2 - wins,
  ties: 0,
  pointsFor: 100,
  pointsAgainst: 100,
  standingsPoints: null,
  streakResult: null,
  streakLength: null,
  decidedBy: null,
  level: null,
});

function storeOf(teams: readonly SeasonTeamRow[]): StandingsReadStore {
  return {
    ...memoryStandingsRead(),
    teams: async () => teams,
    divisions: async () => [
      { id: 'east', name: 'East', color: null, sort: 1 },
      { id: 'west', name: 'West', color: null, sort: 2 },
    ],
    standingsRows: async () => [
      row('Lions', 'east', 1, 2),
      row('Bears', 'east', 2, 0),
      row('Owls', 'west', 1, 1),
    ],
    adjustments: async () => [],
    decidedGames: async () => [],
  };
}

async function tablesOf(teams: readonly SeasonTeamRow[]) {
  const read = await readStandings(storeOf(teams), { seasonId });
  if (!read.ok) throw new Error(read.error.code);
  return read.value.tables.map((table) => ({
    division: table.division?.name ?? null,
    lines: table.lines.map((line) => [line.team.name, line.rank, line.gamesPlayed, line.tied]),
  }));
}

describe('a team with no saved standings row', () => {
  it('is listed in its division with nothing played, after the saved rows', async () => {
    const tables = await tablesOf([
      team('Lions', 'east'),
      team('Bears', 'east'),
      team('Owls', 'west'),
      team('Herons', 'east'),
      team('Foxes', null),
    ]);
    expect(tables).toEqual([
      {
        division: 'East',
        lines: [
          ['Lions', 1, 2, false],
          ['Bears', 2, 2, false],
          ['Herons', 3, 0, false],
        ],
      },
      { division: 'West', lines: [['Owls', 1, 2, false]] },
      { division: null, lines: [['Foxes', 1, 0, false]] },
    ]);
  });

  it('two such teams of one table share their place', async () => {
    const tables = await tablesOf([
      team('Lions', 'east'),
      team('Bears', 'east'),
      team('Owls', 'west'),
      team('Herons', 'west'),
      team('Cranes', 'west'),
    ]);
    expect(tables[1]).toEqual({
      division: 'West',
      lines: [
        ['Owls', 1, 2, false],
        ['Cranes', 2, 0, true],
        ['Herons', 2, 0, true],
      ],
    });
  });

  it('a team in the bin or one that has left gets no row it never had', async () => {
    const tables = await tablesOf([
      team('Lions', 'east'),
      team('Bears', 'east'),
      team('Owls', 'west'),
      team('Herons', 'east', { removed: true }),
      team('Cranes', 'west', { left: true }),
    ]);
    expect(tables.map((table) => table.lines.length)).toEqual([2, 1]);
  });
});
