// Step 2.309, against the made-up database (T-201): the transfer leaves the old site's
// order for Home and Awards in the league's DRAFT, and since T-956 (fix round 1 of 2.313)
// publishes it while no person has shaped the site's pages; the banner's badge and
// second line from the export's hero_badge and season_tag, through the owner's own save
// (the same schema and size cap as Edit site, the site's version moved, T-949). A re-run
// keeps an owner's edit (T-950); an export with no hero_badge gives the default banner;
// another league's draft is never touched.
import type { PGlite } from '@electric-sql/pglite';
import { startingDesign } from '@srleagues/contracts';
import { describeSourceTransfer, type SourceSiteText } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';
import { transferSourceExport } from './source-transfer.ts';

let pglite: PGlite;
const clock = { now: () => Date.UTC(2026, 11, 3, 12, 0, 0) };

beforeAll(async () => {
  pglite = await freshSchema();
});
afterAll(async () => {
  await pglite.close();
});

type Made = { leagueId: string; slug: string; email: string };
async function madeUpLeague(withSite = true): Promise<Made> {
  const league = await newLeague(pglite);
  await newSeason(pglite, league.leagueId, league.defaultProgramId, {
    slug: 'first',
    isCurrent: true,
  });
  if (withSite) {
    // A design that passes its schema, as a real site's does: the publish checks it (T-91).
    const design = JSON.stringify(startingDesign('crest'));
    const { rows } = await pglite.query<{ id: string }>(
      `insert into site_releases (league_id, number, starting_design, design, published_by_account_id)
       values ($1, 1, 'crest', $3::jsonb, $2) returning id`,
      [league.leagueId, league.ownerId, design],
    );
    await pglite.query(
      `insert into sites (league_id, starting_design, design_draft, published_release_id)
       values ($1, 'crest', $3::jsonb, $2)`,
      [league.leagueId, rows[0]?.id, design],
    );
  }
  const { slug } = await one<{ slug: string }>(pglite, 'select slug from leagues where id = $1', [
    league.leagueId,
  ]);
  const { email } = await one<{ email: string }>(
    pglite,
    'select email from accounts where id = $1',
    [league.ownerId],
  );
  return { leagueId: league.leagueId, slug, email };
}

let n = 950;
const text = (key: string, value: string, seasonId: string | null): SourceSiteText => ({
  id: `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
  key,
  value,
  seasonId,
});
const bannerTexts = (): SourceSiteText[] => [
  text('hero_badge', 'Made-up Season Two', ids.s2),
  text('season_tag', 'A made-up season line', ids.s2),
];

const run = (at: Made, siteTexts: SourceSiteText[], dryRun = false) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data: { ...sampleExport(), siteTexts },
    dryRun,
    clock,
  });

type Site = { draft: unknown; version: number; published: unknown; number: number };
const siteOf = (leagueId: string) =>
  one<Site>(
    pglite,
    `select s.pages_draft as draft, s.version, r.pages as published, r.number
     from sites s join site_releases r on r.id = s.published_release_id
     where s.league_id = $1`,
    [leagueId],
  );
type Doc = {
  pages: Record<string, { sections: { id: string; type: string; options: object }[] }>;
};
const idsOf = (draft: unknown, page: string) =>
  (draft as Doc).pages[page]?.sections.map((s) => s.id);

describe("the transfer leaves the old site's pages in the draft (step 2.309)", () => {
  it("writes Home and Awards in the old site's order with the badge and line, as a draft", async () => {
    const at = await madeUpLeague();
    const before = await siteOf(at.leagueId);
    const dry = await run(at, bannerTexts(), true);
    if (!dry.ok) throw new Error(dry.problem);
    expect(dry.done.startingPages.map((p) => p.outcome)).toEqual(['written', 'written']);
    expect(dry.done.startingPagesPublish).toEqual({ outcome: 'published' });
    expect(await siteOf(at.leagueId)).toEqual(before);

    const outcome = await run(at, bannerTexts());
    if (!outcome.ok) throw new Error(outcome.problem);
    const site = await siteOf(at.leagueId);
    expect(idsOf(site.draft, 'home')).toEqual([
      'banner',
      'numbers',
      'results',
      'standings',
      'bracket',
      'week-awards',
      'season-awards',
      'trophy',
      'upcoming',
      'leaders',
      'sponsors',
      'call',
    ]);
    expect(idsOf(site.draft, 'awards')).toEqual(['week-awards', 'season-awards']);
    expect((site.draft as Doc).pages['home']?.sections[0]?.options).toEqual({
      badge: 'Made-up Season Two',
      line: 'A made-up season line',
      champion: true,
    });
    // The site's version moved (T-949), and the site had never had pages published, so the
    // draft was published as it stands (T-956): a visitor sees the old site's order, its
    // banner with the badge and the second line.
    expect(site.version).toBeGreaterThan(before.version);
    expect(before.published).toEqual({ version: 1 });
    expect(site.number).toBe(before.number + 1);
    expect(site.published).toEqual(site.draft);
    expect((site.published as Doc).pages['home']?.sections[0]?.options).toEqual({
      badge: 'Made-up Season Two',
      line: 'A made-up season line',
      champion: true,
    });
    expect(outcome.done.startingPagesPublish).toEqual({ outcome: 'published' });
    expect(describeSourceTransfer(outcome.plan, outcome.done, false)).toContain(
      "- Home and Awards were published, so a visitor sees the old site's order.",
    );
    // A re-run with nothing changed publishes nothing more.
    const again = await run(at, bannerTexts());
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.startingPagesPublish).toEqual({ outcome: 'already-published' });
    expect((await siteOf(at.leagueId)).number).toBe(site.number);
    // The two keys have a place now: neither is listed as left behind.
    const lines = describeSourceTransfer(outcome.plan, outcome.done, false).join('\n');
    expect(lines).not.toContain(' hero_badge (');
    expect(lines).not.toContain(' season_tag (');
  });

  it("keeps an owner's edit to the draft on a re-run, and another league's draft untouched", async () => {
    const at = await madeUpLeague();
    const other = await madeUpLeague();
    await pglite.query(
      `update sites set pages_draft = '{"version": 1, "pages": {"home": {"sections": [{"id": "x", "type": "text", "options": {"body": "Theirs"}}]}}}'::jsonb
       where league_id = $1`,
      [other.leagueId],
    );
    const otherBefore = await siteOf(other.leagueId);

    const first = await run(at, bannerTexts());
    if (!first.ok) throw new Error(first.problem);
    const edited = { ...(await siteOf(at.leagueId)) };
    const doc = edited.draft as Doc;
    const home = doc.pages['home'];
    if (home === undefined) throw new Error('no home');
    const ownersHome = { sections: [...home.sections].reverse() };
    await pglite.query(`update sites set pages_draft = $2::jsonb where league_id = $1`, [
      at.leagueId,
      JSON.stringify({ version: 1, pages: { ...doc.pages, home: ownersHome } }),
    ]);
    const versionBefore = (await siteOf(at.leagueId)).version;

    const again = await run(at, bannerTexts());
    if (!again.ok) throw new Error(again.problem);
    expect(again.done.startingPages.map((p) => [p.page, p.outcome])).toEqual([
      ['home', 'kept-yours'],
      ['awards', 'already'],
    ]);
    const after = await siteOf(at.leagueId);
    expect((after.draft as Doc).pages['home']).toEqual(ownersHome);
    expect(after.version).toBe(versionBefore);
    // The owner's edit is never published by a re-run (T-956).
    expect(again.done.startingPagesPublish).toEqual({ outcome: 'not-yours-to-publish' });
    expect(after.number).toBe(edited.number);
    expect(after.published).toEqual(edited.published);
    expect(await siteOf(other.leagueId)).toEqual(otherBefore);
  });

  it('never publishes over pages a person published (T-956)', async () => {
    const at = await madeUpLeague();
    const theirs = {
      version: 1,
      pages: { home: { sections: [{ id: 'x', type: 'text', options: { body: 'Theirs' } }] } },
    };
    // The owner's own publish: release 2 holds their pages and the site points at it.
    await pglite.query(
      `with r as (insert into site_releases (league_id, number, starting_design, design, published_by_account_id, pages)
         select league_id, 2, starting_design, design, published_by_account_id, $2::jsonb
         from site_releases where league_id = $1 and number = 1 returning id)
       update sites set published_release_id = (select id from r) where league_id = $1`,
      [at.leagueId, JSON.stringify(theirs)],
    );
    const outcome = await run(at, bannerTexts());
    if (!outcome.ok) throw new Error(outcome.problem);
    // The draft gets the starting pages (it held none), but nothing is published.
    expect(outcome.done.startingPages.map((p) => p.outcome)).toEqual(['written', 'written']);
    expect(outcome.done.startingPagesPublish).toEqual({ outcome: 'not-yours-to-publish' });
    const site = await siteOf(at.leagueId);
    expect(site.number).toBe(2);
    expect(site.published).toEqual(theirs);
  });

  it('gives the default banner when the export has no hero_badge', async () => {
    const at = await madeUpLeague();
    const outcome = await run(at, []);
    if (!outcome.ok) throw new Error(outcome.problem);
    const site = await siteOf(at.leagueId);
    expect((site.draft as Doc).pages['home']?.sections[0]).toEqual({
      id: 'banner',
      type: 'banner',
      options: { champion: true },
    });
  });

  it('says so, and writes nothing, for a league with no site yet', async () => {
    const at = await madeUpLeague(false);
    const outcome = await run(at, bannerTexts());
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.startingPages.map((p) => p.outcome)).toEqual(['no-site', 'no-site']);
  });
});
