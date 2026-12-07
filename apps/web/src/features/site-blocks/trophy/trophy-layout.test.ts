// The 3D trophy's plates (step 2.310 part a): the old Faraj site's own tests of
// `lib/trophy.js`, brought over with made-up names, and the platform's side of it: the
// plates for two made-up champions from the champions the awards page has (T-81).
import { describe, expect, it } from 'vitest';
import type { SeasonChampion } from '../../awards-pages/index.ts';
import {
  CARD_ASPECT,
  CARD_TRACKING,
  SLOTS_PER_FACE,
  TROPHY_CAPACITY,
  cardLines,
  estimateWidth,
  layoutCard,
  plaqueLines,
  slotForIndex,
  trophyCards,
} from './trophy-layout.ts';

const captainLine = (name: string) => `Captain: ${name}`;
// A made-up roster in draft order, captain included, as the database holds it.
const OTTERS = [
  'Rafi Lantern',
  'Ade Quill',
  'Ivo Marsh',
  'Zed Rowan',
  'Milo Fenn',
  'Quin Sato',
  'Kai Novak',
];

describe('cardLines', () => {
  it('engraves a card as the real trophy does, line for line', () => {
    expect(
      cardLines(
        { team: 'Otters', season: 'Spring 2026', captain: 'Rafi Lantern', players: OTTERS },
        captainLine,
      ),
    ).toEqual([
      'Otters Spring 2026',
      'Captain: Rafi Lantern',
      'Ade Quill Ivo Marsh',
      'Zed Rowan Milo Fenn',
      'Quin Sato Kai Novak',
    ]);
  });

  it('leaves the captain out of the pairs wherever he sits in the roster', () => {
    const lines = cardLines(
      { team: 'T', season: 'S', captain: 'rafi lantern ', players: ['A B', 'Rafi Lantern', 'C D'] },
      captainLine,
    );
    expect(lines).toEqual(['T S', 'Captain: rafi lantern', 'A B C D']);
  });

  it('puts an odd player out on a line of his own', () => {
    expect(
      cardLines(
        { team: 'T', season: 'S', captain: 'X', players: ['A', 'B', 'C'] },
        captainLine,
      ).slice(2),
    ).toEqual(['A B', 'C']);
  });

  it('skips the captain line when there is no captain', () => {
    expect(cardLines({ team: 'T', season: 'S', players: ['A', 'B'] }, captainLine)).toEqual([
      'T S',
      'A B',
    ]);
  });
});

describe('trophyCards: the plates for two made-up champions', () => {
  const line = (id: string, role: string, name: string | null, former = false) => ({
    entryId: id,
    jerseyNumber: null,
    role,
    name:
      name === null
        ? ({ shown: false, why: 'restricted' } as const)
        : ({ shown: true, text: name } as const),
    former,
    leftOn: null,
  });
  const champion = (
    seasonSlug: string,
    seasonName: string,
    team: string,
    lines: ReturnType<typeof line>[],
    shared = true,
  ): SeasonChampion => ({
    seasonSlug,
    seasonName,
    award: 'Championship',
    team: { kind: 'team', text: team, roster: { shared, lines } },
  });
  // Newest first, as the awards page has them.
  const champions = [
    champion('fall-2026', 'Fall 2026', 'Harbor Hawks', [
      line('a', 'player', 'Ben Player'),
      line('b', 'captain', 'Ana Captain'),
      line('c', 'player', null),
      line('d', 'player', 'Old Hand', true),
      line('e', 'coach', 'Coach Cole'),
      line('f', 'player', 'Dee Player'),
    ]),
    champion('spring-2026', 'Spring 2026', 'Bay Owls', [line('g', 'captain', 'Cy Owl')]),
  ];

  it('fills the trophy oldest first, each plate its team, season, captain and players', () => {
    expect(trophyCards(champions, captainLine)).toEqual([
      { seasonSlug: 'spring-2026', lines: ['Bay Owls Spring 2026', 'Captain: Cy Owl'] },
      {
        seasonSlug: 'fall-2026',
        lines: ['Harbor Hawks Fall 2026', 'Captain: Ana Captain', 'Ben Player Dee Player'],
      },
    ]);
  });

  it('engraves no name the league does not show, no former player and no coach (T-81)', () => {
    const text = trophyCards(champions, captainLine)
      .flatMap((c) => c.lines)
      .join('\n');
    expect(text).not.toContain('Old Hand');
    expect(text).not.toContain('Coach Cole');
    expect(text).not.toContain('restricted');
  });

  it("a teammate who shares the captain's name is still engraved: the captain is left out by who he is (fix 1)", () => {
    const twins = champion('t', 'Fall 2027', 'Pelicans', [
      line('k', 'captain', 'Sam Lee'),
      line('l', 'player', 'Sam Lee'),
      line('m', 'player', 'Jo Park'),
    ]);
    expect(trophyCards([twins], captainLine)[0]?.lines).toEqual([
      'Pelicans Fall 2027',
      'Captain: Sam Lee',
      'Sam Lee Jo Park',
    ]);
  });

  it('a hidden captain has no line; a roster not shared engraves the team and season alone', () => {
    const hidden = champion('w', 'Winter 2027', 'Gulls', [line('h', 'captain', null)]);
    const kept = champion('s', 'Summer 2027', 'Terns', [line('i', 'captain', 'Tess')], false);
    expect(trophyCards([kept, hidden], captainLine).map((c) => c.lines)).toEqual([
      ['Gulls Winter 2027'],
      ['Terns Summer 2027'],
    ]);
  });
});

describe('slotForIndex', () => {
  it('fills the front first, left to right then down, like the real trophy', () => {
    expect(slotForIndex(0)).toEqual({ face: 'front', faceIndex: 0, row: 0, col: 0 });
    expect(slotForIndex(1)).toEqual({ face: 'front', faceIndex: 0, row: 0, col: 1 });
    expect(slotForIndex(5)).toEqual({ face: 'front', faceIndex: 0, row: 2, col: 1 });
  });
  it('then the right side, the back and the left', () => {
    expect(slotForIndex(SLOTS_PER_FACE)?.face).toBe('right');
    expect(slotForIndex(2 * SLOTS_PER_FACE)?.face).toBe('back');
    expect(slotForIndex(TROPHY_CAPACITY - 1)).toEqual({
      face: 'left',
      faceIndex: 3,
      row: 2,
      col: 1,
    });
  });
  it('returns null once the trophy is full', () => {
    expect(TROPHY_CAPACITY).toBe(24);
    expect(slotForIndex(TROPHY_CAPACITY)).toBeNull();
    expect(slotForIndex(-1)).toBeNull();
    expect(slotForIndex(1.5)).toBeNull();
  });
});

describe('layoutCard', () => {
  const narrow = () => 1; // every line comfortably fits

  it("uses the real card's proportions for five lines", () => {
    // Measured off a photo of the real plate.
    const l = layoutCard(['a', 'b', 'c', 'd', 'e'], narrow);
    expect(l.fontSize).toBeCloseTo(0.164, 3);
    expect(l.lineHeight).toBeCloseTo(0.179, 3);
    expect(l.top).toBeCloseTo((1 - 5 * 0.179) / 2, 3);
  });

  it('shrinks a bigger roster into the same block', () => {
    const l = layoutCard(Array<string>(7).fill('x'), narrow);
    expect(7 * l.lineHeight).toBeLessThanOrEqual(0.8951);
    expect(l.fontSize).toBeLessThan(0.164);
  });

  it('shrinks to fit a line too long for the plate, tracking included', () => {
    const long = 'a very long line indeed';
    const l = layoutCard(['short', long], (t) => t.length * 0.8);
    expect(l.fontSize).toBeLessThan(0.164); // it really did have to shrink
    const width = (long.length * 0.8 + CARD_TRACKING * (long.length - 1)) * l.fontSize;
    expect(width).toBeCloseTo(CARD_ASPECT * 0.9, 9);
  });

  it('centres the block vertically', () => {
    const l = layoutCard(['a', 'b', 'c'], narrow);
    expect(l.top + (3 * l.lineHeight) / 2).toBeCloseTo(0.5, 6);
  });

  it('the estimate the server lays out with keeps a long line inside its plate', () => {
    const long = 'Captain: Maximilian Bartholomew-Fairweather';
    const l = layoutCard(['T S', long], estimateWidth);
    expect(
      (estimateWidth(long) + CARD_TRACKING * (long.length - 1)) * l.fontSize,
    ).toBeLessThanOrEqual(CARD_ASPECT * 0.9 + 1e-9);
  });
});

describe('plaqueLines', () => {
  it('sets the last word under the rest, as on the real plaque', () => {
    expect(plaqueLines('Harbor City League Champions')).toEqual([
      'Harbor City League',
      'Champions',
    ]);
    expect(plaqueLines('Champions')).toEqual(['Champions']);
    expect(plaqueLines('  ')).toEqual([]);
  });

  it("puts the league's own name above the title (step 2.349, S-403)", () => {
    expect(plaqueLines('Champions', 'Harbor City League')).toEqual([
      'Harbor City League',
      'Champions',
    ]);
    // A title that already begins with the name does not say it twice.
    expect(plaqueLines('Harbor City League Champions', 'Harbor City League')).toEqual([
      'Harbor City League',
      'Champions',
    ]);
    expect(plaqueLines('Champions', '  ')).toEqual(['Champions']);
  });
});
