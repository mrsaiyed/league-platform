// Step 2.286, against the made-up database (T-201): the old site's text comes across where
// it has a place. A sample export with about_intro, about_text, instagram_url and 5 other
// keys fills Description, About and Contact link and lists the 5 by name; an owner's own
// Description survives a re-run; a JSON value is never kept where a page shows it.
import type { PGlite } from '@electric-sql/pglite';
import { describeSourceTransfer, type SourceSiteText } from '@srleagues/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { freshSchema, newLeague, newSeason, one } from '../schema/schema.test-helper.ts';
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

type Made = { leagueId: string; slug: string; email: string };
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
  return { leagueId: league.leagueId, slug, email };
}

let n = 900;
const text = (key: string, value: string, seasonId: string | null): SourceSiteText => ({
  id: `00000000-0000-4000-8000-${String((n += 1)).padStart(12, '0')}`,
  key,
  value,
  seasonId,
});
const JSON_VALUE = '{"7":"Semifinals","8":"Final"}';
const siteTexts = (): SourceSiteText[] => [
  text('about_intro', 'An older intro', ids.s1),
  text('about_intro', 'A made-up league for test games', ids.s2),
  text('about_text', 'About the league.\n\nWe play on Fridays.', ids.s2),
  text('instagram_url', 'https://instagram.example/test-league', ids.s2),
  text('draft_rounds', '3', ids.s1),
  text('draft_rounds', '4', ids.s2),
  text('playoffs_by_week', JSON_VALUE, ids.s2),
  text('weekly_highlight', 'https://video.example/w3', ids.s2),
  text('power_rankings', '["Owls","Hawks"]', ids.s2),
  text('dpoy', 'Ada Test', ids.s2),
];

const run = (at: Made, dryRun = false) =>
  transferSourceExport({
    pglite,
    league: at.slug,
    actorEmail: at.email,
    data: { ...sampleExport(), siteTexts: siteTexts() },
    dryRun,
    clock,
  });

type Texts = { description: string | null; about: string | null; link: string | null };
const textsOf = (leagueId: string) =>
  one<Texts>(
    pglite,
    `select site_description as description, site_about as about, site_contact_link as link
     from leagues where id = $1`,
    [leagueId],
  );

describe("the old site's text comes across (step 2.286)", () => {
  it('fills the three fields and lists the 5 other keys by name, a dry run first', async () => {
    const at = await madeUpLeague();
    const dry = await run(at, true);
    if (!dry.ok) throw new Error(dry.problem);
    expect(await textsOf(at.leagueId)).toEqual({ description: null, about: null, link: null });
    expect(dry.done.siteTexts.map((t) => [t.field, t.outcome])).toEqual([
      ['description', 'filled'],
      ['about', 'filled'],
      ['contactLink', 'filled'],
    ]);

    const outcome = await run(at);
    if (!outcome.ok) throw new Error(outcome.problem);
    expect(await textsOf(at.leagueId)).toEqual({
      description: 'A made-up league for test games',
      about: 'About the league.\n\nWe play on Fridays.',
      link: 'https://instagram.example/test-league',
    });
    const report = describeSourceTransfer(outcome.plan, outcome.done, false);
    expect(report).toContain(
      "- Description: filled from the old site's about_intro (Spring 2026).",
    );
    for (const key of [
      'draft_rounds',
      'playoffs_by_week',
      'weekly_highlight',
      'power_rankings',
      'dpoy',
    ]) {
      expect(report.filter((l) => l.includes(` ${key} (`))).toHaveLength(1);
    }
    expect(report).toContain(
      '- Draft: draft_rounds (2 seasons): the draft is not on the platform yet.',
    );
    // A JSON value is never in the league's words, nor in the report.
    const kept = await textsOf(at.leagueId);
    expect(JSON.stringify(kept)).not.toContain('Semifinals');
    expect(report.join('\n')).not.toContain('Semifinals');
  });

  it("keeps an owner's own Description on a re-run, and a re-run changes nothing else", async () => {
    const at = await madeUpLeague();
    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    await pglite.query(
      `update leagues set site_description = 'The owner wrote this', version = version + 1
       where id = $1`,
      [at.leagueId],
    );
    const again = await run(at);
    if (!again.ok) throw new Error(again.problem);
    expect(await textsOf(at.leagueId)).toEqual({
      description: 'The owner wrote this',
      about: 'About the league.\n\nWe play on Fridays.',
      link: 'https://instagram.example/test-league',
    });
    expect(again.done.siteTexts.map((t) => [t.field, t.outcome])).toEqual([
      ['description', 'kept-yours'],
      ['about', 'already'],
      ['contactLink', 'already'],
    ]);
  });

  it('never fills again a field the owner emptied after a run filled it (fix round 1, M2)', async () => {
    const at = await madeUpLeague();
    const first = await run(at);
    if (!first.ok) throw new Error(first.problem);
    await pglite.query(
      `update leagues set site_description = null, version = version + 1 where id = $1`,
      [at.leagueId],
    );
    const again = await run(at);
    if (!again.ok) throw new Error(again.problem);
    expect((await textsOf(at.leagueId)).description).toBeNull();
    expect(again.done.siteTexts.map((t) => [t.field, t.outcome])).toEqual([
      ['description', 'emptied-by-you'],
      ['about', 'already'],
      ['contactLink', 'already'],
    ]);
    expect(describeSourceTransfer(again.plan, again.done, false)).toContain(
      "- Description: left empty, as it was emptied after it was filled or edited; the old site's about_intro (Spring 2026) was not brought again.",
    );
  });

  it('never places JSON inside text: the field stays empty and the key is listed', async () => {
    const at = await madeUpLeague();
    const outcome = await transferSourceExport({
      pglite,
      league: at.slug,
      actorEmail: at.email,
      data: { ...sampleExport(), siteTexts: [text('about_text', JSON_VALUE, ids.s2)] },
      dryRun: false,
      clock,
    });
    if (!outcome.ok) throw new Error(outcome.problem);
    expect((await textsOf(at.leagueId)).about).toBeNull();
    expect(outcome.plan.notPlaced).toContainEqual({
      kind: 'site-text-unusable',
      key: 'about_text',
      season: 'Spring 2026',
      why: 'json',
    });
  });
});
