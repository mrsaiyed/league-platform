// Saves the league's draft design on its own (step 2.311, T-959): the whole design document
// and the starting design it began from, kept in the site's `design_draft` and never drawn
// for a visitor until a release takes it (A-9, C-3): Edit site's "Publish" publishes the draft
// pages in the draft design. The design is checked against its written schema (packages/
// contracts) before anything is written, as publishSiteDesign checks it: a color only as
// #rrggbb, a font from the list, every other value a word from its list (T-91).
//
// Who: `site.edit`, the permission of Edit site's own save (saveSitePages), which the owner,
// admins and editors hold (P4 §4). A new league's kind writes its starting design through it
// as the owner, in the set-up (placeLeagueTypePages). Not in an archived or suspended league,
// which are read-only (U-9); an archived season does not stop it (a design holds no results).
//
// The save names the site's version the caller read (`draftVersion`) and is refused, nothing
// written, if the site changed since (T-46, T-949), the same version a pages save names.
import {
  designDocumentSchema,
  startingDesignKeys,
  type DesignDocument,
} from '@srleagues/contracts';
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { mayEditLeague } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type SaveSiteDesignDraftError = { readonly code: 'no-site' | 'changed-since-read' };

export const saveSiteDesignDraft = defineCommand({
  name: 'leagues.save_site_design_draft',
  permission: 'site.edit',
  input: z.object({
    startingDesign: z.enum(startingDesignKeys),
    design: designDocumentSchema,
    /** The site's version the caller read (readSiteDraft's `draftVersion`). */
    draftVersion: z.number().int().min(1).max(2_147_483_647),
  }),
  allowed: (context, _input, tx: LeaguesTx) => mayEditLeague(context, tx, 'site.edit'),
  run: async ({ context, input, tx }): Promise<Result<null, SaveSiteDesignDraftError>> => {
    const draft = await tx.leagues.siteDesignDraft();
    if (draft === undefined) return fail({ code: 'no-site' });
    if (draft.version !== input.draftVersion) return fail({ code: 'changed-since-read' });
    // The write names the version again, so a save that met it in between still refuses.
    const saved = await tx.leagues.saveSiteDesignDraft(
      { startingDesign: input.startingDesign, design: input.design as DesignDocument },
      input.draftVersion,
    );
    if (!saved) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'leagues.save_site_design_draft',
      target: { type: 'site', id: context.leagueId },
      details: { startingDesign: input.startingDesign },
    });
    return ok(null);
  },
});
