// Step 2.311 part a: the kinds' starting pages, and where they go in a draft: a page the
// draft lacks is written, a page still as a kind started it is replaced (another kind, or
// every page back in its default for "I'll set it all myself"), a page the owner changed is
// kept. The write itself (readSiteDraft, saveSitePages) is run by the set-up's test
// (apps/web, run-setup-step.test.ts) and the simulated association (packages/database).
import {
  pagesDocumentMostBytes,
  parsePagesDocument,
  startingPageSets,
  type PagesDocument,
} from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { placePresetPages, startingPagesOf } from './starting-pages.ts';

const types = (doc: PagesDocument | undefined, page: 'home' | 'awards') =>
  doc?.pages?.[page]?.sections.filter((b) => b.hidden !== true).map((b) => b.type);

describe("a kind's starting pages (step 2.311)", () => {
  it('every set passes the save schema and size cap', () => {
    for (const set of startingPageSets) {
      const doc = { version: 1 as const, pages: startingPagesOf(set) };
      expect(parsePagesDocument(doc).ok).toBe(true);
      expect(JSON.stringify(doc).length).toBeLessThan(pagesDocumentMostBytes);
    }
  });

  it('the association starts with the schedule and the district standings first', () => {
    const home = startingPagesOf('association').home?.sections.filter((b) => b.hidden !== true);
    expect(home?.map((b) => b.type)).toEqual([
      'banner',
      'upcoming',
      'standings',
      'bracket',
      'recent-results',
      'sponsors',
    ]);
    expect(home?.[2]?.options).toEqual({ layout: 'full' });
  });

  it('writes a set into an empty draft, changes it with the kind, and back to defaults', () => {
    const rec = placePresetPages({ version: 1 }, 'recreational');
    expect(types(rec, 'home')).toEqual([
      'banner',
      'headline-numbers',
      'champion-card',
      'recent-results',
      'standings',
      'bracket',
      'awards',
      'awards',
      'trophy',
      'sponsors',
    ]);
    expect(types(rec, 'awards')).toEqual(['champion-card', 'awards', 'awards']);
    expect(placePresetPages(rec, 'recreational')).toBeUndefined();
    const school = placePresetPages(rec, 'association');
    expect(types(school, 'home')?.[1]).toBe('upcoming');
    expect(school?.pages?.awards).toBeUndefined();
    expect(placePresetPages(school, null)).toEqual({ version: 1, pages: {} });
    expect(placePresetPages({ version: 1 }, null)).toBeUndefined();
  });

  it('keeps a page the owner changed, and never writes over a draft that does not parse', () => {
    const rec = { version: 1 as const, pages: startingPagesOf('recreational') };
    const home = rec.pages.home;
    if (home === undefined) throw new Error('no home');
    const edited = {
      version: 1 as const,
      pages: { ...rec.pages, home: { sections: home.sections.slice(1) } },
    };
    const next = placePresetPages(edited, 'association');
    expect(next?.pages?.home).toEqual(edited.pages.home);
    expect(next?.pages?.awards).toBeUndefined();
    expect(placePresetPages(undefined, 'association')).toBeUndefined();
    // Read back from the database, a block's keys come in jsonb's order, not ours: still the
    // rec pages untouched, so another kind replaces them.
    const reordered = JSON.parse(
      JSON.stringify(rec).replace(/"id":("[^"]*"),"type":("[^"]*")/g, '"type":$2,"id":$1'),
    ) as PagesDocument;
    expect(JSON.stringify(reordered)).not.toBe(JSON.stringify(rec));
    expect(placePresetPages(reordered, 'association')?.pages).toEqual(
      startingPagesOf('association'),
    );
  });
});
