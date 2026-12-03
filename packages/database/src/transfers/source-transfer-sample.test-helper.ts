// A copy of packages/core's source-transfer sample (a package is reached only through its
// index, T-22). A made-up export of two seasons in the source's shapes (T-201), as readSourceExport gives
// it: for the source transfer's tests (step 2.79). Every name is invented.
import type { SourceData } from '@srleagues/core';

const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
export const ids = {
  sponsorTitle: D(171),
  sponsorNorth: D(172),
  sponsorGold: D(173),
  s1: D(1),
  s2: D(2),
  teamA: D(11),
  teamB: D(12),
  teamA2: D(13),
  teamB2: D(14),
  ada: D(31),
  bo: D(32),
  cy: D(33),
  zed: D(34),
  otherAda: D(35),
  dee: D(36),
  g1: D(41),
  g2: D(42),
  g3: D(43),
  g4: D(44),
};
const stat = {
  pts: D(51),
  s3: D(52),
  s2: D(53),
  s1: D(54),
  fouls: D(55),
  min: D(56),
  dunks: D(57),
};
const reg = (
  id: number,
  seasonId: string,
  personId: string,
  name: string,
  jersey: number | null,
) => ({
  id: D(id),
  seasonId,
  personId,
  name,
  jerseyNumber: jersey,
});
const line = (gameId: string, playerId: number, teamId: string, values: [string, number][]) =>
  values.map(([statDefinitionId, value]) => ({
    gameId,
    playerId: D(playerId),
    statDefinitionId,
    teamId,
    value,
  }));

export function sampleExport(): SourceData {
  const { s1, s2, teamA, teamB, teamA2, teamB2, g1, g2, g3, g4 } = ids;
  const team = (
    id: string,
    seasonId: string,
    clubId: number,
    name: string,
    conference: string,
    captain: string | null,
    sortOrder: number,
  ) => ({
    id,
    seasonId,
    clubId: D(clubId),
    name,
    conference,
    captain,
    sortOrder,
    logoUrl: null,
    logoScale: null,
  });
  return {
    seasons: [
      {
        id: s1,
        slug: 'fall2025',
        label: 'Fall 2025',
        isCurrent: false,
        currentWeek: 2,
        totalWeeks: 2,
        playoffWeeks: [],
      },
      {
        id: s2,
        slug: 'spring2026',
        label: 'Spring 2026',
        isCurrent: true,
        currentWeek: 1,
        totalWeeks: 2,
        playoffWeeks: [],
      },
    ],
    conferences: [
      { seasonId: s1, name: 'North' },
      { seasonId: s1, name: 'South' },
      { seasonId: s2, name: 'North' },
      { seasonId: s2, name: 'South' },
    ],
    clubs: [{ id: D(21) }, { id: D(22) }],
    teams: [
      team(teamA, s1, 21, 'Made-up Comets', 'North', 'ada lane', 1),
      team(teamB, s1, 22, 'Made-up Rockets', 'South', 'Nobody Here', 2),
      team(teamA2, s2, 21, 'Made-up Comets Two', 'North', null, 1),
      team(teamB2, s2, 22, 'Made-up Rockets', 'South', null, 2),
    ],
    people: [ids.ada, ids.bo, ids.cy, ids.zed, ids.otherAda, ids.dee].map((id) => ({ id })),
    players: [
      reg(61, s1, ids.ada, 'Ada Lane', 4),
      reg(62, s1, ids.bo, 'Bo Reed', 7),
      reg(63, s1, ids.cy, 'Cy Moss', 150),
      reg(64, s1, ids.dee, 'Dee Fox', 9),
      reg(65, s2, ids.ada, 'Ada  Lane', 4),
      reg(66, s2, ids.bo, 'Bo Reed', 7),
      reg(67, s2, ids.zed, 'Zed', 1),
      reg(68, s2, ids.otherAda, 'Ada Lane', 12),
    ],
    rosters: [
      { playerId: D(61), teamId: teamA, sortOrder: 1 },
      { playerId: D(63), teamId: teamA, sortOrder: 2 },
      { playerId: D(62), teamId: teamB, sortOrder: 1 },
      { playerId: D(65), teamId: teamA2, sortOrder: 1 },
      { playerId: D(67), teamId: teamA2, sortOrder: 2 },
      { playerId: D(66), teamId: teamB2, sortOrder: 1 },
      { playerId: D(68), teamId: teamB2, sortOrder: 2 },
    ],
    games: [
      {
        id: g1,
        seasonId: s1,
        week: 1,
        gameIndex: 1,
        homeTeamId: teamA,
        awayTeamId: teamB,
        score: { home: 10, away: 8 },
        final: true,
        status: 'final',
        scheduledAt: '2025-10-04T23:00:00Z',
        forfeitTeamId: null,
      },
      {
        id: g2,
        seasonId: s1,
        week: 2,
        gameIndex: 1,
        homeTeamId: teamB,
        awayTeamId: teamA,
        score: { home: 0, away: 0 },
        final: true,
        status: 'final',
        scheduledAt: '2025-10-11T23:00:00Z',
        forfeitTeamId: teamB,
      },
      {
        id: g3,
        seasonId: s2,
        week: 1,
        gameIndex: 1,
        homeTeamId: teamA2,
        awayTeamId: teamB2,
        score: { home: 18, away: 12 },
        final: true,
        status: null,
        scheduledAt: '2026-03-07T23:30:00Z',
        forfeitTeamId: null,
      },
      {
        id: g4,
        seasonId: s2,
        week: 1,
        gameIndex: 2,
        homeTeamId: teamB2,
        awayTeamId: teamA2,
        score: null,
        final: false,
        status: null,
        scheduledAt: null,
        forfeitTeamId: null,
      },
    ],
    didNotPlay: [{ gameId: g1, playerId: D(63) }],
    statDefinitions: [
      { id: stat.pts, name: 'Points', slug: 'points', unit: null, sortOrder: 0, scope: 'game' },
      { id: stat.s3, name: '3s Made', slug: '3s_made', unit: null, sortOrder: 1, scope: 'game' },
      { id: stat.s2, name: '2s Made', slug: '2s_made', unit: null, sortOrder: 2, scope: 'game' },
      { id: stat.s1, name: '1s Made', slug: '1s_made', unit: null, sortOrder: 3, scope: 'game' },
      { id: stat.fouls, name: 'Fouls', slug: 'fouls', unit: null, sortOrder: 4, scope: 'game' },
      { id: stat.min, name: 'Minutes', slug: 'minutes', unit: 'min', sortOrder: 5, scope: 'game' },
      { id: stat.dunks, name: 'Dunks', slug: 'dunks', unit: null, sortOrder: 6, scope: 'game' },
    ],
    gameStats: [
      ...line(g1, 61, teamA, [
        [stat.pts, 6],
        [stat.s3, 1],
        [stat.s2, 1],
        [stat.s1, 1],
        [stat.fouls, 2],
        [stat.min, 20],
        [stat.dunks, 1],
      ]),
      ...line(g1, 62, teamB, [
        [stat.pts, 8],
        [stat.s2, 4],
        [stat.min, 25],
      ]),
      ...line(g3, 65, teamA2, [
        [stat.pts, 10],
        [stat.s2, 5],
      ]),
      ...line(g3, 67, teamA2, [[stat.pts, 8]]),
      ...line(g3, 66, teamB2, [
        [stat.pts, 12],
        [stat.s3, 4],
      ]),
      ...line(g3, 68, teamB2, [
        [stat.pts, 0],
        [stat.fouls, 1],
      ]),
    ],
    seasonStats: [],
    // Two weeks of awards (step 2.282): a player, a team, and a name nobody has (kept); the
    // champion, MVP and scoring leader typed in a week are the season's own (2.305).
    awards: [
      { seasonId: s1, week: 1, field: 'mvp', name: 'ada lane' },
      { seasonId: s1, week: 1, field: 'motm1', name: 'Bo Reed' },
      { seasonId: s1, week: 1, field: 'champ', name: 'Made-up Comets' },
      { seasonId: s1, week: 2, field: 'akhlaq', name: 'Cy Moss' },
      { seasonId: s1, week: 2, field: 'scoring', name: 'Old Name Nobody' },
      // The site text's two season awards (step 2.305): on no week.
      { seasonId: s1, week: null, field: 'playoffs_mvp', name: 'Bo Reed' },
      { seasonId: s1, week: null, field: 'dpoy', name: 'cy moss' },
    ],
    // Three sponsors of the current season (step 2.283): the title one with an old logo
    // address, a conference's (on its division) and one with its own label.
    playLogs: [],
    siteTexts: [],
    sponsors: [
      {
        id: D(171),
        seasonId: s2,
        type: 'title',
        name: 'Made-up Bank',
        logoUrl: 'https://example.invalid/logo.png',
        label: 'Title Sponsor',
      },
      {
        id: D(172),
        seasonId: s2,
        type: 'conference_north',
        name: 'Made-up Bakery',
        logoUrl: null,
        label: null,
      },
      {
        id: D(173),
        seasonId: s2,
        type: 'gold',
        name: 'Made-up Garage',
        logoUrl: null,
        label: 'Gold',
      },
    ],
  };
}

/** What the sample's results come to: wins and losses by source team, points by person and season. */
export const sampleTotals = {
  records: { [ids.teamA]: [2, 0], [ids.teamB]: [0, 2], [ids.teamA2]: [1, 0], [ids.teamB2]: [0, 1] },
  points: [
    { season: ids.s1, person: ids.ada, points: 6, games: 1 },
    { season: ids.s1, person: ids.bo, points: 8, games: 1 },
    { season: ids.s2, person: ids.ada, points: 10, games: 1 },
    { season: ids.s2, person: ids.bo, points: 12, games: 1 },
    { season: ids.s2, person: ids.otherAda, points: 0, games: 1 },
  ],
} as const;

/**
 * The sample with the shapes a real export showed (step 2.259), each invented: (1) a played,
 * scored game of the earlier season's last week with no day, nor any game of its week with
 * one; (2) a game played and scored, then ruled a forfeit, with its lines kept by the old
 * site; (3) a person registered in that season on no team, with lines for a team in it.
 */
export const gapIds = { g5: D(45), g6: D(46), g7: D(47), gus: D(37), gusReg: D(69) };
export function sampleExportWithGaps(): SourceData {
  const data = sampleExport();
  const { s1, teamA, teamB } = ids;
  const { g5, g6, g7, gus } = gapIds;
  return {
    ...data,
    people: [...data.people, { id: gus }],
    players: [...data.players, reg(69, s1, gus, 'Gus Vale', 22)],
    games: [
      ...data.games,
      {
        id: g5,
        seasonId: s1,
        week: 3,
        gameIndex: 1,
        homeTeamId: teamA,
        awayTeamId: teamB,
        score: { home: 14, away: 12 },
        final: true,
        status: 'final',
        scheduledAt: null,
        forfeitTeamId: null,
      },
      {
        id: g6,
        seasonId: s1,
        week: 1,
        gameIndex: 2,
        homeTeamId: teamA,
        awayTeamId: teamB,
        score: { home: 50, away: 48 },
        final: true,
        status: 'final',
        scheduledAt: '2025-10-05T01:00:00Z',
        forfeitTeamId: teamA,
      },
      {
        // A final forfeit in a week with no day: placed by the same day rule (M3).
        id: g7,
        seasonId: s1,
        week: 3,
        gameIndex: 2,
        homeTeamId: teamA,
        awayTeamId: teamB,
        score: null,
        final: true,
        status: 'final',
        scheduledAt: null,
        forfeitTeamId: teamB,
      },
    ],
    gameStats: [
      ...data.gameStats,
      ...line(g5, 61, teamA, [[stat.pts, 10]]),
      ...line(g5, 69, teamA, [
        [stat.pts, 4],
        [stat.s2, 2],
      ]),
      ...line(g5, 62, teamB, [[stat.pts, 12]]),
      ...line(g6, 61, teamA, [[stat.pts, 30]]),
      ...line(g6, 62, teamB, [[stat.pts, 28]]),
    ],
  };
}

/**
 * The sample with a playoff week (step 2.302 part b): the first season's week 3 is marked
 * playoffs, as the old site's `playoffs_by_week` does, and holds one played, scored game
 * with lines, so its numbers count under "Playoffs" and "All" and not in the standings.
 */
export const playoffIds = { g9: D(91) };
export function sampleExportWithPlayoffs(): SourceData {
  const data = sampleExport();
  const { s1, teamA, teamB } = ids;
  const { g9 } = playoffIds;
  return {
    ...data,
    seasons: data.seasons.map((s) => (s.id === s1 ? { ...s, playoffWeeks: [3] } : s)),
    games: [
      ...data.games,
      {
        id: g9,
        seasonId: s1,
        week: 3,
        gameIndex: 1,
        homeTeamId: teamA,
        awayTeamId: teamB,
        score: { home: 15, away: 11 },
        final: true,
        status: 'final',
        scheduledAt: '2025-10-18T23:00:00Z',
        forfeitTeamId: null,
      },
    ],
    gameStats: [
      ...data.gameStats,
      ...line(g9, 61, teamA, [
        [stat.pts, 9],
        [stat.s3, 1],
        [stat.s2, 3],
        [stat.min, 18],
      ]),
      ...line(g9, 62, teamB, [
        [stat.pts, 11],
        [stat.s2, 4],
        [stat.s1, 3],
        [stat.fouls, 1],
        [stat.min, 22],
      ]),
    ],
  };
}

/**
 * The sample with the old site's bracket (step 2.304 part b): the first season gains two
 * teams, its week 6 is marked playoffs with one game (a play-in, which stays a week) and
 * its week 7, the last marked, holds games 1 and 2 (the semifinals: Comets beat Meteors,
 * Planets beat Rockets) and game 3 (the final: Planets beat Comets).
 */
export const bracketIds = {
  teamC: D(15),
  teamD: D(16),
  playIn: D(95),
  semi1: D(96),
  semi2: D(97),
  final: D(98),
};
export function sampleExportWithBracket(): SourceData {
  const data = sampleExport();
  const { s1, teamA, teamB } = ids;
  const { teamC, teamD, playIn, semi1, semi2, final } = bracketIds;
  const newTeam = (id: string, club: number, name: string, sortOrder: number) => ({
    id,
    seasonId: s1,
    clubId: D(club),
    name,
    conference: 'North',
    captain: null,
    sortOrder,
    logoUrl: null,
    logoScale: null,
  });
  const game = (
    id: string,
    week: number,
    gameIndex: number,
    home: string,
    away: string,
    score: { home: number; away: number },
    day: string,
  ) => ({
    id,
    seasonId: s1,
    week,
    gameIndex,
    homeTeamId: home,
    awayTeamId: away,
    score,
    final: true,
    status: 'final',
    scheduledAt: `${day}T23:00:00Z`,
    forfeitTeamId: null,
  });
  return {
    ...data,
    seasons: data.seasons.map((s) => (s.id === s1 ? { ...s, playoffWeeks: [6, 7] } : s)),
    clubs: [...data.clubs, { id: D(23) }, { id: D(24) }],
    teams: [
      ...data.teams,
      newTeam(teamC, 23, 'Made-up Planets', 3),
      newTeam(teamD, 24, 'Made-up Meteors', 4),
    ],
    games: [
      ...data.games,
      game(playIn, 6, 1, teamC, teamD, { home: 20, away: 18 }, '2025-11-08'),
      game(semi1, 7, 1, teamA, teamD, { home: 30, away: 21 }, '2025-11-15'),
      game(semi2, 7, 2, teamB, teamC, { home: 19, away: 25 }, '2025-11-15'),
      game(final, 7, 3, teamA, teamC, { home: 22, away: 27 }, '2025-11-15'),
    ],
  };
}
