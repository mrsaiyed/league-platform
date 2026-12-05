// Edit site's "Restore to draft" (P5 §5, C-3, step 2.324, T-972, S-329): copies one
// published release's design, its starting design and its pages into the league's DRAFT, in
// one write. It never publishes: the public site is unchanged until Publish makes the draft
// the next release. It touches nothing but the site's draft, never a game, a score or a team
// (C-3: pages hold arrangement and wording, not results). The release has no menu of its own
// yet (0020's menu column is the empty document until a menu editor writes one), so there
// is no menu to copy.
//
// The release is checked again (T-91): one whose design or pages do not pass their schemas
// is refused, never copied. The press names the site's version its page was drawn from
// (`draftVersion`, T-949): refused if anyone changed the draft since, so a restore never
// throws away an edit its presser did not see.
//
// Who: `site.publish` (P4 §4, S-329), the permission that makes a draft live. Not in an
// archived or suspended league (U-9, S-308).
import { designDocumentSchema, parsePagesDocument, startingDesignKeys } from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type RestoreSiteReleaseError = {
  readonly code: 'no-site' | 'no-release' | 'release-refused' | 'changed-since-read';
};

export const restoreSiteReleaseToDraft = defineCommand({
  name: 'leagues.restore_site_release_to_draft',
  permission: 'site.publish',
  input: z.object({
    number: z.number().int().min(1).max(1_000_000),
    /** The site's version the editor read (readSiteDraft's `draftVersion`). */
    draftVersion: z.number().int().min(1).max(2_147_483_647),
  }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx, 'site.publish'),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly number: number }, RestoreSiteReleaseError>> => {
    const draft = await tx.leagues.sitePagesDraft();
    if (draft === undefined) return fail({ code: 'no-site' });
    const release = await tx.leagues.siteRelease(input.number);
    if (release === undefined) return fail({ code: 'no-release' });
    const design = designDocumentSchema.safeParse(release.design);
    const starting = z.enum(startingDesignKeys).safeParse(release.startingDesign);
    const pages = parsePagesDocument(release.pages);
    if (!design.success || !starting.success || !pages.ok) {
      return fail({ code: 'release-refused' });
    }
    if (draft.version !== input.draftVersion) return fail({ code: 'changed-since-read' });
    // The write names the version again, so a save that met it in between still refuses.
    const saved = await tx.leagues.saveSiteDraft(
      { startingDesign: starting.data, design: design.data, pages: pages.pages },
      input.draftVersion,
    );
    if (!saved) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'leagues.restore_site_release_to_draft',
      target: { type: 'site', id: context.leagueId },
      details: { number: input.number },
    });
    return ok({ number: input.number });
  },
});
