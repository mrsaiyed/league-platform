// A source export brought into the made-up database at the web app's start (step 2.260,
// LOCAL_SOURCE_EXPORT): a draft league made as `npm run league:make` makes one (makeLeague),
// then THE SAME transfer `npm run transfer:source --apply` runs into it (step 2.79,
// transferSourceExport). Nothing here is a second transfer: it only chooses the made-up
// league and its owner. Run while the made-up database is still the tables' owner's
// session, as the script's database folder is, before madeUpDatabase hands it to the app's
// login. Made-up data only (T-201): the export's rows go into a database in memory.
//
// The transfer itself leaves each season it brings ready to show (S-226, T-823): the
// league's starting rules (here the rules the league was made with, the platform's
// defaults, T-812), its standings worked out, every season running, the export's current
// one also the league's current season, none finished. So nothing more is done here. The league itself stays
// a draft, which only its owner sees.
import type { PGlite } from '@electric-sql/pglite';
import { planNewLeague, type ForfeitNumbers, type SourceData } from '@srleagues/core';
import { openLeagueMakingTarget } from '../league-making/league-making-target.ts';
import { makeLeague } from '../league-making/make-league.ts';
import { transferSourceExport, type SourceTransferOutcome } from '../transfers/index.ts';
import { seedStaff } from './seed-data.ts';

/** The draft league the export goes into, and the made-up owner who sees it (T-811). */
export const transferredLeague = {
  slug: 'practice-transfer',
  name: 'Practice Transfer',
  owner: { email: 'owner@practice-transfer.example.test', displayName: 'Practice Owner' },
} as const;

export type ExportToTransfer = {
  /** What the export reader gave (readSourceExport's data). */
  readonly data: SourceData;
  /** The reader's optional tables the transfer does not bring. */
  readonly waiting: readonly { readonly table: string; readonly rows: number }[];
  /** How a ruled forfeit's numbers count (S-300); the old site's way when not given. */
  readonly forfeitNumbers?: ForfeitNumbers;
};

export type TransferIntoDraft =
  | { readonly ok: true; readonly outcome: Extract<SourceTransferOutcome, { ok: true }> }
  | { readonly ok: false; readonly problem: string };

/** Makes the draft league, then transfers the export into it. Never throws for a refusal. */
export async function transferIntoDraftLeague(
  pglite: PGlite,
  work: ExportToTransfer,
): Promise<TransferIntoDraft> {
  const planned = planNewLeague({
    name: transferredLeague.name,
    shortName: transferredLeague.slug,
    sport: 'basketball',
    whoPlays: 'adults',
    city: 'Springfield',
    timeZone: 'America/Chicago',
    contactEmail: transferredLeague.owner.email,
    ownerEmail: transferredLeague.owner.email,
    seasonName: 'First season',
    staffEmail: seedStaff.email,
  });
  if (!planned.ok) return { ok: false, problem: 'league-plan' };
  const opened = await openLeagueMakingTarget({ kind: 'pglite', pglite });
  if (!opened.ok) return { ok: false, problem: opened.problem.kind };
  let made: Awaited<ReturnType<typeof makeLeague>>;
  try {
    made = await makeLeague(opened.target, planned.plan);
  } finally {
    await opened.target.close();
  }
  if (!made.ok) return { ok: false, problem: made.problem.kind };
  const outcome = await transferSourceExport({
    pglite,
    league: transferredLeague.slug,
    actorEmail: transferredLeague.owner.email,
    data: work.data,
    waiting: work.waiting,
    dryRun: false,
    forfeitNumbers: work.forfeitNumbers ?? 'as-old-site',
  });
  if (!outcome.ok) return { ok: false, problem: outcome.problem };
  return { ok: true, outcome };
}
