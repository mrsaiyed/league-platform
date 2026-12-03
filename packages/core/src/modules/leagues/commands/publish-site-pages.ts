// Publishes the league's draft pages (Edit site's "Publish", P5 §5, C-3, step 2.308): a
// new site release holding the published design unchanged and the draft pages, through
// the same port publishSiteDesign writes by, so a release is still never changed once
// written (T-96). The draft is checked again here (T-91): a draft that does not pass is
// refused, never published.
//
// The save names the release the admin started from (`sinceRelease`) and is refused if
// another was published since (T-46, A-8); and the site's version its page was drawn from
// (`draftVersion`), so what is published is the draft the publisher saw, refused if
// anyone changed it since (T-949).
//
// Who: `site.publish` (P4 §4). Not in an archived or suspended league (U-9).
import { designDocumentSchema, parsePagesDocument, startingDesignKeys } from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type PublishSitePagesError = {
  readonly code: 'changed-since-read' | 'no-site' | 'draft-refused';
};

const startingDesignSchema = z.enum(startingDesignKeys);

export const publishSitePages = defineCommand({
  name: 'leagues.publish_site_pages',
  permission: 'site.publish',
  input: z.object({
    sinceRelease: z.number().int().min(0).max(1_000_000),
    draftVersion: z.number().int().min(1).max(2_147_483_647),
  }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx, 'site.publish'),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly number: number }, PublishSitePagesError>> => {
    if (context.accountId === null) throw new Error('leagues.publish_site_pages: no account.');
    const latest = await tx.leagues.latestSiteRelease();
    if (latest === undefined) return fail({ code: 'no-site' });
    if (latest.number !== input.sinceRelease) return fail({ code: 'changed-since-read' });
    const design = designDocumentSchema.safeParse(latest.design);
    const starting = startingDesignSchema.safeParse(latest.startingDesign);
    if (!design.success || !starting.success) return fail({ code: 'no-site' });
    const stored = await tx.leagues.sitePagesDraft();
    if (stored === undefined) return fail({ code: 'no-site' });
    if (stored.version !== input.draftVersion) return fail({ code: 'changed-since-read' });
    const draft = parsePagesDocument(stored.pages);
    if (!draft.ok) return fail({ code: 'draft-refused' });
    const number = latest.number + 1;
    const released = await tx.leagues.publishSiteRelease({
      number,
      startingDesign: starting.data,
      design: design.data,
      publishedByAccountId: context.accountId,
      pages: draft.pages,
    });
    if (released === 'number-taken') return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'leagues.publish_site_pages',
      target: { type: 'site_release', id: released },
      details: { number },
    });
    return ok({ number });
  },
});
