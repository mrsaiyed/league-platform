// Edit site's History (P5 §5, C-3, step 2.324, T-972): the league's published versions of
// its site, newest first, each with its number, when it was published and who published it
// (the person's name where the league still names them, and whether it was the reader), and
// which one is live. Not a change: it writes nothing.
//
// Who: `site.publish` (P4 §4, S-329), the permission a restore asks for, so whoever sees the
// list may use it; league-wide. An archived or suspended league still shows its History
// (it only refuses the restore, U-9).
import { z } from 'zod';
import { defineCommand, ok, type Result } from '../../../command/index.ts';
import { mayChangeLeagueSettings } from '../policy.ts';
import type { LeaguesTx } from '../ports.ts';

export type SiteHistoryView = {
  /** The number of the release visitors see, or 0 for a league with none. */
  readonly live: number;
  readonly releases: readonly {
    readonly number: number;
    readonly publishedAt: Date;
    /** Null when the publisher holds no role in the league now, or gave no name. */
    readonly publishedBy: string | null;
    readonly byYou: boolean;
    /** Our staff, who hold no role here, so are named as staff (step 2.328, S-360). */
    readonly byStaff: boolean;
  }[];
};

export const listSiteReleases = defineCommand({
  name: 'leagues.list_site_releases',
  permission: 'site.publish',
  input: z.object({}),
  allowed: (context, _input, tx: LeaguesTx) => mayChangeLeagueSettings(context, tx, 'site.publish'),
  run: async ({ context, tx }): Promise<Result<SiteHistoryView, never>> => {
    const releases = await tx.leagues.siteReleases();
    return ok({
      live: releases[0]?.number ?? 0,
      releases: releases.map((release) => ({
        number: release.number,
        publishedAt: release.publishedAt,
        publishedBy: release.publishedByName,
        byYou: release.publishedByAccountId === context.accountId,
        byStaff: release.publishedByName === null && release.publishedByStaff,
      })),
    });
  },
});
