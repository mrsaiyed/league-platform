// The written shape of a league's pages (T5 §2, T-91, T-937, step 2.307).
import { describe, expect, it } from 'vitest';
import {
  blockTypes,
  defaultPages,
  mostBlocksPerPage,
  pageBlockTypes,
  pageKeys,
  pageOf,
  parsePagesDocument,
} from './site-pages.ts';

const home = (sections: unknown[]) => ({ version: 1, pages: { home: { sections } } });

describe('the pages document', () => {
  it('takes the empty document every release before this step holds, as every page in its default', () => {
    const parsed = parsePagesDocument({ version: 1 });
    expect(parsed).toEqual({ ok: true, pages: { version: 1 } });
    if (!parsed.ok) return;
    for (const page of pageKeys) expect(pageOf(parsed.pages, page)).toBe(defaultPages[page]);
  });

  it('takes every default page as a document of its own, and keeps a page that has one', () => {
    const whole = { version: 1, pages: defaultPages };
    expect(parsePagesDocument(whole).ok).toBe(true);
    const own = home([{ id: 'a', type: 'text', options: { body: 'Hello' } }]);
    const parsed = parsePagesDocument(own);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(pageOf(parsed.pages, 'home').sections).toEqual([
      { id: 'a', type: 'text', options: { body: 'Hello' } },
    ]);
    expect(pageOf(parsed.pages, 'awards')).toBe(defaultPages.awards);
  });

  it('keeps a line in any script, right-to-left text as written', () => {
    const line = 'دوري الأبطال · Cedar';
    const parsed = parsePagesDocument(
      home([{ id: 'b', type: 'banner', options: { badge: 'Season 7', line } }]),
    );
    expect(parsed.ok && pageOf(parsed.pages, 'home').sections[0]).toEqual({
      id: 'b',
      type: 'banner',
      options: { badge: 'Season 7', line },
    });
  });

  it('refuses an unknown block, an unknown option, and a block its page cannot draw (T-91)', () => {
    const refused = [
      home([{ id: 'a', type: 'no-such-block', options: {} }]),
      home([{ id: 'a', type: 'banner', options: { colour: 'red' } }]),
      home([{ id: 'a', type: 'standings', options: { layout: 'wide' } }]),
      home([{ id: 'a', type: 'recent-results', options: { count: 13 } }]),
      home([{ id: 'a', type: 'text', options: {} }]),
      home([{ id: 'a', type: 'text', options: { body: '   ' } }]),
      home([{ id: 'a', type: 'banner', options: {}, extra: true }]),
      { version: 1, pages: { awards: { sections: [{ id: 'a', type: 'banner', options: {} }] } } },
      { version: 1, pages: { contact: { sections: [] } } },
      { version: 2 },
      { version: 1, theme: 'x' },
      home([{ id: 'A b', type: 'leaders', options: {} }]),
    ];
    for (const document of refused) expect(parsePagesDocument(document).ok).toBe(false);
  });

  it('refuses two blocks with one id, too many blocks, and text past its length', () => {
    expect(
      parsePagesDocument(
        home([
          { id: 'a', type: 'leaders', options: {} },
          { id: 'a', type: 'sponsors', options: {} },
        ]),
      ).ok,
    ).toBe(false);
    const many = Array.from({ length: mostBlocksPerPage + 1 }, (_, n) => ({
      id: `l${n}`,
      type: 'leaders',
      options: {},
    }));
    expect(parsePagesDocument(home(many)).ok).toBe(false);
    expect(parsePagesDocument(home(many.slice(1))).ok).toBe(true);
    expect(
      parsePagesDocument(home([{ id: 'a', type: 'banner', options: { badge: 'x'.repeat(81) } }]))
        .ok,
    ).toBe(false);
    expect(
      parsePagesDocument(home([{ id: 'a', type: 'text', options: { body: 'x'.repeat(2001) } }])).ok,
    ).toBe(false);
  });

  it('the same block may stand more than once on a page (S-297), and every page names known types', () => {
    expect(
      parsePagesDocument(
        home([
          { id: 'a', type: 'awards', options: { cadence: 'round', latest: true } },
          { id: 'b', type: 'awards', options: { cadence: 'season' } },
        ]),
      ).ok,
    ).toBe(true);
    for (const page of pageKeys) {
      for (const type of pageBlockTypes[page]) expect(blockTypes).toContain(type);
    }
  });
  it('takes the standings and team pages, and refuses on them what they cannot draw (T-91)', () => {
    const on = (page: string, sections: unknown[]) => ({
      version: 1,
      pages: { [page]: { sections } },
    });
    expect(parsePagesDocument(on('standings', [...defaultPages.standings.sections])).ok).toBe(true);
    expect(parsePagesDocument(on('team', [...defaultPages.team.sections])).ok).toBe(true);
    expect(
      parsePagesDocument(
        on('standings', [
          { id: 't', type: 'text', options: { body: 'Ties are broken by head to head.' } },
          { id: 'standings', type: 'standings', options: { layout: 'full' } },
        ]),
      ).ok,
    ).toBe(true);
    const refused = [
      on('standings', [{ id: 's', type: 'standings', options: { layout: 'compact' } }]),
      on('standings', [{ id: 'r', type: 'recent-results', options: { count: 3 } }]),
      on('standings', [{ id: 'b', type: 'banner', options: {} }]),
      on('team', [{ id: 's', type: 'standings', options: {} }]),
      on('team', [{ id: 'g', type: 'team-games', options: { across: 'two' } }]),
      home([{ id: 'g', type: 'team-games', options: {} }]),
    ];
    for (const document of refused) expect(parsePagesDocument(document).ok).toBe(false);
  });

  it("takes the number tiles' and the matchups' options, and refuses a tile named twice or unknown", () => {
    const tiles = (show: unknown) =>
      home([{ id: 'n', type: 'headline-numbers', options: { show } }]);
    expect(parsePagesDocument(tiles(['rounds', 'teams'])).ok).toBe(true);
    expect(parsePagesDocument(tiles(['teams', 'teams'])).ok).toBe(false);
    expect(parsePagesDocument(tiles(['fans'])).ok).toBe(false);
    expect(parsePagesDocument(tiles([])).ok).toBe(false);
    expect(
      parsePagesDocument(home([{ id: 'u', type: 'upcoming', options: { count: 2 } }])).ok,
    ).toBe(true);
    expect(
      parsePagesDocument(home([{ id: 'u', type: 'upcoming', options: { count: 0 } }])).ok,
    ).toBe(false);
  });
});
