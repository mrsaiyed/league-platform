// The plan's sponsors (step 2.283, T-935): where each lands, its tier's words, and what the
// report lists. Every name is invented.
import { describe, expect, it } from 'vitest';
import { notPlacedInWords } from './source-transfer-words.ts';
import { planSourceTransfer } from './plan-source-transfer.ts';
import { ids, sampleExport } from './source-transfer-sample.test-helper.ts';

const D = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const options = { timeZone: 'America/Chicago', statisticsShown: [] };

function planWith(sponsors: ReturnType<typeof sampleExport>['sponsors']) {
  return planSourceTransfer({ ...sampleExport(), sponsors }, options);
}

describe('the source transfer plan: sponsors (step 2.283)', () => {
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
      'In Spring 2026, the sponsor Made-up Bakery is of the conference "east", which matches no division of the season: brought as a sponsor of the whole season.',
      'In Spring 2026, a sponsor has no name: not brought.',
    ]);
  });
});
