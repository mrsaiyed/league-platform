// readSiteDraft on a stand-in store (Edit site, step 2.308): who may read the draft, and
// that a league reads its own draft only. The fence between leagues is proved against the
// real database by the two-league harness (packages/database, site-cases).
import { startingDesign } from '@srleagues/contracts';
import { describe, expect, it } from 'vitest';
import type { Grant, Role } from '../../access/index.ts';
import { leagueId, memoryLeagues, ownerId, staffId } from '../memory-leagues.test-helper.ts';
import { publishSiteDesign } from './publish-site-design.ts';
import { readSiteDraft } from './read-site-draft.ts';
import { saveSiteDesignDraft } from './save-site-design-draft.ts';
import { saveSitePages } from './save-site-pages.ts';

const owner = { leagueId, accountId: ownerId, requestId: 'request-1' };
const staff = { leagueId, accountId: staffId, requestId: 'request-2' };
const draft = {
  version: 1 as const,
  pages: { home: { sections: [{ id: 'note', type: 'text' as const, options: { body: 'Ours' } }] } },
};

async function withDraft(role?: Role) {
  const { db, deps } = memoryLeagues();
  const design = startingDesign('crest');
  await publishSiteDesign(owner, { startingDesign: 'crest', design, sinceRelease: 0 }, deps);
  await saveSitePages(owner, { pages: draft, draftVersion: 1 }, deps);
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
  return { db, deps };
}

const read = {
  kind: 'draft',
  pages: draft,
  refused: false,
  sinceRelease: 1,
  draftVersion: 2,
  design: startingDesign('crest'),
  startingDesign: 'crest',
  // The saved draft pages are not yet published (step 2.324).
  unpublished: true,
};

describe('readSiteDraft', () => {
  it('gives the owner and an editor the draft, its release and its version', async () => {
    expect(await readSiteDraft(owner, {}, (await withDraft()).deps)).toEqual({
      ok: true,
      value: read,
    });
    for (const role of ['admin', 'editor'] as const) {
      expect(await readSiteDraft(staff, {}, (await withDraft(role)).deps), role).toEqual({
        ok: true,
        value: read,
      });
    }
  });

  it('refuses a scorekeeper, scheduler and registrar, showing them nothing (P4 §4)', async () => {
    for (const role of ['scorekeeper', 'scheduler', 'registrar'] as const) {
      expect(await readSiteDraft(staff, {}, (await withDraft(role)).deps), role).toEqual({
        ok: false,
        error: { code: 'not-allowed' },
      });
    }
  });

  it('gives the draft design once one is saved, else the published one (step 2.314)', async () => {
    const { deps } = await withDraft();
    const dark = {
      ...startingDesign('clean-court'),
      colors: { ...startingDesign('clean-court').colors, background: '#fafafa' },
    };
    expect(
      await saveSiteDesignDraft(
        owner,
        { startingDesign: 'clean-court', design: dark, draftVersion: 2 },
        deps,
      ),
    ).toEqual({ ok: true, value: null });
    const answer = await readSiteDraft(owner, {}, deps);
    expect(answer.ok && answer.value.kind === 'draft' ? answer.value.design : undefined).toEqual(
      dark,
    );
    expect(
      answer.ok && answer.value.kind === 'draft' ? answer.value.startingDesign : undefined,
    ).toBe('clean-court');
  });

  it("never returns another league's draft: a league with no site reads none", async () => {
    // The other league's store has a site and a draft of its own; ours has none.
    await withDraft();
    const ours = memoryLeagues();
    const answer = await readSiteDraft(owner, {}, ours.deps);
    expect(answer).toEqual({ ok: true, value: { kind: 'no-site' } });
    expect(JSON.stringify(answer)).not.toContain('Ours');
  });
});
