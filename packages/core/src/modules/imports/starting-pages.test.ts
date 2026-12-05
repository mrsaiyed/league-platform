// Step 2.309: the starting Home and Awards pages are the old site's order, pass the same
// schema and size cap as Edit site's save, take the export's hero_badge and season_tag, and
// are written only where the draft does not hold the page yet (T-950).
import { pageOf, pagesDocumentMostBytes, parsePagesDocument } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { planSiteTexts } from './plan-site-texts.ts';
import { placeStartingPages, publishStartingPagesOf, startingPages } from './starting-pages.ts';

const seasons = [
  { id: 's1', name: 'Spring 2026', current: false },
  { id: 's2', name: 'Fall 2026', current: true },
];
let n = 0;
const text = (key: string, value: string, seasonId: string | null) => ({
  id: `row-${(n += 1)}`,
  key,
  value,
  seasonId,
});

describe('the starting pages (step 2.309)', () => {
  it("lays out Home and Awards in the old site's order, valid and small", () => {
    const plan = planSiteTexts(
      [
        text('hero_badge', 'An older badge', 's1'),
        text('hero_badge', 'Season Two', 's2'),
        text('season_tag', 'سطر الموسم', 's2'),
      ],
      seasons,
    );
    expect(plan.banner).toEqual([
      { field: 'badge', key: 'hero_badge', season: 'Fall 2026', value: 'Season Two' },
      { field: 'line', key: 'season_tag', season: 'Fall 2026', value: 'سطر الموسم' },
    ]);
    // Placed keys are not listed as left behind; the older season's row is not used.
    expect(plan.left.map((l) => l.key)).toEqual([]);
    expect(plan.notUsedRowIds).toHaveLength(1);
    const pages = startingPages(plan.banner);
    const document = { version: 1 as const, pages };
    const parsed = parsePagesDocument(document);
    expect(parsed.ok).toBe(true);
    expect(new TextEncoder().encode(JSON.stringify(document)).length).toBeLessThan(
      pagesDocumentMostBytes,
    );
    expect(pageOf(document, 'home').sections.map((s) => s.id)).toEqual([
      'banner',
      'numbers',
      'results',
      'standings',
      'bracket',
      'week-awards',
      'season-awards',
      'trophy',
      'sponsors',
    ]);
    // The trophy where the old site had it, last of the shown blocks (fix round 1 of 2.313).
    expect(pageOf(document, 'home').sections.find((s) => s.id === 'trophy')).toEqual({
      id: 'trophy',
      type: 'trophy',
      options: { style: 'banner-wall' },
    });
    expect(pages.home.sections[0]).toEqual({
      id: 'banner',
      type: 'banner',
      options: { badge: 'Season Two', line: 'سطر الموسم', champion: true },
    });
    expect(pages.awards.sections.map((s) => [s.type, s.options])).toEqual([
      ['awards', { cadence: 'round' }],
      ['awards', { cadence: 'season' }],
    ]);
  });

  it('gives the default banner when the export has no badge or line', () => {
    expect(startingPages([]).home.sections[0]).toEqual({
      id: 'banner',
      type: 'banner',
      options: { champion: true },
    });
  });

  it('puts the old site’s saying in the banner, its English under it, by the first key that gives one (2.317, S-322)', () => {
    const plan = planSiteTexts(
      [
        text('hero_badge', 'Season Two', 's2'),
        text('season_tag', 'Nov 7 – Mar 6', 's2'),
        text('tagline', 'A later key, not used', 's2'),
        text('hero_line', 'أفضل الأعمال المختلقة', 's2'),
        text('hero_line_en', '“The best made-up deeds.”', 's2'),
      ],
      seasons,
    );
    expect(plan.banner.map((b) => [b.field, b.key])).toEqual([
      ['badge', 'hero_badge'],
      ['line', 'season_tag'],
      ['saying', 'hero_line'],
      ['sayingEnglish', 'hero_line_en'],
    ]);
    expect(plan.left).toEqual([]);
    expect(plan.notUsedRowIds).toHaveLength(1);
    const pages = startingPages(plan.banner);
    expect(parsePagesDocument({ version: 1, pages }).ok).toBe(true);
    // The saying is the text under the title, its English the line under that.
    expect(pages.home.sections[0]?.options).toEqual({
      badge: 'Season Two',
      champion: true,
      text: 'أفضل الأعمال المختلقة',
      line: '“The best made-up deeds.”',
    });
    // With no English, the season tag stays the line.
    const noEnglish = plan.banner.filter((b) => b.field !== 'sayingEnglish');
    expect(startingPages(noEnglish).home.sections[0]?.options).toEqual({
      badge: 'Season Two',
      champion: true,
      text: 'أفضل الأعمال المختلقة',
      line: 'Nov 7 – Mar 6',
    });
  });

  it('never places a badge too long for the banner, nor JSON: it is listed unusable', () => {
    const plan = planSiteTexts(
      [text('hero_badge', 'x'.repeat(81), 's2'), text('season_tag', '{"a":1}', 's2')],
      seasons,
    );
    expect(plan.banner).toEqual([]);
    expect(plan.unusable.map((u) => [u.field, u.why])).toEqual([
      ['badge', 'too-long'],
      ['line', 'json'],
    ]);
  });

  it('writes only a page the draft does not hold yet (T-950)', () => {
    const starting = startingPages([]);
    const first = placeStartingPages({ version: 1 }, starting);
    expect(first.outcomes.map((o) => o.outcome)).toEqual(['written', 'written']);
    expect(first.next?.pages?.home).toEqual(starting.home);

    const edited = {
      version: 1 as const,
      pages: {
        home: { sections: [{ id: 'banner', type: 'banner' as const, options: {} }] },
        awards: starting.awards,
        standings: { sections: [] },
      },
    };
    const again = placeStartingPages(edited, starting);
    expect(again.outcomes.map((o) => o.outcome)).toEqual(['kept-yours', 'already']);
    expect(again.next).toBeUndefined();

    const onlyStandings = { version: 1 as const, pages: { standings: { sections: [] } } };
    const partly = placeStartingPages(onlyStandings, starting);
    expect(partly.next?.pages).toEqual({ standings: { sections: [] }, ...starting });

    // Read back from the database the keys come in jsonb's order: still the same page.
    const reordered = JSON.parse(
      JSON.stringify(starting.awards).replace(
        /"id":("[^"]*"),"type":("[^"]*")/g,
        '"type":$2,"id":$1',
      ),
    ) as typeof starting.awards;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(starting.awards));
    const reread = placeStartingPages(
      { version: 1, pages: { ...starting, awards: reordered } },
      starting,
    );
    expect(reread.outcomes.map((o) => o.outcome)).toEqual(['already', 'already']);

    // A stored draft that does not parse is never written over.
    const unreadable = placeStartingPages(undefined, starting);
    expect(unreadable.next).toBeUndefined();
    expect(unreadable.outcomes.map((o) => o.outcome)).toEqual(['kept-yours', 'kept-yours']);
  });

  it('publishes only while no person has shaped the site’s pages (T-956)', () => {
    const starting = startingPages([
      { field: 'badge', key: 'hero_badge', season: null, value: 'B' },
    ]);
    const placed = { version: 1, pages: starting };
    // Never published: no pages in the latest release, or an empty pages document.
    expect(publishStartingPagesOf(placed, null, starting)).toBe('publish');
    expect(publishStartingPagesOf(placed, { version: 1 }, starting)).toBe('publish');
    expect(publishStartingPagesOf(placed, { version: 1, pages: {} }, starting)).toBe('publish');
    // As read back from jsonb, keys reordered: still the transfer's own pages.
    const reread = JSON.parse(
      JSON.stringify(placed).replace(/"id":("[^"]*"),"type":("[^"]*")/g, '"type":$2,"id":$1'),
    ) as unknown;
    expect(publishStartingPagesOf(reread, null, starting)).toBe('publish');
    // Already published by an earlier run: not published again.
    expect(publishStartingPagesOf(placed, reread, starting)).toBe('already-published');
    // A person edited a page in the draft, or saved another page: never published.
    const edited = {
      version: 1,
      pages: { ...starting, awards: { sections: starting.awards.sections.slice(1) } },
    };
    expect(publishStartingPagesOf(edited, null, starting)).toBe('not-yours-to-publish');
    const more = { version: 1, pages: { ...starting, standings: { sections: [] } } };
    expect(publishStartingPagesOf(more, null, starting)).toBe('not-yours-to-publish');
    // A person published pages of their own: never published over.
    const theirs = { version: 1, pages: { home: { sections: [] } } };
    expect(publishStartingPagesOf(placed, theirs, starting)).toBe('not-yours-to-publish');
    // A draft or release that does not parse: never published.
    expect(publishStartingPagesOf({ nonsense: true }, null, starting)).toBe('not-yours-to-publish');
    expect(publishStartingPagesOf(placed, { nonsense: true }, starting)).toBe(
      'not-yours-to-publish',
    );
  });
});
