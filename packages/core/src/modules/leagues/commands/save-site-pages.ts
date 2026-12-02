// Saves the league's draft pages (Edit site, P5 §2 and §5, S-297, step 2.308): the whole
// pages document, kept in the site's `pages_draft` and never drawn for a visitor until it
// is published (A-9, C-3). The document is checked against its written schema
// (packages/contracts, parsePagesDocument's schema) before anything is written: an
// unknown block, an unknown option, a block a page cannot draw, a text too long is
// refused, never stored (T-91). Its size is capped (T-946).
//
// Who: `site.edit`, which the owner, admins and editors hold (P4 §4). Not in an archived
// or suspended league, which are read-only (U-9). An archived season does not stop it:
// pages hold arrangement and wording, never a season's results (C-3, S-308).
import {
  pagesDocumentMostBytes,
  pagesDocumentSchema,
  type PagesDocument,
} from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type SaveSitePagesError = { readonly code: 'too-large' | 'no-site' };

export const saveSitePages = defineCommand({
  name: 'leagues.save_site_pages',
  permission: 'site.edit',
  input: z.object({ pages: pagesDocumentSchema }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx, 'site.edit'),
  run: async ({ context, input, tx }): Promise<Result<null, SaveSitePagesError>> => {
    const pages = input.pages as PagesDocument;
    if (new TextEncoder().encode(JSON.stringify(pages)).length > pagesDocumentMostBytes) {
      return fail({ code: 'too-large' });
    }
    if (!(await tx.leagues.saveSitePagesDraft(pages))) return fail({ code: 'no-site' });
    await recordActivity(tx, context, {
      action: 'leagues.save_site_pages',
      target: { type: 'site', id: context.leagueId },
      details: {},
    });
    return ok(null);
  },
});
