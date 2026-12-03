// The blocks of step 2.307 part c: the champion card, the trophy (list and banner wall), the
// bracket, and the options left (standings' division and seeds, sponsors by tier, the
// results' style). Each drawn from a document as a league would publish it; each refused
// when unknown (T-91); a youth league's hidden names stay hidden on the plate and the trophy.
import {
  defaultPages,
  parsePagesDocument,
  type PageDocument,
  type PagesDocument,
} from '@srleagues/contracts';
import type { PublicBracket } from '@srleagues/core';
import { startingDesign } from '@srleagues/site';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { SeasonHonour } from '../../server/awards.ts';
import {
  championOf,
  championsOf,
  pageHoldsChampions,
  type SeasonChampion,
} from '../awards-pages/index.ts';
import { optionFields, typesOf } from '../site-editor/draft-edits.ts';
import type { StandingsTableView } from '../stats-pages/index.ts';
import { AwardsBlocks, FramedBlocks, HomeBlocks, type HomeBlockData } from './index.ts';
import { tablesShown } from './standings/standings-block.tsx';

const line = (
  entryId: string,
  role: string,
  name: string | null,
  jersey: string | null = null,
) => ({
  entryId,
  jerseyNumber: jersey,
  role,
  name:
    name === null
      ? ({ shown: false, why: 'restricted' } as const)
      : ({ shown: true, text: name } as const),
  former: false,
  leftOn: null,
});

const champion = (
  seasonSlug: string,
  seasonName: string,
  team: string,
  lines: ReturnType<typeof line>[],
): SeasonChampion => ({
  seasonSlug,
  seasonName,
  award: 'Championship',
  team: { kind: 'team', text: team, roster: { shared: true, lines } },
});

const champions: readonly SeasonChampion[] = [
  champion('fall-2026', 'Fall 2026', 'Harbor Hawks', [
    line('e1', 'captain', 'Ana Captain', '7'),
    line('e2', 'player', 'Ben Player', '12'),
  ]),
  champion('spring-2026', 'Spring 2026', 'Bay Owls', [line('e3', 'captain', 'Cy Owl')]),
];

const bracket = {
  view: {
    layout: [
      {
        id: 'f',
        round: 1,
        position: 1,
        gameId: null,
        home: { kind: 'seed', seed: 1 },
        away: { kind: 'seed', seed: 2 },
      },
    ],
    filled: [{ slotId: '1-1', home: 't1', away: 't2', winner: null }],
    games: [],
    waitingAfterReopen: [],
  },
  teams: [
    { id: 't1', name: 'Harbor Hawks' },
    { id: 't2', name: 'Bay Owls' },
  ],
} as unknown as PublicBracket;

const table = (key: string, caption: string): StandingsTableView =>
  ({
    key,
    caption,
    columns: [{ key: 'wins', label: 'W' }],
    rows: [{ id: `${key}-r`, seed: 1, team: `${caption} team`, cells: { wins: '3' }, notes: [] }],
    footnotes: [],
    briefFootnotes: [],
  }) as unknown as StandingsTableView;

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
  numbers: [],
  timesText: '',
  leadersBeside: { leaders: [] },
  leadersAcross: { leaders: [] },
  leadersAlone: { leaders: [] },
  leadersWaitFor: null,
  sponsors: [
    { name: 'Cedar Bakery', link: null, tier: 'Gold', divisionName: null },
    { name: 'Dock Hardware', link: null, tier: 'Silver', divisionName: null },
  ],
  awardWeeks: [],
  champions,
  bracket: undefined,
  hrefs: {
    schedule: '/harbor-city/schedule',
    standings: '/harbor-city/standings',
    teams: '/harbor-city/teams',
    stats: '/harbor-city/stats',
    sponsors: '/harbor-city/sponsors',
    awards: '/harbor-city/awards',
  },
  yourTeam: null,
};

const parsed = (pages: unknown): PagesDocument => {
  const result = parsePagesDocument(pages);
  if (!result.ok) throw new Error(result.problems.join('; '));
  return result.pages;
};
const refused = (pages: unknown): string[] => {
  const result = parsePagesDocument(pages);
  return result.ok ? [] : result.problems;
};
const pageWith = (sections: unknown[]) => ({ sections });

const home = (page: PageDocument, over: Partial<HomeBlockData> = {}) =>
  renderToStaticMarkup(createElement(HomeBlocks, { page, data: { ...data, ...over } }));
const awards = (page: PageDocument, list: readonly SeasonChampion[] = champions) =>
  renderToStaticMarkup(
    createElement(AwardsBlocks, { page, data: { awardWeeks: [], champions: list } }),
  );

const twoPages = parsed({
  version: 1,
  pages: {
    home: pageWith([
      { id: 'card', type: 'champion-card', options: {} },
      { id: 'trophy', type: 'trophy', options: { style: 'list', title: 'Harbor Champions' } },
    ]),
    awards: pageWith([
      { id: 'trophy', type: 'trophy', options: { style: 'banner-wall' } },
      { id: 'card', type: 'champion-card', options: { season: 'spring-2026' } },
    ]),
  },
});

describe('the champion card and the trophy (C-5)', () => {
  it('a document with both on Home and on Awards draws both', () => {
    const onHome = home(twoPages.pages?.home ?? defaultPages.home);
    expect(onHome).toContain('data-block="champion-card"');
    expect(onHome).toContain('data-trophy="list"');
    expect(onHome).toContain('Harbor Champions');
    const onAwards = awards(twoPages.pages?.awards ?? defaultPages.awards);
    expect(onAwards).toContain('data-trophy="banner-wall"');
    expect(onAwards).toContain('data-block="champion-card"');
  });

  it('the card shows the newest champion, or the season the admin named: team, season, captain, roster', () => {
    const newest = home(twoPages.pages?.home ?? defaultPages.home);
    const card = newest.slice(newest.indexOf('data-block="champion-card"'));
    expect(card).toContain('data-season="fall-2026"');
    expect(newest).toContain('Fall 2026');
    expect(card).toContain('Harbor Hawks');
    expect(card).toMatch(/Ana Captain<span class="champion-card-captain" data-captain="">/);
    expect(card).toContain('Ben Player');
    const named = awards(twoPages.pages?.awards ?? defaultPages.awards);
    const plate = named.slice(named.indexOf('data-block="champion-card"'));
    expect(plate).toContain('data-season="spring-2026"');
    expect(plate).toContain('Bay Owls');
  });

  it('a season with no champion, or a league with none, draws nothing: no empty frame', () => {
    const page = parsed({
      version: 1,
      pages: {
        awards: pageWith([{ id: 'c', type: 'champion-card', options: { season: 'summer-2020' } }]),
      },
    }).pages?.awards;
    expect(awards(page ?? defaultPages.awards)).toBe('');
    expect(awards(twoPages.pages?.awards ?? defaultPages.awards, [])).toBe('');
  });

  it('the trophy lists every champion by season, newest first, with the captain', () => {
    const drawn = home(twoPages.pages?.home ?? defaultPages.home);
    const list = drawn.slice(drawn.indexOf('data-trophy="list"'));
    expect(list.indexOf('Fall 2026')).toBeLessThan(list.indexOf('Spring 2026'));
    expect(list).toContain('Cy Owl');
  });

  it("a youth league's hidden names stay hidden on the card and on the trophy (T-81)", () => {
    const youth = [
      champion('fall-2026', 'Fall 2026', 'Harbor Cubs', [
        line('e1', 'captain', null, '4'),
        line('e2', 'player', null),
      ]),
    ];
    for (const drawn of [
      home(twoPages.pages?.home ?? defaultPages.home, { champions: youth }),
      awards(
        parsed({
          version: 1,
          pages: {
            awards: pageWith([{ id: 't', type: 'trophy', options: { style: 'banner-wall' } }]),
          },
        }).pages?.awards ?? defaultPages.awards,
        youth,
      ),
    ]) {
      expect(drawn).toContain('Harbor Cubs');
      expect(drawn).toContain('Name not shown');
      expect(drawn).not.toContain('restricted');
    }
    // A roster kept to the team's staff names nobody, the captain neither.
    const kept = [
      { ...champions[0]!, team: { ...champions[0]!.team, roster: { shared: false, lines: [] } } },
    ];
    const drawn = home(twoPages.pages?.home ?? defaultPages.home, { champions: kept });
    expect(drawn).toContain('data-champion-roster="not-shared"');
    expect(drawn).not.toContain('Ana Captain');
  });

  it("a season's champion is the team given its first season award that went to a team", async () => {
    const honours: SeasonHonour[] = [
      { typeName: 'Most Valuable Player', winners: [{ kind: 'person', text: 'Ana Captain' }] },
      { typeName: 'Championship', winners: champions[1] === undefined ? [] : [champions[1].team] },
      { typeName: 'Sportsmanship', winners: champions[0] === undefined ? [] : [champions[0].team] },
    ];
    expect(championOf(honours)?.team.text).toBe('Bay Owls');
    expect(championOf(honours.slice(0, 1))).toBeUndefined();
    const seasons = [
      { id: 's2', slug: 'fall-2026', name: 'Fall 2026' },
      { id: 's1', slug: 'spring-2026', name: 'Spring 2026' },
    ];
    const read = await championsOf('league', seasons, async (_, id) =>
      id === 's1' ? honours : [],
    );
    expect(read.map((c) => c.seasonSlug)).toEqual(['spring-2026']);
    // The league's awards switched off: no champions.
    expect(await championsOf('league', seasons, async () => undefined)).toEqual([]);
  });

  it('a default page holds no champion block, so the default pages read nothing more', () => {
    expect(pageHoldsChampions(defaultPages.home)).toBe(false);
    expect(pageHoldsChampions(defaultPages.awards)).toBe(false);
    expect(defaultPages.home.sections.some((b) => b.type === 'bracket')).toBe(false);
  });
});

describe('the bracket block', () => {
  const page = parsed({
    version: 1,
    pages: { home: pageWith([{ id: 'bracket', type: 'bracket', options: {} }]) },
  }).pages?.home;
  it("draws the season's bracket", () => {
    const drawn = home(page ?? defaultPages.home, { bracket });
    expect(drawn).toContain('data-public-bracket=""');
    expect(drawn).toContain('Harbor Hawks');
  });
  it('draws nothing (no empty frame) when the season has no bracket', () => {
    const drawn = home(page ?? defaultPages.home, { bracket: undefined });
    expect(drawn).not.toContain('bracket');
    expect(drawn).not.toContain('<section');
  });
});

describe('the options left', () => {
  it("standings keep one division's table when the admin names one the season has", () => {
    const tables = [table('east', 'East'), table('west', 'West')];
    expect(tablesShown(tables, { division: 'west' }).map((x) => x.key)).toEqual(['west']);
    expect(tablesShown(tables, { division: 'gone' }).map((x) => x.key)).toEqual(['east', 'west']);
    expect(tablesShown(tables, {}).map((x) => x.key)).toEqual(['east', 'west']);
  });
  it('standings leave out the seeds when turned off, and keep them otherwise', () => {
    const tables = [table('east', 'East')];
    expect(tablesShown(tables, { seeds: false })[0]?.rows[0]?.seed).toBeNull();
    expect(tablesShown(tables, {})[0]?.rows[0]?.seed).toBe(1);
    expect(tablesShown(tables, { seeds: true })).toBe(tables);
  });
  it('sponsors keep to the tiers named, and draw nothing when none is left', () => {
    const only = (tiers: string[]) =>
      home(
        parsed({
          version: 1,
          pages: { home: pageWith([{ id: 's', type: 'sponsors', options: { tiers } }]) },
        }).pages?.home ?? defaultPages.home,
        { sponsors: data.sponsors },
      );
    expect(only(['Gold'])).toContain('Cedar Bakery');
    expect(only(['Gold'])).not.toContain('Dock Hardware');
    expect(only(['Platinum'])).not.toContain('<section');
  });
});

describe('an unknown block or option is refused (T-91)', () => {
  const on = (page: string, sections: unknown[]) =>
    refused({ version: 1, pages: { [page]: pageWith(sections) } });
  it.each([
    ['the 3D trophy, not built yet', 'home', { id: 't', type: 'trophy', options: { style: '3d' } }],
    [
      'a trophy option it does not know',
      'home',
      { id: 't', type: 'trophy', options: { metal: 'gold' } },
    ],
    [
      'a champion card option it does not know',
      'awards',
      { id: 'c', type: 'champion-card', options: { photo: true } },
    ],
    [
      'a season that is not a key',
      'home',
      { id: 'c', type: 'champion-card', options: { season: '../x' } },
    ],
    ['a bracket option', 'home', { id: 'b', type: 'bracket', options: { stage: 'final' } }],
    ['a block type nobody knows', 'home', { id: 'p', type: 'podium', options: {} }],
    ['the bracket on the awards page', 'awards', { id: 'b', type: 'bracket', options: {} }],
    ['the trophy on a team page', 'team', { id: 't', type: 'trophy', options: {} }],
    [
      'a division on the standings page',
      'standings',
      { id: 's', type: 'standings', options: { division: 'east' } },
    ],
    [
      'seeds on the standings page',
      'standings',
      { id: 's', type: 'standings', options: { seeds: false } },
    ],
    [
      'a results style on the standings page',
      'standings',
      { id: 'r', type: 'recent-results', options: { style: 'rows' } },
    ],
    [
      'a results style nobody knows',
      'home',
      { id: 'r', type: 'recent-results', options: { style: 'banded' } },
    ],
    [
      'a tier named twice',
      'home',
      { id: 's', type: 'sponsors', options: { tiers: ['Gold', 'Gold'] } },
    ],
    ['an empty tier list', 'home', { id: 's', type: 'sponsors', options: { tiers: [] } }],
  ])('%s', (_, page, block) => {
    expect(on(page, [block])).not.toEqual([]);
  });
  it('the same blocks with known options pass', () => {
    expect(
      on('home', [
        { id: 't', type: 'trophy', options: { style: 'banner-wall', title: 'Champions' } },
        { id: 'c', type: 'champion-card', options: { season: 'fall-2026' } },
        { id: 'b', type: 'bracket', options: {} },
        { id: 's', type: 'standings', options: { division: 'east', seeds: false } },
        { id: 'r', type: 'recent-results', options: { style: 'rows' } },
        { id: 'p', type: 'sponsors', options: { tiers: ['Gold'] } },
      ]),
    ).toEqual([]);
  });
});

describe('Edit site offers the new blocks and draws them in its mirror', () => {
  it('the add list of Home and Awards names them', () => {
    expect(typesOf('home')).toEqual(expect.arrayContaining(['champion-card', 'trophy', 'bracket']));
    expect(typesOf('awards')).toEqual(expect.arrayContaining(['champion-card', 'trophy']));
    expect(optionFields.trophy.map((f) => f.option)).toEqual(['title', 'style']);
  });
  it('the mirror draws each from the real data', () => {
    const frame = (block: { readonly id: string }, _: number, drawn: unknown) =>
      createElement('div', { 'data-frame': block.id }, drawn as never);
    const homeMirror = renderToStaticMarkup(
      createElement(FramedBlocks, {
        page: 'home',
        document: twoPages.pages?.home ?? defaultPages.home,
        data,
        frame,
      }),
    );
    expect(homeMirror).toMatch(/data-frame="card"><section[^]*data-block="champion-card"/);
    expect(homeMirror).toMatch(/data-frame="trophy"><section[^]*data-trophy="list"/);
    const awardsMirror = renderToStaticMarkup(
      createElement(FramedBlocks, {
        page: 'awards',
        document: twoPages.pages?.awards ?? defaultPages.awards,
        data: { awardWeeks: [], champions },
        frame,
      }),
    );
    expect(awardsMirror).toContain('data-trophy="banner-wall"');
    expect(awardsMirror).toContain('data-block="champion-card"');
  });
});
