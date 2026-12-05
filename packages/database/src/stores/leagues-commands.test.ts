// The leagues module's step 1.11 commands against the real database: each call is one
// transaction (commandTransaction), committed on success and rolled back on a refusal.
// Also covers the queries behind them (their isolation cases are in ../isolation).
import type { PGlite } from '@electric-sql/pglite';
import {
  createLeague,
  createSeason,
  listSiteReleases,
  placeLeagueTypePages,
  publishSiteDesign,
  publishSitePages,
  readSiteDraft,
  renameShortName,
  restoreSiteReleaseToDraft,
  saveSiteDesignDraft,
  saveSitePages,
  setCurrentSeason,
  setLeagueStatus,
  type CommandDeps,
  type Job,
  type LeaguesTx,
} from '@srleagues/core';
import { presetDesign, startingDesign, startingDesignWith } from '@srleagues/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { commandTransaction } from '../db/command-transaction.ts';
import { createDatabase } from '../db/create-database.ts';
import { withTransaction } from '../db/with-transaction.ts';
import { findPublishedDesign, renameLeagueSlug } from '../queries/index.ts';
import type { DatabaseHandle } from '../db/database-handle.ts';
import {
  freshSchema,
  newAccount,
  newGame,
  newLeague,
  newProgram,
  newSeason,
  newStage,
  newTeam,
  one,
  unique,
} from '../schema/schema.test-helper.ts';
import { accessStore } from './access-store.ts';
import { activityLogStore } from './activity-log-store.ts';
import { divisionsStore } from './divisions-store.ts';
import { leaguesStore } from './leagues-store.ts';

let pglite: PGlite;
let db: DatabaseHandle;
let staffId: string;
let deps: CommandDeps<LeaguesTx>;
beforeAll(async () => {
  pglite = await freshSchema();
  staffId = await newAccount(pglite);
  db = createDatabase({ kind: 'pglite', pglite });
  deps = {
    transaction: commandTransaction(db, (scope) => ({
      jobs: { enqueue: async (_job: Job) => {} },
      leagues: leaguesStore(scope, { platformStaff: [staffId] }),
      divisions: divisionsStore(scope),
      access: accessStore(scope),
      activity: activityLogStore(scope),
    })),
    events: [],
    log: () => {},
    now: () => 0,
  };
});
afterAll(async () => {
  await db.close();
  await pglite.close();
});

const newId = async () => (await one<{ id: string }>(pglite, 'select uuid_v7() as id')).id;
const as = (leagueId: string, accountId: string) => ({ leagueId, accountId, requestId: 'r-1' });
const row = (leagueId: string) =>
  one<{ slug: string; status: string; version: number; listed: boolean }>(
    pglite,
    'select slug, status, version, listed from leagues where id = $1',
    [leagueId],
  );
const countOf = async (text: string, params: unknown[]) =>
  (await one<{ n: number }>(pglite, text, params)).n;

async function create(slug: string, change: object = {}) {
  const ownerAccountId = await newAccount(pglite);
  const leagueId = await newId();
  const result = await createLeague(
    as(leagueId, staffId),
    {
      slug,
      name: 'Made-up Hoops',
      timeZone: 'America/Chicago',
      audience: 'adult',
      ownerAccountId,
      sportKey: 'basketball',
      ...change,
    },
    deps,
  );
  return { result, leagueId, ownerAccountId };
}

describe('createLeague on the database', () => {
  it('creates a draft league and its one default program together', async () => {
    const { result, leagueId, ownerAccountId } = await create(unique('hoops'));
    expect(result).toMatchObject({
      ok: true,
      value: { id: leagueId, status: 'draft', version: 1, ownerAccountId },
    });
    expect(await row(leagueId)).toMatchObject({ status: 'draft', listed: true });
    expect(
      await countOf('select count(*)::int as n from programs where league_id = $1 and is_default', [
        leagueId,
      ]),
    ).toBe(1);
  });

  it('lists youth leagues only when told to (U-10)', async () => {
    const youth = await create(unique('youth'), { audience: 'youth' });
    expect(await row(youth.leagueId)).toMatchObject({ listed: false });
    const listed = await create(unique('youth'), { audience: 'youth', listed: true });
    expect(await row(listed.leagueId)).toMatchObject({ listed: true });
  });

  it('refuses anyone who is not our staff, creating nothing', async () => {
    const ownerAccountId = await newAccount(pglite);
    const leagueId = await newId();
    const input = {
      slug: unique('hoops'),
      name: 'X',
      timeZone: 'UTC',
      audience: 'adult',
      ownerAccountId,
      sportKey: 'basketball',
    };
    expect(await createLeague(as(leagueId, ownerAccountId), input, deps)).toEqual({
      ok: false,
      error: { code: 'not-allowed' },
    });
    expect(await countOf('select count(*)::int as n from leagues where id = $1', [leagueId])).toBe(
      0,
    );
  });

  it('refuses a taken short name, a blocked one, an unknown owner and a used id', async () => {
    const first = await create(unique('hoops'));
    const slug = (await row(first.leagueId)).slug;
    expect(await create(slug)).toMatchObject({ result: { error: { code: 'short-name-taken' } } });
    expect(await create('admin')).toMatchObject({
      result: { error: { code: 'short-name-blocked' } },
    });
    const stranger = await newId();
    expect(await create(unique('hoops'), { ownerAccountId: stranger })).toMatchObject({
      result: { error: { code: 'owner-not-found' } },
    });
    const again = await createLeague(
      as(first.leagueId, staffId),
      {
        slug: unique('hoops'),
        name: 'X',
        timeZone: 'UTC',
        audience: 'adult',
        ownerAccountId: first.ownerAccountId,
        sportKey: 'basketball',
      },
      deps,
    );
    expect(again).toMatchObject({ error: { code: 'league-exists' } });
    // Nothing from the refusals stayed: the league table holds only what succeeded.
    expect(await row(first.leagueId)).toMatchObject({ slug });
  });

  it('keeps a short name that forwards to another league away from a new league', async () => {
    const owner = await create(unique('hoops'));
    const oldSlug = (await row(owner.leagueId)).slug;
    const renamed = await renameShortName(
      as(owner.leagueId, owner.ownerAccountId),
      { slug: unique('renamed'), version: 1 },
      deps,
    );
    expect(renamed).toMatchObject({ ok: true });
    expect(await create(oldSlug)).toMatchObject({
      result: { error: { code: 'short-name-taken' } },
    });
  });
});

describe('a short name our staff took back (S-269, 0051)', () => {
  it('refuses it to the league it was taken from, with its own reason, and lets another league take it', async () => {
    const a = await create(unique('hoops'));
    const b = await create(unique('hoops'));
    const withheld = unique('taken-back');
    // As the take-back writes it (staff-league.test.ts runs the command itself).
    await pglite.query(
      'insert into platform.withheld_short_names (withheld_from_league_id, slug) values ($1, $2)',
      [a.leagueId, withheld],
    );
    expect(
      await renameShortName(as(a.leagueId, a.ownerAccountId), { slug: withheld, version: 1 }, deps),
    ).toMatchObject({ error: { code: 'short-name-withheld' } });
    expect((await row(a.leagueId)).version).toBe(1);
    expect(
      await renameShortName(as(b.leagueId, b.ownerAccountId), { slug: withheld, version: 1 }, deps),
    ).toMatchObject({ ok: true, value: { slug: withheld } });
  });
});

describe('createLeague with its first season on the database (T-260)', () => {
  const firstSeason = {
    slug: 'fall-2026',
    name: 'Fall 2026',
    startsOn: '2026-09-01',
    endsOn: '2027-02-28',
  };

  it('makes the league and its current season in one step, both by our staff', async () => {
    const { result, leagueId, ownerAccountId } = await create(unique('hoops'), { firstSeason });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(
      await one(
        pglite,
        `select s.id, s.slug, s.name, s.status, s.is_current, s.starts_on::text as starts_on,
                s.ends_on::text as ends_on, p.is_default
         from seasons s join programs p on p.id = s.program_id where s.league_id = $1`,
        [leagueId],
      ),
    ).toEqual({
      id: result.value.firstSeasonId,
      slug: 'fall-2026',
      name: 'Fall 2026',
      status: 'draft',
      is_current: true,
      starts_on: '2026-09-01',
      ends_on: '2027-02-28',
      is_default: true,
    });
    const { rows } = await pglite.query(
      `select action, actor_account_id, details from activity_log where league_id = $1
       order by at, id`,
      [leagueId],
    );
    expect(rows).toEqual([
      {
        action: 'leagues.create',
        actor_account_id: staffId,
        details: { forOwnerAccountId: ownerAccountId },
      },
      {
        action: 'leagues.create_season',
        actor_account_id: staffId,
        details: { forOwnerAccountId: ownerAccountId, current: true },
      },
    ]);
  });

  it('makes nothing, neither league nor season, when the league is refused', async () => {
    const stranger = await newId();
    const { result, leagueId } = await create(unique('hoops'), {
      firstSeason,
      ownerAccountId: stranger,
    });
    expect(result).toMatchObject({ ok: false, error: { code: 'owner-not-found' } });
    for (const table of ['leagues', 'programs', 'seasons', 'activity_log']) {
      const column = table === 'leagues' ? 'id' : 'league_id';
      expect(
        await countOf(`select count(*)::int as n from ${table} where ${column} = $1`, [leagueId]),
      ).toBe(0);
    }
  });
});

describe('renameShortName on the database', () => {
  it('renames, keeps the old name forwarding for 12 months, and bumps the version', async () => {
    const owner = await create(unique('hoops'));
    const oldSlug = (await row(owner.leagueId)).slug;
    const slug = unique('renamed');
    const result = await renameShortName(
      as(owner.leagueId, owner.ownerAccountId),
      { slug, version: 1 },
      deps,
    );
    expect(result).toEqual({ ok: true, value: { slug, version: 2 } });
    expect(await row(owner.leagueId)).toMatchObject({ slug, version: 2 });
    const history = await one<{ old_slug: string; months: number }>(
      pglite,
      `select old_slug, round(extract(epoch from (expires_at - created_at)) / 86400 / 30)::int as months
       from league_slug_history where league_id = $1`,
      [owner.leagueId],
    );
    expect(history).toEqual({ old_slug: oldSlug, months: 12 });
    const found = await one<{ league_id: string; slug: string; forwarded: boolean }>(
      pglite,
      'select league_id, slug, forwarded from find_league_by_slug($1)',
      [oldSlug],
    );
    expect(found).toEqual({ league_id: owner.leagueId, slug, forwarded: true });
  });

  it('refuses a name another league holds, or whose forwarding is held, changing nothing', async () => {
    const a = await create(unique('hoops'));
    const b = await create(unique('hoops'));
    const aSlug = (await row(a.leagueId)).slug;
    const bSlug = (await row(b.leagueId)).slug;
    const asB = as(b.leagueId, b.ownerAccountId);
    expect(await renameShortName(asB, { slug: aSlug, version: 1 }, deps)).toMatchObject({
      error: { code: 'short-name-taken' },
    });
    // A moves away; B may not take A's old name while it forwards to A.
    await renameShortName(
      as(a.leagueId, a.ownerAccountId),
      { slug: unique('moved'), version: 1 },
      deps,
    );
    expect(await renameShortName(asB, { slug: aSlug, version: 1 }, deps)).toMatchObject({
      error: { code: 'short-name-taken' },
    });
    expect(await row(b.leagueId)).toMatchObject({ slug: bSlug, version: 1 });
    expect(
      await countOf('select count(*)::int as n from league_slug_history where league_id = $1', [
        b.leagueId,
      ]),
    ).toBe(0);
  });

  it('answers "taken" from a savepoint: the same transaction carries on (step 2.231)', async () => {
    const a = await create(unique('hoops'));
    const b = await create(unique('hoops'));
    const aSlug = (await row(a.leagueId)).slug;
    const freeSlug = unique('free');
    const after = await withTransaction(db, { leagueId: b.leagueId }, async (scope) => {
      expect(await renameLeagueSlug(scope, aSlug, 1, 12)).toBe('taken');
      // Without the savepoint the transaction is aborted here and this write throws.
      return renameLeagueSlug(scope, freeSlug, 1, 12);
    });
    expect(after).toBe(2);
    expect(await row(b.leagueId)).toMatchObject({ slug: freeSlug, version: 2 });
    expect(
      await countOf('select count(*)::int as n from league_slug_history where league_id = $1', [
        b.leagueId,
      ]),
    ).toBe(1);
  });

  it('lets a league take back its own old name, and refuses a stale version', async () => {
    const a = await create(unique('hoops'));
    const original = (await row(a.leagueId)).slug;
    const asA = as(a.leagueId, a.ownerAccountId);
    await renameShortName(asA, { slug: unique('moved'), version: 1 }, deps);
    expect(await renameShortName(asA, { slug: original, version: 2 }, deps)).toMatchObject({
      ok: true,
    });
    expect(await renameShortName(asA, { slug: unique('late'), version: 2 }, deps)).toMatchObject({
      error: { code: 'changed-since-read' },
    });
  });
});

describe('setLeagueStatus on the database', () => {
  it('waits for a contact email before it publishes (step 2.240)', async () => {
    const a = await create(unique('hoops'));
    const owner = as(a.leagueId, a.ownerAccountId);
    expect(await setLeagueStatus(owner, { status: 'live', version: 1 }, deps)).toEqual({
      ok: false,
      error: { code: 'no-contact-email' },
    });
    expect(await row(a.leagueId)).toMatchObject({ status: 'draft', version: 1 });
  });

  it('moves along the table: the owner publishes; nobody suspends here, our staff included (step 2.136)', async () => {
    const a = await create(unique('hoops'), { contactEmail: 'hello@example.test' });
    const owner = as(a.leagueId, a.ownerAccountId);
    const staff = as(a.leagueId, staffId);
    expect(await setLeagueStatus(owner, { status: 'live', version: 1 }, deps)).toMatchObject({
      ok: true,
    });
    for (const who of [owner, staff]) {
      expect(await setLeagueStatus(who, { status: 'suspended', version: 2 }, deps)).toMatchObject({
        error: { code: 'not-allowed' },
      });
    }
    expect(await row(a.leagueId)).toMatchObject({ status: 'live', version: 2 });
  });
});

describe('seasons on the database', () => {
  it('creates a draft season in the default program and makes one current at a time', async () => {
    const a = await create(unique('hoops'));
    const owner = as(a.leagueId, a.ownerAccountId);
    const first = await createSeason(owner, { slug: 'fall-2026', name: 'Fall 2026' }, deps);
    const second = await createSeason(owner, { slug: 'winter-2027', name: 'Winter' }, deps);
    if (!first.ok || !second.ok) throw new Error('seasons were not created');
    const state = () =>
      pglite
        .query<{
          slug: string;
          status: string;
          is_current: boolean;
        }>('select slug, status, is_current from seasons where league_id = $1 order by slug', [
          a.leagueId,
        ])
        .then((r) => r.rows);
    expect(await state()).toEqual([
      { slug: 'fall-2026', status: 'draft', is_current: false },
      { slug: 'winter-2027', status: 'draft', is_current: false },
    ]);
    await setCurrentSeason(owner, { seasonId: first.value.seasonId, version: 1 }, deps);
    await setCurrentSeason(owner, { seasonId: second.value.seasonId, version: 1 }, deps);
    expect((await state()).map((s) => s.is_current)).toEqual([false, true]);
  });

  it('refuses a repeated season short name and an unknown program', async () => {
    const a = await create(unique('hoops'));
    const owner = as(a.leagueId, a.ownerAccountId);
    await createSeason(owner, { slug: 'fall', name: 'Fall' }, deps);
    expect(await createSeason(owner, { slug: 'fall', name: 'Again' }, deps)).toMatchObject({
      error: { code: 'season-slug-taken' },
    });
    const missing = await newId();
    expect(
      await createSeason(owner, { slug: 'x-y', name: 'X', programId: missing }, deps),
    ).toMatchObject({ error: { code: 'program-not-found' } });
  });

  it('never reaches another league, even with its season id', async () => {
    const other = await newLeague(pglite);
    const otherProgram = other.defaultProgramId;
    const otherSeason = await newSeason(pglite, other.leagueId, otherProgram, { isCurrent: true });
    const a = await create(unique('hoops'));
    const owner = as(a.leagueId, a.ownerAccountId);
    expect(
      await setCurrentSeason(owner, { seasonId: otherSeason, version: 1 }, deps),
    ).toMatchObject({
      error: { code: 'season-not-found' },
    });
    expect(
      await createSeason(owner, { slug: 'x-y', name: 'X', programId: otherProgram }, deps),
    ).toMatchObject({ error: { code: 'program-not-found' } });
    expect(
      await countOf('select count(*)::int as n from seasons where league_id = $1', [
        other.leagueId,
      ]),
    ).toBe(1);
  });
});

describe("a league's site design on the database (step 2.187)", () => {
  const published = (leagueId: string) =>
    withTransaction(db, { leagueId }, findPublishedDesign, { snapshot: 'page' });
  const releases = (leagueId: string) =>
    countOf('select count(*)::int as n from site_releases where league_id = $1', [leagueId]);

  it('gives a league made with a starting design its first release, in the same step', async () => {
    const design = { startingDesign: 'crest-light', colors: { primary: '#0a3d62' } } as const;
    const { result, leagueId } = await create(unique('designed'), { design });
    expect(result.ok).toBe(true);
    expect(await published(leagueId)).toEqual({
      number: 1,
      startingDesign: 'crest-light',
      design: startingDesignWith('crest-light', { primary: '#0a3d62' }),
    });
    expect(
      await one(
        pglite,
        `select s.version, r.number, r.published_by_account_id::text as by
         from sites s join site_releases r on r.id = s.published_release_id
         where s.league_id = $1`,
        [leagueId],
      ),
    ).toEqual({ version: 1, number: 1, by: staffId });
    // And none for a league made without one: it is drawn in the neutral design.
    const plain = await create(unique('plain'));
    expect(await published(plain.leagueId)).toBeUndefined();
  });

  it('lets the owner publish another, refuses a stale one and a hostile value, storing nothing of them', async () => {
    const { leagueId, ownerAccountId } = await create(unique('owned'), {
      design: { startingDesign: 'crest' },
    });
    const owner = as(leagueId, ownerAccountId);
    const gold = startingDesign('midnight-gold');
    expect(
      await publishSiteDesign(
        owner,
        { startingDesign: 'midnight-gold', design: gold, sinceRelease: 1 },
        deps,
      ),
    ).toEqual({ ok: true, value: { number: 2 } });
    expect(await published(leagueId)).toMatchObject({ number: 2, design: gold });
    expect(
      await publishSiteDesign(
        owner,
        { startingDesign: 'crest', design: startingDesign('crest'), sinceRelease: 1 },
        deps,
      ),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    for (const primary of [
      'red; } body { display:none',
      '</style><script>',
      'url(http://x.test)',
    ]) {
      expect(
        await publishSiteDesign(
          owner,
          {
            startingDesign: 'crest',
            design: { ...gold, colors: { ...gold.colors, primary } },
            sinceRelease: 2,
          },
          deps,
        ),
      ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    }
    expect(await releases(leagueId)).toBe(2);
    expect(
      await countOf(
        `select count(*)::int as n from activity_log
         where league_id = $1 and action = 'leagues.publish_site_design'`,
        [leagueId],
      ),
    ).toBe(1);
  });
});

describe("a new league's starting design from its kind on the database (step 2.311)", () => {
  const published = (leagueId: string) =>
    withTransaction(db, { leagueId }, findPublishedDesign, { snapshot: 'page' });
  async function owned(name: string) {
    const made = await create(unique(name), { design: { startingDesign: 'crest' } });
    expect(made.result.ok).toBe(true);
    return as(made.leagueId, made.ownerAccountId);
  }
  async function version(owner: ReturnType<typeof as>) {
    const read = await readSiteDraft(owner, {}, deps);
    if (!read.ok || read.value.kind !== 'draft') throw new Error('no draft');
    return { sinceRelease: read.value.sinceRelease, draftVersion: read.value.draftVersion };
  }
  const publish = async (owner: ReturnType<typeof as>) =>
    publishSitePages(owner, await version(owner), deps);

  it('a league made as an association opens in its design after Publish; a rec one in crest', async () => {
    const school = await owned('kind-school');
    const placed = await placeLeagueTypePages(school, 'school', deps);
    expect(placed).toMatchObject({ outcome: 'written', design: { outcome: 'written' } });
    // Only the draft: what visitors see is still the league's first release.
    expect(await published(school.leagueId)).toMatchObject({ number: 1, startingDesign: 'crest' });
    expect(await publish(school)).toEqual({ ok: true, value: { number: 2 } });
    expect(await published(school.leagueId)).toEqual({
      number: 2,
      startingDesign: 'association',
      design: presetDesign('association'),
    });
    const pages = await one<{ pages: { pages: Record<string, unknown> } }>(
      pglite,
      `select r.pages from sites s join site_releases r on r.id = s.published_release_id
       where s.league_id = $1`,
      [school.leagueId],
    );
    expect(Object.keys(pages.pages.pages)).toContain('home');

    const rec = await owned('kind-rec');
    expect(await placeLeagueTypePages(rec, 'recreational', deps)).toMatchObject({
      outcome: 'written',
      design: { outcome: 'already' },
    });
    expect(await publish(rec)).toMatchObject({ ok: true });
    expect(await published(rec.leagueId)).toMatchObject({
      number: 2,
      startingDesign: 'crest',
      design: startingDesign('crest'),
    });
  });

  it('changing the design afterwards works, and an owner-chosen draft design is kept', async () => {
    const owner = await owned('kind-change');
    await placeLeagueTypePages(owner, 'school', deps);
    // Another kind during set-up: the untouched design is replaced, back to crest.
    await placeLeagueTypePages(owner, 'recreational', deps);
    expect(
      await one(pglite, 'select starting_design as s from sites where league_id = $1', [
        owner.leagueId,
      ]),
    ).toEqual({ s: 'crest' });
    // The owner's own draft design is never written over by a kind.
    const gold = startingDesign('midnight-gold');
    const { draftVersion } = await version(owner);
    expect(
      await saveSiteDesignDraft(
        owner,
        { startingDesign: 'midnight-gold', design: gold, draftVersion },
        deps,
      ),
    ).toEqual({ ok: true, value: null });
    expect(
      await saveSiteDesignDraft(
        owner,
        { startingDesign: 'crest', design: startingDesign('crest'), draftVersion },
        deps,
      ),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(
      await saveSiteDesignDraft(
        owner,
        {
          startingDesign: 'crest',
          design: { ...gold, colors: { ...gold.colors, primary: '</style><script>' } },
          draftVersion: draftVersion + 1,
        },
        deps,
      ),
    ).toMatchObject({ ok: false, error: { code: 'invalid-input' } });
    expect(await placeLeagueTypePages(owner, 'school', deps)).toMatchObject({
      design: { outcome: 'already' },
    });
    expect(await publish(owner)).toMatchObject({ ok: true, value: { number: 2 } });
    expect(await published(owner.leagueId)).toMatchObject({ number: 2, design: gold });
    // The existing design publish still changes it; Edit site's Publish then keeps it.
    const light = startingDesign('crest-light');
    expect(
      await publishSiteDesign(
        owner,
        { startingDesign: 'crest-light', design: light, sinceRelease: 2 },
        deps,
      ),
    ).toEqual({ ok: true, value: { number: 3 } });
    expect(await publish(owner)).toMatchObject({ ok: true, value: { number: 4 } });
    expect(await published(owner.leagueId)).toEqual({
      number: 4,
      startingDesign: 'crest-light',
      design: light,
    });
    expect(
      await countOf(
        `select count(*)::int as n from activity_log
         where league_id = $1 and action = 'leagues.save_site_design_draft'`,
        [owner.leagueId],
      ),
    ).toBe(3);
  });
});

describe("Edit site's History on the database (step 2.324, T-972, C-3)", () => {
  const pagesWith = (id: string) => ({
    version: 1 as const,
    pages: { home: { sections: [{ id, type: 'awards' as const, options: {} }] } },
  });
  async function draftOf(owner: ReturnType<typeof as>) {
    const read = await readSiteDraft(owner, {}, deps);
    if (!read.ok || read.value.kind !== 'draft') throw new Error('no draft');
    return read.value;
  }
  async function publishPages(owner: ReturnType<typeof as>, id: string) {
    const before = await draftOf(owner);
    const saved = await saveSitePages(
      owner,
      { pages: pagesWith(id), draftVersion: before.draftVersion },
      deps,
    );
    expect(saved.ok).toBe(true);
    const after = await draftOf(owner);
    return publishSitePages(
      owner,
      { sinceRelease: after.sinceRelease, draftVersion: after.draftVersion },
      deps,
    );
  }
  const counts = async (leagueId: string) =>
    (
      await pglite.query<{ table_name: string; row_count: number }>(
        `select table_name, row_count::int from public.league_rows($1)
         where table_name <> 'public.activity_log' order by table_name`,
        [leagueId],
      )
    ).rows;

  it('restores the first release into the draft only, touching no game, team or score', async () => {
    const made = await create(unique('site-history'), { design: { startingDesign: 'crest' } });
    const owner = as(made.leagueId, made.ownerAccountId);
    const program = await newProgram(pglite, made.leagueId);
    const season = await newSeason(pglite, made.leagueId, program);
    const stage = await newStage(pglite, made.leagueId, season);
    const home = await newTeam(pglite, made.leagueId, season);
    const away = await newTeam(pglite, made.leagueId, season);
    await newGame(pglite, {
      leagueId: made.leagueId,
      seasonId: season,
      stageId: stage,
      homeTeamId: home,
      awayTeamId: away,
      columns: {
        status: 'final',
        home_score: 50,
        away_score: 41,
        finalized_at: '2026-11-01T18:00:00Z',
      },
    });
    expect(await publishPages(owner, 'first')).toEqual({ ok: true, value: { number: 2 } });
    expect(await publishPages(owner, 'second')).toEqual({ ok: true, value: { number: 3 } });

    const listed = await listSiteReleases(owner, {}, deps);
    expect(listed.ok && listed.value.live).toBe(3);
    expect(listed.ok && listed.value.releases.map((r) => [r.number, r.byYou, r.byStaff])).toEqual([
      [3, true, false],
      [2, true, false],
      // The league's first release was written when our staff made it: named as staff
      // (step 2.328, S-360), never as someone who no longer has a role here.
      [1, false, true],
    ]);

    const before = await counts(made.leagueId);
    const games = await one(
      pglite,
      'select home_score, away_score, status from games where league_id = $1',
      [made.leagueId],
    );
    const draft = await draftOf(owner);
    expect(draft.unpublished).toBe(false);
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 2, draftVersion: draft.draftVersion }, deps),
    ).toEqual({ ok: true, value: { number: 2 } });
    // Only the draft: visitors still see release 3, and nothing else of the league moved.
    expect(await counts(made.leagueId)).toEqual(before);
    expect(before.find((r) => r.table_name === 'public.games')?.row_count).toBe(1);
    expect(before.find((r) => r.table_name === 'public.teams')?.row_count).toBe(2);
    expect(
      await one(pglite, 'select home_score, away_score, status from games where league_id = $1', [
        made.leagueId,
      ]),
    ).toEqual(games);
    expect(
      await one<{ n: number }>(
        pglite,
        'select max(number)::int as n from site_releases where league_id = $1',
        [made.leagueId],
      ),
    ).toEqual({ n: 3 });
    const restored = await draftOf(owner);
    expect(restored).toMatchObject({ pages: pagesWith('first'), unpublished: true });
    expect(restored.draftVersion).toBe(draft.draftVersion + 1);
    // An older page's restore is refused: the draft moved on (T-949).
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 3, draftVersion: draft.draftVersion }, deps),
    ).toEqual({ ok: false, error: { code: 'changed-since-read' } });
    expect(
      await publishSitePages(owner, { sinceRelease: 3, draftVersion: restored.draftVersion }, deps),
    ).toEqual({ ok: true, value: { number: 4 } });
    expect(
      await one(pglite, 'select pages from site_releases where league_id = $1 and number = 4', [
        made.leagueId,
      ]),
    ).toEqual({ pages: pagesWith('first') });
  });

  it('refuses a restore in an archived league, which still lists its History (U-9)', async () => {
    const made = await create(unique('site-history-archived'), {
      design: { startingDesign: 'crest' },
    });
    const owner = as(made.leagueId, made.ownerAccountId);
    expect(await publishPages(owner, 'first')).toMatchObject({ ok: true });
    const draft = await draftOf(owner);
    await pglite.exec(`begin; set local session_replication_role = replica;
      update leagues set status = 'archived' where id = '${made.leagueId}'; commit;`);
    expect(
      await restoreSiteReleaseToDraft(owner, { number: 1, draftVersion: draft.draftVersion }, deps),
    ).toEqual({ ok: false, error: { code: 'not-allowed' } });
    expect(await draftOf(owner)).toMatchObject({ draftVersion: draft.draftVersion });
    expect(await listSiteReleases(owner, {}, deps)).toMatchObject({ ok: true });
  });
});
