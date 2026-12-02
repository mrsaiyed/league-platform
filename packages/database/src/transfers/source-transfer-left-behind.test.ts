// Step 2.288, against the made-up database (T-201): the transfer ends with what did not
// come across, and where it is kept. On the sample export with 1 media link, 1 weekly slot,
// the old site's text keys and a sign-in table, the closing part lists them and ends
// "Nothing else was left behind."; a table it does not know is named and stops that line;
// a run that writes keeps the left-behind rows in its record (names and links only, T-86).
import type { PGlite } from '@electric-sql/pglite';
import {
  describeSourceTransfer,
  type LeftBehind,
  type SourceSiteText,
  type SourceTableCount,
} from '@srleagues/core';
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

const data = () => ({ ...sampleExport(), siteTexts: siteTexts() });
const brought = (table: string, rows: number): SourceTableCount => ({
  table,
  how: 'brought',
  read: rows,
  accounted: rows,
  leftOut: 0,
});
const leftBehind = (extra: readonly SourceTableCount[] = []): LeftBehind => ({
  media: [
    {
      table: 'media_items',
      seasonId: ids.s2,
      week: 3,
      kind: 'video',
      title: 'Week 3 highlights',
      url: 'https://video.example/w3-highlights',
    },
    {
      table: 'media_slots',
      seasonId: ids.s2,
      week: 3,
      kind: 'baseline_ep1',
      title: null,
      url: null,
    },
  ],
  tables: [
    brought('seasons', 2),
    brought('content_blocks', 10),
    { table: 'media_items', how: 'kept', read: 1, accounted: 1, leftOut: 0 },
    { table: 'media_slots', how: 'kept', read: 1, accounted: 1, leftOut: 0 },
    { table: 'login_attempts', how: 'sign-in', read: 1, accounted: 1, leftOut: 0 },
    ...extra,
  ],
  seasons: [
    { id: ids.s1, label: 'Season 1' },
    { id: ids.s2, label: 'Season 2' },
  ],
});
const LAST = 'Nothing else was left behind.';

describe('the transfer ends with what did not come across (step 2.288)', () => {
  it('lists media 1 and 1, the text keys and the sign-in records, and ends "nothing else"', async () => {
    const league = await madeUpLeague();
    const options = {
      pglite,
      league: league.slug,
      actorEmail: league.email,
      data: data(),
      clock,
      leftBehind: leftBehind(),
      exportName: 'hand_over.json',
    };
    const dry = await transferSourceExport({ ...options, dryRun: true });
    if (!dry.ok) throw new Error(dry.problem);
    expect(dry.recordId).toBeUndefined();
    const lines = describeSourceTransfer(dry.plan, dry.done, true, options.leftBehind);
    const part = lines.slice(lines.indexOf('What did not come across, and where it is kept:'));
    expect(part[1]).toBe(
      `- Media: 1 video link and 1 weekly slot, "Week 3 highlights", "baseline_ep1" — kept in your export file and would be kept in this transfer's record; the platform has no media page yet.`,
    );
    const text = part.find((l) => l.startsWith("- The old site's text:")) ?? '';
    for (const key of [
      'draft_rounds',
      'playoffs_by_week',
      'weekly_highlight',
      'power_rankings',
      'dpoy',
    ]) {
      expect(text).toContain(`"${key}"`);
    }
    expect(part).toContain(
      '- Sign-in records: login_attempts (1 row) — not brought, by design: sign-in records stay with the old site.',
    );
    expect(part.at(-1)).toBe(LAST);
    expect(lines.at(-1)).toBe(LAST);
    const before = await one<{ n: number }>(
      pglite,
      "select count(*)::int as n from imports where league_id = $1 and kind = 'source-transfer'",
      [league.leagueId],
    );
    expect(before.n).toBe(0);

    // A run that writes keeps the left-behind rows in its record, readable from it.
    const ran = await transferSourceExport({ ...options, dryRun: false });
    if (!ran.ok) throw new Error(ran.problem);
    expect(ran.recordId).toBeDefined();
    const record = await one<{
      status: string;
      file_name: string;
      report: Record<string, unknown>;
    }>(
      pglite,
      "select status, file_name, report from imports where id = $1 and kind = 'source-transfer'",
      [ran.recordId],
    );
    expect(record.status).toBe('applied');
    expect(record.file_name).toBe('hand_over.json');
    expect(record.report['media']).toEqual([
      {
        table: 'media_items',
        season: 'Season 2',
        week: 3,
        kind: 'video',
        title: 'Week 3 highlights',
        url: 'https://video.example/w3-highlights',
      },
      {
        table: 'media_slots',
        season: 'Season 2',
        week: 3,
        kind: 'baseline_ep1',
        title: null,
        url: null,
      },
    ]);
    expect(record.report['textKeys']).toEqual(
      expect.arrayContaining([
        { key: 'draft_rounds', seasons: 2 },
        { key: 'dpoy', seasons: 1 },
      ]),
    );
    // The keys only: never the old site's text (T-86).
    expect(JSON.stringify(record.report)).not.toContain('Ada Test');
    const said = describeSourceTransfer(ran.plan, ran.done, false, options.leftBehind);
    expect(
      said
        .slice(said.indexOf('What did not come across, and where it is kept:'))
        .find((l) => l.startsWith('- Media:')),
    ).toContain("kept in your export file and in this transfer's record");
  });

  it('names a table it does not know and does not say "nothing else"', async () => {
    const league = await madeUpLeague();
    const left = leftBehind([
      { table: 'old_polls', how: 'unknown', read: 3, accounted: 0, leftOut: 0 },
    ]);
    const dry = await transferSourceExport({
      pglite,
      league: league.slug,
      actorEmail: league.email,
      data: data(),
      clock,
      leftBehind: left,
      dryRun: true,
    });
    if (!dry.ok) throw new Error(dry.problem);
    const lines = describeSourceTransfer(dry.plan, dry.done, true, left);
    expect(lines).toContain(
      '- old_polls (3 rows): a table this transfer does not know — not read; it stays in your export file.',
    );
    expect(lines).not.toContain(LAST);
    expect(lines.at(-1)).toBe(
      'Not every row is accounted for, so this list may not be whole: old_polls (3 rows in the export, 0 brought, kept or listed).',
    );
  });
});
