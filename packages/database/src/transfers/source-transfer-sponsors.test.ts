// Step 2.283, against the made-up database (T-201): a league's sponsors come across. The
// sample's 3 sponsors land on its current season, the conference one on its division and
// the old logo listed in the report; a second run finds them all; an admin renames one and
// removes another, and a later run leaves both as the admin left them; league B can
// neither read nor rename league A's sponsors (the league fence, row-level security).
import type { PGlite } from '@electric-sql/pglite';
import {
  describeSourceTransfer,
  removeSponsor,
  sourceTransferId,
  updateSponsor,
  type CommandDeps,
  type ContentTx,
  type LogosTx,
} from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import { transactionOf } from '../db/transaction-scope.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import {
  accessStore,
  activityLogStore,
  contentStore,
  jobsStore,
  logosStore,
} from '../stores/index.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 11, 2, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

type Made = { leagueId: string; ownerId: string; slug: string; email: string };
async function madeUpLeague(): Promise<Made> {
  const league = await newLeague(pglite);
  await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  const { slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    league.leagueId,
  ]);
  const { email } = await one<{ email: string }>(
    pglite,
    'select email from accounts where id = $1',
    [league.ownerId],
  );
  return { leagueId: league.leagueId, ownerId: league.ownerId, slug, email };
}

const run = (at: Made, dryRun = false) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data: sampleExport(),
    dryRun,
    clock,
  });

type SponsorRow = {
  season: string;
  tier: string;
  name: string;
  division: string | null;
  link: string | null;
  removed: boolean;
};
const sponsorsOf = async (leagueId: string): Promise<SponsorRow[]> =>
  (
    await pglite.query<SponsorRow>(
      `select s.name as season, sp.tier, sp.name, d.name as division, sp.link,
         sp.removed_at is not null as removed
       from sponsors sp
       join seasons s on s.league_id = sp.league_id and s.id = sp.season_id
       left join divisions d on d.league_id = sp.league_id and d.id = sp.division_id
       where sp.league_id = $1
       order by sp.sort_order, sp.id`,
      [leagueId],
    )
  ).rows;

const landed: SponsorRow[] = [
  {
    season: 'Spring 2026',
    tier: 'Title Sponsor',
    name: 'Made-up Bank',
    division: null,
    link: null,
    removed: false,
  },
  {
    season: 'Spring 2026',
    tier: 'Division sponsor',
    name: 'Made-up Bakery',
    division: 'North',
    link: null,
    removed: false,
  },
  {
    season: 'Spring 2026',
    tier: 'Gold',
    name: 'Made-up Garage',
    division: null,
    link: null,
    removed: false,
  },
];

function contentDeps(): CommandDeps<ContentTx & LogosTx> {
  const db = createDatabase({ kind: 'pglite', pglite });
  return {
    transaction: commandTransaction(db, (scope) => ({
      jobs: jobsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
      content: contentStore(scope),
      logos: logosStore(scope),
    })),
    events: [],
    log: () => {},
    now: () => clock.now(),
  };
}

describe('a league’s sponsors come across (step 2.283)', () => {
  it('brings the 3 sponsors, the conference one on its division, then finds them again', async () => {
    const at = await madeUpLeague();
    const dry = await run(at, true);
    if (!dry.ok) throw new Error(dry.problem);
    expect(dry.done.made.sponsors).toBe(3);
    expect(await sponsorsOf(at.leagueId)).toEqual([]);

    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    expect(first.done.made.sponsors).toBe(3);
    expect(first.done.found.sponsors).toBe(0);
    expect(first.done.refused.filter((r) => r.what === 'sponsor')).toEqual([]);
    expect(await sponsorsOf(at.leagueId)).toEqual(landed);
    expect(describeSourceTransfer(first.plan, first.done, false)).toContain(
      '- In Spring 2026, the sponsor Made-up Bank: logo not brought: add it in League settings → Your site → Sponsors.',
    );

    const again = await run(at);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made.sponsors).toBe(0);
    expect(again.done.found.sponsors).toBe(3);
    expect(describeSourceTransfer(again.plan, again.done, false).join('\n')).toMatch(
      /Already there from an earlier run, left as they are: .*, 3 sponsors and the play-by-play of 0 games\./,
    );
    expect(await sponsorsOf(at.leagueId)).toEqual(landed);
  });

  it('keeps an admin’s rename and removal over a later run; league B neither reads nor renames them', async () => {
    const a = await madeUpLeague();
    const b = await madeUpLeague();
    const ran = await run(a);
    if (!ran.ok) throw new Error(ran.problem);
    const bank = await sourceTransferId(a.leagueId, 'sponsor', ids.sponsorTitle);
    const garage = await sourceTransferId(a.leagueId, 'sponsor', ids.sponsorGold);
    const deps = contentDeps();
    const rename = {
      sponsorId: bank,
      divisionId: null,
      tier: 'Title sponsor',
      name: 'Taken',
      link: null,
      version: 1,
    };

    // League B's owner, in league B: the row is not there for them (the fence).
    const fromB = await updateSponsor(
      { leagueId: b.leagueId, accountId: b.ownerId, requestId: 'test' },
      rename,
      deps,
    );
    expect(fromB).toEqual({ ok: false, error: { code: 'sponsor-not-found' } });
    // League B's owner naming league A: refused before anything is read.
    const crossed = await updateSponsor(
      { leagueId: a.leagueId, accountId: b.ownerId, requestId: 'test' },
      rename,
      deps,
    );
    expect(crossed.ok).toBe(false);
    const seenByB = await withTransaction(
      createDatabase({ kind: 'pglite', pglite }),
      { leagueId: b.leagueId },
      async (scope) => transactionOf(scope).selectFrom('sponsors').select('id').execute(),
    );
    expect(seenByB).toEqual([]);

    const asOwner = { leagueId: a.leagueId, accountId: a.ownerId, requestId: 'test' };
    const renamed = await updateSponsor(
      asOwner,
      { ...rename, name: '  Made-up Savings Bank ', link: 'https://example.invalid/bank' },
      deps,
    );
    expect(renamed).toEqual({ ok: true, value: { version: 2 } });
    expect(await removeSponsor(asOwner, { sponsorId: garage, version: 1 }, deps)).toEqual({
      ok: true,
      value: { removed: true },
    });

    const again = await run(a);
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.made.sponsors).toBe(0);
    expect(again.done.found.sponsors).toBe(3);
    const rows = await sponsorsOf(a.leagueId);
    expect(rows.map((r) => [r.name, r.link, r.removed])).toEqual([
      ['Made-up Savings Bank', 'https://example.invalid/bank', false],
      ['Made-up Bakery', null, false],
      ['Made-up Garage', null, true],
    ]);
  });
});
