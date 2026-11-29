// The export's building against a store in memory: what goes in each file, and a second
// run. The real database's reads (every team, person and game; another league's rows not
// in it) are tested in packages/database (exports-store.test.ts).
import { describe, expect, it } from 'vitest';
import { buildLeagueExport, exportKeepHours } from './build-export.ts';
import type { ExportChange, ExportRecord, ExportsTx } from './ports.ts';
import { readZipFile } from './zip-file.ts';

function memoryTx() {
  const saves: ExportChange[] = [];
  let record: ExportRecord = {
    id: 'e-1',
    accountId: 'a-1',
    status: 'preparing',
    fileName: null,
    readyAt: null,
    expiresAt: null,
    createdAt: new Date('2026-11-29T09:00:00Z'),
    version: 1,
  };
  const tx: ExportsTx = {
    jobs: { enqueue: async () => {} },
    exports: {
      insert: async () => ({ id: record.id, version: record.version, made: false }),
      find: async (id) => (id === record.id ? record : undefined),
      findFile: async () => undefined,
      save: async (_id, change, version) => {
        if (version !== record.version) return undefined;
        saves.push(change);
        record = { ...record, status: change.status, version: version + 1 };
        return record.version;
      },
      teams: async () => [
        {
          team_id: 't-1',
          season: '2026',
          division: null,
          name: '=1+1',
          short_name: 'one',
          colour: null,
          left_at: null,
        },
      ],
      people: async () => [
        {
          person_id: 'p-1',
          first_name: 'Made-up',
          last_name: 'Child, Jr',
          public_name: null,
          shown_as: 'initials',
          contact_email: null,
          birth_date: '2015-01-02',
          child: true,
        },
      ],
      rosters: async () => [],
      games: async () => [],
      statistics: async () => [
        {
          row: {
            game_id: 'g-1',
            team_id: 't-1',
            person_id: 'p-1',
            first_name: 'Made-up',
            last_name: 'Child',
            jersey_number: '4',
            played: true,
            seconds_played: null,
          },
          stats: { points: 12, assists: 3 },
        },
      ],
      standings: async () => [],
      settings: async () => [],
    },
  };
  return { tx, saves };
}

const now = new Date('2026-11-29T10:00:00Z');
const files = (change: ExportChange | undefined) => {
  if (change?.status !== 'ready') throw new Error('not ready');
  const decoder = new TextDecoder('utf-8', { ignoreBOM: true });
  return Object.fromEntries(readZipFile(change.file).map((e) => [e.name, decoder.decode(e.bytes)]));
};

describe('building an export (step 2.132)', () => {
  it('puts one spreadsheet file of each kind in one zip, ready for 24 hours', async () => {
    const { tx, saves } = memoryTx();
    expect(await buildLeagueExport(tx, 'e-1', now)).toBe('built');
    const change = saves[0];
    expect(change).toMatchObject({
      status: 'ready',
      fileName: 'export-2026-11-29.zip',
      readyAt: now,
      expiresAt: new Date(now.getTime() + exportKeepHours * 3600_000),
    });
    const read = files(change);
    expect(Object.keys(read)).toEqual([
      'teams.csv',
      'people.csv',
      'rosters.csv',
      'games.csv',
      'statistics.csv',
      'standings.csv',
      'settings.csv',
    ]);
    // A name that a spreadsheet would run comes out as text.
    expect(read['teams.csv']).toContain("t-1,2026,,'=1+1,one,,\r\n");
    expect(read['people.csv']).toContain('p-1,Made-up,"Child, Jr",,initials,,2015-01-02,yes');
    // Statistics: a column per statistic, by name.
    expect(read['statistics.csv']).toBe(
      '﻿game_id,team_id,person_id,first_name,last_name,jersey_number,played,seconds_played,assists,points\r\n' +
        'g-1,t-1,p-1,Made-up,Child,4,yes,,3,12\r\n',
    );
    expect(read['games.csv']).toMatch(/^﻿game_id,season,/);
  });

  it('run twice makes one export', async () => {
    const { tx, saves } = memoryTx();
    expect(await buildLeagueExport(tx, 'e-1', now)).toBe('built');
    expect(await buildLeagueExport(tx, 'e-1', now)).toBe('nothing-to-do');
    expect(saves).toHaveLength(1);
  });

  it('does nothing for an export it cannot find', async () => {
    const { tx, saves } = memoryTx();
    expect(await buildLeagueExport(tx, 'e-2', now)).toBe('nothing-to-do');
    expect(saves).toHaveLength(0);
  });
});
