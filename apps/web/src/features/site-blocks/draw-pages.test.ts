// Pages drawn from their documents (step 2.307, T-937): the default home and awards
// documents draw the pages in today's order; a league's own document draws its blocks in
// its order, Faraj's banner badge and a right-to-left line among them, its text as text.
import { defaultPages, type PageDocument } from '@srleagues/contracts';
import { startingPagesOf } from '@srleagues/core';
import type { PublicAwardWeek } from '@srleagues/core';
import { startingDesign } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { awardWeeksShown } from '../awards-pages/index.ts';
import type { GameView } from '../schedule-pages/index.ts';
import { AwardsBlocks, HomeBlocks, type HomeBlockData } from './index.ts';

const week = (roundNumber: number | null, typeName: string, text: string): PublicAwardWeek => ({
  roundNumber,
  roundLabel: null,
  awards: [{ typeName, winners: [{ kind: 'person', text }] }],
});
const weeks = [
  week(1, 'Player of the week', 'Ana One'),
  week(2, 'Player of the week', 'Ben Two'),
  week(null, 'Most valuable player', 'Cy Season'),
];

const data: HomeBlockData = {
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
  numbers: [{ key: 'teams', label: 'Teams', value: '8' }],
  timesText: 'Times are in New York time.',
  leadersBeside: { leaders: [] },
  leadersAcross: { leaders: [] },
  leadersAlone: { leaders: [] },
  leadersWaitFor: null,
  sponsors: [],
  awardWeeks: weeks,
  champions: [],
  leagueMark: { name: 'Harbor City League', crest: null },
  bracket: undefined,
  hrefs: {
    schedule: '/harbor-city/schedule',
    standings: '/harbor-city/standings',
    teams: '/harbor-city/teams',
    stats: '/harbor-city/stats',
    sponsors: '/harbor-city/sponsors',
    awards: '/harbor-city/awards',
  },
  yourTeam: createElement('p', { id: 'your-team-mark' }, 'Your team'),
};

const home = (page: PageDocument) =>
  renderToStaticMarkup(createElement(HomeBlocks, { page, data }));
/** Where each mark first stands in the drawn page, so their order can be compared. */
const at = (drawn: string, mark: string) => {
  const found = drawn.indexOf(mark);
  if (found < 0) throw new Error(`${mark} is not drawn`);
  return found;
};

describe('HomeBlocks', () => {
  it('draws the "no games" panel once, however many results blocks the page holds (S-397)', () => {
    const drawn = home({
      sections: [
        { id: 'results', type: 'recent-results', options: {} },
        { id: 'more-results', type: 'recent-results', options: { count: 3 } },
        { id: 'standings', type: 'standings', options: {} },
      ],
    });
    expect(drawn.split('No games have been scheduled for this season yet.').length - 1).toBe(1);
  });

  it('with a count, titles the upcoming block from the games it draws, not the default list (S-397)', () => {
    const game = (id: string, status: GameView['status']): GameView => ({
      id,
      home: { name: `Home ${id}`, score: null, color: null },
      away: { name: `Away ${id}`, score: null, color: null },
      status,
      periods: 2,
      whenText: 'Sat',
      detailsHref: `/harbor-city/games/${id}`,
      teamSlugs: [],
    });
    // The default list says only postponed games wait; the count draws a game to start.
    const withGames: HomeBlockData = {
      ...data,
      empty: false,
      next: [game('p1', 'postponed')],
      coming: [game('s1', 'scheduled')],
      nextTitle: 'home.upcoming.postponed',
    };
    const drawUpcoming = (count?: number) =>
      renderToStaticMarkup(
        createElement(HomeBlocks, {
          page: {
            sections: [
              {
                id: 'upcoming',
                type: 'upcoming',
                options: count === undefined ? {} : { count },
              },
            ],
          },
          data: withGames,
        }),
      );
    expect(drawUpcoming()).toContain('Waiting for a new date');
    const counted = drawUpcoming(2);
    expect(counted).toContain('The next matchups');
    expect(counted).not.toContain('Waiting for a new date');
    // Only postponed games drawn with a count: the title says so.
    const onlyPostponed = renderToStaticMarkup(
      createElement(HomeBlocks, {
        page: { sections: [{ id: 'upcoming', type: 'upcoming', options: { count: 2 } }] },
        data: { ...withGames, coming: [], nextTitle: 'home.upcoming' },
      }),
    );
    expect(onlyPostponed).toContain('Waiting for a new date');
  });

  it("draws the default document as today's home: banner, then one column in today's order", () => {
    const drawn = home(defaultPages.home);
    expect(drawn.startsWith('<main class="site-wide"><header class="ui-hero"')).toBe(true);
    // One column, opened once, after the banner, with "your team" first in it.
    expect(drawn.split('<div class="site-column">').length - 1).toBe(1);
    const marks = ['ui-hero', 'your-team-mark', 'home-numbers', 'home-pair', 'ui-call-band'].map(
      (mark) => at(drawn, mark),
    );
    expect([...marks].sort((a, b) => a - b)).toEqual(marks);
    // Nothing of the new blocks' unless placed.
    expect(drawn).not.toContain('ui-hero-badge');
    expect(drawn).not.toContain('data-block="text"');
    expect(drawn).not.toContain('Player of the week');
  });

  it("draws a league's own document in its order: a text first, the banner's badge and a right-to-left line, the latest week's awards", () => {
    const line = 'دوري الأبطال';
    const drawn = home({
      sections: [
        { id: 'hello', type: 'text', options: { title: 'Welcome', body: '<script>x</script> Hi' } },
        { id: 'top', type: 'banner', options: { badge: 'Season 7', line, buttons: false } },
        { id: 'week', type: 'awards', options: { cadence: 'round', latest: true } },
      ],
    });
    expect(at(drawn, 'data-block="text"')).toBeLessThan(at(drawn, 'ui-hero'));
    expect(at(drawn, 'ui-hero')).toBeLessThan(at(drawn, 'Ben Two'));
    expect(drawn).toContain('<p class="ui-hero-badge" dir="auto">Season 7</p>');
    expect(drawn).toContain(`<p class="ui-hero-line" dir="auto">${line}</p>`);
    // Text is drawn as text, never as markup.
    expect(drawn).toContain('&lt;script&gt;x&lt;/script&gt; Hi');
    expect(drawn).not.toContain('<script>');
    expect(drawn).not.toContain('ui-hero-actions');
    expect(drawn).not.toContain('Ana One');
    expect(drawn).not.toContain('Cy Season');
    // "Your team" stands at the top of the first column, before the banner here.
    expect(at(drawn, 'your-team-mark')).toBeLessThan(at(drawn, 'ui-hero'));
    expect(drawn.split('your-team-mark').length - 1).toBe(1);
  });

  describe('live games and the awaiting list, drawn once whatever the blocks (step 2.347)', () => {
    const game = (id: string, status: GameView['status']): GameView => ({
      id,
      home: { name: `Home ${id}`, score: 3, color: null },
      away: { name: `Away ${id}`, score: 1, color: null },
      status,
      periods: 2,
      whenText: 'Sat',
      detailsHref: `/harbor-city/games/${id}`,
      teamSlugs: [],
    });
    const withGames: HomeBlockData = {
      ...data,
      empty: false,
      live: [game('now1', 'live')],
      awaiting: [game('late1', 'scheduled')],
      next: [game('next1', 'scheduled')],
      coming: [game('next1', 'scheduled')],
    };
    const drawWith = (sections: PageDocument['sections']) =>
      renderToStaticMarkup(createElement(HomeBlocks, { page: { sections }, data: withGames }));
    const count = (drawn: string, mark: string) => drawn.split(mark).length - 1;
    const banner = (id: string) => ({ id, type: 'banner' as const, options: {} });
    const text = { id: 'words', type: 'text' as const, options: { title: 'Welcome', body: 'Hi' } };

    it('a home with no banner draws the live games once, at the top of its first column', () => {
      const drawn = drawWith([text, { id: 'upcoming', type: 'upcoming', options: {} }]);
      expect(count(drawn, '<section class="home-live"')).toBe(1);
      expect(count(drawn, '/harbor-city/games/now1')).toBe(1);
      // At the top of the first column: before "your team" and the first block.
      expect(drawn.indexOf('<div class="site-column"><section class="home-live"')).toBe(
        drawn.indexOf('<div class="site-column">'),
      );
      expect(at(drawn, '<section class="home-live"')).toBeLessThan(at(drawn, 'your-team-mark'));
      expect(at(drawn, 'your-team-mark')).toBeLessThan(at(drawn, 'Welcome'));
    });

    it('a home with one banner draws the live games once, in the banner', () => {
      const drawn = drawWith([
        text,
        banner('top'),
        { id: 'upcoming', type: 'upcoming', options: {} },
      ]);
      expect(count(drawn, '<section class="home-live"')).toBe(1);
      expect(count(drawn, '/harbor-city/games/now1')).toBe(1);
      const hero = drawn.indexOf('<header class="ui-hero"');
      expect(hero).toBeGreaterThan(at(drawn, 'Welcome'));
      expect(at(drawn, '<section class="home-live"')).toBeGreaterThan(hero);
    });

    it('a home with two banners draws the live games once, with the first banner', () => {
      const drawn = drawWith([banner('first'), text, banner('second')]);
      expect(count(drawn, '<header class="ui-hero"')).toBe(2);
      expect(count(drawn, '<section class="home-live"')).toBe(1);
      expect(count(drawn, '/harbor-city/games/now1')).toBe(1);
      expect(at(drawn, '<section class="home-live"')).toBeLessThan(at(drawn, 'Welcome'));
    });

    it('a home of nothing but its live games still draws them once', () => {
      expect(count(drawWith([]), '<section class="home-live"')).toBe(1);
    });

    it('two upcoming blocks draw the awaiting list once, with the first of them', () => {
      const drawn = drawWith([
        { id: 'upcoming', type: 'upcoming', options: {} },
        text,
        { id: 'upcoming-2', type: 'upcoming', options: { count: 1 } },
      ]);
      expect(count(drawn, 'data-awaiting-list=""')).toBe(1);
      expect(count(drawn, '/harbor-city/games/late1')).toBe(1);
      // Both still draw their games to come.
      expect(count(drawn, '/harbor-city/games/next1')).toBe(2);
      expect(at(drawn, 'data-awaiting-list')).toBeLessThan(at(drawn, 'Welcome'));
    });
  });
});

describe('AwardsBlocks and the awards block', () => {
  it("draws the default awards document as today's list, every week, with today's ids", () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: defaultPages.awards,
        data: {
          awardWeeks: weeks,
          champions: [],
          leagueMark: { name: 'Harbor City League', crest: null },
        },
      }),
    );
    expect(drawn.startsWith('<div class="awards-weeks" data-awards="weeks">')).toBe(true);
    for (const name of ['Ana One', 'Ben Two', 'Cy Season']) expect(drawn).toContain(name);
    expect(drawn).toContain('id="awards-week-1"');
  });

  it('keeps the weeks its options ask for', () => {
    const names = (options: Parameters<typeof awardWeeksShown>[1]) =>
      awardWeeksShown(weeks, options).map((w) => w.roundNumber);
    expect(names({})).toEqual([1, 2, null]);
    expect(names({ cadence: 'round' })).toEqual([1, 2]);
    expect(names({ cadence: 'season' })).toEqual([null]);
    expect(names({ cadence: 'round', latest: true })).toEqual([2]);
    expect(names({ latest: true })).toEqual([2, null]);
  });

  it('a second awards list on a page keeps ids of its own', () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: {
          sections: [
            { id: 'awards', type: 'awards', options: { cadence: 'round' } },
            { id: 'season', type: 'awards', options: { cadence: 'season', title: 'Season' } },
          ],
        },
        data: {
          awardWeeks: weeks,
          champions: [],
          leagueMark: { name: 'Harbor City League', crest: null },
        },
      }),
    );
    expect(drawn).toContain('id="awards-week-1"');
    expect(drawn).toContain('id="awards-block-season-1"');
    expect(drawn.split('id="awards-week-1"').length - 1).toBe(1);
  });

  it("a block named `week` beside today's list draws no heading id twice (fix round 1)", () => {
    const drawn = renderToStaticMarkup(
      createElement(AwardsBlocks, {
        page: {
          sections: [
            { id: 'awards', type: 'awards', options: {} },
            { id: 'week', type: 'awards', options: { title: 'Again' } },
          ],
        },
        data: {
          awardWeeks: weeks,
          champions: [],
          leagueMark: { name: 'Harbor City League', crest: null },
        },
      }),
    );
    const ids = [...drawn.matchAll(/ id="([^"]+)"/g)].map((match) => match[1]);
    expect(ids.length).toBe(6);
    expect(ids.filter((id, index) => ids.indexOf(id) !== index)).toEqual([]);
  });
});

describe('the association home (step 2.319)', () => {
  const table = (key: string, caption: string, teams: readonly [string, string | null][]) => ({
    key,
    caption,
    columns: [{ key: 'w', label: 'W' }],
    rows: teams.map(([team, color]) => ({
      id: `${key}-${team}`,
      team,
      color,
      href: `/harbor-city/teams/${team.toLowerCase().replace(/ /g, '-')}`,
      cells: { w: 1 },
    })),
    footnotes: [],
    briefFootnotes: [],
  });
  const tables = [
    table('north', 'North District', [
      ['Ashford High', '#1d3557'],
      ['Birchwood Academy', null],
    ]),
    table('south', 'South District', [['Harbor Point', '#ffffff']]),
  ];
  const withTables: HomeBlockData = {
    ...data,
    empty: false,
    hasStandings: true,
    tables,
    compacted: tables,
  };
  const drawn = renderToStaticMarkup(
    createElement(HomeBlocks, {
      page: startingPagesOf('association').home as PageDocument,
      data: withTables,
    }),
  );

  it('draws the schools as cards grouped by district, each a link to its team', () => {
    expect(drawn).toContain('data-block="schools"');
    expect(drawn.split('class="schools-card"').length - 1).toBe(3);
    expect(drawn).toContain('<h3 class="schools-division">North District</h3>');
    expect(drawn).toContain('<h3 class="schools-division">South District</h3>');
    expect(drawn).toContain('href="/harbor-city/teams/ashford-high"');
    // The badge: initials, in the team's color when it has one, the design's when not.
    expect(drawn).toContain('--school-color:#1d3557');
    expect(drawn).toContain('>AH</span>');
    expect(drawn).toContain('>BA</span>');
    // The grid stands after the standings, which are drawn by district.
    expect(at(drawn, 'North District')).toBeLessThan(at(drawn, 'data-block="schools"'));
    expect(drawn).toContain('data-block="schools"');
  });

  it('draws nothing with no teams', () => {
    const none = renderToStaticMarkup(
      createElement(HomeBlocks, {
        page: { sections: [{ id: 'schools', type: 'schools', options: {} }] },
        data,
      }),
    );
    expect(none).not.toContain('data-block="schools"');
  });
});
