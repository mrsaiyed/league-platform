// restoreSiteReleaseToDraft and listSiteReleases on a stand-in store (Edit site's History,
// step 2.324, T-972, S-329): a release copied into the draft, never published by itself.
import { startingDesignWith } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant, Role } from '../../access/index.ts';
import { leagueId, memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { listSiteReleases } from './list-site-releases.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { publishSitePages } from './publish-site-pages.ts';
import { readSiteDraft } from './read-site-draft.ts';
import { restoreSiteReleaseToDraft } from './restore-site-release-to-draft.ts';
import { saveSiteDesignDraft } from './save-site-design-draft.ts';
import { saveSitePages } from './save-site-pages.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const staff = { leagueId, accountId: staffId, requestId: 'request-2' };
const red = startingDesignWith('crest', { primary: '#b00020' });
const blue = startingDesignWith('association', { primary: '#0020b0' });
const first = {
  version: 1 as const,
  pages: { home: { sections: [{ id: 'first', type: 'awards' as const, options: {} }] } },
};
const second = {
  version: 1 as const,
  pages: { home: { sections: [{ id: 'second', type: 'banner' as const, options: {} }] } },
};

/** Release 1 (red, no pages), release 2 (red, the first pages), release 3 (blue, second). */
async function threeReleases() {
  const { db, deps } = memoryLeagues();
  await publishSiteDesign(owner, { startingDesign: 'crest', design: red, sinceRelease: 0 }, deps);
  await saveSitePages(owner, { pages: first, draftVersion: 1 }, deps);
  await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps);
  await saveSitePages(owner, { pages: second, draftVersion: 3 }, deps);
  await saveSiteDesignDraft(
    owner,
    { startingDesign: 'association', design: blue, draftVersion: 4 },
    deps,
  );
  await publishSitePages(owner, { sinceRelease: 2, draftVersion: 5 }, deps);
  return { db, deps, version: 6 };
}

describe('restoreSiteReleaseToDraft', () => {
  it('copies a release into the draft, publishes nothing, and Publish makes it live (C-3)', async () => {
    const { db, deps, version } = await threeReleases();
    const before = await readSiteDraft(owner, {}, deps);
    expect(before).toMatchObject({ value: { unpublished: false } });
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 2, draftVersion: version }, deps),
    ).toEqual({ ok: true, value: { number: 2 } });
    expect(db.state.siteReleases).toHaveLength(3);
    expect(db.state.site).toMatchObject({
      startingDesign: 'crest',
      designDraft: red,
      pagesDraft: first,
      version: version + 1,
    });
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'leagues.restore_site_release_to_draft',
      details: { number: 2 },
    });
    // The editor draws the restored draft and says it is not published.
    expect(await readSiteDraft(owner, {}, deps)).toMatchObject({
      value: { pages: first, design: red, startingDesign: 'crest', unpublished: true },
    });
    expect(
      await publishSitePages(owner, { sinceRelease: 3, draftVersion: version + 1 }, deps),
    ).toEqual({ ok: true, value: { number: 4 } });
    expect(db.state.siteReleases.at(-1)).toMatchObject({ number: 4, design: red, pages: first });
    expect(await readSiteDraft(owner, {}, deps)).toMatchObject({ value: { unpublished: false } });
  });

  it('restores a release of a design alone as every page in its default', async () => {
    const { db, deps, version } = await threeReleases();
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 1, draftVersion: version }, deps),
    ).toMatchObject({ ok: true });
    expect(db.state.site).toMatchObject({ pagesDraft: { version: 1 }, designDraft: red });
  });

  it('refuses a draft changed since, a release that is not there, and one its schema refuses', async () => {
    const { db, deps, version } = await threeReleases();
    const activity = db.state.activity.length;
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 2, draftVersion: version - 1 }, deps),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 9, draftVersion: version }, deps),
    ).toEqual({ ok: false, error: { code: 'no-release' } });
    const broken = db.state.siteReleases[1];
    if (broken !== undefined) {
      db.state.siteReleases[1] = {
        ...broken,
        pages: { version: 1, pages: { home: 'x' } } as never,
      };
    }
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 2, draftVersion: version }, deps),
    ).toEqual({ ok: false, error: { code: 'release-refused' } });
    expect(db.state.site).toMatchObject({ pagesDraft: second, designDraft: blue, version });
    expect(db.state.activity).toHaveLength(activity);
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 1, draftVersion: 1 }, memoryLeagues().deps),
    ).toEqual({ ok: false, error: { code: 'no-site' } });
  });

  it('lets an editor restore and list, and refuses a scorekeeper, scheduler and registrar', async () => {
    const as = async (role: Role) => {
      const made = await threeReleases();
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
    expect(await listSiteReleases(staff, {}, editor.deps)).toMatchObject({ ok: true });
    expect(
      await restoreSiteReleaseToDraft(
        staff,
        { number: 2, draftVersion: editor.version },
        editor.deps,
      ),
    ).toMatchObject({ ok: true });
    for (const role of ['scorekeeper', 'scheduler', 'registrar'] as const) {
      const { db, deps, version } = await as(role);
      expect(await listSiteReleases(staff, {}, deps), role).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(
        await restoreSiteReleaseToDraft(staff, { number: 2, draftVersion: version }, deps),
        role,
      ).toMatchObject({ error: { code: 'not-allowed' } });
      expect(db.state.site).toMatchObject({ pagesDraft: second, version });
    }
  });

  it('refuses in an archived or suspended league, which still lists its History (U-9, S-308)', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps, version } = await threeReleases();
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(
        await restoreSiteReleaseToDraft(owner, { number: 2, draftVersion: version }, deps),
        status,
      ).toMatchObject({ error: { code: 'not-allowed' } });
      expect(db.state.site).toMatchObject({ pagesDraft: second, version });
      expect(await listSiteReleases(owner, {}, deps), status).toMatchObject({ ok: true });
    }
  });
});

describe('listSiteReleases', () => {
  it('lists every release newest first, the live one named, and who published', async () => {
    const { deps } = await threeReleases();
    const listed = await listSiteReleases(owner, {}, deps);
    expect(listed.ok && listed.value.live).toBe(3);
    expect(listed.ok && listed.value.releases.map((r) => [r.number, r.byYou])).toEqual([
      [3, true],
      [2, true],
      [1, true],
    ]);
    expect(await listSiteReleases(owner, {}, memoryLeagues().deps)).toEqual({
      ok: true,
      value: { live: 0, releases: [] },
    });
  });
});
