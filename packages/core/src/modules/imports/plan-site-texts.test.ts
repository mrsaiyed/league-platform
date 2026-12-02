import { describe, expect, it } from 'vitest';
import { planSourceTransfer } from './plan-source-transfer.ts';
import { isJsonText, planSiteTexts, siteTextGroupOf } from './plan-site-texts.ts';
import { sampleExport } from './source-transfer-sample.test-helper.ts';
import { notPlacedInWords } from './source-transfer-words.ts';
import type { SourceSiteText } from './source-export-types.ts';

const S1 = 'season-1';
const S2 = 'season-2';
const seasons = [
  { id: S1, name: 'Spring 2026', current: false },
  { id: S2, name: 'Fall 2026', current: true },
];
let n = 0;
const row = (key: string, value: string | null, seasonId: string | null): SourceSiteText => ({
  id: `row-${(n += 1)}`,
  key,
  value,
  seasonId,
});

/** The Done test's sample: the three placed keys and 5 others, two seasons. */
const sample = (): SourceSiteText[] => [
  row('about_intro', 'An old intro', S1),
  row('about_intro', 'A made-up league\nfor test games', S2),
  row('about_text', 'About us.\n\nWe play on Fridays.', S2),
  row('instagram_url', 'https://instagram.example/test-league', S2),
  row('draft_rounds', '3', S1),
  row('draft_rounds', '4', S2),
  row('playoffs_by_week', '{"7":"Semifinals"}', S2),
  row('weekly_highlight', 'https://video.example/w3', S2),
  row('power_rankings', '["Owls","Hawks"]', S2),
  row('dpoy', 'Ada Test', S2),
];

describe("the old site's text (step 2.286)", () => {
  it('fills the three fields from the newest season and lists the 5 other keys by name', () => {
    const plan = planSiteTexts(sample(), seasons);
    expect(plan.fill).toEqual([
      {
        field: 'description',
        key: 'about_intro',
        season: 'Fall 2026',
        value: 'A made-up league for test games',
      },
      {
        field: 'about',
        key: 'about_text',
        season: 'Fall 2026',
        value: 'About us.\n\nWe play on Fridays.',
      },
      {
        field: 'contactLink',
        key: 'instagram_url',
        season: 'Fall 2026',
        value: 'https://instagram.example/test-league',
      },
    ]);
    expect(plan.left.map((l) => [l.group, l.key, l.seasons])).toEqual([
      ['draft', 'draft_rounds', 2],
      ['media', 'weekly_highlight', 1],
      ['playoffs', 'playoffs_by_week', 1],
      ['rankings', 'power_rankings', 1],
      ['other', 'dpoy', 1],
    ]);
    expect(plan.unusable).toEqual([]);
    // Spring's intro is the one row of a placed key not used.
    expect(plan.notUsedRowIds).toHaveLength(1);
  });

  it('names every other key once with its seasons, grouped, in the report', () => {
    const base = sampleExport();
    const ids = new Map([
      [S1, base.seasons[0]?.id ?? ''],
      [S2, base.seasons[1]?.id ?? ''],
    ]);
    const siteTexts = sample().map((r) => ({ ...r, seasonId: ids.get(r.seasonId ?? '') ?? null }));
    const data = { ...base, siteTexts };
    const plan = planSourceTransfer(data, { timeZone: 'UTC', statisticsShown: [] });
    const words = plan.notPlaced
      .filter((p) => p.kind === 'site-text-left')
      .map((p) => notPlacedInWords(p));
    expect(words).toEqual([
      'Draft: draft_rounds (2 seasons): the draft is not on the platform yet.',
      'Media: weekly_highlight (1 season): the platform has no media page yet.',
      'Playoffs: playoffs_by_week (1 season): playoffs are not on the platform yet.',
      'Rankings: power_rankings (1 season): the platform has no rankings page of its own words yet.',
      'Other: dpoy (1 season): the platform has no place for it yet.',
    ]);
    // No JSON value is ever in the report's words: keys and counts only.
    expect(words.join(' ')).not.toContain('Semifinals');
    expect(words.join(' ')).not.toContain('Owls');
  });

  it('never places a JSON value: it is listed, and an older season is not used instead', () => {
    const plan = planSiteTexts(
      [row('about_text', '{"html":"<b>hi</b>"}', S2), row('about_text', 'Plain words', S1)],
      seasons,
    );
    expect(plan.fill).toEqual([]);
    expect(plan.unusable).toEqual([
      { field: 'about', key: 'about_text', season: 'Fall 2026', why: 'json' },
    ]);
  });

  it('takes an Instagram handle as its address and refuses a value that is no address', () => {
    expect(planSiteTexts([row('instagram_url', '@test.league', S2)], seasons).fill).toEqual([
      {
        field: 'contactLink',
        key: 'instagram_url',
        season: 'Fall 2026',
        value: 'https://www.instagram.com/test.league/',
      },
    ]);
    expect(
      planSiteTexts([row('instagram_url', 'see our page!', S2)], seasons).unusable[0]?.why,
    ).toBe('not-a-link');
  });

  it('uses the league-wide row when no season gives the key, and skips empty values', () => {
    const plan = planSiteTexts(
      [row('about_intro', '   ', S2), row('about_intro', 'League-wide intro', null)],
      seasons,
    );
    expect(plan.fill).toEqual([
      { field: 'description', key: 'about_intro', season: null, value: 'League-wide intro' },
    ]);
  });

  it('groups by name and knows JSON inside text', () => {
    expect(siteTextGroupOf('Draft_Order')).toBe('draft');
    expect(siteTextGroupOf('schedule_note')).toBe('schedule');
    expect(siteTextGroupOf('rules_pdf')).toBe('other');
    expect(isJsonText(' [1, 2] ')).toBe(true);
    expect(isJsonText('"just a string"')).toBe(false);
    expect(isJsonText('{not json')).toBe(false);
  });
});
