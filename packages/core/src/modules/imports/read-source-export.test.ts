// Step 2.78: the source export reader, on a made-up export in the source's shapes (T-201).
import { describe, expect, it } from 'vitest';
import {
  describeLeftBehind,
  describeSourceRead,
  planSourceTransfer,
  sourceExportLimits,
  readSourceExport,
  tableAddsUp,
  type SourceExportInput,
  type SourceFile,
} from './index.ts';
import { echoValue } from './source-export-words.ts';

type Row = Record<string, unknown>;
type Tables = Record<string, Row[]>;

const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const S1 = D(1);
const S2 = D(2);
const [T1, T2, T3, T4] = [D(11), D(12), D(13), D(14)];
const [C1, C2] = [D(21), D(22)];
const [P1, P2, P3, P4, P5, P6] = [D(31), D(32), D(33), D(34), D(35), D(36)];
const [G1, G2, G3, G4] = [D(41), D(42), D(43), D(44)];
const [PTS, FLS] = [D(51), D(52)];

/** Two made-up seasons: four teams in two clubs, six registrations of four people. */
function madeUp(): Tables {
  return {
    seasons: [
      {
        id: S1,
        slug: 'fall2025',
        label: 'Fall 2025',
        is_current: false,
        created_at: 'x',
        current_week: 2,
        total_weeks: 2,
      },
      {
        id: S2,
        slug: 'fall2026',
        label: 'Fall 2026',
        is_current: true,
        created_at: 'x',
        current_week: 1,
        total_weeks: 3,
      },
    ],
    people: [P1, P2, P3, P4].map((id) => ({ id: `person-${id}` })),
    franchises: [{ id: C1 }, { id: C2 }],
    teams: [
      {
        id: T1,
        season_id: S1,
        name: 'Lakeside Owls',
        conference: 'North',
        captain: 'Ada Test',
        sort_order: 1,
        franchise_id: C1,
      },
      {
        id: T2,
        season_id: S1,
        name: 'Hilltop Foxes',
        conference: 'South',
        captain: null,
        sort_order: 2,
        franchise_id: C2,
      },
      {
        id: T3,
        season_id: S2,
        name: 'Lakeside Owls',
        conference: 'North',
        captain: null,
        sort_order: 1,
        franchise_id: C1,
      },
      {
        id: T4,
        season_id: S2,
        name: 'Hilltop Foxes',
        conference: 'North',
        captain: null,
        sort_order: 2,
        franchise_id: C2,
      },
    ],
    players: [
      { id: P1, season_id: S1, name: 'Ada Test', jersey_number: 4, person_id: `person-${P1}` },
      { id: P2, season_id: S1, name: 'Bo Sample', jersey_number: null, person_id: `person-${P2}` },
      { id: P3, season_id: S2, name: 'Ada  Test ', jersey_number: 4, person_id: `person-${P1}` },
      { id: P4, season_id: S2, name: 'Cy Invented', jersey_number: 9, person_id: `person-${P3}` },
      { id: P5, season_id: S2, name: 'Di Madeup', jersey_number: 2, person_id: `person-${P4}` },
      { id: P6, season_id: S1, name: 'Eve Nobody', jersey_number: 7, person_id: `person-${P4}` },
    ],
    rosters: [
      { player_id: P1, team_id: T1, sort_order: 1 },
      { player_id: P2, team_id: T2, sort_order: 1 },
      { player_id: P3, team_id: T3, sort_order: 1 },
      { player_id: P4, team_id: T4, sort_order: 1 },
      { player_id: P5, team_id: T4, sort_order: 2 },
    ],
    games: [
      {
        id: G1,
        season_id: S1,
        week: 1,
        game_index: 1,
        home_team_id: T1,
        away_team_id: T2,
        home_score: 40,
        away_score: 31,
        scheduled_at: '2025-10-04T18:00:00+00:00',
        forfeit_team_id: null,
        status: 'final',
        clock_running: false,
      },
      {
        id: G2,
        season_id: S1,
        week: 2,
        game_index: 1,
        home_team_id: T2,
        away_team_id: T1,
        home_score: 20,
        away_score: 0,
        scheduled_at: null,
        forfeit_team_id: T1,
        status: null,
        clock_running: false,
      },
      {
        id: G3,
        season_id: S2,
        week: 1,
        game_index: 1,
        home_team_id: T3,
        away_team_id: T4,
        home_score: 55,
        away_score: 52,
        scheduled_at: null,
        forfeit_team_id: null,
        status: null,
        clock_running: false,
      },
      {
        id: G4,
        season_id: S2,
        week: 2,
        game_index: 1,
        home_team_id: T4,
        away_team_id: T3,
        home_score: null,
        away_score: null,
        scheduled_at: '2026-10-11T18:00:00+00:00',
        forfeit_team_id: null,
        status: 'scheduled',
        clock_running: false,
      },
    ],
    game_dnp: [{ game_id: G3, player_id: P5 }],
    stat_definitions: [
      { id: PTS, name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
      { id: FLS, name: 'Fouls', slug: 'fouls', unit: null, sort_order: 2, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: G1, player_id: P1, stat_definition_id: PTS, value: '18', team_id: T1 },
      { game_id: G1, player_id: P2, stat_definition_id: PTS, value: 12, team_id: T2 },
      { game_id: G3, player_id: P3, stat_definition_id: PTS, value: 30, team_id: T3 },
      { game_id: G3, player_id: P4, stat_definition_id: FLS, value: 2.5, team_id: T4 },
    ],
    player_stat_values: [],
    awards: [
      {
        id: D(61),
        season_id: S2,
        week: 1,
        mvp: 'ada test',
        motm1: 'Zed Stranger',
        champ: 'Lakeside Owls',
        akhlaq: null,
      },
    ],
    sponsors: [{ id: D(71), season_id: S2, type: 'title', name: 'Test Co' }],
    media_items: [],
    media_slots: [],
    game_logs: [{ game_id: G3, log: { version: 1, events: [] } }],
    content_blocks: [{ id: D(81), key: 'about_text', value: 'hi', season_id: S2 }],
    login_attempts: [{ id: D(91), ip: '203.0.113.5' }],
  };
}

const folder = (
  tables: Tables,
  only?: SourceExportInput & { form: 'folder' },
): SourceExportInput => {
  const files: Record<string, SourceFile> = {};
  for (const [name, rows] of Object.entries(tables)) files[`${name}.json`] = JSON.stringify(rows);
  return { form: 'folder', files: { ...files, ...(only?.files ?? {}) } };
};
const single = (tables: Tables): SourceExportInput => ({
  form: 'single',
  name: 'hand_over.json',
  file: JSON.stringify({ tables }),
});
const messages = (input: SourceExportInput) =>
  readSourceExport(input).problems.map((p) => `${p.level}: ${p.message}`);

describe('source export reader (step 2.78)', () => {
  it('reads a made-up export of two seasons in full, from a folder', () => {
    const result = readSourceExport(folder(madeUp()));
    const data = result.data;
    expect(data).not.toBeNull();
    expect(result.counts).toMatchObject({
      seasons: 2,
      conferences: 3,
      clubs: 2,
      teams: 4,
      people: 4,
      players: 6,
      rosters: 5,
      games: 4,
      didNotPlay: 1,
      statDefinitions: 2,
      gameStats: 4,
      seasonStats: 0,
    });
    expect(data?.seasons[1]).toEqual({
      id: S2,
      slug: 'fall2026',
      label: 'Fall 2026',
      isCurrent: true,
      currentWeek: 1,
      totalWeeks: 3,
      playoffWeeks: [],
    });
    expect(data?.conferences).toEqual([
      { seasonId: S1, name: 'North' },
      { seasonId: S1, name: 'South' },
      { seasonId: S2, name: 'North' },
    ]);
    expect(data?.teams[0]).toMatchObject({
      id: T1,
      clubId: C1,
      conference: 'North',
      captain: 'Ada Test',
    });
    expect(data?.players[2]).toMatchObject({
      name: 'Ada  Test',
      personId: `person-${P1}`,
    });
    // a scored game with no status is final; a forfeit is kept; an unplayed game is not final
    expect(data?.games.map((g) => [g.final, g.forfeitTeamId, g.score])).toEqual([
      [true, null, { home: 40, away: 31 }],
      [true, T1, { home: 20, away: 0 }],
      [true, null, { home: 55, away: 52 }],
      [false, null, null],
    ]);
    expect(data?.gameStats[0]).toEqual({
      gameId: G1,
      playerId: P1,
      statDefinitionId: PTS,
      teamId: T1,
      value: 18,
    });
    expect(data?.didNotPlay).toEqual([{ gameId: G3, playerId: P5 }]);
    // Awards are brought since step 2.282: each filled name, the plan matches it.
    expect(data?.awards).toEqual([
      { seasonId: S2, week: 1, field: 'motm1', name: 'Zed Stranger' },
      { seasonId: S2, week: 1, field: 'champ', name: 'Lakeside Owls' },
      { seasonId: S2, week: 1, field: 'mvp', name: 'ada test' },
    ]);
    // Sponsors are brought since step 2.283: each of a known season, the plan places it.
    expect(data?.sponsors).toEqual([
      { id: D(71), seasonId: S2, type: 'title', name: 'Test Co', logoUrl: null, label: null },
    ]);
    // Play-by-play logs are brought since step 2.284: read as documents, the plan reads them.
    expect(data?.playLogs).toEqual([{ gameId: G3, log: { version: 1, events: [] } }]);
    // The old site's text is read since step 2.286: every row, the plan places or lists it.
    expect(data?.siteTexts).toEqual([{ id: D(81), key: 'about_text', value: 'hi', seasonId: S2 }]);
    expect(result.waiting).toEqual([]);
    expect(result.problems.map((p) => p.level)).toEqual(['note', 'note']);
    expect(result.clean).toBe(true);
  });

  it('reads the single-file form to the same data', () => {
    const a = readSourceExport(folder(madeUp()));
    const b = readSourceExport(single(madeUp()));
    expect(b.data).toEqual(a.data);
    expect(b.waiting).toEqual(a.waiting);
  });

  it('lists a registration on no team and an award name that matches nobody', () => {
    const lines = messages(folder(madeUp()));
    expect(lines).toEqual([
      'note: Eve Nobody (season Fall 2025) is registered but is on no team. Listed, not dropped.',
      expect.stringContaining(
        'Awards, season Fall 2026, week 1, motm1: "Zed Stranger" matches no player or team',
      ),
    ]);
  });

  it('reports a missing column in plain words and reads nothing', () => {
    const tables = madeUp();
    tables['teams'] = tables['teams']!.map(({ franchise_id: _gone, ...rest }) => rest);
    const result = readSourceExport(folder(tables));
    expect(result.data).toBeNull();
    expect(result.problems[0]?.message).toBe(
      'teams.json has no "franchise_id" column, which the reader needs. Nothing was read from it. Was it exported with all its columns?',
    );
    expect(describeSourceRead(result)[0]).toBe(
      'The export could not be read. Nothing was changed anywhere.',
    );
  });

  it('reports a file not in the expected format', () => {
    const input = folder(madeUp());
    if (input.form !== 'folder') throw new Error('folder expected');
    expect(
      messages({ form: 'folder', files: { ...input.files, 'games.json': '{ not json' } })[0],
    ).toBe(
      "file: games.json is not valid JSON, so it was not read. The source database's export tool writes each table as a JSON list of rows.",
    );
    expect(
      messages({ form: 'folder', files: { ...input.files, 'games.json': '{"a":1}' } })[0],
    ).toBe(
      'file: games.json should hold a list of rows, one object for each row, and it does not.',
    );
    expect(messages({ form: 'single', name: 'hand_over.json', file: '[1]' })[0]).toContain(
      '"tables" part',
    );
    expect(messages({ form: 'single', name: 'hand_over.json', file: 'nope' })[0]).toContain(
      'not valid JSON',
    );
  });

  it('reports an empty table and a required table whose file is missing', () => {
    const tables = madeUp();
    tables['rosters'] = [];
    expect(messages(folder(tables))[0]).toBe(
      'file: rosters.json has no rows. It says which team each player is on.',
    );
    const input = folder(madeUp());
    if (input.form !== 'folder') throw new Error('folder expected');
    const { 'games.json': _games, ...rest } = input.files;
    expect(messages({ form: 'folder', files: rest })[0]).toBe(
      'file: games.json is missing. The games and their scores.',
    );
    expect(messages({ form: 'folder', files: { ...rest, 'games.csv': 'a,b' } })[0]).toContain(
      'games.csv is there instead',
    );
    const { game_stat_values: _x, ...without } = madeUp();
    expect(messages(single(without))[0]).toBe(
      'file: The "game_stat_values" table of hand_over.json is missing. The box scores, one row for each player and statistic.',
    );
  });

  it('leaves out a row that points at nothing, and says so', () => {
    const tables = madeUp();
    tables['rosters']!.push({ player_id: P6, team_id: D(999), sort_order: 3 });
    tables['game_stat_values']!.push({
      game_id: D(998),
      player_id: P1,
      stat_definition_id: PTS,
      value: 1,
      team_id: T1,
    });
    tables['game_stat_values']!.push({
      game_id: G1,
      player_id: P1,
      stat_definition_id: D(997),
      value: 1,
      team_id: T1,
    });
    const result = readSourceExport(folder(tables));
    expect(result.data?.rosters).toHaveLength(5);
    expect(result.data?.gameStats).toHaveLength(4);
    const rows = result.problems.filter((p) => p.level === 'row').map((p) => p.message);
    expect(rows).toEqual([
      expect.stringContaining(
        'rosters.json, row 6: "team_id" points at a team that is not in the export',
      ),
      expect.stringContaining(
        'game_stat_values.json, row 5: "game_id" points at a game that is not in the export',
      ),
      expect.stringContaining(
        'game_stat_values.json, row 6: "stat_definition_id" points at a statistic',
      ),
    ]);
    expect(result.clean).toBe(false);
  });

  it('leaves out a value that should be a number and is not', () => {
    const tables = madeUp();
    tables['game_stat_values']![0] = { ...tables['game_stat_values']![0]!, value: 'lots' };
    tables['games']![3] = { ...tables['games']![3]!, home_score: -3 };
    const rows = messages(folder(tables)).filter((m) => m.startsWith('row'));
    expect(rows).toEqual([
      'row: games.json, row 4: "home_score" should be a number of 0 or more but is "-3". The row was left out.',
      'row: game_stat_values.json, row 1: "value" should be a number but is "lots". The row was left out.',
    ]);
  });

  it('leaves out the second of a duplicate id', () => {
    const tables = madeUp();
    tables['teams']!.push({ ...tables['teams']![0]!, name: 'Copy' });
    const result = readSourceExport(folder(tables));
    expect(result.data?.teams).toHaveLength(4);
    expect(messages(folder(tables)).find((m) => m.startsWith('row'))).toContain(
      'appears twice (first at row 1)',
    );
  });

  it('refuses a file that is too large without reading it', () => {
    const input = folder(madeUp());
    if (input.form !== 'folder') throw new Error('folder expected');
    const big = {
      form: 'folder',
      files: { ...input.files, 'games.json': { tooLargeBytes: 80_000_000 } },
    } as const;
    const result = readSourceExport(big);
    expect(result.data).toBeNull();
    expect(result.problems[0]?.message).toBe(
      `games.json is too large (80 MB; the reader takes up to ${sourceExportLimits.maxFileBytes / 1_000_000} MB). Nothing was read from it.`,
    );
  });

  it('reads a scored game whose status says "scheduled" as final, with a note', () => {
    const tables = madeUp();
    tables['games']![2] = { ...tables['games']![2]!, status: 'scheduled' };
    const result = readSourceExport(folder(tables));
    expect(result.data?.games[2]?.final).toBe(true);
    expect(result.clean).toBe(true);
    expect(messages(folder(tables)).some((m) => m.includes('status is "scheduled"'))).toBe(true);
  });

  it('stops on a scored game exported while it was being played', () => {
    const tables = madeUp();
    tables['games']![2] = { ...tables['games']![2]!, status: 'live' };
    const result = readSourceExport(folder(tables));
    expect(result.data?.games[2]?.final).toBe(false);
    expect(result.clean).toBe(false);
    expect(messages(folder(tables))).toContain(
      'file: games.json, row 3: it has scores but its status is "live", so it was exported while being played. It is not read as final.',
    );
  });

  it('decides a forfeit whatever its scores: final, the forfeiting team loses', () => {
    const tables = madeUp();
    tables['games']![1] = { ...tables['games']![1]!, home_score: null, away_score: null };
    const result = readSourceExport(folder(tables));
    expect(result.data?.games[1]).toMatchObject({ final: true, score: null, forfeitTeamId: T1 });
    expect(result.clean).toBe(true);
    expect(messages(folder(tables)).some((m) => m.includes('a forfeit with no scores'))).toBe(true);
    // with scores it stays final and needs no note
    expect(readSourceExport(folder(madeUp())).data?.games[1]?.final).toBe(true);
  });

  it('notes a final game with no scores and no forfeit, read as not played', () => {
    const tables = madeUp();
    tables['games']![3] = { ...tables['games']![3]!, status: 'final' };
    const result = readSourceExport(folder(tables));
    expect(result.data?.games[3]?.final).toBe(false);
    expect(messages(folder(tables)).some((m) => m.includes('"final" but it has no scores'))).toBe(
      true,
    );
  });

  it('leaves out a box-score value of a team that is not in the game, or a player of another season', () => {
    const tables = madeUp();
    tables['game_stat_values']!.push({
      game_id: G1,
      player_id: P2,
      stat_definition_id: FLS,
      value: 1,
      team_id: T3,
    });
    tables['game_stat_values']!.push({
      game_id: G1,
      player_id: P3,
      stat_definition_id: FLS,
      value: 1,
      team_id: T1,
    });
    const result = readSourceExport(folder(tables));
    expect(result.data?.gameStats).toHaveLength(4);
    expect(result.clean).toBe(false);
    const stops = result.problems.filter((p) => p.level === 'file').map((p) => p.message);
    expect(stops).toEqual([
      expect.stringContaining('game_stat_values.json, row 5: the team is neither the home'),
      expect.stringContaining('game_stat_values.json, row 6: the player is from another season'),
    ]);
  });

  it('leaves out a second registration of a person, a second game in a slot, a second team name', () => {
    const tables = madeUp();
    tables['players']!.push({
      id: D(37),
      season_id: S2,
      name: 'Ada Again',
      jersey_number: 5,
      person_id: `person-${P1}`,
    });
    tables['games']!.push({ ...tables['games']![0]!, id: D(45) });
    tables['teams']!.push({ ...tables['teams']![0]!, id: D(15), name: ' lakeside   OWLS' });
    const result = readSourceExport(folder(tables));
    expect(result.data?.players).toHaveLength(6);
    expect(result.data?.games).toHaveLength(4);
    expect(result.data?.teams).toHaveLength(4);
    const rows = result.problems.filter((p) => p.level === 'row').map((p) => p.message);
    expect(rows).toEqual([
      expect.stringContaining('teams.json, row 5: another team of this season has this name'),
      expect.stringContaining('players.json, row 7: this person is registered twice in one season'),
      expect.stringContaining('games.json, row 5: another game already has this season, week'),
    ]);
  });

  it('gives each team its conference by name key, keeping the first spelling', () => {
    const tables = madeUp();
    tables['teams']![1] = { ...tables['teams']![1]!, conference: ' north ' };
    const result = readSourceExport(folder(tables));
    expect(result.data?.conferences.filter((c) => c.seasonId === S1)).toEqual([
      { seasonId: S1, name: 'North' },
    ]);
    expect(result.data?.teams.map((t) => t.conference).slice(0, 2)).toEqual(['North', 'North']);
  });

  it('keeps the logo columns of a team and reads a team without them', () => {
    const tables = madeUp();
    tables['teams']![0] = { ...tables['teams']![0]!, logo_url: 'x/logo.png', logo_scale: '1.5' };
    const teams = readSourceExport(folder(tables)).data?.teams;
    expect(teams?.[0]).toMatchObject({ logoUrl: 'x/logo.png', logoScale: 1.5 });
    expect(teams?.[1]).toMatchObject({ logoUrl: null, logoScale: null });
  });

  it('does not walk into a deeply nested value: it names its kind', () => {
    const input = folder(madeUp());
    if (input.form !== 'folder') throw new Error('folder expected');
    const deep = `${'['.repeat(100_000)}1${']'.repeat(100_000)}`;
    const teamsText = (input.files['teams.json'] as string).replace('"Lakeside Owls"', deep);
    const result = readSourceExport({
      form: 'folder',
      files: { ...input.files, 'teams.json': teamsText },
    });
    expect(result.clean).toBe(false);
    expect(result.problems.find((p) => p.level === 'row')?.message).toContain(
      '"name" should be text but is "a list"',
    );
    expect(echoValue({ a: { b: 1 } })).toBe('an object');
    // and a file nested past what the parser takes is "not valid JSON", not a crash
    const text = `${'['.repeat(2_000_000)}${']'.repeat(2_000_000)}`;
    const files = { ...(folder(madeUp()) as { files: Record<string, SourceFile> }).files };
    expect(messages({ form: 'folder', files: { ...files, 'teams.json': text } })[0]).toMatch(
      /^file: teams\.json (is not valid JSON|should hold)/,
    );
  });

  it('accepts a byte-order mark at the start of a file', () => {
    const input = folder(madeUp());
    if (input.form !== 'folder') throw new Error('folder expected');
    const withMark = { ...input.files, 'teams.json': `﻿${input.files['teams.json'] as string}` };
    expect(readSourceExport({ form: 'folder', files: withMark }).data).toEqual(
      readSourceExport(input).data,
    );
  });

  it('prints no terminal codes, and cuts a long name', () => {
    const tables = madeUp();
    tables['players']![5] = { ...tables['players']![5]!, name: `Eve\u001b[31m${'x'.repeat(300)}` };
    tables['seasons']![0] = { ...tables['seasons']![0]!, label: 'Fall\u0007 2025' };
    const lines = describeSourceRead(readSourceExport(folder(tables))).join('\n');
    // eslint-disable-next-line no-control-regex
    expect(lines).not.toMatch(/[\u0000-\u0008\u000b-\u001f\u007f]/);
    expect(lines).not.toContain('x'.repeat(60));
  });

  it('lists an optional table that cannot be read as waiting, not as a stop', () => {
    const tables = madeUp();
    tables['game_dnp'] = [1, 'x', null] as unknown as Row[];
    const result = readSourceExport(folder(tables));
    expect(result.data).not.toBeNull();
    expect(result.problems.map((p) => p.level)).toContain('waiting');
    expect(result.problems.some((p) => p.level === 'file')).toBe(false);
    expect(result.clean).toBe(false);
    expect(result.problems.find((p) => p.level === 'waiting')?.message).toBe(
      'game_dnp.json should hold one object for each row, and none of its rows is one. Nothing was read from it.',
    );
    const lines = describeSourceRead(result).join('\n');
    expect(lines).toContain('Tables that could not be read, and wait');
    expect(lines).not.toContain('Problems that stop the transfer');
  });

  it('refuses a folder whose files together are over the folder limit, reading nothing', () => {
    const files: Record<string, SourceFile> = {};
    for (const name of ['seasons', 'teams', 'players', 'rosters'])
      files[`${name}.json`] = { tooLargeBytes: 45_000_000 };
    expect(readSourceExport({ form: 'folder', files }).problems[0]?.message).not.toContain(
      'The folder holds',
    );
    files['games.json'] = { tooLargeBytes: 45_000_000 };
    const result = readSourceExport({ form: 'folder', files });
    expect(result.data).toBeNull();
    expect(result.problems).toHaveLength(1);
    expect(result.problems[0]?.message).toBe(
      `The folder holds 225 MB of tables (the reader takes up to ${sourceExportLimits.maxFolderBytes / 1_000_000} MB in all). Nothing was read.`,
    );
  });

  it('writes nothing and keeps nothing: the same input reads the same twice', () => {
    const input = folder(madeUp());
    expect(readSourceExport(input)).toEqual(readSourceExport(input));
  });
  it("reads each season's playoff weeks from playoffs_by_week (step 2.302 part b)", () => {
    const tables = madeUp();
    tables['content_blocks'] = [
      ...(tables['content_blocks'] ?? []),
      { id: D(82), key: 'playoffs_by_week', value: '{"7":true,"6":true,"5":false}', season_id: S1 },
      { id: D(83), key: 'playoffs_by_week', value: { 2: true }, season_id: S2 },
      { id: D(84), key: 'playoffs_by_week', value: '{"3":true}', season_id: D(99) },
    ];
    const result = readSourceExport(folder(tables));
    expect(result.data?.seasons.map((s) => [s.id, s.playoffWeeks])).toEqual([
      [S1, [6, 7]],
      [S2, [2]],
    ]);
    // Since step 2.286 content_blocks is brought (the old site's text), not waiting.
    expect(result.waiting).toEqual([]);
    expect(result.tables.find((t) => t.table === 'content_blocks')).toMatchObject({
      how: 'brought',
      read: tables['content_blocks'].length,
    });
    expect(messages(folder(tables))).toContain(
      'note: content_blocks.json, row 4 marks playoff weeks for no season of the export, so no week of it was marked Playoffs.',
    );
    tables['content_blocks'] = [{ key: 'playoffs_by_week', value: 'week 7', season_id: S1 }];
    const unread = readSourceExport(folder(tables));
    expect(unread.data?.seasons.map((s) => s.playoffWeeks)).toEqual([[], []]);
    expect(messages(folder(tables)).join('\n')).toContain('holds week 7; no week of its season');
  });

  it('splits content_blocks row by row: a named season award is an award, every other row site text (2.305)', () => {
    const tables = madeUp();
    tables['content_blocks'] = [
      ...(tables['content_blocks'] ?? []),
      { id: D(85), key: 'playoffs_mvp', value: ' Bo Reed ', season_id: S1 },
      { id: D(86), key: 'dpoy', value: 'Cy Moss', season_id: S2 },
      // Not an award: no name, a season the export does not hold, no season at all.
      { id: D(87), key: 'dpoy', value: '  ', season_id: S1 },
      { id: D(88), key: 'playoffs_mvp', value: 'Di Fay', season_id: D(99) },
      { id: D(89), key: 'dpoy', value: 'Ed Gray', season_id: null },
    ];
    const result = readSourceExport(folder(tables));
    const textAwards = result.data?.awards.filter((a) => a.week === null);
    expect(textAwards).toEqual([
      { seasonId: S1, week: null, field: 'playoffs_mvp', name: 'Bo Reed' },
      { seasonId: S2, week: null, field: 'dpoy', name: 'Cy Moss' },
    ]);
    // Each row is in exactly one of the two: the two awards are not site text too.
    expect(result.data?.siteTexts.map((t) => t.id)).toEqual([D(81), D(87), D(88), D(89)]);
    const count = result.tables.find((t) => t.table === 'content_blocks');
    expect(count).toMatchObject({ how: 'brought', read: 6, accounted: 6, leftOut: 0 });
  });

  it('marks no playoff week when the export has no playoffs_by_week', () => {
    const data = readSourceExport(folder(madeUp())).data;
    expect(data?.seasons.map((s) => s.playoffWeeks)).toEqual([[], []]);
  });

  describe('its own count of every table it was given (step 2.288)', () => {
    const withMedia = () => {
      const tables = madeUp();
      tables['media_items'] = [
        {
          id: D(95),
          season_id: S2,
          week: 3,
          title: 'Week 3 highlights',
          url: 'https://video.example.test/w3',
          type: 'video',
          sort_order: 0,
        },
      ];
      tables['media_slots'] = [
        { id: D(96), season_id: S2, week: 3, slot_key: 'baseline_ep1', title: null, url: null },
      ];
      return tables;
    };

    it('keeps the media rows, names and links only, and every table adds up', () => {
      for (const input of [folder(withMedia()), single(withMedia())]) {
        const result = readSourceExport(input);
        expect(result.media).toEqual([
          {
            table: 'media_items',
            seasonId: S2,
            week: 3,
            kind: 'video',
            title: 'Week 3 highlights',
            url: 'https://video.example.test/w3',
          },
          {
            table: 'media_slots',
            seasonId: S2,
            week: 3,
            kind: 'baseline_ep1',
            title: null,
            url: null,
          },
        ]);
        const notAddingUp = result.tables.filter((t) => !tableAddsUp(t)).map((t) => t.table);
        expect(notAddingUp).toEqual([]);
        expect(result.tables.find((t) => t.table === 'login_attempts')).toEqual({
          table: 'login_attempts',
          how: 'sign-in',
          read: 1,
          accounted: 1,
          leftOut: 0,
        });
        expect(result.tables.find((t) => t.table === 'media_items')?.how).toBe('kept');
        expect(result.tables.find((t) => t.table === 'game_stat_values')).toMatchObject({
          how: 'brought',
          read: 4,
          accounted: 4,
        });
        // The sign-in record's own cells are nowhere in what the reader gives.
        expect(JSON.stringify(result)).not.toContain('203.0.113.5');
      }
    });

    it('counts a row it left out as named, so the table still adds up', () => {
      const tables = madeUp();
      tables['teams']!.push({ ...tables['teams']![0]!, name: 'Copy' });
      const teams = readSourceExport(folder(tables)).tables.find((t) => t.table === 'teams');
      expect(teams).toEqual({ table: 'teams', how: 'brought', read: 5, accounted: 4, leftOut: 1 });
      expect(tableAddsUp(teams!)).toBe(true);
    });

    it('names a table it does not know, which never adds up, and reads none of it', () => {
      const tables: Tables = { ...madeUp(), old_polls: [{ id: D(97), question: 'Best team?' }] };
      for (const input of [folder(tables), single(tables)]) {
        const result = readSourceExport(input);
        const polls = result.tables.find((t) => t.table === 'old_polls');
        expect(polls).toEqual({
          table: 'old_polls',
          how: 'unknown',
          read: 1,
          accounted: 0,
          leftOut: 0,
        });
        expect(tableAddsUp(polls!)).toBe(false);
        expect(JSON.stringify(result.data)).not.toContain('Best team?');
      }
    });

    it('takes a table whose name says passwords or tokens as a sign-in record', () => {
      const tables: Tables = { ...madeUp(), admin_tokens: [{ id: D(98) }, { id: D(99) }] };
      const tokens = readSourceExport(folder(tables)).tables.find(
        (t) => t.table === 'admin_tokens',
      );
      expect(tokens).toMatchObject({ how: 'sign-in', read: 2, accounted: 2 });
    });

    it('reads whole words of a name: practice_sessions is not a sign-in record (fix round 1, L1)', () => {
      const tables: Tables = { ...madeUp(), practice_sessions: [{ id: D(97) }] };
      const read = readSourceExport(folder(tables)).tables.find(
        (t) => t.table === 'practice_sessions',
      );
      expect(read?.how).not.toBe('sign-in');
    });

    it("keeps a media link without its query, where a signed link's token is (fix round 1, L3)", () => {
      const tables = withMedia();
      tables['media_items']![0]!['url'] = 'https://store.example.test/w3.mp4?token=made-up#t=1';
      const [first] = readSourceExport(folder(tables)).media;
      expect(first?.url).toBe('https://store.example.test/w3.mp4');
    });

    it('counts a person or a club nothing uses as not brought: no "nothing else" (review M3 of lane 2.286)', () => {
      const whole = readSourceExport(folder(madeUp()));
      for (const t of ['people', 'franchises']) {
        expect(tableAddsUp(whole.tables.find((c) => c.table === t)!), t).toBe(true);
      }
      for (const [table, extra] of [
        ['people', { id: 'person-nobody' }],
        ['franchises', { id: D(96) }],
      ] as const) {
        const tables = madeUp();
        tables[table]!.push(extra);
        const result = readSourceExport(folder(tables));
        const counted = result.tables.find((t) => t.table === table)!;
        expect(counted, table).toMatchObject({ read: tables[table]!.length, leftOut: 0 });
        expect(counted.accounted, table).toBe(tables[table]!.length - 1);
        expect(tableAddsUp(counted), table).toBe(false);
        const plan = planSourceTransfer(result.data!, { timeZone: 'UTC', statisticsShown: [] });
        const words = describeLeftBehind(
          plan,
          { media: [], tables: result.tables, seasons: [] },
          true,
        );
        expect(words, table).not.toContain('Nothing else was left behind.');
        expect(words.at(-1), table).toContain(`${table} (`);
      }
    });

    it('names an award row of a season the export does not hold: it does not add up', () => {
      const tables = madeUp();
      tables['awards']!.push({ id: D(62), season_id: D(9), week: 2, mvp: 'Someone' });
      const awards = readSourceExport(folder(tables)).tables.find((t) => t.table === 'awards');
      expect(tableAddsUp(awards!)).toBe(false);
    });
  });
});
