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
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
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
import { TrophyBlock } from './trophy/trophy-block.tsx';
import { TrophyMount } from './trophy/trophy-mount.tsx';
import type { TrophySceneInput } from './trophy/trophy-scene-types.ts';
import type { LeagueMark } from '../awards-pages/index.ts';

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

const mark = {
  name: 'Harbor City League',
  crest: '/harbor-city/logos/00000000000000000000000000000001',
};

const data: HomeBlockData = {
  name: 'Harbor City League',
  leagueMark: mark,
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
    { name: 'Cedar Bakery', link: null, tier: 'Gold', divisionName: null, logo: null },
    { name: 'Dock Hardware', link: null, tier: 'Silver', divisionName: null, logo: null },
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
    createElement(AwardsBlocks, {
      page,
      data: { awardWeeks: [], champions: list, leagueMark: mark },
    }),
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
    expect(onHome).toContain('data-champion-plate=""');
    expect(onHome).toContain('data-trophy="list"');
    expect(onHome).toContain('Harbor Champions');
    const onAwards = awards(twoPages.pages?.awards ?? defaultPages.awards);
    expect(onAwards).toContain('data-trophy="banner-wall"');
    expect(onAwards).toContain('data-champion-plate=""');
  });

  it('the card shows the newest champion, or the season the admin named: team, season, captain, roster', () => {
    const newest = home(twoPages.pages?.home ?? defaultPages.home);
    const card = newest.slice(newest.indexOf('data-champion-plate=""'));
    expect(card).toContain('data-season="fall-2026"');
    expect(newest).toContain('Fall 2026');
    expect(card).toContain('Harbor Hawks');
    expect(card).toMatch(/Ana Captain<span class="champion-card-captain" data-captain="">/);
    expect(card).toContain('Ben Player');
    const named = awards(twoPages.pages?.awards ?? defaultPages.awards);
    const plate = named.slice(named.indexOf('data-champion-plate=""'));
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

  it('a trophy with no style chosen, as Edit site adds it, hangs as banners (S-323)', () => {
    const added = parsed({
      version: 1,
      pages: { awards: pageWith([{ id: 't', type: 'trophy', options: {} }]) },
    }).pages?.awards;
    const drawn = awards(added ?? defaultPages.awards);
    expect(drawn).toContain('data-trophy="banner-wall"');
    expect(drawn).not.toContain('data-trophy="list"');
  });

  it('the 3D trophy (step 2.310): its stage, the plates as plain cards oldest first, a list for a screen reader, its metal', () => {
    const page = parsed({
      version: 1,
      pages: {
        awards: pageWith([
          {
            id: 't',
            type: 'trophy',
            options: { style: '3d', metal: 'silver', title: 'Harbor City League Champions' },
          },
        ]),
      },
    }).pages?.awards;
    const drawn = awards(page ?? defaultPages.awards);
    expect(drawn).toContain('data-trophy="3d"');
    expect(drawn).toContain('data-metal="silver"');
    expect(drawn).toContain('--trophy-accent:#c4c9d0');
    expect(drawn).toContain('Harbor City League Champions');
    expect(drawn).toContain('<canvas class="trophy-canvas" aria-hidden="true"');
    expect(drawn).toContain('data-trophy-mount=""');
    const plates = [...drawn.matchAll(/class="trophy-card" data-season="([^"]+)"/g)].map(
      (m) => m[1],
    );
    expect(plates).toEqual(['spring-2026', 'fall-2026']);
    const list = drawn.slice(drawn.indexOf('data-trophy-list'));
    expect(list).toContain('<li dir="auto">Bay Owls Spring 2026, Captain: Cy Owl</li>');
    // The look of the old site's trophy (step 2.349): the heading centred in small spaced
    // capitals (its own wrapper, the league's stylesheet), the turn arrows thin chevrons
    // drawn as icons with the same accessible names, the plaque carrying the league's name
    // over its title.
    expect(drawn).toContain('class="trophy-3d-section" data-trophy-heading="centred"');
    expect(drawn).toMatch(
      /<button[^>]*data-turn="-1"[^>]*aria-label="Turn the trophy left"[^>]*><svg[^>]*aria-hidden="true"[^>]*><path d="M15 5l-7 7 7 7"/,
    );
    expect(drawn).toMatch(
      /<button[^>]*data-turn="1"[^>]*aria-label="Turn the trophy right"[^>]*><svg[^>]*aria-hidden="true"[^>]*><path d="M9 5l7 7-7 7"/,
    );
    expect(drawn).not.toContain('‹');
    expect(drawn).not.toContain('›');
    expect(list).toContain('Harbor Hawks Fall 2026, Captain: Ana Captain, Ben Player');
    // No style or metal: brass, the real plates' colour (S-401).
    const plain = parsed({
      version: 1,
      pages: { awards: pageWith([{ id: 't', type: 'trophy', options: { style: '3d' } }]) },
    }).pages?.awards;
    expect(awards(plain ?? defaultPages.awards)).toContain('data-metal="brass"');
  });

  it("the 3D trophy hands its drawing the league's name over the title and its logo address (step 2.349, S-403)", () => {
    type Node = { type?: unknown; props?: { input?: TrophySceneInput; children?: unknown } };
    // Walk the element tree, calling each plain component to see what it draws.
    const find = (node: unknown): TrophySceneInput | undefined => {
      if (typeof node !== 'object' || node === null) return undefined;
      const el = node as Node;
      if (el.type === TrophyMount) return el.props?.input;
      const kids =
        typeof el.type === 'function'
          ? [(el.type as (props: unknown) => unknown)(el.props)]
          : [el.props?.children].flat(Infinity);
      for (const kid of kids) {
        const found = find(kid);
        if (found !== undefined) return found;
      }
      return undefined;
    };
    const inputOf = (league: LeagueMark) =>
      find(TrophyBlock({ options: { style: '3d', metal: 'brass' }, champions, league }));
    const kept = inputOf(mark);
    expect(kept?.plaque).toEqual(['Harbor City League', 'Champions']);
    expect(kept?.logo).toBe(mark.crest);
    // A league with no logo: the name alone, no picture.
    const none = inputOf({ name: 'Harbor City League', crest: null });
    expect(none?.plaque).toEqual(['Harbor City League', 'Champions']);
    expect(none?.logo).toBeNull();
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

  it("the reigning champion is the newest season's, never the first by name (2.316 fix 1)", async () => {
    // Seasons with no dates come in the picker's order, which then falls to the name: the
    // older season first here. The league's current season is the newest all the same.
    const won = (team: string): SeasonHonour[] => [
      {
        typeName: 'Championship',
        winners: [{ ...champions[0]!.team, text: team }],
      },
    ];
    const honoursOf = async (_: string, id: string) =>
      id === 'old' ? won('Harbor Lynx') : won('Hilltop Foxes');
    const byName = [
      { id: 'old', slug: 'practice1', name: 'Practice Season 1', isCurrent: false },
      { id: 'new', slug: 'practice2', name: 'Practice Season 2', isCurrent: true },
    ];
    const read = await championsOf('league', byName, honoursOf);
    expect(read.map((c) => c.team.text)).toEqual(['Hilltop Foxes', 'Harbor Lynx']);
    // The older season last by name changes nothing.
    const renamed = [
      { id: 'new', slug: 'b', name: 'B season', isCurrent: true },
      { id: 'old', slug: 'z', name: 'Z season', isCurrent: false },
    ];
    expect((await championsOf('league', renamed, honoursOf))[0]?.team.text).toBe('Hilltop Foxes');
    // Drawn: the banner's plate names the newest season's champion.
    const plated = parsed({
      version: 1,
      pages: { home: pageWith([{ id: 'b', type: 'banner', options: { champion: true } }]) },
    }).pages?.home;
    const drawn = home(plated ?? defaultPages.home, { champions: read });
    const plate = drawn.slice(drawn.indexOf('data-reigning-champions=""'));
    expect(plate).toContain('Hilltop Foxes');
    expect(plate).not.toContain('Harbor Lynx');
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
  it('a sponsor’s logo is drawn beside its name, in a tier block too (step 2.323)', () => {
    const logo = '/harbor-city/logos/01900000-0000-7000-8000-000000000999';
    const [first, second] = data.sponsors;
    if (first === undefined || second === undefined) throw new Error('no sponsors');
    const drawn = home(
      parsed({
        version: 1,
        pages: { home: pageWith([{ id: 's', type: 'sponsors', options: { tiers: ['Gold'] } }]) },
      }).pages?.home ?? defaultPages.home,
      {
        sponsors: [
          { ...first, logo, link: 'https://example.invalid/bakery' },
          { ...second, logo: '/harbor-city/logos/01900000-0000-7000-8000-000000000998' },
        ],
      },
    );
    // The picture inside the link, its name the link's text; the other tier's is not drawn.
    expect(drawn).toMatch(
      new RegExp(
        `<a class="sponsor-name" dir="auto" href="https://example.invalid/bakery"[^>]*><img class="sponsor-logo" src="${logo}" alt="" width="48" height="48" loading="lazy" data-sponsor-logo=""/>Cedar Bakery</a>`,
      ),
    );
    expect(drawn).not.toContain('000000000998');
    // No logo kept: no picture at all.
    expect(home(defaultPages.home, { sponsors: data.sponsors })).not.toContain('sponsor-logo');
  });
  it('sponsors are a row of cards, name and tier, never a bulleted list (2.316 fix 1)', () => {
    const drawn = home(
      parsed({
        version: 1,
        pages: { home: pageWith([{ id: 's', type: 'sponsors', options: {} }]) },
      }).pages?.home ?? defaultPages.home,
      { sponsors: data.sponsors },
    );
    expect(drawn).toMatch(/<ul class="sponsor-list sponsor-cards" data-sponsors="home">/);
    expect(drawn).toMatch(
      /<li class="sponsor-item sponsor-card" data-sponsor=""><span class="sponsor-name" dir="auto">Cedar Bakery<\/span> <span class="sponsor-tier"/,
    );
    const stylesheet = readFileSync(
      fileURLToPath(new URL('../../app/[league]/league-site.css', import.meta.url)),
      'utf8',
    );
    const cards = /\n\.sponsor-cards \{([^}]*)\}/.exec(stylesheet)?.[1] ?? '';
    expect(cards).toContain('display: grid');
    expect(cards).toContain('list-style: none');
    expect(/\n\.sponsor-card \{([^}]*)\}/.exec(stylesheet)?.[1]).toContain('border: 1px solid');
  });
});

describe('an unknown block or option is refused (T-91)', () => {
  const on = (page: string, sections: unknown[]) =>
    refused({ version: 1, pages: { [page]: pageWith(sections) } });
  it.each([
    [
      'a trophy metal it does not know',
      'home',
      { id: 't', type: 'trophy', options: { style: '3d', metal: 'platinum' } },
    ],
    [
      'a trophy option it does not know',
      'home',
      { id: 't', type: 'trophy', options: { shape: 'cup' } },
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
    expect(optionFields.trophy.map((f) => f.option)).toEqual(['title', 'style', 'metal']);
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
    expect(homeMirror).toMatch(/data-frame="card"><section[^]*data-champion-plate=""/);
    expect(homeMirror).toMatch(/data-frame="trophy"><section[^]*data-trophy="list"/);
    const awardsMirror = renderToStaticMarkup(
      createElement(FramedBlocks, {
        page: 'awards',
        document: twoPages.pages?.awards ?? defaultPages.awards,
        data: { awardWeeks: [], champions, leagueMark: mark },
        frame,
      }),
    );
    expect(awardsMirror).toContain('data-trophy="banner-wall"');
    expect(awardsMirror).toContain('data-champion-plate=""');
  });
});

// Step 2.316: the blocks drawn as the old site draws them (cards, not bare lists).
describe('drawn as cards, not bare lists (step 2.316)', () => {
  const blockPage = (sections: unknown[]) =>
    parsed({ version: 1, pages: { home: pageWith(sections) } }).pages?.home ?? defaultPages.home;
  const stylesheet = readFileSync(
    fileURLToPath(new URL('../../app/[league]/league-site.css', import.meta.url)),
    'utf8',
  );
  // Every rule of the site's stylesheet that names the selector (alone or in a group).
  const rule = (selector: string) =>
    stylesheet
      .split('}')
      .filter((body) =>
        body
          .split('{')[0]
          ?.split(',')
          .some((s) => s.trim() === selector),
      )
      .join('}');

  it('the bracket: a game card per slot, both teams, the score once played, the winner marked', () => {
    const played = {
      view: {
        layout: [
          { round: 1, position: 1, gameId: 'g1', home: {}, away: {} },
          { round: 1, position: 2, gameId: 'g2', home: {}, away: {} },
          { round: 2, position: 1, gameId: 'g3', home: {}, away: {} },
        ],
        filled: [
          { slotId: '1-1', home: 't1', away: 't4', winner: 't1' },
          { slotId: '1-2', home: 't2', away: 't3', winner: 't3' },
          { slotId: '2-1', home: 't1', away: 't3', winner: null },
        ],
        games: [
          {
            id: 'g1',
            status: 'final',
            homeTeamId: 't1',
            awayTeamId: 't4',
            homeScore: 62,
            awayScore: 60,
          },
          {
            id: 'g2',
            status: 'final',
            homeTeamId: 't2',
            awayTeamId: 't3',
            homeScore: 40,
            awayScore: 44,
          },
          {
            id: 'g3',
            status: 'scheduled',
            homeTeamId: 't1',
            awayTeamId: 't3',
            homeScore: null,
            awayScore: null,
          },
        ],
        waitingAfterReopen: [],
      },
      teams: [
        { id: 't1', name: 'Harbor Hawks' },
        { id: 't2', name: 'Bay Owls' },
        { id: 't3', name: 'Dock Foxes' },
        { id: 't4', name: 'Cape Gulls' },
      ],
    } as unknown as PublicBracket;
    const drawn = home(blockPage([{ id: 'bracket', type: 'bracket', options: {} }]), {
      bracket: played,
    });
    // Two columns: the semifinals, then the final they feed.
    expect(drawn.match(/data-bracket-round="/g)).toHaveLength(2);
    expect(drawn.match(/class="bracket-game"/g)).toHaveLength(3);
    expect(drawn.match(/data-bracket-score=""/g)).toHaveLength(4);
    expect(drawn).toMatch(
      /data-bracket-side="home" data-won=""><span[^>]*>Harbor Hawks<\/span><span[^>]*>62</,
    );
    expect(drawn).toMatch(/<span[^>]*>Cape Gulls<\/span><span[^>]*>60</);
    // The final is not played: its teams, no score, no winner.
    const final = drawn.slice(drawn.indexOf('data-bracket-slot="2-1"'));
    expect(final).not.toContain('data-bracket-score');
    expect(final).not.toContain('data-won');
    // Not a sentence: no "v" between the names.
    expect(drawn).not.toContain(' v ');
    expect(rule('.public-bracket')).toContain('display: grid');
  });

  it("the season's awards: a card per award, each with its mark, the champion's roster as a grid", () => {
    const honours: SeasonHonour[] = [
      {
        typeName: 'Championship',
        winners: [
          {
            kind: 'team',
            text: 'Harbor Hawks',
            roster: { shared: true, lines: [line('e1', 'captain', 'Ana Captain', '7')] },
          },
        ],
      },
      { typeName: 'Most Valuable Player', winners: [{ kind: 'person', text: 'Ben Player' }] },
      { typeName: 'Scoring Leader', winners: [{ kind: 'person', text: 'Cy Owl' }] },
      { typeName: 'Playoffs MVP', winners: [{ kind: 'not-shown' }] },
      { typeName: 'Defensive Player of the Year', winners: [{ kind: 'person', text: 'Di Hawk' }] },
      { typeName: 'Spirit Award', winners: [{ kind: 'person', text: 'Ed Gull' }] },
    ];
    const drawn = home(
      blockPage([{ id: 'season-awards', type: 'awards', options: { cadence: 'season' } }]),
      { honours },
    );
    const marks = [...drawn.matchAll(/data-award-card="([a-z]+)"/g)].map((m) => m[1]);
    expect(marks).toEqual(['trophy', 'star', 'chart', 'ball', 'shield', 'medal']);
    expect(drawn.match(/class="award-mark"/g)).toHaveLength(6);
    expect(drawn).toContain('data-award-cards="season"');
    expect(drawn).toContain('<ul class="champion-roster" data-champion-roster="grid">');
    expect(drawn).toContain('Name not shown');
    // The roster's list draws no bullets: a grid of names.
    expect(rule('.champion-roster')).toContain('list-style: none');
    expect(rule('.champion-roster')).toContain('display: grid');
    expect(stylesheet).toMatch(
      /\.award-cards,\n\.league-site \.awards-list \{\n {2}display: grid;/,
    );
  });

  it("the champion card is a card with the trophy mark; the week's awards are cards with marks", () => {
    const drawn = home(
      blockPage([
        { id: 'champion', type: 'champion-card', options: {} },
        { id: 'week', type: 'awards', options: { cadence: 'round', latest: true } },
      ]),
      {
        awardWeeks: [
          {
            roundNumber: 6,
            roundLabel: null,
            awards: [
              { typeName: 'Character Award', winners: [{ kind: 'person', text: 'Fa Owl' }] },
            ],
          },
        ],
      },
    );
    const plate = drawn.slice(drawn.indexOf('data-champion-plate=""'));
    expect(plate).toMatch(
      /^data-champion-plate=""[^>]*><article class="award-card" data-award-card="trophy"><svg/,
    );
    expect(drawn).toMatch(
      /<div class="awards-item award-card"><dt dir="auto"><svg class="award-mark" data-award-mark="medal"/,
    );
  });

  it('the trophy hangs as banners: season and champion, no roster list', () => {
    const drawn = home(
      blockPage([{ id: 'trophy', type: 'trophy', options: { style: 'banner-wall' } }]),
    );
    expect(drawn.match(/<li class="trophy-banner"/g)).toHaveLength(2);
    expect(drawn).toMatch(
      /class="trophy-banner"[^>]*><svg class="award-mark" data-award-mark="trophy"/,
    );
    expect(drawn).not.toContain('champion-roster');
    expect(drawn).toContain('Ana Captain');
    expect(rule('.trophy-banner')).toContain('clip-path');
  });

  it('the banner names the reigning champions when the admin turns its plate on', () => {
    const on = home(blockPage([{ id: 'banner', type: 'banner', options: { champion: true } }]));
    expect(on).toMatch(
      /data-reigning-champions=""><span[^>]*>Reigning champions<\/span> <span[^>]*>Harbor Hawks</,
    );
    const off = home(blockPage([{ id: 'banner', type: 'banner', options: {} }]));
    expect(off).not.toContain('data-reigning-champions');
    const none = home(blockPage([{ id: 'banner', type: 'banner', options: { champion: true } }]), {
      champions: [],
    });
    expect(none).not.toContain('data-reigning-champions');
  });
});
