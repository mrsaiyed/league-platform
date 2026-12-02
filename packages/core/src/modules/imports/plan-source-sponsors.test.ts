// The plan's sponsors (step 2.283, T-935): where each lands, its tier's words, and what the
// report lists. Every name is invented.
import { describe, expect, it } from 'vitest';
import { notPlacedInWords, sponsorTierWords } from './source-transfer-words.ts';
import { planSourceTransfer } from './plan-source-transfer.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';

const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const options = { timeZone: 'America/Chicago', statisticsShown: [] };

function planWith(sponsors: ReturnType<typeof sampleExport>['sponsors']) {
  return planSourceTransfer({ ...sampleExport(), sponsors }, options);
}

describe('the source transfer plan: sponsors (step 2.283)', () => {
  it('takes a tier with no label from the transfer’s words file (2.299, T-187)', () => {
    expect(sponsorTierWords).toEqual({ title: 'Title sponsor', division: 'Division sponsor' });
    const plan = planWith([
      {
        id: D(170),
        seasonId: ids.s2,
        type: 'title',
        name: 'Made-up Co',
        logoUrl: null,
        label: null,
      },
    ]);
    expect(plan.sponsors[0]?.tier).toBe(sponsorTierWords.title);
  });

  it('puts a conference’s sponsor on the season’s division of that name, the title one on the season', () => {
    const plan = planWith([
      {
        id: D(171),
        seasonId: ids.s2,
        type: 'title',
        name: ' Made-up Bank ',
        logoUrl: null,
        label: null,
      },
      {
        id: D(172),
        seasonId: ids.s2,
        type: 'conference_NORTH',
        name: 'Made-up Bakery',
        logoUrl: null,
        label: null,
      },
      {
        id: D(173),
        seasonId: ids.s2,
        type: 'gold',
        name: 'Made-up Garage',
        logoUrl: null,
        label: ' Gold tier ',
      },
    ]);
    expect(plan.sponsors).toEqual([
      {
        sourceId: D(171),
        seasonSourceId: ids.s2,
        divisionName: null,
        tier: 'Title sponsor',
        name: 'Made-up Bank',
        sortOrder: 0,
      },
      {
        sourceId: D(172),
        seasonSourceId: ids.s2,
        divisionName: 'North',
        tier: 'Division sponsor',
        name: 'Made-up Bakery',
        sortOrder: 1,
      },
      {
        sourceId: D(173),
        seasonSourceId: ids.s2,
        divisionName: null,
        tier: 'Gold tier',
        name: 'Made-up Garage',
        sortOrder: 2,
      },
    ]);
    expect(plan.notPlaced.filter((n) => n.kind.startsWith('sponsor'))).toEqual([]);
  });

  it('lists an old logo, a conference no division has, and a sponsor with no name', () => {
    const plan = planWith([
      {
        id: D(171),
        seasonId: ids.s2,
        type: 'title',
        name: 'Made-up Bank',
        logoUrl: 'https://example.invalid/a.png',
        label: 'Title',
      },
      {
        id: D(172),
        seasonId: ids.s2,
        type: 'conference_east',
        name: 'Made-up Bakery',
        logoUrl: null,
        label: null,
      },
      { id: D(173), seasonId: ids.s2, type: 'title', name: '   ', logoUrl: null, label: null },
    ]);
    expect(plan.sponsors.map((s) => [s.name, s.divisionName, s.tier])).toEqual([
      ['Made-up Bank', null, 'Title'],
      ['Made-up Bakery', null, 'Division sponsor'],
    ]);
    const words = plan.notPlaced.filter((n) => n.kind.startsWith('sponsor')).map(notPlacedInWords);
    expect(words).toEqual([
      'In Spring 2026, the sponsor Made-up Bank: logo not brought: add it in League settings when sponsors can carry a picture.',
      'In Spring 2026, the sponsor Made-up Bakery is of the conference "east", which matches no division of the season: brought as a sponsor of the whole season (set its division in League settings).',
      'In Spring 2026, a sponsor has no name: not brought.',
    ]);
  });

  // Step 2.283 fix 1.
  const one = (n: number, extra: Partial<Sponsor> = {}): Sponsor => ({
    id: D(n),
    seasonId: ids.s2,
    type: 'gold',
    name: `Made-up Co ${n}`,
    logoUrl: null,
    label: null,
    ...extra,
  });

  it('brings the first 100 of a season and lists the rest, never losing the season', () => {
    const plan = planWith(Array.from({ length: 103 }, (_, i) => one(1000 + i)));
    expect(plan.sponsors).toHaveLength(100);
    expect(plan.sponsors.at(-1)).toMatchObject({ name: 'Made-up Co 1099', sortOrder: 99 });
    expect(
      plan.notPlaced.filter((n) => n.kind.startsWith('sponsor')).map(notPlacedInWords),
    ).toEqual([
      'In Spring 2026, 3 sponsors after the first 100 were not brought: a season keeps at most 100.',
    ]);
  });

  it('cuts a long name between characters, never through one, and says so', () => {
    const long = `${'a'.repeat(79)}😀 Made-up`;
    const plan = planWith([one(181, { name: long, label: `${'b'.repeat(59)}😀` })]);
    expect(plan.sponsors[0]?.name).toBe('a'.repeat(79));
    expect(plan.sponsors[0]?.tier).toBe('b'.repeat(59));
    const words = plan.notPlaced.filter((n) => n.kind.startsWith('sponsor')).map(notPlacedInWords);
    expect(words).toEqual([
      `In Spring 2026, a sponsor's name is longer than 80 characters: only its first 80 are kept (${'a'.repeat(40)}...).`,
    ]);
  });

  it('counts and lists sponsors of a season not in the export', () => {
    const plan = planWith([
      one(182),
      one(183, { seasonId: D(999) }),
      one(184, { seasonId: D(999) }),
    ]);
    expect(plan.sponsors.map((s) => s.sourceId)).toEqual([D(182)]);
    expect(
      plan.notPlaced.filter((n) => n.kind.startsWith('sponsor')).map(notPlacedInWords),
    ).toEqual(['2 sponsors of a season not in the export: not brought.']);
  });

  it('puts on the whole season, and lists, a conference two divisions of the season carry', () => {
    const base = sampleExport();
    const plan = planSourceTransfer(
      {
        ...base,
        conferences: [...base.conferences, { seasonId: ids.s2, name: ' north ' }],
        sponsors: [one(185, { type: 'conference_north' })],
      },
      options,
    );
    expect(plan.sponsors[0]).toMatchObject({ divisionName: null, tier: 'Division sponsor' });
    expect(
      plan.notPlaced.filter((n) => n.kind.startsWith('sponsor')).map(notPlacedInWords),
    ).toEqual([
      'In Spring 2026, the sponsor Made-up Co 185: division "north" matched more than one: brought as a sponsor of the whole season: set it in League settings.',
    ]);
  });
});

type Sponsor = ReturnType<typeof sampleExport>['sponsors'][number];
