// Step 2.309, against the made-up database (T-201): the transfer leaves the old site's
// order for Home and Awards in the league's DRAFT (never published), the banner's badge and
// second line from the export's hero_badge and season_tag, through the owner's own save
// (the same schema and size cap as Edit site, the site's version moved, T-949). A re-run
// keeps an owner's edit (T-950); an export with no hero_badge gives the default banner;
// another league's draft is never touched.
import type { PGlite } from '@electric-sql/pglite';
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
    const { rows } = await pglite.query<{ id: string }>(
      `insert into site_releases (league_id, number, starting_design, design, published_by_account_id)
       values ($1, 1, 'crest', '{"version": 1}'::jsonb, $2) returning id`,
      [league.leagueId, league.ownerId],
    );
    await pglite.query(
      `insert into sites (league_id, starting_design, design_draft, published_release_id)
       values ($1, 'crest', '{"version": 1}'::jsonb, $2)`,
      [league.leagueId, rows[0]?.id],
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

type Site = { draft: unknown; version: number; published: unknown };
const siteOf = (leagueId: string) =>
  one<Site>(
    pglite,
    `select s.pages_draft as draft, s.version, r.pages as published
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
    expect(await siteOf(at.leagueId)).toEqual(before);

    const outcome = await run(at, bannerTexts());
    if (!outcome.ok) throw new Error(outcome.problem);
    const site = await siteOf(at.leagueId);
    expect(idsOf(site.draft, 'home')).toEqual([
      'banner',
      'numbers',
      'champion',
      'results',
      'standings',
      'bracket',
      'week-awards',
      'season-awards',
      'upcoming',
      'leaders',
      'sponsors',
      'call',
    ]);
    expect(idsOf(site.draft, 'awards')).toEqual(['champion', 'week-awards', 'season-awards']);
    expect((site.draft as Doc).pages['home']?.sections[0]?.options).toEqual({
      badge: 'Made-up Season Two',
      line: 'A made-up season line',
    });
    // The site's version moved (T-949) and nothing was published.
    expect(site.version).toBeGreaterThan(before.version);
    expect(site.published).toEqual(before.published);
    expect(describeSourceTransfer(outcome.plan, outcome.done, false)).toContain(
      "- Home: laid out in the old site's order, as a draft; publish it from Edit site.",
    );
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
    expect(await siteOf(other.leagueId)).toEqual(otherBefore);
  });

  it('gives the default banner when the export has no hero_badge', async () => {
    const at = await madeUpLeague();
    const outcome = await run(at, []);
    if (!outcome.ok) throw new Error(outcome.problem);
    const site = await siteOf(at.leagueId);
    expect((site.draft as Doc).pages['home']?.sections[0]).toEqual({
      id: 'banner',
      type: 'banner',
      options: {},
    });
  });

  it('says so, and writes nothing, for a league with no site yet', async () => {
    const at = await madeUpLeague(false);
    const outcome = await run(at, bannerTexts());
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(outcome.done.startingPages.map((p) => p.outcome)).toEqual(['no-site', 'no-site']);
  });
});
