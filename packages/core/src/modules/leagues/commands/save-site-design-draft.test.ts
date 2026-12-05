// saveSiteDesignDraft on a stand-in store (step 2.311, T-959), and Edit site's Publish taking
// the draft design; against the real database: leagues-commands.test.ts, the role matrix and
// the two-league harness.
import { contrastRatio, startingDesign } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant, Role } from '../../access/index.ts';
import { leagueId, memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { publishSitePages } from './publish-site-pages.ts';
import { saveSiteDesignDraft } from './save-site-design-draft.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const staff = { leagueId, accountId: staffId, requestId: 'request-2' };
const association = startingDesign('association');
const input = { startingDesign: 'association' as const, design: association, draftVersion: 1 };

async function withSite(role?: Role) {
  const { db, deps } = memoryLeagues();
  if (role !== undefined) {
    db.state.grants = [
      {
        id: `grant-${role}`,
        accountId: staffId,
        role,
        scope: { type: 'league' },
        grantedByAccountId: ownerId,
        revokedAt: null,
      } satisfies Grant,
    ];
  }
  const design = startingDesign('crest');
  await publishSiteDesign(owner, { startingDesign: 'crest', design, sinceRelease: 0 }, deps);
  return { db, deps };
}

describe('saveSiteDesignDraft', () => {
  it('keeps the draft design unpublished, and Publish then publishes it with the pages', async () => {
    const { db, deps } = await withSite();
    expect(await saveSiteDesignDraft(owner, input, deps)).toEqual({ ok: true, value: null });
    expect(db.state.site).toMatchObject({
      startingDesign: 'association',
      designDraft: association,
    });
    expect(db.state.activity.at(-1)).toMatchObject({
      action: 'leagues.save_site_design_draft',
      targetType: 'site',
    });
    // Saving publishes nothing: visitors still see crest.
    expect(db.state.siteReleases.map((r) => r.startingDesign)).toEqual(['crest']);
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 2 }, deps)).toEqual({
      ok: true,
      value: { number: 2 },
    });
    expect(db.state.siteReleases.at(-1)).toMatchObject({
      startingDesign: 'association',
      design: association,
    });
  });

  it('publishes the published design as before when no draft design was saved', async () => {
    const { db, deps } = await withSite();
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 1 }, deps)).toMatchObject(
      { ok: true },
    );
    expect(db.state.siteReleases.at(-1)).toMatchObject({
      startingDesign: 'crest',
      design: startingDesign('crest'),
    });
  });

  it('keeps the published design when the stored draft design does not pass (T-91)', async () => {
    const { db, deps } = await withSite();
    if (db.state.site !== undefined) {
      db.state.site = { ...db.state.site, designDraft: { version: 1, base: 'neon' } };
    }
    expect(await publishSitePages(owner, { sinceRelease: 1, draftVersion: 1 }, deps)).toMatchObject(
      { ok: true },
    );
    expect(db.state.siteReleases.at(-1)).toMatchObject({ design: startingDesign('crest') });
  });

  it('refuses a save drawn from an older version, and a hostile value, writing nothing', async () => {
    const { db, deps } = await withSite();
    expect(await saveSiteDesignDraft(owner, { ...input, draftVersion: 3 }, deps)).toEqual({
      ok: false,
      error: { code: 'changed-since-read' },
    });
    const hostile = { ...association, colors: { ...association.colors, accent: 'red; }' } };
    expect(await saveSiteDesignDraft(owner, { ...input, design: hostile }, deps)).toMatchObject({
      ok: false,
      error: { code: 'invalid-input' },
    });
    expect(db.state.site).toMatchObject({ startingDesign: 'crest', version: 1 });
  });

  // Step 2.322 (T-961, S-318): the contrast rule is core's, so any caller is held to it.
  it('refuses a text too close to its background, naming the pair and a shade that reads, writing nothing', async () => {
    const { db, deps } = await withSite();
    const logged = db.state.activity.length;
    const creamOnCream = {
      ...association,
      colors: { ...association.colors, text: '#f4efe0', background: '#f0ead8' },
    };
    const refused = await saveSiteDesignDraft(owner, { ...input, design: creamOnCream }, deps);
    expect(refused).toMatchObject({
      ok: false,
      error: { code: 'unreadable', pair: 'text on background' },
    });
    if (refused.ok || refused.error.code !== 'unreadable') throw new Error('not refused');
    expect(refused.error.ratio).toBeLessThan(4.5);
    expect(contrastRatio(refused.error.suggestion, '#f0ead8')).toBeGreaterThanOrEqual(4.5);
    // The refusal is checked before the site is read: a stale version says unreadable too, and
    // nothing is kept or logged.
    expect(db.state.site).toMatchObject({ startingDesign: 'crest', version: 1 });
    expect(db.state.activity).toHaveLength(logged);
    // A highlight too close to the page is refused with its own pair.
    const dim = {
      ...association,
      colors: { ...association.colors, highlight: association.colors.background },
    };
    expect(await saveSiteDesignDraft(owner, { ...input, design: dim }, deps)).toMatchObject({
      ok: false,
      error: { code: 'unreadable', pair: 'highlight on background' },
    });
    // The readable design saves.
    expect(await saveSiteDesignDraft(owner, input, deps)).toEqual({ ok: true, value: null });
  });

  it('lets an editor save and refuses a scorekeeper (P4 §4; by hand, not from the declaration)', async () => {
    expect(await saveSiteDesignDraft(staff, input, (await withSite('editor')).deps)).toMatchObject({
      ok: true,
    });
    for (const role of ['scorekeeper', 'scheduler', 'registrar'] as const) {
      const { db, deps } = await withSite(role);
      expect(await saveSiteDesignDraft(staff, input, deps), role).toMatchObject({
        error: { code: 'not-allowed' },
      });
      expect(db.state.site).toMatchObject({ startingDesign: 'crest' });
    }
  });

  it('refuses in an archived or suspended league, and says a league with no site has none', async () => {
    for (const status of ['archived', 'suspended'] as const) {
      const { db, deps } = await withSite();
      if (db.state.league !== undefined) db.state.league = { ...db.state.league, status };
      expect(await saveSiteDesignDraft(owner, input, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    expect(await saveSiteDesignDraft(owner, input, memoryLeagues().deps)).toMatchObject({
      error: { code: 'no-site' },
    });
  });
});
