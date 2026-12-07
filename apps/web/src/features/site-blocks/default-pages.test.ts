// The four pages drawn from their default documents are today's pages (step 2.307, T-937),
// and the rules the home page's drawing keeps: results followed at once by the standings
// stand side by side; standings that stand alone draw no leaders beside them, and the
// leaders block then draws every leader that fits across (S-301).
import { defaultPages, type PageDocument } from '@srleagues/contracts';
import { startingDesign } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { GameView } from '../schedule-pages/index.ts';
import type { StandingsTableView } from '../stats-pages/index.ts';
import { HomeBlocks, StandingsBlocks, TeamBlocks, type HomeBlockData } from './index.ts';
import { TodayHome } from './today-home.test-helper.tsx';

const card = (id: string, status: GameView['status'], score: number | null = null): GameView => ({
  id,
  home: { name: `Home ${id}`, score, color: null },
  away: { name: `Away ${id}`, score: score === null ? null : score - 3, color: null },
  status,
  periods: 2,
  whenText: 'Sat',
  detailsHref: `/harbor-city/games/${id}`,
  teamSlugs: [],
});

const table = (key: string, teams: number, notes = false): StandingsTableView => ({
  key,
  caption: `Division ${key}`,
  columns: [
    { key: 'wins', label: 'W', fullName: 'Wins' },
    { key: 'losses', label: 'L', fullName: 'Losses' },
  ],
  rows: Array.from({ length: teams }, (_, n) => ({
    id: `${key}-${n}`,
    team: `Team ${key}${n}`,
    cells: { wins: 5 - n, losses: n },
  })),
  footnotes: notes ? [{ id: 'level', text: 'Level on wins. Head to head.' }] : [],
  briefFootnotes: notes ? [{ id: 'level', text: 'Level on wins.' }] : [],
});

const leader = (n: number) => ({
  id: `leader-${n}`,
  rank: n,
  label: `0${n} / Points`,
  value: `${20 - n}.0`,
  unit: 'per game',
  name: `Player ${n}`,
  detail: 'Owls · 6 games',
  team: { name: 'Owls', color: null },
});

const base: HomeBlockData = {
  name: 'Harbor City League',
  description: undefined,
  seasonName: 'Fall 2026',
  colors: startingDesign('crest').colors,
  leagueId: '01900000-0000-7000-8000-000000000001',
  live: [],
  next: [],
  coming: [],
  nextTitle: 'home.upcoming',
  awaiting: [],
  recent: [],
  results: [],
  empty: true,
  manyTables: false,
  hasStandings: false,
  tables: [],
  compacted: [],
  keyColumns: [],
  beingCorrected: 0,
  shortened: false,
  numbers: [
    { key: 'teams', label: 'Teams', value: '8' },
    { key: 'played', label: 'Played', value: '0' },
    { key: 'toPlay', label: 'To play', value: '12' },
    { key: 'rounds', label: 'Rounds', value: '6' },
  ],
  timesText: 'Times are in New York time.',
  leadersBeside: { leaders: [] },
  leadersAcross: { leaders: [] },
  leadersAlone: { leaders: [] },
  leadersWaitFor: 3,
  sponsors: [],
  awardWeeks: [],
  champions: [],
  leagueMark: { name: 'Harbor City League', crest: null },
  bracket: undefined,
  hrefs: {
    schedule: '/harbor-city/schedule',
    standings: '/harbor-city/standings',
    teams: '/harbor-city/teams',
    stats: '/harbor-city/stats',
    sponsors: '/harbor-city/sponsors',
    awards: undefined,
  },
  yourTeam: createElement('p', { id: 'your-team-mark' }, 'Your team'),
};

const two = [table('a', 4, true), table('b', 3)];
const played: HomeBlockData = {
  ...base,
  empty: false,
  recent: [card('r1', 'final', 50), card('r2', 'final', 44), card('r3', 'final', 40)],
  results: [card('r1', 'final', 50), card('r2', 'final', 44)],
  next: [card('n1', 'scheduled'), card('n2', 'scheduled')],
  coming: [card('n1', 'scheduled'), card('n2', 'scheduled'), card('n3', 'scheduled')],
  hasStandings: true,
  tables: two,
  compacted: two,
  keyColumns: two[0]?.columns ?? [],
  shortened: true,
  beingCorrected: 1,
  leadersBeside: { leaders: [leader(1), leader(2)] },
  leadersAlone: { leaders: [leader(1), leader(2), leader(3)] },
  leadersWaitFor: null,
  sponsors: [{ name: 'Cedar Bakery', link: null, tier: 'Gold', divisionName: null, logo: null }],
  hrefs: { ...base.hrefs, awards: '/harbor-city/awards' },
};

/** Every state the home page draws through its blocks (no season is drawn before them). */
const states: Record<string, HomeBlockData> = {
  'no games yet': base,
  'games played, leaders beside': played,
  'a game live': { ...played, live: [card('l1', 'live', 30)] },
  'only postponed games to come': {
    ...played,
    next: [card('p1', 'postponed')],
    coming: [],
    nextTitle: 'home.upcoming.postponed',
  },
  'a game waiting for its score': { ...played, awaiting: [card('w1', 'scheduled')] },
  'a past season': { ...played, next: [], coming: [], yourTeam: null, description: 'Our league' },
  'many tables, leaders across': {
    ...played,
    manyTables: true,
    tables: [...two, table('c', 3)],
    compacted: [...two, table('c', 3)],
    leadersBeside: { leaders: [] },
    leadersAcross: { leaders: [leader(1)], levelCut: { place: 2, count: 2 } },
  },
  'no results yet, standings empty': {
    ...played,
    recent: [],
    results: [],
    hasStandings: false,
    tables: [],
    compacted: [],
  },
};

const draw = (page: PageDocument, data: HomeBlockData) =>
  renderToStaticMarkup(createElement(HomeBlocks, { page, data }));
const count = (drawn: string, mark: string) => drawn.split(mark).length - 1;

describe("the default home document is today's home page", () => {
  for (const [state, data] of Object.entries(states)) {
    it(`draws exactly today's page: ${state}`, () => {
      const today = renderToStaticMarkup(createElement(TodayHome, { data }));
      expect(draw(defaultPages.home, data)).toBe(today);
    });
  }
});

describe('the home pair rule', () => {
  const blocks = (...types: string[]): PageDocument =>
    ({
      sections: types.map((type) => ({
        id: type,
        type,
        options: type === 'standings' ? { layout: 'compact' } : {},
      })),
    }) as PageDocument;

  it('results followed at once by the standings stand side by side, the leaders that fit beside them', () => {
    const drawn = draw(blocks('recent-results', 'standings', 'leaders'), played);
    expect(count(drawn, 'class="home-pair"')).toBe(1);
    expect(drawn.indexOf('class="home-pair"')).toBeLessThan(drawn.indexOf('Home r1'));
    expect(count(drawn, 'Player 1')).toBe(1);
    expect(drawn).not.toContain('Player 3');
  });

  it('results with anything between them and the standings, or after them, do not pair', () => {
    const between: PageDocument = {
      sections: [
        { id: 'results', type: 'recent-results', options: {} },
        { id: 'mid', type: 'text', options: { body: 'Between' } },
        { id: 'standings', type: 'standings', options: { layout: 'compact' } },
      ],
    };
    for (const page of [between, blocks('standings', 'recent-results'), blocks('standings')]) {
      const drawn = draw(page, played);
      expect(drawn).not.toContain('class="home-pair"');
      expect(drawn).toContain('Division a');
    }
  });

  it('standings that stand alone draw no leaders beside them; the leaders block draws every leader that fits across', () => {
    const alone = draw(blocks('standings'), played);
    expect(alone).not.toContain('Player 1');
    const withLeaders = draw(blocks('standings', 'leaders', 'recent-results'), played);
    for (const name of ['Player 1', 'Player 2', 'Player 3']) {
      expect(count(withLeaders, name)).toBe(1);
    }
    // Paired, the leaders across are only those that did not fit beside (none here).
    const paired = draw(blocks('recent-results', 'standings', 'leaders'), played);
    expect(paired).not.toContain('Player 3');
  });

  it('two pairs on one page: the leaders beside are drawn in the first only', () => {
    const page: PageDocument = {
      sections: [
        { id: 'r1', type: 'recent-results', options: {} },
        { id: 's1', type: 'standings', options: { layout: 'compact' } },
        { id: 'r2', type: 'recent-results', options: {} },
        { id: 's2', type: 'standings', options: { layout: 'full' } },
      ],
    };
    const drawn = draw(page, played);
    expect(count(drawn, 'class="home-pair"')).toBe(2);
    expect(count(drawn, 'Player 1')).toBe(1);
  });
});

describe("the home blocks' own options", () => {
  it('number tiles: the ones chosen, in their order; progress is whichever the season shows', () => {
    const drawn = draw(
      {
        sections: [
          { id: 'n', type: 'headline-numbers', options: { show: ['rounds', 'progress'] } },
        ],
      },
      played,
    );
    expect(drawn.indexOf('Rounds')).toBeLessThan(drawn.indexOf('To play'));
    expect(drawn).not.toContain('>Teams<');
    expect(drawn).not.toContain('>Played<');
  });

  it('matchups: a count keeps that many games still to start', () => {
    const page = (count: number): PageDocument => ({
      sections: [{ id: 'u', type: 'upcoming', options: { count } }],
    });
    expect(draw(page(3), played)).toContain('Home n3');
    const one = draw(page(1), played);
    expect(one).toContain('Home n1');
    expect(one).not.toContain('Home n2');
  });
});

describe('the standings and team pages from their default documents', () => {
  const marks = (id: string) => createElement('p', { id }, id);

  it('the standings page: the tables with the line under them, then the latest results, as today', () => {
    const data = { tables: marks('tables-mark'), after: marks('after-mark') };
    const drawn = renderToStaticMarkup(
      createElement(StandingsBlocks, { page: defaultPages.standings, data }),
    );
    expect(drawn).toBe('<p id="tables-mark">tables-mark</p><p id="after-mark">after-mark</p>');
  });

  it('a team page: the games and roster, then the statistics, as today', () => {
    const data = { games: marks('games-mark'), stats: marks('stats-mark') };
    const drawn = renderToStaticMarkup(
      createElement(TeamBlocks, { page: defaultPages.team, data }),
    );
    expect(drawn).toBe('<p id="games-mark">games-mark</p><p id="stats-mark">stats-mark</p>');
  });

  it("a league's own standings and team documents draw in their order, a text among them", () => {
    const text = { id: 'note', type: 'text', options: { body: 'Ties: head to head' } } as const;
    const standings = renderToStaticMarkup(
      createElement(StandingsBlocks, {
        page: {
          sections: [
            { id: 'results', type: 'recent-results', options: {} },
            text,
            { id: 'standings', type: 'standings', options: {} },
          ],
        },
        data: { tables: marks('tables-mark'), after: marks('after-mark') },
      }),
    );
    expect(standings.indexOf('after-mark')).toBeLessThan(standings.indexOf('Ties: head to head'));
    expect(standings.indexOf('Ties: head to head')).toBeLessThan(standings.indexOf('tables-mark'));
    const team = renderToStaticMarkup(
      createElement(TeamBlocks, {
        page: { sections: [{ id: 'stats', type: 'team-stats', options: {} }, text] },
        data: { games: marks('games-mark'), stats: marks('stats-mark') },
      }),
    );
    expect(team).not.toContain('games-mark');
    expect(team.indexOf('stats-mark')).toBeLessThan(team.indexOf('Ties: head to head'));
  });
});
