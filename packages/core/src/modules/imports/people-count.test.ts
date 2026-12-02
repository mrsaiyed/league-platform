import { describe, expect, it } from 'vitest';
import { peopleCountOf } from './people-count.ts';

// Two groups of one name: rows 2 and 3 (two rows), rows 4, 5 and 6 (three rows). The file
// names one other person, so `peopleCount` (each group as one) is 3.
const view = {
  peopleCount: 3,
  sameInFile: [
    { rowNumbers: [2, 3], firstName: 'Sam', lastName: 'Lee' },
    { rowNumbers: [4, 5, 6], firstName: 'Ali', lastName: 'Noor' },
  ],
};

describe('peopleCountOf', () => {
  it('is a range while a group has no answer', () => {
    expect(peopleCountOf(view, new Map())).toEqual({ fewest: 3, most: 6 });
    expect(peopleCountOf(view, new Map([[2, true]]))).toEqual({ fewest: 3, most: 5 });
    expect(peopleCountOf(view, new Map([[4, false]]))).toEqual({ fewest: 5, most: 6 });
  });

  it('counts each answered group by its answer', () => {
    expect(
      peopleCountOf(
        view,
        new Map([
          [2, true],
          [4, true],
        ]),
      ),
    ).toEqual({ fewest: 3, most: 3 });
    expect(
      peopleCountOf(
        view,
        new Map([
          [2, false],
          [4, true],
        ]),
      ),
    ).toEqual({ fewest: 4, most: 4 });
    expect(
      peopleCountOf(
        view,
        new Map([
          [2, false],
          [4, false],
        ]),
      ),
    ).toEqual({ fewest: 6, most: 6 });
  });

  it('reads an answer only from its group’s first row', () => {
    expect(peopleCountOf(view, new Map([[3, false]]))).toEqual({ fewest: 3, most: 6 });
  });

  it('is exact with no group of one name', () => {
    expect(peopleCountOf({ peopleCount: 4, sameInFile: [] }, new Map())).toEqual({
      fewest: 4,
      most: 4,
    });
  });
});
