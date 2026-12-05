// publishSitePages on a stand-in store (Edit site, step 2.308), and a design publish
// keeping the published pages.
import { pageOf, startingDesignWith } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant, Role } from '../../access/index.ts';
import { leagueId, memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { publishSitePages } from './publish-site-pages.ts';
import { readSiteDraft } from './read-site-draft.ts';
import { saveSitePages } from './save-site-pages.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const staff = { leagueId, accountId: staffId, requestId: 'request-2' };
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
  // The design's release made the site (version 1); the save moves it to 2.
  await saveSitePages(owner, { pages: draft, draftVersion: 1 }, deps);
  return { db, deps };
}

describe('publishSitePages', () => {
  it('publishes the draft with the design unchanged, as a new release (T-96, C-3)', async () => {
    const { db, deps } = await withDraft();
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps)).toEqual({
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
    expect(await publishSitePages(owner, { sinceRelease: 0, draftVersion: 2 }, deps)).toMatchObject(
      {
        error: { code: 'changed-since-read' },
      },
    );
    expect(db.state.siteReleases).toHaveLength(1);
    expect(
      await publishSitePages(owner, { sinceRelease: 0, draftVersion: 2 }, memoryLeagues().deps),
    ).toMatchObject({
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
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps)).toMatchObject(
      {
        error: { code: 'draft-refused' },
      },
    );
    expect(db.state.siteReleases).toHaveLength(1);
    // The editor draws the defaults in its place and says so.
    expect(await readSiteDraft(owner, {}, deps)).toEqual({
      ok: true,
      value: {
        kind: 'draft',
        pages: { version: 1 },
        refused: true,
        sinceRelease: 1,
        draftVersion: 2,
        design: red,
        startingDesign: 'crest',
        // The draft drawn (every page in its default) is what visitors see.
        unpublished: false,
      },
    });
  });

  it('refuses a draft changed since the publisher read it, publishing nothing (T-949)', async () => {
    const { db, deps } = await withDraft();
    // Someone saves another draft after the publisher's page was drawn at version 2.
    const theirs = { version: 1 as const, pages: { awards: { sections: [] } } };
    await saveSitePages(owner, { pages: theirs, draftVersion: 2 }, deps);
    const activity = db.state.activity.length;
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    expect(db.state.siteReleases).toHaveLength(1);
    expect(db.state.activity).toHaveLength(activity);
    // Drawn afresh, the publisher publishes the draft as it is now.
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 3 }, deps)).toMatchObject(
      { ok: true },
    );
    expect(db.state.siteReleases.at(-1)?.pages).toEqual(theirs);
  });

  it('lets an editor publish and refuses a scorekeeper, scheduler and registrar (P4 §4)', async () => {
    const as = async (role: Role) => {
      const made = await withDraft();
      made.db.state.grants = [
        {
          id: `grant-${role}`,
          accountId: staffId,
          role,
          scope: { type: 'league' },
          grantedByAccountId: ownerId,
          revokedAt: null,
        } satisfies Grant,
      ];
      return made;
    };
    const editor = await as('editor');
    expect(
      await publishSitePages(staff, { sinceRelease: 1, draftVersion: 2 }, editor.deps),
    ).toMatchObject({ ok: true });
    for (const role of ['scorekeeper', 'scheduler', 'registrar'] as const) {
      const { db, deps } = await as(role);
      expect(
        await publishSitePages(staff, { sinceRelease: 1, draftVersion: 2 }, deps),
        role,
      ).toMatchObject({ error: { code: 'not-allowed' } });
      expect(db.state.siteReleases).toHaveLength(1);
    }
  });

  it('refuses in an archived or suspended league, publishing nothing (U-9)', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps } = await withDraft();
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(
        await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps),
        status,
      ).toMatchObject({ error: { code: 'not-allowed' } });
      expect(db.state.siteReleases).toHaveLength(1);
    }
  });

  it('keeps the published pages when a design is published after them (0059)', async () => {
    const { db, deps } = await withDraft();
    await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps);
    const blue = startingDesignWith('crest', { primary: '#0020b0' });
    expect(
      await publishSiteDesign(
        owner,
        { startingDesign: 'crest', design: blue, sinceRelease: 2 },
        deps,
      ),
    ).toEqual({ ok: true, value: { number: 3 } });
    expect(db.state.siteReleases.at(-1)).toMatchObject({ number: 3, design: blue, pages: draft });
  });
});
