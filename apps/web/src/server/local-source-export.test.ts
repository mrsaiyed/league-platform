// Step 2.260: LOCAL_SOURCE_EXPORT. A made-up export file (two seasons in the source's
// shapes, the core reader test's made-up league cut down; every name invented, T-201) is
// brought at start into a draft league of the made-up database by the source transfer
// itself, and the web app's own reads show its seasons, standings and a box score.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { publicViewer, readGamePage } from '@srleagues/core';
import type { SignInService } from '@srleagues/providers';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { loadConfig } from './config-schema.ts';
import { exportPathFrom, readLocalSourceExport } from './local-source-export.ts';
import { publicPlayerKey } from './player-key.ts';
import { startWebApp } from './startup.ts';

const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [S1, S2] = [D(1), D(2)];
const [T1, T2, T3, T4] = [D(11), D(12), D(13), D(14)];
const [P1, P2, P3, P4] = [D(31), D(32), D(33), D(34)];
const [G1, G2, G3] = [D(41), D(42), D(43)];
const PTS = D(51);
const game = (
  id: string,
  season: string,
  week: number,
  home: string,
  away: string,
  day: string,
) => ({
  id,
  season_id: season,
  week,
  game_index: 1,
  home_team_id: home,
  away_team_id: away,
  scheduled_at: `${day}T18:00:00+00:00`,
  forfeit_team_id: null,
  status: 'final',
  clock_running: false,
});
/** The made-up export, as the source's single file holds it: `{ tables: {...} }`. */
const madeUpExport = {
  tables: {
    seasons: [
      { id: S1, slug: 'fall2025', label: 'Fall 2025', is_current: false, created_at: 'x' },
      { id: S2, slug: 'fall2026', label: 'Fall 2026', is_current: true, created_at: 'x' },
    ],
    people: [P1, P2, P3, P4].map((id) => ({ id: `person-${id}` })),
    franchises: [{ id: D(21) }, { id: D(22) }],
    teams: [
      {
        id: T1,
        franchise_id: D(21),
        captain: null,
        season_id: S1,
        name: 'Lakeside Owls',
        conference: 'North',
        sort_order: 1,
      },
      {
        id: T2,
        franchise_id: D(22),
        captain: null,
        season_id: S1,
        name: 'Hilltop Foxes',
        conference: 'North',
        sort_order: 2,
      },
      {
        id: T3,
        franchise_id: D(21),
        captain: null,
        season_id: S2,
        name: 'Lakeside Owls',
        conference: 'North',
        sort_order: 1,
      },
      {
        id: T4,
        franchise_id: D(22),
        captain: null,
        season_id: S2,
        name: 'Hilltop Foxes',
        conference: 'North',
        sort_order: 2,
      },
    ],
    players: [
      { id: P1, season_id: S1, name: 'Ada Test', jersey_number: 4, person_id: `person-${P1}` },
      { id: P2, season_id: S1, name: 'Bo Sample', jersey_number: 7, person_id: `person-${P2}` },
      { id: P3, season_id: S2, name: 'Cy Invented', jersey_number: 9, person_id: `person-${P3}` },
      { id: P4, season_id: S2, name: 'Di Madeup', jersey_number: 2, person_id: `person-${P4}` },
    ],
    rosters: [
      { player_id: P1, team_id: T1, sort_order: 1 },
      { player_id: P2, team_id: T2, sort_order: 1 },
      { player_id: P3, team_id: T3, sort_order: 1 },
      { player_id: P4, team_id: T4, sort_order: 1 },
    ],
    games: [
      { ...game(G1, S1, 1, T1, T2, '2025-10-04'), home_score: 40, away_score: 31 },
      { ...game(G2, S1, 2, T2, T1, '2025-10-11'), home_score: 28, away_score: 33 },
      { ...game(G3, S2, 1, T3, T4, '2026-10-03'), home_score: 55, away_score: 52 },
    ],
    stat_definitions: [
      { id: PTS, name: 'Points', slug: 'points', unit: null, sort_order: 1, scope: 'player' },
    ],
    game_stat_values: [
      { game_id: G1, player_id: P1, stat_definition_id: PTS, value: 18, team_id: T1 },
      { game_id: G1, player_id: P2, stat_definition_id: PTS, value: 12, team_id: T2 },
      { game_id: G3, player_id: P3, stat_definition_id: PTS, value: 30, team_id: T3 },
    ],
  },
};

const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'made-up-source-export-'));
const exportFile = path.join(folder, 'made-up-export.json');
fs.writeFileSync(exportFile, JSON.stringify(madeUpExport));
afterAll(() => fs.rmSync(folder, { recursive: true, force: true }));

describe('LOCAL_SOURCE_EXPORT (step 2.260)', () => {
  it('takes a Windows path on Windows, quoted or not, and refuses one elsewhere plainly', () => {
    expect(exportPathFrom('C:\\Users\\Made Up\\export.json', 'win32')).toEqual({
      ok: true,
      path: 'C:\\Users\\Made Up\\export.json',
    });
    expect(exportPathFrom('"C:\\Users\\Made Up\\export.json"', 'win32')).toEqual({
      ok: true,
      path: 'C:\\Users\\Made Up\\export.json',
    });
    // The hand-over's file, loose in Windows' Temp folder as an opened zip leaves it (2.301).
    const temp = 'C:\\Users\\Made Up\\AppData\\Local\\Temp\\Temp1_hand-over.zip\\league_data.json';
    expect(exportPathFrom(`"${temp}"`, 'win32')).toEqual({ ok: true, path: temp });
    expect(exportPathFrom('/home/made-up/export.json', 'linux')).toEqual({
      ok: true,
      path: '/home/made-up/export.json',
    });
    expect(exportPathFrom('C:\\Users\\Made Up\\export.json', 'linux')).toEqual({
      ok: false,
      sentence:
        'LOCAL_SOURCE_EXPORT is a Windows path, but this app runs on linux: give the path as this computer writes it, for example /home/you/export.json.',
    });
  });

  it('refuses a path with a stray quote mark, and says so', () => {
    const sentence = (value: string) =>
      `LOCAL_SOURCE_EXPORT has a quote mark at one end but not the other (${value}): write the path with a quote mark at both ends, or none, then start the app again.`;
    for (const value of [
      '"C:\\Users\\A B\\x.json',
      'C:\\Users\\A B\\x.json"',
      "'C:\\Users\\A B\\x.json",
      '""C:\\Users\\A B\\x.json"',
    ]) {
      expect(exportPathFrom(value, 'win32')).toEqual({ ok: false, sentence: sentence(value) });
    }
    expect(exportPathFrom('/home/made-up/x.json"', 'linux')).toEqual({
      ok: false,
      sentence: sentence('/home/made-up/x.json"'),
    });
    // A balanced pair in single quotes, as the page writes it, is still taken.
    expect(exportPathFrom("'C:\\Users\\A B\\x.json'", 'win32')).toEqual({
      ok: true,
      path: 'C:\\Users\\A B\\x.json',
    });
  });

  it('says plainly when nothing is at the path, or the file is not an export', () => {
    const nowhere = path.join(folder, 'nowhere.json');
    expect(readLocalSourceExport(nowhere)).toEqual({
      ok: false,
      sentence: `LOCAL_SOURCE_EXPORT names ${nowhere}, and there is nothing there: check the path, then start the app again.`,
    });
    const notJson = path.join(folder, 'not-an-export.json');
    fs.writeFileSync(notJson, 'nope');
    const read = readLocalSourceExport(notJson);
    expect(read.ok).toBe(false);
    expect(read.ok ? '' : read.sentence).toMatch(/could not be read, so nothing was brought in/);
  });

  it('makes a draft league at start and the transfer fills it: seasons, standings, a box score', async () => {
    const config = loadConfig({
      PUBLIC_BASE_URL: 'http://localhost:3000',
      EMAIL_FROM: 'hello@example.test',
      APP_ENV: 'test',
      LOCAL_DATA: 'made-up-database',
      LOCAL_SOURCE_EXPORT: exportFile,
    });
    const said: string[] = [];
    const ports = await startWebApp(config, {
      database: () => import('@srleagues/database'),
      realSignIn: vi.fn(() => ({}) as unknown as SignInService),
      log: () => {},
      say: (line) => said.push(line),
      writeTextFile: (file, text) => fs.writeFileSync(file, text, 'utf8'),
    });
    expect(said[0]).toBe(
      `Bringing the export at ${exportFile} into a draft league, through the same transfer as npm run transfer:source. This takes some seconds.`,
    );
    // The transfer's own report, as the script prints it: every game placed.
    expect(said).toContain(
      'Made: 2 seasons, 2 divisions, 4 teams, 4 people, 4 roster places, 3 games, 3 results, 0 awards, 0 sponsors and the play-by-play of 0 games.',
    );
    expect(said.at(-1)).toBe(
      'Transferred league ready (a draft only its owner sees): Practice Transfer at http://localhost:3000/practice-transfer. Sign in as its owner at http://localhost:3000/signin/made-up-people.',
    );
    // Step 2.301: the report is written beside the export, named in the window, and said
    // again, whole, once the rest of the start is done.
    const reportFile = path.join(folder, 'transfer-report.txt');
    const report = fs.readFileSync(reportFile, 'utf8').trimEnd().split('\n');
    expect(report[0]).toBe(
      'The transfer ran. The league is still unpublished: nothing was published.',
    );
    expect(report.at(-1)).toBe(said.at(-1));
    expect(said).toContain(`The transfer's report is also in ${reportFile}.`);
    const again = said.indexOf(
      `The site is ready. The transfer's report again (also in ${reportFile}):`,
    );
    expect(again).toBeGreaterThan(said.indexOf(`The transfer's report is also in ${reportFile}.`));
    expect(said.slice(again + 1)).toEqual(report);
    expect(said.slice(1, 1 + report.length)).toEqual(report);

    const league = await ports.findLeague('practice-transfer');
    if (league === undefined) throw new Error('the transferred league was not made');
    // Its owner and its editor (2.299 part 3) are made-up people to sign in as.
    const listed = (await ports.localTools?.madeUpPeople()) ?? [];
    expect(
      listed
        .filter((p) => p.places.some((place) => place.slug === 'practice-transfer'))
        .map((p) => [p.email, p.places.flatMap((place) => place.memberships)]),
    ).toEqual([
      ['owner@practice-transfer.example.test', ['owner']],
      ['editor@practice-transfer.example.test', ['editor']],
    ]);

    // Seasons: both of the export's.
    const seasons = await ports.publicStats.seasonsOf(league.leagueId);
    expect(seasons.map((s) => s.slug)).toEqual(expect.arrayContaining(['fall2025', 'fall2026']));
    const fall2025 = seasons.find((s) => s.slug === 'fall2025');
    if (fall2025 === undefined) throw new Error('no Fall 2025');

    // Standings: Lakeside won both games of Fall 2025.
    const standings = await ports.publicStats.standingsOf(league.leagueId, fall2025.id);
    if (!standings.ok) throw new Error('no standings');
    expect(JSON.stringify(standings.value)).toMatch(/Lakeside Owls/);
    const rows = standings.value.tables.flatMap((table) => table.lines);
    expect(rows.map((row) => [row.team.name, row.wins, row.losses])).toEqual([
      ['Lakeside Owls', 2, 0],
      ['Hilltop Foxes', 0, 2],
    ]);

    // A box score: the first game's, Ada Test's 18 points.
    const schedule = await ports.publicSchedule.scheduleOf(
      league.leagueId,
      fall2025.id,
      '2026-11-30',
    );
    const firstGame = [
      ...(schedule?.rounds.flatMap((round) => round.games) ?? []),
      ...(schedule?.unplacedGames ?? []),
    ][0];
    if (firstGame === undefined) throw new Error('no game in the schedule');
    const page = await ports.tracker.gameReadsOf(league.leagueId, ({ store, audience, policy }) =>
      readGamePage(
        store,
        { gameId: firstGame.id },
        { leagueId: league.leagueId, viewer: publicViewer(league.leagueId), audience, policy },
        publicPlayerKey,
      ),
    );
    if (!page.ok) throw new Error('no game page');
    expect(JSON.stringify(page.value.boxScores)).toMatch(/Ada Test/);
    expect(JSON.stringify(page.value.boxScores)).toMatch(/18/);
  }, 120_000);

  it("names its report file beside the hand-over's single file, or inside a folder (step 2.301)", () => {
    const handOver = fs.mkdtempSync(path.join(folder, 'Temp-'));
    const dataFile = path.join(handOver, 'league_data.json');
    fs.writeFileSync(dataFile, JSON.stringify(madeUpExport));
    const read = readLocalSourceExport(dataFile);
    expect(read.ok ? read.reportFile : read.sentence).toBe(
      path.join(handOver, 'transfer-report.txt'),
    );
    // A folder of one file per table keeps its report inside itself.
    const tables = fs.mkdtempSync(path.join(folder, 'tables-'));
    for (const [table, rows] of Object.entries(madeUpExport.tables)) {
      fs.writeFileSync(path.join(tables, `${table}.json`), JSON.stringify(rows));
    }
    const inFolder = readLocalSourceExport(tables);
    expect(inFolder.ok ? inFolder.reportFile : inFolder.sentence).toBe(
      path.join(tables, 'transfer-report.txt'),
    );
  });

  it('starts all the same when the report cannot be written, and says so (step 2.301)', async () => {
    const config = loadConfig({
      PUBLIC_BASE_URL: 'http://localhost:3000',
      EMAIL_FROM: 'hello@example.test',
      APP_ENV: 'test',
      LOCAL_DATA: 'made-up-database',
      LOCAL_SOURCE_EXPORT: exportFile,
    });
    const said: string[] = [];
    await startWebApp(config, {
      database: () => import('@srleagues/database'),
      realSignIn: vi.fn(() => ({}) as unknown as SignInService),
      log: () => {},
      say: (line) => said.push(line),
      writeTextFile: () => {
        throw new Error('the folder is read-only');
      },
    });
    const reportFile = path.join(folder, 'transfer-report.txt');
    expect(said).toContain(
      `The transfer's report could not be written to ${reportFile} (the folder is read-only); it is only in this window.`,
    );
    expect(said).toContain("The site is ready. The transfer's report again:");
    expect(said.at(-1)).toMatch(/^Transferred league ready/);
  }, 120_000);
});
