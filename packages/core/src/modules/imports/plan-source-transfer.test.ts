// Step 2.79: the source transfer's plan, on a made-up export (T-201). Pure: plain data in,
// the steps and everything it could not place out.
import { describe, expect, it } from 'vitest';
import { planSourceTransfer, shortNameOf, splitName } from './plan-source-transfer.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { describeSourceTransfer, notPlacedInWords } from './source-transfer-words.ts';

const options = { timeZone: 'America/Chicago', statisticsShown: ['points', 'fg3', 'fg1', 'fouls'] };
const plan = planSourceTransfer(sampleExport(), options);

describe('planSourceTransfer', () => {
  it('makes each season, its conferences as divisions, and its teams in their club lineage', () => {
    expect(plan.seasons.map((s) => [s.slug, s.current])).toEqual([
      ['fall2025', false],
      ['spring2026', true],
    ]);
    expect(plan.divisions).toHaveLength(4);
    const a2 = plan.teams.find((t) => t.sourceId === ids.teamA2);
    expect(a2).toMatchObject({
      sameTeamAs: ids.teamA,
      division: 'North',
      shortName: 'made-up-comets-two',
    });
    expect(plan.teams.find((t) => t.sourceId === ids.teamA)?.sameTeamAs).toBeNull();
  });

  it('links people by the source person id, never by name, and lists both for the founder', () => {
    expect(plan.people.map((p) => p.sourceId).sort()).toEqual(
      [ids.ada, ids.bo, ids.cy, ids.otherAda].sort(),
    );
    expect(plan.acrossSeasons.map((a) => a.personSourceId).sort()).toEqual(
      [ids.ada, ids.bo].sort(),
    );
    expect(plan.sameName).toEqual([
      { name: 'Ada Lane', personSourceIds: [ids.ada, ids.otherAda].sort() },
    ]);
  });

  it('makes a captain only of a matching player of the team', () => {
    const ada = plan.rosters.find(
      (r) => r.teamSourceId === ids.teamA && r.personSourceId === ids.ada,
    );
    expect(ada?.role).toBe('captain');
    expect(plan.rosters.filter((r) => r.role === 'captain')).toHaveLength(1);
  });

  it('records scored games as box scores with minutes and did-not-play, forfeits as forfeits', () => {
    const g1 = plan.games.find((g) => g.sourceId === ids.g1);
    expect(g1).toMatchObject({ date: '2025-10-04', time: '18:00' });
    if (g1?.result.kind !== 'box-score') throw new Error('g1 is a box score');
    const adaLine = g1.result.lines.find((l) => l.personSourceId === ids.ada);
    expect(adaLine).toMatchObject({
      played: true,
      secondsPlayed: 1200,
      stats: { points: 6, fg3: 1, fg2: 1, fg1: 1, fouls: 2 },
    });
    expect(g1.result.lines.find((l) => l.personSourceId === ids.cy)).toMatchObject({
      played: false,
      stats: {},
    });
    expect(plan.games.find((g) => g.sourceId === ids.g2)?.result).toEqual({
      kind: 'forfeit',
      forfeitingTeamSourceId: ids.teamB,
    });
    // Played, then ruled a forfeit (S-218): its score is kept as a note, nothing "not placed".
    const data = sampleExport();
    const scored = planSourceTransfer(
      {
        ...data,
        games: data.games.map((g) =>
          g.id === ids.g2 ? { ...g, score: { home: 20, away: 0 } } : g,
        ),
      },
      // The other answer (S-300): not counted, as before step 2.287.
      { ...options, forfeitNumbers: 'not-counted' },
    );
    expect(scored.games.find((g) => g.sourceId === ids.g2)?.result).toEqual({
      kind: 'forfeit',
      forfeitingTeamSourceId: ids.teamB,
      oldScore: { home: 20, away: 0, lines: 0 },
    });
    expect(scored.notPlaced.filter((n) => n.kind.startsWith('forfeit'))).toEqual([]);
    // A game with no time takes its week's first game's day and time.
    expect(plan.games.find((g) => g.sourceId === ids.g4)).toMatchObject({
      date: '2026-03-07',
      time: '17:30',
      result: { kind: 'not-played' },
    });
  });

  it('lists every case it could not place, in plain words', () => {
    expect(plan.notPlaced.map((n) => n.kind).sort()).toEqual(
      [
        'captain-not-on-team',
        'name-not-split',
        'number-not-kept',
        'registration-on-no-team',
        'statistic-not-shown',
        'statistic-unknown',
      ].sort(),
    );
    const data = sampleExport();
    const more = planSourceTransfer(
      {
        ...data,
        teams: [...data.teams, { ...data.teams[0]!, id: ids.g4, name: 'Second Comets' }],
        games: data.games.map((g) =>
          g.id === ids.g4
            ? { ...g, week: 9 }
            : g.forfeitTeamId !== null
              ? { ...g, score: null }
              : g,
        ),
        didNotPlay: [
          ...data.didNotPlay,
          { gameId: ids.g1, playerId: '00000000-0000-4000-8000-000000000061' },
        ],
        seasonStats: [
          { playerId: '00000000-0000-4000-8000-000000000061', statDefinitionId: 'x', value: 3 },
        ],
        gameStats: [
          ...data.gameStats,
          {
            gameId: ids.g1,
            playerId: '00000000-0000-4000-8000-000000000062',
            statDefinitionId: data.statDefinitions[0]!.id,
            teamId: ids.teamA,
            value: 2,
          },
          {
            gameId: ids.g1,
            playerId: '00000000-0000-4000-8000-000000000062',
            statDefinitionId: data.statDefinitions[4]!.id,
            teamId: ids.teamB,
            value: 2.5,
          },
          {
            gameId: ids.g2,
            playerId: '00000000-0000-4000-8000-000000000062',
            statDefinitionId: data.statDefinitions[0]!.id,
            teamId: ids.teamB,
            value: 2,
          },
        ],
      },
      { ...options, waiting: [{ table: 'awards', rows: 6 }] },
    );
    const kinds = new Set(more.notPlaced.map((n) => n.kind));
    for (const kind of [
      'second-team-of-club',
      'game-without-day',
      'did-not-play-with-stats',
      'season-totals-left-out',
      'line-not-on-team',
      'value-not-kept',
      'forfeit-lines-left-out',
      'waiting',
    ] as const) {
      expect(kinds.has(kind), kind).toBe(true);
    }
    // Every line about a game names it: its season, its week and its two teams.
    for (const item of more.notPlaced) {
      if ('game' in item) expect(item.game, item.kind).toMatch(/^week \d+, .+ v .+$/);
    }
    const words = describeSourceTransfer(
      more,
      {
        made: zero,
        found: zero,
        skipped: zero,
        refused: [{ what: 'team', name: 'Comets (Fall 2025)', code: 'team-short-name-taken' }],
        ageNotKnown: ['Made-up Walk-up (Fall 2025)'],
        seasonsShown: ['Fall 2025', 'Spring 2026'],
        seasonsLeftRunning: ['Fall 2025'],
        startingPages: [],
        siteTexts: [],
      },
      true,
    );
    const text = words.join('\n');
    // Refusals are said in words, never by their code (review of 2.79).
    expect(text).toContain('another team of the season already has this short name');
    expect(text).not.toContain('team-short-name-taken');
    expect(text).toContain('- Made-up Walk-up (Fall 2025): age not known.');
    expect(text).toMatch(/In .+, week 9, .+ v .+ has no day/);
    expect(text).toMatch(/In .+, week \d+, .+ v .+ is a forfeit with \d+ statistic values/);
    expect(words.join('\n')).toContain('Dunks');
    expect(words.join('\n')).toContain('Zed');
    expect(words.join('\n')).toContain('A dry run: nothing was changed.');
    // One line says what publishing the league will show (S-226).
    const shown = words.filter((l) =>
      l.startsWith('Would open 2 seasons (Fall 2025, Spring 2026) so publishing the league'),
    );
    expect(shown).toHaveLength(1);
    // The dry run names what it would open, and that it finishes nothing (review of 2.268).
    expect(shown[0]).toContain(
      'Nothing would be finished. Fall 2025 is a past season left running',
    );
    expect(shown[0]).not.toContain('the others finished');
  });

  it('splits names and makes short names', () => {
    expect(splitName('  Ada  May Lane ')).toEqual({ firstName: 'Ada May', lastName: 'Lane' });
    expect(splitName('Zed')).toBeNull();
    expect(shortNameOf('Ça Va — Team!')).toBe('ca-va-team');
  });
});

const zero = {
  seasons: 0,
  divisions: 0,
  teams: 0,
  people: 0,
  rosterPlaces: 0,
  games: 0,
  results: 0,
  awards: 0,
  sponsors: 0,
  plays: 0,
};

describe('a did-not-play mark that cannot be placed (review M3 of lane 2.286)', () => {
  it('is named, never dropped: a player of no team of the game, and one the export does not hold', () => {
    const data = sampleExport();
    const playerOf = new Map(data.players.map((p) => [p.id, p]));
    const onGame = new Set(
      data.rosters
        .filter((r) => r.teamId === ids.teamA || r.teamId === ids.teamB)
        .map((r) => playerOf.get(r.playerId)?.personId),
    );
    const g1 = data.games.find((g) => g.id === ids.g1)!;
    const elsewhere = data.players.find(
      (p) => p.seasonId === g1.seasonId && !onGame.has(p.personId),
    );
    expect(elsewhere, 'a player of the season on neither team of the game').toBeDefined();
    const marked = planSourceTransfer(
      {
        ...data,
        didNotPlay: [
          ...data.didNotPlay,
          { gameId: ids.g1, playerId: elsewhere!.id },
          { gameId: ids.g1, playerId: '00000000-0000-4000-8000-0000000000ff' },
        ],
      },
      options,
    );
    const named = marked.notPlaced.filter((n) => n.kind === 'did-not-play-not-placed');
    expect(named).toEqual([
      expect.objectContaining({ name: elsewhere!.name }),
      expect.objectContaining({ name: null }),
    ]);
    const words = marked.notPlaced.map(notPlacedInWords);
    expect(
      words.some((l) =>
        l.includes(`"did not play" mark of ${elsewhere!.name}, who is on neither team`),
      ),
    ).toBe(true);
    expect(
      words.some((l) => l.includes('"did not play" mark of a player the export does not hold')),
    ).toBe(true);
    expect(plan.notPlaced.some((n) => n.kind === 'did-not-play-not-placed')).toBe(false);
  });
});

describe('a walk-up’s game (L3 of the 2.259 review)', () => {
  it('is the first BY DAY of their team’s own games, whatever the export’s order', () => {
    const data = sampleExport();
    const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const line = (gameId: string, teamId: string) => ({
      gameId,
      playerId: D(64), // Dee, registered on no team
      statDefinitionId: D(51),
      teamId,
      value: 2,
    });
    const later = {
      ...data,
      // Week 2's game first in the export, and a line for a team not in week 1's game.
      games: [...data.games].reverse(),
      gameStats: [
        ...data.gameStats,
        line(ids.g2, ids.teamA),
        { ...line(ids.g1, ids.teamA), teamId: ids.teamA2 },
        line(ids.g1, ids.teamA),
      ],
    };
    const places = planSourceTransfer(later, options).rosters.filter(
      (r) => r.personSourceId === ids.dee,
    );
    expect(places.map((r) => [r.teamSourceId, r.addedAtGameSourceId])).toEqual([
      [ids.teamA, ids.g1],
    ]);
  });
});

describe('a play-by-play player of the wrong team or season (S-296)', () => {
  const nothingDone = {
    made: zero,
    found: zero,
    skipped: zero,
    refused: [],
    ageNotKnown: [],
    seasonsShown: [],
    seasonsLeftRunning: [],
    startingPages: [],
    siteTexts: [],
  };
  const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
  const [ADA, BO, ADA_LATER] = [D(61), D(62), D(65)];
  const score = (teamId: string, playerId: string) => ({
    type: 'score',
    teamId,
    playerId,
    points: 2,
    period: 1,
    clock: 600,
    at: 1,
  });
  const log = {
    version: 1,
    events: [
      score(ids.teamA, ADA),
      // Bo has a place on the away team only; Ada's later registration is of another season.
      score(ids.teamA, BO),
      score(ids.teamA, ADA_LATER),
    ],
  };
  const withPlays = planSourceTransfer(
    {
      ...sampleExport(),
      // A place for Ada's later registration on the first season's team: still not of
      // the game's season, so still no one.
      rosters: [
        ...sampleExport().rosters,
        { playerId: ADA_LATER, teamId: ids.teamA, sortOrder: 9 },
      ],
      playLogs: [
        { gameId: ids.g1, log },
        { gameId: ids.g1, log },
      ],
    },
    options,
  );

  it('names only a registration of the game’s season on the event’s team', () => {
    const plays = withPlays.playLogs[0]?.plays ?? [];
    expect(plays.map((p) => p['playerId'])).toEqual([ids.ada, null, null]);
    expect(withPlays.notPlaced).toContainEqual(
      expect.objectContaining({ kind: 'play-players-not-matched', players: 2 }),
    );
  });

  it('says a second log of the same game in its own words', () => {
    expect(withPlays.playLogs).toHaveLength(1);
    const words = describeSourceTransfer(withPlays, nothingDone, true).join('\n');
    expect(words).toContain('1 second play-by-play log of a game whose first log was read');
    expect(words).not.toContain('of a game not brought');
  });

  it('says the plays past the limit and lists only the first 20 unreadable places', () => {
    const many = Array.from({ length: 2003 }, () => ({ type: 'timeout', teamId: ids.teamA }));
    const junk = Array.from({ length: 25 }, () => ({ type: 'rebound', teamId: ids.teamA }));
    const big = planSourceTransfer(
      {
        ...sampleExport(),
        playLogs: [{ gameId: ids.g1, log: { version: 1, events: [...junk, ...many] } }],
      },
      options,
    );
    const words = describeSourceTransfer(big, nothingDone, true).join('\n');
    expect(words).toContain('3 plays of its play-by-play beyond the 2000 a game keeps: left out.');
    expect(words).toContain(
      '25 plays of its play-by-play could not be read (plays 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20 and 5 more of its log)',
    );
  });
});
