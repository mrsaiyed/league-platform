// publishSitePages and readSiteDraft on a stand-in store (Edit site, step 2.308).
import { pageOf, startingDesignWith } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import { leagueId, memoryLeagues, ownerId } from '../memory-leagues.test-helper.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { publishSitePages } from './publish-site-pages.ts';
import { readSiteDraft } from './read-site-draft.ts';
import { saveSitePages } from './save-site-pages.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const red = startingDesignWith('crest', { primary: '#b00020' });
const draft = {
  version: 1 as const,
  pages: {
    home: {
      sections: [
        { id: 'awards', type: 'awards' as const, options: {} },
        { id: 'banner', type: 'banner' as const, options: {}, hidden: true },
      ],
    },
  },
};

async function withDraft() {
  const { db, deps } = memoryLeagues();
  await publishSiteDesign(owner, { startingDesign: 'crest', design: red, sinceRelease: 0 }, deps);
  await saveSitePages(owner, { pages: draft }, deps);
  return { db, deps };
}

describe('publishSitePages', () => {
  it('publishes the draft with the design unchanged, as a new release (T-96, C-3)', async () => {
    const { db, deps } = await withDraft();
    expect(await publishSitePages(owner, { sinceRelease: 1 }, deps)).toEqual({
      ok: true,
      value: { number: 2 },
    });
    const [first, second] = db.state.siteReleases;
    expect(first?.pages).toBeUndefined();
    expect(second).toMatchObject({ number: 2, startingDesign: 'crest', design: red, pages: draft });
    // A visitor's page leaves the hidden block out.
    expect(pageOf(second?.pages, 'home').sections.map((b) => b.id)).toEqual(['awards']);
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'leagues.publish_site_pages',
      targetId: second?.id,
    });
  });

  it('refuses when another release was published since (T-46) and a league with no site', async () => {
    const { db, deps } = await withDraft();
    expect(await publishSitePages(owner, { sinceRelease: 0 }, deps)).toMatchObject({
      error: { code: 'changed-since-read' },
    });
    expect(db.state.siteReleases).toHaveLength(1);
    expect(await publishSitePages(owner, { sinceRelease: 0 }, memoryLeagues().deps)).toMatchObject({
      error: { code: 'no-site' },
    });
  });

  it('refuses a stored draft its schema does not pass, publishing nothing (T-91)', async () => {
    const { db, deps } = await withDraft();
    if (db.state.site !== undefined) {
      db.state.site = {
        ...db.state.site,
        pagesDraft: {
          version: 1,
          pages: { home: { sections: [{ id: 'x', type: 'nope', options: {} }] } },
        },
      };
    }
    expect(await publishSitePages(owner, { sinceRelease: 1 }, deps)).toMatchObject({
      error: { code: 'draft-refused' },
    });
    expect(db.state.siteReleases).toHaveLength(1);
    // The editor draws the defaults in its place and says so.
    expect(await readSiteDraft(owner, {}, deps)).toEqual({
      ok: true,
      value: { kind: 'draft', pages: { version: 1 }, refused: true, sinceRelease: 1 },
    });
  });

  it('reads the draft and the release it started from', async () => {
    const { deps } = await withDraft();
    expect(await readSiteDraft(owner, {}, deps)).toEqual({
      ok: true,
      value: { kind: 'draft', pages: draft, refused: false, sinceRelease: 1 },
    });
    expect(await readSiteDraft(owner, {}, memoryLeagues().deps)).toEqual({
      ok: true,
      value: { kind: 'no-site' },
    });
  });
});
