// The row of an import problem is said once (step 2.171 fix 1).
import { describe, expect, it } from 'vitest';
import { rowLine } from './row-line.ts';

describe('an import problem with its row', () => {
  it('adds "Row 2:" to a sentence that does not say its row', () => {
    expect(rowLine(2, 'The date is not a date.')).toBe('Row 2: The date is not a date.');
  });

  it('keeps a sentence that already starts with its own "Row 2:" as it is', () => {
    expect(rowLine(2, 'Row 2: The date is not a date.')).toBe('Row 2: The date is not a date.');
  });

  it('still says row 2 before a sentence that starts with another row, such as "Row 20:"', () => {
    expect(rowLine(2, 'Row 20: The date is not a date.')).toBe(
      'Row 2: Row 20: The date is not a date.',
    );
  });
});
