// Changes a sponsor's name, tier, link or division (step 2.283, T-935): League settings → Your site,
// so a wrong sponsor the transfer brought can be put right. Checked against the version
// read. Allowed in an archived season, as adding is; a read-only league refuses it (U-9).
// Since step 2.323 (S-328, T-971) it also keeps the logo chosen in the same form, in the
// same transaction: every check (the version, the division, the picture) comes before any
// write, so a refused Save keeps neither the details nor the picture.
import { z } from 'zod';
import { recordActivity } from '../../access/index.ts';
import { defineCommand, fail, ok, type Result } from '../../../command/index.ts';
import { checkLogoPng, type LogoPngRefusal, type LogosTx } from '../../leagues/index.ts';
import { mayEditContent } from '../policy.ts';
import type { ContentTx } from '../ports.ts';
import { sponsorDivision, sponsorLink, sponsorName, sponsorTier } from './sponsor-fields.ts';

export type UpdateSponsorError = {
  readonly code: 'sponsor-not-found' | 'division-not-found' | 'changed-since-read' | LogoPngRefusal;
};

export const updateSponsor = defineCommand({
  name: 'content.update_sponsor',
  permission: 'content.edit',
  input: z.object({
    sponsorId: z.uuid(),
    divisionId: sponsorDivision,
    tier: sponsorTier,
    name: sponsorName,
    link: sponsorLink,
    version: z.number().int().positive(),
    /** A new logo for the sponsor (step 2.323), as content.set_sponsor_logo keeps one. */
    png: z.instanceof(Uint8Array).optional(),
  }),
  allowed: (context, _input, tx: ContentTx & LogosTx) => mayEditContent(context, tx),
  run: async ({
    context,
    input,
    tx,
  }): Promise<Result<{ readonly version: number }, UpdateSponsorError>> => {
    const sponsor = await tx.content.findSponsor(input.sponsorId);
    if (sponsor === undefined) return fail({ code: 'sponsor-not-found' });
    if (sponsor.version !== input.version) return fail({ code: 'changed-since-read' });
    // The division chosen must be the sponsor's season's own (of this league and season).
    if (
      input.divisionId !== null &&
      !(await tx.content.seasonHoldsDivisions(sponsor.seasonId, [input.divisionId]))
    ) {
      return fail({ code: 'division-not-found' });
    }
    const logo = input.png === undefined ? undefined : checkLogoPng(input.png);
    if (logo !== undefined && !logo.ok) return fail({ code: logo.code });
    const keepLogo = async (): Promise<void> => {
      if (input.png === undefined || logo === undefined || !logo.ok) return;
      await tx.logos.putSponsor({
        sponsorId: sponsor.id,
        png: input.png,
        width: logo.width,
        height: logo.height,
      });
      await recordActivity(tx, context, {
        action: 'content.set_sponsor_logo',
        target: { type: 'sponsor', id: sponsor.id },
        details: { name: input.name },
      });
    };
    const change = {
      divisionId: input.divisionId,
      tier: input.tier,
      name: input.name,
      link: input.link,
    };
    if (
      sponsor.divisionId === change.divisionId &&
      sponsor.tier === change.tier &&
      sponsor.name === change.name &&
      sponsor.link === change.link
    ) {
      await keepLogo();
      return ok({ version: sponsor.version });
    }
    const version = await tx.content.updateSponsor(input.sponsorId, change, input.version);
    if (version === undefined) return fail({ code: 'changed-since-read' });
    await recordActivity(tx, context, {
      action: 'content.update_sponsor',
      target: { type: 'sponsor', id: input.sponsorId },
      details: { name: input.name },
    });
    await keepLogo();
    return ok({ version });
  },
});
